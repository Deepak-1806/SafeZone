import { CloudUpload, Loader2, ShieldCheck, X } from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import { formatDisplayPhone } from '../lib/validation';

export function GuestMigrationDialog() {
  const {
    user,
    showMigrationPrompt,
    guestMigrationPlan,
    migrationBusy,
    dismissMigrationPrompt,
    syncLocalContactsToCloud,
  } = useSafeZone();

  if (!user || !showMigrationPrompt) return null;

  const { toImport, duplicates } = guestMigrationPlan;
  const total = toImport.length + duplicates.length;
  if (total === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-dialog-title"
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="migration-dialog-title"
                className="font-display text-lg font-bold text-slate-900 leading-snug"
              >
                Transfer guest contacts?
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Found {total} saved contact{total === 1 ? '' : 's'} on this device. Existing contacts in your account will never be overwritten.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={migrationBusy}
            onClick={dismissMigrationPrompt}
            aria-label="Close migration prompt"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[55vh] overflow-y-auto">
          {toImport.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-teal-800">
                New contacts to transfer ({toImport.length})
              </p>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {toImport.map((c) => (
                  <li key={c.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 truncate">{c.name}</span>
                    <span className="font-mono text-slate-600 tabular-nums shrink-0">
                      {formatDisplayPhone(c.phone)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {duplicates.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600">
                Already in your account — skipped ({duplicates.length})
              </p>
              <ul className="divide-y divide-slate-100 border border-slate-200 bg-slate-50 rounded-lg overflow-hidden">
                {duplicates.map((c) => (
                  <li key={c.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatDisplayPhone(c.phone)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-snug">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
            <span>
              Local copies are only removed after each contact is confirmed saved under your SafeZone account.
            </span>
          </p>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            disabled={migrationBusy}
            onClick={dismissMigrationPrompt}
            className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 min-h-[42px] cursor-pointer disabled:opacity-60"
          >
            Keep on This Device
          </button>
          <button
            type="button"
            disabled={migrationBusy}
            onClick={() => void syncLocalContactsToCloud()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 min-h-[42px] cursor-pointer disabled:opacity-60"
          >
            {migrationBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
            {toImport.length > 0
              ? `Transfer ${toImport.length} Contact${toImport.length === 1 ? '' : 's'}`
              : 'Remove Local Duplicates'}
          </button>
        </div>
      </div>
    </div>
  );
}
