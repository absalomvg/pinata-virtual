import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  normalizeRoomCode,
  type CheckRoomAck,
  type CloseRoomAck,
  type CreateRoomAck,
  type CreateRoomPayload,
  type HostMusicControlPayload,
  type HostMusicStatePayload,
  type HostRemoteAuthAck,
  type HostRemoteAuthPayload,
  type HostRemotePairAck,
  type HostSwingEvaluation,
  type HostWebcamHitPayload,
  type JoinPlayerAck,
  type JoinPlayerPayload,
  type PinataConfig,
  type PinataPoseSync,
  type RejoinHostPayload,
  type RoomClosedPayload,
  type SwingPayload,
} from '../../shared/types.js';
import { RoomManager } from './roomManager.js';
import { MetricsStore } from './metricsStore.js';
import { createStylizeRouter } from './routes/stylize.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const app = express();

app.use(cors());
app.use(express.json({ limit: '8mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'pinata-virtual', timestamp: Date.now() });
});

const ytMetaCache = new Map<string, { title: string; author: string; thumbnailUrl: string }>();
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

app.get('/api/youtube/meta', async (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!YT_VIDEO_ID_RE.test(id)) {
    res.status(400).json({ ok: false, error: 'Invalid YouTube video ID' });
    return;
  }

  const cached = ytMetaCache.get(id);
  if (cached) {
    res.json({ ok: true, id, ...cached });
    return;
  }

  const fallbackThumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${id}`,
    )}&format=json`;
    const upstream = await fetch(oembedUrl, { signal: AbortSignal.timeout(4500) });
    if (!upstream.ok) {
      res.json({ ok: false, id, title: 'Video de YouTube', author: '', thumbnailUrl: fallbackThumb });
      return;
    }
    const data = (await upstream.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    const meta = {
      title: String(data.title || 'Video de YouTube'),
      author: String(data.author_name || ''),
      thumbnailUrl: String(data.thumbnail_url || fallbackThumb),
    };
    if (ytMetaCache.size >= 100) {
      const oldestKey = ytMetaCache.keys().next().value;
      if (oldestKey) ytMetaCache.delete(oldestKey);
    }
    ytMetaCache.set(id, meta);
    res.json({ ok: true, id, ...meta });
  } catch {
    res.json({ ok: false, id, title: 'Video de YouTube', author: '', thumbnailUrl: fallbackThumb });
  }
});

app.use('/api/pinata', createStylizeRouter());

const metrics = new MetricsStore();
void metrics.init();

function verifyAdminToken(candidate: string): boolean {
  const expected = (process.env.ADMIN_METRICS_TOKEN ?? '').trim();
  if (!expected) return process.env.NODE_ENV !== 'production';
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

app.post('/api/metrics/lab-open', (_req, res) => {
  metrics.recordLabEvent('webcam_lab_open');
  res.status(204).end();
});

app.get('/api/admin/metrics', async (req, res) => {
  const expected = (process.env.ADMIN_METRICS_TOKEN ?? '').trim();
  if (process.env.NODE_ENV === 'production' && !expected) {
    res.status(503).json({
      ok: false,
      error: 'ADMIN_METRICS_TOKEN no configurado en el servidor.',
    });
    return;
  }

  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const queryToken = String(req.query.token || '').trim();
  const provided = bearerToken || queryToken;

  if (!verifyAdminToken(provided)) {
    res.status(401).json({ ok: false, error: 'Token inválido o faltante.' });
    return;
  }

  const rawDays = Number(req.query.days || 30);
  const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(365, Math.round(rawDays))) : 30;
  const live = rooms.getLiveCounts();
  const summary = await metrics.getSummary({ days, ...live });
  res.json({ ok: true, summary });
});

// Serve built client in production
const clientDistCandidates = [
  path.resolve(__dirname, '../../../client/dist'),
  path.resolve(__dirname, '../../../../client/dist'),
  path.resolve(process.cwd(), 'client/dist'),
];
const clientDist = clientDistCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  maxHttpBufferSize: 8 * 1024 * 1024,
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const rooms = new RoomManager({
  aiStylizeAvailable: Boolean(process.env.GEMINI_API_KEY),
});

interface CameraSession {
  receiverSocketId: string;
  senderSocketId: string | null;
}

const cameraSessions = new Map<string, CameraSession>();
const CAM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCameraSessionId(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let id = '';
    for (let i = 0; i < 6; i++) {
      id += CAM_CODE_CHARS[Math.floor(Math.random() * CAM_CODE_CHARS.length)];
    }
    if (!cameraSessions.has(id)) return id;
  }
  return `C${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

io.on('connection', (socket) => {
  socket.on('room:check', (rawCode: string, ack?: (res: CheckRoomAck) => void) => {
    ack?.(rooms.checkRoom(String(rawCode || '')));
  });

  socket.on('room:create', (payload: CreateRoomPayload | undefined, ack?: (res: CreateRoomAck) => void) => {
    const { state, hostToken } = rooms.createRoom(socket.id, {
      title: payload?.title,
      config: payload?.config,
    });
    metrics.recordSessionCreated(state.code, state.config.presetId, Boolean(state.config.freePlayMode));
    socket.join(state.code);
    ack?.({ ok: true, roomCode: state.code, hostToken, state });
  });

  socket.on('room:rejoin_host', (payload: RejoinHostPayload, ack?: (res: CreateRoomAck) => void) => {
    const res = rooms.rebindHost(payload?.roomCode ?? '', socket.id, payload?.hostToken ?? '');
    if (!res.ok) {
      ack?.({
        ok: false,
        reason: res.reason,
        error:
          res.reason === 'unauthorized'
            ? 'Esta sala pertenece a otro anfitrión.'
            : 'La sala no existe o ya se cerró.',
      });
      return;
    }
    socket.join(res.state.code);
    ack?.({ ok: true, roomCode: res.state.code, hostToken: payload.hostToken, state: res.state });
    io.to(res.state.code).emit('room:state', res.state);
  });

  socket.on('room:close', (payload: { roomCode: string }, ack?: (res: CloseRoomAck) => void) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!rooms.isHost(code, socket.id)) {
      ack?.({ ok: false });
      return;
    }
    const closedPayload: RoomClosedPayload = {
      roomCode: code,
      reason: 'El anfitrión cerró la sala.',
    };
    io.to(code).emit('room:closed', closedPayload);
    rooms.closeRoom(code);
    metrics.recordSessionClosed(code);
    io.in(code).socketsLeave(code);
    ack?.({ ok: true });
  });

  socket.on('player:join', (payload: JoinPlayerPayload, ack?: (res: JoinPlayerAck) => void) => {
    const result = rooms.joinPlayer(
      payload.roomCode,
      socket.id,
      payload.name,
      payload.color,
      payload.existingPlayerId,
      payload.pairToken,
    );
    if (!result.ok) {
      ack?.({ ok: false, error: result.error });
      return;
    }
    socket.join(result.state.code);
    metrics.recordPlayerJoined(
      result.state.code,
      result.playerId,
      result.state.players.filter((p) => p.connected).length,
    );
    ack?.({
      ok: true,
      playerId: result.playerId,
      pairToken: result.pairToken,
      playerName: result.playerName,
      playerColor: result.playerColor,
      state: result.state,
    });
    io.to(result.state.code).emit('room:state', result.state);
  });

  socket.on('pinata:update_config', (payload: { roomCode: string; patch: Partial<PinataConfig> }) => {
    if (!rooms.isHostOrRemote(payload.roomCode, socket.id)) return;
    const state = rooms.updateConfig(payload.roomCode, payload.patch);
    if (state) {
      metrics.recordConfigUpdated(state.code, {
        presetId: payload.patch.presetId,
        freePlayMode: payload.patch.freePlayMode,
        usedCustom: payload.patch.presetId === 'custom' || Boolean(payload.patch.customData),
      });
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('host:create_remote_qr', (payload: { roomCode: string }, ack?: (res: HostRemotePairAck) => void) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!rooms.isHost(code, socket.id)) {
      ack?.({ ok: false, error: 'Solo el anfitrión principal puede generar este QR.' });
      return;
    }
    ack?.(rooms.createHostRemotePairToken(code));
  });

  socket.on('host:auth_remote', (payload: HostRemoteAuthPayload, ack?: (res: HostRemoteAuthAck) => void) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    const res = rooms.authenticateHostRemote(code, socket.id, {
      pairToken: payload?.pairToken,
      remoteToken: payload?.remoteToken,
    });
    if (!res.ok || !res.state) {
      ack?.(res);
      return;
    }
    socket.join(res.state.code);
    ack?.(res);
  });

  socket.on('host:music_control', (payload: HostMusicControlPayload) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !rooms.isHostOrRemote(code, socket.id)) return;
    const hostId = rooms.getHostSocketId(code);
    if (hostId) {
      io.to(hostId).emit('host:music_control', payload);
    }
  });

  socket.on('host:music_state', (payload: HostMusicStatePayload) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !rooms.isHost(code, socket.id)) return;
    const next = rooms.updateMusicState(code, payload);
    if (!next) return;
    for (const remoteId of rooms.getHostRemoteSocketIds(code)) {
      io.to(remoteId).emit('host:music_state', next);
    }
  });

  socket.on('host:strike_shuffle', (payload: { roomCode: string }) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !rooms.isHostOrRemote(code, socket.id)) return;
    const hostId = rooms.getHostSocketId(code);
    if (hostId) {
      io.to(hostId).emit('host:strike_shuffle', { roomCode: code });
    }
  });

  socket.on('round:start', (payload: { roomCode: string }) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !rooms.isHostOrRemote(code, socket.id)) return;
    const state = rooms.startRoundIntro(code);
    if (state && state.roundIntroEndsAt !== null) {
      metrics.recordRoundStarted(state.code);
      io.to(state.code).emit('room:state', state);
      io.to(state.code).emit('round:intro_started', {
        roomCode: state.code,
        endsAt: state.roundIntroEndsAt,
      });
    }
  });

  socket.on('turn:cutoff', (payload: { roomCode: string; remainingSongSec?: number }) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !rooms.isHost(code, socket.id)) return;
    const state = rooms.cutoffTurnForSongOutro(code, payload?.remainingSongSec);
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on(
    'controller:swing',
    (
      payload: { roomCode: string; playerId: string; swing: SwingPayload },
      ack?: (res: { ok: boolean; reason?: string }) => void,
    ) => {
      const code = normalizeRoomCode(payload.roomCode);
      if (payload.playerId === 'host-demo') {
        if (!rooms.isHost(code, socket.id)) {
          ack?.({ ok: false, reason: 'Solo el anfitrión puede usar el golpe de prueba' });
          return;
        }
      } else if (!rooms.isPlayerSocket(code, payload.playerId, socket.id)) {
        ack?.({ ok: false, reason: 'Jugador no autorizado' });
        return;
      }

      const registered = rooms.registerSwing(code, payload.playerId, payload.swing);
      if (!registered.ok) {
        ack?.({ ok: false, reason: registered.reason });
        return;
      }
      ack?.({ ok: true });
      const hostId = rooms.getHostSocketId(code);
      if (hostId) {
        io.to(hostId).emit('host:evaluate_swing', registered.event);
      }
    },
  );

  socket.on('host:swing_evaluated', (payload: { roomCode: string; evaluation: HostSwingEvaluation }) => {
    if (!rooms.isHost(payload.roomCode, socket.id)) return;
    const resolved = rooms.resolveSwingEvaluation(payload.roomCode, payload.evaluation);
    if (!resolved) return;

    // Broadcast hit result to entire room (Host & active phone & spectators)
    metrics.recordHit(resolved.state.code, resolved.result.source, resolved.result.outcome);
    io.to(resolved.state.code).emit('pinata:hit_result', resolved.result);
    io.to(resolved.state.code).emit('room:state', resolved.state);
  });

  socket.on('host:webcam_hit', (payload: HostWebcamHitPayload) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !rooms.isHost(code, socket.id)) return;
    const resolved = rooms.applyDirectHostHit(code, {
      power: payload.power,
      dirX: payload.dirX,
      dirY: payload.dirY,
      sweetSpot: Boolean(payload.sweetSpot),
      source: payload.source ?? 'webcam',
    });
    if (!resolved) return;

    metrics.recordHit(resolved.state.code, resolved.result.source, resolved.result.outcome);
    io.to(resolved.state.code).emit('pinata:hit_result', resolved.result);
    io.to(resolved.state.code).emit('room:state', resolved.state);
  });

  socket.on('host:pose_sync', (payload: { roomCode: string; pose: PinataPoseSync }) => {
    const code = normalizeRoomCode(payload?.roomCode ?? '');
    if (!code || !payload?.pose || !rooms.isHost(code, socket.id)) return;
    socket.to(code).volatile.emit('pinata:pose_sync', payload.pose);
  });

  socket.on('turn:start', (payload: { roomCode: string; durationSec?: number; fromMobile?: boolean }) => {
    const code = normalizeRoomCode(payload.roomCode);
    const allowed =
      rooms.isHostOrRemote(code, socket.id) ||
      (Boolean(payload.fromMobile) && rooms.isActivePlayerSocket(code, socket.id));
    if (!allowed) return;

    const state = rooms.startTurn(code, payload.durationSec);
    if (state) {
      io.to(state.code).emit('room:state', state);
      const hostId = rooms.getHostSocketId(state.code);
      if (hostId && socket.id !== hostId) {
        io.to(hostId).emit('host:play_turn_song', { roomCode: state.code });
      }
    }
  });

  socket.on('player:leave', (payload: { roomCode: string; playerId: string }) => {
    const code = normalizeRoomCode(payload.roomCode);
    const allowed =
      rooms.isPlayerSocket(code, payload.playerId, socket.id) ||
      rooms.isHostOrRemote(code, socket.id);
    if (!allowed) return;

    const state = rooms.removePlayer(code, payload.playerId);
    if (!rooms.isHostRemote(code, socket.id)) {
      socket.leave(code);
    }
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:update_duration', (payload: { roomCode: string; durationSec: number }) => {
    if (!rooms.isHost(payload.roomCode, socket.id)) return;
    const state = rooms.updateTurnDuration(payload.roomCode, payload.durationSec);
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:end', (payload: { roomCode: string; advance?: boolean }) => {
    const code = normalizeRoomCode(payload.roomCode);
    if (!rooms.isHostOrRemote(code, socket.id)) return;
    const state = rooms.endTurn(code, { advance: payload.advance });
    if (state) {
      io.to(state.code).emit('room:state', state);
      const hostId = rooms.getHostSocketId(state.code);
      if (hostId && socket.id !== hostId) {
        io.to(hostId).emit('host:stop_turn_song', { roomCode: state.code });
      }
    }
  });

  socket.on('turn:select_player', (payload: { roomCode: string; playerId: string }) => {
    const code = normalizeRoomCode(payload.roomCode);
    if (!rooms.isHostOrRemote(code, socket.id)) return;
    const state = rooms.selectPlayer(code, payload.playerId);
    if (state) {
      io.to(state.code).emit('room:state', state);
      const hostId = rooms.getHostSocketId(state.code);
      if (hostId && socket.id !== hostId) {
        io.to(hostId).emit('host:stop_turn_song', { roomCode: state.code });
      }
    }
  });

  socket.on('turn:remove_player', (payload: { roomCode: string; playerId: string }) => {
    const code = normalizeRoomCode(payload.roomCode);
    if (!rooms.isHostOrRemote(code, socket.id)) return;
    const state = rooms.removePlayer(code, payload.playerId);
    if (state) {
      io.to(state.code).emit('room:state', state);
      const hostId = rooms.getHostSocketId(state.code);
      if (hostId && socket.id !== hostId) {
        io.to(hostId).emit('host:stop_turn_song', { roomCode: state.code });
      }
    }
  });

  socket.on('turn:next', (payload: { roomCode: string }) => {
    const code = normalizeRoomCode(payload.roomCode);
    if (!rooms.isHostOrRemote(code, socket.id) && !rooms.isActivePlayerSocket(code, socket.id)) return;
    const state = rooms.advanceTurn(code);
    if (state) {
      io.to(state.code).emit('room:state', state);
      const hostId = rooms.getHostSocketId(state.code);
      if (hostId && socket.id !== hostId) {
        io.to(hostId).emit('host:stop_turn_song', { roomCode: state.code });
      }
    }
  });

  socket.on('game:restart', (payload: { roomCode: string; configPatch?: Partial<PinataConfig> }) => {
    const code = normalizeRoomCode(payload.roomCode);
    if (!rooms.isHostOrRemote(code, socket.id)) return;
    const state = rooms.restartRound(code, payload.configPatch);
    if (state) {
      io.to(state.code).emit('game:restarted', state);
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('cam:host_create', (ack?: (res: { ok: boolean; sessionId?: string }) => void) => {
    const sessionId = generateCameraSessionId();
    cameraSessions.set(sessionId, {
      receiverSocketId: socket.id,
      senderSocketId: null,
    });
    metrics.recordLabEvent('remote_cam_create');
    socket.join(`cam:${sessionId}`);
    ack?.({ ok: true, sessionId });
  });

  socket.on('cam:host_close', (payload: { sessionId: string }) => {
    const sessionId = normalizeRoomCode(payload?.sessionId ?? '');
    const session = cameraSessions.get(sessionId);
    if (!session || session.receiverSocketId !== socket.id) return;
    socket.to(`cam:${sessionId}`).emit('cam:peer_disconnected', { reason: 'host_closed' });
    cameraSessions.delete(sessionId);
    socket.leave(`cam:${sessionId}`);
  });

  socket.on(
    'cam:sender_join',
    (
      payload: { sessionId: string },
      ack?: (res: { ok: boolean; error?: string }) => void,
    ) => {
      const sessionId = normalizeRoomCode(payload?.sessionId ?? '');
      const session = cameraSessions.get(sessionId);
      if (!session) {
        ack?.({ ok: false, error: 'Sesión de cámara no encontrada o expirada.' });
        return;
      }
      if (session.senderSocketId && session.senderSocketId !== socket.id) {
        io.to(session.senderSocketId).emit('cam:peer_disconnected', { reason: 'replaced' });
      }
      session.senderSocketId = socket.id;
      metrics.recordLabEvent('remote_cam_pair');
      socket.join(`cam:${sessionId}`);
      io.to(session.receiverSocketId).emit('cam:sender_joined', { sessionId });
      ack?.({ ok: true });
    },
  );

  socket.on('cam:signal', (payload: { sessionId: string; data: unknown }) => {
    const sessionId = normalizeRoomCode(payload?.sessionId ?? '');
    const session = cameraSessions.get(sessionId);
    if (!session) return;
    if (socket.id === session.receiverSocketId && session.senderSocketId) {
      io.to(session.senderSocketId).emit('cam:signal', { sessionId, data: payload.data });
    } else if (socket.id === session.senderSocketId) {
      io.to(session.receiverSocketId).emit('cam:signal', { sessionId, data: payload.data });
    }
  });

  socket.on('disconnect', () => {
    for (const [sessionId, session] of cameraSessions.entries()) {
      if (session.receiverSocketId === socket.id) {
        if (session.senderSocketId) {
          io.to(session.senderSocketId).emit('cam:peer_disconnected', { reason: 'host_left' });
        }
        cameraSessions.delete(sessionId);
      } else if (session.senderSocketId === socket.id) {
        session.senderSocketId = null;
        io.to(session.receiverSocketId).emit('cam:peer_disconnected', { reason: 'sender_left' });
      }
    }
    const disconnected = rooms.disconnectSocket(socket.id);
    if (disconnected && !disconnected.isHost) {
      io.to(disconnected.roomCode).emit('room:state', disconnected.state);
    }
  });
});

// Round intro & turn timer ticker (4 Hz for crisp 5->0 auto-start and 19s/24s fallbacks)
setInterval(() => {
  const updates = rooms.tickTimers();
  for (const { code, state, playTurnSong, stopTurnSong } of updates) {
    io.to(code).emit('room:state', state);
    const hostId = rooms.getHostSocketId(code);
    if (hostId && playTurnSong) {
      io.to(hostId).emit('host:play_turn_song', { roomCode: code });
    } else if (hostId && stopTurnSong) {
      io.to(hostId).emit('host:stop_turn_song', { roomCode: code });
    }
  }
}, 250);

// Periodic cleanup of old rooms (every 15 min)
setInterval(() => {
  rooms.cleanupInactiveRooms(undefined, undefined, (code) => metrics.recordSessionClosed(code));
}, 15 * 60 * 1000);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🪅 Piñata Virtual server listening on http://0.0.0.0:${PORT}`);
  if (clientDist) {
    console.log(`📦 Serving production frontend from ${clientDist}`);
  }
});
