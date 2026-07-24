/**
 * What a match leaves in the player's body and head.
 *
 * The match itself is decided on the pitch (systems/matchday) and recorded as
 * a `PlayedMatch`; this is the consequence of having played it. Kept apart from
 * `recordMatch` on purpose: recording is remembering what happened, settling is
 * changing the man it happened to, and folding the two together would mean a
 * test could never check the record without also moving his morale.
 *
 * Three effects, from the three parts of `Condition` (see domain/state):
 * energy is spent, morale answers to the result, and form follows how he
 * personally played. None of them touches the save's shape — they only move
 * numbers that already live on the player.
 */
import {
  CONDITION_MAX,
  CONDITION_MIN,
  FORM_INERTIA,
  FORM_NEUTRAL_RATING,
  MATCH_ENERGY_COST,
  MORALE_DRAW,
  MORALE_LOSS,
  MORALE_WIN,
} from '@/engine/balance/career';
import { MAX_RATING, MIN_RATING } from '@/engine/balance/rating';
import type { GameState, PlayedMatch } from '@/engine/domain/state';

export type MatchOutcome = 'win' | 'draw' | 'loss';

export type ConditionEvent =
  | { readonly kind: 'energy-spent'; readonly from: number; readonly to: number }
  | { readonly kind: 'morale-changed'; readonly from: number; readonly to: number }
  | { readonly kind: 'form-changed'; readonly from: number; readonly to: number };

export interface SettleResult {
  readonly state: GameState;
  readonly events: readonly ConditionEvent[];
}

function clamp(value: number): number {
  return Math.min(CONDITION_MAX, Math.max(CONDITION_MIN, value));
}

/** The result from his club's point of view. */
export function outcomeFor(state: GameState, played: PlayedMatch): MatchOutcome {
  const home = played.homeClubId === state.contract.clubId;
  const scored = home ? played.homeGoals : played.awayGoals;
  const conceded = home ? played.awayGoals : played.homeGoals;

  if (scored > conceded) return 'win';
  if (scored < conceded) return 'loss';
  return 'draw';
}

function moraleDelta(outcome: MatchOutcome): number {
  switch (outcome) {
    case 'win':
      return MORALE_WIN;
    case 'draw':
      return MORALE_DRAW;
    case 'loss':
      return -MORALE_LOSS;
  }
}

/**
 * Where a rating says form should sit, on the 0..100 scale.
 *
 * A neutral rating lands on the midpoint; the span up to a perfect game maps
 * onto the top half, and down to the worst game onto the bottom half. Linear
 * either side of neutral, so a 7 and an 8 are as far apart as a 4 and a 5.
 */
export function formTargetFor(rating: number): number {
  const midpoint = (CONDITION_MIN + CONDITION_MAX) / 2;
  if (rating >= FORM_NEUTRAL_RATING) {
    const above = (rating - FORM_NEUTRAL_RATING) / (MAX_RATING - FORM_NEUTRAL_RATING);
    return midpoint + above * (CONDITION_MAX - midpoint);
  }
  const below = (FORM_NEUTRAL_RATING - rating) / (FORM_NEUTRAL_RATING - MIN_RATING);
  return midpoint - below * (midpoint - CONDITION_MIN);
}

/**
 * Applies a played match to the player's condition.
 *
 * Takes the `PlayedMatch` rather than reading his current fixture, so it
 * settles exactly the match that was recorded — the rating and scoreline that
 * happened, not a fresh simulation of them. Emits an event per stat that
 * actually moved, for a post-match summary to read; a stat pinned at its bound
 * simply reports nothing.
 */
export function settleMatchday(state: GameState, played: PlayedMatch): SettleResult {
  const { condition } = state.player;

  const energyTo = clamp(condition.energy - MATCH_ENERGY_COST);
  const moraleTo = clamp(condition.morale + moraleDelta(outcomeFor(state, played)));
  // Rounded before anything reads it, so the save never carries a fractional
  // condition and the event reports the value that was actually stored.
  const formTo = Math.round(
    clamp(condition.form + (formTargetFor(played.rating) - condition.form) * FORM_INERTIA),
  );

  const events: ConditionEvent[] = [];
  if (energyTo !== condition.energy) {
    events.push({ kind: 'energy-spent', from: condition.energy, to: energyTo });
  }
  if (moraleTo !== condition.morale) {
    events.push({ kind: 'morale-changed', from: condition.morale, to: moraleTo });
  }
  if (formTo !== condition.form) {
    events.push({ kind: 'form-changed', from: condition.form, to: formTo });
  }

  return {
    state: {
      ...state,
      player: {
        ...state.player,
        condition: { energy: energyTo, morale: moraleTo, form: formTo },
      },
    },
    events,
  };
}
