import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Car,
  ExternalLink,
  Footprints,
  Loader2,
  LocateFixed,
  Navigation,
  Phone,
  Search,
  Shield,
  X,
} from 'lucide-react';
import type { NearbyPlace, PlaceCategory } from '../lib/types';
import {
  getLocationPermissionSteps,
  getPermissionStateLabel,
  type GeoErrorKind,
  type GeoPermissionState,
} from '../lib/geolocation';
import {
  buildSafePhoneHref,
  computeDistanceMeters,
  formatCoordinates,
  formatDistance,
  formatDurationMillis,
} from '../lib/validation';

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  destinationId: string;
  travelMode: 'WALKING' | 'DRIVING';
}

interface SdkPolyline {
  getMap: () => unknown;
  setMap: (map: unknown) => void;
  setOptions: (options: { strokeColor: string; strokeWeight: number; strokeOpacity: number }) => void;
}

interface SdkRoute {
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: unknown;
  createPolylines: () => SdkPolyline[];
}

interface SdkComputeRoutesResponse {
  routes?: SdkRoute[];
}

interface SdkPlace {
  id?: string;
  displayName?: string;
  formattedAddress?: string;
  googleMapsURI?: string;
  businessStatus?: string;
  nationalPhoneNumber?: string | null;
  internationalPhoneNumber?: string | null;
  websiteURI?: string | null;
  openingHours?: { weekdayDescriptions?: string[] } | null;
  location?: { lat: (() => number) | number; lng: (() => number) | number } | null;
  fetchFields: (options: { fields: string[] }) => Promise<unknown>;
}

interface SdkPlacesResponse {
  places?: SdkPlace[];
}

interface SafetyMapProps {
  center: { lat: number; lng: number } | null;
  userPosition: { lat: number; lng: number } | null;
  locationSource?: 'none' | 'gps' | 'manual';
  geoStatus?: 'idle' | 'requesting' | 'active' | 'denied' | 'error';
  permissionState?: GeoPermissionState;
  geoErrorKind?: GeoErrorKind;
  geoError?: string | null;
  accuracyMeters?: number | null;
  mapsError?: 'none' | 'quota' | 'auth';
  onRequestLocation?: () => void;
  category: PlaceCategory;
  radiusMeters: number;
  heightClassName?: string;
  selectedPlaceId?: string | null;
  onSelectPlace?: (place: NearbyPlace | null) => void;
  onPlacesLoaded?: (places: NearbyPlace[]) => void;
  onRouteSummaryChange?: (summary: RouteSummary | null) => void;
  travelMode?: 'WALKING' | 'DRIVING';
  showRouteToSelected?: boolean;
  onManualLocation?: (lat: number, lng: number, label: string) => void;
  compact?: boolean;
  isSos?: boolean;
}

function isQuotaLikeError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('QuotaExceededError') ||
    text.includes('429')
  );
}

function isMapsAuthLikeError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('REQUEST_DENIED') ||
    text.includes('PERMISSION_DENIED') ||
    text.includes('API_KEY') ||
    text.includes('InvalidKey') ||
    text.includes('BillingNotEnabled') ||
    text.includes('RefererNotAllowed')
  );
}

function MapController({
  center,
  radiusMeters,
  category,
  onPlacesLoaded,
  selectedPlace,
  travelMode,
  showRouteToSelected,
  onRouteSummaryChange,
  onSearchStatus,
  searchQuery,
  searchTrigger,
  onManualLocation,
}: {
  center: { lat: number; lng: number };
  radiusMeters: number;
  category: PlaceCategory;
  onPlacesLoaded?: (places: NearbyPlace[]) => void;
  selectedPlace: NearbyPlace | null;
  travelMode: 'WALKING' | 'DRIVING';
  showRouteToSelected: boolean;
  onRouteSummaryChange?: (summary: RouteSummary | null) => void;
  onSearchStatus: (state: { loading: boolean; error: string | null }) => void;
  searchQuery: string;
  searchTrigger: number;
  onManualLocation?: (lat: number, lng: number, label: string) => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const onPlacesLoadedRef = useRef(onPlacesLoaded);
  const onRouteSummaryRef = useRef(onRouteSummaryChange);
  const onSearchStatusRef = useRef(onSearchStatus);
  const onManualLocationRef = useRef(onManualLocation);

  useEffect(() => {
    onPlacesLoadedRef.current = onPlacesLoaded;
    onRouteSummaryRef.current = onRouteSummaryChange;
    onSearchStatusRef.current = onSearchStatus;
    onManualLocationRef.current = onManualLocation;
  });

  // Nearby Search deduplication refs (prevents infinite useEffect request loops)
  const lastNearbyKeyRef = useRef<string | null>(null);
  const inFlightNearbyRef = useRef<{ key: string; promise: Promise<NearbyPlace[]> } | null>(null);

  // Route deduplication & polyline ref
  const polylinesRef = useRef<SdkPolyline[]>([]);
  const lastRouteKeyRef = useRef<string | null>(null);
  const inFlightRouteRef = useRef<{
    key: string;
    promise: Promise<SdkComputeRoutesResponse>;
  } | null>(null);

  // Manual text search dedupe
  const lastTextSearchKeyRef = useRef<string | null>(null);

  // Rounded center key to avoid micro GPS jitter re-fetching Places API
  const centerLatKey = center.lat.toFixed(3);
  const centerLngKey = center.lng.toFixed(3);
  const clampedRadius = Math.min(Math.max(radiusMeters, 500), 50000);

  // Smooth pan when center changes significantly
  useEffect(() => {
    if (!map) return;
    map.panTo({ lat: center.lat, lng: center.lng });
    const currentZoom = (map as unknown as { getZoom?: () => number }).getZoom?.();
    if (typeof currentZoom === 'number' && currentZoom < 12) {
      map.setZoom(14);
    }
  }, [map, centerLatKey, centerLngKey, center.lat, center.lng]);

  // Nearby Search (Places API New)
  useEffect(() => {
    if (!placesLib) return;
    const requestKey = `${centerLatKey},${centerLngKey}|${category}|${clampedRadius}`;
    if (lastNearbyKeyRef.current === requestKey) return;

    let cancelled = false;
    let activePromise: Promise<NearbyPlace[]>;

    if (inFlightNearbyRef.current?.key === requestKey) {
      activePromise = inFlightNearbyRef.current.promise;
    } else {
      onSearchStatusRef.current({ loading: true, error: null });
      const searchCenter = { lat: Number(centerLatKey), lng: Number(centerLngKey) };
      activePromise = (placesLib as unknown as {
        Place: { searchNearby: (req: unknown) => Promise<SdkPlacesResponse> };
        SearchNearbyRankPreference: { DISTANCE: unknown };
      }).Place.searchNearby({
        fields: [
          'id',
          'displayName',
          'location',
          'formattedAddress',
          'googleMapsURI',
          'businessStatus',
        ],
        locationRestriction: {
          center: searchCenter,
          radius: clampedRadius,
        },
        includedPrimaryTypes: [category],
        maxResultCount: 12,
        rankPreference: (placesLib as unknown as { SearchNearbyRankPreference: { DISTANCE: unknown } }).SearchNearbyRankPreference.DISTANCE,
        language: 'en-US',
      }).then(({ places }: SdkPlacesResponse) => {
        const mapped: NearbyPlace[] = [];
        for (const p of places ?? []) {
          const loc = p.location;
          if (!loc) continue;
          const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          mapped.push({
            id: p.id || `${lat.toFixed(5)}_${lng.toFixed(5)}`,
            displayName: p.displayName || 'Station',
            formattedAddress: p.formattedAddress || 'Address unavailable',
            location: { lat, lng },
            distanceMeters: computeDistanceMeters(searchCenter, { lat, lng }),
            googleMapsUri: p.googleMapsURI || `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
            businessStatus: p.businessStatus || '',
            category,
            placeInstance: p,
          });
        }
        mapped.sort((a, b) => a.distanceMeters - b.distanceMeters);
        return mapped;
      });
      inFlightNearbyRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((results) => {
        if (cancelled) return;
        if (inFlightNearbyRef.current?.key === requestKey) {
          inFlightNearbyRef.current = null;
        }
        lastNearbyKeyRef.current = requestKey;
        onSearchStatusRef.current({ loading: false, error: null });
        onPlacesLoadedRef.current?.(results);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightNearbyRef.current?.key === requestKey) {
          inFlightNearbyRef.current = null;
        }
        // Latch failed key so identical requests do not auto-retry
        lastNearbyKeyRef.current = requestKey;
        if (isQuotaLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else if (isMapsAuthLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-auth-error'));
        }
        console.error('Nearby station search failed:', err);
        onSearchStatusRef.current({
          loading: false,
          error: isMapsAuthLikeError(err)
            ? 'Google Maps Places API could not authorize this request. Your GPS coordinates are unaffected.'
            : 'Unable to load nearby locations right now. Try adjusting radius or retrying later.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, centerLatKey, centerLngKey, category, clampedRadius]);

  // Manual Place Text Search
  useEffect(() => {
    if (!placesLib || !searchTrigger || !searchQuery.trim()) return;
    const trimmed = searchQuery.trim();
    const requestKey = `${searchTrigger}:${trimmed}`;
    if (lastTextSearchKeyRef.current === requestKey) return;
    lastTextSearchKeyRef.current = requestKey;

    let cancelled = false;
    onSearchStatusRef.current({ loading: true, error: null });

    (placesLib as unknown as {
      Place: { searchByText: (req: unknown) => Promise<SdkPlacesResponse> };
    }).Place.searchByText({
      textQuery: trimmed,
      fields: ['id', 'displayName', 'location', 'formattedAddress'],
      maxResultCount: 1,
      language: 'en-US',
    })
      .then(({ places }: SdkPlacesResponse) => {
        if (cancelled) return;
        const first = places?.[0];
        if (!first?.location) {
          onSearchStatusRef.current({ loading: false, error: `No location found for "${trimmed}".` });
          return;
        }
        const lat = typeof first.location.lat === 'function' ? first.location.lat() : Number(first.location.lat);
        const lng = typeof first.location.lng === 'function' ? first.location.lng() : Number(first.location.lng);
        onSearchStatusRef.current({ loading: false, error: null });
        onManualLocationRef.current?.(lat, lng, first.displayName || first.formattedAddress || trimmed);
        if (map) {
          map.panTo({ lat, lng });
          map.setZoom(14);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else if (isMapsAuthLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-auth-error'));
        }
        onSearchStatusRef.current({
          loading: false,
          error: isMapsAuthLikeError(err)
            ? 'Google Maps Places search could not authorize this request.'
            : 'Area search is temporarily unavailable.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, map, searchQuery, searchTrigger]);

  // Route Calculation (Routes API JS SDK wrapper — never legacy DirectionsService)
  const destId = selectedPlace?.id ?? '';
  const destLatKey = selectedPlace ? selectedPlace.location.lat.toFixed(5) : '';
  const destLngKey = selectedPlace ? selectedPlace.location.lng.toFixed(5) : '';

  useEffect(() => {
    if (!showRouteToSelected || !destId || !routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastRouteKeyRef.current = null;
      inFlightRouteRef.current = null;
      onRouteSummaryRef.current?.(null);
      return;
    }

    const requestKey = `${centerLatKey},${centerLngKey}->${destLatKey},${destLngKey}:${travelMode}`;
    if (lastRouteKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: Promise<SdkComputeRoutesResponse>;

    if (inFlightRouteRef.current?.key === requestKey) {
      activePromise = inFlightRouteRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      const request = {
        origin: { lat: Number(centerLatKey), lng: Number(centerLngKey) },
        destination: { lat: Number(destLatKey), lng: Number(destLngKey) },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };
      activePromise = (routesLib as unknown as {
        Route: { computeRoutes: (req: unknown) => Promise<SdkComputeRoutesResponse> };
      }).Route.computeRoutes(request);
      inFlightRouteRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }: SdkComputeRoutesResponse) => {
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        lastRouteKeyRef.current = requestKey;
        const primary = routes?.[0];
        if (!primary) {
          onRouteSummaryRef.current?.(null);
          return;
        }
        const created = primary.createPolylines();
        created.forEach((line: SdkPolyline) => {
          line.setOptions({
            strokeColor: '#0D9488',
            strokeWeight: 5,
            strokeOpacity: 0.92,
          });
          line.setMap(map);
        });
        polylinesRef.current = created;
        if (primary.viewport) {
          (map as unknown as { fitBounds: (bounds: unknown, padding?: number) => void }).fitBounds(
            primary.viewport,
            64
          );
        }
        onRouteSummaryRef.current?.({
          distanceMeters: primary.distanceMeters ?? 0,
          durationMillis: primary.durationMillis ?? 0,
          destinationId: destId,
          travelMode,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        lastRouteKeyRef.current = requestKey;
        if (isQuotaLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else if (isMapsAuthLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-auth-error'));
        }
        console.error('Route computation failed:', err);
        onRouteSummaryRef.current?.(null);
      });

    return () => {
      cancelled = true;
    };
  }, [
    routesLib,
    map,
    showRouteToSelected,
    destId,
    centerLatKey,
    centerLngKey,
    destLatKey,
    destLngKey,
    travelMode,
  ]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function SafetyMap({
  center,
  userPosition,
  locationSource = 'none',
  geoStatus = 'idle',
  permissionState = 'unknown',
  geoErrorKind = 'none',
  geoError = null,
  accuracyMeters = null,
  mapsError = 'none',
  onRequestLocation,
  category,
  radiusMeters,
  heightClassName = 'h-[420px]',
  selectedPlaceId = null,
  onSelectPlace,
  onPlacesLoaded,
  onRouteSummaryChange,
  travelMode = 'WALKING',
  showRouteToSelected = false,
  onManualLocation,
  compact = false,
  isSos = false,
}: SafetyMapProps) {
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(selectedPlaceId);
  const [detailsMap, setDetailsMap] = useState<Record<string, Partial<NearbyPlace>>>({});
  const [searchStatus, setSearchStatus] = useState<{ loading: boolean; error: string | null }>({
    loading: false,
    error: null,
  });
  const [searchText, setSearchText] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [searchTrigger, setSearchTrigger] = useState(0);
  const [localRoute, setLocalRoute] = useState<RouteSummary | null>(null);
  const [localTravelMode, setLocalTravelMode] = useState<'WALKING' | 'DRIVING'>(travelMode);

  const effectiveSelectedId = selectedPlaceId !== undefined ? selectedPlaceId : localSelectedId;
  const effectiveTravelMode = compact ? localTravelMode : travelMode;
  const hasMapsKey = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '');

  useEffect(() => {
    setLocalTravelMode(travelMode);
  }, [travelMode]);

  // Clear stale markers immediately when switching place category
  useEffect(() => {
    setPlaces([]);
    setLocalSelectedId(null);
  }, [category]);

  const handlePlacesLoaded = useCallback(
    (next: NearbyPlace[]) => {
      setPlaces(next);
      onPlacesLoaded?.(next);
    },
    [onPlacesLoaded]
  );

  const selectedBase = places.find((p) => p.id === effectiveSelectedId) ?? null;
  const selectedMerged: NearbyPlace | null = selectedBase
    ? { ...selectedBase, ...(detailsMap[selectedBase.id] ?? {}) }
    : null;

  // On-demand Place Details fetch when selecting a station
  useEffect(() => {
    if (!selectedBase?.placeInstance || detailsMap[selectedBase.id]?.detailsLoaded) return;
    let cancelled = false;

    selectedBase.placeInstance
      .fetchFields({
        fields: [
          'nationalPhoneNumber',
          'internationalPhoneNumber',
          'websiteURI',
          'openingHours',
        ],
      })
      .then(() => {
        if (cancelled) return;
        const p = selectedBase.placeInstance!;
        setDetailsMap((prev) => ({
          ...prev,
          [selectedBase.id]: {
            nationalPhoneNumber: p.nationalPhoneNumber || undefined,
            internationalPhoneNumber: p.internationalPhoneNumber || undefined,
            websiteUri: p.websiteURI || undefined,
            weekdayDescriptions: p.openingHours?.weekdayDescriptions || undefined,
            detailsLoaded: true,
          },
        }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isQuotaLikeError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setDetailsMap((prev) => ({
          ...prev,
          [selectedBase.id]: { detailsLoaded: true },
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [selectedBase, detailsMap]);

  const handleSelectMarker = useCallback(
    (place: NearbyPlace) => {
      const merged = { ...place, ...(detailsMap[place.id] ?? {}) };
      setLocalSelectedId(place.id);
      onSelectPlace?.(merged);
    },
    [detailsMap, onSelectPlace]
  );

  const handleRouteChange = useCallback(
    (summary: RouteSummary | null) => {
      setLocalRoute(summary);
      onRouteSummaryChange?.(summary);
    },
    [onRouteSummaryChange]
  );

  const validCenter =
    center && Number.isFinite(center.lat) && Number.isFinite(center.lng)
      ? center
      : null;

  // Never display a false/hardcoded city as the user's current location.
  if (!validCenter) {
    const showSteps =
      geoErrorKind === 'denied' ||
      geoErrorKind === 'policy' ||
      geoErrorKind === 'insecure' ||
      geoErrorKind === 'unsupported';
    const steps = showSteps ? getLocationPermissionSteps(geoErrorKind) : [];
    const buttonLabel =
      geoStatus === 'requesting'
        ? 'Getting GPS location...'
        : geoStatus === 'denied' || geoStatus === 'error'
          ? 'Retry Location'
          : 'Enable Location';

    return (
      <div
        className={`relative w-full ${heightClassName} rounded-xl overflow-y-auto bg-slate-50 border border-slate-200 flex items-center justify-center p-5 sm:p-6 text-center`}
      >
        <div className="max-w-md space-y-3">
          <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            {geoStatus === 'requesting' ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : (
              <LocateFixed className="w-6 h-6" />
            )}
          </div>
          <div>
            <p className="font-display text-base font-bold text-slate-900">
              {geoStatus === 'requesting'
                ? 'Requesting your GPS location...'
                : 'Enable location to see nearby services.'}
            </p>
            <p className="text-[11px] font-mono text-slate-500 mt-1">
              Permission: {getPermissionStateLabel(permissionState)}
            </p>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {geoStatus === 'requesting'
                ? 'If your browser shows a permission prompt, tap Allow so SafeZone can read your actual GPS coordinates.'
                : geoError ||
                  'SafeZone never displays a guessed city. Grant GPS permission to locate nearby police stations, hospitals, and fire stations around you.'}
            </p>
          </div>
          {onRequestLocation && (
            <button
              type="button"
              onClick={onRequestLocation}
              disabled={geoStatus === 'requesting'}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors min-h-[44px] cursor-pointer"
            >
              {geoStatus === 'requesting' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LocateFixed className="w-4 h-4" />
              )}
              {buttonLabel}
            </button>
          )}
          {steps.length > 0 && (
            <div className="text-left bg-white border border-slate-200 rounded-lg p-3 space-y-2 mt-2">
              {steps.map((step) => (
                <div key={step.label} className="text-[11px] leading-snug">
                  <span className="font-semibold text-slate-900">{step.label}: </span>
                  <span className="text-slate-600">{step.detail}</span>
                </div>
              ))}
            </div>
          )}
          {!compact && onManualLocation && (
            <p className="text-[11px] text-slate-500 pt-1">
              You can also search your city or area manually using the search bar below the map controls.
            </p>
          )}
        </div>
      </div>
    );
  }

  const safeCenter = validCenter;

  if (!hasMapsKey || mapsError === 'auth') {
    const fallbackQuery = `${category === 'police' ? 'police station' : category === 'hospital' ? 'hospital' : 'fire station'} near ${safeCenter.lat.toFixed(5)},${safeCenter.lng.toFixed(5)}`;
    return (
      <div
        className={`relative w-full ${heightClassName} rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center p-6 text-center`}
      >
        <div className="max-w-sm space-y-2.5">
          <Shield className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-display text-sm font-bold text-slate-900">
            {!hasMapsKey
              ? 'Google Maps API key not configured'
              : 'Google Maps API error (GPS still works)'}
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            {!hasMapsKey ? (
              <>
                Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to enable the interactive map, nearby police station lookup, and routes.
              </>
            ) : (
              'The Google Maps API key, referrer restriction, or billing setup prevented map tiles from loading. This is separate from GPS permission.'
            )}
          </p>
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-800">
            {locationSource === 'manual' ? 'Searched area: ' : 'Verified GPS: '}
            {formatCoordinates(safeCenter.lat, safeCenter.lng)}
            {typeof accuracyMeters === 'number' && accuracyMeters > 0 && locationSource === 'gps'
              ? ` (±${accuracyMeters}m)`
              : ''}
          </div>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
          >
            Open Coordinates in Google Maps
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClassName} rounded-xl overflow-hidden bg-slate-100 border border-slate-200`}>
      <GoogleMap
        defaultCenter={safeCenter}
        defaultZoom={compact ? 13 : 14}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        disableDefaultUI={compact}
        mapTypeControl={false}
        streetViewControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        className="w-full h-full"
      >
        <MapController
          center={safeCenter}
          radiusMeters={radiusMeters}
          category={category}
          onPlacesLoaded={handlePlacesLoaded}
          selectedPlace={selectedMerged}
          travelMode={effectiveTravelMode}
          showRouteToSelected={showRouteToSelected && Boolean(selectedMerged)}
          onRouteSummaryChange={handleRouteChange}
          onSearchStatus={setSearchStatus}
          searchQuery={submittedSearch}
          searchTrigger={searchTrigger}
          onManualLocation={onManualLocation}
        />

        {/* User GPS or explicitly searched area pin */}
        <AdvancedMarker
          position={userPosition || safeCenter}
          zIndex={50}
          title={locationSource === 'manual' ? 'Searched area (not your GPS)' : 'Your GPS location'}
        >
          <div className="relative flex items-center justify-center">
            {isSos && (
              <span className="absolute w-10 h-10 rounded-full bg-red-500/35 animate-sos-ring" />
            )}
            <div
              className={`w-5 h-5 rounded-full border-[3px] border-white shadow-md ${
                isSos
                  ? 'bg-red-600'
                  : locationSource === 'manual'
                    ? 'bg-slate-700'
                    : 'bg-teal-600'
              }`}
            />
          </div>
        </AdvancedMarker>

        {/* Nearby station markers */}
        {places.map((place) => {
          const isSelected = place.id === effectiveSelectedId;
          return (
            <AdvancedMarker
              key={place.id}
              position={place.location}
              zIndex={isSelected ? 40 : 20}
              title={place.displayName}
              onClick={() => handleSelectMarker(place)}
            >
              <div
                className={`flex items-center justify-center rounded-full border-2 border-white shadow-md transition-transform cursor-pointer ${
                  isSelected
                    ? 'w-10 h-10 bg-slate-900 text-white scale-110'
                    : category === 'police'
                      ? 'w-8 h-8 bg-slate-800 text-white hover:scale-105'
                      : category === 'hospital'
                        ? 'w-8 h-8 bg-teal-700 text-white hover:scale-105'
                        : 'w-8 h-8 bg-amber-700 text-white hover:scale-105'
                }`}
              >
                <Shield className="w-4 h-4" />
              </div>
            </AdvancedMarker>
          );
        })}

        {selectedMerged && !compact && (
          <InfoWindow
            position={selectedMerged.location}
            pixelOffset={[0, -36]}
            onCloseClick={() => {
              setLocalSelectedId(null);
              onSelectPlace?.(null);
            }}
          >
            <div className="max-w-[260px] p-1 text-slate-900">
              <div className="font-display font-semibold text-sm leading-snug">
                {selectedMerged.displayName}
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {selectedMerged.formattedAddress}
              </p>
              <div className="flex items-center gap-2 text-xs text-slate-500 mt-2 font-mono tabular-nums">
                <span>{formatDistance(selectedMerged.distanceMeters)} away</span>
                {localRoute?.destinationId === selectedMerged.id && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatDurationMillis(localRoute.durationMillis)}</span>
                  </>
                )}
              </div>
              {selectedMerged.nationalPhoneNumber && (
                <a
                  href={buildSafePhoneHref(selectedMerged.nationalPhoneNumber)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 mt-2"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {selectedMerged.nationalPhoneNumber}
                </a>
              )}
              {selectedMerged.weekdayDescriptions && selectedMerged.weekdayDescriptions.length > 0 && (
                <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">
                  {selectedMerged.weekdayDescriptions[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1] || selectedMerged.weekdayDescriptions[0]}
                </p>
              )}
              <div className="mt-2.5 flex items-center gap-3">
                <a
                  href={selectedMerged.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-900 underline underline-offset-2"
                >
                  Open in Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {/* Manual area search overlay on full map */}
      {!compact && onManualLocation && (
        <form
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault();
            if (!searchText.trim()) return;
            setSubmittedSearch(searchText.trim());
            setSearchTrigger((prev) => prev + 1);
          }}
          className="absolute top-3 left-3 right-3 sm:right-auto sm:w-80 z-10 flex items-center bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden"
        >
          <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search neighborhood or city..."
            aria-label="Search area on map"
            className="w-full px-2.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none min-h-[42px]"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="submit"
            className="px-3 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 border-l border-slate-200 whitespace-nowrap shrink-0 min-h-[42px] cursor-pointer"
          >
            Go
          </button>
        </form>
      )}

      {/* Search / route status overlay */}
      {(searchStatus.loading || searchStatus.error) && (
        <div
          className={`absolute bottom-3 left-3 right-3 sm:right-auto max-w-sm z-10 px-3 py-2 rounded-lg text-xs font-medium border shadow-sm ${
            searchStatus.error
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-white/95 border-slate-200 text-slate-700'
          }`}
        >
          {searchStatus.error || 'Finding nearby locations...'}
        </div>
      )}

      {/* Compact route summary chip on map */}
      {showRouteToSelected && localRoute && !compact && (
        <div className="absolute bottom-3 right-3 z-10 bg-white border border-slate-200 rounded-lg shadow-sm px-3.5 py-2.5 flex items-center gap-3 text-xs text-slate-900">
          {localRoute.travelMode === 'WALKING' ? (
            <Footprints className="w-4 h-4 text-teal-700 shrink-0" />
          ) : (
            <Car className="w-4 h-4 text-teal-700 shrink-0" />
          )}
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className="font-semibold">{formatDurationMillis(localRoute.durationMillis)}</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600">{formatDistance(localRoute.distanceMeters)}</span>
          </div>
          <button
            type="button"
            onClick={() => onSelectPlace?.(null)}
            aria-label="Clear route"
            className="text-slate-400 hover:text-slate-700 ml-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Compact footer caption showing location count */}
      {compact && (
        <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 flex items-center gap-1.5 pointer-events-auto">
            <LocateFixed className="w-3.5 h-3.5 text-teal-700" />
            <span className="tabular-nums">
              {searchStatus.loading
                ? 'Searching...'
                : `${places.length} nearby ${category === 'police' ? 'stations' : category === 'hospital' ? 'hospitals' : 'fire stations'}`}
            </span>
          </div>
          {places[0] && (
            <a
              href={places[0].googleMapsUri}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-slate-900 text-white rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-800 transition-colors pointer-events-auto"
            >
              <Navigation className="w-3 h-3" />
              Nearest ({formatDistance(places[0].distanceMeters)})
            </a>
          )}
        </div>
      )}

    </div>
  );
}
