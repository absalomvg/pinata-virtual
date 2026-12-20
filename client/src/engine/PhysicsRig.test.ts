import { describe, expect, it } from 'vitest';
import { PhysicsRig } from './PhysicsRig';

describe('PhysicsRig', () => {
  it('always hits when evasion difficulty is off', () => {
    const rig = new PhysicsRig({ difficulty: 'off' });
    rig.step(0.016);
    const res = rig.evaluateSwing(0.8, 0, 0.9);
    expect(res.hit).toBe(true);
    expect(res.sweetSpot).toBe(true);
  });

  it('causes a miss when the rope-puller yanks the piñata high', () => {
    const rig = new PhysicsRig({ difficulty: 'hard', rng: () => 0.1 });
    rig.triggerYank();
    // Advance ~0.45s so piñata rises high out of strike zone
    for (let i = 0; i < 30; i++) {
      rig.step(0.016);
    }
    const check = rig.evaluateSwing(0.5, 0, 0.8);
    expect(check.hit).toBe(false);
  });

  it('applies pendulum impulse and squash response on hit', () => {
    const rig = new PhysicsRig({ difficulty: 'off' });
    rig.applyHitImpulse(1, 0, 0.95, true);
    const pose = rig.step(0.032);
    expect(Math.abs(pose.rotZ)).toBeGreaterThan(0.05);
    expect(Math.abs(pose.rotY)).toBeGreaterThan(0.05);
    expect(pose.motionEnergy).toBeGreaterThan(0.5);
  });

  it('uses a smaller centered strike zone in small mode than classic mode', () => {
    const classicRig = new PhysicsRig({ difficulty: 'normal', strikeZoneMode: 'classic' });
    const smallRig = new PhysicsRig({ difficulty: 'normal', strikeZoneMode: 'small' });

    const [classicZone] = classicRig.getStrikeZones();
    const [smallZone] = smallRig.getStrikeZones();

    expect(classicRig.getStrikeZones()).toHaveLength(1);
    expect(smallRig.getStrikeZones()).toHaveLength(1);
    expect(smallZone.radius).toBeLessThan(classicZone.radius * 0.7);
  });

  it('generates 3 non-overlapping triangular strike circles in triple mode with varying angles and separation', () => {
    let seed = 17;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    const rig = new PhysicsRig({ difficulty: 'hard', strikeZoneMode: 'triple', rng });
    const perimeters: number[] = [];
    let prev = rig.getStrikeZones();

    for (let turn = 0; turn < 12; turn++) {
      const zones = rig.getStrikeZones();
      expect(zones).toHaveLength(3);

      let perimeter = 0;
      for (let i = 0; i < 3; i++) {
        // Within central reachable piñata zone
        expect(Math.abs(zones[i].x)).toBeLessThanOrEqual(1.65);
        expect(zones[i].y).toBeGreaterThanOrEqual(0.36);
        expect(zones[i].y).toBeLessThanOrEqual(1.65);

        for (let j = i + 1; j < 3; j++) {
          const dist = Math.hypot(zones[i].x - zones[j].x, zones[i].y - zones[j].y);
          expect(dist).toBeGreaterThanOrEqual(zones[i].radius + zones[j].radius);
          perimeter += dist;
        }
      }

      // Non-collinear triangular shape
      const area =
        0.5 *
        Math.abs(
          (zones[1].x - zones[0].x) * (zones[2].y - zones[0].y) -
            (zones[2].x - zones[0].x) * (zones[1].y - zones[0].y),
        );
      expect(area).toBeGreaterThanOrEqual(0.3);
      perimeters.push(perimeter);

      if (turn > 0) {
        const nearestMove =
          zones.reduce(
            (sum, zb) =>
              sum + Math.min(...prev.map((za) => Math.hypot(za.x - zb.x, za.y - zb.y))),
            0,
          ) / 3;
        expect(nearestMove).toBeGreaterThan(0.2);
      }

      prev = zones;
      rig.shuffleStrikeZones();
    }

    // Variable separation across turns (not rigid identical spacing)
    const minP = Math.min(...perimeters);
    const maxP = Math.max(...perimeters);
    expect(maxP - minP).toBeGreaterThan(0.5);
  });

  it('activates all 3 triple-mode strike circles as the piñata passes over them across difficulties', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      let seed = 42;
      const rng = () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      };
      const rig = new PhysicsRig({ difficulty, strikeZoneMode: 'triple', rng });
      const zones = rig.getStrikeZones();
      expect(zones).toHaveLength(3);

      // Every circle must intersect the resting sway line y = 0.80 so it can always be hit
      for (const z of zones) {
        expect(Math.abs(z.y - 0.80)).toBeLessThan(z.radius);
      }

      const activated = new Set<number>();
      for (let step = 0; step < 14 * 60; step++) {
        const pose = rig.step(1 / 60);
        if (pose.activeZoneIndex !== -1) {
          activated.add(pose.activeZoneIndex);
        }
      }
      expect(activated.size).toBe(3);
    }
  });

  it('converts a portion of valid in-zone strikes into last-second rope-yank dodges', () => {
    // Low rng (< dodgeChance) -> valid in-zone strike is turned into a playful dodge & upward yank
    const dodgeRig = new PhysicsRig({ difficulty: 'hard', strikeZoneMode: 'classic', rng: () => 0.1 });
    dodgeRig.step(0.016);
    const dodged = dodgeRig.evaluateSwing(0.8, 0, 0.9);
    expect(dodged.hit).toBe(false);
    expect(dodged.sweetSpot).toBe(false);

    // After stepping, the piñata is actively dodging upward from the triggered yank
    let sawDodging = false;
    for (let i = 0; i < 20; i++) {
      if (dodgeRig.step(0.02).isDodging) sawDodging = true;
    }
    expect(sawDodging).toBe(true);

    // High rng (> dodgeChance) -> valid in-zone strike lands cleanly
    const hitRig = new PhysicsRig({ difficulty: 'hard', strikeZoneMode: 'classic', rng: () => 0.95 });
    hitRig.step(0.016);
    const landed = hitRig.evaluateSwing(0.8, 0, 0.9);
    expect(landed.hit).toBe(true);
    expect(landed.sweetSpot).toBe(true);

    // Off difficulty never dodges even with rng = 0
    const offRig = new PhysicsRig({ difficulty: 'off', strikeZoneMode: 'classic', rng: () => 0 });
    offRig.step(0.016);
    expect(offRig.evaluateSwing(0.8, 0, 0.9).hit).toBe(true);
  });
});
