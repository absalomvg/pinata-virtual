import { describe, expect, it } from 'vitest';
import { computeDamageStage, rollDurabilityHp, RoomManager } from './roomManager.js';

describe('RoomManager', () => {
  it('rolls randomized durability within expected preset bounds', () => {
    expect(rollDurabilityHp('quick', () => 0)).toBe(9);
    expect(rollDurabilityHp('quick', () => 1)).toBe(15);
    expect(rollDurabilityHp('classic', () => 0.5)).toBe(21.5);
    expect(rollDurabilityHp('epic', () => 1)).toBe(40);
  });

  it('computes progressive visual damage stages 0..4', () => {
    expect(computeDamageStage(20, 20)).toBe(0);
    expect(computeDamageStage(15, 20)).toBe(1);
    expect(computeDamageStage(10, 20)).toBe(2);
    expect(computeDamageStage(4, 20)).toBe(3);
    expect(computeDamageStage(0, 20)).toBe(4);
  });

  it('registers participant roster, activates turns via button for song duration, and breaks cleanly', () => {
    // Deterministic rng=0 -> quick HP = 9
    const manager = new RoomManager({ rng: () => 0 });
    const { state: created } = manager.createRoom('host-1', {
      title: 'Posada Demo',
      config: {
        durability: 'quick',
        turnMode: 'queue',
      },
    });

    expect(created.phase).toBe('lobby');
    expect(created.title).toBe('Posada Demo');
    expect(created.code).toMatch(/^\d{6}$/);
    expect(created.config.presetId).toBe('burrito');
    expect(created.config.turnYoutubeVideoId).toBe('4zpwneFV0CQ');
    expect(created.turnActive).toBe(false);

    // Two participants scan QR and register in roster
    const p1 = manager.joinPlayer(created.code, 'sock-1', 'Ana', '#F24E1E');
    const p2 = manager.joinPlayer(created.code, 'sock-2', 'Luis', '#1ABCFE');
    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    if (!p1.ok || !p2.ok) return;

    // Roster stays paused until Host presses "Iniciar turno"
    expect(p2.state.turnActive).toBe(false);
    expect(p2.state.activePlayerId).toBe(p1.playerId);

    const beforeStart = manager.registerSwing(created.code, p1.playerId, {
      power: 0.9,
      dirX: 1,
      dirY: 0,
      peakOmega: 500,
      peakAccel: 22,
      source: 'gyro',
      timestamp: 1000,
    });
    expect(beforeStart.ok).toBe(false);

    // Host clicks "Iniciar turno de Ana" with YouTube song duration (e.g. 38s)
    const started = manager.startTurn(created.code, 38, 10_000)!;
    expect(started.turnActive).toBe(true);
    expect(started.turnDurationSec).toBe(38);
    expect(started.turnEndsAt).toBe(48_000);

    // Player 2 cannot swing during Ana's song
    const wrongTurn = manager.registerSwing(created.code, p2.playerId, {
      power: 0.9,
      dirX: 1,
      dirY: 0,
      peakOmega: 500,
      peakAccel: 22,
      source: 'gyro',
      timestamp: 11_000,
    });
    expect(wrongTurn.ok).toBe(false);

    // Ana can swing multiple times while the song plays
    for (let i = 0; i < 3; i++) {
      const reg = manager.registerSwing(created.code, p1.playerId, {
        power: 0.75,
        dirX: 0.7,
        dirY: 0,
        peakOmega: 520,
        peakAccel: 23,
        source: 'gyro',
        timestamp: 12_000 + i * 700,
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok) return;
      const res = manager.resolveSwingEvaluation(created.code, {
        swingId: reg.event.swingId,
        playerId: p1.playerId,
        hit: true,
        sweetSpot: false,
        power: 0.75,
      });
      expect(res).not.toBeNull();
      expect(res!.state.turnActive).toBe(true);
    }

    // Song finishes -> Host emits turn:end -> advances to Luis and pauses for button
    const afterSong = manager.endTurn(created.code, { advance: true })!;
    expect(afterSong.turnActive).toBe(false);
    expect(afterSong.activePlayerId).toBe(p2.playerId);

    // Host starts Luis's turn -> Luis breaks the piñata
    manager.startTurn(created.code, 38, 60_000);
    let broken = false;
    for (let i = 0; i < 15 && !broken; i++) {
      const reg = manager.registerSwing(created.code, p2.playerId, {
        power: 0.95,
        dirX: -0.8,
        dirY: 0,
        peakOmega: 700,
        peakAccel: 30,
        source: 'gyro',
        timestamp: 61_000 + i * 600,
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok) break;
      const res = manager.resolveSwingEvaluation(created.code, {
        swingId: reg.event.swingId,
        playerId: p2.playerId,
        hit: true,
        sweetSpot: true,
        power: 0.95,
      });
      if (res?.result.outcome === 'break') {
        broken = true;
        expect(res.state.phase).toBe('broken');
        expect(res.state.turnActive).toBe(false);
        expect(res.state.damageStage).toBe(4);
        expect(res.state.stats.breakerPlayerId).toBe(p2.playerId);
      }
    }
    expect(broken).toBe(true);

    // Restart keeps the entire registered participant roster
    const restarted = manager.restartRound(created.code)!;
    expect(restarted.phase).toBe('playing');
    expect(restarted.turnActive).toBe(false);
    expect(restarted.damageStage).toBe(0);
    expect(restarted.players.length).toBe(2);
  });

  it('restores a player cleanly after screen-lock disconnect and reconnect', () => {
    const manager = new RoomManager({ rng: () => 0 });
    const { state: created } = manager.createRoom('host-1');
    const joined = manager.joinPlayer(created.code, 'sock-a', 'Carlos', '#F24E1E');
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    // Phone locks screen -> socket disconnects
    const disc = manager.disconnectSocket('sock-a');
    expect(disc).not.toBeNull();
    expect(disc!.state.activePlayerId).toBeNull();

    // Phone unlocks -> reconnects with new socket id & existingPlayerId
    const rejoined = manager.joinPlayer(
      created.code,
      'sock-b',
      'Carlos',
      '#F24E1E',
      joined.playerId,
    );
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) return;
    expect(rejoined.playerId).toBe(joined.playerId);
    expect(rejoined.state.players.length).toBe(1);
    expect(rejoined.state.players[0].connected).toBe(true);
    expect(rejoined.state.activePlayerId).toBe(joined.playerId);

    // Can immediately start turn and swing again
    const started = manager.startTurn(created.code, 35);
    expect(started?.turnActive).toBe(true);
    const swing = manager.registerSwing(created.code, joined.playerId, {
      power: 0.85,
      dirX: 0.6,
      dirY: 0,
      peakOmega: 540,
      peakAccel: 24,
      source: 'gyro',
      timestamp: 1000,
    });
    expect(swing.ok).toBe(true);
  });

  it('generates 6-digit PINs, normalizes spaces, and isolates simultaneous rooms', () => {
    let tick = 0;
    const manager = new RoomManager({
      rng: () => {
        tick += 0.17;
        return tick % 1;
      },
    });

    const roomA = manager.createRoom('host-a', { title: 'Sala A', config: { durability: 'quick' } });
    const roomB = manager.createRoom('host-b', { title: 'Sala B', config: { durability: 'epic' } });

    expect(roomA.state.code).toMatch(/^\d{6}$/);
    expect(roomB.state.code).toMatch(/^\d{6}$/);
    expect(roomA.state.code).not.toBe(roomB.state.code);

    const spacedPinA = `${roomA.state.code.slice(0, 3)} ${roomA.state.code.slice(3)}`;
    expect(manager.getRoomState(spacedPinA)?.title).toBe('Sala A');

    const pA = manager.joinPlayer(spacedPinA, 'sock-a1', 'Sofi', '#F24E1E');
    const pB = manager.joinPlayer(roomB.state.code, 'sock-b1', 'Mateo', '#1ABCFE');
    expect(pA.ok && pB.ok).toBe(true);
    if (!pA.ok || !pB.ok) return;

    expect(manager.getRoomState(roomA.state.code)?.players.map((p) => p.name)).toEqual(['Sofi']);
    expect(manager.getRoomState(roomB.state.code)?.players.map((p) => p.name)).toEqual(['Mateo']);
    expect(manager.isHost(roomA.state.code, 'host-a')).toBe(true);
    expect(manager.isHost(roomA.state.code, 'host-b')).toBe(false);
    expect(manager.isActivePlayerSocket(roomA.state.code, 'sock-a1')).toBe(true);
    expect(manager.isActivePlayerSocket(roomA.state.code, 'sock-b1')).toBe(false);
  });

  it('validates hostToken on rebindHost and does not leak hostToken in public RoomState', () => {
    const manager = new RoomManager({ rng: () => 0.25 });
    const { state, hostToken } = manager.createRoom('host-1', { title: 'Privada' });

    expect('hostToken' in state).toBe(false);

    const wrong = manager.rebindHost(state.code, 'host-2', 'wrong-token');
    expect(wrong).toEqual({ ok: false, reason: 'unauthorized' });

    const missing = manager.rebindHost('999999', 'host-2', hostToken);
    expect(missing).toEqual({ ok: false, reason: 'not_found' });

    const ok = manager.rebindHost(state.code, 'host-2', hostToken);
    expect(ok.ok).toBe(true);
    expect(manager.isHost(state.code, 'host-1')).toBe(false);
    expect(manager.isHost(state.code, 'host-2')).toBe(true);
  });

  it('supports checkRoom and deletes all room state on closeRoom', () => {
    const manager = new RoomManager({ rng: () => 0.4 });
    const { state } = manager.createRoom('host-1', { title: 'Viernes' });
    manager.joinPlayer(state.code, 'sock-1', 'Valeria', '#A259FF');

    const spaced = `${state.code.slice(0, 3)} ${state.code.slice(3)}`;
    expect(manager.checkRoom(spaced)).toEqual({
      exists: true,
      code: state.code,
      title: 'Viernes',
      playerCount: 1,
      phase: 'playing',
    });

    expect(manager.closeRoom(spaced)).toBe(true);
    expect(manager.closeRoom(spaced)).toBe(false);
    expect(manager.checkRoom(state.code)).toEqual({ exists: false });
    expect(manager.getRoomState(state.code)).toBeNull();
  });

  it('pairs a second device with pairToken for dual control without leaking pairToken', () => {
    const manager = new RoomManager({ rng: () => 0.1 });
    const { state } = manager.createRoom('host-1', { title: 'Meet' });

    const laptop = manager.joinPlayer(state.code, 'sock-laptop', 'Ana', '#C82829');
    expect(laptop.ok).toBe(true);
    if (!laptop.ok) return;

    // pairToken must never be exposed in public RoomState
    expect('pairToken' in laptop.state.players[0]).toBe(false);
    expect(laptop.state.players[0].linkedDevices).toBe(1);

    // Invalid pairToken is rejected without duplicating or hijacking
    const badPair = manager.joinPlayer(
      state.code,
      'sock-phone',
      '',
      '',
      laptop.playerId,
      'bad-token',
    );
    expect(badPair.ok).toBe(false);
    expect(manager.getRoomState(state.code)?.players.length).toBe(1);
    expect(manager.isPlayerSocket(state.code, laptop.playerId, 'sock-phone')).toBe(false);

    // Valid pairToken links phone socket to the same player
    const phone = manager.joinPlayer(
      state.code,
      'sock-phone',
      '',
      '',
      laptop.playerId,
      laptop.pairToken,
    );
    expect(phone.ok).toBe(true);
    if (!phone.ok) return;
    expect(phone.playerId).toBe(laptop.playerId);
    expect(phone.playerName).toBe('Ana');
    expect(phone.playerColor).toBe('#C82829');
    expect(phone.state.players.length).toBe(1);
    expect(phone.state.players[0].linkedDevices).toBe(2);
    expect(manager.isPlayerSocket(state.code, laptop.playerId, 'sock-laptop')).toBe(true);
    expect(manager.isPlayerSocket(state.code, laptop.playerId, 'sock-phone')).toBe(true);
    expect(manager.isActivePlayerSocket(state.code, 'sock-laptop')).toBe(true);
    expect(manager.isActivePlayerSocket(state.code, 'sock-phone')).toBe(true);

    // Both keyboard and gyro swings succeed and preserve source on HitResultPayload
    manager.startTurn(state.code, 40, 1000);
    const kSwing = manager.registerSwing(state.code, laptop.playerId, {
      power: 0.7,
      dirX: 0.8,
      dirY: -0.1,
      peakOmega: 440,
      peakAccel: 19,
      source: 'keyboard',
      timestamp: 1500,
    });
    expect(kSwing.ok).toBe(true);
    if (!kSwing.ok) return;
    const kRes = manager.resolveSwingEvaluation(state.code, {
      swingId: kSwing.event.swingId,
      playerId: laptop.playerId,
      hit: true,
      sweetSpot: false,
      power: 0.7,
    });
    expect(kRes?.result.source).toBe('keyboard');

    const gSwing = manager.registerSwing(state.code, laptop.playerId, {
      power: 0.85,
      dirX: -0.7,
      dirY: 0,
      peakOmega: 560,
      peakAccel: 26,
      source: 'gyro',
      timestamp: 2200,
    });
    expect(gSwing.ok).toBe(true);
    if (!gSwing.ok) return;
    const gRes = manager.resolveSwingEvaluation(state.code, {
      swingId: gSwing.event.swingId,
      playerId: laptop.playerId,
      hit: true,
      sweetSpot: false,
      power: 0.85,
    });
    expect(gRes?.result.source).toBe('gyro');
  });

  it('keeps player connected and turn active on partial disconnect until last socket drops', () => {
    const manager = new RoomManager({ rng: () => 0.2 });
    const { state } = manager.createRoom('host-1');

    const laptop = manager.joinPlayer(state.code, 'sock-laptop', 'Sofi', '#1E6FA8');
    expect(laptop.ok).toBe(true);
    if (!laptop.ok) return;

    manager.joinPlayer(state.code, 'sock-phone', '', '', laptop.playerId, laptop.pairToken);
    manager.startTurn(state.code, 40, 1000);

    // Laptop closes -> phone stays connected and turn remains active!
    const firstDrop = manager.disconnectSocket('sock-laptop');
    expect(firstDrop).not.toBeNull();
    expect(firstDrop!.state.players[0].connected).toBe(true);
    expect(firstDrop!.state.players[0].linkedDevices).toBe(1);
    expect(firstDrop!.state.activePlayerId).toBe(laptop.playerId);
    expect(firstDrop!.state.turnActive).toBe(true);

    // Phone drops too -> player becomes disconnected and turn stops
    const secondDrop = manager.disconnectSocket('sock-phone');
    expect(secondDrop).not.toBeNull();
    expect(secondDrop!.state.players[0].connected).toBe(false);
    expect(secondDrop!.state.players[0].linkedDevices).toBe(0);
    expect(secondDrop!.state.activePlayerId).toBeNull();
    expect(secondDrop!.state.turnActive).toBe(false);
  });
});
