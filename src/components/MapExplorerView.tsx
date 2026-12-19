import { useCallback, useState } from 'react';
import {
  Car,
  Check,
  Copy,
  ExternalLink,
  Footprints,
  Loader2,
  LocateFixed,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import { RADIUS_OPTIONS } from '../lib/constants';
import {
  getLocationPermissionSteps,
  getPermissionStateLabel,
} from '../lib/geolocation';
import {
  buildNearbyCacheKey,
  canManualRefreshNearby,
  markManualRefreshNearby,
} from '../lib/mapsCache';
import {
  buildExternalMapsNearbyUrl,
  getCategorySearchLabel,
  getMapsErrorCopy,
} from '../lib/mapsErrors';
import type { NearbyPlace, PlaceCategory } from '../lib/types';
import {
  buildSafePhoneHref,
  formatCoordinates,
  formatDistance,
  formatDurationMillis,
} from '../lib/validation';
import { SafetyMap } from './SafetyMap';

const CATEGORY_TABS: Array<{ id: PlaceCategory; label: string }> = [
  { id: 'police', label: 'Police' },
  { id: 'hospital', label: 'Hospitals' },
  { id: 'fire_station', label: 'Fire' },
];

export function MapExplorerView() {
  const {
    user,
    position,
    locationSource,
    geoStatus,
    geoPermissionState,
    geoErrorKind,
    geoError,
    isTracking,
    requestCurrentPosition,
    startTracking,
    stopTracking,
    setManualPosition,
    isSharingLive,
    shareUrl,
    startLiveShare,
    stopLiveShare,
    activeAlert,
    setNearestStations,
    showToast,
    mapsError,
    retryMaps,
  } = useSafeZone();

  const [category, setCategory] = useState<PlaceCategory>('police');
  const [radiusMeters, setRadiusMeters] = useState<number>(5000);
  const [travelMode, setTravelMode] = useState<'WALKING' | 'DRIVING'>('WALKING');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<NearbyPlace | null>(null);
  const [routeSummary, setRouteSummary] = useState<{
    distanceMeters: number;
    durationMillis: number;
    destinationId: string;
    travelMode: 'WALKING' | 'DRIVING';
  } | null>(null);
  const [manualLabel, setManualLabel] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [searchStatus, setSearchStatus] = useState<{
    loading: boolean;
    error: string | null;
    fromCache: boolean;
  }>({ loading: false, error: null, fromCache: false });

  const hasMapsKey = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '');
  const mapsUnavailable = !hasMapsKey || mapsError !== 'none';

  const mapCenter = position
    ? { lat: position.lat, lng: position.lng }
    : null;

  const handlePlacesLoaded = useCallback(
    (results: NearbyPlace[]) => {
      setPlaces(results);
      if (category === 'police') {
        setNearestStations(results);
      }
      setSelectedPlace((prev) => {
        if (!prev) return null;
        return results.find((r) => r.id === prev.id) ?? null;
      });
    },
    [category, setNearestStations]
  );

  const handleManualLocation = useCallback(
    (lat: number, lng: number, label: string) => {
      setManualPosition(lat, lng);
      setManualLabel(label);
      setSelectedPlace(null);
      setRouteSummary(null);
      showToast(`Showing results near ${label}`);
    },
    [setManualPosition, showToast]
  );

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      showToast('Live tracking link copied');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('Copy unavailable in this browser');
    }
  };

  const handleManualRefreshPlaces = () => {
    if (!position) return;
    if (mapsUnavailable) {
      retryMaps();
      return;
    }
    const key = buildNearbyCacheKey(position.lat, position.lng, category, radiusMeters);
    const gate = canManualRefreshNearby(key);
    if (!gate.allowed) {
      showToast(`Using recent results — try refreshing again in ${gate.remainingSeconds}s`);
      return;
    }
    markManualRefreshNearby(key);
    setRefreshNonce((prev) => prev + 1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
            Live Location &amp; Nearby Stations
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Opt-in GPS sharing with real-world nearby police stations, hospitals, and turn-by-turn routes.
          </p>
        </div>

        {/* Opt-in Live Sharing Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isSharingLive && shareUrl && (
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-900 text-sm font-medium hover:bg-teal-100/80 transition-colors min-h-[44px] cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedLink ? 'Link Copied' : 'Copy Live Link'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isSharingLive) {
                void stopLiveShare();
              } else {
                void startLiveShare({ isSos: false });
              }
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px] cursor-pointer whitespace-nowrap ${
              isSharingLive
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Radio className="w-4 h-4" />
            {isSharingLive ? 'Stop Live Sharing' : 'Start Live Sharing'}
          </button>
        </div>
      </div>

      {/* Explicit consent & sharing status bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span className="font-sans font-semibold text-slate-900">
            {isSharingLive
              ? 'Live sharing active'
              : isTracking
                ? 'Local GPS watch active (not shared)'
                : 'Location tracking paused'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-sans text-slate-700">
            Permission: <strong className="font-semibold">{getPermissionStateLabel(geoPermissionState)}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {position
              ? locationSource === 'manual'
                ? `${formatCoordinates(position.lat, position.lng)} (${manualLabel || 'searched area'} — not your GPS)`
                : `${formatCoordinates(position.lat, position.lng)}${position.accuracyMeters > 0 ? ` (±${position.accuracyMeters}m)` : ''} (GPS)`
              : geoStatus === 'requesting'
                ? 'Requesting GPS coordinates...'
                : 'No GPS coordinates yet'}
          </span>
          {!isSharingLive && !user && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans">Sign in to generate a shareable tracking link</span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!isSharingLive && (
            <button
              type="button"
              onClick={() => {
                if (isTracking) {
                  stopTracking();
                } else {
                  setManualLabel(null);
                  startTracking();
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap"
            >
              <Radio className={`w-3.5 h-3.5 ${isTracking ? 'text-teal-700' : 'text-slate-400'}`} />
              {isTracking ? 'Stop GPS Watch' : 'Track GPS Locally'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setManualLabel(null);
              void requestCurrentPosition();
            }}
            disabled={geoStatus === 'requesting'}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {geoStatus === 'requesting' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
            {geoStatus === 'requesting'
              ? 'Finding GPS...'
              : position
                ? 'Center on My GPS'
                : 'Enable Location'}
          </button>
        </div>
      </div>

      {geoError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="leading-relaxed">
              <strong className="font-semibold">GPS status: </strong>
              {geoError}
            </p>
            <button
              type="button"
              onClick={() => {
                setManualLabel(null);
                void requestCurrentPosition();
              }}
              disabled={geoStatus === 'requesting'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-amber-300 text-amber-950 font-semibold hover:bg-amber-100/60 disabled:opacity-60 cursor-pointer shrink-0"
            >
              {geoStatus === 'requesting' && <Loader2 className="w-3 h-3 animate-spin" />}
              Retry Location
            </button>
          </div>
          {(geoErrorKind === 'denied' ||
            geoErrorKind === 'policy' ||
            geoErrorKind === 'insecure' ||
            geoErrorKind === 'unsupported') && (
            <div className="pt-1.5 border-t border-amber-200/80 space-y-1 text-[11px] text-amber-900">
              {getLocationPermissionSteps(geoErrorKind).map((step) => (
                <p key={step.label}>
                  <strong className="font-semibold">{step.label}: </strong>
                  {step.detail}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split: Interactive Map + Nearby Stations List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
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
            onRequestLocation={() => {
              setManualLabel(null);
              void requestCurrentPosition();
            }}
            category={category}
            radiusMeters={radiusMeters}
            refreshNonce={refreshNonce}
            heightClassName="h-[440px] lg:h-[600px]"
            selectedPlaceId={selectedPlace?.id ?? null}
            onSelectPlace={setSelectedPlace}
            onPlacesLoaded={handlePlacesLoaded}
            onSearchStatusChange={setSearchStatus}
            onRouteSummaryChange={setRouteSummary}
            travelMode={travelMode}
            showRouteToSelected={Boolean(selectedPlace)}
            onManualLocation={handleManualLocation}
            isSos={Boolean(activeAlert)}
          />
          <p className="text-[11px] text-slate-500 mt-2">
            Location sharing is strictly opt-in and stops immediately when revoked. By using map features, you agree to the{' '}
            <a
              href="https://maps.google.com/help/terms_maps/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-800"
            >
              Google Maps End User Terms
            </a>
            .
          </p>
        </div>

        {/* Station Directory Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col lg:max-h-[600px]">
          <div className="p-4 border-b border-slate-100 space-y-3">
            {/* Category segmented control */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCategory(tab.id);
                    setSelectedPlace(null);
                    setRouteSummary(null);
                  }}
                  className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[36px] ${
                    category === tab.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Radius & travel mode row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor="radius-select" className="text-xs text-slate-500">
                  Radius
                </label>
                <select
                  id="radius-select"
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(Number(e.target.value))}
                  className="text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 cursor-pointer"
                >
                  {RADIUS_OPTIONS.map((opt) => (
                    <option key={opt.meters} value={opt.meters}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setTravelMode('WALKING')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    travelMode === 'WALKING' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <Footprints className="w-3.5 h-3.5" />
                  Walk
                </button>
                <button
                  type="button"
                  onClick={() => setTravelMode('DRIVING')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    travelMode === 'DRIVING' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  Drive
                </button>
              </div>
            </div>
          </div>

          {position && !mapsUnavailable && (
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {searchStatus.loading
                  ? 'Searching nearby...'
                  : searchStatus.fromCache
                    ? 'Cached for this session (saves quota)'
                    : 'Live Places API results'}
              </span>
              <button
                type="button"
                onClick={handleManualRefreshPlaces}
                disabled={searchStatus.loading}
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${searchStatus.loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          )}

          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {places.length === 0 ? (
              <div className="p-8 text-center">
                {searchStatus.loading && position && !mapsUnavailable ? (
                  <>
                    <Loader2 className="w-7 h-7 text-teal-700 animate-spin mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-slate-700">
                      Finding nearby {getCategorySearchLabel(category)}s...
                    </p>
                  </>
                ) : position && mapsUnavailable ? (
                  (() => {
                    const copy = getMapsErrorCopy(mapsError, hasMapsKey);
                    const nearbyUrl = buildExternalMapsNearbyUrl(
                      position.lat,
                      position.lng,
                      category
                    );
                    return (
                      <div className="space-y-3">
                        <Shield className="w-7 h-7 text-amber-500 mx-auto" />
                        <p className="text-sm font-semibold text-slate-900">{copy.title}</p>
                        <p className="text-xs text-slate-600 leading-relaxed">{copy.message}</p>
                        <a
                          href={nearbyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                        >
                          Open Nearby in Google Maps
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    );
                  })()
                ) : (
                  <>
                    <Shield className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-slate-700">
                      {position
                        ? searchStatus.error || 'No stations loaded in this radius'
                        : 'Enable location to see nearby services.'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {position
                        ? 'Try increasing the search radius or opening Google Maps directly.'
                        : 'Allow GPS access to find nearby police stations, hospitals, and fire stations.'}
                    </p>
                    {position ? (
                      <a
                        href={buildExternalMapsNearbyUrl(position.lat, position.lng, category)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors"
                      >
                        Search in Google Maps
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void requestCurrentPosition()}
                        disabled={geoStatus === 'requesting'}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {geoStatus === 'requesting' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <LocateFixed className="w-3.5 h-3.5" />
                        )}
                        {geoStatus === 'requesting'
                          ? 'Locating...'
                          : geoStatus === 'denied'
                            ? 'Retry Location'
                            : 'Enable Location'}
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              places.map((place) => {
                const isSelected = selectedPlace?.id === place.id;
                const activeRoute =
                  routeSummary?.destinationId === place.id ? routeSummary : null;
                return (
                  <div
                    key={place.id}
                    className={`p-4 transition-colors ${
                      isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPlace(place)}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-slate-900 leading-snug">
                          {place.displayName}
                        </h3>
                        <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                          {formatDistance(place.distanceMeters)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed line-clamp-2">
                        {place.formattedAddress}
                      </p>
                      {activeRoute && (
                        <p className="text-xs font-medium text-teal-800 mt-1.5 font-mono tabular-nums">
                          {formatDurationMillis(activeRoute.durationMillis)} · {activeRoute.travelMode === 'WALKING' ? 'Walk' : 'Drive'}
                        </p>
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-3 mt-3">
                      <button
                        type="button"
                        onClick={() => setSelectedPlace(place)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 hover:text-teal-700 cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Route
                      </button>
                      {selectedPlace?.id === place.id && selectedPlace.nationalPhoneNumber && (
                        <a
                          href={buildSafePhoneHref(selectedPlace.nationalPhoneNumber)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {selectedPlace.nationalPhoneNumber}
                        </a>
                      )}
                      <a
                        href={place.googleMapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 ml-auto"
                      >
                        Maps
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
