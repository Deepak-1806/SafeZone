// Synthesized Web Audio API siren, ringtone, and Web Speech API voice announcements
// Zero external audio files or paid services required.

const SOS_VOICE_ANNOUNCEMENT =
  'Emergency SOS alert activated. Please call for help immediately or contact emergency services.';

const SIMULATED_CALLER_LINES = [
  'Hey, I am just around the corner. Stay on the line with me until you get inside safely.',
  'I can see where you are. Keep walking toward a well-lit area, I am staying on the phone with you.',
  'Almost there now. Just tell me if you need me to meet you right at the entrance.',
  'I am still right here listening. You are doing fine, take your time and keep walking.',
];

class SafetyAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sirenTimer: number | null = null;
  private voiceTimer: number | null = null;
  private activeNodes: AudioNode[] = [];
  private activeOscs: OscillatorNode[] = [];
  private mode: 'idle' | 'siren' | 'ringtone' | 'call_voice' = 'idle';

  private volume = 0.85;
  private muted = false;
  private callerLineIndex = 0;
  private onCaptionCallback: ((line: string) => void) | null = null;

  public isSpeechSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Must be called synchronously inside a user gesture handler so browsers
   * unlock Web Audio API playback before any async work or delayed timers.
   */
  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.effectiveGain(), this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore if browser refuses without gesture
      });
    }
    // Prime speech synthesis queue safely inside gesture if supported
    if (this.isSpeechSupported()) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore
      }
    }
    return this.ctx;
  }

  private effectiveGain(): number {
    return this.muted ? 0.0001 : Math.max(0.0001, Math.min(1, this.volume));
  }

  private syncMasterGain(): void {
    if (this.ctx && this.masterGain) {
      try {
        this.masterGain.gain.setTargetAtTime(this.effectiveGain(), this.ctx.currentTime, 0.025);
      } catch {
        this.masterGain.gain.setValueAtTime(this.effectiveGain(), this.ctx.currentTime);
      }
    }
  }

  public setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(nextVolume) ? nextVolume : 0.85));
    this.syncMasterGain();
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = Boolean(nextMuted);
    this.syncMasterGain();
    if (this.muted) {
      this.cancelSpeech();
    } else if (this.mode === 'siren') {
      this.speakAnnouncement(SOS_VOICE_ANNOUNCEMENT);
    } else if (this.mode === 'call_voice') {
      this.speakNextCallerLine();
    }
  }

  private cancelSpeech(): void {
    if (!this.isSpeechSupported()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech cleanup errors
    }
  }

  private speakAnnouncement(text: string): void {
    if (this.muted || !this.isSpeechSupported() || this.volume <= 0.01) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.98;
      utterance.pitch = 1.0;
      utterance.volume = Math.max(0, Math.min(1, this.volume));
      // Briefly duck the siren while the voice speaks so it is clear and intelligible
      if (this.mode === 'siren' && this.ctx && this.masterGain) {
        utterance.onstart = () => {
          if (this.mode === 'siren' && !this.muted && this.ctx && this.masterGain) {
            this.masterGain.gain.setTargetAtTime(this.effectiveGain() * 0.28, this.ctx.currentTime, 0.05);
          }
        };
        utterance.onend = () => {
          if (this.mode === 'siren') {
            this.syncMasterGain();
          }
        };
        utterance.onerror = () => {
          if (this.mode === 'siren') {
            this.syncMasterGain();
          }
        };
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore if speech synthesis is blocked or unsupported
    }
  }

  private speakNextCallerLine(): void {
    if (this.mode !== 'call_voice') return;
    const line = SIMULATED_CALLER_LINES[this.callerLineIndex % SIMULATED_CALLER_LINES.length];
    this.callerLineIndex += 1;
    this.onCaptionCallback?.(line);
    if (this.muted || !this.isSpeechSupported() || this.volume <= 0.01) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(line);
      utterance.lang = 'en-US';
      utterance.rate = 0.96;
      utterance.pitch = 1.02;
      utterance.volume = Math.max(0, Math.min(1, this.volume));
      window.speechSynthesis.speak(utterance);
    } catch {
      // Caption still displays even if speech synthesis is unavailable
    }
  }

  private stopAudioNodes(): void {
    if (this.sirenTimer !== null) {
      window.clearInterval(this.sirenTimer);
      this.sirenTimer = null;
    }
    for (const osc of this.activeOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeOscs = [];
    for (const node of this.activeNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }
    this.activeNodes = [];
  }

  /**
   * Starts a dual-oscillator alternating emergency siren paired with a periodic
   * Web Speech API voice announcement. Call from a user interaction handler.
   */
  public startSiren(): boolean {
    this.stop();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return false;

    const oscPrimary = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const sirenGain = ctx.createGain();

    // Rich emergency horn timbre without harsh digital clipping
    oscPrimary.type = 'sawtooth';
    oscHarmonic.type = 'triangle';
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, ctx.currentTime);
    filter.Q.setValueAtTime(1.8, ctx.currentTime);

    oscPrimary.frequency.setValueAtTime(660, ctx.currentTime);
    oscHarmonic.frequency.setValueAtTime(990, ctx.currentTime);

    sirenGain.gain.setValueAtTime(0.001, ctx.currentTime);
    sirenGain.gain.exponentialRampToValueAtTime(0.32, ctx.currentTime + 0.08);

    oscPrimary.connect(filter);
    oscHarmonic.connect(filter);
    filter.connect(sirenGain);
    sirenGain.connect(this.masterGain);

    oscPrimary.start();
    oscHarmonic.start();

    this.activeOscs = [oscPrimary, oscHarmonic];
    this.activeNodes = [filter, sirenGain];
    this.mode = 'siren';
    this.syncMasterGain();

    let high = false;
    const alternate = () => {
      if (!this.ctx || this.mode !== 'siren') return;
      high = !high;
      const now = this.ctx.currentTime;
      const primaryTarget = high ? 980 : 660;
      const harmonicTarget = high ? 1470 : 990;
      oscPrimary.frequency.cancelScheduledValues(now);
      oscPrimary.frequency.setValueAtTime(oscPrimary.frequency.value, now);
      oscPrimary.frequency.exponentialRampToValueAtTime(primaryTarget, now + 0.14);

      oscHarmonic.frequency.cancelScheduledValues(now);
      oscHarmonic.frequency.setValueAtTime(oscHarmonic.frequency.value, now);
      oscHarmonic.frequency.exponentialRampToValueAtTime(harmonicTarget, now + 0.14);
    };

    alternate();
    this.sirenTimer = window.setInterval(alternate, 460);

    // Clear spoken announcement immediately and every 10 seconds while active
    this.speakAnnouncement(SOS_VOICE_ANNOUNCEMENT);
    this.voiceTimer = window.setInterval(() => {
      if (this.mode === 'siren' && !this.muted) {
        this.speakAnnouncement(SOS_VOICE_ANNOUNCEMENT);
      }
    }, 10500);

    return true;
  }

  /**
   * Starts a classic dual-tone double-ring phone ringtone (440 Hz + 480 Hz).
   */
  public startRingtone(): boolean {
    this.stop();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return false;

    const scheduleTone = (startOffset: number, duration: number) => {
      if (!this.ctx || !this.masterGain || this.mode !== 'ringtone') return;
      const start = this.ctx.currentTime + startOffset;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const burstGain = this.ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(440, start);
      osc2.frequency.setValueAtTime(480, start);
      burstGain.gain.setValueAtTime(0.001, start);
      burstGain.gain.linearRampToValueAtTime(0.24, start + 0.03);
      burstGain.gain.setValueAtTime(0.24, start + duration - 0.04);
      burstGain.gain.linearRampToValueAtTime(0.001, start + duration);
      osc1.connect(burstGain);
      osc2.connect(burstGain);
      burstGain.connect(this.masterGain);
      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + duration + 0.02);
      osc2.stop(start + duration + 0.02);
      this.activeOscs.push(osc1, osc2);
      this.activeNodes.push(burstGain);
    };

    const playDoubleRing = () => {
      if (this.mode !== 'ringtone') return;
      // Clear finished nodes before scheduling next cadence
      this.activeOscs = [];
      this.activeNodes = [];
      scheduleTone(0, 0.42);
      scheduleTone(0.62, 0.42);
    };

    this.mode = 'ringtone';
    this.syncMasterGain();
    playDoubleRing();
    this.sirenTimer = window.setInterval(playDoubleRing, 3000);
    return true;
  }

  /**
   * Stops ringtone oscillators and begins simulated caller voice speech loop.
   */
  public startSimulatedCallerVoice(onCaption?: (line: string) => void): void {
    this.stopAudioNodes();
    if (this.voiceTimer !== null) {
      window.clearInterval(this.voiceTimer);
      this.voiceTimer = null;
    }
    this.cancelSpeech();
    this.onCaptionCallback = onCaption ?? null;
    this.callerLineIndex = 0;
    this.mode = 'call_voice';
    this.speakNextCallerLine();
    this.voiceTimer = window.setInterval(() => {
      if (this.mode === 'call_voice') {
        this.speakNextCallerLine();
      }
    }, 7500);
  }

  /**
   * Stops all active oscillators, ringtones, timers, and speech synthesis.
   */
  public stop(): void {
    this.stopAudioNodes();
    if (this.voiceTimer !== null) {
      window.clearInterval(this.voiceTimer);
      this.voiceTimer = null;
    }
    this.onCaptionCallback = null;
    this.cancelSpeech();
    this.mode = 'idle';
  }
}

export const safetyAudio = new SafetyAudioController();
