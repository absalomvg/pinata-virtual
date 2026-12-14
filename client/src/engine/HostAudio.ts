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
   * Festive Mexican posada / mariachi background loop in G major:
   * - Harmonized mariachi trumpets playing in parallel thirds with gentle vibrato
   * - Alternating guitarrón bass (root -> fifth)
   * - Vihuela offbeat chord strums + soft maraca pulse
   * Automatically stops when the YouTube turn song starts and resumes between turns.
   */
  startBackgroundMusic(): void {
    if (this.muted || this.bgPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.bgPlaying = true;
    const stepMs = 195; // Lively ~154 BPM festive posada/son groove

    // Melody in G major harmonized in Mexican thirds: [leadHz, harmonyThirdHz] (0 = rest)
    const brassPhrase: Array<[number, number]> = [
      // Phrase 1 (G major — bright mariachi fanfare pickup)
      [392.0, 329.63], [493.88, 392.0], [587.33, 493.88], [587.33, 493.88],
      [659.25, 523.25], [587.33, 493.88], [493.88, 392.0], [0, 0],
      // Phrase 2 (D7 — lively turn)
      [587.33, 440.0], [659.25, 523.25], [739.99, 587.33], [659.25, 523.25],
      [587.33, 440.0], [523.25, 440.0], [440.0, 369.99], [0, 0],
      // Phrase 3 (C -> G — joyful posada lift)
      [523.25, 392.0], [659.25, 523.25], [783.99, 659.25], [783.99, 659.25],
      [659.25, 523.25], [587.33, 493.88], [493.88, 392.0], [0, 0],
      // Phrase 4 (D7 -> G — classic mariachi resolution!)
      [440.0, 369.99], [493.88, 392.0], [523.25, 440.0], [587.33, 440.0],
      [659.25, 523.25], [739.99, 587.33], [783.99, 587.33], [0, 0],
    ];

    // Guitarrón bass roots (G2=98, D2=73.42, A2=110, C2=65.41, D3=146.83)
    const guitarron: number[] = [
      98.0, 0, 146.83, 0, 98.0, 0, 146.83, 0,
      146.83, 0, 110.0, 0, 146.83, 0, 110.0, 0,
      130.81, 0, 98.0, 0, 98.0, 0, 146.83, 0,
      146.83, 0, 110.0, 0, 98.0, 0, 98.0, 0,
    ];

    // Vihuela strum chords on offbeats (steps 1, 3, 5, 7)
    const chordG = [196.0, 246.94, 293.66, 392.0];
    const chordD7 = [146.83, 220.0, 261.63, 369.99];
    const chordC = [130.81, 196.0, 261.63, 329.63];

    const getChord = (idx: number): number[] => {
      if (idx < 8) return chordG;
      if (idx < 16) return chordD7;
      if (idx < 20) return chordC;
      if (idx < 24) return chordG;
      if (idx < 28) return chordD7;
      return chordG;
    };

    const tick = () => {
      if (!this.bgPlaying || this.muted || !this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.bgTimer = window.setTimeout(tick, stepMs);
        return;
      }

      const now = this.ctx.currentTime + 0.02;
      const idx = this.bgStep % brassPhrase.length;
      const [lead, third] = brassPhrase[idx];
      const bassHz = guitarron[idx];

      // 1. Warm mariachi twin trumpets in parallel thirds
      if (lead > 0) {
        const voices = [
          { freq: lead, vol: 0.036 },
          { freq: third, vol: 0.024 },
        ];
        for (const v of voices) {
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();
          const lfo = this.ctx.createOscillator();
          const lfoGain = this.ctx.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(v.freq, now);

          // Gentle brass vibrato
          lfo.frequency.setValueAtTime(5.6, now);
          lfoGain.gain.setValueAtTime(v.freq * 0.009, now);
          lfo.connect(lfoGain).connect(osc.frequency);

          // Warm muted-trumpet lowpass envelope
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1100, now);
          filter.frequency.linearRampToValueAtTime(2150, now + 0.04);
          filter.frequency.exponentialRampToValueAtTime(1250, now + 0.18);
          filter.Q.setValueAtTime(1.4, now);

          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(v.vol, now + 0.022);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.185);

          osc.connect(filter).connect(gain).connect(this.ctx.destination);
          osc.start(now);
          lfo.start(now);
          osc.stop(now + 0.195);
          lfo.stop(now + 0.195);
        }
      }

      // 2. Guitarrón acoustic bass pluck (warm deep body)
      if (bassHz > 0) {
        const bass = this.ctx.createOscillator();
        const bFilter = this.ctx.createBiquadFilter();
        const bGain = this.ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(bassHz, now);
        bFilter.type = 'lowpass';
        bFilter.frequency.setValueAtTime(380, now);

        bGain.gain.setValueAtTime(0.001, now);
        bGain.gain.linearRampToValueAtTime(0.095, now + 0.012);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        bass.connect(bFilter).connect(bGain).connect(this.ctx.destination);
        bass.start(now);
        bass.stop(now + 0.32);
      }

      // 3. Vihuela strummed chord on the upbeat (classic Mexican "chac!")
      if (idx % 2 === 1) {
        const chord = getChord(idx);
        chord.forEach((f, sIdx) => {
          if (!this.ctx) return;
          const t = now + sIdx * 0.008;
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, t);
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1400, t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.022, t + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.095);
          osc.connect(filter).connect(g).connect(this.ctx.destination);
          osc.start(t);
          osc.stop(t + 0.105);
        });
      }

      // 4. Crisp fiesta maraca / güiro shake
      const len = Math.floor(this.ctx.sampleRate * 0.032);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(5200, now);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(idx % 2 === 1 ? 0.022 : 0.01, now);
      sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
      noise.connect(hp).connect(sGain).connect(this.ctx.destination);
      noise.start(now);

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
