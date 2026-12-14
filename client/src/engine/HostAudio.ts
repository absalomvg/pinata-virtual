import type { HitOutcome } from '../../../shared/types';
import {
  renderWarmCelebrationLoop,
  renderWarmMexicanLoop,
  type RenderedStereoLoop,
} from './mexicanLoopSynth';

export class HostAudio {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private bgBus: GainNode | null = null;
  private celebrationBus: GainNode | null = null;
  private bgLoopBuffer: AudioBuffer | null = null;
  private celebrationBuffer: AudioBuffer | null = null;
  private bgSource: AudioBufferSourceNode | null = null;
  private celSource: AudioBufferSourceNode | null = null;
  private bgStopTimer: number | null = null;
  private celStopTimer: number | null = null;
  private celAutoEndTimer: number | null = null;
  private muted = false;
  private unlocked = false;
  private bgPlaying = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master speaker-protection chain:
      // masterBus -> highShelf (-9 dB @ 1.5 kHz) -> 4th-order lowpass (2.2 kHz) -> soft limiter -> destination
      const masterBus = ctx.createGain();
      masterBus.gain.value = 0.85;

      const highShelf = ctx.createBiquadFilter();
      highShelf.type = 'highshelf';
      highShelf.frequency.value = 1500;
      highShelf.gain.value = -9;

      const masterLp1 = ctx.createBiquadFilter();
      masterLp1.type = 'lowpass';
      masterLp1.frequency.value = 2200;
      masterLp1.Q.value = 0.707;

      const masterLp2 = ctx.createBiquadFilter();
      masterLp2.type = 'lowpass';
      masterLp2.frequency.value = 2200;
      masterLp2.Q.value = 0.707;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 14;
      compressor.ratio.value = 10;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      masterBus
        .connect(highShelf)
        .connect(masterLp1)
        .connect(masterLp2)
        .connect(compressor)
        .connect(ctx.destination);
      this.masterBus = masterBus;

      // Dedicated warm background music bus (fade-in/out without clicks)
      const bgBus = ctx.createGain();
      bgBus.gain.value = 0;
      bgBus.connect(masterBus);
      this.bgBus = bgBus;

      // Dedicated warm celebration music bus
      const celebrationBus = ctx.createGain();
      celebrationBus.gain.value = 0;
      celebrationBus.connect(masterBus);
      this.celebrationBus = celebrationBus;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    return this.ctx;
  }

  private toAudioBuffer(ctx: AudioContext, rendered: RenderedStereoLoop): AudioBuffer {
    const buffer = ctx.createBuffer(2, rendered.length, rendered.sampleRate);
    buffer.getChannelData(0).set(rendered.left);
    buffer.getChannelData(1).set(rendered.right);
    return buffer;
  }

  private getBgLoopBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.bgLoopBuffer) {
      const rendered = renderWarmMexicanLoop(ctx.sampleRate);
      this.bgLoopBuffer = this.toAudioBuffer(ctx, rendered);
    }
    return this.bgLoopBuffer;
  }

  private getCelebrationBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.celebrationBuffer) {
      const rendered = renderWarmCelebrationLoop(ctx.sampleRate);
      this.celebrationBuffer = this.toAudioBuffer(ctx, rendered);
    }
    return this.celebrationBuffer;
  }

  /** Creates a GainNode initialized strictly at 0 so it can never pop at 1.0 before a scheduled note */
  private createSilentGain(ctx: AudioContext): GainNode {
    const g = ctx.createGain();
    g.gain.value = 0;
    return g;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.masterBus ?? ctx.destination;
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
   * Warm, relaxed Mexican posada / mariachi background loop in F major (~115 BPM):
   * Pre-rendered into a single seamless stereo AudioBuffer (low-pass filtered at 950 Hz
   * and peak-limited) and played by one AudioBufferSourceNode — zero real-time oscillator
   * churn, zero clicks ("chasquidos"), and zero high-frequency spikes.
   */
  startBackgroundMusic(): void {
    if (this.muted || this.bgPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.bgPlaying = true;
    if (this.bgStopTimer !== null) {
      window.clearTimeout(this.bgStopTimer);
      this.bgStopTimer = null;
    }

    const bgDest = this.bgBus ?? this.getOutputNode(ctx);
    const now = ctx.currentTime;

    if (!this.bgSource) {
      const src = ctx.createBufferSource();
      src.buffer = this.getBgLoopBuffer(ctx);
      src.loop = true;
      src.connect(bgDest);
      src.start(now + 0.02);
      this.bgSource = src;
    }

    if (this.bgBus) {
      this.bgBus.gain.cancelScheduledValues(now);
      this.bgBus.gain.setValueAtTime(this.bgBus.gain.value, now);
      this.bgBus.gain.linearRampToValueAtTime(1.0, now + 0.28);
    }
  }

  stopBackgroundMusic(): void {
    this.bgPlaying = false;
    if (this.bgStopTimer !== null) {
      window.clearTimeout(this.bgStopTimer);
      this.bgStopTimer = null;
    }

    if (this.ctx && this.bgBus) {
      const now = this.ctx.currentTime;
      this.bgBus.gain.cancelScheduledValues(now);
      this.bgBus.gain.setValueAtTime(this.bgBus.gain.value, now);
      this.bgBus.gain.linearRampToValueAtTime(0, now + 0.16);
    }

    if (this.bgSource) {
      const sourceToStop = this.bgSource;
      this.bgStopTimer = window.setTimeout(() => {
        this.bgStopTimer = null;
        if (!this.bgPlaying && this.bgSource === sourceToStop) {
          try {
            sourceToStop.stop();
          } catch {
            // Already stopped
          }
          try {
            sourceToStop.disconnect();
          } catch {
            // Already disconnected
          }
          this.bgSource = null;
        }
      }, 210);
    }
  }

  playOutcome(outcome: HitOutcome, power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.01;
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
    const out = this.getOutputNode(ctx);
    const osc = ctx.createOscillator();
    const gain = this.createSilentGain(ctx);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 + power * 50, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.4 * (0.55 + power * 0.45), now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.165);
    gain.gain.linearRampToValueAtTime(0, now + 0.178);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.195);

    const bufLen = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    const attackSamples = Math.max(1, Math.floor(bufLen * 0.08));
    for (let i = 0; i < bufLen; i++) {
      const fadeIn = i < attackSamples ? i / attackSamples : 1;
      data[i] = (Math.random() * 2 - 1) * fadeIn * Math.exp(-i / (bufLen * 0.25));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.Q.setValueAtTime(1.0, now);

    const nGain = this.createSilentGain(ctx);
    nGain.gain.setValueAtTime(0, now);
    nGain.gain.linearRampToValueAtTime(0.24 * (0.5 + power * 0.5), now + 0.006);
    nGain.gain.linearRampToValueAtTime(0, now + 0.118);

    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
  }

  private playBellAccent(ctx: AudioContext, now: number): void {
    const out = this.getOutputNode(ctx);
    const partials: Array<[number, number]> = [
      [698.46, 0.11],
      [1046.5, 0.055],
      [1396.91, 0.025],
    ];
    partials.forEach(([f, amp]) => {
      const osc = ctx.createOscillator();
      const gain = this.createSilentGain(ctx);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.43);
      gain.gain.linearRampToValueAtTime(0, now + 0.46);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.49);
    });
  }

  private playWhoosh(ctx: AudioContext, now: number): void {
    const out = this.getOutputNode(ctx);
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
    filter.frequency.setValueAtTime(780, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.24);

    const gain = this.createSilentGain(ctx);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.02);
    gain.gain.linearRampToValueAtTime(0, now + 0.238);

    src.connect(filter).connect(gain).connect(out);
    src.start(now);

    const osc = ctx.createOscillator();
    const oGain = this.createSilentGain(ctx);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.22);
    oGain.gain.setValueAtTime(0, now + 0.04);
    oGain.gain.linearRampToValueAtTime(0.07, now + 0.06);
    oGain.gain.linearRampToValueAtTime(0, now + 0.235);
    osc.connect(oGain).connect(out);
    osc.start(now + 0.04);
    osc.stop(now + 0.26);
  }

  private playPinataBreak(ctx: AudioContext, now: number): void {
    const out = this.getOutputNode(ctx);
    this.playCardboardThwack(ctx, now, 1);

    const bufLen = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    const attackSamples = Math.max(1, Math.floor(bufLen * 0.04));
    for (let i = 0; i < bufLen; i++) {
      const fadeIn = i < attackSamples ? i / attackSamples : 1;
      data[i] = (Math.random() * 2 - 1) * fadeIn * Math.exp(-i / (bufLen * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.42);

    const gain = this.createSilentGain(ctx);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.01);
    gain.gain.linearRampToValueAtTime(0, now + 0.445);
    noise.connect(filter).connect(gain).connect(out);
    noise.start(now);

    const chimes = [349.23, 440.0, 523.25, 659.25, 698.46, 880.0];
    chimes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = this.createSilentGain(ctx);
      osc.type = 'sine';
      const t = now + 0.1 + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      const damp = Math.min(1, 560 / freq);
      const peak = 0.095 * (0.4 + 0.6 * damp);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.43);
      g.gain.linearRampToValueAtTime(0, t + 0.46);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.49);
    });
  }

  /** Warm pre-rendered fiesta victory celebration loop when the piñata breaks */
  startCelebrationMusic(): void {
    this.stopCelebrationMusic();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const celDest = this.celebrationBus ?? this.getOutputNode(ctx);
    const buffer = this.getCelebrationBuffer(ctx);
    const now = ctx.currentTime + 0.25;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(celDest);
    src.start(now);
    this.celSource = src;

    if (this.celebrationBus) {
      this.celebrationBus.gain.cancelScheduledValues(ctx.currentTime);
      this.celebrationBus.gain.setValueAtTime(0, ctx.currentTime);
      this.celebrationBus.gain.setValueAtTime(0, now);
      this.celebrationBus.gain.linearRampToValueAtTime(1.0, now + 0.22);
    }

    // Play cleanly for 2 full loops (~11.5s) then fade out automatically
    const playMs = Math.round(buffer.duration * 2 * 1000);
    this.celAutoEndTimer = window.setTimeout(() => {
      this.celAutoEndTimer = null;
      this.stopCelebrationMusic();
    }, playMs);
  }

  stopCelebrationMusic(): void {
    if (this.celAutoEndTimer !== null) {
      window.clearTimeout(this.celAutoEndTimer);
      this.celAutoEndTimer = null;
    }
    if (this.celStopTimer !== null) {
      window.clearTimeout(this.celStopTimer);
      this.celStopTimer = null;
    }

    if (this.ctx && this.celebrationBus) {
      const now = this.ctx.currentTime;
      this.celebrationBus.gain.cancelScheduledValues(now);
      this.celebrationBus.gain.setValueAtTime(this.celebrationBus.gain.value, now);
      this.celebrationBus.gain.linearRampToValueAtTime(0, now + 0.16);
    }

    if (this.celSource) {
      const sourceToStop = this.celSource;
      this.celSource = null;
      this.celStopTimer = window.setTimeout(() => {
        this.celStopTimer = null;
        try {
          sourceToStop.stop();
        } catch {
          // Already stopped
        }
        try {
          sourceToStop.disconnect();
        } catch {
          // Already disconnected
        }
      }, 210);
    }
  }
}
