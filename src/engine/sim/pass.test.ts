import { describe, expect, it } from 'vitest';

import { assistChance } from './pass';

const BOX = { x: 2, y: 8 };
const MIDFIELD = { x: 2, y: 40 };

describe('assistChance', () => {
  it('makes a ball into the box worth something, and a sideways one nothing', () => {
    expect(assistChance(BOX, false, 50)).toBeGreaterThan(0);
    expect(assistChance(MIDFIELD, false, 50)).toBe(0);
  });

  it('rates a cross met in the box above one met outside it', () => {
    expect(assistChance(BOX, true, 50)).toBeGreaterThan(assistChance(MIDFIELD, true, 50));
  });

  it('rewards a better passer', () => {
    expect(assistChance(BOX, false, 90)).toBeGreaterThan(assistChance(BOX, false, 30));
  });

  it('stays a probability', () => {
    for (const passing of [1, 99]) expect(assistChance(BOX, false, passing)).toBeLessThan(1);
  });
});
