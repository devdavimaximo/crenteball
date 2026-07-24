/**
 * The weekly tick.
 *
 * One week passes and the career moves with it. This is deliberately the only
 * place where that happens: progression (M4.5), training (M4.6) and devotion
 * decay (M4.7) all hang their effects here rather than each inventing a loop
 * of its own, because four systems each advancing time in their own way is
 * four ways for the clock to disagree with itself.
 *
 * For now it does the three things a week does no matter what else is true:
 * the club pays him, he rests, and the calendar turns.
 */
import type { LeagueData } from '@/content/schema';
import {
  CONDITION_MAX,
  CONDITION_MIN,
  WEEKLY_ENERGY_RECOVERY,
} from '@/engine/balance/career';
import type { Money } from '@/engine/domain/money';
import { add } from '@/engine/domain/money';
import type { GameState } from '@/engine/domain/state';

import { seasonRounds } from './playerSeason';

/** Shared with the season rollover: the same wage, paid for a different week. */
export interface WagePaidEvent {
  readonly kind: 'wage-paid';
  readonly amount: Money;
}

export type WeekEvent =
  | WagePaidEvent
  | { readonly kind: 'energy-recovered'; readonly from: number; readonly to: number }
  /** The last round has been played; only a season rollover can move time now. */
  | { readonly kind: 'season-ended'; readonly season: number };

export interface WeekResult {
  readonly state: GameState;
  readonly events: readonly WeekEvent[];
}

function clampCondition(value: number): number {
  return Math.min(CONDITION_MAX, Math.max(CONDITION_MIN, value));
}

/**
 * Closes the current week and opens the next one.
 *
 * The wage is paid for the week being closed, not the one being entered — a
 * player who has just played round 12 has earned round 12's money.
 *
 * On the final round it refuses to move and says so. The alternative is a save
 * sitting on week 39 of a 38-round season, which would make `clock.week` stop
 * meaning "round" for exactly as long as the player left the game open on that
 * screen. Turning the season over is a different operation with different
 * consequences — a birthday, a contract, an empty record — and it closes the
 * final week's wage itself, so nobody works for free.
 */
export function advanceWeek(state: GameState, league: LeagueData): WeekResult {
  if (state.clock.week >= seasonRounds(league)) {
    return { state, events: [{ kind: 'season-ended', season: state.clock.season }] };
  }

  const energyBefore = state.player.condition.energy;
  const energyAfter = clampCondition(energyBefore + WEEKLY_ENERGY_RECOVERY);
  const wage = state.contract.weeklyWage;

  const events: WeekEvent[] = [{ kind: 'wage-paid', amount: wage }];
  if (energyAfter !== energyBefore) {
    events.push({ kind: 'energy-recovered', from: energyBefore, to: energyAfter });
  }

  return {
    state: {
      ...state,
      clock: { ...state.clock, week: state.clock.week + 1 },
      player: {
        ...state.player,
        condition: { ...state.player.condition, energy: energyAfter },
      },
      finances: { ...state.finances, balance: add(state.finances.balance, wage) },
    },
    events,
  };
}
