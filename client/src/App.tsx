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

export const App: React.FC = () => {
  const route = parseRoute();
  if (route.mode === 'play') {
    return <MobileView initialRoomCode={route.code} />;
  }
  return <HostView />;
};
