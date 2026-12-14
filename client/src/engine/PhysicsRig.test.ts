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
});
