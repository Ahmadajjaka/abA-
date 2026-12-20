// Synthesized Web Audio entrance music synchronized to the 5-second AXION ERP splash timeline.
// No external audio files required — works 100% offline.

export interface AudioCueNote {
  timeSec: number;
  freqHz: number;
  durationSec: number;
  gain: number;
  type: OscillatorType;
  phase: 1 | 2 | 3;
}

/**
 * Pure schedule for the 3-stage AXION ERP entrance score (D Lydian / Major 9 glass theme):
 * - Phase 1 (0.0s - 1.5s): Deep ambient drone + converging glass sparks
 * - Phase 2 (1.5s - 3.2s): 3D glass emblem expansion swell + ascending arpeggio
 * - Phase 3 (3.2s - 4.8s): Clean split-panel harmonic resolution
 */
export function getEntranceScoreSchedule(): AudioCueNote[] {
  return [
    // Phase 1: Warm sub foundation + particle convergence chimes
    { timeSec: 0.05, freqHz: 73.42, durationSec: 3.1, gain: 0.14, type: 'sine', phase: 1 }, // D2
    { timeSec: 0.05, freqHz: 110.0, durationSec: 3.1, gain: 0.09, type: 'triangle', phase: 1 }, // A2
    { timeSec: 0.35, freqHz: 587.33, durationSec: 0.65, gain: 0.045, type: 'sine', phase: 1 }, // D5
    { timeSec: 0.65, freqHz: 659.25, durationSec: 0.7, gain: 0.05, type: 'sine', phase: 1 }, // E5
    { timeSec: 0.95, freqHz: 739.99, durationSec: 0.8, gain: 0.055, type: 'sine', phase: 1 }, // F#5
    { timeSec: 1.25, freqHz: 880.0, durationSec: 0.9, gain: 0.06, type: 'sine', phase: 1 }, // A5

    // Phase 2: Emblem expansion & jumbo title reveal (1.5s - 3.2s)
    { timeSec: 1.5, freqHz: 146.83, durationSec: 1.9, gain: 0.11, type: 'triangle', phase: 2 }, // D3
    { timeSec: 1.55, freqHz: 220.0, durationSec: 1.85, gain: 0.08, type: 'sine', phase: 2 }, // A3
    { timeSec: 1.6, freqHz: 277.18, durationSec: 1.8, gain: 0.06, type: 'sine', phase: 2 }, // C#4
    { timeSec: 1.9, freqHz: 1174.66, durationSec: 0.85, gain: 0.05, type: 'sine', phase: 2 }, // D6 ("AXION")
    { timeSec: 2.2, freqHz: 1318.51, durationSec: 0.9, gain: 0.055, type: 'sine', phase: 2 }, // E6 ("ERP")
    { timeSec: 2.55, freqHz: 1479.98, durationSec: 0.95, gain: 0.045, type: 'sine', phase: 2 }, // F#6

    // Phase 3: Split-screen login panel glide + uplifting resolution chord (3.2s - 4.8s)
    { timeSec: 3.2, freqHz: 146.83, durationSec: 1.7, gain: 0.11, type: 'sine', phase: 3 }, // D3
    { timeSec: 3.22, freqHz: 220.0, durationSec: 1.65, gain: 0.085, type: 'sine', phase: 3 }, // A3
    { timeSec: 3.25, freqHz: 293.66, durationSec: 1.6, gain: 0.07, type: 'triangle', phase: 3 }, // D4
    { timeSec: 3.28, freqHz: 369.99, durationSec: 1.55, gain: 0.065, type: 'sine', phase: 3 }, // F#4
    { timeSec: 3.32, freqHz: 440.0, durationSec: 1.5, gain: 0.055, type: 'sine', phase: 3 }, // A4
    { timeSec: 3.55, freqHz: 659.25, durationSec: 1.2, gain: 0.045, type: 'sine', phase: 3 }, // E5
    { timeSec: 3.8, freqHz: 880.0, durationSec: 1.0, gain: 0.04, type: 'sine', phase: 3 }, // A5
  ];
}

class AxionEntranceAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private activeNodes: Array<{ stop: () => void }> = [];
  private muted = false;
  private unlockBound = false;
  private pendingReplayCallback: (() => void) | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(nextMuted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  public stop(): void {
    for (const node of this.activeNodes) {
      try {
        node.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    const unlock = () => {
      this.unlockBound = false;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          if (this.pendingReplayCallback) {
            const cb = this.pendingReplayCallback;
            this.pendingReplayCallback = null;
            cb();
          }
        });
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
  }

  /**
   * Starts the 5-second entrance music. Returns true if audio is actively playing,
   * or false if suspended by browser autoplay policy (will auto-unlock on first gesture).
   */
  public async playEntrance(offsetSec = 0): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return false;

    this.stop();

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay blocked prior to gesture
      }
    }

    if (ctx.state === 'suspended') {
      this.pendingReplayCallback = () => {
        void this.playEntrance(0);
      };
      this.bindAutoUnlock();
      return false;
    }

    this.scheduleScore(ctx, this.master, offsetSec);
    return true;
  }

  private scheduleScore(ctx: AudioContext, dest: AudioNode, offsetSec: number): void {
    const now = ctx.currentTime + 0.03;

    // Gentle stereo-feel delay shimmer bus
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.24;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.value = 2600;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.35;

    delay.connect(wetFilter);
    wetFilter.connect(feedback);
    feedback.connect(delay);
    wetFilter.connect(wetGain);
    wetGain.connect(dest);

    const schedule = getEntranceScoreSchedule();
    for (const note of schedule) {
      const start = note.timeSec - offsetSec;
      if (start + note.durationSec <= 0) continue;
      const playAt = now + Math.max(0, start);
      const dur = start < 0 ? note.durationSec + start : note.durationSec;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();

      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freqHz, playAt);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(note.phase === 1 ? 1400 : 3200, playAt);

      const attack = note.durationSec > 1.2 ? 0.28 : 0.025;
      env.gain.setValueAtTime(0.0001, playAt);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, note.gain), playAt + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, playAt + dur);

      osc.connect(filter);
      filter.connect(env);
      env.connect(dest);
      env.connect(delay);

      osc.start(playAt);
      osc.stop(playAt + dur + 0.04);
      this.activeNodes.push(osc);
    }

    // Subtle airy whoosh when white login sheet slides in at t = 3.2s
    const whooshStart = 3.18 - offsetSec;
    if (whooshStart > -0.4) {
      const playWhooshAt = now + Math.max(0, whooshStart);
      const len = Math.floor(ctx.sampleRate * 0.65);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.25;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.8;
      bp.frequency.setValueAtTime(320, playWhooshAt);
      bp.frequency.exponentialRampToValueAtTime(1900, playWhooshAt + 0.24);
      bp.frequency.exponentialRampToValueAtTime(520, playWhooshAt + 0.62);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, playWhooshAt);
      nEnv.gain.exponentialRampToValueAtTime(0.075, playWhooshAt + 0.16);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, playWhooshAt + 0.62);

      noise.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(dest);
      noise.start(playWhooshAt);
      noise.stop(playWhooshAt + 0.65);
      this.activeNodes.push(noise);
    }
  }

  public playLoginChime(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime + 0.01;
    const freqs = [587.33, 880.0, 1174.66]; // D5 -> A5 -> D6
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(f, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(env);
      env.connect(this.master!);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }
}

export const entranceAudio = new AxionEntranceAudioEngine();
