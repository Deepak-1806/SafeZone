import type { NearbyPlace, PlaceCategory } from './types';

/**
 * Strictly in-memory, per-tab Google Maps Platform session cache.
 * - Never persisted to localStorage (avoids long-term caching of Places content).
 * - Prevents duplicate Places / Routes API calls when switching tabs, toggling categories,
 *   receiving tiny GPS drift updates, or clicking the same station details repeatedly.
 */

export const NEARBY_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const NEARBY_ERROR_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes
export const MANUAL_REFRESH_COOLDOWN_MS = 30 * 1000; // 30 seconds
export const TEXT_SEARCH_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const ROUTE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const GRID_DIVISOR = 200; // 0.005 deg (~550m latitude grid) to absorb minor GPS drift

export function roundToGridCoord(value: number): number {
  return Math.round(value * GRID_DIVISOR) / GRID_DIVISOR;
}

export function buildNearbyCacheKey(
  lat: number,
  lng: number,
  category: PlaceCategory,
  radiusMeters: number
): string {
  const gridLat = roundToGridCoord(lat).toFixed(3);
  const gridLng = roundToGridCoord(lng).toFixed(3);
  const clampedRadius = Math.min(Math.max(Math.round(radiusMeters), 500), 50000);
  return `${gridLat},${gridLng}|${category}|${clampedRadius}`;
}

export function buildTextSearchCacheKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function buildRouteCacheKey(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  travelMode: 'WALKING' | 'DRIVING'
): string {
  return `${roundToGridCoord(originLat).toFixed(3)},${roundToGridCoord(originLng).toFixed(3)}->${destLat.toFixed(5)},${destLng.toFixed(5)}:${travelMode}`;
}

interface CacheEntry<T> {
  value: T;
  fetchedAtMs: number;
}

interface ErrorEntry {
  message: string;
  failedAtMs: number;
}

export interface TextSearchResult {
  lat: number;
  lng: number;
  label: string;
}

export interface CachedRouteResult {
  distanceMeters: number;
  durationMillis: number;
  pathPoints?: Array<{ lat: number; lng: number }>;
  hasPrimary: boolean;
}

const nearbyCache = new Map<string, CacheEntry<NearbyPlace[]>>();
const nearbyErrors = new Map<string, ErrorEntry>();
const nearbyInFlight = new Map<string, Promise<NearbyPlace[]>>();
const lastManualRefreshAt = new Map<string, number>();

const textSearchCache = new Map<string, CacheEntry<TextSearchResult | null>>();
const textSearchInFlight = new Map<string, Promise<TextSearchResult | null>>();

const placeDetailsCache = new Map<string, Partial<NearbyPlace>>();
const placeDetailsInFlight = new Map<string, Promise<Partial<NearbyPlace>>>();

const routeSummaryCache = new Map<string, CacheEntry<CachedRouteResult>>();
const routeInFlight = new Map<string, Promise<unknown>>();

export function getCachedNearbyPlaces(
  key: string,
  nowMs: number = Date.now()
): NearbyPlace[] | null {
  const entry = nearbyCache.get(key);
  if (!entry) return null;
  if (nowMs - entry.fetchedAtMs > NEARBY_CACHE_TTL_MS) {
    nearbyCache.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedNearbyPlaces(
  key: string,
  places: NearbyPlace[],
  nowMs: number = Date.now()
): void {
  nearbyErrors.delete(key);
  nearbyCache.set(key, { value: places, fetchedAtMs: nowMs });
}

export function getCachedNearbyError(
  key: string,
  nowMs: number = Date.now()
): string | null {
  const entry = nearbyErrors.get(key);
  if (!entry) return null;
  if (nowMs - entry.failedAtMs > NEARBY_ERROR_COOLDOWN_MS) {
    nearbyErrors.delete(key);
    return null;
  }
  return entry.message;
}

export function setCachedNearbyError(
  key: string,
  message: string,
  nowMs: number = Date.now()
): void {
  nearbyErrors.set(key, { message, failedAtMs: nowMs });
}

export function getInFlightNearby(key: string): Promise<NearbyPlace[]> | null {
  return nearbyInFlight.get(key) ?? null;
}

export function setInFlightNearby(key: string, promise: Promise<NearbyPlace[]> | null): void {
  if (promise) {
    nearbyInFlight.set(key, promise);
  } else {
    nearbyInFlight.delete(key);
  }
}

export function canManualRefreshNearby(
  key: string,
  nowMs: number = Date.now()
): { allowed: boolean; remainingSeconds: number } {
  const last = lastManualRefreshAt.get(key);
  if (last === undefined) return { allowed: true, remainingSeconds: 0 };
  const elapsed = nowMs - last;
  if (elapsed >= MANUAL_REFRESH_COOLDOWN_MS) {
    return { allowed: true, remainingSeconds: 0 };
  }
  return {
    allowed: false,
    remainingSeconds: Math.ceil((MANUAL_REFRESH_COOLDOWN_MS - elapsed) / 1000),
  };
}

export function markManualRefreshNearby(key: string, nowMs: number = Date.now()): void {
  lastManualRefreshAt.set(key, nowMs);
  nearbyCache.delete(key);
  nearbyErrors.delete(key);
}

export function getCachedTextSearch(
  key: string,
  nowMs: number = Date.now()
): { hit: true; value: TextSearchResult | null } | { hit: false } {
  const entry = textSearchCache.get(key);
  if (!entry) return { hit: false };
  if (nowMs - entry.fetchedAtMs > TEXT_SEARCH_TTL_MS) {
    textSearchCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

export function setCachedTextSearch(
  key: string,
  value: TextSearchResult | null,
  nowMs: number = Date.now()
): void {
  textSearchCache.set(key, { value, fetchedAtMs: nowMs });
}

export function getInFlightTextSearch(key: string): Promise<TextSearchResult | null> | null {
  return textSearchInFlight.get(key) ?? null;
}

export function setInFlightTextSearch(
  key: string,
  promise: Promise<TextSearchResult | null> | null
): void {
  if (promise) {
    textSearchInFlight.set(key, promise);
  } else {
    textSearchInFlight.delete(key);
  }
}

export function getCachedPlaceDetails(placeId: string): Partial<NearbyPlace> | null {
  return placeDetailsCache.get(placeId) ?? null;
}

export function setCachedPlaceDetails(placeId: string, details: Partial<NearbyPlace>): void {
  placeDetailsCache.set(placeId, details);
}

export function getInFlightPlaceDetails(placeId: string): Promise<Partial<NearbyPlace>> | null {
  return placeDetailsInFlight.get(placeId) ?? null;
}

export function setInFlightPlaceDetails(
  placeId: string,
  promise: Promise<Partial<NearbyPlace>> | null
): void {
  if (promise) {
    placeDetailsInFlight.set(placeId, promise);
  } else {
    placeDetailsInFlight.delete(placeId);
  }
}

export function getCachedRouteSummary(
  key: string,
  nowMs: number = Date.now()
): CachedRouteResult | null {
  const entry = routeSummaryCache.get(key);
  if (!entry) return null;
  if (nowMs - entry.fetchedAtMs > ROUTE_CACHE_TTL_MS) {
    routeSummaryCache.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedRouteSummary(
  key: string,
  value: CachedRouteResult,
  nowMs: number = Date.now()
): void {
  routeSummaryCache.set(key, { value, fetchedAtMs: nowMs });
}

export function getInFlightRoute(key: string): Promise<unknown> | null {
  return routeInFlight.get(key) ?? null;
}

export function setInFlightRoute(key: string, promise: Promise<unknown> | null): void {
  if (promise) {
    routeInFlight.set(key, promise);
  } else {
    routeInFlight.delete(key);
  }
}

export function clearNearbyErrors(): void {
  nearbyErrors.clear();
}

export function resetMapsSessionCacheForTests(): void {
  nearbyCache.clear();
  nearbyErrors.clear();
  nearbyInFlight.clear();
  lastManualRefreshAt.clear();
  textSearchCache.clear();
  textSearchInFlight.clear();
  placeDetailsCache.clear();
  placeDetailsInFlight.clear();
  routeSummaryCache.clear();
  routeInFlight.clear();
}
