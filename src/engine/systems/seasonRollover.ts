/**
 * Turning a season over.
 *
 * The other half of the clock: `advanceWeek` refuses to step past the final
 * round, and this is what closes the book so time can start again. It is a
 * separate operation because it is a separate kind of event — a week costs a
 * player nothing but the week, while a season ending ages him, empties his
 * record and can end his contract.
 *
 * Everything it writes is either a fact of the calendar (a birthday, a new
 * season) or a summary of what already happened. Nothing here decides how well
 * he played — that was decided round by round, on the pitch.
 */
import type { LeagueData, NamePool } from '@/content/schema';
import {
  AUTO_RENEWAL_SEASONS,
  CONDITION_MAX,
  FIRST_WEEK,
} from '@/engine/balance/career';
import { add } from '@/engine/domain/money';
import type { Contract, GameState, SeasonRecord } from '@/engine/domain/state';
import { findRow } from '@/engine/sim/table';

import { finalTable, seasonRounds, seasonStats } from './playerSeason';
import type { WagePaidEvent } from './week';

export type SeasonEvent =
  | WagePaidEvent
  | { readonly kind: 'season-archived'; readonly record: SeasonRecord }
  | { readonly kind: 'birthday'; readonly age: number }
  /** PROVISIONAL until M6 — see AUTO_RENEWAL_SEASONS. */
  | { readonly kind: 'contract-renewed'; readonly untilSeason: number };

export interface SeasonRolloverResult {
  readonly state: GameState;
  readonly events: readonly SeasonEvent[];
}

/**
 * Files the season that just ended.
 *
 * Called with the full-season table so his club's finishing place is recorded
 * as it actually was, and never recomputed later from a season whose matches
 * have been cleared.
 */
export function archiveSeason(
  state: GameState,
  league: LeagueData,
  names: NamePool,
): SeasonRecord {
  const stats = seasonStats(state);
  const row = findRow(finalTable(state, league, names), state.contract.clubId);

  if (!row) {
    throw new RangeError(
      `clube do jogador (${state.contract.clubId}) não está na liga ${league.id}`,
    );
  }

  return {
    season: state.clock.season,
    leagueId: state.contract.leagueId,
    clubId: state.contract.clubId,
    tablePosition: row.position,
    appearances: stats.played,
    goals: stats.goals,
    assists: stats.assists,
    averageRating: stats.averageRating,
  };
}

/**
 * Keeps him employed when the deal runs out.
 *
 * PROVISIONAL: the club neither renegotiates nor lets him go, because neither
 * exists yet. Returns the contract unchanged when it still has seasons to run,
 * so the caller can tell whether anything happened by identity.
 */
function renewIfExpired(contract: Contract, nextSeason: number): Contract {
  if (nextSeason <= contract.untilSeason) return contract;
  return { ...contract, untilSeason: nextSeason + AUTO_RENEWAL_SEASONS - 1 };
}

/**
 * Closes the season and opens the next one.
 *
 * Pays the final week before anything else: `advanceWeek` pays for the week it
 * closes and stops at the last round, so this is the only thing that can pay
 * for that round — and it pays it on the old contract, which is the one he
 * played it under.
 *
 * Refuses to run mid-season. Rolling over early would silently delete a
 * half-played season, and no player action should be able to ask for that.
 */
export function advanceSeason(
  state: GameState,
  league: LeagueData,
  names: NamePool,
): SeasonRolloverResult {
  const rounds = seasonRounds(league);
  if (state.clock.week < rounds) {
    throw new RangeError(
      `temporada ainda em andamento: semana ${String(state.clock.week)} de ${String(rounds)}`,
    );
  }

  const record = archiveSeason(state, league, names);
  const nextSeason = state.clock.season + 1;
  const age = state.player.age + 1;
  const wage = state.contract.weeklyWage;
  const contract = renewIfExpired(state.contract, nextSeason);

  const events: SeasonEvent[] = [
    { kind: 'wage-paid', amount: wage },
    { kind: 'season-archived', record },
    { kind: 'birthday', age },
  ];

  if (contract !== state.contract) {
    events.push({ kind: 'contract-renewed', untilSeason: contract.untilSeason });
  }

  return {
    state: {
      ...state,
      clock: { season: nextSeason, week: FIRST_WEEK },
      player: {
        ...state.player,
        age,
        // A preseason is rest: nobody reports back for a new campaign as tired
        // as he finished the last one.
        condition: { ...state.player.condition, energy: CONDITION_MAX },
      },
      contract,
      finances: { ...state.finances, balance: add(state.finances.balance, wage) },
      seasonMatches: [],
      history: [...state.history, record],
    },
    events,
  };
}
