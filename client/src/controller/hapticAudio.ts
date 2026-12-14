import type { FeedbackSound, HitOutcome } from '../../../shared/types';

/**
 * Low-latency mobile feedback engine:
 * - Synthesizes crisp boxing bell, wooden stick whack, cartoon bonk, whoosh & turn chime via Web Audio API
 * - Triggers differentiated Android vibration patterns (graceful no-op on iOS Safari)
 */
export class MobileFeedbackEngine {
  private ctx: AudioContext | null = null;
  private soundEnabled = true;
  private vibrateEnabled = true;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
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
    } else if (sound === 'wood_whack') {
      this.synthWoodWhack(ctx, now, boost);
    } else {
      this.synthCartoonBonk(ctx, now, boost);
    }
  }

  /** Classic metallic boxing ring bell ("DING!") */
  private synthBoxingBell(ctx: AudioContext, now: number, intensity: number): void {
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
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }
  }

  private synthWoodWhack(ctx: AudioContext, now: number, intensity: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220 + intensity * 60, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.12);
    g.gain.setValueAtTime(0.45 * (0.6 + intensity * 0.4), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private synthCartoonBonk(ctx: AudioContext, now: number, intensity: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(540 + intensity * 140, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.26);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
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
