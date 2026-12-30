/** What can become of a pass, and what a completed one is worth. */
import {
  ASSIST_CONVERSION_BASE,
  ASSIST_CROSS_FACTOR,
  ASSIST_OUTSIDE_BOX_FACTOR,
  PASSING_REFERENCE,
  PASSING_SWING,
} from '@/engine/balance/pass';
import type { Point } from '@/engine/domain/pitch';
import { isInsideBox } from '@/engine/domain/pitch';

export type PassOutcome = 'complete' | 'intercepted' | 'overhit';

export interface PassResult {
  readonly outcome: PassOutcome;
  /** Chance the receiving team-mate turns it straight into a goal. */
  readonly assistChance: number;
}

/** The chance a ball received at `at` is finished on the spot. */
export function assistChance(at: Point, isCross: boolean, passing: number): number {
  const inside = isInsideBox(at);
  if (!inside && !isCross) return 0;

  const service = 1 + ((passing - PASSING_REFERENCE) / PASSING_REFERENCE) * PASSING_SWING;
  return (
    ASSIST_CONVERSION_BASE *
    service *
    (isCross ? ASSIST_CROSS_FACTOR : 1) *
    (inside ? 1 : ASSIST_OUTSIDE_BOX_FACTOR)
  );
}
