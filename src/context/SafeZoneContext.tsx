import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { safetyAudio } from '../lib/audio';
import { DEFAULT_SOS_MESSAGE, HELPLINES_BY_REGION, INDIA_EMERGENCY_NUMBER } from '../lib/constants';
import { auth, authPersistenceReady, db, googleProvider, handleFirestoreError, isQuotaError, OperationType } from '../lib/firebase';
import {
  loadGuestMode,
  loadLocalAlerts,
  loadLocalContacts,
  loadLocalRegion,
  loadLocalSosMessage,
  planGuestContactMigration,
  saveGuestMode,
  saveLocalAlerts,
  saveLocalContacts,
  saveLocalRegion,
  saveLocalSosMessage,
  sortContacts,
  type MigrationPlan,
} from '../lib/storage';
import type {
  EmergencyContact,
  LatLngPoint,
  NearbyPlace,
  RegionCode,
  SosAlertRecord,
  UserProfile,
} from '../lib/types';
import {
  buildGoogleMapsLink,
  clampNumber,
  clampText,
  computeDistanceMeters,
  generateShareToken,
  generateShortId,
  isLikelyMobileDevice,
  mapFirebaseAuthError,
  SCHEMA_LIMITS,
  triggerPhoneDialer,
} from '../lib/validation';
import { useGeolocation, type GeoErrorKind, type GeoPermissionState } from '../hooks/useGeolocation';
import {
  buildContactNotificationRecords,
  buildSosNotificationPayload,
  transitionContactRecordToOpened,
  type ContactNotificationRecord,
  type NotificationChannel,
  type SosNotificationPayload,
} from '../lib/notifications';
import {
  clearDailyQuotaLatch,
  isDailyQuotaLatched,
  latchDailyQuota,
  pickHigherPriorityMapsError,
  type MapsErrorKind,
} from '../lib/mapsErrors';
import { clearNearbyErrors } from '../lib/mapsCache';

function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

export interface ContactInput {
  name: string;
  relationship: string;
  phone: string;
  email: string;
  isPrimary: boolean;
  notes: string;
}

interface SafeZoneContextValue {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  isGuestMode: boolean;
  enterGuestMode: () => void;
  profile: UserProfile | null;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  signOutUser: () => Promise<void>;
  regionCode: RegionCode;
  setRegionCode: (region: RegionCode) => Promise<void>;
  defaultSosMessage: string;
  setDefaultSosMessage: (msg: string) => Promise<void>;
  contacts: EmergencyContact[];
  alerts: SosAlertRecord[];
  activeAlert: SosAlertRecord | null;
  dataLoading: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  addContact: (input: ContactInput) => Promise<void>;
  updateContact: (id: string, input: ContactInput) => Promise<void>;
  setPrimaryContact: (id: string) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;
  triggerSos: (note?: string) => Promise<SosAlertRecord>;
  sendCheckIn: (note: string) => Promise<SosAlertRecord>;
  resolveAlert: (id: string, resolutionNote: string, nextStatus: 'resolved' | 'cancelled') => Promise<void>;
  deleteAlert: (id: string) => Promise<void>;
  // Live location sharing (explicit opt-in & revocable)
  position: LatLngPoint | null;
  locationSource: 'none' | 'gps' | 'manual';
  isTracking: boolean;
  geoStatus: 'idle' | 'requesting' | 'active' | 'denied' | 'error';
  geoPermissionState: GeoPermissionState;
  geoErrorKind: GeoErrorKind;
  geoError: string | null;
  requestCurrentPosition: () => Promise<LatLngPoint | null>;
  startTracking: () => void;
  stopTracking: () => void;
  setManualPosition: (lat: number, lng: number) => void;
  activeShareId: string | null;
  isSharingLive: boolean;
  shareUrl: string | null;
  startLiveShare: (options?: { isSos?: boolean; message?: string; positionOverride?: LatLngPoint | null }) => Promise<string | null>;
  stopLiveShare: () => Promise<void>;
  buildShareMessage: (customNote?: string, activeShare?: string | null) => string;
  // Single-fire 112 dialler handoff status for active SOS
  dialerStatus: 'idle' | 'redirecting' | 'desktop' | 'fallback';
  emergencyNumber: string;
  // Per-contact SOS notification preparation & honest delivery status
  sosNotificationPayload: SosNotificationPayload | null;
  sosNotifications: ContactNotificationRecord[];
  markContactNotificationOpened: (contactId: string, channel: NotificationChannel) => void;
  // Nearest police summary shared between Live Map and Overview
  nearestStations: NearbyPlace[];
  setNearestStations: (stations: NearbyPlace[]) => void;
  // Audible siren, voice controls & discreet fake call
  sirenActive: boolean;
  audioVolume: number;
  audioMuted: boolean;
  speechSupported: boolean;
  setAudioVolume: (volume: number) => void;
  setAudioMuted: (muted: boolean) => void;
  toggleAudioMuted: () => void;
  toggleSiren: () => void;
  stopSiren: () => void;
  fakeCallActive: boolean;
  fakeCallCountdown: number | null;
  scheduleFakeCall: (delaySeconds: number) => void;
  dismissFakeCall: () => void;
  // Immediate display identity for header (name + email)
  accountDisplayName: string | null;
  accountEmail: string | null;
  // Local-to-cloud migration helper (confirmation required, zero data loss on failure)
  localContactsPendingSync: number;
  guestMigrationPlan: MigrationPlan;
  showMigrationPrompt: boolean;
  migrationBusy: boolean;
  openMigrationPrompt: () => void;
  dismissMigrationPrompt: () => void;
  syncLocalContactsToCloud: () => Promise<void>;
  // Notification toast
  toastMessage: string | null;
  showToast: (msg: string) => void;
  // Maps error notices separated from GPS status
  mapsQuotaExceeded: boolean;
  mapsError: MapsErrorKind;
  retryMaps: () => void;
}

const SafeZoneContext = createContext<SafeZoneContextValue | null>(null);

export function SafeZoneProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => loadGuestMode());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const creatingProfileUidRef = useRef<string | null>(null);

  const [regionCode, setRegionCodeState] = useState<RegionCode>(() => loadLocalRegion());
  const [defaultSosMessage, setDefaultSosMessageState] = useState<string>(() => loadLocalSosMessage());

  const [contacts, setContacts] = useState<EmergencyContact[]>(() => loadLocalContacts());
  const [contactsLoadedFromCloud, setContactsLoadedFromCloud] = useState(false);
  const [alerts, setAlerts] = useState<SosAlertRecord[]>(() => loadLocalAlerts());
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [localGuestContacts, setLocalGuestContacts] = useState<EmergencyContact[]>(() => loadLocalContacts());
  const [showMigrationPrompt, setShowMigrationPrompt] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const promptedMigrationUidRef = useRef<string | null>(null);

  const [activeShareId, setActiveShareId] = useState<string | null>(null);
  const [isSharingLive, setIsSharingLive] = useState(false);
  const lastShareWriteRef = useRef<{ lat: number; lng: number; timeMs: number } | null>(null);

  const [nearestStations, setNearestStations] = useState<NearbyPlace[]>([]);

  const [sirenActive, setSirenActive] = useState(false);
  const [audioVolume, setAudioVolumeState] = useState<number>(() => safetyAudio.getVolume());
  const [audioMuted, setAudioMutedState] = useState<boolean>(() => safetyAudio.isMuted());
  const speechSupported = useMemo(() => safetyAudio.isSpeechSupported(), []);
  const [fakeCallActive, setFakeCallActive] = useState(false);
  const [fakeCallCountdown, setFakeCallCountdown] = useState<number | null>(null);
  const fakeCallTimerRef = useRef<number | null>(null);

  const [dialerStatus, setDialerStatus] = useState<'idle' | 'redirecting' | 'desktop' | 'fallback'>('idle');
  const dialerTriggeredIdsRef = useRef<Set<string>>(new Set());
  const [sosNotifications, setSosNotifications] = useState<ContactNotificationRecord[]>([]);
  const [sosNotificationPayload, setSosNotificationPayload] = useState<SosNotificationPayload | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [mapsError, setMapsError] = useState<MapsErrorKind>(() =>
    isDailyQuotaLatched() ? 'quota' : 'none'
  );
  const mapsQuotaExceeded = mapsError === 'quota';

  const retryMaps = useCallback(() => {
    clearDailyQuotaLatch();
    clearNearbyErrors();
    setMapsError('none');
  }, []);

  const {
    position,
    locationSource,
    isTracking,
    status: geoStatus,
    permissionState: geoPermissionState,
    errorKind: geoErrorKind,
    errorMessage: geoError,
    requestCurrentPosition,
    startTracking,
    stopTracking,
    setManualPosition,
  } = useGeolocation();

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  // Listen for separated Google Maps quota, billing, API-disabled, API-key, and load error events
  useEffect(() => {
    const onQuotaExceeded = () => {
      latchDailyQuota();
      setMapsError((prev) => pickHigherPriorityMapsError(prev, 'quota'));
    };
    const onAuthError = () => {
      setMapsError((prev) => pickHigherPriorityMapsError(prev, 'api_key'));
    };
    const onMapsError = (event: Event) => {
      const custom = event as CustomEvent<{ kind?: MapsErrorKind }>;
      const kind = custom.detail?.kind;
      if (kind && kind !== 'none') {
        if (kind === 'quota') latchDailyQuota();
        setMapsError((prev) => pickHigherPriorityMapsError(prev, kind));
      }
    };
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    window.addEventListener('gmp-auth-error', onAuthError);
    window.addEventListener('gmp-error', onMapsError);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      window.removeEventListener('gmp-auth-error', onAuthError);
      window.removeEventListener('gmp-error', onMapsError);
    };
  }, []);

  // Wait for browserLocalPersistence setup before subscribing to Firebase Auth
  // so refreshes and mobile browser restarts reliably restore the user's session.
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void authPersistenceReady.finally(() => {
      if (!active) return;
      unsubscribe = onAuthStateChanged(
        auth,
        (firebaseUser) => {
          if (!active) return;
          setUser(firebaseUser);
          setAuthReady(true);
          if (firebaseUser) {
            setIsGuestMode(false);
            saveGuestMode(false);
            setContactsLoadedFromCloud(false);
          } else {
            const storedContacts = loadLocalContacts();
            const storedAlerts = loadLocalAlerts();
            setProfile(null);
            setProfileReady(false);
            setContactsLoadedFromCloud(false);
            setContacts(storedContacts);
            setLocalGuestContacts(storedContacts);
            setAlerts(storedAlerts);
            setActiveShareId(null);
            setIsSharingLive(false);
            setShowMigrationPrompt(false);
            promptedMigrationUidRef.current = null;
          }
        },
        (err) => {
          if (!active) return;
          console.error('Firebase Auth state error:', err);
          setUser(null);
          setAuthReady(true);
          setProfile(null);
          setProfileReady(false);
          setContactsLoadedFromCloud(false);
          setSyncError('Your session expired or could not be restored. Please sign in again.');
        }
      );
    });

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const enterGuestMode = useCallback(() => {
    setIsGuestMode(true);
    saveGuestMode(true);
    const localList = loadLocalContacts();
    setContacts(localList);
    setLocalGuestContacts(localList);
    setAlerts(loadLocalAlerts());
    showToast('Continuing as Guest — contacts are saved on this device');
  }, [showToast]);

  const ensureProfileDoc = useCallback(async (firebaseUser: User, explicitDisplayName?: string): Promise<boolean> => {
    const uid = firebaseUser.uid;
    if (!explicitDisplayName && creatingProfileUidRef.current === uid) {
      return false;
    }
    const profileRef = doc(db, 'users', uid);
    try {
      const snap = await getDoc(profileRef);
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        setProfile(data);
        if (data.regionCode && HELPLINES_BY_REGION[data.regionCode]) {
          setRegionCodeState(data.regionCode);
          saveLocalRegion(data.regionCode);
        }
        if (data.defaultSosMessage) {
          setDefaultSosMessageState(data.defaultSosMessage);
          saveLocalSosMessage(data.defaultSosMessage);
        }
        setProfileReady(true);
        return true;
      }
      const initialRegion = loadLocalRegion();
      const initialMsg = loadLocalSosMessage() || DEFAULT_SOS_MESSAGE;
      const payload = {
        uid,
        displayName: clampText(
          explicitDisplayName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'SafeZone User',
          SCHEMA_LIMITS.DISPLAY_NAME_MAX
        ),
        email: clampText(firebaseUser.email || 'user@example.com', SCHEMA_LIMITS.EMAIL_MAX),
        regionCode: initialRegion,
        defaultSosMessage: clampText(initialMsg, SCHEMA_LIMITS.SOS_MESSAGE_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(profileRef, payload);
      setProfile({
        uid: payload.uid,
        displayName: payload.displayName,
        email: payload.email,
        regionCode: payload.regionCode,
        defaultSosMessage: payload.defaultSosMessage,
      });
      setProfileReady(true);
      return true;
    } catch (error) {
      if (isQuotaError(error)) {
        setSyncError('Database daily quota reached. Please try again tomorrow (resets midnight Pacific).');
        return false;
      }
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    }
  }, []);

  // Ensure /users/{uid} profile exists on sign-in and detect unmigrated local guest contacts
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;

    void ensureProfileDoc(user).then((ok) => {
      if (!cancelled && ok) {
        setLocalGuestContacts(loadLocalContacts());
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, ensureProfileDoc]);

  // Real-time contacts and alerts listeners when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    setDataLoading(true);

    const contactsPath = `users/${uid}/contacts`;
    const contactsQuery = query(
      collection(db, contactsPath),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubContacts = onSnapshot(
      contactsQuery,
      (snapshot) => {
        const list: EmergencyContact[] = snapshot.docs.map((d) => {
          const raw = d.data();
          return {
            id: String(raw.id || d.id),
            ownerId: String(raw.ownerId || uid),
            name: String(raw.name || ''),
            relationship: String(raw.relationship || 'Friend'),
            phone: String(raw.phone || ''),
            email: String(raw.email || ''),
            isPrimary: Boolean(raw.isPrimary),
            notes: String(raw.notes || ''),
            createdAtMs: tsToMs(raw.createdAt),
            updatedAtMs: tsToMs(raw.updatedAt),
          };
        });
        list.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name));
        setContacts(list);
        setContactsLoadedFromCloud(true);
        setDataLoading(false);
      },
      (error) => {
        setDataLoading(false);
        if (isQuotaError(error)) {
          setSyncError('Database daily quota reached. Showing locally cached view.');
          return;
        }
        handleFirestoreError(error, OperationType.LIST, contactsPath);
      }
    );

    const alertsPath = `users/${uid}/sosAlerts`;
    const alertsQuery = query(
      collection(db, alertsPath),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snapshot) => {
        const list: SosAlertRecord[] = snapshot.docs.map((d) => {
          const raw = d.data();
          return {
            id: String(raw.id || d.id),
            ownerId: String(raw.ownerId || uid),
            status: (raw.status === 'active' || raw.status === 'resolved' || raw.status === 'cancelled'
              ? raw.status
              : 'resolved'),
            triggerType: raw.triggerType === 'checkin' ? 'checkin' : 'sos',
            lat: Number(raw.lat || 0),
            lng: Number(raw.lng || 0),
            accuracyMeters: Number(raw.accuracyMeters || 0),
            note: String(raw.note || ''),
            resolutionNote: String(raw.resolutionNote || ''),
            notifiedCount: Number(raw.notifiedCount || 0),
            shareId: String(raw.shareId || ''),
            createdAtMs: tsToMs(raw.createdAt),
            updatedAtMs: tsToMs(raw.updatedAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAlerts(list);
      },
      (error) => {
        if (isQuotaError(error)) {
          setSyncError('Database daily quota reached.');
          return;
        }
        handleFirestoreError(error, OperationType.LIST, alertsPath);
      }
    );

    return () => {
      unsubContacts();
      unsubAlerts();
    };
  }, [authReady, user]);

  // Persist guest alerts safely when signed out (contacts are saved explicitly per action
  // so auth restoration races can never accidentally overwrite guest contacts).
  useEffect(() => {
    if (!authReady || user) return;
    saveLocalAlerts(alerts);
  }, [authReady, user, alerts]);

  // Compute duplicate-safe migration plan only AFTER real account contacts load from Firestore
  const guestMigrationPlan = useMemo<MigrationPlan>(() => {
    if (!user || !contactsLoadedFromCloud || localGuestContacts.length === 0) {
      return { toImport: [], duplicates: [] };
    }
    return planGuestContactMigration(localGuestContacts, contacts);
  }, [contacts, contactsLoadedFromCloud, localGuestContacts, user]);

  const localContactsPendingSync = user ? localGuestContacts.length : 0;

  // Ask once per sign-in session whether to transfer locally saved guest contacts
  useEffect(() => {
    if (!authReady || !user || !profileReady || !contactsLoadedFromCloud) return;
    if (localGuestContacts.length === 0) return;
    if (promptedMigrationUidRef.current === user.uid) return;
    promptedMigrationUidRef.current = user.uid;
    setShowMigrationPrompt(true);
  }, [authReady, contactsLoadedFromCloud, localGuestContacts.length, profileReady, user]);

  const activeAlert = useMemo(
    () => alerts.find((a) => a.status === 'active') ?? null,
    [alerts]
  );

  // Restore active share token if user reloads while an SOS alert has an active shareId
  useEffect(() => {
    if (user && activeAlert?.shareId && !activeShareId) {
      setActiveShareId(activeAlert.shareId);
    }
  }, [activeAlert, activeShareId, user]);

  // Clean up share state & audio on unmount
  useEffect(() => {
    return () => {
      safetyAudio.stop();
      if (fakeCallTimerRef.current !== null) window.clearInterval(fakeCallTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Push throttled GPS updates to active liveShare doc (>= 15s or >= 25m delta)
  // Never upload a manually searched area as the user's live GPS location.
  useEffect(() => {
    if (!isSharingLive || !activeShareId || !position || locationSource !== 'gps' || !user) return;
    const prev = lastShareWriteRef.current;
    const now = Date.now();
    if (prev) {
      const elapsed = now - prev.timeMs;
      const moved = computeDistanceMeters(prev, position);
      if (elapsed < 15000 && moved < 25) return;
    }

    lastShareWriteRef.current = { lat: position.lat, lng: position.lng, timeMs: now };
    const sharePath = `liveShares/${activeShareId}`;
    void updateDoc(doc(db, sharePath), {
      lat: clampNumber(position.lat, -90, 90, 0),
      lng: clampNumber(position.lng, -180, 180, 0),
      accuracyMeters: clampNumber(Math.round(position.accuracyMeters), 0, 50000, 0),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      if (isQuotaError(err)) {
        setSyncError('Database daily quota reached; live updates paused.');
        return;
      }
      console.error('Failed updating live share:', err);
    });
  }, [isSharingLive, activeShareId, position, user]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setSyncError(null);
    try {
      await authPersistenceReady;
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureProfileDoc(cred.user);
      setIsGuestMode(false);
      saveGuestMode(false);
      showToast('Signed in to SafeZone');
      return true;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        const msg = mapFirebaseAuthError(error, 'Google sign-in could not be completed. Please try again.');
        setSyncError(msg);
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, [ensureProfileDoc, showToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<void> => {
      setAuthBusy(true);
      setSyncError(null);
      try {
        await authPersistenceReady;
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (cred.user.displayName) {
          setProfile((prev) =>
            prev ?? {
              uid: cred.user.uid,
              displayName: cred.user.displayName || cred.user.email?.split('@')[0] || 'SafeZone User',
              email: cred.user.email || email.trim(),
              regionCode: loadLocalRegion(),
              defaultSosMessage: loadLocalSosMessage() || DEFAULT_SOS_MESSAGE,
            }
          );
        }
        await ensureProfileDoc(cred.user);
        setIsGuestMode(false);
        saveGuestMode(false);
        showToast('Signed in to SafeZone');
      } catch (error) {
        throw new Error(mapFirebaseAuthError(error, 'Sign-in failed. Please try again.'));
      } finally {
        setAuthBusy(false);
      }
    },
    [ensureProfileDoc, showToast]
  );

  const signUpWithEmail = useCallback(
    async (fullName: string, email: string, password: string): Promise<void> => {
      const cleanName = clampText(fullName, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
      const cleanEmail = clampText(email, SCHEMA_LIMITS.EMAIL_MAX);
      setAuthBusy(true);
      setSyncError(null);
      try {
        await authPersistenceReady;
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const uid = cred.user.uid;
        creatingProfileUidRef.current = uid;
        try {
          await updateProfile(cred.user, { displayName: cleanName });
        } catch {
          // Non-fatal: Firestore profile stores displayName authoritatively.
        }
        try {
          const initialRegion = loadLocalRegion();
          const initialMsg = loadLocalSosMessage() || DEFAULT_SOS_MESSAGE;
          const profileRef = doc(db, 'users', uid);
          const payload = {
            uid,
            displayName: cleanName,
            email: cleanEmail,
            regionCode: initialRegion,
            defaultSosMessage: clampText(initialMsg, SCHEMA_LIMITS.SOS_MESSAGE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(profileRef, payload);
          setProfile({
            uid: payload.uid,
            displayName: payload.displayName,
            email: payload.email,
            regionCode: payload.regionCode,
            defaultSosMessage: payload.defaultSosMessage,
          });
          setProfileReady(true);
          setIsGuestMode(false);
          saveGuestMode(false);
          setLocalGuestContacts(loadLocalContacts());
        } finally {
          creatingProfileUidRef.current = null;
        }
        void sendEmailVerification(cred.user).catch(() => {
          // Optional verification email should never block sign-up completion.
        });
        showToast(`Account created. Welcome, ${cleanName.split(' ')[0]}`);
      } catch (error) {
        const err = error as { code?: string; message?: string };
        if (err.code?.startsWith('auth/')) {
          throw new Error(mapFirebaseAuthError(error, 'Could not create your account. Please try again.'));
        }
        throw new Error(err.message || 'Could not create your account. Please try again.');
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    setAuthBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error) {
      const code = (error as { code?: string })?.code;
      // Treat user-not-found as success to prevent account enumeration.
      if (code === 'auth/user-not-found') {
        return;
      }
      throw new Error(mapFirebaseAuthError(error, 'Could not send reset email. Please try again.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    if (!auth.currentUser || auth.currentUser.emailVerified) return;
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email sent. Check your inbox.');
    } catch (error) {
      setSyncError(mapFirebaseAuthError(error, 'Could not send verification email right now.'));
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    if (isSharingLive && activeShareId && user) {
      try {
        await updateDoc(doc(db, 'liveShares', activeShareId), {
          isActive: false,
          isSos: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore on sign-out
      }
    }
    stopTracking();
    safetyAudio.stop();
    setSirenActive(false);
    setSyncError(null);
    setShowMigrationPrompt(false);
    setIsGuestMode(false);
    saveGuestMode(false);
    promptedMigrationUidRef.current = null;
    await signOut(auth);
    showToast('Signed out');
  }, [activeShareId, isSharingLive, showToast, stopTracking, user]);

  const setRegionCode = useCallback(
    async (region: RegionCode) => {
      setRegionCodeState(region);
      saveLocalRegion(region);
      if (user && profileReady) {
        const path = `users/${user.uid}`;
        try {
          await updateDoc(doc(db, path), {
            regionCode: region,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    },
    [profileReady, user]
  );

  const setDefaultSosMessage = useCallback(
    async (msg: string) => {
      const clean = clampText(msg, SCHEMA_LIMITS.SOS_MESSAGE_MAX) || DEFAULT_SOS_MESSAGE;
      setDefaultSosMessageState(clean);
      saveLocalSosMessage(clean);
      if (user && profileReady) {
        const path = `users/${user.uid}`;
        try {
          await updateDoc(doc(db, path), {
            defaultSosMessage: clean,
            updatedAt: serverTimestamp(),
          });
          showToast('Default SOS message saved');
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        showToast('Default SOS message saved on this device');
      }
    },
    [profileReady, showToast, user]
  );

  const addContact = useCallback(
    async (input: ContactInput) => {
      const id = generateShortId('cnt');
      const now = Date.now();
      const cleaned: EmergencyContact = {
        id,
        ownerId: user?.uid || 'local',
        name: clampText(input.name, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        relationship: clampText(input.relationship || 'Friend', SCHEMA_LIMITS.RELATIONSHIP_MAX),
        phone: clampText(input.phone, SCHEMA_LIMITS.PHONE_MAX),
        email: clampText(input.email, SCHEMA_LIMITS.EMAIL_MAX),
        isPrimary: Boolean(input.isPrimary),
        notes: clampText(input.notes, SCHEMA_LIMITS.NOTES_MAX),
        createdAtMs: now,
        updatedAtMs: now,
      };

      if (user) {
        const ready = profileReady || (await ensureProfileDoc(user));
        if (!ready) {
          setSyncError('Could not prepare your SafeZone profile to save contacts.');
          return;
        }
        const path = `users/${user.uid}/contacts/${id}`;
        try {
          await setDoc(doc(db, path), {
            id: cleaned.id,
            ownerId: user.uid,
            name: cleaned.name,
            relationship: cleaned.relationship,
            phone: cleaned.phone,
            email: cleaned.email,
            isPrimary: cleaned.isPrimary,
            notes: cleaned.notes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          showToast(`${cleaned.name} added to contacts`);
        } catch (error) {
          if (isQuotaError(error)) {
            setSyncError('Database daily quota reached.');
            return;
          }
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      } else {
        setContacts((prev) => {
          const updated = prev.map((c) => (cleaned.isPrimary && c.isPrimary ? { ...c, isPrimary: false } : c));
          const next = sortContacts([cleaned, ...updated]);
          saveLocalContacts(next);
          setLocalGuestContacts(next);
          return next;
        });
        showToast(`${cleaned.name} saved on this device`);
      }
    },
    [ensureProfileDoc, profileReady, showToast, user]
  );

  const updateContact = useCallback(
    async (id: string, input: ContactInput) => {
      const name = clampText(input.name, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
      const relationship = clampText(input.relationship || 'Friend', SCHEMA_LIMITS.RELATIONSHIP_MAX);
      const phone = clampText(input.phone, SCHEMA_LIMITS.PHONE_MAX);
      const email = clampText(input.email, SCHEMA_LIMITS.EMAIL_MAX);
      const notes = clampText(input.notes, SCHEMA_LIMITS.NOTES_MAX);
      const isPrimary = Boolean(input.isPrimary);

      if (user) {
        const path = `users/${user.uid}/contacts/${id}`;
        try {
          await updateDoc(doc(db, path), {
            name,
            relationship,
            phone,
            email,
            isPrimary,
            notes,
            updatedAt: serverTimestamp(),
          });
          showToast('Contact updated');
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      } else {
        setContacts((prev) => {
          const next = sortContacts(
            prev.map((c) => {
              if (c.id === id) {
                return { ...c, name, relationship, phone, email, isPrimary, notes, updatedAtMs: Date.now() };
              }
              if (isPrimary && c.isPrimary) {
                return { ...c, isPrimary: false };
              }
              return c;
            })
          );
          saveLocalContacts(next);
          setLocalGuestContacts(next);
          return next;
        });
        showToast('Contact updated');
      }
    },
    [showToast, user]
  );

  const setPrimaryContact = useCallback(
    async (id: string) => {
      if (user) {
        const target = contacts.find((c) => c.id === id);
        if (!target) return;
        try {
          for (const existing of contacts) {
            if (existing.id === id && !existing.isPrimary) {
              await updateDoc(doc(db, `users/${user.uid}/contacts/${existing.id}`), {
                isPrimary: true,
                updatedAt: serverTimestamp(),
              });
            } else if (existing.id !== id && existing.isPrimary) {
              await updateDoc(doc(db, `users/${user.uid}/contacts/${existing.id}`), {
                isPrimary: false,
                updatedAt: serverTimestamp(),
              });
            }
          }
          showToast(`${target.name} set as primary contact`);
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/contacts/${id}`);
        }
      } else {
        setContacts((prev) => {
          const next = sortContacts(
            prev.map((c) => ({ ...c, isPrimary: c.id === id, updatedAtMs: c.id === id ? Date.now() : c.updatedAtMs }))
          );
          saveLocalContacts(next);
          setLocalGuestContacts(next);
          return next;
        });
        showToast('Primary contact updated');
      }
    },
    [contacts, showToast, user]
  );

  const deleteContact = useCallback(
    async (id: string) => {
      if (user) {
        const path = `users/${user.uid}/contacts/${id}`;
        try {
          await deleteDoc(doc(db, path));
          showToast('Contact removed');
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      } else {
        setContacts((prev) => {
          const next = prev.filter((c) => c.id !== id);
          saveLocalContacts(next);
          setLocalGuestContacts(next);
          return next;
        });
        showToast('Contact removed');
      }
    },
    [showToast, user]
  );

  const openMigrationPrompt = useCallback(() => {
    setLocalGuestContacts(loadLocalContacts());
    setShowMigrationPrompt(true);
  }, []);

  const dismissMigrationPrompt = useCallback(() => {
    setShowMigrationPrompt(false);
  }, []);

  const syncLocalContactsToCloud = useCallback(async () => {
    if (!user || !profileReady || !contactsLoadedFromCloud) return;
    const localList = loadLocalContacts();
    if (localList.length === 0) {
      setLocalGuestContacts([]);
      setShowMigrationPrompt(false);
      return;
    }

    setMigrationBusy(true);
    try {
      const plan = planGuestContactMigration(localList, contacts);
      const remainingSlots = Math.max(0, 50 - contacts.length);
      const candidates = plan.toImport.slice(0, remainingSlots);
      const overflowCount = Math.max(0, plan.toImport.length - candidates.length);

      const transferredIds = new Set<string>();
      const duplicateIds = new Set(plan.duplicates.map((d) => d.id));
      let synced = 0;
      let failed = 0;

      for (const c of candidates) {
        const id = generateShortId('cnt');
        const path = `users/${user.uid}/contacts/${id}`;
        try {
          await setDoc(doc(db, path), {
            id,
            ownerId: user.uid,
            name: clampText(c.name, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
            relationship: clampText(c.relationship || 'Friend', SCHEMA_LIMITS.RELATIONSHIP_MAX),
            phone: clampText(c.phone, SCHEMA_LIMITS.PHONE_MAX),
            email: clampText(c.email || '', SCHEMA_LIMITS.EMAIL_MAX),
            isPrimary: Boolean(c.isPrimary),
            notes: clampText(c.notes || '', SCHEMA_LIMITS.NOTES_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          transferredIds.add(c.id);
          synced += 1;
        } catch (err) {
          failed += 1;
          console.error('Failed migrating contact:', err);
        }
      }

      // Only remove contacts that actually transferred or were already duplicates in the account.
      // Never delete failed or overflow local contacts!
      const stillLocal = localList.filter(
        (c) => !transferredIds.has(c.id) && !duplicateIds.has(c.id)
      );
      saveLocalContacts(stillLocal);
      setLocalGuestContacts(stillLocal);

      if (failed === 0 && overflowCount === 0) {
        setShowMigrationPrompt(false);
      }

      const parts: string[] = [];
      if (synced > 0) parts.push(`${synced} transferred`);
      if (plan.duplicates.length > 0) parts.push(`${plan.duplicates.length} duplicate${plan.duplicates.length === 1 ? '' : 's'} skipped`);
      if (failed > 0) parts.push(`${failed} failed (kept safely on device)`);
      if (overflowCount > 0) parts.push(`${overflowCount} over 50-contact limit (kept on device)`);
      showToast(parts.length > 0 ? parts.join(' · ') : 'No new contacts needed transfer');
    } finally {
      setMigrationBusy(false);
    }
  }, [contacts, contactsLoadedFromCloud, profileReady, showToast, user]);

  const startLiveShare = useCallback(
    async (options?: { isSos?: boolean; message?: string; positionOverride?: LatLngPoint | null }): Promise<string | null> => {
      const freshPoint =
        options?.positionOverride !== undefined
          ? options.positionOverride
          : (await requestCurrentPosition()) || (locationSource === 'gps' ? position : null);

      if (!freshPoint) {
        setIsSharingLive(false);
        showToast('Enable location permission to share your live location.');
        return null;
      }

      startTracking();

      if (!user) {
        setIsSharingLive(true);
        setActiveShareId(null);
        showToast('Live GPS active on this device. Sign in to create a shareable live tracking URL.');
        return null;
      }

      const token = activeShareId || generateShareToken();
      const firstLabel = (profile?.displayName || user.displayName || 'SafeZone User')
        .split(' ')[0]
        .slice(0, SCHEMA_LIMITS.SENDER_LABEL_MAX) || 'SafeZone User';
      const msg = clampText(
        options?.message || (options?.isSos ? defaultSosMessage : 'Sharing my live location via SafeZone.'),
        SCHEMA_LIMITS.SHARE_MESSAGE_MAX
      );

      const path = `liveShares/${token}`;
      try {
        if (activeShareId) {
          await updateDoc(doc(db, path), {
            isActive: true,
            isSos: Boolean(options?.isSos),
            senderLabel: firstLabel,
            lat: clampNumber(freshPoint.lat, -90, 90, 0),
            lng: clampNumber(freshPoint.lng, -180, 180, 0),
            accuracyMeters: clampNumber(Math.round(freshPoint.accuracyMeters), 0, 50000, 0),
            message: msg,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, path), {
            shareId: token,
            ownerId: user.uid,
            senderLabel: firstLabel,
            isActive: true,
            isSos: Boolean(options?.isSos),
            lat: clampNumber(freshPoint.lat, -90, 90, 0),
            lng: clampNumber(freshPoint.lng, -180, 180, 0),
            accuracyMeters: clampNumber(Math.round(freshPoint.accuracyMeters), 0, 50000, 0),
            message: msg,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        lastShareWriteRef.current = { lat: freshPoint.lat, lng: freshPoint.lng, timeMs: Date.now() };
        setActiveShareId(token);
        setIsSharingLive(true);
        showToast('Live location link is active');
        return token;
      } catch (error) {
        if (isQuotaError(error)) {
          setSyncError('Database daily quota reached.');
          return null;
        }
        handleFirestoreError(error, activeShareId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [activeShareId, defaultSosMessage, locationSource, position, profile, requestCurrentPosition, showToast, startTracking, user]
  );

  const stopLiveShare = useCallback(async () => {
    stopTracking();
    if (activeShareId && user) {
      const path = `liveShares/${activeShareId}`;
      try {
        await updateDoc(doc(db, path), {
          isActive: false,
          isSos: false,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        console.error('Error stopping live share:', error);
      }
    }
    setIsSharingLive(false);
    setActiveShareId(null);
    lastShareWriteRef.current = null;
    showToast('Live location sharing stopped');
  }, [activeShareId, showToast, stopTracking, user]);

  const buildShareMessage = useCallback(
    (customNote?: string, shareOverride?: string | null) => {
      const base = (customNote || defaultSosMessage).trim();
      const token = shareOverride !== undefined ? shareOverride : activeShareId;
      const lines = [base];
      if (position) {
        lines.push(`Location: ${buildGoogleMapsLink(position.lat, position.lng)}`);
      }
      if (token && typeof window !== 'undefined') {
        const liveUrl = `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(token)}`;
        lines.push(`Live tracking: ${liveUrl}`);
      }
      return lines.join('\n');
    },
    [activeShareId, defaultSosMessage, position]
  );

  const triggerSos = useCallback(
    async (note?: string): Promise<SosAlertRecord> => {
      const id = generateShortId('sos');
      const now = Date.now();

      // Priority 1: Immediately attempt phone dialler handoff for 112 on mobile
      // (never auto-plays siren/alarm/voice audio, and never claims the call completed).
      let nextDialerStatus: 'redirecting' | 'desktop' | 'fallback' = 'desktop';
      if (!dialerTriggeredIdsRef.current.has(id)) {
        dialerTriggeredIdsRef.current.add(id);
        if (isLikelyMobileDevice()) {
          const opened = triggerPhoneDialer(INDIA_EMERGENCY_NUMBER);
          nextDialerStatus = opened ? 'redirecting' : 'fallback';
        } else {
          nextDialerStatus = 'desktop';
        }
        setDialerStatus(nextDialerStatus);
      }

      // Priority 2: Retrieve fresh GPS coordinates and create live location share if available
      const freshGps = (await requestCurrentPosition()) || (locationSource === 'gps' ? position : null);
      if (freshGps) {
        startTracking();
      }

      let createdShareId = '';
      if (freshGps) {
        if (user) {
          const ready = profileReady || (await ensureProfileDoc(user));
          if (ready) {
            const shareToken = await startLiveShare({
              isSos: true,
              message: note || defaultSosMessage,
              positionOverride: freshGps,
            });
            createdShareId = shareToken || '';
          }
        } else {
          setIsSharingLive(true);
        }
      }

      const liveUrl =
        createdShareId && typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(createdShareId)}`
          : null;

      // Priority 3: Prepare honest per-contact notification payload (no automated delivery claimed)
      const senderName =
        profile?.displayName?.trim() ||
        user?.displayName?.trim() ||
        user?.email?.split('@')[0]?.trim() ||
        'SafeZone User';
      const payload = buildSosNotificationPayload({
        userName: senderName,
        alertStatus: 'SOS ACTIVE',
        timestampMs: now,
        note: note || defaultSosMessage,
        position: freshGps,
        liveShareUrl: liveUrl,
      });
      setSosNotificationPayload(payload);
      setSosNotifications((prev) => buildContactNotificationRecords(contacts, payload, prev));

      const alertRecord: SosAlertRecord = {
        id,
        ownerId: user?.uid || 'local',
        status: 'active',
        triggerType: 'sos',
        lat: freshGps ? clampNumber(freshGps.lat, -90, 90, 0) : 0,
        lng: freshGps ? clampNumber(freshGps.lng, -180, 180, 0) : 0,
        accuracyMeters: freshGps ? clampNumber(Math.round(freshGps.accuracyMeters), 0, 50000, 0) : 0,
        note: clampText(note || defaultSosMessage, SCHEMA_LIMITS.SOS_MESSAGE_MAX),
        resolutionNote: '',
        // Honest count: 0 confirmed sent automatically (external SMS/WhatsApp/push not configured)
        notifiedCount: 0,
        shareId: createdShareId,
        createdAtMs: now,
        updatedAtMs: now,
      };

      if (user) {
        const ready = profileReady || (await ensureProfileDoc(user));
        if (ready) {
          const path = `users/${user.uid}/sosAlerts/${id}`;
          try {
            await setDoc(doc(db, path), {
              id: alertRecord.id,
              ownerId: user.uid,
              status: 'active',
              triggerType: 'sos',
              lat: alertRecord.lat,
              lng: alertRecord.lng,
              accuracyMeters: alertRecord.accuracyMeters,
              note: alertRecord.note,
              resolutionNote: '',
              notifiedCount: 0,
              shareId: alertRecord.shareId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            if (isQuotaError(error)) {
              setSyncError('Database daily quota reached.');
            } else {
              handleFirestoreError(error, OperationType.CREATE, path);
            }
          }
        }
      } else {
        setAlerts((prev) => [alertRecord, ...prev]);
      }

      if (nextDialerStatus === 'redirecting') {
        showToast(
          `SOS active. Opening phone dialler (${INDIA_EMERGENCY_NUMBER}) — press Call manually. Contact alerts prepared.`
        );
      } else if (nextDialerStatus === 'fallback') {
        showToast(
          `SOS active. Tap Call ${INDIA_EMERGENCY_NUMBER} to open your phone dialler. Contact alerts prepared.`
        );
      } else {
        showToast(
          `SOS active. Dial ${INDIA_EMERGENCY_NUMBER} on your phone. Contact alerts prepared — not auto-sent.`
        );
      }

      return alertRecord;
    },
    [contacts, defaultSosMessage, ensureProfileDoc, locationSource, position, profile, profileReady, requestCurrentPosition, showToast, startLiveShare, startTracking, user]
  );

  const sendCheckIn = useCallback(
    async (note: string): Promise<SosAlertRecord> => {
      const freshPoint = (await requestCurrentPosition()) || position || {
        lat: 0,
        lng: 0,
        accuracyMeters: 0,
        timestamp: Date.now(),
      };
      const id = generateShortId('chk');
      const now = Date.now();
      const record: SosAlertRecord = {
        id,
        ownerId: user?.uid || 'local',
        status: 'active',
        triggerType: 'checkin',
        lat: clampNumber(freshPoint.lat, -90, 90, 0),
        lng: clampNumber(freshPoint.lng, -180, 180, 0),
        accuracyMeters: clampNumber(Math.round(freshPoint.accuracyMeters), 0, 50000, 0),
        note: clampText(note, SCHEMA_LIMITS.SOS_MESSAGE_MAX),
        resolutionNote: '',
        notifiedCount: Math.min(contacts.length, SCHEMA_LIMITS.NOTIFIED_COUNT_MAX),
        shareId: activeShareId || '',
        createdAtMs: now,
        updatedAtMs: now,
      };

      if (user) {
        const ready = profileReady || (await ensureProfileDoc(user));
        if (!ready) {
          setSyncError('Could not prepare your SafeZone profile to log check-ins.');
          return record;
        }
        const path = `users/${user.uid}/sosAlerts/${id}`;
        try {
          await setDoc(doc(db, path), {
            id: record.id,
            ownerId: user.uid,
            status: 'active',
            triggerType: 'checkin',
            lat: record.lat,
            lng: record.lng,
            accuracyMeters: record.accuracyMeters,
            note: record.note,
            resolutionNote: '',
            notifiedCount: record.notifiedCount,
            shareId: record.shareId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      } else {
        setAlerts((prev) => [record, ...prev]);
      }

      showToast('Check-in recorded');
      return record;
    },
    [activeShareId, contacts.length, ensureProfileDoc, position, profileReady, requestCurrentPosition, showToast, user]
  );

  const resolveAlert = useCallback(
    async (id: string, resolutionNote: string, nextStatus: 'resolved' | 'cancelled') => {
      const targetAlert = alerts.find((a) => a.id === id) ?? null;
      const cleanNote = clampText(resolutionNote, SCHEMA_LIMITS.SOS_MESSAGE_MAX);
      if (user) {
        const path = `users/${user.uid}/sosAlerts/${id}`;
        try {
          await updateDoc(doc(db, path), {
            status: nextStatus,
            resolutionNote: cleanNote,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      } else {
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === id && a.status === 'active'
              ? { ...a, status: nextStatus, resolutionNote: cleanNote, updatedAtMs: Date.now() }
              : a
          )
        );
      }
      // Stop any manually started audio on resolve or cancel and clear active notification status
      safetyAudio.stop();
      setSirenActive(false);
      setDialerStatus('idle');
      setSosNotifications([]);
      setSosNotificationPayload(null);
      const shareToRevoke = activeShareId || targetAlert?.shareId || '';
      if (shareToRevoke && user) {
        try {
          await updateDoc(doc(db, 'liveShares', shareToRevoke), {
            isActive: false,
            isSos: false,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Ignore if already revoked or deleted
        }
        setActiveShareId(null);
        setIsSharingLive(false);
        stopTracking();
      } else if (isSharingLive) {
        await stopLiveShare();
      }
      showToast(nextStatus === 'resolved' ? 'Alert marked safe and closed' : 'Alert cancelled');
    },
    [activeShareId, alerts, isSharingLive, showToast, sirenActive, stopLiveShare, stopTracking, user]
  );

  const deleteAlert = useCallback(
    async (id: string) => {
      if (user) {
        const path = `users/${user.uid}/sosAlerts/${id}`;
        try {
          await deleteDoc(doc(db, path));
          showToast('Incident record deleted');
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      } else {
        setAlerts((prev) => prev.filter((a) => a.id !== id));
        showToast('Incident record deleted');
      }
    },
    [showToast, user]
  );

  const setAudioVolume = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(nextVolume) ? nextVolume : 0.85));
    safetyAudio.setVolume(clamped);
    setAudioVolumeState(clamped);
    if (clamped > 0 && safetyAudio.isMuted()) {
      safetyAudio.setMuted(false);
      setAudioMutedState(false);
    }
  }, []);

  const setAudioMuted = useCallback((nextMuted: boolean) => {
    safetyAudio.setMuted(nextMuted);
    setAudioMutedState(nextMuted);
  }, []);

  const toggleAudioMuted = useCallback(() => {
    const next = !safetyAudio.isMuted();
    safetyAudio.setMuted(next);
    setAudioMutedState(next);
  }, []);

  const toggleSiren = useCallback(() => {
    safetyAudio.unlock();
    if (sirenActive) {
      safetyAudio.stop();
      setSirenActive(false);
      showToast('Emergency siren and voice alert stopped');
    } else {
      const started = safetyAudio.startSiren();
      if (started) {
        setSirenActive(true);
        showToast(
          safetyAudio.isMuted()
            ? 'Emergency siren started (currently muted)'
            : 'Emergency siren and voice announcement active'
        );
      } else {
        showToast('Audio playback is unavailable in this browser');
      }
    }
  }, [showToast, sirenActive]);

  const stopSiren = useCallback(() => {
    safetyAudio.stop();
    setSirenActive(false);
  }, []);

  const scheduleFakeCall = useCallback(
    (delaySeconds: number) => {
      // Unlock Web Audio + Speech API synchronously inside the button click gesture
      safetyAudio.unlock();
      if (fakeCallTimerRef.current !== null) {
        window.clearInterval(fakeCallTimerRef.current);
        fakeCallTimerRef.current = null;
      }
      if (delaySeconds <= 0) {
        setFakeCallCountdown(null);
        setSirenActive(false);
        setFakeCallActive(true);
        safetyAudio.startRingtone();
        return;
      }
      setFakeCallCountdown(delaySeconds);
      showToast(`Simulated incoming call scheduled in ${delaySeconds}s`);
      let remaining = delaySeconds;
      fakeCallTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          if (fakeCallTimerRef.current !== null) {
            window.clearInterval(fakeCallTimerRef.current);
            fakeCallTimerRef.current = null;
          }
          setFakeCallCountdown(null);
          setSirenActive(false);
          setFakeCallActive(true);
          safetyAudio.startRingtone();
        } else {
          setFakeCallCountdown(remaining);
        }
      }, 1000);
    },
    [showToast]
  );

  const dismissFakeCall = useCallback(() => {
    if (fakeCallTimerRef.current !== null) {
      window.clearInterval(fakeCallTimerRef.current);
      fakeCallTimerRef.current = null;
    }
    safetyAudio.stop();
    setFakeCallCountdown(null);
    setFakeCallActive(false);
    setSirenActive(false);
  }, []);

  const accountDisplayName = useMemo(() => {
    if (!user) return null;
    const raw =
      profile?.displayName?.trim() ||
      user.displayName?.trim() ||
      user.email?.split('@')[0]?.trim() ||
      '';
    return raw || 'SafeZone User';
  }, [profile?.displayName, user]);

  const accountEmail = useMemo(() => {
    if (!user) return null;
    return profile?.email?.trim() || user.email?.trim() || null;
  }, [profile?.email, user]);

  const shareUrl = useMemo(() => {
    if (!activeShareId || typeof window === 'undefined') return null;
    return `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(activeShareId)}`;
  }, [activeShareId]);

  const markContactNotificationOpened = useCallback(
    (contactId: string, channel: NotificationChannel) => {
      setSosNotifications((prev) => transitionContactRecordToOpened(prev, contactId, channel));
    },
    []
  );

  // Keep prepared SOS notification payload & per-contact statuses synced with live GPS,
  // newly created share links, and saved emergency contacts without overwriting opened statuses.
  useEffect(() => {
    if (!activeAlert) {
      setSosNotificationPayload(null);
      setSosNotifications([]);
      return;
    }
    const gpsPoint: LatLngPoint | null =
      locationSource === 'gps' && position
        ? position
        : activeAlert.lat !== 0 || activeAlert.lng !== 0
          ? {
              lat: activeAlert.lat,
              lng: activeAlert.lng,
              accuracyMeters: activeAlert.accuracyMeters,
              timestamp: activeAlert.updatedAtMs,
            }
          : null;

    const liveShareUrl =
      shareUrl ||
      (activeAlert.shareId && typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(activeAlert.shareId)}`
        : null);

    const payload = buildSosNotificationPayload({
      userName: accountDisplayName || 'SafeZone User',
      alertStatus: 'SOS ACTIVE',
      timestampMs: activeAlert.createdAtMs,
      note: activeAlert.note,
      position: gpsPoint,
      liveShareUrl,
    });
    setSosNotificationPayload(payload);
    setSosNotifications((prev) => buildContactNotificationRecords(contacts, payload, prev));
  }, [accountDisplayName, activeAlert, contacts, locationSource, position, shareUrl]);

  const value = useMemo<SafeZoneContextValue>(
    () => ({
      user,
      authReady,
      authBusy,
      isGuestMode,
      enterGuestMode,
      profile,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      signOutUser,
      regionCode,
      setRegionCode,
      defaultSosMessage,
      setDefaultSosMessage,
      contacts,
      alerts,
      activeAlert,
      dataLoading,
      syncError,
      clearSyncError: () => setSyncError(null),
      addContact,
      updateContact,
      setPrimaryContact,
      deleteContact,
      triggerSos,
      sendCheckIn,
      resolveAlert,
      deleteAlert,
      position,
      locationSource,
      isTracking,
      geoStatus,
      geoPermissionState,
      geoErrorKind,
      geoError,
      requestCurrentPosition,
      startTracking,
      stopTracking,
      setManualPosition,
      activeShareId,
      isSharingLive,
      shareUrl,
      startLiveShare,
      stopLiveShare,
      buildShareMessage,
      dialerStatus,
      emergencyNumber: INDIA_EMERGENCY_NUMBER,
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
      setAudioMuted,
      toggleAudioMuted,
      toggleSiren,
      stopSiren,
      fakeCallActive,
      fakeCallCountdown,
      scheduleFakeCall,
      dismissFakeCall,
      accountDisplayName,
      accountEmail,
      localContactsPendingSync,
      guestMigrationPlan,
      showMigrationPrompt,
      migrationBusy,
      openMigrationPrompt,
      dismissMigrationPrompt,
      syncLocalContactsToCloud,
      toastMessage,
      showToast,
      mapsQuotaExceeded,
      mapsError,
      retryMaps,
    }),
    [
      user,
      authReady,
      authBusy,
      isGuestMode,
      enterGuestMode,
      profile,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      signOutUser,
      regionCode,
      setRegionCode,
      defaultSosMessage,
      setDefaultSosMessage,
      contacts,
      alerts,
      activeAlert,
      dataLoading,
      syncError,
      addContact,
      updateContact,
      setPrimaryContact,
      deleteContact,
      triggerSos,
      sendCheckIn,
      resolveAlert,
      deleteAlert,
      position,
      locationSource,
      isTracking,
      geoStatus,
      geoPermissionState,
      geoErrorKind,
      geoError,
      requestCurrentPosition,
      startTracking,
      stopTracking,
      setManualPosition,
      activeShareId,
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
      sirenActive,
      audioVolume,
      audioMuted,
      speechSupported,
      setAudioVolume,
      setAudioMuted,
      toggleAudioMuted,
      toggleSiren,
      stopSiren,
      fakeCallActive,
      fakeCallCountdown,
      scheduleFakeCall,
      dismissFakeCall,
      accountDisplayName,
      accountEmail,
      localContactsPendingSync,
      guestMigrationPlan,
      showMigrationPrompt,
      migrationBusy,
      openMigrationPrompt,
      dismissMigrationPrompt,
      syncLocalContactsToCloud,
      toastMessage,
      showToast,
      mapsQuotaExceeded,
      mapsError,
      retryMaps,
    ]
  );

  return <SafeZoneContext.Provider value={value}>{children}</SafeZoneContext.Provider>;
}

export function useSafeZone(): SafeZoneContextValue {
  const ctx = useContext(SafeZoneContext);
  if (!ctx) {
    throw new Error('useSafeZone must be used inside SafeZoneProvider');
  }
  return ctx;
}
