import { DEFAULT_SOS_MESSAGE } from './constants';
import type { EmergencyContact, RegionCode, SosAlertRecord } from './types';

const KEYS = {
  contacts: 'safezone_contacts_v1',
  alerts: 'safezone_alerts_v1',
  region: 'safezone_region_v1',
  sosMessage: 'safezone_sos_message_v1',
} as const;

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadLocalContacts(): EmergencyContact[] {
  if (typeof window === 'undefined') return [];
  return safeParse<EmergencyContact[]>(window.localStorage.getItem(KEYS.contacts), []);
}

export function saveLocalContacts(contacts: EmergencyContact[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.contacts, JSON.stringify(contacts.slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalAlerts(): SosAlertRecord[] {
  if (typeof window === 'undefined') return [];
  return safeParse<SosAlertRecord[]>(window.localStorage.getItem(KEYS.alerts), []);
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
