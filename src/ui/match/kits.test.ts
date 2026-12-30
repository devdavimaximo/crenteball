import { describe, expect, it } from 'vitest';

import { LIGA_BRASIL } from '@/content';

import { CLASH_DISTANCE, colourDistance, matchKits } from './kits';

const clubs = LIGA_BRASIL.clubs.map((club) => ({
  name: club.name,
  kit: { primary: club.colours.primary, secondary: club.colours.secondary },
}));

describe('colourDistance', () => {
  it('runs from identical to opposite', () => {
    expect(colourDistance('#1c3f94', '#1c3f94')).toBe(0);
    expect(colourDistance('#000000', '#ffffff')).toBeCloseTo(1, 1);
  });
});

describe('matchKits', () => {
  it('lets the home side keep its colours', () => {
    const [a, b] = clubs;
    expect(matchKits(a!.kit, b!.kit).home).toEqual(a!.kit);
  });

  it('leaves the visitors alone when there is no clash', () => {
    const red = { primary: '#c8102e', secondary: '#ffffff' };
    const blue = { primary: '#1c3f94', secondary: '#ffffff' };
    expect(matchKits(red, blue).away).toEqual(blue);
  });

  it('tells the sides and the keeper apart in every fixture of the league', () => {
    for (const home of clubs) {
      for (const away of clubs) {
        if (home === away) continue;
        const kits = matchKits(home.kit, away.kit);
        const label = `${home.name} x ${away.name}`;
        expect(colourDistance(kits.home.primary, kits.away.primary), label).toBeGreaterThanOrEqual(CLASH_DISTANCE);
        expect(colourDistance(kits.keeper.primary, kits.home.primary), label).toBeGreaterThan(0.2);
        expect(colourDistance(kits.keeper.primary, kits.away.primary), label).toBeGreaterThan(0.2);
      }
    }
  });
});
