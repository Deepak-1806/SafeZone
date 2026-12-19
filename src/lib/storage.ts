import { DEFAULT_SOS_MESSAGE } from './constants';
import type { EmergencyContact, RegionCode, SosAlertRecord } from './types';

const KEYS = {
  contacts: 'safezone_contacts_v1',
  alerts: 'safezone_alerts_v1',
  region: 'safezone_region_v1',
  sosMessage: 'safezone_sos_message_v1',
  guestMode: 'safezone_guest_mode_v1',
} as const;

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function sortContacts(list: EmergencyContact[]): EmergencyContact[] {
  return [...list].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name)
  );
}

export function loadLocalContacts(): EmergencyContact[] {
  if (typeof window === 'undefined') return [];
  const raw = safeParse<unknown>(window.localStorage.getItem(KEYS.contacts), []);
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter(
    (item): item is EmergencyContact =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as EmergencyContact).id === 'string' &&
      typeof (item as EmergencyContact).name === 'string' &&
      typeof (item as EmergencyContact).phone === 'string'
  );
  return sortContacts(valid);
}

export function saveLocalContacts(contacts: EmergencyContact[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.contacts, JSON.stringify(sortContacts(contacts).slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalAlerts(): SosAlertRecord[] {
  if (typeof window === 'undefined') return [];
  const raw = safeParse<unknown>(window.localStorage.getItem(KEYS.alerts), []);
  return Array.isArray(raw) ? (raw as SosAlertRecord[]) : [];
}

export function saveLocalAlerts(alerts: SosAlertRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.alerts, JSON.stringify(alerts.slice(0, 100)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalRegion(): RegionCode {
  if (typeof window === 'undefined') return 'IN';
  const stored = window.localStorage.getItem(KEYS.region);
  if (stored === 'IN' || stored === 'US' || stored === 'UK' || stored === 'EU' || stored === 'AU' || stored === 'CA') {
    return stored;
  }
  return 'IN';
}

export function saveLocalRegion(region: RegionCode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.region, region);
  } catch {
    // Ignore
  }
}

export function loadLocalSosMessage(): string {
  if (typeof window === 'undefined') return DEFAULT_SOS_MESSAGE;
  return window.localStorage.getItem(KEYS.sosMessage) || DEFAULT_SOS_MESSAGE;
}

export function saveLocalSosMessage(message: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.sosMessage, message.slice(0, 280));
  } catch {
    // Ignore
  }
}

export function loadGuestMode(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(KEYS.guestMode) === 'true';
}

export function saveGuestMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.guestMode, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  // Match equivalent Indian numbers (+919876543210, 919876543210, 09876543210, 9876543210)
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export interface MigrationPlan {
  toImport: EmergencyContact[];
  duplicates: EmergencyContact[];
}

/**
 * Splits local guest contacts into new contacts to import vs duplicates already
 * present in the user's Firestore account. Never overwrites existing account records.
 */
export function planGuestContactMigration(
  localContacts: EmergencyContact[],
  existingAccountContacts: EmergencyContact[]
): MigrationPlan {
  const existingPhones = new Set(
    existingAccountContacts
      .map((c) => normalizePhoneKey(c.phone))
      .filter((key) => key.length >= 7)
  );
  const existingNameEmail = new Set(
    existingAccountContacts
      .filter((c) => c.email?.trim())
      .map((c) => `${c.name.trim().toLowerCase()}|${c.email.trim().toLowerCase()}`)
  );

  const seenLocalPhones = new Set<string>();
  const toImport: EmergencyContact[] = [];
  const duplicates: EmergencyContact[] = [];

  for (const contact of localContacts) {
    const phoneKey = normalizePhoneKey(contact.phone);
    const nameEmailKey = contact.email?.trim()
      ? `${contact.name.trim().toLowerCase()}|${contact.email.trim().toLowerCase()}`
      : '';

    const matchesExistingPhone = phoneKey.length >= 7 && existingPhones.has(phoneKey);
    const matchesExistingEmail = Boolean(nameEmailKey) && existingNameEmail.has(nameEmailKey);
    const matchesEarlierLocal = phoneKey.length >= 7 && seenLocalPhones.has(phoneKey);

    if (matchesExistingPhone || matchesExistingEmail || matchesEarlierLocal) {
      duplicates.push(contact);
      continue;
    }

    if (phoneKey.length >= 7) {
      seenLocalPhones.add(phoneKey);
    }
    toImport.push(contact);
  }

  return { toImport, duplicates };
}
