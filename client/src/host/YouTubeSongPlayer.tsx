import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Music2 } from 'lucide-react';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement,
        options: {
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED: -1;
        ENDED: 0;
        PLAYING: 1;
        PAUSED: 2;
        BUFFERING: 3;
        CUED: 5;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  loadVideoById(videoId: string): void;
  cueVideoById(videoId: string): void;
  getDuration(): number;
  getCurrentTime(): number;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  destroy(): void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = url.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const pathMatch = url.pathname.match(/\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
    if (pathMatch) return pathMatch[1];
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

export interface YouTubeSongPlayerHandle {
  playFromStart: () => number | null;
  stop: () => void;
  getDuration: () => number | null;
}

interface YouTubeSongPlayerProps {
  videoId: string;
  active: boolean;
  muted: boolean;
  onDurationKnown?: (durationSec: number) => void;
  onProgress?: (currentSec: number, durationSec: number) => void;
  onSongEnded?: () => void;
}

export const YouTubeSongPlayer = forwardRef<YouTubeSongPlayerHandle, YouTubeSongPlayerProps>(
  ({ videoId, active, muted, onDurationKnown, onProgress, onSongEnded }, ref) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const [ready, setReady] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const callbacksRef = useRef({ onDurationKnown, onProgress, onSongEnded });
    callbacksRef.current = { onDurationKnown, onProgress, onSongEnded };

    const activeRef = useRef(active);
    activeRef.current = active;
    const mutedRef = useRef(muted);
    mutedRef.current = muted;
    const readyRef = useRef(false);
    // True only between an explicit playFromStart() call and stop()/ENDED/active->false
    const intendedPlayingRef = useRef(false);
    const wasActiveRef = useRef(active);
    const loadedVideoIdRef = useRef(videoId);
    const lastKnownDurationRef = useRef<number | null>(null);

    // Mount YT.Player once
    useEffect(() => {
      let cancelled = false;

      void loadYouTubeIframeApi().then(() => {
        if (cancelled || !mountRef.current || !window.YT?.Player) return;

        const targetEl = document.createElement('div');
        mountRef.current.innerHTML = '';
        mountRef.current.appendChild(targetEl);

        playerRef.current = new window.YT.Player(targetEl, {
          videoId: loadedVideoIdRef.current,
          width: 224,
          height: 126,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              readyRef.current = true;
              setReady(true);
              setErrorMsg(null);
              ev.target.setVolume(90);
              const dur = ev.target.getDuration();
              if (dur > 3) {
                lastKnownDurationRef.current = dur;
                callbacksRef.current.onDurationKnown?.(dur);
              }
              if (intendedPlayingRef.current) {
                if (mutedRef.current) ev.target.mute();
                else ev.target.unMute();
                ev.target.seekTo(0, true);
                ev.target.playVideo();
              } else {
                // Stay strictly silent & unstarted until playFromStart() is called
                ev.target.mute();
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              if (ev.data === 1 || ev.data === 3) {
                // Guard: never allow YouTube to play or buffer when no turn has been started
                if (!activeRef.current && !intendedPlayingRef.current) {
                  try {
                    ev.target.mute();
                    ev.target.pauseVideo();
                  } catch {
                    // ignore
                  }
                  setIsPlaying(false);
                  return;
                }
              }
              if (ev.data === 1) {
                // PLAYING
                if (mutedRef.current) ev.target.mute();
                else ev.target.unMute();
                setIsPlaying(true);
                setErrorMsg(null);
                const dur = ev.target.getDuration();
                if (dur > 3) {
                  lastKnownDurationRef.current = dur;
                  callbacksRef.current.onDurationKnown?.(dur);
                }
              } else if (ev.data === 2 || ev.data === 5) {
                // PAUSED / CUED
                setIsPlaying(false);
              } else if (ev.data === 0) {
                // ENDED
                intendedPlayingRef.current = false;
                setIsPlaying(false);
                if (activeRef.current) {
                  callbacksRef.current.onSongEnded?.();
                }
              }
            },
            onError: () => {
              if (cancelled) return;
              intendedPlayingRef.current = false;
              setIsPlaying(false);
              setErrorMsg('No se pudo cargar el video de YouTube.');
            },
          },
        });
      });

      return () => {
        cancelled = true;
        readyRef.current = false;
        intendedPlayingRef.current = false;
        try {
          playerRef.current?.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      };
    }, []);

    // Cue new video when videoId changes (never auto-plays)
    useEffect(() => {
      if (!ready || !playerRef.current) return;
      if (videoId === loadedVideoIdRef.current) return;
      loadedVideoIdRef.current = videoId;
      lastKnownDurationRef.current = null;
      try {
        playerRef.current.cueVideoById(videoId);
        if (!activeRef.current && !intendedPlayingRef.current) {
          playerRef.current.mute();
        }
        setErrorMsg(null);
      } catch {
        // ignore
      }
    }, [videoId, ready]);

    // Sync mute (keep muted whenever inactive so stray audio can never leak)
    useEffect(() => {
      if (!ready || !playerRef.current) return;
      try {
        const shouldMute = muted || (!active && !intendedPlayingRef.current);
        if (shouldMute) playerRef.current.mute();
        else playerRef.current.unMute();
      } catch {
        // ignore
      }
    }, [muted, active, ready]);

    // Stop playback ONLY when active transitions from true -> false (never on initial mount,
    // and never call seekTo(0, true) when stopping because YouTube IFrame API auto-plays on seekTo!)
    useEffect(() => {
      const wasActive = wasActiveRef.current;
      wasActiveRef.current = active;

      if (wasActive && !active) {
        intendedPlayingRef.current = false;
        setIsPlaying(false);
        if (ready && playerRef.current) {
          try {
            playerRef.current.pauseVideo();
            playerRef.current.mute();
          } catch {
            // ignore
          }
        }
      }
    }, [active, ready]);

    // Poll progress smoothly while playing
    useEffect(() => {
      if (!active || !isPlaying) return;
      const id = window.setInterval(() => {
        const p = playerRef.current;
        if (!p) return;
        try {
          const cur = p.getCurrentTime();
          const dur = p.getDuration();
          if (dur > 3) {
            callbacksRef.current.onProgress?.(cur, dur);
          }
        } catch {
          // ignore
        }
      }, 250);
      return () => window.clearInterval(id);
    }, [active, isPlaying]);

    useImperativeHandle(
      ref,
      () => ({
        playFromStart: () => {
          intendedPlayingRef.current = true;
          const p = playerRef.current;
          if (!p || !readyRef.current) return lastKnownDurationRef.current;
          try {
            if (mutedRef.current) p.mute();
            else p.unMute();
            p.setVolume(90);
            p.seekTo(0, true);
            p.playVideo();
            const dur = p.getDuration();
            if (dur > 3) {
              lastKnownDurationRef.current = dur;
              return dur;
            }
            return lastKnownDurationRef.current;
          } catch {
            return lastKnownDurationRef.current;
          }
        },
        stop: () => {
          intendedPlayingRef.current = false;
          setIsPlaying(false);
          const p = playerRef.current;
          if (!p || !readyRef.current) return;
          try {
            // Never call seekTo(0, true) on stop — YouTube's seekTo starts playback!
            p.pauseVideo();
            p.mute();
          } catch {
            // ignore
          }
        },
        getDuration: () => {
          const dur = playerRef.current?.getDuration() ?? 0;
          if (dur > 3) {
            lastKnownDurationRef.current = dur;
            return dur;
          }
          return lastKnownDurationRef.current;
        },
      }),
      [],
    );

    return (
      <div
        className={`fixed top-20 left-4 z-20 rounded-[8px] bg-[#FBF7EE] border-[2.5px] border-[#261A16] transition-all duration-300 overflow-hidden shadow-[0_8px_18px_rgba(38,26,22,0.35)] ${
          active
            ? 'opacity-100 scale-100 pointer-events-auto'
            : 'opacity-0 scale-90 pointer-events-none'
        }`}
      >
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[#E5A91A] border-b-2 border-[#261A16] text-[11px] font-extrabold text-[#261A16]">
          <span className="inline-flex items-center gap-1.5">
            <Music2 className={`w-3.5 h-3.5 ${isPlaying ? 'animate-bounce' : ''}`} />
            ¡Dale, dale, dale!
          </span>
          <span className="text-[10px] font-mono uppercase">{isPlaying ? 'Sonando' : 'Cargando...'}</span>
        </div>
        <div ref={mountRef} className="w-[224px] h-[126px] bg-[#1C1412]" />
        {errorMsg && (
          <div className="px-2.5 py-1 text-[10px] font-bold text-[#FBF7EE] bg-[#C82829]">{errorMsg}</div>
        )}
      </div>
    );
  },
);

YouTubeSongPlayer.displayName = 'YouTubeSongPlayer';
