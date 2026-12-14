import type { HitOutcome } from '../../../shared/types';

export class HostAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicTimer: number | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopCelebrationMusic();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  playOutcome(outcome: HitOutcome, power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (outcome === 'miss') {
      this.playWhoosh(ctx, now);
      return;
    }

    if (outcome === 'hit') {
      this.playCardboardThwack(ctx, now, power);
      return;
    }

    if (outcome === 'critical') {
      this.playCardboardThwack(ctx, now, Math.min(1, power + 0.25));
      this.playBellAccent(ctx, now + 0.03);
      return;
    }

    if (outcome === 'break') {
      this.playPinataBreak(ctx, now);
      this.startCelebrationMusic();
    }
  }

  private playCardboardThwack(ctx: AudioContext, now: number, power: number): void {
    // Low hollow thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 + power * 50, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);

    gain.gain.setValueAtTime(0.45 * (0.55 + power * 0.45), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    // Paper crack burst
    const bufLen = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.25));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.Q.setValueAtTime(1.1, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.32 * (0.5 + power * 0.5), now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
  }

  private playBellAccent(ctx: AudioContext, now: number): void {
    const freqs = [987.77, 1975.53, 2960];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.16 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.48);
    });
  }

  private playWhoosh(ctx: AudioContext, now: number): void {
    const bufLen = Math.floor(ctx.sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      const env = Math.sin((i / bufLen) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.24);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);

    // Playful dodge whistle dip
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.22);
    oGain.gain.setValueAtTime(0.08, now + 0.04);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(now + 0.04);
    osc.stop(now + 0.25);
  }

  private playPinataBreak(ctx: AudioContext, now: number): void {
    this.playCardboardThwack(ctx, now, 1);

    // Big cardboard crunch & pop
    const bufLen = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(300, now + 0.42);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);

    // Sparkly cascading candy chimes
    const chimes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    chimes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + 0.1 + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  /** Plays a joyful fiesta celebration loop ("¡Dale, dale, dale!" festive brass & marimba vibe) */
  startCelebrationMusic(): void {
    this.stopCelebrationMusic();
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Festive C-major fiesta melody (freq Hz, duration in beats)
    const melody: Array<[number, number]> = [
      [523.25, 0.5], [659.25, 0.5], [783.99, 0.5], [1046.5, 1.0],
      [880.0, 0.5], [783.99, 0.5], [659.25, 0.5], [783.99, 1.0],
      [698.46, 0.5], [659.25, 0.5], [587.33, 0.5], [659.25, 0.5],
      [783.99, 0.5], [880.0, 0.5], [987.77, 0.5], [1046.5, 1.5],
      [1046.5, 0.5], [987.77, 0.5], [880.0, 0.5], [783.99, 0.5],
      [880.0, 0.5], [783.99, 0.5], [659.25, 0.5], [523.25, 1.0],
    ];

    const beatSec = 0.21;
    let loopCount = 0;

    const schedulePass = () => {
      if (this.muted || !this.ctx) return;
      const start = this.ctx.currentTime + 0.05;
      let cursor = 0;

      melody.forEach(([freq, beats], idx) => {
        if (!this.ctx) return;
        const t = start + cursor * beatSec;
        const dur = beats * beatSec;

        // Bright festive horn / marimba lead
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2400, t);

        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.92);

        osc.connect(filter).connect(gain).connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + dur);

        // Bouncy bass pulse on every second note
        if (idx % 2 === 0) {
          const bass = this.ctx.createOscillator();
          const bGain = this.ctx.createGain();
          bass.type = 'triangle';
          const bassFreq = idx % 4 === 0 ? 130.81 : 196.0;
          bass.frequency.setValueAtTime(bassFreq, t);
          bGain.gain.setValueAtTime(0.14, t);
          bGain.gain.exponentialRampToValueAtTime(0.001, t + beatSec * 0.85);
          bass.connect(bGain).connect(this.ctx.destination);
          bass.start(t);
          bass.stop(t + beatSec * 0.9);
        }

        cursor += beats;
      });

      loopCount += 1;
      if (loopCount < 3) {
        this.musicTimer = window.setTimeout(schedulePass, cursor * beatSec * 1000);
      }
    };

    this.musicTimer = window.setTimeout(schedulePass, 320);
  }

  stopCelebrationMusic(): void {
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
