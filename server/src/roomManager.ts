import crypto from 'node:crypto';
import {
  DEFAULT_PINATA_CONFIG,
  normalizeRoomCode,
  type CheckRoomAck,
  type DurabilityPreset,
  type HitOutcome,
  type HitResultPayload,
  type HostSwingEvaluation,
  type PinataConfig,
  type PlayerInfo,
  type RoomState,
  type RoundStats,
  type ServerSwingEvent,
  type SwingPayload,
} from '../../shared/types.js';

interface PlayerInternal extends PlayerInfo {
  socketIds: Set<string>;
  pairToken: string;
}

interface PendingSwing {
  swingId: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  swing: SwingPayload;
  createdAt: number;
}

interface RoomInternal {
  code: string;
  title: string;
  hostSocketId: string;
  hostToken: string;
  phase: 'lobby' | 'playing' | 'broken';
  config: PinataConfig;
  players: PlayerInternal[];
  activePlayerIndex: number;
  turnActive: boolean;
  turnStartedAt: number | null;
  turnDurationSec: number | null;
  swingsLeftInTurn: number;
  turnEndsAt: number | null;
  maxHp: number;
  currentHp: number;
  totalHitsReceived: number;
  stats: RoundStats;
  pendingSwings: Map<string, PendingSwing>;
  lastActivityAt: number;
}

export function rollDurabilityHp(preset: DurabilityPreset, rng: () => number = Math.random): number {
  const ranges: Record<DurabilityPreset, [number, number]> = {
    quick: [9, 15],
    classic: [16, 27],
    epic: [26, 40],
  };
  const [min, max] = ranges[preset] ?? ranges.classic;
  return Number((min + rng() * (max - min)).toFixed(2));
}

export function computeDamageStage(currentHp: number, maxHp: number): 0 | 1 | 2 | 3 | 4 {
  if (currentHp <= 0) return 4;
  const ratio = currentHp / Math.max(0.01, maxHp);
  if (ratio <= 0.28) return 3;
  if (ratio <= 0.58) return 2;
  if (ratio <= 0.84) return 1;
  return 0;
}

function emptyStats(): RoundStats {
  return {
    totalSwings: 0,
    totalHits: 0,
    totalMisses: 0,
    breakerPlayerId: null,
    breakerName: null,
    strongestHitPlayer: null,
    strongestHitPower: 0,
    startedAt: null,
    brokenAt: null,
  };
}

export class RoomManager {
  private rooms = new Map<string, RoomInternal>();
  private rng: () => number;
  private aiStylizeAvailable: boolean;

  constructor(options?: { rng?: () => number; aiStylizeAvailable?: boolean }) {
    this.rng = options?.rng ?? Math.random;
    this.aiStylizeAvailable = options?.aiStylizeAvailable ?? false;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      const num = 100000 + Math.floor(this.rng() * 900000);
      const code = String(Math.min(999999, Math.max(100000, num)));
      if (!this.rooms.has(code)) return code;
    }
    for (let attempt = 0; attempt < 50; attempt++) {
      const code = String(crypto.randomInt(100000, 1000000));
      if (!this.rooms.has(code)) return code;
    }
    return String(crypto.randomInt(100000, 1000000));
  }

  createRoom(
    hostSocketId: string,
    options?: { title?: string; config?: Partial<PinataConfig> },
  ): { state: RoomState; hostToken: string } {
    const code = this.generateCode();
    const title = (options?.title ?? '').trim().slice(0, 40);
    const hostToken = crypto.randomBytes(16).toString('hex');
    const config: PinataConfig = { ...DEFAULT_PINATA_CONFIG, ...options?.config };
    const maxHp = rollDurabilityHp(config.durability, this.rng);
    const room: RoomInternal = {
      code,
      title,
      hostSocketId,
      hostToken,
      phase: 'lobby',
      config,
      players: [],
      activePlayerIndex: 0,
      turnActive: false,
      turnStartedAt: null,
      turnDurationSec: null,
      swingsLeftInTurn: config.swingsPerTurn,
      turnEndsAt: null,
      maxHp,
      currentHp: maxHp,
      totalHitsReceived: 0,
      stats: emptyStats(),
      pendingSwings: new Map(),
      lastActivityAt: Date.now(),
    };
    this.rooms.set(code, room);
    return { state: this.toPublicState(room), hostToken };
  }

  checkRoom(rawCode: string): CheckRoomAck {
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return { exists: false };
    return {
      exists: true,
      code: room.code,
      title: room.title,
      playerCount: room.players.filter((p) => p.connected).length,
      phase: room.phase,
    };
  }

  getRoomState(rawCode: string): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    return room ? this.toPublicState(room) : null;
  }

  getHostSocketId(rawCode: string): string | null {
    return this.rooms.get(normalizeRoomCode(rawCode))?.hostSocketId ?? null;
  }

  isHost(rawCode: string, socketId: string): boolean {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    return Boolean(room && room.hostSocketId === socketId);
  }

  private tokensEqual(expected: string, provided: string): boolean {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(provided || ''), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  isActivePlayerSocket(rawCode: string, socketId: string): boolean {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    if (!room) return false;
    const active = room.players[room.activePlayerIndex];
    return Boolean(active && active.connected && active.socketIds.has(socketId));
  }

  isPlayerSocket(rawCode: string, playerId: string, socketId: string): boolean {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    if (!room) return false;
    const player = room.players.find((p) => p.id === playerId);
    return Boolean(player && player.socketIds.has(socketId));
  }

  closeRoom(rawCode: string): boolean {
    return this.rooms.delete(normalizeRoomCode(rawCode));
  }

  getPlayerSocketId(rawCode: string, playerId: string): string | null {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    if (!room) return null;
    const first = room.players.find((p) => p.id === playerId)?.socketIds.values().next();
    return first && !first.done ? first.value : null;
  }

  rebindHost(
    rawCode: string,
    hostSocketId: string,
    hostToken: string,
  ): { ok: true; state: RoomState } | { ok: false; reason: 'not_found' | 'unauthorized' } {
    const room = this.rooms.get(normalizeRoomCode(rawCode));
    if (!room) return { ok: false, reason: 'not_found' };

    if (!this.tokensEqual(room.hostToken, hostToken)) {
      return { ok: false, reason: 'unauthorized' };
    }

    room.hostSocketId = hostSocketId;
    room.lastActivityAt = Date.now();
    return { ok: true, state: this.toPublicState(room) };
  }

  joinPlayer(
    rawCode: string,
    socketId: string,
    name: string,
    color: string,
    existingPlayerId?: string,
    pairToken?: string,
  ):
    | {
        ok: true;
        playerId: string;
        pairToken: string;
        playerName: string;
        playerColor: string;
        state: RoomState;
      }
    | { ok: false; error: string } {
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Sala no encontrada. Verifica el PIN o pide un nuevo link al anfitrión.' };
    }

    const trimmedName = name.trim().slice(0, 18);
    room.lastActivityAt = Date.now();

    if (existingPlayerId) {
      const existing = room.players.find((p) => p.id === existingPlayerId);

      // Explicit pairing with pairToken (supports simultaneous dual control: laptop + mobile)
      if (pairToken !== undefined && pairToken !== '') {
        if (!existing || !this.tokensEqual(existing.pairToken, pairToken)) {
          return {
            ok: false,
            error: 'El enlace de vinculación ya expiró o no es válido.',
          };
        }
        existing.socketIds.add(socketId);
        existing.connected = true;
        if (trimmedName) existing.name = trimmedName;
        if (color) existing.color = color;
        if (!room.players[room.activePlayerIndex]?.connected) {
          room.activePlayerIndex = room.players.indexOf(existing);
        }
        if (room.phase === 'lobby') {
          room.phase = 'playing';
        }
        if (room.config.continuousMode && room.phase === 'playing' && !room.turnActive) {
          room.turnActive = true;
          room.turnStartedAt = Date.now();
          room.turnEndsAt = null;
        }
        return {
          ok: true,
          playerId: existing.id,
          pairToken: existing.pairToken,
          playerName: existing.name,
          playerColor: existing.color,
          state: this.toPublicState(room),
        };
      }

      // Legacy single-device reconnect (allowed only if player is disconnected or same socket)
      if (existing && (existing.socketIds.size === 0 || existing.socketIds.has(socketId))) {
        existing.socketIds.add(socketId);
        existing.connected = true;
        if (trimmedName) existing.name = trimmedName;
        if (color) existing.color = color;
        if (!room.players[room.activePlayerIndex]?.connected) {
          room.activePlayerIndex = room.players.indexOf(existing);
        }
        if (room.phase === 'lobby') {
          room.phase = 'playing';
        }
        if (room.config.continuousMode && room.phase === 'playing' && !room.turnActive) {
          room.turnActive = true;
          room.turnStartedAt = Date.now();
          room.turnEndsAt = null;
        }
        return {
          ok: true,
          playerId: existing.id,
          pairToken: existing.pairToken,
          playerName: existing.name,
          playerColor: existing.color,
          state: this.toPublicState(room),
        };
      }
    }

    const cleanName = trimmedName || 'Jugador';
    const playerId = crypto.randomUUID().slice(0, 8);
    const nextPairToken = crypto.randomBytes(12).toString('hex');
    const player: PlayerInternal = {
      id: playerId,
      socketIds: new Set([socketId]),
      pairToken: nextPairToken,
      name: cleanName,
      color: color || '#F24E1E',
      connected: true,
      hits: 0,
      misses: 0,
      bestPower: 0,
      totalDamage: 0,
      joinedAt: Date.now(),
    };
    room.players.push(player);

    // Point activePlayerIndex to first connected participant if nobody is selected yet
    if (room.players.length === 1 || !room.players[room.activePlayerIndex]?.connected) {
      room.activePlayerIndex = room.players.length - 1;
      room.swingsLeftInTurn = room.config.swingsPerTurn;
    }

    // Stay paused (turnActive = false) until Host/Player starts the song turn,
    // unless continuousMode is enabled.
    if (room.phase === 'lobby') {
      room.phase = 'playing';
    }
    if (room.config.continuousMode && !room.turnActive) {
      room.turnActive = true;
      room.turnStartedAt = Date.now();
      room.turnEndsAt = null;
    }

    return {
      ok: true,
      playerId,
      pairToken: nextPairToken,
      playerName: player.name,
      playerColor: player.color,
      state: this.toPublicState(room),
    };
  }

  disconnectSocket(socketId: string): { roomCode: string; state: RoomState; isHost: boolean } | null {
    for (const room of this.rooms.values()) {
      if (room.hostSocketId === socketId) {
        room.lastActivityAt = Date.now();
        return { roomCode: room.code, state: this.toPublicState(room), isHost: true };
      }
      const idx = room.players.findIndex((p) => p.socketIds.has(socketId));
      if (idx !== -1) {
        const player = room.players[idx];
        player.socketIds.delete(socketId);
        room.lastActivityAt = Date.now();
        if (player.socketIds.size === 0) {
          player.connected = false;
          if (idx === room.activePlayerIndex && room.phase === 'playing') {
            this.stopTurnInternal(room);
            this.selectNextConnectedPlayer(room);
          }
        }
        return { roomCode: room.code, state: this.toPublicState(room), isHost: false };
      }
    }
    return null;
  }

  updateConfig(code: string, patch: Partial<PinataConfig>): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room) return null;

    const durabilityChanged = patch.durability && patch.durability !== room.config.durability;
    const presetChanged =
      (patch.presetId && patch.presetId !== room.config.presetId) ||
      Boolean(patch.customData && patch.customData !== room.config.customData);

    room.config = { ...room.config, ...patch };
    room.lastActivityAt = Date.now();

    // If the piñata was broken and host picks a new piñata style/photo, automatically hang it fresh!
    if (room.phase === 'broken' && presetChanged) {
      return this.restartRound(room.code);
    }

    if (durabilityChanged || (presetChanged && room.totalHitsReceived === 0)) {
      const nextMax = rollDurabilityHp(room.config.durability, this.rng);
      room.maxHp = nextMax;
      room.currentHp = nextMax;
    }
    if (patch.swingsPerTurn && room.swingsLeftInTurn > patch.swingsPerTurn) {
      room.swingsLeftInTurn = patch.swingsPerTurn;
    }

    if (patch.continuousMode === true && room.phase === 'playing') {
      if (room.players.some((p) => p.connected)) {
        room.turnActive = true;
        room.turnStartedAt = Date.now();
        room.turnEndsAt = null;
      }
    } else if (patch.continuousMode === false && room.turnActive && room.turnEndsAt === null) {
      this.stopTurnInternal(room);
    }

    return this.toPublicState(room);
  }

  /** Host presses the Start Turn button to launch the song & enable the active player's stick */
  startTurn(code: string, durationSec?: number, now: number = Date.now()): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room || room.phase === 'broken') return null;

    // Ensure a connected player is selected
    if (!room.players[room.activePlayerIndex]?.connected) {
      this.selectNextConnectedPlayer(room);
    }
    if (!room.players[room.activePlayerIndex]?.connected) {
      return this.toPublicState(room);
    }

    room.phase = 'playing';
    if (!room.stats.startedAt) {
      room.stats.startedAt = now;
    }

    const validDuration =
      typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 3
        ? Number(durationSec.toFixed(1))
        : room.config.turnSeconds;

    room.turnActive = true;
    room.turnStartedAt = now;
    room.turnDurationSec = validDuration;
    room.turnEndsAt = now + Math.round(validDuration * 1000);
    room.swingsLeftInTurn = room.config.swingsPerTurn;
    room.lastActivityAt = now;

    return this.toPublicState(room);
  }

  /** Sync exact YouTube video duration once player metadata resolves */
  updateTurnDuration(code: string, durationSec: number): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room || !room.turnActive || !room.turnStartedAt) return null;
    if (!Number.isFinite(durationSec) || durationSec <= 3) return null;

    const cleanDur = Number(durationSec.toFixed(1));
    room.turnDurationSec = cleanDur;
    room.turnEndsAt = room.turnStartedAt + Math.round(cleanDur * 1000);
    room.lastActivityAt = Date.now();
    return this.toPublicState(room);
  }

  /** Called when the YouTube song finishes or the Host manually ends/skips the turn */
  endTurn(code: string, options?: { advance?: boolean }): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room || room.phase === 'broken') return null;

    this.stopTurnInternal(room);
    if (options?.advance !== false && room.config.turnMode === 'queue') {
      this.selectNextConnectedPlayer(room);
    }
    room.lastActivityAt = Date.now();
    return this.toPublicState(room);
  }

  selectPlayer(code: string, playerId: string): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room) return null;
    const idx = room.players.findIndex((p) => p.id === playerId && p.connected);
    if (idx === -1) return null;

    this.stopTurnInternal(room);
    room.activePlayerIndex = idx;
    room.swingsLeftInTurn = room.config.swingsPerTurn;
    room.lastActivityAt = Date.now();
    return this.toPublicState(room);
  }

  removePlayer(code: string, playerId: string): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room) return null;
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return null;

    const wasActive = idx === room.activePlayerIndex;
    room.players.splice(idx, 1);

    if (room.players.length === 0) {
      this.stopTurnInternal(room);
      room.activePlayerIndex = 0;
      if (room.phase === 'playing') room.phase = 'lobby';
    } else if (wasActive) {
      this.stopTurnInternal(room);
      room.activePlayerIndex = idx % room.players.length;
      if (!room.players[room.activePlayerIndex]?.connected) {
        this.selectNextConnectedPlayer(room);
      }
    } else if (idx < room.activePlayerIndex) {
      room.activePlayerIndex = Math.max(0, room.activePlayerIndex - 1);
    }

    room.lastActivityAt = Date.now();
    return this.toPublicState(room);
  }

  registerSwing(
    code: string,
    playerId: string,
    swing: SwingPayload,
  ): { ok: true; event: ServerSwingEvent } | { ok: false; reason: string } {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room) return { ok: false, reason: 'Sala inexistente' };
    if (room.phase === 'broken') return { ok: false, reason: 'La piñata ya se rompió' };

    const isHostTest = playerId === 'host-demo';
    let playerName = 'Anfitrión';
    let playerColor = '#F24E1E';

    if (!isHostTest) {
      const activePlayer = room.players[room.activePlayerIndex];
      if (!activePlayer || activePlayer.id !== playerId) {
        return { ok: false, reason: 'Aún no es tu turno' };
      }
      if (!room.turnActive) {
        return { ok: false, reason: 'Espera a que inicien la canción de tu turno' };
      }
      playerName = activePlayer.name;
      playerColor = activePlayer.color;
    }

    if (room.phase === 'lobby') {
      room.phase = 'playing';
      if (!room.stats.startedAt) room.stats.startedAt = Date.now();
    }

    const clampedPower = Math.max(0.25, Math.min(1, Number(swing.power) || 0.5));
    const swingId = crypto.randomUUID().slice(0, 10);
    const normalizedSwing: SwingPayload = {
      ...swing,
      power: clampedPower,
      dirX: Math.max(-1, Math.min(1, Number(swing.dirX) || 0)),
      dirY: Math.max(-1, Math.min(1, Number(swing.dirY) || 0)),
    };

    const pending: PendingSwing = {
      swingId,
      playerId,
      playerName,
      playerColor,
      swing: normalizedSwing,
      createdAt: Date.now(),
    };
    room.pendingSwings.set(swingId, pending);
    room.lastActivityAt = Date.now();

    return {
      ok: true,
      event: {
        swingId,
        playerId,
        playerName,
        playerColor,
        swing: normalizedSwing,
      },
    };
  }

  resolveSwingEvaluation(
    code: string,
    evaluation: HostSwingEvaluation,
  ): { result: HitResultPayload; state: RoomState } | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room) return null;

    const pending = room.pendingSwings.get(evaluation.swingId);
    if (!pending) return null;
    room.pendingSwings.delete(evaluation.swingId);

    if (room.phase === 'broken') return null;

    const power = Math.max(0.25, Math.min(1, evaluation.power || pending.swing.power));
    const player = room.players.find((p) => p.id === pending.playerId);

    room.stats.totalSwings += 1;
    if (!room.stats.startedAt) room.stats.startedAt = Date.now();

    let outcome: HitOutcome = 'miss';
    let damage = 0;

    if (evaluation.hit) {
      const baseDamage = 0.65 + power * 0.85;
      const critical = evaluation.sweetSpot || power >= 0.86;
      damage = Number((critical ? baseDamage * 1.32 : baseDamage).toFixed(2));
      room.currentHp = Math.max(0, Number((room.currentHp - damage).toFixed(2)));
      room.totalHitsReceived += 1;
      room.stats.totalHits += 1;

      if (player) {
        player.hits += 1;
        player.totalDamage = Number((player.totalDamage + damage).toFixed(2));
        if (power > player.bestPower) player.bestPower = power;
      }

      if (power > room.stats.strongestHitPower) {
        room.stats.strongestHitPower = Number(power.toFixed(2));
        room.stats.strongestHitPlayer = pending.playerName;
      }

      if (room.currentHp <= 0) {
        outcome = 'break';
        room.phase = 'broken';
        this.stopTurnInternal(room);
        room.stats.breakerPlayerId = pending.playerId;
        room.stats.breakerName = pending.playerName;
        room.stats.brokenAt = Date.now();
      } else {
        outcome = critical ? 'critical' : 'hit';
      }
    } else {
      room.stats.totalMisses += 1;
      if (player) {
        player.misses += 1;
      }
    }

    // Only decrement fixed swing limit when unlimitedSwingsDuringSong is disabled
    if (room.phase === 'playing' && player && !room.config.unlimitedSwingsDuringSong) {
      room.swingsLeftInTurn = Math.max(0, room.swingsLeftInTurn - 1);
      if (room.swingsLeftInTurn <= 0) {
        this.stopTurnInternal(room);
        if (room.config.turnMode === 'queue') {
          this.selectNextConnectedPlayer(room);
        }
      }
    }

    const damageStage = computeDamageStage(room.currentHp, room.maxHp);
    const result: HitResultPayload = {
      swingId: pending.swingId,
      playerId: pending.playerId,
      playerName: pending.playerName,
      playerColor: pending.playerColor,
      outcome,
      damage,
      damageStage,
      power,
      dirX: pending.swing.dirX,
      dirY: pending.swing.dirY,
      swingsLeftInTurn: room.swingsLeftInTurn,
      source: pending.swing.source,
    };

    room.lastActivityAt = Date.now();
    return { result, state: this.toPublicState(room) };
  }

  advanceTurn(code: string): RoomState | null {
    return this.endTurn(code, { advance: true });
  }

  restartRound(code: string, configPatch?: Partial<PinataConfig>): RoomState | null {
    const room = this.rooms.get(normalizeRoomCode(code));
    if (!room) return null;

    if (configPatch) {
      room.config = { ...room.config, ...configPatch };
    }

    const maxHp = rollDurabilityHp(room.config.durability, this.rng);
    room.maxHp = maxHp;
    room.currentHp = maxHp;
    room.totalHitsReceived = 0;
    room.pendingSwings.clear();
    room.stats = emptyStats();
    this.stopTurnInternal(room);

    for (const p of room.players) {
      p.hits = 0;
      p.misses = 0;
      p.bestPower = 0;
      p.totalDamage = 0;
    }

    const hasConnected = room.players.some((p) => p.connected);
    room.phase = hasConnected ? 'playing' : 'lobby';
    room.swingsLeftInTurn = room.config.swingsPerTurn;
    if (hasConnected) {
      this.selectNextConnectedPlayer(room);
      if (room.config.continuousMode) {
        room.turnActive = true;
        room.turnStartedAt = Date.now();
        room.turnEndsAt = null;
      }
    }

    room.lastActivityAt = Date.now();
    return this.toPublicState(room);
  }

  tickTimers(now: number = Date.now()): Array<{ code: string; state: RoomState }> {
    const updated: Array<{ code: string; state: RoomState }> = [];
    for (const room of this.rooms.values()) {
      for (const [id, pending] of room.pendingSwings.entries()) {
        if (now - pending.createdAt > 5000) {
          room.pendingSwings.delete(id);
        }
      }

      // Safety fallback: end turn if YouTube ENDED event wasn't received within +2s of song duration
      if (
        room.phase === 'playing' &&
        room.turnActive &&
        room.turnEndsAt !== null &&
        now >= room.turnEndsAt + 2000
      ) {
        this.stopTurnInternal(room);
        if (room.config.turnMode === 'queue') {
          this.selectNextConnectedPlayer(room);
        }
        updated.push({ code: room.code, state: this.toPublicState(room) });
      }
    }
    return updated;
  }

  cleanupInactiveRooms(maxAgeMs: number = 2 * 60 * 60 * 1000, now: number = Date.now()): number {
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivityAt > maxAgeMs) {
        this.rooms.delete(code);
        removed++;
      }
    }
    return removed;
  }

  private stopTurnInternal(room: RoomInternal): void {
    room.turnActive = false;
    room.turnStartedAt = null;
    room.turnEndsAt = null;
    room.swingsLeftInTurn = room.config.swingsPerTurn;
  }

  private selectNextConnectedPlayer(room: RoomInternal): void {
    const n = room.players.length;
    if (n === 0) {
      room.activePlayerIndex = 0;
      return;
    }
    for (let offset = 1; offset <= n; offset++) {
      const idx = (room.activePlayerIndex + offset) % n;
      if (room.players[idx].connected) {
        room.activePlayerIndex = idx;
        room.swingsLeftInTurn = room.config.swingsPerTurn;
        return;
      }
    }
  }

  private toPublicState(room: RoomInternal): RoomState {
    const active = room.players[room.activePlayerIndex];
    const activePlayerId = active && active.connected ? active.id : null;
    return {
      code: room.code,
      title: room.title,
      phase: room.phase,
      config: room.config,
      players: room.players.map(({ socketIds, pairToken: _t, ...pub }) => ({
        ...pub,
        linkedDevices: socketIds.size,
      })),
      activePlayerIndex: room.activePlayerIndex,
      activePlayerId,
      turnActive: room.turnActive,
      turnStartedAt: room.turnStartedAt,
      turnDurationSec: room.turnDurationSec,
      swingsLeftInTurn: room.swingsLeftInTurn,
      turnEndsAt: room.turnEndsAt,
      damageStage: computeDamageStage(room.currentHp, room.maxHp),
      totalHitsReceived: room.totalHitsReceived,
      stats: { ...room.stats },
      aiStylizeAvailable: this.aiStylizeAvailable,
    };
  }
}
