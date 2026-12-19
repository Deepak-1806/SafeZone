import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  ExternalLink,
  PhoneCall,
  Search,
  ShieldAlert,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import { HELPLINES_BY_REGION } from '../lib/constants';
import type { RegionCode } from '../lib/types';
import {
  buildGoogleMapsLink,
  buildSafePhoneHref,
  formatCoordinates,
  formatRelativeTime,
  SCHEMA_LIMITS,
} from '../lib/validation';
import { SosNotificationsPanel } from './SosNotificationsPanel';

type FilterTab = 'all' | 'active' | 'resolved';

export function AlertsView() {
  const {
    alerts,
    activeAlert,
    resolveAlert,
    deleteAlert,
    regionCode,
    setRegionCode,
    defaultSosMessage,
    setDefaultSosMessage,
    sosNotificationPayload,
    sosNotifications,
    markContactNotificationOpened,
    isSharingLive,
    showToast,
    sirenActive,
    audioMuted,
    toggleAudioMuted,
    toggleSiren,
  } = useSafeZone();

  const [filter, setFilter] = useState<FilterTab>('all');
  const [queryText, setQueryText] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draftSosMessage, setDraftSosMessage] = useState(defaultSosMessage);
  const [savedMsgFlag, setSavedMsgFlag] = useState(false);

  useEffect(() => {
    setDraftSosMessage(defaultSosMessage);
  }, [defaultSosMessage]);

  const regionInfo = HELPLINES_BY_REGION[regionCode];

  const filteredAlerts = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return alerts.filter((item) => {
      if (filter === 'active' && item.status !== 'active') return false;
      if (filter === 'resolved' && item.status === 'active') return false;
      if (!q) return true;
      return (
        item.note.toLowerCase().includes(q) ||
        item.resolutionNote.toLowerCase().includes(q) ||
        item.triggerType.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
      );
    });
  }, [alerts, filter, queryText]);

  const handleCloseAlert = async (id: string, status: 'resolved' | 'cancelled') => {
    setBusyId(id);
    try {
      await resolveAlert(id, resolutionNote || (status === 'resolved' ? 'Marked safe' : 'False alarm cancelled'), status);
      setResolutionNote('');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSosMessage = async () => {
    await setDefaultSosMessage(draftSosMessage);
    setSavedMsgFlag(true);
    window.setTimeout(() => setSavedMsgFlag(false), 1800);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
          SOS Alerts &amp; Helplines
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Review active alerts, incident history, default distress message, and official regional emergency numbers.
        </p>
      </div>

      {/* Active alert management */}
      {activeAlert && (
        <section className="bg-red-50 border border-red-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-red-950">
                  {activeAlert.triggerType === 'sos' ? 'SOS ACTIVE' : 'Active Check-In'}
                </h2>
                <p className="text-sm text-red-900 mt-1 leading-relaxed">{activeAlert.note}</p>
                <p className="text-xs text-red-800 mt-1 font-mono tabular-nums">
                  Emergency: 112 · Started {formatRelativeTime(activeAlert.createdAtMs)}
                  {activeAlert.lat !== 0 && ` · ${formatCoordinates(activeAlert.lat, activeAlert.lng)}`}
                  {` · Live share: ${isSharingLive ? 'Active' : 'Paused'}`}
                </p>
              </div>
            </div>
            <a
              href={buildSafePhoneHref('112')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <PhoneCall className="w-4 h-4" />
              Call 112
            </a>
          </div>

          <SosNotificationsPanel
            payload={sosNotificationPayload}
            records={sosNotifications}
            onMarkOpened={markContactNotificationOpened}
            onCopyText={(text, label) => {
              void navigator.clipboard
                ?.writeText(text)
                .then(() => showToast(label))
                .catch(() => showToast('Copy unavailable in this browser'));
            }}
            compact
          />

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <input
              type="text"
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              maxLength={SCHEMA_LIMITS.SOS_MESSAGE_MAX}
              placeholder="Resolution note (e.g. Safe with family)"
              className="flex-1 bg-white border border-red-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 min-h-[44px]"
            />
            <button
              type="button"
              disabled={busyId === activeAlert.id}
              onClick={() => void handleCloseAlert(activeAlert.id, 'resolved')}
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors min-h-[44px] cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              Mark Safe
            </button>
            <button
              type="button"
              disabled={busyId === activeAlert.id}
              onClick={() => void handleCloseAlert(activeAlert.id, 'cancelled')}
              className="px-5 py-2.5 rounded-lg border border-red-300 bg-white hover:bg-red-100/50 text-red-900 text-sm font-medium transition-colors min-h-[44px] cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              Cancel Alert
            </button>
          </div>

          <div className="pt-3 border-t border-red-200/70 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-red-900/80 mr-1">Optional manual audio (off by default):</span>
            <button
              type="button"
              onClick={toggleSiren}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors min-h-[34px] cursor-pointer ${
                sirenActive
                  ? 'bg-red-700 text-white hover:bg-red-800'
                  : 'bg-white border border-red-200 text-red-900 hover:bg-red-100/60'
              }`}
            >
              {sirenActive ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {sirenActive ? 'Stop Siren' : 'Play Siren'}
            </button>
            {sirenActive && (
              <button
                type="button"
                onClick={toggleAudioMuted}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-900 hover:bg-red-100/50 transition-colors min-h-[34px] cursor-pointer"
              >
                {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume1 className="w-3.5 h-3.5" />}
                {audioMuted ? 'Unmute' : 'Mute'}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Incident History */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(['all', 'active', 'resolved'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Events' : tab === 'active' ? 'Active' : 'Closed'}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Filter history..."
              aria-label="Filter incident history"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 min-h-[40px]"
            />
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="p-12 text-center">
            <BellRing className="w-7 h-7 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">No incident records found</p>
            <p className="text-xs text-slate-500 mt-1">
              Triggered SOS alerts and logged safety check-ins appear here with timestamps and locations.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredAlerts.map((item) => (
              <div
                key={item.id}
                className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:bg-slate-50/60 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">
                      {item.triggerType === 'sos' ? 'SOS Alert' : 'Safety Check-In'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium ${
                        item.status === 'active'
                          ? 'text-red-700'
                          : item.status === 'resolved'
                            ? 'text-teal-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {item.status === 'active'
                        ? 'Active'
                        : item.status === 'resolved'
                          ? 'Resolved (Safe)'
                          : 'Cancelled'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatRelativeTime(item.createdAtMs)}</span>
                  </div>
                  <p className="text-sm text-slate-800 mt-1 leading-relaxed">{item.note}</p>
                  {item.resolutionNote && (
                    <p className="text-xs text-slate-500 mt-1">Outcome: {item.resolutionNote}</p>
                  )}
                  {(item.lat !== 0 || item.lng !== 0) && (
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      {formatCoordinates(item.lat, item.lng)}
                      {item.accuracyMeters > 0 ? ` · ±${item.accuracyMeters} m` : ''}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(item.lat !== 0 || item.lng !== 0) && (
                    <a
                      href={buildGoogleMapsLink(item.lat, item.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 min-h-[40px]"
                    >
                      Location
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {item.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => void deleteAlert(item.id)}
                      aria-label="Delete incident record"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Default SOS Message & Official Helplines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Default SOS message
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Automatically included with your GPS coordinates when an SOS alert is triggered.
            </p>
          </div>
          <textarea
            rows={4}
            maxLength={SCHEMA_LIMITS.SOS_MESSAGE_MAX}
            value={draftSosMessage}
            onChange={(e) => setDraftSosMessage(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 resize-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {draftSosMessage.length}/{SCHEMA_LIMITS.SOS_MESSAGE_MAX}
            </span>
            <button
              type="button"
              onClick={() => void handleSaveSosMessage()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors min-h-[40px] cursor-pointer"
            >
              {savedMsgFlag ? <Check className="w-4 h-4" /> : null}
              {savedMsgFlag ? 'Saved' : 'Save Message'}
            </button>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Official emergency helplines
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Direct dial numbers for public dispatch and women&apos;s safety support lines.
              </p>
            </div>
            <select
              aria-label="Select region for emergency helplines"
              value={regionCode}
              onChange={(e) => void setRegionCode(e.target.value as RegionCode)}
              className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 min-h-[40px] cursor-pointer"
            >
              {Object.values(HELPLINES_BY_REGION).map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100">
            {regionInfo.numbers.map((entry) => (
              <div
                key={`${regionCode}-${entry.number}`}
                className="py-3.5 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{entry.label}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{entry.description}</div>
                </div>
                <a
                  href={buildSafePhoneHref(entry.number)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono font-semibold text-slate-900 hover:bg-slate-50 transition-colors tabular-nums whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-red-600" />
                  {entry.number}
                </a>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
