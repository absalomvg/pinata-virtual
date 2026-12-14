import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  type CreateRoomAck,
  type HostSwingEvaluation,
  type JoinPlayerAck,
  type JoinPlayerPayload,
  type PinataConfig,
  type SwingPayload,
} from '../../shared/types.js';
import { RoomManager } from './roomManager.js';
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

app.use('/api/pinata', createStylizeRouter());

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

io.on('connection', (socket) => {
  socket.on('room:create', (initialConfig: Partial<PinataConfig> | undefined, ack?: (res: CreateRoomAck) => void) => {
    const state = rooms.createRoom(socket.id, initialConfig);
    socket.join(state.code);
    ack?.({ ok: true, roomCode: state.code, state });
  });

  socket.on('room:rejoin_host', (roomCode: string, ack?: (res: CreateRoomAck) => void) => {
    const state = rooms.rebindHost(roomCode, socket.id);
    if (!state) {
      const fresh = rooms.createRoom(socket.id);
      socket.join(fresh.code);
      ack?.({ ok: true, roomCode: fresh.code, state: fresh });
      return;
    }
    socket.join(state.code);
    ack?.({ ok: true, roomCode: state.code, state });
    io.to(state.code).emit('room:state', state);
  });

  socket.on('player:join', (payload: JoinPlayerPayload, ack?: (res: JoinPlayerAck) => void) => {
    const result = rooms.joinPlayer(
      payload.roomCode,
      socket.id,
      payload.name,
      payload.color,
      payload.existingPlayerId,
    );
    if (!result.ok) {
      ack?.({ ok: false, error: result.error });
      return;
    }
    socket.join(result.state.code);
    ack?.({ ok: true, playerId: result.playerId, state: result.state });
    io.to(result.state.code).emit('room:state', result.state);
  });

  socket.on('pinata:update_config', (payload: { roomCode: string; patch: Partial<PinataConfig> }) => {
    const state = rooms.updateConfig(payload.roomCode, payload.patch);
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
      const registered = rooms.registerSwing(payload.roomCode, payload.playerId, payload.swing);
      if (!registered.ok) {
        ack?.({ ok: false, reason: registered.reason });
        return;
      }
      ack?.({ ok: true });
      const hostId = rooms.getHostSocketId(payload.roomCode);
      if (hostId) {
        io.to(hostId).emit('host:evaluate_swing', registered.event);
      }
    },
  );

  socket.on('host:swing_evaluated', (payload: { roomCode: string; evaluation: HostSwingEvaluation }) => {
    const resolved = rooms.resolveSwingEvaluation(payload.roomCode, payload.evaluation);
    if (!resolved) return;

    // Broadcast hit result to entire room (Host & active phone & spectators)
    io.to(resolved.state.code).emit('pinata:hit_result', resolved.result);
    io.to(resolved.state.code).emit('room:state', resolved.state);
  });

  socket.on('turn:start', (payload: { roomCode: string; durationSec?: number; fromMobile?: boolean }) => {
    const state = rooms.startTurn(payload.roomCode, payload.durationSec);
    if (state) {
      io.to(state.code).emit('room:state', state);
      if (payload.fromMobile) {
        const hostId = rooms.getHostSocketId(state.code);
        if (hostId) {
          io.to(hostId).emit('host:play_turn_song', { roomCode: state.code });
        }
      }
    }
  });

  socket.on('player:leave', (payload: { roomCode: string; playerId: string }) => {
    const state = rooms.removePlayer(payload.roomCode, payload.playerId);
    socket.leave(payload.roomCode.toUpperCase());
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:update_duration', (payload: { roomCode: string; durationSec: number }) => {
    const state = rooms.updateTurnDuration(payload.roomCode, payload.durationSec);
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:end', (payload: { roomCode: string; advance?: boolean }) => {
    const state = rooms.endTurn(payload.roomCode, { advance: payload.advance });
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:select_player', (payload: { roomCode: string; playerId: string }) => {
    const state = rooms.selectPlayer(payload.roomCode, payload.playerId);
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:remove_player', (payload: { roomCode: string; playerId: string }) => {
    const state = rooms.removePlayer(payload.roomCode, payload.playerId);
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('turn:next', (payload: { roomCode: string }) => {
    const state = rooms.advanceTurn(payload.roomCode);
    if (state) {
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('game:restart', (payload: { roomCode: string; configPatch?: Partial<PinataConfig> }) => {
    const state = rooms.restartRound(payload.roomCode, payload.configPatch);
    if (state) {
      io.to(state.code).emit('game:restarted', state);
      io.to(state.code).emit('room:state', state);
    }
  });

  socket.on('disconnect', () => {
    const disconnected = rooms.disconnectSocket(socket.id);
    if (disconnected && !disconnected.isHost) {
      io.to(disconnected.roomCode).emit('room:state', disconnected.state);
    }
  });
});

// Turn timer ticker (1 Hz)
setInterval(() => {
  const updates = rooms.tickTimers();
  for (const { code, state } of updates) {
    io.to(code).emit('room:state', state);
  }
}, 1000);

// Periodic cleanup of old rooms (every 15 min)
setInterval(() => {
  rooms.cleanupInactiveRooms();
}, 15 * 60 * 1000);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🪅 Piñata Virtual server listening on http://0.0.0.0:${PORT}`);
  if (clientDist) {
    console.log(`📦 Serving production frontend from ${clientDist}`);
  }
});
