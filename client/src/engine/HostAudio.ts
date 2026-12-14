import type { HitOutcome } from '../../../shared/types';

export class HostAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private unlocked = false;
  private musicTimer: number | null = null;
  private bgTimer: number | null = null;
  private bgPlaying = false;
  private bgStep = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopCelebrationMusic();
      this.stopBackgroundMusic();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Gentle, warm festive patio background music (marimba + acoustic guitar waltz/cumbia groove)
   * that loops softly while waiting between turns, and stops immediately when the YouTube turn song starts.
   */
  startBackgroundMusic(): void {
    if (this.muted || this.bgPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.bgPlaying = true;
    const stepMs = 260;

    // Warm cheerful fiesta progression (C -> Am -> F -> G7) in light marimba arpeggios
    const marimbaNotes = [
      523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 783.99, 0,
      440.0, 523.25, 659.25, 523.25, 587.33, 523.25, 493.88, 0,
      349.23, 440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 0,
      392.0, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88, 0,
    ];
    const bassNotes = [
      130.81, 0, 196.0, 0, 130.81, 0, 196.0, 0,
      110.0, 0, 164.81, 0, 110.0, 0, 164.81, 0,
      174.61, 0, 130.81, 0, 174.61, 0, 130.81, 0,
      196.0, 0, 146.83, 0, 196.0, 0, 146.83, 0,
    ];

    const tick = () => {
      if (!this.bgPlaying || this.muted || !this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.bgTimer = window.setTimeout(tick, stepMs);
        return;
      }

      const now = this.ctx.currentTime + 0.02;
      const idx = this.bgStep % marimbaNotes.length;
      const mFreq = marimbaNotes[idx];
      const bFreq = bassNotes[idx];

      // Soft warm marimba melody note
      if (mFreq > 0) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(mFreq, now);

        // Subtle wooden overtone
        const overtone = this.ctx.createOscillator();
        const oGain = this.ctx.createGain();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(mFreq * 2, now);
        oGain.gain.setValueAtTime(0.014, now);
        oGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.12);
        overtone.connect(oGain).connect(this.ctx.destination);
        overtone.start(now);
        overtone.stop(now + 0.13);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.055, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
        osc.connect(gain).connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      }

      // Soft guitarrón bass pluck
      if (bFreq > 0) {
        const bass = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(bFreq, now);
        bGain.gain.setValueAtTime(0.001, now);
        bGain.gain.linearRampToValueAtTime(0.06, now + 0.015);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        bass.connect(bGain).connect(this.ctx.destination);
        bass.start(now);
        bass.stop(now + 0.38);
      }

      // Light shaker tick on offbeats
      if (idx % 2 === 1) {
        const len = Math.floor(this.ctx.sampleRate * 0.035);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = buf;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(4800, now);
        const sGain = this.ctx.createGain();
        sGain.gain.setValueAtTime(0.018, now);
        sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.035);
        noise.connect(hp).connect(sGain).connect(this.ctx.destination);
        noise.start(now);
      }

      this.bgStep += 1;
      this.bgTimer = window.setTimeout(tick, stepMs);
    };

    tick();
  }

  stopBackgroundMusic(): void {
    this.bgPlaying = false;
    if (this.bgTimer !== null) {
      window.clearTimeout(this.bgTimer);
      this.bgTimer = null;
    }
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
      this.stopBackgroundMusic();
      this.playPinataBreak(ctx, now);
      this.startCelebrationMusic();
    }
  }

  private playCardboardThwack(ctx: AudioContext, now: number, power: number): void {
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

  /** Joyful fiesta victory celebration loop when the piñata breaks */
  startCelebrationMusic(): void {
    this.stopCelebrationMusic();
    const ctx = this.ensureContext();
    if (!ctx) return;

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

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2400, t);

        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.92);

        osc.connect(filter).connect(gain).connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + dur);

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
