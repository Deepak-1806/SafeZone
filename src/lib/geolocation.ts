export type GeoStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'error';

export type GeoPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported' | 'unknown';

export type GeoErrorKind =
  | 'none'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported'
  | 'insecure'
  | 'policy';

export interface GeolocationErrorLike {
  code?: number;
  message?: string;
  PERMISSION_DENIED?: number;
  POSITION_UNAVAILABLE?: number;
  TIMEOUT?: number;
}

export interface GeolocationErrorInfo {
  kind: Exclude<GeoErrorKind, 'none'>;
  status: Extract<GeoStatus, 'denied' | 'error'>;
  permissionState: GeoPermissionState;
  message: string;
}

export interface PermissionStep {
  label: string;
  detail: string;
}

export const HIGH_ACCURACY_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 10000,
};

export const LOW_ACCURACY_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 15000,
  maximumAge: 60000,
};

export const WATCH_HIGH_ACCURACY_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 5000,
};

export const WATCH_LOW_ACCURACY_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 20000,
  maximumAge: 15000,
};

export function isLocalhostHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '[::1]' ||
    normalized.endsWith('.localhost')
  );
}

export function isGeolocationSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.geolocation) &&
    typeof navigator.geolocation.getCurrentPosition === 'function'
  );
}

export function isGeolocationSecureContext(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.isSecureContext === true) return true;
  if (window.location?.protocol === 'https:') return true;
  return isLocalhostHostname(window.location?.hostname || '');
}

export function isPermissionsPolicyMessage(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('permissions policy') ||
    lower.includes('feature policy') ||
    lower.includes('origin does not have permission') ||
    lower.includes('disallowed by permissions') ||
    lower.includes('disabled in this document')
  );
}

export function isInsecureOriginMessage(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('only secure origins') ||
    lower.includes('secure context') ||
    lower.includes('https')
  );
}

export function classifyGeolocationError(err: GeolocationErrorLike): GeolocationErrorInfo {
  const msg = typeof err?.message === 'string' ? err.message : '';
  const code = err?.code;
  const deniedCode = typeof err?.PERMISSION_DENIED === 'number' ? err.PERMISSION_DENIED : 1;
  const unavailableCode = typeof err?.POSITION_UNAVAILABLE === 'number' ? err.POSITION_UNAVAILABLE : 2;
  const timeoutCode = typeof err?.TIMEOUT === 'number' ? err.TIMEOUT : 3;

  if (isPermissionsPolicyMessage(msg)) {
    return {
      kind: 'policy',
      status: 'denied',
      permissionState: 'denied',
      message:
        'Location access is blocked by this embedded frame or preview permissions policy. Open SafeZone in its own browser tab over HTTPS to grant GPS permission.',
    };
  }

  if (isInsecureOriginMessage(msg) && code === deniedCode) {
    return {
      kind: 'insecure',
      status: 'error',
      permissionState: 'unknown',
      message:
        'Location requires a secure connection (HTTPS or localhost). Open SafeZone using https:// and try again.',
    };
  }

  if (code === deniedCode) {
    return {
      kind: 'denied',
      status: 'denied',
      permissionState: 'denied',
      message:
        'Location permission was denied. Enable location access in your browser settings, then tap Retry Location.',
    };
  }

  if (code === timeoutCode) {
    return {
      kind: 'timeout',
      status: 'error',
      permissionState: 'unknown',
      message:
        'Location request timed out. Move near a window or outdoors, ensure device Location Services are turned on, and tap Retry Location.',
    };
  }

  if (code === unavailableCode) {
    return {
      kind: 'unavailable',
      status: 'error',
      permissionState: 'unknown',
      message:
        'Your device could not determine a GPS position right now. Turn on device Location Services / Wi-Fi and try again.',
    };
  }

  return {
    kind: 'unavailable',
    status: 'error',
    permissionState: 'unknown',
    message:
      'Unable to read your device GPS location right now. Ensure Location Services are enabled and try again.',
  };
}

export function shouldFallbackToLowAccuracy(
  kind: GeoErrorKind,
  usedHighAccuracy: boolean
): boolean {
  return usedHighAccuracy && (kind === 'timeout' || kind === 'unavailable');
}

export function isValidGpsCoordinates(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function getPermissionStateLabel(state: GeoPermissionState): string {
  switch (state) {
    case 'granted':
      return 'Granted';
    case 'denied':
      return 'Denied';
    case 'prompt':
      return 'Pending';
    case 'unsupported':
      return 'Unsupported';
    default:
      return 'Not checked';
  }
}

export function getLocationPermissionSteps(kind: GeoErrorKind): PermissionStep[] {
  if (kind === 'policy') {
    return [
      {
        label: 'Embedded view restriction',
        detail: 'Some preview frames block GPS access even when browser permission is allowed.',
      },
      {
        label: 'Open directly in Chrome',
        detail: 'Open the SafeZone URL directly in a standalone browser tab over HTTPS and tap Enable Location.',
      },
    ];
  }

  if (kind === 'insecure') {
    return [
      {
        label: 'Use HTTPS or localhost',
        detail: 'Browsers disable GPS on plain http:// sites. Open SafeZone over https:// to enable location.',
      },
    ];
  }

  if (kind === 'unsupported') {
    return [
      {
        label: 'Browser not supported',
        detail: 'Open SafeZone in an up-to-date version of Chrome on Android or desktop.',
      },
    ];
  }

  return [
    {
      label: 'Desktop Chrome',
      detail: 'Click the tune / lock icon next to the address bar → Location → Allow → reload this page.',
    },
    {
      label: 'Android Chrome',
      detail: 'Tap the tune / lock icon in the address bar → Permissions → Location → Allow. Also make sure phone Location (GPS) is turned ON.',
    },
  ];
}
