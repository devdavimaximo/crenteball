/**
 * Strength training.
 *
 * One session buys one point of strength with energy — the same energy that
 * gets him into scoring positions on matchday. That is the whole decision:
 * hit the ball harder for the rest of his career, or arrive fresher this week.
 */
import {
  STARTING_ATTRIBUTE,
  TRAINING_ENERGY_BASE,
  TRAINING_POINTS_PER_EXTRA_ENERGY,
} from '@/engine/balance/career';
import { ATTRIBUTE_MAX, STRENGTH } from '@/engine/domain/attributes';
import type { GameState } from '@/engine/domain/state';

export type TrainingRefusal = 'too-tired' | 'at-peak';

export type TrainingResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly reason: TrainingRefusal };

/** Energy the next session costs him. */
export function trainingCost(strength: number): number {
  const gained = Math.max(0, strength - STARTING_ATTRIBUTE);
  return TRAINING_ENERGY_BASE + Math.floor(gained / TRAINING_POINTS_PER_EXTRA_ENERGY);
}

/** Why he cannot train right now, or null when he can. */
export function trainingRefusal(state: GameState): TrainingRefusal | null {
  const strength = state.player.attributes[STRENGTH];
  if (strength >= ATTRIBUTE_MAX) return 'at-peak';
  return state.player.condition.energy < trainingCost(strength) ? 'too-tired' : null;
}

export function trainStrength(state: GameState): TrainingResult {
  const reason = trainingRefusal(state);
  if (reason) return { ok: false, reason };

  const { player } = state;
  const strength = player.attributes[STRENGTH];
  return {
    ok: true,
    state: {
      ...state,
      player: {
        ...player,
        attributes: { ...player.attributes, [STRENGTH]: strength + 1 },
        condition: { ...player.condition, energy: player.condition.energy - trainingCost(strength) },
      },
    },
  };
}
