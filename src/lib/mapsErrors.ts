import type { PlaceCategory } from './types';

export type MapsErrorKind =
  | 'none'
  | 'quota'
  | 'billing'
  | 'api_key'
  | 'api_disabled'
  | 'load_failed';

const ERROR_PRIORITY: Record<MapsErrorKind, number> = {
  none: 0,
  load_failed: 1,
  api_key: 2,
  api_disabled: 3,
  billing: 4,
  quota: 5,
};

export function pickHigherPriorityMapsError(
  current: MapsErrorKind,
  next: MapsErrorKind
): MapsErrorKind {
  return ERROR_PRIORITY[next] >= ERROR_PRIORITY[current] ? next : current;
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function classifyMapsErrorMessage(rawMessage: string): MapsErrorKind {
  const text = rawMessage.toLowerCase();

  if (
    text.includes('overquotamaperror') ||
    text.includes('quotaexceedederror') ||
    text.includes('resource_exhausted') ||
    text.includes('over_query_limit') ||
    /\b429\b/.test(text)
  ) {
    return 'quota';
  }

  if (
    text.includes('billingnotenabledmaperror') ||
    text.includes('billingnotenabled') ||
    text.includes('billing_disabled') ||
    (text.includes('billing') &&
      (text.includes('not enabled') || text.includes('disabled') || text.includes('enable')))
  ) {
    return 'billing';
  }

  if (
    text.includes('apinotactivatedmaperror') ||
    text.includes('api_not_activated') ||
    text.includes('service_disabled') ||
    text.includes('has not been used in project') ||
    text.includes('is not enabled for this project')
  ) {
    return 'api_disabled';
  }

  if (
    text.includes('invalidkeymaperror') ||
    text.includes('referernotallowedmaperror') ||
    text.includes('invalidkey') ||
    text.includes('referernotallowed') ||
    text.includes('api_key_invalid') ||
    text.includes('request_denied') ||
    text.includes('permission_denied') ||
    text.includes('apiprojectmaperror')
  ) {
    return 'api_key';
  }

  return 'none';
}

export function classifyMapsError(err: unknown): MapsErrorKind {
  const classified = classifyMapsErrorMessage(extractErrorMessage(err));
  return classified === 'none' ? 'load_failed' : classified;
}

export function dispatchMapsError(kind: MapsErrorKind): void {
  if (typeof window === 'undefined' || kind === 'none') return;
  if (kind === 'quota') {
    latchDailyQuota();
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  window.dispatchEvent(new CustomEvent<{ kind: MapsErrorKind }>('gmp-error', { detail: { kind } }));
  if (kind === 'billing' || kind === 'api_key' || kind === 'api_disabled') {
    window.dispatchEvent(new CustomEvent('gmp-auth-error'));
  }
}

const DAILY_QUOTA_LATCH_KEY = 'safezone_maps_quota_date_v1';

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Stores only a UTC date string (YYYY-MM-DD) — never any Google Maps content —
 * so refreshing the tab does not repeatedly hit an already-exhausted daily quota.
 */
export function isDailyQuotaLatched(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DAILY_QUOTA_LATCH_KEY) === getTodayUtcDate();
  } catch {
    return false;
  }
}

export function latchDailyQuota(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DAILY_QUOTA_LATCH_KEY, getTodayUtcDate());
  } catch {
    // Ignore storage restriction errors in private browsing / iframes
  }
}

export function clearDailyQuotaLatch(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(DAILY_QUOTA_LATCH_KEY);
  } catch {
    // Ignore storage restriction errors
  }
}

export interface MapsErrorCopy {
  title: string;
  message: string;
  hint: string;
  bannerText: string;
}

export function getMapsErrorCopy(kind: MapsErrorKind, hasKey: boolean): MapsErrorCopy {
  if (!hasKey) {
    return {
      title: 'Google Maps API key not configured',
      message:
        'Set VITE_GOOGLE_MAPS_API_KEY to enable the interactive map, nearby police/hospital lookup, and routes.',
      hint: 'Your browser GPS coordinates, SOS button (112 dialler), +91 contacts, and live location links continue working.',
      bannerText:
        'Google Maps API key is missing. Your device GPS, SOS button, and +91 contacts continue working normally.',
    };
  }

  switch (kind) {
    case 'quota':
      return {
        title: 'Google Maps quota reached',
        message:
          'Interactive map tiles and nearby-place lookups are temporarily paused because the API quota has been reached.',
        hint: 'Your browser GPS coordinates, SOS (112 dialler), +91 contacts, and external Google Maps links continue working normally.',
        bannerText:
          'Google Maps Platform quota reached — nearby search is paused. Device GPS, SOS, and +91 contacts continue working.',
      };
    case 'billing':
      return {
        title: 'Google Maps billing is disabled',
        message:
          'The Google Cloud project attached to this Maps API key does not have billing enabled, so maps and Places searches cannot load.',
        hint: 'Enable billing in Google Cloud Console for this project. Browser GPS, SOS, and contacts are unaffected.',
        bannerText:
          'Google Maps billing is disabled for this project. Device GPS, SOS button, and +91 contacts continue working normally.',
      };
    case 'api_disabled':
      return {
        title: 'Required Maps API is not enabled',
        message:
          'Enable Maps JavaScript API, Places API (New), and Routes API on the Google Cloud project for this API key.',
        hint: 'Browser GPS coordinates, SOS, and external Google Maps links remain available right now.',
        bannerText:
          'A required Google Maps API is not enabled on this project. Device GPS, SOS, and +91 contacts continue working.',
      };
    case 'api_key':
      return {
        title: 'Google Maps API key or referrer error',
        message:
          'The API key is invalid, restricted from this domain, or rejected by Google Maps Platform.',
        hint: 'Check HTTP referrer restrictions and API restrictions in Google Cloud Console. Your device GPS still works.',
        bannerText:
          'Google Maps API key or referrer restriction blocked map loading. Device GPS, SOS, and +91 contacts still work.',
      };
    case 'load_failed':
      return {
        title: 'Unable to load Google Maps',
        message:
          'The interactive map could not load due to a network or Google Maps service issue.',
        hint: 'You can still open your verified GPS coordinates directly in the Google Maps app or website below.',
        bannerText:
          'Google Maps could not load right now. Device GPS, SOS, and +91 contacts continue working normally.',
      };
    default:
      return {
        title: 'Map unavailable',
        message: 'Interactive map is currently unavailable.',
        hint: 'Your device GPS and SOS features continue working.',
        bannerText: 'Google Maps is currently unavailable.',
      };
  }
}

export function getCategorySearchLabel(category: PlaceCategory): string {
  if (category === 'police') return 'police station';
  if (category === 'hospital') return 'hospital';
  return 'fire station';
}

export function buildExternalMapsCoordsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildExternalMapsNearbyUrl(
  lat: number,
  lng: number,
  category: PlaceCategory
): string {
  const query = `${getCategorySearchLabel(category)} near ${lat.toFixed(5)},${lng.toFixed(5)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
