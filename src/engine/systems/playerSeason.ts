/**
 * The player's season: where his career meets the league around it.
 *
 * The world is derived and the player is stored, and this file is the seam
 * between the two. Every other club's season is a pure function of (seed,
 * season) and is regenerated on demand — see sim/season. His own matches are
 * decided on the pitch, so they are the only ones the save carries, and here
 * they are laid over the derived results to produce one coherent table.
 *
 * Nothing is accumulated. The table, the fixture list and the season's numbers
 * are all recomputed from the same two sources every time they are asked for,
 * which is what makes it impossible for a total shown on one screen to
 * disagree with the matches shown on another.
 */
import type { LeagueData, NamePool } from '@/content/schema';
import type { GameState, PlayedMatch } from '@/engine/domain/state';
import { fixtureForClubInRound, isHome, opponentOf, roundsFor } from '@/engine/sim/calendar';
import { leagueClubIds, seasonCalendar, simulateSeason } from '@/engine/sim/season';
import type { TableEntry, TableRow } from '@/engine/sim/table';
import { buildTable } from '@/engine/sim/table';

import { roundRating } from './rating';

export interface PlayerFixture {
  /** Also the week it is played in — the clock has no separate round. */
  readonly round: number;
  readonly opponentClubId: string;
  readonly isHome: boolean;
}

export interface SeasonStats {
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly goals: number;
  readonly assists: number;
  /** 0 before he has played anything — never a division by zero on a screen. */
  readonly averageRating: number;
  /** Null before he has played anything, so "no games" is not shown as a 0.0. */
  readonly bestRating: number | null;
}

/** How many rounds a season of this league runs for. */
export function seasonRounds(league: LeagueData): number {
  return roundsFor(league.clubs.length);
}

/**
 * The match he is due to play, or undefined once the season is out of rounds.
 *
 * Reads the round off the clock rather than off his match list: skipping a
 * fixture must not shift the rest of the season forward.
 */
export function nextFixture(state: GameState, league: LeagueData): PlayerFixture | undefined {
  const round = state.clock.week;
  if (round > seasonRounds(league)) return undefined;

  const calendar = seasonCalendar(league, state.seed, state.clock.season);
  const fixture = fixtureForClubInRound(calendar, state.contract.clubId, round);
  if (!fixture) return undefined;

  return {
    round,
    opponentClubId: opponentOf(fixture, state.contract.clubId),
    isHome: isHome(fixture, state.contract.clubId),
  };
}

/** The result he recorded in a round, if he has played it. */
export function matchInRound(state: GameState, round: number): PlayedMatch | undefined {
  return state.seasonMatches.find((match) => match.round === round);
}

/**
 * The last round the whole league has finished.
 *
 * Rounds before the current week are done. The current one counts only once
 * his own result is in — otherwise the table would show nine matches of a
 * round and hide the tenth, which is his.
 */
function playedThrough(state: GameState): number {
  const current = state.clock.week;
  const hasCurrent = state.seasonMatches.some((match) => match.round === current);
  return hasCurrent ? current : current - 1;
}

/**
 * The standings: the simulated world everywhere, his real results where he
 * played.
 *
 * A derived fixture is dropped only when a real result exists for that round —
 * a match cannot both have been simulated and have been played. A completed
 * round he has no record of is left as the world resolved it, because his club
 * takes the field whether or not he was on it; that is what a suspension or an
 * injury will look like here later, and it keeps the table from showing one
 * club a game behind the other nineteen.
 */
export function seasonTable(
  state: GameState,
  league: LeagueData,
  names: NamePool,
): TableRow[] {
  return tableThrough(state, league, names, playedThrough(state));
}

/**
 * The standings with every round of the season counted, played or not.
 *
 * What the season is archived on. `seasonTable` deliberately hides a round the
 * player has not reached yet, and using it to write the history would file a
 * final table with the last round missing whenever he skipped it.
 */
export function finalTable(
  state: GameState,
  league: LeagueData,
  names: NamePool,
): TableRow[] {
  return tableThrough(state, league, names, seasonRounds(league));
}

function tableThrough(
  state: GameState,
  league: LeagueData,
  names: NamePool,
  throughRound: number,
): TableRow[] {
  const clubId = state.contract.clubId;

  const played = state.seasonMatches.filter((match) => match.round <= throughRound);
  const recordedRounds = new Set(played.map((match) => match.round));

  const simulated = simulateSeason(league, names, state.seed, state.clock.season);

  const world = simulated.calendar.reduce<TableEntry[]>((entries, fixture, index) => {
    const result = simulated.results[index];
    if (!result || fixture.round > throughRound) return entries;

    const superseded =
      recordedRounds.has(fixture.round) &&
      (fixture.homeClubId === clubId || fixture.awayClubId === clubId);

    if (!superseded) entries.push(result);
    return entries;
  }, []);

  return buildTable([...world, ...played], leagueClubIds(league));
}

/**
 * What his season adds up to.
 *
 * Summed from the stored matches on every call rather than kept as a running
 * total: a counter that is incremented somewhere else is a counter that
 * eventually disagrees with the list it counts.
 */
export function seasonStats(state: GameState): SeasonStats {
  const clubId = state.contract.clubId;

  let won = 0;
  let drawn = 0;
  let lost = 0;
  let goals = 0;
  let assists = 0;
  let ratingTotal = 0;
  let bestRating: number | null = null;

  for (const match of state.seasonMatches) {
    const scored = match.homeClubId === clubId ? match.homeGoals : match.awayGoals;
    const conceded = match.homeClubId === clubId ? match.awayGoals : match.homeGoals;

    if (scored > conceded) won += 1;
    else if (scored < conceded) lost += 1;
    else drawn += 1;

    goals += match.playerGoals;
    assists += match.playerAssists;
    ratingTotal += match.rating;
    bestRating = bestRating === null ? match.rating : Math.max(bestRating, match.rating);
  }

  const played = state.seasonMatches.length;

  return {
    played,
    won,
    drawn,
    lost,
    goals,
    assists,
    averageRating: played === 0 ? 0 : roundRating(ratingTotal / played),
    bestRating,
  };
}

/**
 * Writes a match he has played into the season.
 *
 * Replaces any result already stored for that round instead of appending a
 * second one, so replaying a fixture cannot leave a club with 39 matches
 * played. The list is kept ordered by round because every reader of it — the
 * form curve, the season summary — reads it as a sequence.
 */
export function recordMatch(state: GameState, played: PlayedMatch): GameState {
  const clubId = state.contract.clubId;
  if (played.homeClubId !== clubId && played.awayClubId !== clubId) {
    throw new RangeError(
      `partida registrada não é do clube do jogador (${clubId}): ${played.homeClubId} x ${played.awayClubId}`,
    );
  }

  const others = state.seasonMatches.filter((match) => match.round !== played.round);

  return {
    ...state,
    seasonMatches: [...others, played].sort((a, b) => a.round - b.round),
  };
}
