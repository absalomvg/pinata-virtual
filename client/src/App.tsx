import React, { useCallback, useEffect, useState } from 'react';
import { normalizeRoomCode, type RoomState } from '../../shared/types';
import { MobileView } from './controller/MobileView';
import { HomeView } from './home/HomeView';
import { HostView } from './host/HostView';
import { AdminMetricsView } from './admin/AdminMetricsView';
import { WebcamLabView } from './vision/WebcamLabView';
import { WebcamSenderView } from './vision/WebcamSenderView';
import { getStoredLocale } from './i18n';
import { TRANSLATIONS } from './i18n/translations';

type AppRoute =
  | { mode: 'home' }
  | { mode: 'admin' }
  | { mode: 'host'; code: string }
  | { mode: 'webcam-lab'; returnTo?: string | null }
  | { mode: 'webcam-sender'; sessionId: string }
  | {
      mode: 'play';
      code: string;
      pair?: { playerId: string; pairToken: string } | null;
      hostRemoteToken?: string | null;
    };

function parseRoute(): AppRoute {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  if (/^\/admin\/?$/i.test(path)) {
    return { mode: 'admin' };
  }

  if (/^\/webcam-lab\/?$/i.test(path)) {
    const rawReturn = (params.get('returnTo') || '').trim();
    const returnTo = /^\/host\/[A-Za-z0-9-]{1,12}$/i.test(rawReturn) ? rawReturn : null;
    return { mode: 'webcam-lab', returnTo };
  }

  const senderMatch = path.match(/^\/webcam-sender\/([A-Za-z0-9_-]{3,24})\/?$/i);
  if (senderMatch) {
    return { mode: 'webcam-sender', sessionId: normalizeRoomCode(senderMatch[1]) };
  }

  const hostMatch = path.match(/^\/host\/([A-Za-z0-9-]{1,12})\/?$/i);
  if (hostMatch) {
    return { mode: 'host', code: normalizeRoomCode(hostMatch[1]) };
  }

  const playMatch = path.match(/^\/(?:join|play)(?:\/([A-Za-z0-9-]{1,12}))?\/?$/i);
  if (playMatch) {
    const code = normalizeRoomCode(
      playMatch[1] || params.get('code') || params.get('pin') || '',
    );
    const rawPair = (params.get('pair') || '').trim();
    let pair: { playerId: string; pairToken: string } | null = null;
    if (rawPair.includes('.')) {
      const dotIdx = rawPair.indexOf('.');
      const pairPlayerId = rawPair.slice(0, dotIdx).trim();
      const pairToken = rawPair.slice(dotIdx + 1).trim();
      if (pairPlayerId && pairToken) {
        pair = { playerId: pairPlayerId, pairToken };
      }
    }
    const rawHostRemote = (params.get('hostRemote') || '').trim();
    return {
      mode: 'play',
      code,
      pair,
      hostRemoteToken: rawHostRemote || null,
    };
  }

  return { mode: 'home' };
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      const dict = TRANSLATIONS[getStoredLocale()];
      return (
        <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex items-center justify-center p-6">
          <div className="loteria-card max-w-sm w-full">
            <div className="loteria-card-inner border-[#C82829] p-6 text-center space-y-4">
              <div className="text-4xl">🪅</div>
              <h1 className="font-display text-2xl font-black">{dict['error.unexpectedTitle']}</h1>
              <p className="text-xs text-[#665249] break-words">
                {this.state.error.message}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="loteria-btn px-6 py-2.5 rounded-md bg-[#C82829] text-[#FBF7EE] font-extrabold text-sm uppercase tracking-wider"
              >
                {dict['error.reload']}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute());
  const [pendingHostRoom, setPendingHostRoom] = useState<RoomState | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setPendingHostRoom(null);
      setRoute(parseRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string, replace = false) => {
    if (replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    setRoute(parseRoute());
  }, []);

  const handleRoomCreated = useCallback(
    (state: RoomState) => {
      setPendingHostRoom(state);
      navigate(`/host/${state.code}`);
    },
    [navigate],
  );

  const handleJoinRoom = useCallback(
    (code: string) => {
      setPendingHostRoom(null);
      navigate(`/join/${normalizeRoomCode(code)}`);
    },
    [navigate],
  );

  const handleResumeHost = useCallback(
    (code: string) => {
      setPendingHostRoom(null);
      navigate(`/host/${normalizeRoomCode(code)}`);
    },
    [navigate],
  );

  const handleNavigateFromHost = useCallback(
    (path: string, replace = false) => {
      setPendingHostRoom(null);
      navigate(path, replace);
    },
    [navigate],
  );

  return (
    <AppErrorBoundary>
      {route.mode === 'host' ? (
        <HostView
          key={route.code}
          roomCode={route.code}
          initialRoomState={
            pendingHostRoom?.code === route.code ? pendingHostRoom : null
          }
          onNavigate={handleNavigateFromHost}
        />
      ) : route.mode === 'play' ? (
        <MobileView
          key={`play-${route.code}-${route.pair?.playerId ?? ''}-${route.hostRemoteToken ? 'hr' : ''}`}
          initialRoomCode={route.code}
          initialPair={route.pair ?? null}
          initialHostRemoteToken={route.hostRemoteToken ?? null}
          onNavigateHome={() => navigate('/')}
        />
      ) : route.mode === 'admin' ? (
        <AdminMetricsView onNavigateHome={() => navigate('/')} />
      ) : route.mode === 'webcam-lab' ? (
        <WebcamLabView
          returnTo={route.returnTo ?? null}
          onNavigateBack={(path) => navigate(path)}
          onNavigateHome={() => navigate('/')}
        />
      ) : route.mode === 'webcam-sender' ? (
        <WebcamSenderView
          key={route.sessionId}
          sessionId={route.sessionId}
          onNavigateHome={() => navigate('/')}
        />
      ) : (
        <HomeView
          onRoomCreated={handleRoomCreated}
          onJoinRoom={handleJoinRoom}
          onResumeHost={handleResumeHost}
          onOpenWebcamLab={() => navigate('/webcam-lab')}
        />
      )}
    </AppErrorBoundary>
  );
};
