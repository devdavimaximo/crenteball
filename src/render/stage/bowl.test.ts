import { describe, expect, it } from 'vitest';

import { HALF_WIDTH, PITCH_LENGTH } from '@/engine/domain/pitch';
import { createRng } from '@/engine/rng';

import { RING_LENGTH, ringPoint, seatCrowd, sweepRing } from './bowl';

describe('ringPoint', () => {
  it('is a closed, continuous loop with no jumps at the corners', () => {
    const step = 0.5;
    for (let s = 0; s < RING_LENGTH; s += step) {
      const a = ringPoint(s, 0);
      const b = ringPoint(s + step, 0);
      expect(Math.hypot(a.x - b.x, a.z - b.z), `at ${String(s)}`).toBeLessThanOrEqual(step + 1e-6);
    }
  });

  it('never crosses the touchlines', () => {
    for (let s = 0; s < RING_LENGTH; s += 1) {
      const p = ringPoint(s, 0);
      const inside = Math.abs(p.x) < HALF_WIDTH && p.z > 0 && p.z < PITCH_LENGTH;
      expect(inside, `at ${String(s)}`).toBe(false);
    }
  });

  it('moves away from the pitch as the offset grows', () => {
    const near = ringPoint(20, 0);
    const far = ringPoint(20, 10);
    expect(Math.hypot(far.x - near.x, far.z - near.z)).toBeCloseTo(10, 6);
    expect(far.z).toBeLessThan(near.z);
  });
});

describe('sweepRing', () => {
  it('faces the pitch, so the stands are not invisible from inside', () => {
    const { positions, normals } = sweepRing([[0, 0], [0, 5]], 40);
    const centre = [0, PITCH_LENGTH / 2];
    for (let i = 0; i < positions.length; i += 3) {
      const inwardX = centre[0]! - positions[i]!;
      const inwardZ = centre[1]! - positions[i + 2]!;
      expect(inwardX * normals[i]! + inwardZ * normals[i + 2]!).toBeGreaterThan(0);
    }
  });
});

describe('seatCrowd', () => {
  it('seats the crowd asked for, one person per seat, the same way each time', () => {
    const crowd = seatCrowd(3000, createRng(3));
    expect(crowd).toHaveLength(3000);
    expect(new Set(crowd.map((seat) => seat.position.join())).size).toBe(3000);
    expect(seatCrowd(3000, createRng(3))).toEqual(crowd);
  });
});
