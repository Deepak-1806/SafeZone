import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';

interface SosHoldButtonProps {
  isActive: boolean;
  onTrigger: () => Promise<void> | void;
  onOpenActivePanel?: () => void;
}

const HOLD_DURATION_MS = 2000;
const COUNTDOWN_SECONDS = 5;

export function SosHoldButton({ isActive, onTrigger, onOpenActivePanel }: SosHoldButtonProps) {
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [triggering, setTriggering] = useState(false);

  const rafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const completedHoldRef = useRef(false);
  const firedRef = useRef(false);

  const clearHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  }, []);

  useEffect(() => {
    return () => {
      clearHold();
      clearCountdown();
    };
  }, [clearCountdown, clearHold]);

  useEffect(() => {
    if (!isActive) {
      firedRef.current = false;
    }
  }, [isActive]);

  const fireSos = useCallback(async () => {
    if (firedRef.current) return;
    firedRef.current = true;
    clearHold();
    clearCountdown();
    setTriggering(true);
    try {
      await onTrigger();
    } finally {
      setTriggering(false);
    }
  }, [clearCountdown, clearHold, onTrigger]);

  const beginCountdown = useCallback(() => {
    if (isActive || triggering || countdownTimerRef.current !== null) return;
    clearHold();
    firedRef.current = false;
    let remaining = COUNTDOWN_SECONDS;
    setCountdown(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        void fireSos();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }, [clearCountdown, clearHold, fireSos, isActive, triggering]);

  const cancelActivation = useCallback(() => {
    clearHold();
    clearCountdown();
    firedRef.current = false;
  }, [clearCountdown, clearHold]);

  const startHold = useCallback(() => {
    if (isActive || triggering || countdown !== null) return;
    completedHoldRef.current = false;
    firedRef.current = false;
    setIsHolding(true);
    holdStartRef.current = performance.now();

    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(progress);

      if (progress >= 1) {
        completedHoldRef.current = true;
        // After 2-second hold, start the 5-second cancellable countdown
        beginCountdown();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [beginCountdown, countdown, isActive, triggering]);

  const endHold = useCallback(() => {
    if (!completedHoldRef.current && isHolding) {
      clearHold();
    }
  }, [clearHold, isHolding]);

  const radius = 98;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset =
    countdown !== null
      ? circumference * (1 - countdown / COUNTDOWN_SECONDS)
      : circumference * (1 - holdProgress);

  if (isActive) {
    return (
      <div className="flex flex-col items-center text-center py-2">
        <div className="relative mb-4">
          <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-full bg-red-600 text-white flex flex-col items-center justify-center relative z-10 shadow-xl shadow-red-600/30">
            <ShieldAlert className="w-10 h-10 mb-1.5" />
            <span className="font-display text-2xl font-extrabold tracking-tight leading-none">
              SOS ACTIVE
            </span>
            <span className="text-xs font-medium text-red-100 mt-1.5">
              Emergency: 112
            </span>
          </div>
          <span className="absolute inset-0 rounded-full border-2 border-red-400 animate-sos-ring pointer-events-none" />
        </div>
        {onOpenActivePanel && (
          <button
            type="button"
            onClick={onOpenActivePanel}
            className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer min-h-[44px]"
          >
            Manage Active Alert
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative w-52 h-52 sm:w-56 sm:h-56 flex items-center justify-center select-none">
        {/* Progress ring (hold progress OR countdown progress) */}
        <svg
          className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
          viewBox="0 0 220 220"
          aria-hidden="true"
        >
          <circle
            cx="110"
            cy="110"
            r={radius}
            fill="none"
            stroke="#FEE2E2"
            strokeWidth="10"
          />
          <circle
            cx="110"
            cy="110"
            r={radius}
            fill="none"
            stroke="#DC2626"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset] duration-100"
          />
        </svg>

        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onKeyDown={(e: React.KeyboardEvent) => {
            if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
              e.preventDefault();
              startHold();
            }
          }}
          onKeyUp={(e: React.KeyboardEvent) => {
            if (e.key === ' ' || e.key === 'Enter') {
              endHold();
            }
          }}
          disabled={triggering || countdown !== null}
          aria-label="Press and hold for 2 seconds to start SOS emergency countdown"
          className={`w-40 h-40 sm:w-44 sm:h-44 rounded-full flex flex-col items-center justify-center px-3 text-white transition-transform duration-150 touch-none cursor-pointer focus-visible:outline-red-600 ${
            countdown !== null
              ? 'bg-red-700 shadow-xl shadow-red-600/30'
              : isHolding
                ? 'bg-red-700 scale-[0.96] shadow-lg shadow-red-700/30'
                : 'bg-red-600 hover:bg-red-700 shadow-xl shadow-red-600/25'
          } disabled:opacity-95`}
        >
          {countdown !== null ? (
            <>
              <span className="font-mono text-5xl font-bold tabular-nums leading-none">
                {countdown}
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-red-100 mt-1.5">
                Activating SOS
              </span>
            </>
          ) : triggering ? (
            <>
              <AlertTriangle className="w-8 h-8 mb-1" />
              <span className="text-sm font-semibold">Activating...</span>
            </>
          ) : (
            <>
              <span className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-none">
                SOS
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-red-100 mt-1">
                EMERGENCY
              </span>
              <span className="text-xs font-medium text-red-50/90 mt-2">
                {isHolding ? 'Keep holding...' : 'Hold 2 seconds'}
              </span>
            </>
          )}
        </button>
      </div>

      {countdown !== null ? (
        <div className="mt-4 space-y-3 w-full max-w-xs">
          <p className="text-xs sm:text-sm font-medium text-red-900 leading-snug">
            SOS activating in <strong className="font-mono tabular-nums">{countdown}s</strong>. Phone dialler will open with 112 ready and emergency alerts will be prepared.
          </p>
          <button
            type="button"
            onClick={cancelActivation}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border-2 border-slate-900 bg-white text-slate-900 text-sm font-bold hover:bg-slate-100 transition-colors min-h-[48px] cursor-pointer"
          >
            <X className="w-4 h-4" />
            Cancel SOS
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={beginCountdown}
          className="mt-3 text-xs font-medium text-slate-600 underline underline-offset-4 hover:text-slate-900 transition-colors py-1.5 px-3 cursor-pointer"
        >
          Or tap to start 5-second countdown
        </button>
      )}
    </div>
  );
}
