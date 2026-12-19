import { useCallback, useEffect, useRef, useState } from 'react';
import type { LatLngPoint } from '../lib/types';
import {
  HIGH_ACCURACY_OPTIONS,
  LOW_ACCURACY_OPTIONS,
  WATCH_HIGH_ACCURACY_OPTIONS,
  WATCH_LOW_ACCURACY_OPTIONS,
  classifyGeolocationError,
  isGeolocationSecureContext,
  isGeolocationSupported,
  isValidGpsCoordinates,
  shouldFallbackToLowAccuracy,
  type GeoErrorKind,
  type GeoPermissionState,
  type GeoStatus,
} from '../lib/geolocation';

export type { GeoStatus, GeoPermissionState, GeoErrorKind };

function toLatLngPoint(pos: GeolocationPosition): LatLngPoint | null {
  const lat = pos?.coords?.latitude;
  const lng = pos?.coords?.longitude;
  if (!isValidGpsCoordinates(lat, lng)) {
    return null;
  }
  const rawAcc = pos.coords.accuracy;
  return {
    lat,
    lng,
    accuracyMeters: Number.isFinite(rawAcc) && rawAcc >= 0 ? Math.round(rawAcc) : 0,
    timestamp: pos.timestamp || Date.now(),
  };
}

export function useGeolocation() {
  const [position, setPosition] = useState<LatLngPoint | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [permissionState, setPermissionState] = useState<GeoPermissionState>(() =>
    isGeolocationSupported() ? 'unknown' : 'unsupported'
  );
  const [errorKind, setErrorKind] = useState<GeoErrorKind>('none');
  const [locationSource, setLocationSource] = useState<'none' | 'gps' | 'manual'>('none');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const watchUsingHighAccuracyRef = useRef<boolean>(true);
  const inFlightPromiseRef = useRef<Promise<LatLngPoint | null> | null>(null);
  const mountedRef = useRef(true);

  const clearWatch = useCallback(() => {
    if (watchIdRef.current !== null && isGeolocationSupported()) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const applyGpsFix = useCallback((point: LatLngPoint) => {
    if (!mountedRef.current) return;
    setPosition(point);
    setLocationSource('gps');
    setStatus('active');
    setPermissionState('granted');
    setErrorKind('none');
    setErrorMessage(null);
  }, []);

  const applyGeoError = useCallback(
    (err: GeolocationPositionError, options?: { stopWatchOnDenied?: boolean }) => {
      if (!mountedRef.current) return;
      const info = classifyGeolocationError(err);
      setStatus(info.status);
      setErrorKind(info.kind);
      setErrorMessage(info.message);
      if (info.permissionState !== 'unknown') {
        setPermissionState(info.permissionState);
      }
      if (
        options?.stopWatchOnDenied !== false &&
        (info.kind === 'denied' || info.kind === 'policy' || info.kind === 'insecure')
      ) {
        clearWatch();
        setIsTracking(false);
      }
    },
    [clearWatch]
  );

  // Triggered explicitly by user click or silently when permissionState is already 'granted'.
  // Calls navigator.geolocation.getCurrentPosition() synchronously inside the click handler
  // so Android Chrome and desktop Chrome honor the user gesture immediately.
  const requestCurrentPosition = useCallback((): Promise<LatLngPoint | null> => {
    if (inFlightPromiseRef.current) {
      return inFlightPromiseRef.current;
    }

    if (!isGeolocationSupported()) {
      setStatus('error');
      setPermissionState('unsupported');
      setErrorKind('unsupported');
      setErrorMessage(
        'Geolocation is not supported by this browser. Open SafeZone in Chrome on Android or desktop.'
      );
      return Promise.resolve(null);
    }

    if (!isGeolocationSecureContext()) {
      setStatus('error');
      setErrorKind('insecure');
      setErrorMessage(
        'Location requires a secure connection (HTTPS or localhost). Open SafeZone using https:// and try again.'
      );
      return Promise.resolve(null);
    }

    setStatus('requesting');
    setErrorKind('none');
    setErrorMessage(null);

    const attempt = (
      highAccuracy: boolean,
      resolve: (point: LatLngPoint | null) => void
    ) => {
      const geoOptions = highAccuracy ? HIGH_ACCURACY_OPTIONS : LOW_ACCURACY_OPTIONS;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          inFlightPromiseRef.current = null;
          const point = toLatLngPoint(pos);
          if (!point) {
            if (mountedRef.current) {
              setStatus('error');
              setErrorKind('unavailable');
              setErrorMessage(
                'Device returned invalid GPS coordinates. Turn on Location Services and try again.'
              );
            }
            resolve(null);
            return;
          }
          applyGpsFix(point);
          resolve(point);
        },
        (err) => {
          const info = classifyGeolocationError(err);
          // Desktop Chrome and indoor Android devices often timeout with enableHighAccuracy: true.
          // Retry once with standard accuracy, but NEVER retry when permission is denied or blocked.
          if (shouldFallbackToLowAccuracy(info.kind, highAccuracy)) {
            attempt(false, resolve);
            return;
          }
          inFlightPromiseRef.current = null;
          applyGeoError(err);
          resolve(null);
        },
        geoOptions
      );
    };

    const promise = new Promise<LatLngPoint | null>((resolve) => {
      try {
        attempt(true, resolve);
      } catch (err) {
        inFlightPromiseRef.current = null;
        applyGeoError(err as GeolocationPositionError);
        resolve(null);
      }
    });

    inFlightPromiseRef.current = promise;
    return promise;
  }, [applyGeoError, applyGpsFix]);

  // Monitor browser location permission state dynamically (granted / denied / prompt).
  // Fetches GPS silently ONLY when permission is already 'granted'.
  useEffect(() => {
    mountedRef.current = true;

    if (!isGeolocationSupported()) {
      setPermissionState('unsupported');
      return;
    }

    if (!isGeolocationSecureContext()) {
      setStatus('error');
      setErrorKind('insecure');
      setErrorMessage(
        'Location requires a secure connection (HTTPS or localhost). Open SafeZone using https:// and try again.'
      );
      return;
    }

    if (!navigator.permissions?.query) {
      return;
    }

    let cancelled = false;
    let statusObj: PermissionStatus | null = null;

    const handlePermissionUpdate = (nextState: PermissionState) => {
      if (cancelled || !mountedRef.current) return;
      setPermissionState(nextState);
      if (nextState === 'granted') {
        void requestCurrentPosition();
      } else if (nextState === 'denied') {
        clearWatch();
        setIsTracking(false);
        setStatus('denied');
        setErrorKind('denied');
        setErrorMessage(
          'Location permission is currently blocked in your browser settings. Allow location access, then tap Retry Location.'
        );
      } else if (nextState === 'prompt') {
        setStatus((prev) => (prev === 'denied' ? 'idle' : prev));
        setErrorKind((prev) => (prev === 'denied' ? 'none' : prev));
        setErrorMessage((prev) => (prev && prev.toLowerCase().includes('denied') ? null : prev));
      }
    };

    const onChange = () => {
      if (statusObj) {
        handlePermissionUpdate(statusObj.state);
      }
    };

    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((perm) => {
        if (cancelled || !mountedRef.current) return;
        statusObj = perm;
        handlePermissionUpdate(perm.state);
        if (typeof perm.addEventListener === 'function') {
          perm.addEventListener('change', onChange);
        } else {
          perm.onchange = onChange;
        }
      })
      .catch(() => {
        // Permissions API unavailable in some browsers — leave idle until user clicks Enable Location
      });

    return () => {
      cancelled = true;
      if (statusObj) {
        if (typeof statusObj.removeEventListener === 'function') {
          statusObj.removeEventListener('change', onChange);
        } else {
          statusObj.onchange = null;
        }
      }
    };
  }, [clearWatch, requestCurrentPosition]);

  const startWatchWithAccuracy = useCallback(
    (highAccuracy: boolean) => {
      watchUsingHighAccuracyRef.current = highAccuracy;
      const options = highAccuracy ? WATCH_HIGH_ACCURACY_OPTIONS : WATCH_LOW_ACCURACY_OPTIONS;
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const point = toLatLngPoint(pos);
          if (!point) return;
          applyGpsFix(point);
        },
        (err) => {
          const info = classifyGeolocationError(err);
          if (shouldFallbackToLowAccuracy(info.kind, watchUsingHighAccuracyRef.current)) {
            clearWatch();
            startWatchWithAccuracy(false);
            return;
          }
          // Preserve last verified GPS position on transient timeout/unavailable errors,
          // while honestly surfacing the error status.
          applyGeoError(err);
        },
        options
      );
    },
    [applyGeoError, applyGpsFix, clearWatch]
  );

  const startTracking = useCallback(() => {
    if (!isGeolocationSupported()) {
      setStatus('error');
      setPermissionState('unsupported');
      setErrorKind('unsupported');
      setErrorMessage(
        'Geolocation is not supported by this browser. Open SafeZone in Chrome on Android or desktop.'
      );
      return;
    }

    if (!isGeolocationSecureContext()) {
      setStatus('error');
      setErrorKind('insecure');
      setErrorMessage(
        'Location requires a secure connection (HTTPS or localhost). Open SafeZone using https:// and try again.'
      );
      return;
    }

    if (watchIdRef.current !== null) return;
    setStatus('requesting');
    setErrorKind('none');
    setErrorMessage(null);
    setIsTracking(true);
    startWatchWithAccuracy(true);
  }, [startWatchWithAccuracy]);

  const stopTracking = useCallback(() => {
    clearWatch();
    setIsTracking(false);
    setStatus((prev) => (prev === 'requesting' ? 'idle' : prev));
  }, [clearWatch]);

  const setManualPosition = useCallback((lat: number, lng: number) => {
    if (!isValidGpsCoordinates(lat, lng)) return;
    setPosition({
      lat,
      lng,
      accuracyMeters: 0,
      timestamp: Date.now(),
    });
    setLocationSource('manual');
    setStatus('active');
    setErrorKind('none');
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      clearWatch();
    };
  }, [clearWatch]);

  return {
    position,
    locationSource,
    isTracking,
    status,
    permissionState,
    errorKind,
    errorMessage,
    requestCurrentPosition,
    startTracking,
    stopTracking,
    setManualPosition,
  };
}
