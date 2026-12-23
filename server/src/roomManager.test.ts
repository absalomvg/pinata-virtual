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

    // Host clicks "Iniciar turno de Ana" — default local song caps hitting window at 19s
    const started = manager.startTurn(created.code, 38, 10_000)!;
    expect(started.turnActive).toBe(true);
    expect(started.turnDurationSec).toBe(19);
    expect(started.turnEndsAt).toBe(29_000);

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

  it('supports single-use Host Remote QR auth, replay rejection, reconnect, and dual remote+player disconnect', () => {
    const manager = new RoomManager({ rng: () => 0.3 });
    const { state } = manager.createRoom('host-screen', { title: 'Control Remoto' });

    // Never leak remote secrets in public RoomState
    expect('hostRemoteToken' in state).toBe(false);
    expect('pendingRemotePairToken' in state).toBe(false);

    const qr = manager.createHostRemotePairToken(state.code, 10_000);
    expect(qr.ok).toBe(true);
    expect(qr.pairToken).toBeTruthy();

    // Invalid token rejected
    const bad = manager.authenticateHostRemote(state.code, 'evil-sock', { pairToken: 'nope' }, 11_000);
    expect(bad.ok).toBe(false);
    expect(manager.isHostOrRemote(state.code, 'evil-sock')).toBe(false);

    // Valid single-use QR authorizes remote socket (but NOT primary isHost)
    const ok = manager.authenticateHostRemote(state.code, 'remote-1', { pairToken: qr.pairToken }, 12_000);
    expect(ok.ok).toBe(true);
    expect(ok.remoteToken).toBeTruthy();
    expect(manager.isHost(state.code, 'remote-1')).toBe(false);
    expect(manager.isHostRemote(state.code, 'remote-1')).toBe(true);
    expect(manager.isHostOrRemote(state.code, 'remote-1')).toBe(true);

    // Replay of consumed single-use QR is rejected
    const replay = manager.authenticateHostRemote(state.code, 'remote-2', { pairToken: qr.pairToken }, 13_000);
    expect(replay.ok).toBe(false);

    // Remote host also registers as a player on the same socket
    const joined = manager.joinPlayer(state.code, 'remote-1', 'Absa', '#D91E63');
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    // Disconnect removes BOTH remote authorization and player connection
    const drop = manager.disconnectSocket('remote-1');
    expect(drop).not.toBeNull();
    expect(drop!.isHost).toBe(false);
    expect(drop!.state.players[0].connected).toBe(false);
    expect(manager.isHostRemote(state.code, 'remote-1')).toBe(false);

    // Reconnect using saved remoteToken succeeds
    const recon = manager.authenticateHostRemote(state.code, 'remote-3', { remoteToken: ok.remoteToken }, 20_000);
    expect(recon.ok).toBe(true);
    expect(manager.isHostRemote(state.code, 'remote-3')).toBe(true);

    // Music state updates cleanly
    const ms = manager.updateMusicState(state.code, { paused: true, currentTrackIndex: 2, unlocked: true });
    expect(ms).toEqual({ roomCode: state.code, paused: true, currentTrackIndex: 2, unlocked: true });
  });

  it('runs 16s round intro, auto-starts Turn 1 once, keeps Turn 2 manual, and resets on restart', () => {
    const manager = new RoomManager({ rng: () => 0.1 });
    const { state } = manager.createRoom('host-1');
    const p1 = manager.joinPlayer(state.code, 's1', 'Ana', '#C82829');
    const p2 = manager.joinPlayer(state.code, 's2', 'Luis', '#1E6FA8');
    expect(p1.ok && p2.ok).toBe(true);
    if (!p1.ok || !p2.ok) return;

    expect(p1.state.roundStarted).toBe(false);
    expect(p1.state.roundIntroEndsAt).toBeNull();

    const intro = manager.startRoundIntro(state.code, 16_000, 100_000)!;
    expect(intro.roundIntroEndsAt).toBe(116_000);
    expect(intro.roundStarted).toBe(false);
    expect(intro.turnActive).toBe(false);

    // Second call while intro is running is ignored
    expect(manager.startRoundIntro(state.code, 16_000, 101_000)).toBeNull();

    // Before 16s elapsed, nothing starts
    expect(manager.tickTimers(115_900)).toEqual([]);

    // At 16s, ticker completes intro and auto-starts Turn 1 with playTurnSong flag
    const ticks = manager.tickTimers(116_000);
    expect(ticks.length).toBe(1);
    expect(ticks[0].playTurnSong).toBe(true);
    expect(ticks[0].state.roundStarted).toBe(true);
    expect(ticks[0].state.roundIntroEndsAt).toBeNull();
    expect(ticks[0].state.turnActive).toBe(true);
    expect(ticks[0].state.activePlayerId).toBe(p1.playerId);

    // After Turn 1 ends, Turn 2 waits for manual click (turnActive = false)
    const afterT1 = manager.endTurn(state.code, { advance: true })!;
    expect(afterT1.roundStarted).toBe(true);
    expect(afterT1.turnActive).toBe(false);
    expect(afterT1.activePlayerId).toBe(p2.playerId);

    // Restart resets roundStarted so "Iniciar ronda" appears again
    const restarted = manager.restartRound(state.code)!;
    expect(restarted.roundStarted).toBe(false);
    expect(restarted.roundIntroEndsAt).toBeNull();
  });

  it('cuts off default song hitting window at 19s, blocks swings during outro, and advances at 24s while preserving custom YouTube durations', () => {
    const manager = new RoomManager({ rng: () => 0.1 });
    const { state } = manager.createRoom('host-1');
    const p1 = manager.joinPlayer(state.code, 's1', 'Ana', '#C82829');
    const p2 = manager.joinPlayer(state.code, 's2', 'Luis', '#1E6FA8');
    expect(p1.ok && p2.ok).toBe(true);
    if (!p1.ok || !p2.ok) return;

    // Default song caps hitting duration at 19s even if metadata claims 30s
    const started = manager.startTurn(state.code, 30, 1_000)!;
    expect(started.turnDurationSec).toBe(19);
    expect(started.turnEndsAt).toBe(20_000);

    const updated = manager.updateTurnDuration(state.code, 24)!;
    expect(updated.turnDurationSec).toBe(19);

    // At second 19, cutoff disables swings WITHOUT advancing activePlayerId yet
    const outro = manager.cutoffTurnForSongOutro(state.code, 5, 20_000)!;
    expect(outro.turnActive).toBe(false);
    expect(outro.turnSongOutro).toBe(true);
    expect(outro.turnSongOutroEndsAt).toBe(25_000);
    expect(outro.activePlayerId).toBe(p1.playerId);

    const blockedSwing = manager.registerSwing(state.code, p1.playerId, {
      power: 0.9,
      dirX: 1,
      dirY: 0,
      peakOmega: 500,
      peakAccel: 22,
      source: 'gyro',
      timestamp: 21_000,
    });
    expect(blockedSwing.ok).toBe(false);

    // Fallback ticker advances after outro finishes
    const outroTick = manager.tickTimers(26_600);
    expect(outroTick.length).toBe(1);
    expect(outroTick[0].stopTurnSong).toBe(true);
    expect(outroTick[0].state.turnSongOutro).toBe(false);
    expect(outroTick[0].state.activePlayerId).toBe(p2.playerId);

    // Custom YouTube song keeps its full duration (no 19s cap)
    manager.updateConfig(state.code, { turnYoutubeVideoId: 'dQw4w9WgXcQ' });
    const customTurn = manager.startTurn(state.code, 38, 30_000)!;
    expect(customTurn.turnDurationSec).toBe(38);
    expect(customTurn.turnEndsAt).toBe(68_000);
  });

  it('resets pre-round test damage when starting a round and disables host-demo and out-of-turn keyboard swings', () => {
    const manager = new RoomManager({ rng: () => 0 });
    const { state } = manager.createRoom('host-1', { config: { durability: 'quick' } });
    const p1 = manager.joinPlayer(state.code, 's1', 'Ana', '#C82829');
    const p2 = manager.joinPlayer(state.code, 's2', 'Luis', '#1E6FA8');
    expect(p1.ok && p2.ok).toBe(true);
    if (!p1.ok || !p2.ok) return;

    const swingPayload = {
      power: 0.9,
      dirX: 1,
      dirY: 0,
      peakOmega: 540,
      peakAccel: 24,
      source: 'keyboard' as const,
      timestamp: 1000,
    };

    // Host test swing works BEFORE round starts and damages the piñata
    for (let i = 0; i < 3; i++) {
      const reg = manager.registerSwing(state.code, 'host-demo', swingPayload);
      expect(reg.ok).toBe(true);
      if (!reg.ok) return;
      manager.resolveSwingEvaluation(state.code, {
        swingId: reg.event.swingId,
        playerId: 'host-demo',
        hit: true,
        sweetSpot: true,
        power: 0.9,
      });
    }
    const damaged = manager.getRoomState(state.code)!;
    expect(damaged.totalHitsReceived).toBe(3);
    expect(damaged.damageStage).toBeGreaterThan(0);

    // Starting the round MUST reset piñata fresh (damageStage 0, 0 hits, clean stats)
    const intro = manager.startRoundIntro(state.code, 16_000, 10_000)!;
    expect(intro.totalHitsReceived).toBe(0);
    expect(intro.damageStage).toBe(0);
    expect(intro.stats.totalSwings).toBe(0);
    expect(intro.stats.totalHits).toBe(0);

    // During intro: BOTH host-demo and players' keyboard swings are rejected
    expect(manager.registerSwing(state.code, 'host-demo', swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p1.playerId, swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p2.playerId, swingPayload).ok).toBe(false);

    // Turn 1 starts: ONLY active player (p1) can swing; host-demo and p2 are blocked
    manager.tickTimers(26_000);
    expect(manager.registerSwing(state.code, 'host-demo', swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p2.playerId, swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p1.playerId, swingPayload).ok).toBe(true);

    // During outro: nobody can swing (not host-demo, not p1, not p2)
    manager.cutoffTurnForSongOutro(state.code, 5, 45_000);
    expect(manager.registerSwing(state.code, 'host-demo', swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p1.playerId, swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p2.playerId, swingPayload).ok).toBe(false);

    // Between turns (after outro ends, roundStarted is still true): host-demo stays disabled
    manager.endTurn(state.code, { advance: true });
    expect(manager.registerSwing(state.code, 'host-demo', swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p1.playerId, swingPayload).ok).toBe(false);
    expect(manager.registerSwing(state.code, p2.playerId, swingPayload).ok).toBe(false);

    // After restartRound (new piñata), host-demo test swings work again until the next round starts
    manager.restartRound(state.code);
    expect(manager.registerSwing(state.code, 'host-demo', swingPayload).ok).toBe(true);
  });

  it('supports free-play timed turns with zero registered players and direct webcam hits', () => {
    const manager = new RoomManager({ rng: () => 0.1 });
    const { state } = manager.createRoom('host-1', { config: { durability: 'quick' } });

    // Default freePlayMode=false still rejects starting a round with 0 players
    expect(manager.startRoundIntro(state.code, 16_000, 1000)).toBeNull();

    // Enable freePlayMode
    manager.updateConfig(state.code, { freePlayMode: true });
    const intro = manager.startRoundIntro(state.code, 16_000, 1000);
    expect(intro).not.toBeNull();
    expect(intro!.freePlayTurnNumber).toBe(1);

    // Complete intro -> timed Turn 1 starts automatically
    const started = manager.completeRoundIntro(state.code, 17_000);
    expect(started).not.toBeNull();
    expect(started!.turnActive).toBe(true);
    expect(started!.turnEndsAt).not.toBeNull();
    expect(started!.freePlayTurnNumber).toBe(1);

    // Direct webcam hit during Turn 1 attributes damage to "Turno 1"
    const h1 = manager.applyDirectHostHit(state.code, {
      power: 0.85,
      dirX: 0.9,
      dirY: 0.1,
      sweetSpot: true,
      source: 'webcam',
    });
    expect(h1).not.toBeNull();
    expect(h1!.result.playerName).toBe('Turno 1');
    expect(h1!.result.source).toBe('webcam');
    expect(h1!.result.outcome).toBe('critical');
    expect(h1!.state.totalHitsReceived).toBe(1);

    // Cutoff to outro blocks hits
    manager.cutoffTurnForSongOutro(state.code, 5, 36_000);
    expect(
      manager.applyDirectHostHit(state.code, {
        power: 0.8,
        dirX: 0.5,
        dirY: 0,
        sweetSpot: false,
      }),
    ).toBeNull();

    // Advancing after outro increments freePlayTurnNumber to 2
    const next = manager.endTurn(state.code, { advance: true });
    expect(next).not.toBeNull();
    expect(next!.freePlayTurnNumber).toBe(2);

    // Start Turn 2 and keep hitting until piñata breaks
    manager.startTurn(state.code, undefined, 45_000);
    let broken = false;
    for (let i = 0; i < 25; i++) {
      const res = manager.applyDirectHostHit(state.code, {
        power: 0.95,
        dirX: -0.9,
        dirY: 0.2,
        sweetSpot: true,
        source: 'webcam',
      });
      if (res?.result.outcome === 'break') {
        expect(res.result.playerName).toBe('Turno 2');
        broken = true;
        break;
      }
    }
    expect(broken).toBe(true);
  });

  it('attributes applyDirectHostHit to the active connected player when registered', () => {
    const manager = new RoomManager({ rng: () => 0.2 });
    const { state } = manager.createRoom('host-1');
    const p = manager.joinPlayer(state.code, 'sock-1', 'Mateo', '#2A7B4F');
    expect(p.ok).toBe(true);
    if (!p.ok) return;

    manager.startTurn(state.code, 30, 1000);
    const hit = manager.applyDirectHostHit(state.code, {
      power: 0.72,
      dirX: 0.8,
      dirY: 0.1,
      sweetSpot: false,
      source: 'webcam',
    });
    expect(hit).not.toBeNull();
    expect(hit!.result.playerId).toBe(p.playerId);
    expect(hit!.result.playerName).toBe('Mateo');
    expect(hit!.state.players[0].hits).toBe(1);
    expect(hit!.state.players[0].totalDamage).toBeGreaterThan(0);
  });
});
