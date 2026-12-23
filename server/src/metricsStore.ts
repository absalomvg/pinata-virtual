import crypto from 'node:crypto';
import pg from 'pg';
import {
  normalizeRoomCode,
  type HitOutcome,
  type SwingPayload,
  type UsageDailyPoint,
  type UsageMetricsSummary,
  type UsageSessionRow,
} from '../../shared/types.js';

const { Pool } = pg;

export type LabEventType = 'webcam_lab_open' | 'remote_cam_create' | 'remote_cam_pair';

interface ActiveSessionInternal {
  sessionId: string;
  roomCode: string;
  startedAt: number;
  endedAt: number | null;
  playerIds: Set<string>;
  peakPlayers: number;
  roundsStarted: number;
  totalHits: number;
  pinatasBroken: number;
  hitsGyro: number;
  hitsTouch: number;
  hitsKeyboard: number;
  hitsWebcam: number;
  lastPresetId: string;
  usedCustomPinata: boolean;
  freePlayMode: boolean;
  closed: boolean;
}

interface LabEventInternal {
  eventType: LabEventType;
  createdAt: number;
}

const MAX_MEMORY_SESSIONS = 1500;
const MAX_MEMORY_LAB_EVENTS = 5000;

function toUtcDay(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

function isLocalDbUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function sessionToRow(s: ActiveSessionInternal, now: number): UsageSessionRow {
  const endRef = s.endedAt ?? now;
  return {
    sessionId: s.sessionId,
    roomCode: s.roomCode,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    durationSec: Math.max(0, Math.round((endRef - s.startedAt) / 1000)),
    uniquePlayers: s.playerIds.size,
    peakPlayers: s.peakPlayers,
    roundsStarted: s.roundsStarted,
    totalHits: s.totalHits,
    pinatasBroken: s.pinatasBroken,
    hitsGyro: s.hitsGyro,
    hitsTouch: s.hitsTouch,
    hitsKeyboard: s.hitsKeyboard,
    hitsWebcam: s.hitsWebcam,
    lastPresetId: s.lastPresetId,
    usedCustomPinata: s.usedCustomPinata,
    freePlayMode: s.freePlayMode,
    closed: s.closed,
  };
}

/**
 * Privacy-preserving internal usage metrics store.
 * Persists anonymized session/usage aggregates to PostgreSQL when DATABASE_URL
 * is configured, and gracefully falls back to bounded in-memory storage otherwise.
 */
export class MetricsStore {
  private databaseUrl: string;
  private pool: pg.Pool | null = null;
  private backend: 'postgres' | 'memory' = 'memory';
  private activeByCode = new Map<string, ActiveSessionInternal>();
  private memorySessions: ActiveSessionInternal[] = [];
  private memoryLabEvents: LabEventInternal[] = [];

  constructor(options?: { databaseUrl?: string }) {
    this.databaseUrl = (options?.databaseUrl ?? process.env.DATABASE_URL ?? '').trim();
  }

  getBackend(): 'postgres' | 'memory' {
    return this.backend;
  }

  async init(): Promise<'postgres' | 'memory'> {
    if (!this.databaseUrl) {
      this.backend = 'memory';
      return this.backend;
    }

    try {
      const pool = new Pool({
        connectionString: this.databaseUrl,
        max: 4,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 6_000,
        ssl: isLocalDbUrl(this.databaseUrl) ? false : { rejectUnauthorized: false },
      });

      await pool.query(`
        CREATE TABLE IF NOT EXISTS usage_sessions (
          session_id TEXT PRIMARY KEY,
          room_code TEXT NOT NULL,
          started_at TIMESTAMPTZ NOT NULL,
          ended_at TIMESTAMPTZ NULL,
          unique_players INTEGER NOT NULL DEFAULT 0,
          peak_players INTEGER NOT NULL DEFAULT 0,
          rounds_started INTEGER NOT NULL DEFAULT 0,
          total_hits INTEGER NOT NULL DEFAULT 0,
          pinatas_broken INTEGER NOT NULL DEFAULT 0,
          hits_gyro INTEGER NOT NULL DEFAULT 0,
          hits_touch INTEGER NOT NULL DEFAULT 0,
          hits_keyboard INTEGER NOT NULL DEFAULT 0,
          hits_webcam INTEGER NOT NULL DEFAULT 0,
          last_preset_id TEXT NOT NULL DEFAULT 'burrito',
          used_custom_pinata BOOLEAN NOT NULL DEFAULT FALSE,
          free_play_mode BOOLEAN NOT NULL DEFAULT FALSE,
          closed BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_usage_sessions_started_at
        ON usage_sessions (started_at DESC);
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS usage_lab_events (
          id BIGSERIAL PRIMARY KEY,
          event_type TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_usage_lab_events_created_at
        ON usage_lab_events (created_at DESC);
      `);

      this.pool = pool;
      this.backend = 'postgres';
      console.log('📊 MetricsStore connected to PostgreSQL');
    } catch (err) {
      console.warn('⚠️ MetricsStore falling back to memory:', err instanceof Error ? err.message : err);
      this.pool = null;
      this.backend = 'memory';
    }

    return this.backend;
  }

  private persistSession(s: ActiveSessionInternal): void {
    if (!this.pool) return;
    void this.pool
      .query(
        `
        INSERT INTO usage_sessions (
          session_id, room_code, started_at, ended_at,
          unique_players, peak_players, rounds_started, total_hits, pinatas_broken,
          hits_gyro, hits_touch, hits_keyboard, hits_webcam,
          last_preset_id, used_custom_pinata, free_play_mode, closed, updated_at
        ) VALUES (
          $1, $2, to_timestamp($3 / 1000.0), $4,
          $5, $6, $7, $8, $9,
          $10, $11, $12, $13,
          $14, $15, $16, $17, NOW()
        )
        ON CONFLICT (session_id) DO UPDATE SET
          ended_at = EXCLUDED.ended_at,
          unique_players = EXCLUDED.unique_players,
          peak_players = EXCLUDED.peak_players,
          rounds_started = EXCLUDED.rounds_started,
          total_hits = EXCLUDED.total_hits,
          pinatas_broken = EXCLUDED.pinatas_broken,
          hits_gyro = EXCLUDED.hits_gyro,
          hits_touch = EXCLUDED.hits_touch,
          hits_keyboard = EXCLUDED.hits_keyboard,
          hits_webcam = EXCLUDED.hits_webcam,
          last_preset_id = EXCLUDED.last_preset_id,
          used_custom_pinata = EXCLUDED.used_custom_pinata,
          free_play_mode = EXCLUDED.free_play_mode,
          closed = EXCLUDED.closed,
          updated_at = NOW()
        `,
        [
          s.sessionId,
          s.roomCode,
          s.startedAt,
          s.endedAt ? new Date(s.endedAt) : null,
          s.playerIds.size,
          s.peakPlayers,
          s.roundsStarted,
          s.totalHits,
          s.pinatasBroken,
          s.hitsGyro,
          s.hitsTouch,
          s.hitsKeyboard,
          s.hitsWebcam,
          s.lastPresetId,
          s.usedCustomPinata,
          s.freePlayMode,
          s.closed,
        ],
      )
      .catch((err) => {
        console.warn('⚠️ MetricsStore session write error:', err instanceof Error ? err.message : err);
      });
  }

  recordSessionCreated(
    rawRoomCode: string,
    presetId: string,
    freePlayMode = false,
    now: number = Date.now(),
  ): void {
    const roomCode = normalizeRoomCode(rawRoomCode);
    if (!roomCode) return;

    const session: ActiveSessionInternal = {
      sessionId: crypto.randomUUID(),
      roomCode,
      startedAt: now,
      endedAt: null,
      playerIds: new Set(),
      peakPlayers: 0,
      roundsStarted: 0,
      totalHits: 0,
      pinatasBroken: 0,
      hitsGyro: 0,
      hitsTouch: 0,
      hitsKeyboard: 0,
      hitsWebcam: 0,
      lastPresetId: presetId || 'burrito',
      usedCustomPinata: presetId === 'custom',
      freePlayMode,
      closed: false,
    };

    this.activeByCode.set(roomCode, session);
    this.memorySessions.unshift(session);
    if (this.memorySessions.length > MAX_MEMORY_SESSIONS) {
      this.memorySessions.length = MAX_MEMORY_SESSIONS;
    }
    this.persistSession(session);
  }

  recordConfigUpdated(
    rawRoomCode: string,
    patch: { presetId?: string; freePlayMode?: boolean; usedCustom?: boolean },
  ): void {
    const s = this.activeByCode.get(normalizeRoomCode(rawRoomCode));
    if (!s) return;
    if (patch.presetId) s.lastPresetId = patch.presetId;
    if (patch.usedCustom || patch.presetId === 'custom') s.usedCustomPinata = true;
    if (patch.freePlayMode === true) s.freePlayMode = true;
    this.persistSession(s);
  }

  recordPlayerJoined(rawRoomCode: string, playerId: string, connectedCount: number): void {
    const s = this.activeByCode.get(normalizeRoomCode(rawRoomCode));
    if (!s) return;
    if (playerId) s.playerIds.add(playerId);
    if (connectedCount > s.peakPlayers) s.peakPlayers = connectedCount;
    this.persistSession(s);
  }

  recordRoundStarted(rawRoomCode: string): void {
    const s = this.activeByCode.get(normalizeRoomCode(rawRoomCode));
    if (!s) return;
    s.roundsStarted += 1;
    this.persistSession(s);
  }

  recordHit(
    rawRoomCode: string,
    source: SwingPayload['source'] | undefined,
    outcome: HitOutcome,
  ): void {
    const s = this.activeByCode.get(normalizeRoomCode(rawRoomCode));
    if (!s) return;
    if (outcome === 'miss') return;
    s.totalHits += 1;
    if (outcome === 'break') s.pinatasBroken += 1;
    if (source === 'gyro') s.hitsGyro += 1;
    else if (source === 'touch') s.hitsTouch += 1;
    else if (source === 'keyboard') s.hitsKeyboard += 1;
    else if (source === 'webcam') s.hitsWebcam += 1;
    this.persistSession(s);
  }

  recordSessionClosed(rawRoomCode: string, now: number = Date.now()): void {
    const code = normalizeRoomCode(rawRoomCode);
    const s = this.activeByCode.get(code);
    if (!s) return;
    s.closed = true;
    s.endedAt = now;
    this.activeByCode.delete(code);
    this.persistSession(s);
  }

  recordLabEvent(eventType: LabEventType, now: number = Date.now()): void {
    this.memoryLabEvents.push({ eventType, createdAt: now });
    if (this.memoryLabEvents.length > MAX_MEMORY_LAB_EVENTS) {
      this.memoryLabEvents.splice(0, this.memoryLabEvents.length - MAX_MEMORY_LAB_EVENTS);
    }
    if (!this.pool) return;
    void this.pool
      .query(`INSERT INTO usage_lab_events (event_type, created_at) VALUES ($1, to_timestamp($2 / 1000.0))`, [
        eventType,
        now,
      ])
      .catch((err) => {
        console.warn('⚠️ MetricsStore lab event error:', err instanceof Error ? err.message : err);
      });
  }

  async getSummary(options: {
    days?: number;
    activeRoomsNow: number;
    activePlayersNow: number;
    now?: number;
  }): Promise<UsageMetricsSummary> {
    const now = options.now ?? Date.now();
    const windowDays = Math.max(1, Math.min(365, Math.round(options.days ?? 30)));
    const cutoffMs = now - windowDays * 24 * 60 * 60 * 1000;

    if (this.pool) {
      try {
        const [aggRes, dailyRes, pinataRes, recentRes, labRes] = await Promise.all([
          this.pool.query(
            `
            SELECT
              COUNT(*)::int AS sessions,
              COALESCE(SUM(unique_players), 0)::int AS unique_players_total,
              COALESCE(MAX(peak_players), 0)::int AS max_peak_players,
              COALESCE(SUM(rounds_started), 0)::int AS rounds_started,
              COALESCE(SUM(pinatas_broken), 0)::int AS pinatas_broken,
              COALESCE(SUM(total_hits), 0)::int AS total_hits,
              COALESCE(SUM(CASE WHEN free_play_mode THEN 1 ELSE 0 END), 0)::int AS free_play_sessions,
              COALESCE(SUM(CASE WHEN hits_webcam > 0 THEN 1 ELSE 0 END), 0)::int AS webcam_sessions,
              COALESCE(SUM(hits_gyro), 0)::int AS hits_gyro,
              COALESCE(SUM(hits_touch), 0)::int AS hits_touch,
              COALESCE(SUM(hits_keyboard), 0)::int AS hits_keyboard,
              COALESCE(SUM(hits_webcam), 0)::int AS hits_webcam
            FROM usage_sessions
            WHERE started_at >= to_timestamp($1 / 1000.0)
            `,
            [cutoffMs],
          ),
          this.pool.query(
            `
            SELECT
              to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS sessions,
              COALESCE(SUM(unique_players), 0)::int AS players,
              COALESCE(SUM(total_hits), 0)::int AS hits,
              COALESCE(SUM(pinatas_broken), 0)::int AS broken
            FROM usage_sessions
            WHERE started_at >= to_timestamp($1 / 1000.0)
            GROUP BY day
            ORDER BY day ASC
            `,
            [cutoffMs],
          ),
          this.pool.query(
            `
            SELECT last_preset_id AS preset_id, COUNT(*)::int AS cnt
            FROM usage_sessions
            WHERE started_at >= to_timestamp($1 / 1000.0)
            GROUP BY last_preset_id
            ORDER BY cnt DESC
            LIMIT 8
            `,
            [cutoffMs],
          ),
          this.pool.query(
            `
            SELECT
              session_id, room_code, started_at, ended_at,
              unique_players, peak_players, rounds_started, total_hits, pinatas_broken,
              hits_gyro, hits_touch, hits_keyboard, hits_webcam,
              last_preset_id, used_custom_pinata, free_play_mode, closed
            FROM usage_sessions
            ORDER BY started_at DESC
            LIMIT 40
            `,
          ),
          this.pool.query(
            `
            SELECT event_type, COUNT(*)::int AS cnt
            FROM usage_lab_events
            WHERE created_at >= to_timestamp($1 / 1000.0)
            GROUP BY event_type
            `,
            [cutoffMs],
          ),
        ]);

        const agg = aggRes.rows[0] ?? {};
        const sessions = Number(agg.sessions || 0);
        const uniquePlayersTotal = Number(agg.unique_players_total || 0);

        let webcamLabVisits = 0;
        let remoteCameraSessions = 0;
        let remoteCameraPairs = 0;
        for (const r of labRes.rows) {
          if (r.event_type === 'webcam_lab_open') webcamLabVisits = Number(r.cnt || 0);
          else if (r.event_type === 'remote_cam_create') remoteCameraSessions = Number(r.cnt || 0);
          else if (r.event_type === 'remote_cam_pair') remoteCameraPairs = Number(r.cnt || 0);
        }

        const recentSessions: UsageSessionRow[] = recentRes.rows.map((r) => {
          const startedAt = new Date(r.started_at).getTime();
          const endedAt = r.ended_at ? new Date(r.ended_at).getTime() : null;
          return {
            sessionId: String(r.session_id),
            roomCode: String(r.room_code),
            startedAt,
            endedAt,
            durationSec: Math.max(0, Math.round(((endedAt ?? now) - startedAt) / 1000)),
            uniquePlayers: Number(r.unique_players || 0),
            peakPlayers: Number(r.peak_players || 0),
            roundsStarted: Number(r.rounds_started || 0),
            totalHits: Number(r.total_hits || 0),
            pinatasBroken: Number(r.pinatas_broken || 0),
            hitsGyro: Number(r.hits_gyro || 0),
            hitsTouch: Number(r.hits_touch || 0),
            hitsKeyboard: Number(r.hits_keyboard || 0),
            hitsWebcam: Number(r.hits_webcam || 0),
            lastPresetId: String(r.last_preset_id || 'burrito'),
            usedCustomPinata: Boolean(r.used_custom_pinata),
            freePlayMode: Boolean(r.free_play_mode),
            closed: Boolean(r.closed),
          };
        });

        return {
          backend: 'postgres',
          windowDays,
          generatedAt: now,
          activeRoomsNow: options.activeRoomsNow,
          activePlayersNow: options.activePlayersNow,
          totals: {
            sessions,
            uniquePlayersTotal,
            avgPlayersPerSession:
              sessions > 0 ? Number((uniquePlayersTotal / sessions).toFixed(2)) : 0,
            maxPeakPlayers: Number(agg.max_peak_players || 0),
            roundsStarted: Number(agg.rounds_started || 0),
            pinatasBroken: Number(agg.pinatas_broken || 0),
            totalHits: Number(agg.total_hits || 0),
            freePlaySessions: Number(agg.free_play_sessions || 0),
            remoteCameraSessions,
            webcamLabVisits,
            remoteCameraPairs,
          },
          hitsBySource: {
            gyro: Number(agg.hits_gyro || 0),
            touch: Number(agg.hits_touch || 0),
            keyboard: Number(agg.hits_keyboard || 0),
            webcam: Number(agg.hits_webcam || 0),
          },
          daily: dailyRes.rows.map((r) => ({
            day: String(r.day),
            sessions: Number(r.sessions || 0),
            players: Number(r.players || 0),
            hits: Number(r.hits || 0),
            broken: Number(r.broken || 0),
          })),
          topPinatas: pinataRes.rows.map((r) => ({
            presetId: String(r.preset_id),
            count: Number(r.cnt || 0),
          })),
          recentSessions,
        };
      } catch (err) {
        console.warn('⚠️ MetricsStore query failed, serving memory snapshot:', err instanceof Error ? err.message : err);
      }
    }

    // Memory fallback aggregation
    const filtered = this.memorySessions.filter((s) => s.startedAt >= cutoffMs);
    const sessions = filtered.length;
    let uniquePlayersTotal = 0;
    let maxPeakPlayers = 0;
    let roundsStarted = 0;
    let pinatasBroken = 0;
    let totalHits = 0;
    let freePlaySessions = 0;
    let gyro = 0;
    let touch = 0;
    let keyboard = 0;
    let webcam = 0;

    const dailyMap = new Map<string, UsageDailyPoint>();
    const pinataMap = new Map<string, number>();

    for (const s of filtered) {
      uniquePlayersTotal += s.playerIds.size;
      if (s.peakPlayers > maxPeakPlayers) maxPeakPlayers = s.peakPlayers;
      roundsStarted += s.roundsStarted;
      pinatasBroken += s.pinatasBroken;
      totalHits += s.totalHits;
      if (s.freePlayMode) freePlaySessions += 1;
      gyro += s.hitsGyro;
      touch += s.hitsTouch;
      keyboard += s.hitsKeyboard;
      webcam += s.hitsWebcam;

      const day = toUtcDay(s.startedAt);
      const bucket = dailyMap.get(day) ?? { day, sessions: 0, players: 0, hits: 0, broken: 0 };
      bucket.sessions += 1;
      bucket.players += s.playerIds.size;
      bucket.hits += s.totalHits;
      bucket.broken += s.pinatasBroken;
      dailyMap.set(day, bucket);

      pinataMap.set(s.lastPresetId, (pinataMap.get(s.lastPresetId) ?? 0) + 1);
    }

    let webcamLabVisits = 0;
    let remoteCameraSessions = 0;
    let remoteCameraPairs = 0;
    for (const ev of this.memoryLabEvents) {
      if (ev.createdAt < cutoffMs) continue;
      if (ev.eventType === 'webcam_lab_open') webcamLabVisits += 1;
      else if (ev.eventType === 'remote_cam_create') remoteCameraSessions += 1;
      else if (ev.eventType === 'remote_cam_pair') remoteCameraPairs += 1;
    }

    return {
      backend: 'memory',
      windowDays,
      generatedAt: now,
      activeRoomsNow: options.activeRoomsNow,
      activePlayersNow: options.activePlayersNow,
      totals: {
        sessions,
        uniquePlayersTotal,
        avgPlayersPerSession:
          sessions > 0 ? Number((uniquePlayersTotal / sessions).toFixed(2)) : 0,
        maxPeakPlayers,
        roundsStarted,
        pinatasBroken,
        totalHits,
        freePlaySessions,
        remoteCameraSessions,
        webcamLabVisits,
        remoteCameraPairs,
      },
      hitsBySource: { gyro, touch, keyboard, webcam },
      daily: Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
      topPinatas: Array.from(pinataMap.entries())
        .map(([presetId, count]) => ({ presetId, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      recentSessions: this.memorySessions.slice(0, 40).map((s) => sessionToRow(s, now)),
    };
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
