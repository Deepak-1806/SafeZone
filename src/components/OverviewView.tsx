import { useCallback, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Loader2,
  LocateFixed,
  Phone,
  PhoneCall,
  Radio,
  ShieldAlert,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import {
  HELPLINES_BY_REGION,
  HERO_CITYSCAPE_URL,
  INDIA_EMERGENCY_NUMBER,
} from '../lib/constants';
import type { NavTab, NearbyPlace, RegionCode } from '../lib/types';
import {
  buildSafePhoneHref,
  formatCoordinates,
  formatDistance,
  formatRelativeTime,
} from '../lib/validation';
import { getPermissionStateLabel } from '../lib/geolocation';
import { SafetyMap } from './SafetyMap';
import { SosHoldButton } from './SosHoldButton';
import { SosNotificationsPanel } from './SosNotificationsPanel';

interface OverviewViewProps {
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({ onNavigate }: OverviewViewProps) {
  const {
    user,
    regionCode,
    setRegionCode,
    contacts,
    activeAlert,
    triggerSos,
    resolveAlert,
    position,
    locationSource,
    geoStatus,
    geoPermissionState,
    geoErrorKind,
    geoError,
    requestCurrentPosition,
    isSharingLive,
    shareUrl,
    startLiveShare,
    stopLiveShare,
    buildShareMessage,
    dialerStatus,
    sosNotificationPayload,
    sosNotifications,
    markContactNotificationOpened,
    nearestStations,
    setNearestStations,
    sirenActive,
    audioVolume,
    audioMuted,
    speechSupported,
    setAudioVolume,
    toggleAudioMuted,
    toggleSiren,
    fakeCallCountdown,
    scheduleFakeCall,
    showToast,
    mapsError,
    retryMaps,
  } = useSafeZone();

  const [copiedKey, setCopiedKey] = useState<'location' | 'share' | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolving, setResolving] = useState(false);

  const regionInfo = HELPLINES_BY_REGION[regionCode];
  const primaryStation = nearestStations[0] ?? null;
  const mapCenter = position ? { lat: position.lat, lng: position.lng } : null;

  const handleCopy = useCallback(
    async (text: string, key: 'location' | 'share') => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        showToast(key === 'share' ? 'Live tracking link copied' : 'Location message copied');
        window.setTimeout(() => setCopiedKey(null), 2000);
      } catch {
        showToast('Copy unavailable in this browser');
      }
    },
    [showToast]
  );

  const handlePlacesLoaded = useCallback(
    (places: NearbyPlace[]) => {
      setNearestStations(places);
    },
    [setNearestStations]
  );

  const handleCloseActive = async (nextStatus: 'resolved' | 'cancelled') => {
    if (!activeAlert) return;
    setResolving(true);
    try {
      await resolveAlert(
        activeAlert.id,
        resolveNote || (nextStatus === 'resolved' ? 'Marked safe by user' : 'SOS cancelled by user'),
        nextStatus
      );
      setResolveNote('');
    } finally {
      setResolving(false);
    }
  };

  const copyAlertText = useCallback(
    (text: string, label: string) => {
      void navigator.clipboard
        ?.writeText(text)
        .then(() => showToast(label))
        .catch(() => showToast('Copy unavailable in this browser'));
    },
    [showToast]
  );

  return (
    <div className="space-y-6">
      {/* ACTIVE SOS SCREEN (replaces/leads top immediately when SOS is active) */}
      {activeAlert && (
        <section
          aria-live="assertive"
          className="bg-red-50 border-2 border-red-400 rounded-2xl p-5 md:p-7 space-y-5 shadow-sm"
        >
          {/* Header + Primary 112 Call CTA */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl md:text-2xl font-extrabold tracking-tight text-red-950">
                    {activeAlert.triggerType === 'sos' ? 'SOS ACTIVE' : 'CHECK-IN ACTIVE'}
                  </h1>
                  <span className="text-xs font-mono font-semibold text-red-800 bg-red-100 border border-red-200 rounded-md px-2 py-0.5 tabular-nums">
                    {formatRelativeTime(activeAlert.createdAtMs)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-red-900 mt-1">
                  Emergency number: <span className="font-mono">{INDIA_EMERGENCY_NUMBER}</span>
                </p>
                <p className="text-xs text-red-900/90 mt-1 leading-relaxed">
                  {dialerStatus === 'redirecting' &&
                    'Redirecting you to your phone dialler with 112 ready. Press Call on your phone to connect — calls are never placed automatically.'}
                  {dialerStatus === 'desktop' &&
                    'Emergency calling (112) requires a phone or compatible calling device. Dial 112 directly on your phone or tap Call 112 below.'}
                  {dialerStatus === 'fallback' &&
                    'Could not open the dialler automatically. Tap the Call 112 button below to open your phone dialler and press Call.'}
                  {dialerStatus === 'idle' &&
                    'Tap Call 112 to open your phone dialler with 112 ready. You must press Call manually to contact emergency services.'}
                </p>
              </div>
            </div>

            <a
              href={buildSafePhoneHref(INDIA_EMERGENCY_NUMBER)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-base font-bold transition-colors whitespace-nowrap shrink-0 min-h-[52px] shadow-md shadow-red-600/20"
            >
              <PhoneCall className="w-5 h-5" />
              Call {INDIA_EMERGENCY_NUMBER}
            </a>
          </div>

          {/* Live location sharing & emergency contact notification status */}
          <div className="space-y-3">
            {/* Live Location Sharing Status */}
            <div className="bg-white border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Radio className={`w-4 h-4 ${isSharingLive ? 'text-teal-700' : 'text-amber-600'}`} />
                  Live location sharing status
                </div>
                <p className="text-xs text-slate-700 font-medium">
                  {isSharingLive
                    ? shareUrl
                      ? 'Active — live tracking link ready to share'
                      : 'GPS active on this device (sign in to create a shareable link)'
                    : position
                      ? 'Paused — GPS coordinates available on this device'
                      : 'Unavailable — enable location permission to share live GPS'}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500">
                  {position
                    ? `${formatCoordinates(position.lat, position.lng)}${position.accuracyMeters > 0 ? ` (±${position.accuracyMeters}m)` : ''}`
                    : 'No GPS coordinates yet'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!position && (
                  <button
                    type="button"
                    onClick={() => void requestCurrentPosition()}
                    disabled={geoStatus === 'requesting'}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-300 bg-teal-50 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60 cursor-pointer min-h-[38px]"
                  >
                    {geoStatus === 'requesting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LocateFixed className="w-3.5 h-3.5" />
                    )}
                    {geoStatus === 'requesting' ? 'Locating...' : 'Enable Location'}
                  </button>
                )}
                {shareUrl && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(shareUrl, 'share')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer min-h-[38px]"
                  >
                    {copiedKey === 'share' ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'share' ? 'Copied' : 'Copy Live Link'}
                  </button>
                )}
              </div>
            </div>

            {/* Per-contact Emergency Notification Status */}
            <SosNotificationsPanel
              payload={sosNotificationPayload}
              records={sosNotifications}
              onMarkOpened={markContactNotificationOpened}
              onAddContacts={() => onNavigate('contacts')}
              onCopyText={copyAlertText}
            />
          </div>

          {/* Resolve / Cancel SOS */}
          <div className="pt-4 border-t border-red-200/80 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              type="text"
              value={resolveNote}
              onChange={(e) => setResolveNote(e.target.value)}
              placeholder="Optional note (e.g., Reached home safely)"
              maxLength={280}
              className="flex-1 bg-white border border-red-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 min-h-[44px]"
            />
            <button
              type="button"
              disabled={resolving}
              onClick={() => void handleCloseActive('resolved')}
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] cursor-pointer disabled:opacity-60"
            >
              {resolving ? 'Closing...' : 'Mark Safe & Resolve'}
            </button>
            <button
              type="button"
              disabled={resolving}
              onClick={() => void handleCloseActive('cancelled')}
              className="px-5 py-2.5 rounded-lg border border-red-300 bg-white hover:bg-red-100/60 text-red-900 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] cursor-pointer disabled:opacity-60"
            >
              Cancel SOS
            </button>
          </div>
        </section>
      )}

      {/* PRIMARY TOP FOCUS: SOS Command Card (above the fold on mobile & desktop) + Live Map Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Dominant SOS Command Card — FIRST element immediately under header */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 md:p-7 flex flex-col justify-between shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Emergency SOS
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Hold 2 seconds for a 5-second countdown to open the 112 dialler and prepare contact alerts (no siren plays automatically).
              </p>
            </div>
            <a
              href={buildSafePhoneHref(INDIA_EMERGENCY_NUMBER)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              Call {INDIA_EMERGENCY_NUMBER}
            </a>
          </div>

          <div className="my-5 sm:my-6 flex items-center justify-center">
            <SosHoldButton
              isActive={Boolean(activeAlert)}
              onTrigger={async () => {
                await triggerSos();
              }}
              onOpenActivePanel={() => onNavigate('alerts')}
            />
          </div>

          <p className="text-[11px] text-center text-slate-500 mb-4 leading-snug">
            Calls never start automatically — your phone dialler opens with {INDIA_EMERGENCY_NUMBER} ready for you to press Call.
          </p>

          {/* 4 clean quick-action controls */}
          <div className="grid grid-cols-2 gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                if (isSharingLive) {
                  void stopLiveShare();
                } else {
                  void startLiveShare({ isSos: false });
                }
              }}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors min-h-[44px] cursor-pointer ${
                isSharingLive
                  ? 'bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100/70'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span className="truncate">{isSharingLive ? 'Stop Sharing' : 'Share Live'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const payload = shareUrl || buildShareMessage();
                void handleCopy(payload, shareUrl ? 'share' : 'location');
              }}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors min-h-[44px] cursor-pointer"
            >
              {copiedKey ? (
                <Check className="w-4 h-4 text-teal-700 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {copiedKey ? 'Copied' : shareUrl ? 'Copy Live Link' : 'Copy Location'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleSiren}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors min-h-[44px] cursor-pointer ${
                sirenActive
                  ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              {sirenActive ? (
                <VolumeX className="w-4 h-4 shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{sirenActive ? 'Stop Siren' : 'Siren'}</span>
            </button>

            <button
              type="button"
              onClick={() => scheduleFakeCall(fakeCallCountdown ? 0 : 5)}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors min-h-[44px] cursor-pointer"
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span className="truncate tabular-nums">
                {fakeCallCountdown ? `Call in ${fakeCallCountdown}s` : 'Fake Call'}
              </span>
            </button>
          </div>

          {/* Siren audio controls appear cleanly while siren is running */}
          {sirenActive && !activeAlert && (
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-red-700">
                  {audioMuted
                    ? 'Siren active (muted)'
                    : speechSupported
                      ? 'Siren & voice announcement active'
                      : 'Alternating siren active'}
                </span>
                <button
                  type="button"
                  onClick={toggleAudioMuted}
                  aria-label={audioMuted ? 'Unmute siren and voice' : 'Mute siren and voice'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume1 className="w-3.5 h-3.5" />}
                  {audioMuted ? 'Unmute' : 'Mute'}
                </button>
              </div>
              <label className="flex items-center gap-3 text-xs text-slate-600">
                <span className="shrink-0">Volume</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={audioMuted ? 0 : Math.round(audioVolume * 100)}
                  onChange={(e) => setAudioVolume(Number(e.target.value) / 100)}
                  aria-label="Siren volume"
                  className="flex-1 accent-red-600 cursor-pointer"
                />
                <span className="font-mono tabular-nums w-9 text-right text-slate-800">
                  {audioMuted ? '0%' : `${Math.round(audioVolume * 100)}%`}
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Right: Interactive Google Map Preview (never shows a hardcoded city) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Nearby police stations
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {position
                  ? locationSource === 'manual'
                    ? `Searched area: ${formatCoordinates(position.lat, position.lng)}`
                    : `Lat/Lng: ${formatCoordinates(position.lat, position.lng)}${position.accuracyMeters > 0 ? ` (±${position.accuracyMeters}m)` : ''}`
                  : `Permission: ${getPermissionStateLabel(geoPermissionState)}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void requestCurrentPosition()}
                disabled={geoStatus === 'requesting'}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors min-h-[40px] cursor-pointer whitespace-nowrap"
              >
                {geoStatus === 'requesting' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" />
                )}
                {geoStatus === 'requesting' ? 'Locating...' : position ? 'Refresh GPS' : 'Enable Location'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors min-h-[40px] cursor-pointer whitespace-nowrap"
              >
                Open Map
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[320px]">
            <SafetyMap
              center={mapCenter}
              userPosition={position}
              locationSource={locationSource}
              geoStatus={geoStatus}
              permissionState={geoPermissionState}
              geoErrorKind={geoErrorKind}
              geoError={geoError}
              accuracyMeters={position?.accuracyMeters ?? null}
              mapsError={mapsError}
              onRetryMaps={retryMaps}
              onRequestLocation={() => void requestCurrentPosition()}
              category="police"
              radiusMeters={5000}
              heightClassName="h-full min-h-[320px]"
              onPlacesLoaded={handlePlacesLoaded}
              compact
              isSos={Boolean(activeAlert)}
            />
          </div>
        </div>
      </section>

      {/* Essentials strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('map')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Nearest station</p>
          <p className="font-display text-base font-bold text-slate-900 mt-1.5 truncate">
            {primaryStation
              ? primaryStation.displayName
              : mapsError !== 'none'
                ? 'Map lookup paused'
                : 'Enable location to search'}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {primaryStation
              ? `${formatDistance(primaryStation.distanceMeters)} away`
              : mapsError !== 'none'
                ? 'Tap to open Maps fallback'
                : 'Live Places lookup'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (isSharingLive) {
              void stopLiveShare();
            } else {
              void startLiveShare({ isSos: false });
            }
          }}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Live location sharing</p>
          <p className="font-display text-base font-bold text-slate-900 mt-1.5">
            {isSharingLive ? 'Sharing active' : 'Not sharing'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {isSharingLive
              ? shareUrl
                ? 'Tap to revoke link'
                : 'GPS active on device'
              : user
                ? 'Tap to start opt-in link'
                : 'Sign in for shareable URL'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('contacts')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Trusted contacts (+91)</p>
          <p className="font-display text-base font-bold text-slate-900 mt-1.5 tabular-nums">
            {contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {contacts.length === 0 ? 'Add family or friends' : 'Ready for SMS & call dispatch'}
          </p>
        </button>

        <a
          href={buildSafePhoneHref(regionInfo.primaryEmergency)}
          className="block bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">{regionInfo.name} emergency</p>
          <p className="font-mono text-base font-bold text-red-700 mt-1.5 tabular-nums">
            {regionInfo.primaryEmergency}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Opens phone dialler (manual call)
          </p>
        </a>
      </section>

      {/* Compact welcome & region banner placed cleanly BELOW SOS & Map */}
      <section className="relative rounded-2xl overflow-hidden bg-slate-900 text-white border border-slate-200/60">
        <img
          src={HERO_CITYSCAPE_URL}
          alt="Warmly lit modern city promenade at twilight"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/75 to-slate-950/50"
        />
        <div className="relative z-10 px-6 py-5 md:px-8 md:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-lg md:text-xl font-bold tracking-tight text-white">
              SafeZone India — Personal Safety Network
            </h2>
            <p className="text-xs md:text-sm text-slate-200 mt-1 leading-relaxed">
              Manage trusted +91 contacts, share revocable live GPS links, and reach nearby police stations with directions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="sr-only" htmlFor="overview-region">
              Emergency helpline region
            </label>
            <select
              id="overview-region"
              value={regionCode}
              onChange={(e) => void setRegionCode(e.target.value as RegionCode)}
              className="bg-white/12 backdrop-blur-sm border border-white/25 text-white text-xs sm:text-sm font-medium rounded-lg px-3 py-2 min-h-[40px] focus:outline-none focus:ring-2 focus:ring-teal-400 cursor-pointer"
            >
              {Object.values(HELPLINES_BY_REGION).map((entry) => (
                <option key={entry.code} value={entry.code} className="text-slate-900">
                  {entry.name} ({entry.primaryEmergency})
                </option>
              ))}
            </select>
            <a
              href={buildSafePhoneHref(regionInfo.primaryEmergency)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <PhoneCall className="w-4 h-4" />
              Call {regionInfo.primaryEmergency}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
