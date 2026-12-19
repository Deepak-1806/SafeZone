import type { RegionCode } from './types';

// Exact constraints mirrored from firebase-blueprint.json
export const SCHEMA_LIMITS = {
  UID_MAX: 128,
  SHORT_ID_MAX: 64,
  SHARE_ID_MIN: 20,
  SHARE_ID_MAX: 64,
  DISPLAY_NAME_MAX: 80,
  EMAIL_MAX: 160,
  PHONE_MIN: 5,
  PHONE_MAX: 24,
  RELATIONSHIP_MAX: 40,
  NOTES_MAX: 200,
  SOS_MESSAGE_MAX: 280,
  SHARE_MESSAGE_MAX: 240,
  SENDER_LABEL_MAX: 60,
  NOTIFIED_COUNT_MAX: 50,
} as const;

export const VALID_REGIONS: RegionCode[] = ['US', 'IN', 'UK', 'EU', 'AU', 'CA'];

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const PHONE_PATTERN = /^[+]?[0-9\s\-().]{5,24}$/;
export const OPTIONAL_PHONE_PATTERN = /^[+]?[0-9\s\-().]{0,24}$/;
export const EMAIL_BASIC_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function clampText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function generateShortId(prefix = 'id'): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
  return `${prefix}_${token}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, SCHEMA_LIMITS.SHORT_ID_MAX);
}

export function generateShareToken(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(28);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export const INDIAN_PHONE_PATTERN = /^\+91 [0-9]{10}$/;

/**
 * Normalizes raw user input or paste into at most 10 Indian mobile digits.
 * Strips non-digits and removes an accidentally pasted leading +91/91 (when 12 digits)
 * or leading 0 (when 11 digits) so users cannot accidentally save a duplicate country code.
 */
export function normalizeIndianPhoneDigits(raw: string): {
  digits: string;
  strippedPrefix: boolean;
} {
  let stripped = raw.replace(/\D/g, '');
  let strippedPrefix = false;
  if (raw.trim().startsWith('+91')) {
    stripped = raw.trim().slice(3).replace(/\D/g, '');
    strippedPrefix = true;
  } else if (stripped.length === 12 && stripped.startsWith('91')) {
    stripped = stripped.slice(2);
    strippedPrefix = true;
  } else if (stripped.length === 11 && stripped.startsWith('0')) {
    stripped = stripped.slice(1);
    strippedPrefix = true;
  }
  return {
    digits: stripped.slice(0, 10),
    strippedPrefix,
  };
}

export function extractIndianDigits(phone: string): string {
  return normalizeIndianPhoneDigits(phone).digits;
}

export function formatIndianPhone(digits: string): string {
  const clean = digits.replace(/\D/g, '').slice(0, 10);
  return clean ? `+91 ${clean}` : '';
}

export function formatDisplayPhone(phone: string): string {
  const trimmed = phone.trim();
  const compact = trimmed.replace(/[\s\-()]/g, '');
  if (/^\+91\d{10}$/.test(compact)) {
    return `+91 ${compact.slice(3)}`;
  }
  if (/^\d{10}$/.test(compact)) {
    return `+91 ${compact}`;
  }
  return trimmed;
}

export function validateIndianPhoneDigits(digits: string): string | null {
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 0) {
    return 'Enter a 10-digit Indian mobile number after +91.';
  }
  if (clean.length !== 10) {
    return `Enter exactly 10 digits after +91 (${clean.length}/10 entered).`;
  }
  return null;
}

export function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (typeof uaData?.mobile === 'boolean') return uaData.mobile;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|IEMobile|Opera Mini|Mobile/i.test(ua);
}

/**
 * Safely triggers the device phone dialler with the given emergency number
 * via a temporary tel: anchor click (never calls window.open/alert).
 */
export function triggerPhoneDialer(phoneNumber: string): boolean {
  if (typeof document === 'undefined') return false;
  const digits = phoneNumber.replace(/[^\d+]/g, '');
  if (!digits) return false;
  try {
    const link = document.createElement('a');
    link.href = `tel:${digits}`;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}

export function validateContactInput(input: {
  name: string;
  relationship: string;
  phone: string;
  email: string;
  notes: string;
}): string | null {
  const name = input.name.trim();
  const relationship = input.relationship.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  const notes = input.notes.trim();

  if (name.length < 1 || name.length > SCHEMA_LIMITS.DISPLAY_NAME_MAX) {
    return `Name must be between 1 and ${SCHEMA_LIMITS.DISPLAY_NAME_MAX} characters.`;
  }
  if (relationship.length < 1 || relationship.length > SCHEMA_LIMITS.RELATIONSHIP_MAX) {
    return `Relationship must be between 1 and ${SCHEMA_LIMITS.RELATIONSHIP_MAX} characters.`;
  }
  if (!INDIAN_PHONE_PATTERN.test(phone)) {
    return 'Enter exactly 10 digits after +91 (format: +91 XXXXXXXXXX).';
  }
  if (email.length > 0 && (email.length > SCHEMA_LIMITS.EMAIL_MAX || !EMAIL_BASIC_PATTERN.test(email))) {
    return 'Enter a valid email address or leave the email field empty.';
  }
  if (notes.length > SCHEMA_LIMITS.NOTES_MAX) {
    return `Notes must be ${SCHEMA_LIMITS.NOTES_MAX} characters or fewer.`;
  }
  return null;
}

export const AUTH_LIMITS = {
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 128,
} as const;

export function validateEmailInput(emailRaw: string): string | null {
  const email = emailRaw.trim();
  if (!email) return 'Enter your email address.';
  if (email.length > SCHEMA_LIMITS.EMAIL_MAX || !EMAIL_BASIC_PATTERN.test(email)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validateSignInInput(input: { email: string; password: string }): string | null {
  const emailError = validateEmailInput(input.email);
  if (emailError) return emailError;
  if (!input.password) return 'Enter your password.';
  return null;
}

export function validateSignUpInput(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  const name = input.fullName.trim();
  if (name.length < 2) return 'Enter your full name (at least 2 characters).';
  if (name.length > SCHEMA_LIMITS.DISPLAY_NAME_MAX) {
    return `Full name must be ${SCHEMA_LIMITS.DISPLAY_NAME_MAX} characters or fewer.`;
  }
  const emailError = validateEmailInput(input.email);
  if (emailError) return emailError;
  if (input.password.length < AUTH_LIMITS.PASSWORD_MIN) {
    return `Password must be at least ${AUTH_LIMITS.PASSWORD_MIN} characters long.`;
  }
  if (input.password.length > AUTH_LIMITS.PASSWORD_MAX) {
    return `Password must be ${AUTH_LIMITS.PASSWORD_MAX} characters or fewer.`;
  }
  if (input.password !== input.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function mapFirebaseAuthError(error: unknown, fallback: string): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 8 characters with letters and numbers).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support if this seems incorrect.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not yet enabled for this Firebase project. Enable it in Firebase Console under Authentication > Sign-in method.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase sign-in.';
    default:
      return fallback;
  }
}

export function buildGoogleMapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildSafePhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
}

export function buildSmsHref(phones: string[], body: string): string {
  const cleaned = phones.map((p) => p.replace(/[^\d+]/g, '')).filter(Boolean);
  const recipient = cleaned.join(',');
  return `sms:${recipient}?body=${encodeURIComponent(body)}`;
}

export function buildWhatsAppHref(phone: string, body: string): string {
  const digitsOnly = phone.replace(/\D/g, '');
  return `https://wa.me/${digitsOnly}?text=${encodeURIComponent(body)}`;
}

export function buildMailtoHref(emails: string[], subject: string, body: string): string {
  const valid = emails.filter((e) => EMAIL_BASIC_PATTERN.test(e.trim())).join(',');
  return `mailto:${valid}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function computeDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

export function formatCoordinates(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function formatDurationMillis(ms: number): string {
  const totalMins = Math.max(1, Math.round(ms / 60000));
  if (totalMins < 60) return `${totalMins} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.floor((Date.now() - timestampMs) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestampMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
