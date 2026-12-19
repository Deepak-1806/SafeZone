import { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { X } from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { AuthView, type AuthMode } from './components/AuthView';
import { ContactsView } from './components/ContactsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FakeCallOverlay } from './components/FakeCallOverlay';
import { MapExplorerView } from './components/MapExplorerView';
import { OverviewView } from './components/OverviewView';
import { SharedLocationView } from './components/SharedLocationView';
import { TopBar } from './components/TopBar';
import { SafeZoneProvider, useSafeZone } from './context/SafeZoneContext';
import type { NavTab } from './lib/types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

function parseAuthParam(search: string): AuthMode | null {
  const val = new URLSearchParams(search).get('auth');
  if (val === 'signin' || val === 'signup' || val === 'forgot') {
    return val;
  }
  return null;
}

function SafeZoneShell() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [shareParam, setShareParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('share');
  });
  const [authMode, setAuthMode] = useState<AuthMode | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseAuthParam(window.location.search);
  });
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(false);

  const {
    user,
    authReady,
    syncError,
    clearSyncError,
    resendVerificationEmail,
    toastMessage,
    mapsQuotaExceeded,
    mapsError,
  } = useSafeZone();

  const openAuth = useCallback((mode: AuthMode) => {
    clearSyncError();
    setAuthMode(mode);
    const url = new URL(window.location.href);
    url.searchParams.set('auth', mode);
    window.history.pushState({}, '', url.toString());
  }, [clearSyncError]);

  const closeAuth = useCallback((goToOverview: boolean) => {
    setAuthMode(null);
    if (goToOverview) {
      setActiveTab('overview');
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('auth');
    window.history.pushState({}, '', url.toString());
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setShareParam(new URLSearchParams(window.location.search).get('share'));
      setAuthMode(parseAuthParam(window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Redirect authenticated users off the Sign In / Sign Up views to the dashboard
  useEffect(() => {
    if (authReady && user && authMode) {
      closeAuth(true);
    }
  }, [authMode, authReady, closeAuth, user]);

  useEffect(() => {
    setVerifyBannerDismissed(false);
  }, [user?.uid]);

  const exitShareView = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    window.history.pushState({}, '', url.toString());
    setShareParam(null);
  };

  if (shareParam) {
    return (
      <>
        {mapsQuotaExceeded && <MapsQuotaBanner />}
        {mapsError === 'auth' && !mapsQuotaExceeded && <MapsAuthBanner />}
        <SharedLocationView shareId={shareParam} onExit={exitShareView} />
      </>
    );
  }

  if (authMode) {
    return (
      <>
        {mapsQuotaExceeded && <MapsQuotaBanner />}
        {mapsError === 'auth' && !mapsQuotaExceeded && <MapsAuthBanner />}
        {syncError && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs md:text-sm text-amber-900">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={clearSyncError}
                aria-label="Dismiss message"
                className="p-1 text-amber-800 hover:text-amber-950 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        <AuthView
          mode={authMode}
          onChangeMode={openAuth}
          onSuccess={() => closeAuth(true)}
          onBack={() => closeAuth(false)}
        />
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-sm font-medium px-4 py-2.5 rounded-lg shadow-lg max-w-[90vw] text-center"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  const showVerifyBanner = Boolean(user && !user.emailVerified && !verifyBannerDismissed);

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      {mapsQuotaExceeded && <MapsQuotaBanner />}
      {mapsError === 'auth' && !mapsQuotaExceeded && <MapsAuthBanner />}

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAuth={() => openAuth('signin')}
      />

      {syncError && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs md:text-sm text-amber-900">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={clearSyncError}
              aria-label="Dismiss message"
              className="p-1 text-amber-800 hover:text-amber-950 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showVerifyBanner && user && (
        <div className="bg-teal-50 border-b border-teal-200 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs md:text-sm text-teal-950">
            <span>
              Please verify your email address (<strong className="font-semibold">{user.email}</strong>) when you get a chance.
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => void resendVerificationEmail()}
                className="font-semibold text-teal-800 hover:text-teal-950 underline underline-offset-2 cursor-pointer"
              >
                Resend email
              </button>
              <button
                type="button"
                onClick={() => setVerifyBannerDismissed(true)}
                aria-label="Dismiss verification reminder"
                className="p-1 text-teal-800 hover:text-teal-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 pt-5 md:pt-8 pb-8 md:pb-12">
        {activeTab === 'overview' && <OverviewView onNavigate={setActiveTab} />}
        {activeTab === 'map' && <MapExplorerView />}
        {activeTab === 'contacts' && <ContactsView onOpenAuth={() => openAuth('signin')} />}
        {activeTab === 'alerts' && <AlertsView />}
      </main>

      <footer className="border-t border-slate-200 bg-white pb-24 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs text-slate-500">
          <p className="max-w-2xl leading-relaxed">
            SafeZone is a personal safety and awareness aid and does not replace official emergency dispatch services. In immediate danger, always dial your local emergency number directly.
          </p>
          <div className="flex items-center gap-4 shrink-0">
            <a
              href="https://maps.google.com/help/terms_maps/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
            >
              Google Maps Terms
            </a>
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
            >
              Privacy
            </a>
          </div>
        </div>
      </footer>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[84px] md:bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-slate-900 text-white text-sm font-medium px-4 py-2.5 rounded-lg shadow-lg max-w-[90vw] text-center"
        >
          {toastMessage}
        </div>
      )}

      <FakeCallOverlay />
    </div>
  );
}

function MapsQuotaBanner() {
  return (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  );
}

function MapsAuthBanner() {
  return (
    <div className="bg-slate-900 text-slate-100 border-b border-slate-700 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps API key or billing error — map tiles may not load. Your device GPS coordinates, SOS button, and +91 contacts are separate and continue working normally.
      </span>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <APIProvider apiKey={MAPS_API_KEY} language="en">
        <SafeZoneProvider>
          <SafeZoneShell />
        </SafeZoneProvider>
      </APIProvider>
    </ErrorBoundary>
  );
}
