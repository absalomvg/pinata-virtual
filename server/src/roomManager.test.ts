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

  it('manages turn queue across multiple phones and breaks piñata cleanly', () => {
    // Deterministic rng=0 -> quick HP = 9
    const manager = new RoomManager({ rng: () => 0 });
    const created = manager.createRoom('host-1', {
      durability: 'quick',
      swingsPerTurn: 2,
      turnMode: 'queue',
    });

    expect(created.phase).toBe('lobby');
    expect(created.config.presetId).toBe('figma');

    const p1 = manager.joinPlayer(created.code, 'sock-1', 'Ana', '#F24E1E');
    const p2 = manager.joinPlayer(created.code, 'sock-2', 'Luis', '#1ABCFE');
    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    if (!p1.ok || !p2.ok) return;

    expect(p2.state.phase).toBe('playing');
    expect(p2.state.activePlayerId).toBe(p1.playerId);

    // Player 2 cannot swing out of turn
    const wrongTurn = manager.registerSwing(created.code, p2.playerId, {
      power: 0.9,
      dirX: 1,
      dirY: 0,
      peakOmega: 500,
      peakAccel: 22,
      source: 'gyro',
      timestamp: 1000,
    });
    expect(wrongTurn.ok).toBe(false);

    // Player 1 takes 2 swings -> turn automatically advances to Player 2
    for (let i = 0; i < 2; i++) {
      const reg = manager.registerSwing(created.code, p1.playerId, {
        power: 0.8,
        dirX: 0.7,
        dirY: 0,
        peakOmega: 550,
        peakAccel: 24,
        source: 'gyro',
        timestamp: 2000 + i * 600,
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok) return;
      const res = manager.resolveSwingEvaluation(created.code, {
        swingId: reg.event.swingId,
        playerId: p1.playerId,
        hit: true,
        sweetSpot: false,
        power: 0.8,
      });
      expect(res).not.toBeNull();
    }

    const afterTurn1 = manager.getRoomState(created.code)!;
    expect(afterTurn1.activePlayerId).toBe(p2.playerId);
    expect(afterTurn1.swingsLeftInTurn).toBe(2);

    // Keep hitting alternating turns until it breaks
    let broken = false;
    let safety = 0;
    while (!broken && safety < 25) {
      safety++;
      const cur = manager.getRoomState(created.code)!;
      const activeId = cur.activePlayerId!;
      const reg = manager.registerSwing(created.code, activeId, {
        power: 0.95,
        dirX: -0.8,
        dirY: 0,
        peakOmega: 700,
        peakAccel: 30,
        source: 'gyro',
        timestamp: 5000 + safety * 600,
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok) break;
      const res = manager.resolveSwingEvaluation(created.code, {
        swingId: reg.event.swingId,
        playerId: activeId,
        hit: true,
        sweetSpot: true,
        power: 0.95,
      });
      if (res?.result.outcome === 'break') {
        broken = true;
        expect(res.state.phase).toBe('broken');
        expect(res.state.damageStage).toBe(4);
        expect(res.state.stats.breakerPlayerId).toBe(activeId);
      }
    }

    expect(broken).toBe(true);

    // Restart keeps players connected
    const restarted = manager.restartRound(created.code)!;
    expect(restarted.phase).toBe('playing');
    expect(restarted.damageStage).toBe(0);
    expect(restarted.players.length).toBe(2);
  });
});
