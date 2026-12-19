import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Car,
  ExternalLink,
  Footprints,
  Loader2,
  LocateFixed,
  Navigation,
  Phone,
  RefreshCw,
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
  buildNearbyCacheKey,
  buildRouteCacheKey,
  buildTextSearchCacheKey,
  getCachedNearbyError,
  getCachedNearbyPlaces,
  getCachedPlaceDetails,
  getCachedRouteSummary,
  getCachedTextSearch,
  getInFlightNearby,
  getInFlightPlaceDetails,
  getInFlightRoute,
  getInFlightTextSearch,
  roundToGridCoord,
  setCachedNearbyError,
  setCachedNearbyPlaces,
  setCachedPlaceDetails,
  setCachedRouteSummary,
  setCachedTextSearch,
  setInFlightNearby,
  setInFlightPlaceDetails,
  setInFlightRoute,
  setInFlightTextSearch,
  type TextSearchResult,
} from '../lib/mapsCache';
import {
  buildExternalMapsCoordsUrl,
  buildExternalMapsNearbyUrl,
  classifyMapsError,
  dispatchMapsError,
  getCategorySearchLabel,
  getMapsErrorCopy,
  type MapsErrorKind,
} from '../lib/mapsErrors';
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
  mapsError?: MapsErrorKind;
  onRetryMaps?: () => void;
  onRequestLocation?: () => void;
  category: PlaceCategory;
  radiusMeters: number;
  refreshNonce?: number;
  heightClassName?: string;
  selectedPlaceId?: string | null;
  onSelectPlace?: (place: NearbyPlace | null) => void;
  onPlacesLoaded?: (places: NearbyPlace[]) => void;
  onSearchStatusChange?: (status: { loading: boolean; error: string | null; fromCache: boolean }) => void;
  onRouteSummaryChange?: (summary: RouteSummary | null) => void;
  travelMode?: 'WALKING' | 'DRIVING';
  showRouteToSelected?: boolean;
  onManualLocation?: (lat: number, lng: number, label: string) => void;
  compact?: boolean;
  isSos?: boolean;
}

function MapsLoadingWatcher({
  onLoadingChange,
}: {
  onLoadingChange: (loading: boolean) => void;
}) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    const isLoading =
      status === APILoadingStatus.NOT_LOADED || status === APILoadingStatus.LOADING;
    onLoadingChange(isLoading);

    if (status === APILoadingStatus.AUTH_FAILURE) {
      dispatchMapsError('api_key');
    } else if (status === APILoadingStatus.FAILED) {
      dispatchMapsError('load_failed');
    }
  }, [onLoadingChange, status]);

  return null;
}

function PanController({ center }: { center: { lat: number; lng: number } }) {
  const map = useMap();
  const prevKeyRef = useRef<string | null>(null);
  const gridLat = roundToGridCoord(center.lat).toFixed(3);
  const gridLng = roundToGridCoord(center.lng).toFixed(3);

  useEffect(() => {
    if (!map) return;
    const key = `${gridLat},${gridLng}`;
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;
    map.panTo({ lat: center.lat, lng: center.lng });
    const currentZoom = (map as unknown as { getZoom?: () => number }).getZoom?.();
    if (typeof currentZoom === 'number' && currentZoom < 12) {
      map.setZoom(14);
    }
  }, [map, gridLat, gridLng, center.lat, center.lng]);

  return null;
}

function NearbyPlacesController({
  center,
  radiusMeters,
  category,
  refreshNonce,
  onPlacesLoaded,
  onSearchStatus,
}: {
  center: { lat: number; lng: number };
  radiusMeters: number;
  category: PlaceCategory;
  refreshNonce: number;
  onPlacesLoaded?: (places: NearbyPlace[]) => void;
  onSearchStatus: (state: { loading: boolean; error: string | null; fromCache: boolean }) => void;
}) {
  const placesLib = useMapsLibrary('places');

  const onPlacesLoadedRef = useRef(onPlacesLoaded);
  const onSearchStatusRef = useRef(onSearchStatus);

  useEffect(() => {
    onPlacesLoadedRef.current = onPlacesLoaded;
    onSearchStatusRef.current = onSearchStatus;
  });

  const gridLat = roundToGridCoord(center.lat);
  const gridLng = roundToGridCoord(center.lng);
  const clampedRadius = Math.min(Math.max(Math.round(radiusMeters), 500), 50000);
  const requestKey = buildNearbyCacheKey(center.lat, center.lng, category, clampedRadius);

  useEffect(() => {
    if (!placesLib) return;

    // Serve fresh session-cached results immediately without hitting Places API
    const cached = getCachedNearbyPlaces(requestKey);
    if (cached) {
      onSearchStatusRef.current({ loading: false, error: null, fromCache: true });
      onPlacesLoadedRef.current?.(cached);
      return;
    }

    // Respect short error cooldown so tab switches do not hammer a failing endpoint
    const cachedError = getCachedNearbyError(requestKey);
    if (cachedError) {
      onSearchStatusRef.current({ loading: false, error: cachedError, fromCache: false });
      return;
    }

    let cancelled = false;
    let activePromise = getInFlightNearby(requestKey);

    onSearchStatusRef.current({ loading: true, error: null, fromCache: false });

    if (!activePromise) {
      const searchCenter = { lat: gridLat, lng: gridLng };
      activePromise = (
        placesLib as unknown as {
          Place: { searchNearby: (req: unknown) => Promise<SdkPlacesResponse> };
          SearchNearbyRankPreference: { DISTANCE: unknown };
        }
      ).Place.searchNearby({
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
        rankPreference: (
          placesLib as unknown as { SearchNearbyRankPreference: { DISTANCE: unknown } }
        ).SearchNearbyRankPreference.DISTANCE,
        language: 'en-US',
      })
        .then(({ places }: SdkPlacesResponse) => {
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
              googleMapsUri:
                p.googleMapsURI || buildExternalMapsCoordsUrl(lat, lng),
              businessStatus: p.businessStatus || '',
              category,
              placeInstance: p,
            });
          }
          mapped.sort((a, b) => a.distanceMeters - b.distanceMeters);
          setCachedNearbyPlaces(requestKey, mapped);
          return mapped;
        })
        .finally(() => {
          setInFlightNearby(requestKey, null);
        });

      setInFlightNearby(requestKey, activePromise);
    }

    activePromise
      .then((results) => {
        if (cancelled) return;
        onSearchStatusRef.current({ loading: false, error: null, fromCache: false });
        onPlacesLoadedRef.current?.(results);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const kind = classifyMapsError(err);
        const copy = getMapsErrorCopy(kind, true);
        setCachedNearbyError(requestKey, copy.message);
        if (kind !== 'load_failed') {
          dispatchMapsError(kind);
        }
        console.warn('Nearby station search unavailable:', kind, err instanceof Error ? err.message : err);
        onSearchStatusRef.current({
          loading: false,
          error:
            kind === 'load_failed'
              ? 'Unable to load nearby locations right now. Try again shortly or open Google Maps directly.'
              : copy.message,
          fromCache: false,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, requestKey, gridLat, gridLng, category, clampedRadius, refreshNonce]);

  return null;
}

function ManualSearchController({
  searchQuery,
  searchTrigger,
  onManualLocation,
  onSearchStatus,
}: {
  searchQuery: string;
  searchTrigger: number;
  onManualLocation?: (lat: number, lng: number, label: string) => void;
  onSearchStatus: (state: { loading: boolean; error: string | null; fromCache: boolean }) => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const lastHandledTriggerRef = useRef(0);

  const onManualLocationRef = useRef(onManualLocation);
  const onSearchStatusRef = useRef(onSearchStatus);

  useEffect(() => {
    onManualLocationRef.current = onManualLocation;
    onSearchStatusRef.current = onSearchStatus;
  });

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!placesLib || !searchTrigger || !trimmed) return;
    if (lastHandledTriggerRef.current === searchTrigger) return;
    lastHandledTriggerRef.current = searchTrigger;

    const cacheKey = buildTextSearchCacheKey(trimmed);
    const cached = getCachedTextSearch(cacheKey);
    if (cached.hit) {
      if (!cached.value) {
        onSearchStatusRef.current({
          loading: false,
          error: `No location found for "${trimmed}".`,
          fromCache: true,
        });
      } else {
        onSearchStatusRef.current({ loading: false, error: null, fromCache: true });
        onManualLocationRef.current?.(cached.value.lat, cached.value.lng, cached.value.label);
        if (map) {
          map.panTo({ lat: cached.value.lat, lng: cached.value.lng });
          map.setZoom(14);
        }
      }
      return;
    }

    let cancelled = false;
    let activePromise = getInFlightTextSearch(cacheKey);
    onSearchStatusRef.current({ loading: true, error: null, fromCache: false });

    if (!activePromise) {
      activePromise = (
        placesLib as unknown as {
          Place: { searchByText: (req: unknown) => Promise<SdkPlacesResponse> };
        }
      ).Place.searchByText({
        textQuery: trimmed,
        fields: ['id', 'displayName', 'location', 'formattedAddress'],
        maxResultCount: 1,
        language: 'en-US',
      })
        .then(({ places }: SdkPlacesResponse): TextSearchResult | null => {
          const first = places?.[0];
          if (!first?.location) {
            setCachedTextSearch(cacheKey, null);
            return null;
          }
          const lat =
            typeof first.location.lat === 'function'
              ? first.location.lat()
              : Number(first.location.lat);
          const lng =
            typeof first.location.lng === 'function'
              ? first.location.lng()
              : Number(first.location.lng);
          const result: TextSearchResult = {
            lat,
            lng,
            label: first.displayName || first.formattedAddress || trimmed,
          };
          setCachedTextSearch(cacheKey, result);
          return result;
        })
        .finally(() => {
          setInFlightTextSearch(cacheKey, null);
        });

      setInFlightTextSearch(cacheKey, activePromise);
    }

    activePromise
      .then((result) => {
        if (cancelled) return;
        if (!result) {
          onSearchStatusRef.current({
            loading: false,
            error: `No location found for "${trimmed}".`,
            fromCache: false,
          });
          return;
        }
        onSearchStatusRef.current({ loading: false, error: null, fromCache: false });
        onManualLocationRef.current?.(result.lat, result.lng, result.label);
        if (map) {
          map.panTo({ lat: result.lat, lng: result.lng });
          map.setZoom(14);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const kind = classifyMapsError(err);
        if (kind !== 'load_failed') {
          dispatchMapsError(kind);
        }
        onSearchStatusRef.current({
          loading: false,
          error:
            kind === 'load_failed'
              ? 'Area search is temporarily unavailable.'
              : getMapsErrorCopy(kind, true).message,
          fromCache: false,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, map, searchQuery, searchTrigger]);

  return null;
}

/**
 * Only mounted on the full Live Map view when a station is actively selected.
 * Prevents Overview compact previews from loading the Routes API library at all.
 */
function RouteController({
  origin,
  destination,
  travelMode,
  onRouteSummaryChange,
}: {
  origin: { lat: number; lng: number };
  destination: NearbyPlace;
  travelMode: 'WALKING' | 'DRIVING';
  onRouteSummaryChange?: (summary: RouteSummary | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<SdkPolyline[]>([]);
  const onRouteSummaryRef = useRef(onRouteSummaryChange);

  useEffect(() => {
    onRouteSummaryRef.current = onRouteSummaryChange;
  });

  const gridOriginLat = roundToGridCoord(origin.lat);
  const gridOriginLng = roundToGridCoord(origin.lng);
  const destId = destination.id;
  const destLat = destination.location.lat;
  const destLng = destination.location.lng;
  const requestKey = buildRouteCacheKey(origin.lat, origin.lng, destLat, destLng, travelMode);

  useEffect(() => {
    if (!routesLib || !map) return;

    const cached = getCachedRouteSummary(requestKey);
    if (cached && !cached.hasPrimary) {
      onRouteSummaryRef.current?.(null);
      return;
    }

    let cancelled = false;
    let activePromise = getInFlightRoute(requestKey) as Promise<SdkComputeRoutesResponse> | null;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!activePromise) {
      activePromise = (
        routesLib as unknown as {
          Route: { computeRoutes: (req: unknown) => Promise<SdkComputeRoutesResponse> };
        }
      ).Route.computeRoutes({
        origin: { lat: gridOriginLat, lng: gridOriginLng },
        destination: { lat: destLat, lng: destLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      }).finally(() => {
        setInFlightRoute(requestKey, null);
      });

      setInFlightRoute(requestKey, activePromise);
    }

    activePromise
      .then(({ routes }: SdkComputeRoutesResponse) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) {
          setCachedRouteSummary(requestKey, {
            distanceMeters: 0,
            durationMillis: 0,
            hasPrimary: false,
          });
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
        const distanceMeters = primary.distanceMeters ?? 0;
        const durationMillis = primary.durationMillis ?? 0;
        setCachedRouteSummary(requestKey, {
          distanceMeters,
          durationMillis,
          hasPrimary: true,
        });
        onRouteSummaryRef.current?.({
          distanceMeters,
          durationMillis,
          destinationId: destId,
          travelMode,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const kind = classifyMapsError(err);
        if (kind !== 'load_failed') {
          dispatchMapsError(kind);
        }
        console.warn('Route computation unavailable:', kind, err instanceof Error ? err.message : err);
        onRouteSummaryRef.current?.(null);
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [
    routesLib,
    map,
    requestKey,
    gridOriginLat,
    gridOriginLng,
    destId,
    destLat,
    destLng,
    travelMode,
  ]);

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
  onRetryMaps,
  onRequestLocation,
  category,
  radiusMeters,
  refreshNonce = 0,
  heightClassName = 'h-[420px]',
  selectedPlaceId = null,
  onSelectPlace,
  onPlacesLoaded,
  onSearchStatusChange,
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
  const [sdkLoading, setSdkLoading] = useState(true);
  const [searchStatus, setSearchStatus] = useState<{
    loading: boolean;
    error: string | null;
    fromCache: boolean;
  }>({
    loading: false,
    error: null,
    fromCache: false,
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

  useEffect(() => {
    onSearchStatusChange?.(searchStatus);
  }, [onSearchStatusChange, searchStatus]);

  // Immediately hydrate cached places when switching category/radius/location so UI feels instant
  useEffect(() => {
    setLocalSelectedId(null);
    if (!center) {
      setPlaces([]);
      return;
    }
    const key = buildNearbyCacheKey(center.lat, center.lng, category, radiusMeters);
    const cached = getCachedNearbyPlaces(key);
    if (cached) {
      setPlaces(cached);
      onPlacesLoaded?.(cached);
      setSearchStatus({ loading: false, error: null, fromCache: true });
    } else {
      setPlaces([]);
    }
  }, [category, radiusMeters, center?.lat, center?.lng, onPlacesLoaded]);

  const handlePlacesLoaded = useCallback(
    (next: NearbyPlace[]) => {
      setPlaces(next);
      onPlacesLoaded?.(next);
    },
    [onPlacesLoaded]
  );

  const handleSearchStatus = useCallback(
    (next: { loading: boolean; error: string | null; fromCache: boolean }) => {
      setSearchStatus(next);
    },
    []
  );

  const selectedBase = places.find((p) => p.id === effectiveSelectedId) ?? null;
  const cachedSelectedDetails = selectedBase ? getCachedPlaceDetails(selectedBase.id) : null;
  const selectedMerged: NearbyPlace | null = selectedBase
    ? {
        ...selectedBase,
        ...(cachedSelectedDetails ?? {}),
        ...(detailsMap[selectedBase.id] ?? {}),
      }
    : null;

  // On-demand Place Details fetch with shared session cache so clicking the same station twice never re-bills
  useEffect(() => {
    if (!selectedBase?.placeInstance || mapsError !== 'none') return;
    const existing = getCachedPlaceDetails(selectedBase.id);
    if (existing?.detailsLoaded) {
      setDetailsMap((prev) =>
        prev[selectedBase.id]?.detailsLoaded
          ? prev
          : { ...prev, [selectedBase.id]: existing }
      );
      return;
    }

    let cancelled = false;
    let activePromise = getInFlightPlaceDetails(selectedBase.id);

    if (!activePromise) {
      activePromise = selectedBase.placeInstance
        .fetchFields({
          fields: [
            'nationalPhoneNumber',
            'internationalPhoneNumber',
            'websiteURI',
            'openingHours',
          ],
        })
        .then(() => {
          const p = selectedBase.placeInstance!;
          const result: Partial<NearbyPlace> = {
            nationalPhoneNumber: p.nationalPhoneNumber || undefined,
            internationalPhoneNumber: p.internationalPhoneNumber || undefined,
            websiteUri: p.websiteURI || undefined,
            weekdayDescriptions: p.openingHours?.weekdayDescriptions || undefined,
            detailsLoaded: true,
          };
          setCachedPlaceDetails(selectedBase.id, result);
          return result;
        })
        .finally(() => {
          setInFlightPlaceDetails(selectedBase.id, null);
        });
      setInFlightPlaceDetails(selectedBase.id, activePromise);
    }

    activePromise
      .then((details) => {
        if (cancelled) return;
        setDetailsMap((prev) => ({ ...prev, [selectedBase.id]: details }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const kind = classifyMapsError(err);
        if (kind !== 'load_failed') {
          dispatchMapsError(kind);
        }
        const fallback: Partial<NearbyPlace> = { detailsLoaded: true };
        setCachedPlaceDetails(selectedBase.id, fallback);
        setDetailsMap((prev) => ({ ...prev, [selectedBase.id]: fallback }));
      });

    return () => {
      cancelled = true;
    };
  }, [selectedBase, mapsError]);

  const handleSelectMarker = useCallback(
    (place: NearbyPlace) => {
      const merged = {
        ...place,
        ...(getCachedPlaceDetails(place.id) ?? {}),
        ...(detailsMap[place.id] ?? {}),
      };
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

  // Clear route summary when routing is turned off or station deselected
  useEffect(() => {
    if (!showRouteToSelected || !selectedMerged) {
      setLocalRoute(null);
      onRouteSummaryChange?.(null);
    }
  }, [showRouteToSelected, selectedMerged, onRouteSummaryChange]);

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
        </div>
      </div>
    );
  }

  const safeCenter = validCenter;

  // Immediately stop mounting <GoogleMap>, Places, and Routes when key is missing or Maps failed
  if (!hasMapsKey || mapsError !== 'none') {
    const copy = getMapsErrorCopy(mapsError, hasMapsKey);
    const coordsUrl = buildExternalMapsCoordsUrl(safeCenter.lat, safeCenter.lng);
    const nearbyUrl = buildExternalMapsNearbyUrl(safeCenter.lat, safeCenter.lng, category);
    const categoryLabel = getCategorySearchLabel(category);

    return (
      <div
        className={`relative w-full ${heightClassName} rounded-xl overflow-y-auto bg-slate-50 border border-slate-200 flex items-center justify-center p-5 sm:p-6 text-center`}
      >
        <div className="max-w-md space-y-3">
          <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="font-display text-sm sm:text-base font-bold text-slate-900">
              {copy.title}
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">{copy.message}</p>
            <p className="text-[11px] text-slate-500 leading-snug">{copy.hint}</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-800">
            {locationSource === 'manual' ? 'Searched area: ' : 'Device GPS: '}
            {formatCoordinates(safeCenter.lat, safeCenter.lng)}
            {typeof accuracyMeters === 'number' && accuracyMeters > 0 && locationSource === 'gps'
              ? ` (±${accuracyMeters}m)`
              : ''}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <a
              href={coordsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors min-h-[40px]"
            >
              Open Coordinates in Google Maps
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={nearbyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 transition-colors min-h-[40px]"
            >
              Find Nearby {categoryLabel}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {hasMapsKey && onRetryMaps && (
              <button
                type="button"
                onClick={onRetryMaps}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors min-h-[40px] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Map
              </button>
            )}
          </div>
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
        <MapsLoadingWatcher onLoadingChange={setSdkLoading} />
        <PanController center={safeCenter} />
        <NearbyPlacesController
          center={safeCenter}
          radiusMeters={radiusMeters}
          category={category}
          refreshNonce={refreshNonce}
          onPlacesLoaded={handlePlacesLoaded}
          onSearchStatus={handleSearchStatus}
        />

        {!compact && onManualLocation && searchTrigger > 0 && (
          <ManualSearchController
            searchQuery={submittedSearch}
            searchTrigger={searchTrigger}
            onManualLocation={onManualLocation}
            onSearchStatus={handleSearchStatus}
          />
        )}

        {!compact && showRouteToSelected && selectedMerged && (
          <RouteController
            origin={safeCenter}
            destination={selectedMerged}
            travelMode={effectiveTravelMode}
            onRouteSummaryChange={handleRouteChange}
          />
        )}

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

        {/* Nearby station markers (real Places API results only) */}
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

      {/* Initial Maps SDK loading indicator */}
      {sdkLoading && (
        <div className="absolute inset-0 z-20 bg-slate-100/85 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-slate-700 pointer-events-none">
          <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
          <p className="text-xs font-medium">Loading Google Maps...</p>
        </div>
      )}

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
