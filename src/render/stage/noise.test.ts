import { describe, expect, it } from 'vitest';

import { fbmField, packSurface, tileableNoise } from './noise';

const OPTIONS = { size: 32, cellsX: 4, cellsY: 4, octaves: 3, seed: 7 };

describe('tileableNoise', () => {
  it('repeats seamlessly, so the pitch shows no grid of seams', () => {
    for (const v of [0, 0.13, 0.5, 0.97]) {
      expect(tileableNoise(0, v, 8, 8, 1)).toBeCloseTo(tileableNoise(1, v, 8, 8, 1), 10);
      expect(tileableNoise(v, 0, 8, 8, 1)).toBeCloseTo(tileableNoise(v, 1, 8, 8, 1), 10);
    }
  });
});

describe('fbmField', () => {
  it('is deterministic, and changes with the seed', () => {
    expect(fbmField(OPTIONS)).toEqual(fbmField(OPTIONS));
    expect(fbmField(OPTIONS)).not.toEqual(fbmField({ ...OPTIONS, seed: 8 }));
  });

  it('fills the whole 0..1 range', () => {
    const field = fbmField(OPTIONS);
    expect(Math.min(...field)).toBeCloseTo(0, 6);
    expect(Math.max(...field)).toBeCloseTo(1, 6);
  });
});

describe('packSurface', () => {
  it('encodes a flat field as a normal pointing straight up', () => {
    const flat = new Float32Array(16).fill(0.5);
    const packed = packSurface(flat, flat, 4, 10);
    expect([...packed.slice(0, 4)]).toEqual([128, 128, 128, 128]);
  });

  it('tilts the normal away from a rising slope', () => {
    const ramp = Float32Array.from({ length: 64 }, (_, i) => (i % 8) / 8);
    const packed = packSurface(ramp, ramp, 8, 4);
    expect(packed[(8 * 3 + 3) * 4]).toBeLessThan(128);
  });
});
