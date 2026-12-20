import { normalizeRoomCode } from '../../../shared/types';

const STORAGE_KEY = 'pinata_host_sessions_v1';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 10;

interface StoredHostSession {
  hostToken: string;
  title?: string;
  savedAt: number;
}

type SessionMap = Record<string, StoredHostSession>;

function readSessions(): SessionMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};

    const now = Date.now();
    const cleaned: SessionMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        value &&
        typeof value === 'object' &&
        typeof (value as StoredHostSession).hostToken === 'string' &&
        typeof (value as StoredHostSession).savedAt === 'number' &&
        now - (value as StoredHostSession).savedAt <= MAX_AGE_MS
      ) {
        cleaned[normalizeRoomCode(key)] = {
          hostToken: (value as StoredHostSession).hostToken,
          title:
            typeof (value as StoredHostSession).title === 'string'
              ? (value as StoredHostSession).title
              : undefined,
          savedAt: (value as StoredHostSession).savedAt,
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeSessions(sessions: SessionMap): void {
  try {
    const entries = Object.entries(sessions)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, MAX_ENTRIES);
    const trimmed: SessionMap = {};
    for (const [k, v] of entries) {
      trimmed[k] = v;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function saveHostSession(code: string, hostToken: string, title?: string): void {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode || !hostToken) return;
  const sessions = readSessions();
  sessions[cleanCode] = {
    hostToken,
    title: title?.trim() || undefined,
    savedAt: Date.now(),
  };
  writeSessions(sessions);
}

export function getHostToken(code: string): string | null {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode) return null;
  const sessions = readSessions();
  return sessions[cleanCode]?.hostToken ?? null;
}

export function removeHostSession(code: string): void {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode) return;
  const sessions = readSessions();
  if (!(cleanCode in sessions)) return;
  delete sessions[cleanCode];
  writeSessions(sessions);
}

export function getMostRecentHostSession(): {
  code: string;
  hostToken: string;
  title?: string;
} | null {
  const sessions = readSessions();
  const entries = Object.entries(sessions).sort((a, b) => b[1].savedAt - a[1].savedAt);
  if (entries.length === 0) return null;
  const [code, data] = entries[0];
  return { code, hostToken: data.hostToken, title: data.title };
}
