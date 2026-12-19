import { BellRing, MapPin, Shield, Users } from 'lucide-react';
import type { NavTab } from '../lib/types';
import { useSafeZone } from '../context/SafeZoneContext';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAuth: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'map', label: 'Live Map' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'alerts', label: 'Alerts' },
];

export function TopBar({ activeTab, onSelectTab, onOpenAuth }: TopBarProps) {
  const { user, isGuestMode, accountDisplayName, accountEmail, signOutUser } = useSafeZone();

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-full px-4 md:px-8 flex items-center justify-between gap-2 sm:gap-4 md:gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="font-display text-lg md:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SafeZone
          </button>

          {/* Zone 2: Desktop top navigation links (unchanged) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-slate-900" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Account identity (name + email) & Sign In / Sign Out action */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            {user ? (
              <>
                <div className="text-right min-w-0 max-w-[116px] sm:max-w-[200px]">
                  <p className="text-xs md:text-sm font-semibold text-slate-900 leading-tight truncate">
                    {accountDisplayName || 'SafeZone User'}
                  </p>
                  {accountEmail && (
                    <p className="text-[11px] text-slate-500 leading-tight truncate">
                      {accountEmail}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="px-3 md:px-4 py-2 text-xs md:text-sm font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                {isGuestMode && (
                  <span className="text-[11px] sm:text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
                    <span className="sm:hidden">Guest</span>
                    <span className="hidden sm:inline">Guest Mode</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-4 py-2 text-xs md:text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
                >
                  Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile fixed bottom navigation bar with all 4 sections clearly visible */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon =
              item.id === 'overview'
                ? Shield
                : item.id === 'map'
                  ? MapPin
                  : item.id === 'contacts'
                    ? Users
                    : BellRing;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 text-[11px] leading-none transition-colors cursor-pointer ${
                  isActive
                    ? 'text-teal-700 font-semibold bg-teal-50/60'
                    : 'text-slate-600 font-medium hover:text-slate-900 active:bg-slate-50'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-teal-600"
                  />
                )}
                <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className="whitespace-nowrap truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
