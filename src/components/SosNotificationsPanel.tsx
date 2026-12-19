import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Mail,
  MessageSquare,
  Send,
  Users,
} from 'lucide-react';
import type {
  ContactNotificationRecord,
  NotificationChannel,
  SosNotificationPayload,
} from '../lib/notifications';
import { summarizeNotificationCounts } from '../lib/notifications';
import { buildSmsHref } from '../lib/validation';

interface SosNotificationsPanelProps {
  payload: SosNotificationPayload | null;
  records: ContactNotificationRecord[];
  onMarkOpened: (contactId: string, channel: NotificationChannel) => void;
  onAddContacts?: () => void;
  onCopyText: (text: string, label: string) => void;
  compact?: boolean;
}

function badgeClassName(status: ContactNotificationRecord['status']): string {
  switch (status) {
    case 'sent':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'opened_sms':
    case 'opened_whatsapp':
    case 'opened_email':
      return 'bg-sky-50 text-sky-900 border-sky-200';
    case 'failed':
    case 'no_channel':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'prepared':
    default:
      return 'bg-amber-50 text-amber-900 border-amber-200';
  }
}

export function SosNotificationsPanel({
  payload,
  records,
  onMarkOpened,
  onAddContacts,
  onCopyText,
  compact = false,
}: SosNotificationsPanelProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  const summary = summarizeNotificationCounts(records);
  const allPhones = records.map((r) => r.phone).filter(Boolean);

  const handleCopy = () => {
    if (!payload) return;
    onCopyText(payload.messageText, 'Emergency alert message copied');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-white border border-red-200 rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="w-4 h-4 text-slate-800 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">
              Emergency contacts notification status
            </h3>
            {summary.total > 0 && (
              <span className="text-[11px] font-mono font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded px-2 py-0.5 tabular-nums">
                {summary.sent} sent · {summary.opened} opened · {summary.prepared} prepared
              </span>
            )}
          </div>
          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2 leading-snug">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              <strong>Not sent automatically:</strong> No automated SMS, WhatsApp, or push delivery service is configured on this app. Tap SMS, WhatsApp, or Email for each contact and press Send in that app.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {payload && allPhones.length > 1 && (
            <a
              href={buildSmsHref(allPhones, payload.messageText)}
              onClick={() => {
                records.forEach((r) => {
                  if (r.smsHref) onMarkOpened(r.contactId, 'sms');
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors min-h-[38px]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              SMS All
            </a>
          )}
          {payload && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors min-h-[38px] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Alert'}
            </button>
          )}
        </div>
      </div>

      {/* Per-contact list */}
      {records.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-lg p-4 text-center space-y-2">
          <p className="text-xs font-semibold text-slate-800">
            No saved emergency contacts found.
          </p>
          <p className="text-[11px] text-slate-500">
            Add trusted +91 contacts so SafeZone can prepare emergency alerts with your GPS and live link.
          </p>
          {onAddContacts && (
            <button
              type="button"
              onClick={onAddContacts}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Add Emergency Contacts
            </button>
          )}
        </div>
      ) : (
        <div className={`divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden ${compact ? 'max-h-64 overflow-y-auto' : ''}`}>
          {records.map((rec) => (
            <div
              key={rec.contactId}
              className="p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 bg-white"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {rec.name}
                  </span>
                  <span className="text-[11px] text-slate-500">{rec.relationship}</span>
                  {rec.isPrimary && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-teal-800 bg-teal-50 border border-teal-200 rounded px-1.5 py-0.5">
                      Primary
                    </span>
                  )}
                  <span
                    className={`text-[11px] font-semibold border rounded px-2 py-0.5 ${badgeClassName(rec.status)}`}
                  >
                    {rec.statusLabel}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-500 tabular-nums truncate">
                  {rec.phone || 'No phone'}
                  {rec.email ? ` · ${rec.email}` : ''}
                </p>
                <p className="text-[11px] text-slate-500 leading-snug">{rec.statusDetail}</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {rec.smsHref && (
                  <a
                    href={rec.smsHref}
                    onClick={() => onMarkOpened(rec.contactId, 'sms')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 min-h-[34px]"
                  >
                    <MessageSquare className="w-3 h-3" />
                    SMS
                  </a>
                )}
                {rec.whatsappHref && (
                  <a
                    href={rec.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onMarkOpened(rec.contactId, 'whatsapp')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-medium hover:bg-emerald-100 min-h-[34px]"
                  >
                    <Send className="w-3 h-3" />
                    WhatsApp
                  </a>
                )}
                {rec.mailtoHref && (
                  <a
                    href={rec.mailtoHref}
                    onClick={() => onMarkOpened(rec.contactId, 'email')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 min-h-[34px]"
                  >
                    <Mail className="w-3 h-3" />
                    Email
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Prepared alert message preview toggle */}
      {payload && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowPreview((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {showPreview ? 'Hide prepared alert message' : 'View prepared alert message'}
          </button>
          {showPreview && (
            <pre className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
              {payload.messageText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
