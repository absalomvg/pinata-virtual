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

  it('generates 3 non-overlapping reachable strike circles in triple mode and repositions them per turn', () => {
    let seed = 0.17;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    const rig = new PhysicsRig({ difficulty: 'hard', strikeZoneMode: 'triple', rng });
    const initial = rig.getStrikeZones();

    expect(initial).toHaveLength(3);
    for (let i = 0; i < initial.length; i++) {
      // Within central reachable piñata sweep
      expect(Math.abs(initial[i].x)).toBeLessThanOrEqual(1.6);
      expect(initial[i].y).toBeGreaterThanOrEqual(0.7);
      expect(initial[i].y).toBeLessThanOrEqual(1.35);
      // Non-overlapping pairwise
      for (let j = i + 1; j < initial.length; j++) {
        const dist = Math.hypot(initial[i].x - initial[j].x, initial[i].y - initial[j].y);
        expect(dist).toBeGreaterThanOrEqual(initial[i].radius + initial[j].radius);
      }
    }

    rig.shuffleStrikeZones();
    const next = rig.getStrikeZones();
    expect(next).toHaveLength(3);

    const avgMove =
      initial.reduce((sum, z, i) => sum + Math.hypot(z.x - next[i].x, z.y - next[i].y), 0) / 3;
    expect(avgMove).toBeGreaterThan(0.15);
  });
});
