import React from 'react';
import { MobileView } from './controller/MobileView';
import { HostView } from './host/HostView';

function parseRoute(): { mode: 'host' } | { mode: 'play'; code: string } {
  const path = window.location.pathname;
  const playMatch = path.match(/^\/play(?:\/([A-Za-z0-9]{1,8}))?\/?$/i);
  if (playMatch) {
    const params = new URLSearchParams(window.location.search);
    const code = (playMatch[1] || params.get('code') || '').toUpperCase();
    return { mode: 'play', code };
  }
  return { mode: 'host' };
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
      return (
        <div className="min-h-dvh w-full bg-[#120922] text-white flex flex-col items-center justify-center p-6 text-center gap-4">
          <div className="text-4xl">🪅</div>
          <h1 className="text-xl font-black">Ocurrió un error inesperado</h1>
          <p className="text-xs text-white/70 max-w-sm break-words">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-amber-400 text-black font-black text-sm"
          >
            Recargar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const route = parseRoute();
  return (
    <AppErrorBoundary>
      {route.mode === 'play' ? <MobileView initialRoomCode={route.code} /> : <HostView />}
    </AppErrorBoundary>
  );
};
