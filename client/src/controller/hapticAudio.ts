import type { FeedbackSound, HitOutcome } from '../../../shared/types';

/**
 * Low-latency mobile feedback engine:
 * - Synthesizes loud, phone-speaker-friendly boxing bell, fiesta party horn, Latin cowbell, whoosh & turn chime via Web Audio API
 * - Triggers differentiated Android vibration patterns (graceful no-op on iOS Safari)
 */
export class MobileFeedbackEngine {
  private ctx: AudioContext | null = null;
  private outBus: AudioNode | null = null;
  private soundEnabled = true;
  private vibrateEnabled = true;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        this.ctx = ctx;

        // Soft limiter bus so sounds stay loud and punchy on phone speakers without digital clipping
        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.95;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.knee.value = 10;
        limiter.ratio.value = 8;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.12;

        masterGain.connect(limiter).connect(ctx.destination);
        this.outBus = masterGain;
      }
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getOutput(ctx: AudioContext): AudioNode {
    return this.outBus ?? ctx.destination;
  }

  setPreferences(opts: { soundEnabled?: boolean; vibrateEnabled?: boolean }): void {
    if (opts.soundEnabled !== undefined) this.soundEnabled = opts.soundEnabled;
    if (opts.vibrateEnabled !== undefined) this.vibrateEnabled = opts.vibrateEnabled;
  }

  vibrate(pattern: number | number[]): void {
    if (!this.vibrateEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on browsers that block vibration
      }
    }
  }

  /** Chime + double buzz when it becomes this player's turn */
  playTurnReady(): void {
    this.vibrate([60, 45, 90]);
    if (!this.soundEnabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    [523.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playHitFeedback(outcome: HitOutcome, sound: FeedbackSound, power: number): void {
    // 1. Tactile vibration pattern per outcome
    if (outcome === 'miss') {
      this.vibrate(25);
    } else if (outcome === 'hit') {
      this.vibrate([45, 20, 65]);
    } else if (outcome === 'critical') {
      this.vibrate([70, 25, 110]);
    } else if (outcome === 'break') {
      this.vibrate([100, 40, 100, 40, 260]);
    }

    if (!this.soundEnabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (outcome === 'miss') {
      this.synthWhoosh(ctx, now);
      return;
    }

    if (outcome === 'break') {
      this.synthBoxingBell(ctx, now, 1.0);
      this.synthBoxingBell(ctx, now + 0.18, 0.9);
      this.synthVictoryChord(ctx, now + 0.3);
      return;
    }

    const boost = outcome === 'critical' ? Math.min(1, power + 0.2) : power;
    if (sound === 'boxing_bell') {
      this.synthBoxingBell(ctx, now, boost);
    } else if (sound === 'party_horn') {
      this.synthPartyHorn(ctx, now, boost);
    } else {
      this.synthCowbell(ctx, now, boost);
    }
  }

  /** Classic metallic boxing ring bell ("DING!") */
  private synthBoxingBell(ctx: AudioContext, now: number, intensity: number): void {
    const out = this.getOutput(ctx);
    const partials = [
      { freq: 830, amp: 0.34, decay: 1.35 },
      { freq: 1682, amp: 0.24, decay: 0.95 },
      { freq: 2565, amp: 0.16, decay: 0.65 },
      { freq: 3590, amp: 0.11, decay: 0.42 },
      { freq: 4820, amp: 0.06, decay: 0.24 },
    ];
    const scale = 0.6 + intensity * 0.4;

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(p.amp * scale, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + p.decay);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }
  }

  /** Loud, bright fiesta party horn / stadium airhorn blast ("¡PAAAW!") */
  private synthPartyHorn(ctx: AudioContext, now: number, intensity: number): void {
    const out = this.getOutput(ctx);
    const scale = 0.68 + intensity * 0.32;
    const duration = 0.44 + intensity * 0.08;

    // Shared brass tone-shaping chain: phone-speaker midrange presence + smooth top roll-off
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(1650, now);
    presence.Q.setValueAtTime(1.2, now);
    presence.gain.setValueAtTime(5.5, now);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(3400, now);
    lowpass.Q.setValueAtTime(0.9, now);

    const hornBus = ctx.createGain();
    hornBus.gain.setValueAtTime(0.001, now);
    hornBus.gain.linearRampToValueAtTime(0.55 * scale, now + 0.014);
    hornBus.gain.setValueAtTime(0.52 * scale, now + duration * 0.58);
    hornBus.gain.exponentialRampToValueAtTime(0.001, now + duration);

    hornBus.connect(presence).connect(lowpass).connect(out);

    // Rich detuned fiesta major chord (D5 + F#5 + A5 + octave shimmer) with authentic horn scoop
    const voices = [
      { freq: 587.33, amp: 0.32 },
      { freq: 591.5, amp: 0.24 },
      { freq: 739.99, amp: 0.28 },
      { freq: 880.0, amp: 0.3 },
      { freq: 886.2, amp: 0.22 },
      { freq: 1174.66, amp: 0.14 },
    ];

    for (const v of voices) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(v.freq * 0.955, now);
      osc.frequency.exponentialRampToValueAtTime(v.freq, now + 0.032);
      g.gain.setValueAtTime(v.amp, now);
      osc.connect(g).connect(hornBus);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    // Crisp brass attack burst so the hit feels instantaneous
    const burstLen = Math.floor(ctx.sampleRate * 0.032);
    const burstBuf = ctx.createBuffer(1, burstLen, ctx.sampleRate);
    const data = burstBuf.getChannelData(0);
    for (let i = 0; i < burstLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (burstLen * 0.35));
    }
    const burst = ctx.createBufferSource();
    burst.buffer = burstBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, now);
    bp.Q.setValueAtTime(1.4, now);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.28 * scale, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    burst.connect(bp).connect(bg).connect(out);
    burst.start(now);
  }

  /** Punchy, unmistakable Latin fiesta cowbell ("¡KLANK!") tuned for phone speakers */
  private synthCowbell(ctx: AudioContext, now: number, intensity: number): void {
    const out = this.getOutput(ctx);
    const scale = 0.68 + intensity * 0.32;
    const decay = 0.42 + intensity * 0.12;

    // Classic dual-square inharmonic metallic cowbell core (562 Hz + 845 Hz)
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1180, now);
    bp.Q.setValueAtTime(1.15, now);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(480, now);

    const bellEnv = ctx.createGain();
    bellEnv.gain.setValueAtTime(0.001, now);
    bellEnv.gain.linearRampToValueAtTime(0.65 * scale, now + 0.003);
    bellEnv.gain.exponentialRampToValueAtTime(0.24 * scale, now + 0.09);
    bellEnv.gain.exponentialRampToValueAtTime(0.001, now + decay);

    bellEnv.connect(bp).connect(out);
    bellEnv.connect(hp).connect(out);

    const corePartials: Array<{ freq: number; type: OscillatorType; amp: number }> = [
      { freq: 562, type: 'square', amp: 0.44 },
      { freq: 845, type: 'square', amp: 0.4 },
      { freq: 1690, type: 'triangle', amp: 0.24 },
      { freq: 2535, type: 'sine', amp: 0.16 },
    ];

    for (const p of corePartials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq, now);
      g.gain.setValueAtTime(p.amp, now);
      osc.connect(g).connect(bellEnv);
      osc.start(now);
      osc.stop(now + decay + 0.03);
    }

    // Hard stick-on-metal strike transient
    const clickLen = Math.floor(ctx.sampleRate * 0.02);
    const clickBuf = ctx.createBuffer(1, clickLen, ctx.sampleRate);
    const data = clickBuf.getChannelData(0);
    for (let i = 0; i < clickLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (clickLen * 0.28));
    }
    const click = ctx.createBufferSource();
    click.buffer = clickBuf;
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = 'bandpass';
    clickFilter.frequency.setValueAtTime(2500, now);
    clickFilter.Q.setValueAtTime(1.2, now);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.36 * scale, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
    click.connect(clickFilter).connect(clickGain).connect(out);
    click.start(now);
  }

  private synthWhoosh(ctx: AudioContext, now: number): void {
    const len = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(800, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  private synthVictoryChord(ctx: AudioContext, now: number): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }
}
