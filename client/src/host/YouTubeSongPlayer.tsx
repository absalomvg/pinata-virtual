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
    const currentVideoIdRef = useRef(videoId);

    // Mount YT.Player once
    useEffect(() => {
      let cancelled = false;

      void loadYouTubeIframeApi().then(() => {
        if (cancelled || !mountRef.current || !window.YT?.Player) return;

        const targetEl = document.createElement('div');
        mountRef.current.innerHTML = '';
        mountRef.current.appendChild(targetEl);

        playerRef.current = new window.YT.Player(targetEl, {
          videoId: currentVideoIdRef.current,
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
              setReady(true);
              setErrorMsg(null);
              ev.target.setVolume(90);
              if (mutedRef.current) ev.target.mute();
              const dur = ev.target.getDuration();
              if (dur > 3) callbacksRef.current.onDurationKnown?.(dur);
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              if (ev.data === 1) {
                // PLAYING
                setIsPlaying(true);
                setErrorMsg(null);
                const dur = ev.target.getDuration();
                if (dur > 3) callbacksRef.current.onDurationKnown?.(dur);
              } else if (ev.data === 2 || ev.data === 5) {
                // PAUSED / CUED
                setIsPlaying(false);
              } else if (ev.data === 0) {
                // ENDED
                setIsPlaying(false);
                if (activeRef.current) {
                  callbacksRef.current.onSongEnded?.();
                }
              }
            },
            onError: () => {
              if (cancelled) return;
              setIsPlaying(false);
              setErrorMsg('No se pudo cargar el video de YouTube.');
            },
          },
        });
      });

      return () => {
        cancelled = true;
        try {
          playerRef.current?.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      };
    }, []);

    // Cue new video when videoId changes
    useEffect(() => {
      if (videoId === currentVideoIdRef.current) return;
      currentVideoIdRef.current = videoId;
      if (ready && playerRef.current) {
        try {
          playerRef.current.cueVideoById(videoId);
          setErrorMsg(null);
        } catch {
          // ignore
        }
      }
    }, [videoId, ready]);

    // Sync mute
    useEffect(() => {
      if (!ready || !playerRef.current) return;
      try {
        if (muted) playerRef.current.mute();
        else playerRef.current.unMute();
      } catch {
        // ignore
      }
    }, [muted, ready]);

    // Stop playback automatically whenever active becomes false (e.g. piñata broke or host stopped)
    useEffect(() => {
      if (!active && ready && playerRef.current) {
        try {
          playerRef.current.pauseVideo();
          playerRef.current.seekTo(0, true);
        } catch {
          // ignore
        }
        setIsPlaying(false);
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
          const p = playerRef.current;
          if (!p) return null;
          try {
            if (!mutedRef.current) p.unMute();
            p.setVolume(90);
            p.seekTo(0, true);
            p.playVideo();
            const dur = p.getDuration();
            return dur > 3 ? dur : null;
          } catch {
            return null;
          }
        },
        stop: () => {
          const p = playerRef.current;
          if (!p) return;
          try {
            p.pauseVideo();
            p.seekTo(0, true);
          } catch {
            // ignore
          }
          setIsPlaying(false);
        },
        getDuration: () => {
          const dur = playerRef.current?.getDuration() ?? 0;
          return dur > 3 ? dur : null;
        },
      }),
      [],
    );

    return (
      <div
        className={`fixed top-20 left-4 z-20 rounded-2xl bg-[#160d29]/88 backdrop-blur-md border transition-all duration-300 overflow-hidden shadow-xl ${
          active
            ? 'border-amber-400/50 opacity-100 scale-100 pointer-events-auto'
            : 'border-white/10 opacity-0 scale-90 pointer-events-none'
        }`}
      >
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-black/35 text-[11px] font-bold text-amber-300">
          <span className="inline-flex items-center gap-1.5">
            <Music2 className={`w-3.5 h-3.5 ${isPlaying ? 'animate-bounce' : ''}`} />
            ¡Dale, dale, dale!
          </span>
          <span className="text-[10px] text-white/60">{isPlaying ? 'Sonando' : 'Cargando...'}</span>
        </div>
        <div ref={mountRef} className="w-[224px] h-[126px] bg-black" />
        {errorMsg && (
          <div className="px-2.5 py-1 text-[10px] text-red-300 bg-red-950/60">{errorMsg}</div>
        )}
      </div>
    );
  },
);

YouTubeSongPlayer.displayName = 'YouTubeSongPlayer';
