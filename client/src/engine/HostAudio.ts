import type { HitOutcome } from '../../../shared/types';
import {
  renderWarmCelebrationLoop,
  renderWarmMexicanLoop,
  type RenderedStereoLoop,
} from './mexicanLoopSynth';
import {
  renderFahSfx,
  renderKidsYaySfx,
  renderOofSfx,
  renderPunchSfx,
} from './pinataSfxSynth';

export type BgMusicMode = 'midi' | 'playlist';

export interface BgPlaylistTrack {
  id: string;
  title: string;
  url: string;
}

export const BG_PLAYLIST_TRACKS: BgPlaylistTrack[] = [
  { id: 'burrito', title: 'Mi Burrito Sabanero', url: '/music/burrito-fondo.mp3' },
  { id: 'feliznavidad', title: 'Feliz Navidad', url: '/music/feliznavidad.mp3' },
  { id: 'alliwant', title: 'All I Want for Christmas', url: '/music/alliwant.mp3' },
  { id: 'unanomas', title: 'Un Año Más', url: '/music/un-ano-mas.mp3' },
];

export class HostAudio {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgBus: GainNode | null = null;
  private celebrationBus: GainNode | null = null;
  private bgLoopBuffer: AudioBuffer | null = null;
  private celebrationBuffer: AudioBuffer | null = null;
  private punchBuffers: Array<AudioBuffer | null> = [null, null, null, null, null];
  private punchFallbackBuffer: AudioBuffer | null = null;
  private oofBuffer: AudioBuffer | null = null;
  private fahBuffer: AudioBuffer | null = null;
  private kidsYayBuffer: AudioBuffer | null = null;
  private silbatoBuffer: AudioBuffer | null = null;
  private roundIntroWhistleTimer: number | null = null;
  private roundIntroWhistleSource: AudioBufferSourceNode | null = null;
  private lastPunchAt = 0;
  private nextVocalAllowedAt = 0;
  private hitsUntilNextVocal = 1;
  private lastPunchIdx = -1;
  private hitVocalIndex = 0;
  private critVocalIndex = 0;
  private sfxPreloadStarted = false;
  private bgSource: AudioBufferSourceNode | null = null;
  private bgMusicMode: BgMusicMode = 'playlist';
  private playlistAudio: HTMLAudioElement | null = null;
  private playlistLoadedUrl = '';
  private currentTrackIndex = 0;
  private trackChangeCb: ((index: number) => void) | null = null;
  private roundIntroAudio: HTMLAudioElement | null = null;
  private turnSongAudio: HTMLAudioElement | null = null;
  private turnSongMuted = false;
  private turnSongPollTimer: number | null = null;
  private turnSongOnEnded: (() => void) | null = null;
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

      // Dedicated crisp SFX bus (9 kHz lowpass) -> shared limiter so real MP3s & vocal formants stay bright
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.muted ? 0 : 0.95;
      const sfxLp = ctx.createBiquadFilter();
      sfxLp.type = 'lowpass';
      sfxLp.frequency.value = 9000;
      sfxLp.Q.value = 0.707;
      sfxBus.connect(sfxLp).connect(compressor);
      this.sfxBus = sfxBus;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    this.preloadMp3Sfx(this.ctx);
    return this.ctx;
  }

  private async loadMp3Buffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) return null;
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength === 0) return null;
      return await ctx.decodeAudioData(arrayBuf);
    } catch {
      return null;
    }
  }

  private preloadMp3Sfx(ctx: AudioContext): void {
    if (this.sfxPreloadStarted) return;
    this.sfxPreloadStarted = true;
    const slots: Array<{ url: string; apply: (buf: AudioBuffer) => void }> = [
      { url: '/sfx/punch1.mp3', apply: (b) => { this.punchBuffers[0] = b; } },
      { url: '/sfx/punch2.mp3', apply: (b) => { this.punchBuffers[1] = b; } },
      { url: '/sfx/punch3.mp3', apply: (b) => { this.punchBuffers[2] = b; } },
      { url: '/sfx/punch5.mp3', apply: (b) => { this.punchBuffers[3] = b; } },
      { url: '/sfx/punch6.mp3', apply: (b) => { this.punchBuffers[4] = b; } },
      { url: '/sfx/oof.mp3', apply: (b) => { this.oofBuffer = b; } },
      { url: '/sfx/fah.mp3', apply: (b) => { this.fahBuffer = b; } },
      { url: '/sfx/kids-yay.mp3', apply: (b) => { this.kidsYayBuffer = b; } },
      { url: '/sfx/silbato-intro.mp3', apply: (b) => { this.silbatoBuffer = b; } },
    ];
    for (const slot of slots) {
      void this.loadMp3Buffer(ctx, slot.url).then((buf) => {
        if (buf && this.ctx === ctx) {
          slot.apply(buf);
        }
      });
    }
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

  private getPunchBuffer(ctx: AudioContext): AudioBuffer {
    const loaded: number[] = [];
    for (let i = 0; i < this.punchBuffers.length; i++) {
      if (this.punchBuffers[i]) loaded.push(i);
    }
    if (loaded.length > 0) {
      const candidates =
        loaded.length > 1 ? loaded.filter((idx) => idx !== this.lastPunchIdx) : loaded;
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      this.lastPunchIdx = chosen;
      return this.punchBuffers[chosen]!;
    }
    // Lazy synth fallback only if none of the MP3s are decoded yet / failed to fetch
    if (!this.punchFallbackBuffer) {
      this.punchFallbackBuffer = this.toAudioBuffer(ctx, renderPunchSfx(ctx.sampleRate));
    }
    return this.punchFallbackBuffer;
  }

  private getOofBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.oofBuffer) {
      this.oofBuffer = this.toAudioBuffer(ctx, renderOofSfx(ctx.sampleRate));
    }
    return this.oofBuffer;
  }

  private getFahBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.fahBuffer) {
      this.fahBuffer = this.toAudioBuffer(ctx, renderFahSfx(ctx.sampleRate));
    }
    return this.fahBuffer;
  }

  private getKidsYayBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.kidsYayBuffer) {
      this.kidsYayBuffer = this.toAudioBuffer(ctx, renderKidsYaySfx(ctx.sampleRate));
    }
    return this.kidsYayBuffer;
  }

  private playSfxBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    startTime: number,
    gainValue: number,
    playbackRate = 1.0,
  ): void {
    const dest = this.sfxBus ?? ctx.destination;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    const g = this.createSilentGain(ctx);
    g.gain.setValueAtTime(gainValue, startTime);
    src.connect(g).connect(dest);
    src.start(startTime);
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
    if (this.ctx && this.sfxBus) {
      const now = this.ctx.currentTime;
      this.sfxBus.gain.cancelScheduledValues(now);
      this.sfxBus.gain.setValueAtTime(this.sfxBus.gain.value, now);
      this.sfxBus.gain.linearRampToValueAtTime(muted ? 0 : 0.95, now + 0.04);
    }
    if (muted) {
      this.stopCelebrationMusic();
      this.stopBackgroundMusic();
      this.stopRoundIntro();
      if (this.turnSongAudio) {
        this.turnSongAudio.muted = true;
      }
    } else if (this.turnSongAudio) {
      this.turnSongAudio.muted = this.turnSongMuted;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensurePlaylistAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.playlistAudio) {
      const el = new Audio();
      el.preload = 'none';
      el.volume = 0.30;
      el.addEventListener('ended', () => {
        this.currentTrackIndex = (this.currentTrackIndex + 1) % BG_PLAYLIST_TRACKS.length;
        this.trackChangeCb?.(this.currentTrackIndex);
        if (this.bgPlaying && !this.muted && this.bgMusicMode === 'playlist') {
          this.playCurrentPlaylistTrack(true);
        }
      });
      this.playlistAudio = el;
    }
    return this.playlistAudio;
  }

  private playCurrentPlaylistTrack(restart: boolean): void {
    const el = this.ensurePlaylistAudio();
    if (!el) return;
    const track = BG_PLAYLIST_TRACKS[this.currentTrackIndex] ?? BG_PLAYLIST_TRACKS[0];
    if (this.playlistLoadedUrl !== track.url) {
      el.src = track.url;
      this.playlistLoadedUrl = track.url;
      el.currentTime = 0;
    } else if (restart) {
      el.currentTime = 0;
    }
    el.volume = 0.30;
    el.play().catch(() => {
      // Ignore autoplay rejections until next user gesture
    });
  }

  private pausePlaylistAudio(): void {
    if (this.playlistAudio) {
      this.playlistAudio.pause();
    }
  }

  private stopMidiLoop(immediate = false): void {
    if (this.bgStopTimer !== null) {
      window.clearTimeout(this.bgStopTimer);
      this.bgStopTimer = null;
    }

    if (this.ctx && this.bgBus) {
      const now = this.ctx.currentTime;
      this.bgBus.gain.cancelScheduledValues(now);
      if (immediate) {
        this.bgBus.gain.setValueAtTime(0, now);
      } else {
        this.bgBus.gain.setValueAtTime(this.bgBus.gain.value, now);
        this.bgBus.gain.linearRampToValueAtTime(0, now + 0.16);
      }
    }

    if (this.bgSource) {
      const sourceToStop = this.bgSource;
      if (immediate) {
        this.bgSource = null;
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
      } else {
        this.bgStopTimer = window.setTimeout(() => {
          this.bgStopTimer = null;
          if ((!this.bgPlaying || this.bgMusicMode !== 'midi') && this.bgSource === sourceToStop) {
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
  }

  setBgMusicMode(mode: BgMusicMode): void {
    const changed = this.bgMusicMode !== mode;
    const wasPlaying = this.bgPlaying;
    this.bgMusicMode = mode;

    // Always enforce strict mutual exclusion even when paused
    if (mode === 'playlist') {
      this.stopMidiLoop(true);
      if (changed && wasPlaying && !this.muted) {
        this.playCurrentPlaylistTrack(false);
      }
    } else {
      this.pausePlaylistAudio();
      if (changed && wasPlaying && !this.muted) {
        this.startMidiLoop();
      }
    }
  }

  getBgMusicMode(): BgMusicMode {
    return this.bgMusicMode;
  }

  selectPlaylistTrack(index: number): void {
    const safeIdx = ((index % BG_PLAYLIST_TRACKS.length) + BG_PLAYLIST_TRACKS.length) % BG_PLAYLIST_TRACKS.length;
    this.currentTrackIndex = safeIdx;
    this.trackChangeCb?.(safeIdx);
    this.playlistLoadedUrl = '';
    if (this.bgPlaying && !this.muted && this.bgMusicMode === 'playlist') {
      this.playCurrentPlaylistTrack(true);
    }
  }

  nextPlaylistTrack(): void {
    this.selectPlaylistTrack(this.currentTrackIndex + 1);
  }

  getCurrentTrackIndex(): number {
    return this.currentTrackIndex;
  }

  onTrackChange(cb: ((index: number) => void) | null): void {
    this.trackChangeCb = cb;
  }

  private startMidiLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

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

  /**
   * Starts ambient background music in the selected mode:
   * - 'playlist': consecutive loop of the 4 festive MP3 tracks (Burrito -> Feliz Navidad -> All I Want -> Un Año Más)
   * - 'midi': warm pre-rendered Mexican posada / mariachi stereo AudioBuffer loop
   */
  startBackgroundMusic(): void {
    if (this.muted || this.bgPlaying) return;
    this.ensureContext();
    if (this.celSource) {
      this.stopCelebrationMusic();
    }
    this.bgPlaying = true;
    if (this.bgMusicMode === 'playlist') {
      this.stopMidiLoop(true);
      this.playCurrentPlaylistTrack(false);
    } else {
      this.pausePlaylistAudio();
      this.startMidiLoop();
    }
  }

  stopBackgroundMusic(): void {
    this.bgPlaying = false;
    this.pausePlaylistAudio();
    this.stopMidiLoop();
  }

  /**
   * Plays the trimmed 16s Toro Mambo round intro clip (/sfx/toro-mambo-intro.mp3)
   * and triggers the whistle (/sfx/silbato-intro.mp3, 1s clip) in the final 2s before Turn 1 starts.
   */
  playRoundIntro(endsAt?: number): void {
    if (this.muted) return;
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    const ctx = this.ensureContext();
    this.stopBackgroundMusic();
    this.stopLocalTurnSong();
    this.stopRoundIntro();

    if (!this.roundIntroAudio) {
      const el = new Audio('/sfx/toro-mambo-intro.mp3');
      el.preload = 'auto';
      el.volume = 0.78;
      this.roundIntroAudio = el;
    }
    this.roundIntroAudio.muted = this.muted;
    this.roundIntroAudio.volume = 0.78;
    try {
      this.roundIntroAudio.currentTime = 0;
    } catch {
      // ignore if not seekable yet
    }
    this.roundIntroAudio.play().catch(() => {
      // Ignore autoplay rejection until next user gesture
    });

    const remainingMs =
      typeof endsAt === 'number' && Number.isFinite(endsAt)
        ? Math.max(0, endsAt - Date.now())
        : 16_000;
    const whistleDelayMs = Math.max(0, remainingMs - 1500);

    this.roundIntroWhistleTimer = window.setTimeout(() => {
      this.roundIntroWhistleTimer = null;
      if (this.muted) return;
      if (this.roundIntroAudio) {
        this.roundIntroAudio.volume = 0.25;
      }
      if (ctx && this.silbatoBuffer) {
        const dest = this.sfxBus ?? ctx.destination;
        const src = ctx.createBufferSource();
        src.buffer = this.silbatoBuffer;
        const g = this.createSilentGain(ctx);
        const now = ctx.currentTime;
        g.gain.setValueAtTime(0.90, now);
        src.connect(g).connect(dest);
        src.onended = () => {
          if (this.roundIntroWhistleSource === src) {
            this.roundIntroWhistleSource = null;
          }
          try {
            src.disconnect();
            g.disconnect();
          } catch {
            // ignore
          }
        };
        this.roundIntroWhistleSource = src;
        src.start(now);
      }
    }, whistleDelayMs);
  }

  stopRoundIntro(): void {
    if (this.roundIntroWhistleTimer !== null) {
      window.clearTimeout(this.roundIntroWhistleTimer);
      this.roundIntroWhistleTimer = null;
    }
    if (this.roundIntroWhistleSource) {
      const src = this.roundIntroWhistleSource;
      this.roundIntroWhistleSource = null;
      try {
        src.stop();
      } catch {
        // already stopped
      }
      try {
        src.disconnect();
      } catch {
        // already disconnected
      }
    }
    if (!this.roundIntroAudio) return;
    this.roundIntroAudio.pause();
    this.roundIntroAudio.volume = 0.78;
    try {
      this.roundIntroAudio.currentTime = 0;
    } catch {
      // ignore
    }
  }

  /** Plays the local "¡Dale, dale, dale!" turn track (/music/dale-pinata.mp3, ~24.04s) */
  playLocalTurnSong(callbacks?: {
    onProgress?: (currentSec: number, durationSec: number) => void;
    onEnded?: () => void;
  }): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    this.ensureContext();
    this.stopBackgroundMusic();
    this.stopRoundIntro();
    this.stopLocalTurnSong();

    if (!this.turnSongAudio) {
      const el = new Audio('/music/dale-pinata.mp3');
      el.preload = 'auto';
      el.volume = 0.85;
      el.addEventListener('ended', () => {
        if (this.turnSongPollTimer !== null) {
          window.clearInterval(this.turnSongPollTimer);
          this.turnSongPollTimer = null;
        }
        const cb = this.turnSongOnEnded;
        this.turnSongOnEnded = null;
        cb?.();
      });
      this.turnSongAudio = el;
    }

    const el = this.turnSongAudio;
    el.muted = this.muted || this.turnSongMuted;
    el.volume = 0.85;
    this.turnSongOnEnded = callbacks?.onEnded ?? null;

    try {
      el.currentTime = 0;
    } catch {
      // ignore if not seekable yet
    }

    if (callbacks?.onProgress) {
      const report = callbacks.onProgress;
      report(0, el.duration && Number.isFinite(el.duration) ? el.duration : 24.04);
      this.turnSongPollTimer = window.setInterval(() => {
        const dur = el.duration && Number.isFinite(el.duration) && el.duration > 3 ? el.duration : 24.04;
        report(el.currentTime || 0, dur);
      }, 100);
    }

    el.play().catch(() => {
      // Ignore autoplay rejection until next user gesture
    });
  }

  stopLocalTurnSong(): void {
    if (this.turnSongPollTimer !== null) {
      window.clearInterval(this.turnSongPollTimer);
      this.turnSongPollTimer = null;
    }
    this.turnSongOnEnded = null;
    if (!this.turnSongAudio) return;
    this.turnSongAudio.pause();
    try {
      this.turnSongAudio.currentTime = 0;
    } catch {
      // ignore
    }
  }

  setLocalTurnSongMuted(muted: boolean): void {
    this.turnSongMuted = muted;
    if (this.turnSongAudio) {
      this.turnSongAudio.muted = this.muted || muted;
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
      if (now - this.lastPunchAt >= 0.09) {
        this.lastPunchAt = now;
        const rate = 0.94 + Math.random() * 0.14;
        this.playSfxBuffer(ctx, this.getPunchBuffer(ctx), now, 0.68 + power * 0.20, rate);
      }
      if (now >= this.nextVocalAllowedAt) {
        this.hitsUntilNextVocal -= 1;
        if (this.hitsUntilNextVocal <= 0) {
          const useFah = this.hitVocalIndex % 3 === 2;
          this.hitVocalIndex += 1;
          this.hitsUntilNextVocal = 2 + Math.floor(Math.random() * 2);
          this.nextVocalAllowedAt = now + (useFah ? 3.2 : 2.2);
          const buf = useFah ? this.getFahBuffer(ctx) : this.getOofBuffer(ctx);
          const rate = useFah ? 0.97 + Math.random() * 0.06 : 0.95 + Math.random() * 0.10;
          this.playSfxBuffer(ctx, buf, now + 0.08, useFah ? 0.84 : 0.90, rate);
        }
      }
      return;
    }

    if (outcome === 'critical') {
      this.playCardboardThwack(ctx, now, Math.min(1, power + 0.25));
      this.playBellAccent(ctx, now + 0.03);
      if (now - this.lastPunchAt >= 0.06) {
        this.lastPunchAt = now;
        this.playSfxBuffer(ctx, this.getPunchBuffer(ctx), now, 0.95, 0.95 + Math.random() * 0.09);
      }
      if (now >= this.nextVocalAllowedAt) {
        const useFah = this.critVocalIndex % 2 === 0;
        this.critVocalIndex += 1;
        this.hitsUntilNextVocal = 2 + Math.floor(Math.random() * 2);
        this.nextVocalAllowedAt = now + (useFah ? 3.2 : 2.2);
        const buf = useFah ? this.getFahBuffer(ctx) : this.getOofBuffer(ctx);
        this.playSfxBuffer(ctx, buf, now + 0.08, 0.96, useFah ? 1.0 : 0.98);
      }
      return;
    }

    if (outcome === 'break') {
      this.stopBackgroundMusic();
      this.playPinataBreak(ctx, now);
      this.playSfxBuffer(ctx, this.getKidsYayBuffer(ctx), now + 0.14, 0.96, 1.0);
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
    this.stopRoundIntro();
    this.stopLocalTurnSong();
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
