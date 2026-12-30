import { describe, expect, it } from 'vitest';

import { chanceQuality } from './shot';
import type { Chance } from './shot';

const quality = (chance: Partial<Chance> = {}) => chanceQuality({ distance: 11, angle: 0, defenders: 0, ...chance });

describe('chanceQuality', () => {
  it('rates a tap-in above a long shot', () => {
    expect(quality({ distance: 5 })).toBeGreaterThan(quality({ distance: 28 }));
  });

  it('rates an open chance above a crowded or a tight one', () => {
    expect(quality()).toBeGreaterThan(quality({ defenders: 3 }));
    expect(quality()).toBeGreaterThan(quality({ angle: 60 }));
  });

  it('stays a probability', () => {
    for (const distance of [0, 11, 100]) {
      for (const angle of [0, 90]) {
        for (const defenders of [0, 6]) {
          const value = quality({ distance, angle, defenders });
          expect(value).toBeGreaterThan(0);
          expect(value).toBeLessThan(1);
        }
      }
    }
  });
});
