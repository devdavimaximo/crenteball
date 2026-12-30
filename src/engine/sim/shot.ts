/** What can become of a shot, and how good the chance was. */
import { XG_DEFENDER_WEIGHT, XG_DISTANCE_SCALE, XG_MAX, XG_MIN } from '@/engine/balance/shot';

export type ShotOutcome = 'goal' | 'saved' | 'post' | 'off-target' | 'blocked';

export interface ShotResult {
  readonly outcome: ShotOutcome;
  /** How good the chance was, before he took it. Statistics only. */
  readonly xG: number;
}

export interface Chance {
  readonly distance: number;
  /** Degrees off the straight line to goal. */
  readonly angle: number;
  readonly defenders: number;
}

/**
 * A rough quality-of-chance number, in the spirit of expected goals.
 *
 * Used for statistics and post-match feedback ("you missed a big chance"),
 * never to decide an outcome — the outcome comes from what the player did.
 */
export function chanceQuality(chance: Chance): number {
  const distanceFactor = Math.exp(-chance.distance / XG_DISTANCE_SCALE);
  const angleFactor = Math.cos((Math.abs(chance.angle) * Math.PI) / 180);
  const defenderFactor = 1 / (1 + chance.defenders * XG_DEFENDER_WEIGHT);

  return Math.min(XG_MAX, Math.max(XG_MIN, distanceFactor * angleFactor * defenderFactor));
}
