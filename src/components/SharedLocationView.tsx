import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, Timestamp } from 'firebase/firestore';
import { AdvancedMarker, Map as GoogleMap, useMap } from '@vis.gl/react-google-maps';
import { ArrowLeft, ExternalLink, MapPin, ShieldAlert } from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import { db } from '../lib/firebase';
import { getMapsErrorCopy } from '../lib/mapsErrors';
import type { LiveShareRecord } from '../lib/types';
import {
  buildGoogleMapsLink,
  formatCoordinates,
  formatRelativeTime,
  ID_PATTERN,
} from '../lib/validation';

interface SharedLocationViewProps {
  shareId: string;
  onExit: () => void;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return Date.now();
}

function LivePanController({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const prevRef = useRef<string | null>(null);
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;

  useEffect(() => {
    if (!map || prevRef.current === key) return;
    prevRef.current = key;
    map.panTo({ lat, lng });
  }, [map, key, lat, lng]);

  return null;
}

export function SharedLocationView({ shareId, onExit }: SharedLocationViewProps) {
  const { mapsError } = useSafeZone();
  const [record, setRecord] = useState<LiveShareRecord | null>(null);
  const [status, setStatus] = useState<'loading' | 'active' | 'inactive'>('loading');
  const hasMapsKey = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '');

  useEffect(() => {
    if (!shareId || shareId.length < 20 || shareId.length > 64 || !ID_PATTERN.test(shareId)) {
      setStatus('inactive');
      return;
    }

    const ref = doc(db, 'liveShares', shareId);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setRecord(null);
          setStatus('inactive');
          return;
        }
        const raw = snap.data();
        if (!raw.isActive) {
          setRecord(null);
          setStatus('inactive');
          return;
        }
        setRecord({
          shareId: String(raw.shareId || shareId),
          ownerId: String(raw.ownerId || ''),
          senderLabel: String(raw.senderLabel || 'SafeZone User'),
          isActive: Boolean(raw.isActive),
          isSos: Boolean(raw.isSos),
          lat: Number(raw.lat || 0),
          lng: Number(raw.lng || 0),
          accuracyMeters: Number(raw.accuracyMeters || 0),
          message: String(raw.message || ''),
          createdAtMs: toMs(raw.createdAt),
          updatedAtMs: toMs(raw.updatedAt),
        });
        setStatus('active');
      },
      () => {
        setRecord(null);
        setStatus('inactive');
      }
    );

    return unsubscribe;
  }, [shareId]);

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 px-4 md:px-8 flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900">
          SafeZone
        </span>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 py-2 px-3 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Open SafeZone
        </button>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 md:px-8 py-8">
        {status === 'loading' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <p className="text-sm text-slate-600">Connecting to shared live location...</p>
          </div>
        )}

        {status === 'inactive' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-4">
              <MapPin className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900 mb-2">
              This live link has ended
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed mb-6">
              The sender has stopped sharing their live location or this link is invalid. If you are concerned about someone&apos;s safety, contact them directly or call local emergency services.
            </p>
            <button
              type="button"
              onClick={onExit}
              className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Go to SafeZone
            </button>
          </div>
        )}

        {status === 'active' && record && (
          <div className="space-y-5">
            {record.isSos && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-sm font-bold text-red-900">
                    SOS Alert Active — {record.senderLabel}
                  </h2>
                  <p className="text-sm text-red-800 mt-0.5 leading-relaxed">{record.message}</p>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-5 md:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900">
                    {record.senderLabel}&apos;s live location
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    <span>Updated {formatRelativeTime(record.updatedAtMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCoordinates(record.lat, record.lng)}</span>
                    {record.accuracyMeters > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>±{record.accuracyMeters} m</span>
                      </>
                    )}
                  </div>
                </div>
                <a
                  href={buildGoogleMapsLink(record.lat, record.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  Open Directions
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              <div className="h-[420px] w-full">
                {hasMapsKey && mapsError === 'none' ? (
                  <GoogleMap
                    defaultCenter={{ lat: record.lat, lng: record.lng }}
                    defaultZoom={15}
                    mapId="DEMO_MAP_ID"
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    className="w-full h-full"
                  >
                    <LivePanController lat={record.lat} lng={record.lng} />
                    <AdvancedMarker
                      position={{ lat: record.lat, lng: record.lng }}
                      title={record.senderLabel}
                    >
                      <div className="relative flex items-center justify-center">
                        {record.isSos && (
                          <span className="absolute w-10 h-10 rounded-full bg-red-500/35 animate-sos-ring" />
                        )}
                        <div
                          className={`w-5 h-5 rounded-full border-[3px] border-white shadow-md ${
                            record.isSos ? 'bg-red-600' : 'bg-teal-600'
                          }`}
                        />
                      </div>
                    </AdvancedMarker>
                  </GoogleMap>
                ) : (
                  <div className="h-full w-full bg-slate-100 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <p className="font-display text-sm font-bold text-slate-900">
                      {getMapsErrorCopy(mapsError, hasMapsKey).title}
                    </p>
                    <p className="text-xs text-slate-600 max-w-md leading-relaxed">
                      {getMapsErrorCopy(mapsError, hasMapsKey).message} Use Open Directions above to view the shared coordinates in Google Maps.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {!record.isSos && record.message && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-xs font-medium text-slate-500 mb-1">Status note</h2>
                <p className="text-sm text-slate-900 leading-relaxed">{record.message}</p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
