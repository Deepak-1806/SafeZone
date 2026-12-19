import { useEffect, useState } from 'react';
import { Phone, PhoneOff, Volume2, VolumeX, X } from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import { safetyAudio } from '../lib/audio';

export function FakeCallOverlay() {
  const { fakeCallActive, dismissFakeCall, audioMuted, toggleAudioMuted } = useSafeZone();
  const [answered, setAnswered] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [callerCaption, setCallerCaption] = useState('');

  useEffect(() => {
    if (!fakeCallActive) {
      setAnswered(false);
      setCallSeconds(0);
      setCallerCaption('');
      return;
    }
    if (!answered) return;
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [answered, fakeCallActive]);

  // Safety cleanup if overlay unmounts while active
  useEffect(() => {
    return () => {
      safetyAudio.stop();
    };
  }, []);

  if (!fakeCallActive) return null;

  const mins = String(Math.floor(callSeconds / 60)).padStart(2, '0');
  const secs = String(callSeconds % 60).padStart(2, '0');

  const handleAccept = () => {
    safetyAudio.unlock();
    setAnswered(true);
    safetyAudio.startSimulatedCallerVoice((line) => setCallerCaption(line));
  };

  const handleDeclineOrEnd = () => {
    safetyAudio.stop();
    dismissFakeCall();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simulated incoming call"
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between px-6 sm:px-8 py-8 sm:py-12"
    >
      {/* Top bar clearly identifying this as a simulated call + Close button */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between gap-4">
        <span className="text-xs font-medium uppercase tracking-wider text-amber-300/90">
          Simulated Call · SafeZone
        </span>
        <button
          type="button"
          onClick={handleDeclineOrEnd}
          aria-label="Close simulated call"
          className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Caller header */}
      <div className="text-center max-w-md w-full mx-auto">
        <p className="text-sm text-slate-400 mb-3 tabular-nums">
          {answered ? `Connected · ${mins}:${secs}` : 'Incoming mobile call'}
        </p>
        <h2 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-white">
          Home
        </h2>
        <p className="text-sm text-slate-400 mt-2">
          {answered ? 'Simulated caller audio' : audioMuted ? 'Ringtone muted' : 'Ringing...'}
        </p>

        {answered && callerCaption && (
          <div className="mt-8 rounded-xl bg-white/8 border border-white/12 px-5 py-4 text-sm text-slate-200 leading-relaxed">
            &ldquo;{callerCaption}&rdquo;
          </div>
        )}
      </div>

      {/* Functional Accept, Decline, Mute/Unmute, and End controls */}
      <div className="max-w-sm w-full mx-auto pb-4">
        {answered ? (
          <div className="flex flex-col items-center gap-6">
            <div className="flex items-center justify-center gap-10">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={toggleAudioMuted}
                  aria-label={audioMuted ? 'Unmute call audio' : 'Mute call audio'}
                  className={`w-16 h-16 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    audioMuted
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {audioMuted ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
                </button>
                <span className="text-xs text-slate-300">{audioMuted ? 'Unmute' : 'Mute'}</span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeclineOrEnd}
                  className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="End simulated call"
                >
                  <PhoneOff className="w-7 h-7" />
                </button>
                <span className="text-xs text-slate-300">End Call</span>
              </div>
            </div>
            <p className="text-xs text-slate-500 text-center">
              This is a simulated call for personal safety — not a real phone call.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-6">
            <div className="w-full flex items-center justify-between gap-4">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeclineOrEnd}
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Decline simulated call"
                >
                  <PhoneOff className="w-7 h-7" />
                </button>
                <span className="text-xs text-slate-300">Decline</span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={toggleAudioMuted}
                  aria-label={audioMuted ? 'Unmute ringtone' : 'Mute ringtone'}
                  className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    audioMuted
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {audioMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <span className="text-xs text-slate-300">{audioMuted ? 'Unmute' : 'Mute'}</span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={handleAccept}
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Accept simulated call"
                >
                  <Phone className="w-7 h-7" />
                </button>
                <span className="text-xs text-slate-300">Accept</span>
              </div>
            </div>
            <p className="text-xs text-slate-500 text-center">
              Simulated incoming call — not connected to a phone network.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
