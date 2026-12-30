/**
 * Who wears what.
 *
 * Two blue teams is not a detail: the player has to tell a team-mate from a
 * defender in a glance. The home side keeps its colours; the visitors change,
 * as they do in real football.
 */
import type { Kit } from '@/render/topdownScene';

type Rgb = readonly [number, number, number];

const NEUTRAL_AWAY: readonly Kit[] = [
  { primary: '#f2f4f5', secondary: '#1b2230' },
  { primary: '#1b2230', secondary: '#f2f4f5' },
];
const KEEPER_KITS: readonly Kit[] = [
  { primary: '#f0b429', secondary: '#7a5a12' },
  { primary: '#e0559b', secondary: '#5e1b3d' },
  { primary: '#35c9c0', secondary: '#0f4d4a' },
];

/** Below this, two shirts blur together at the size of a phone. */
export const CLASH_DISTANCE = 0.3;

function toRgb(hex: string): Rgb {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

/** Perceived difference between two colours, 0..1. The "redmean" approximation. */
export function colourDistance(a: string, b: string): number {
  const [r1, g1, b1] = toRgb(a);
  const [r2, g2, b2] = toRgb(b);
  const mean = (r1 + r2) / 2;
  const squared =
    (2 + mean) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (3 - mean) * (b1 - b2) ** 2;
  return Math.sqrt(squared) / 3;
}

const clearOf = (kit: Kit, others: readonly Kit[]): number =>
  Math.min(...others.map((other) => colourDistance(kit.primary, other.primary)));

/** The first kit that stands clear of the others, or failing that the clearest. */
function pickClear(options: readonly Kit[], others: readonly Kit[]): Kit {
  const clear = options.find((kit) => clearOf(kit, others) >= CLASH_DISTANCE);
  return clear ?? options.reduce((best, kit) => (clearOf(kit, others) > clearOf(best, others) ? kit : best));
}

export interface MatchKits {
  readonly home: Kit;
  readonly away: Kit;
  readonly keeper: Kit;
}

export function matchKits(home: Kit, away: Kit): MatchKits {
  const reversed: Kit = { primary: away.secondary, secondary: away.primary };
  const visitors = pickClear([away, reversed, ...NEUTRAL_AWAY], [home]);
  return { home, away: visitors, keeper: pickClear(KEEPER_KITS, [home, visitors]) };
}
