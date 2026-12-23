import { describe, expect, it } from 'vitest';
import { MetricsStore } from './metricsStore.js';

describe('MetricsStore (memory fallback)', () => {
  it('tracks sessions, unique players, peaks, interaction sources, lab events, and averages', async () => {
    const store = new MetricsStore({ databaseUrl: '' });
    expect(await store.init()).toBe('memory');

    const t0 = Date.UTC(2026, 11, 22, 18, 0, 0);

    // Session 1: 2 unique players, peak 2, mixed sources, breaks piñata
    store.recordSessionCreated('111111', 'burrito', false, t0);
    store.recordPlayerJoined('111111', 'p1', 1);
    store.recordPlayerJoined('111111', 'p2', 2);
    // Reconnect of p1 must NOT inflate unique player count
    store.recordPlayerJoined('111111', 'p1', 2);
    store.recordRoundStarted('111111');
    store.recordHit('111111', 'gyro', 'hit');
    store.recordHit('111111', 'touch', 'miss'); // misses ignored from hit totals
    store.recordHit('111111', 'webcam', 'critical');
    store.recordHit('111111', 'touch', 'break');
    store.recordConfigUpdated('111111', { presetId: 'star7' });
    store.recordSessionClosed('111111', t0 + 120_000);

    // Session 2: free-play mode with 0 players, keyboard hit
    store.recordSessionCreated('222222', 'burrito', true, t0 + 60_000);
    store.recordRoundStarted('222222');
    store.recordHit('222222', 'keyboard', 'hit');

    // Lab & remote camera events
    store.recordLabEvent('webcam_lab_open', t0 + 10_000);
    store.recordLabEvent('webcam_lab_open', t0 + 20_000);
    store.recordLabEvent('remote_cam_create', t0 + 30_000);
    store.recordLabEvent('remote_cam_pair', t0 + 35_000);

    const summary = await store.getSummary({
      days: 7,
      activeRoomsNow: 1,
      activePlayersNow: 0,
      now: t0 + 180_000,
    });

    expect(summary.backend).toBe('memory');
    expect(summary.activeRoomsNow).toBe(1);
    expect(summary.totals.sessions).toBe(2);
    expect(summary.totals.uniquePlayersTotal).toBe(2);
    expect(summary.totals.avgPlayersPerSession).toBe(1);
    expect(summary.totals.maxPeakPlayers).toBe(2);
    expect(summary.totals.roundsStarted).toBe(2);
    expect(summary.totals.pinatasBroken).toBe(1);
    expect(summary.totals.totalHits).toBe(4);
    expect(summary.totals.freePlaySessions).toBe(1);
    expect(summary.totals.webcamLabVisits).toBe(2);
    expect(summary.totals.remoteCameraSessions).toBe(1);
    expect(summary.totals.remoteCameraPairs).toBe(1);
    expect(summary.hitsBySource).toEqual({
      gyro: 1,
      touch: 1,
      keyboard: 1,
      webcam: 1,
    });
    expect(summary.daily).toHaveLength(1);
    expect(summary.daily[0].sessions).toBe(2);
    expect(summary.daily[0].players).toBe(2);
    expect(summary.recentSessions[0].roomCode).toBe('222222');
    expect(summary.recentSessions[0].closed).toBe(false);
    expect(summary.recentSessions[1].roomCode).toBe('111111');
    expect(summary.recentSessions[1].closed).toBe(true);
    expect(summary.recentSessions[1].durationSec).toBe(120);
  });
});
