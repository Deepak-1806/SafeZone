import type { EmergencyContact, LatLngPoint } from './types';
import {
  buildGoogleMapsLink,
  buildMailtoHref,
  buildSmsHref,
  buildWhatsAppHref,
  EMAIL_BASIC_PATTERN,
  formatCoordinates,
  formatDisplayPhone,
} from './validation';

export type NotificationChannel = 'sms' | 'whatsapp' | 'email';

export type ContactNotificationStatus =
  | 'prepared'
  | 'opened_sms'
  | 'opened_whatsapp'
  | 'opened_email'
  | 'sent'
  | 'failed'
  | 'no_channel';

export type AutomatedDeliveryState = 'not_configured' | 'failed';

export interface SosNotificationInput {
  userName: string;
  alertStatus: 'SOS ACTIVE';
  timestampMs: number;
  note?: string;
  position: LatLngPoint | null;
  liveShareUrl: string | null;
}

export interface SosNotificationPayload {
  userName: string;
  alertStatus: 'SOS ACTIVE';
  timestampMs: number;
  formattedDateTime: string;
  isoTimestamp: string;
  coordinatesText: string | null;
  googleMapsUrl: string | null;
  liveShareUrl: string | null;
  messageText: string;
  emailSubject: string;
}

export interface ContactNotificationRecord {
  contactId: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  isPrimary: boolean;
  status: ContactNotificationStatus;
  lastChannel: NotificationChannel | null;
  statusLabel: string;
  statusDetail: string;
  smsHref: string | null;
  whatsappHref: string | null;
  mailtoHref: string | null;
  updatedAtMs: number;
}

export function formatAlertTimestamp(timestampMs: number): string {
  const safeMs = Number.isFinite(timestampMs) ? timestampMs : Date.now();
  return new Date(safeMs).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function buildSosNotificationPayload(
  input: SosNotificationInput
): SosNotificationPayload {
  const userName = input.userName.trim() || 'SafeZone User';
  const safeTimestampMs = Number.isFinite(input.timestampMs) ? input.timestampMs : Date.now();
  const formattedDateTime = formatAlertTimestamp(safeTimestampMs);
  const isoTimestamp = new Date(safeTimestampMs).toISOString();

  const hasValidCoords =
    input.position !== null &&
    Number.isFinite(input.position.lat) &&
    Number.isFinite(input.position.lng);

  const coordinatesText = hasValidCoords
    ? `${formatCoordinates(input.position!.lat, input.position!.lng)}${
        input.position!.accuracyMeters > 0 ? ` (±${Math.round(input.position!.accuracyMeters)}m)` : ''
      }`
    : null;

  const googleMapsUrl = hasValidCoords
    ? buildGoogleMapsLink(input.position!.lat, input.position!.lng)
    : null;

  const liveShareUrl =
    input.liveShareUrl && /^https?:\/\//i.test(input.liveShareUrl.trim())
      ? input.liveShareUrl.trim()
      : null;

  const lines: string[] = [
    `EMERGENCY ALERT: ${input.alertStatus}`,
    `Name: ${userName}`,
    `Status: ${input.alertStatus}`,
    `Date & Time: ${formattedDateTime}`,
  ];

  const customNote = input.note?.trim();
  if (customNote) {
    lines.push(`Message: ${customNote}`);
  }

  if (coordinatesText) {
    lines.push(`GPS Coordinates: ${coordinatesText}`);
  } else {
    lines.push('GPS Coordinates: Unavailable (location permission not active)');
  }

  if (googleMapsUrl) {
    lines.push(`Google Maps: ${googleMapsUrl}`);
  }

  if (liveShareUrl) {
    lines.push(`Live Location Link: ${liveShareUrl}`);
  }

  lines.push('Emergency number (India): 112');

  return {
    userName,
    alertStatus: input.alertStatus,
    timestampMs: safeTimestampMs,
    formattedDateTime,
    isoTimestamp,
    coordinatesText,
    googleMapsUrl,
    liveShareUrl,
    messageText: lines.join('\n'),
    emailSubject: `SOS ACTIVE — Emergency alert from ${userName}`,
  };
}

export function getStatusLabel(status: ContactNotificationStatus): string {
  switch (status) {
    case 'sent':
      return 'Notification sent';
    case 'opened_sms':
      return 'SMS app opened';
    case 'opened_whatsapp':
      return 'WhatsApp opened';
    case 'opened_email':
      return 'Email app opened';
    case 'failed':
      return 'Delivery failed';
    case 'no_channel':
      return 'Missing phone/email';
    case 'prepared':
    default:
      return 'Prepared — not sent';
  }
}

export function getStatusDetail(status: ContactNotificationStatus): string {
  switch (status) {
    case 'sent':
      return 'Confirmed by delivery server.';
    case 'opened_sms':
      return 'Confirm and press Send in your SMS app. SafeZone cannot verify SMS delivery.';
    case 'opened_whatsapp':
      return 'Confirm and press Send in WhatsApp. SafeZone cannot verify message delivery.';
    case 'opened_email':
      return 'Confirm and press Send in your email app. SafeZone cannot verify email delivery.';
    case 'failed':
      return 'Automated delivery failed. Use SMS, WhatsApp, or Email below to send manually.';
    case 'no_channel':
      return 'Add a valid +91 phone number or email address for this contact.';
    case 'prepared':
    default:
      return 'No automated SMS/WhatsApp/push service is configured. Tap SMS, WhatsApp, or Email to send manually.';
  }
}

/**
 * Builds an honest per-contact notification status list.
 * Preserves user-opened app handoff states across live GPS/link refreshes.
 * Never marks a contact as "sent" without a real server-side delivery confirmation.
 */
export function buildContactNotificationRecords(
  contacts: EmergencyContact[],
  payload: SosNotificationPayload,
  previousRecords: ContactNotificationRecord[] = []
): ContactNotificationRecord[] {
  const prevById = new Map(previousRecords.map((rec) => [rec.contactId, rec]));
  const sorted = [...contacts].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

  return sorted.map((contact) => {
    const cleanPhone = contact.phone.replace(/[^\d+]/g, '');
    const cleanEmail = contact.email.trim();
    const hasPhone = cleanPhone.length >= 10;
    const hasEmail = EMAIL_BASIC_PATTERN.test(cleanEmail);

    const smsHref = hasPhone ? buildSmsHref([cleanPhone], payload.messageText) : null;
    const whatsappHref = hasPhone ? buildWhatsAppHref(cleanPhone, payload.messageText) : null;
    const mailtoHref = hasEmail
      ? buildMailtoHref([cleanEmail], payload.emailSubject, payload.messageText)
      : null;

    const prev = prevById.get(contact.id);
    let status: ContactNotificationStatus;
    let lastChannel: NotificationChannel | null = prev?.lastChannel ?? null;
    let updatedAtMs = prev?.updatedAtMs ?? payload.timestampMs;

    if (!hasPhone && !hasEmail) {
      status = 'no_channel';
      lastChannel = null;
    } else if (
      prev &&
      (prev.status === 'opened_sms' ||
        prev.status === 'opened_whatsapp' ||
        prev.status === 'opened_email' ||
        prev.status === 'sent' ||
        prev.status === 'failed')
    ) {
      status = prev.status;
    } else {
      status = 'prepared';
    }

    return {
      contactId: contact.id,
      name: contact.name,
      relationship: contact.relationship,
      phone: formatDisplayPhone(contact.phone),
      email: cleanEmail,
      isPrimary: contact.isPrimary,
      status,
      lastChannel,
      statusLabel: getStatusLabel(status),
      statusDetail: getStatusDetail(status),
      smsHref,
      whatsappHref,
      mailtoHref,
      updatedAtMs,
    };
  });
}

export function transitionContactRecordToOpened(
  records: ContactNotificationRecord[],
  contactId: string,
  channel: NotificationChannel,
  nowMs = Date.now()
): ContactNotificationRecord[] {
  const nextStatus: ContactNotificationStatus =
    channel === 'sms'
      ? 'opened_sms'
      : channel === 'whatsapp'
        ? 'opened_whatsapp'
        : 'opened_email';

  return records.map((rec) => {
    if (rec.contactId !== contactId) return rec;
    // Never downgrade a server-confirmed 'sent' record
    if (rec.status === 'sent') return rec;
    return {
      ...rec,
      status: nextStatus,
      lastChannel: channel,
      statusLabel: getStatusLabel(nextStatus),
      statusDetail: getStatusDetail(nextStatus),
      updatedAtMs: nowMs,
    };
  });
}

export function summarizeNotificationCounts(records: ContactNotificationRecord[]): {
  total: number;
  sent: number;
  opened: number;
  prepared: number;
  failed: number;
} {
  let sent = 0;
  let opened = 0;
  let prepared = 0;
  let failed = 0;

  for (const rec of records) {
    if (rec.status === 'sent') sent += 1;
    else if (
      rec.status === 'opened_sms' ||
      rec.status === 'opened_whatsapp' ||
      rec.status === 'opened_email'
    ) {
      opened += 1;
    } else if (rec.status === 'failed' || rec.status === 'no_channel') {
      failed += 1;
    } else {
      prepared += 1;
    }
  }

  return {
    total: records.length,
    sent,
    opened,
    prepared,
    failed,
  };
}
