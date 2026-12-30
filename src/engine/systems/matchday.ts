/**
 * Matchday: everything a fixture needs to be played, taken from the career.
 *
 * The match screen used to invent all of this — a fixed opponent, invented
 * squad strengths, six hardcoded attributes and a devotion slider. None of
 * that is a presentation concern: who he faces, how good they are and how
 * steady his hands feel are rules, and rules live here (CLAUDE.md section 13).
 *
 * What the screen is left with is what it should own: reading a drag, drawing
 * the ball, and telling the engine what he decided.
 */
import type { LeagueData, NamePool } from '@/content/schema';
import { overall } from '@/engine/domain/attributes';
import { toClub } from '@/engine/domain/club';
import type { GameState, PlayedMatch, Player } from '@/engine/domain/state';
import type { Rng } from '@/engine/rng';
import { createRng, deriveSeed } from '@/engine/rng';
import type { PlayerSkills } from '@/engine/sim/action';
import { generateSquad, squadRngFor, squadStrength } from '@/engine/sim/squad';
import type { SquadPlayer } from '@/engine/sim/squad';

import { nextFixture } from './playerSeason';
import { finalScore, planMatch, playerMatchRngFor } from './playerMatch';
import type { PlannedMatch, PlayerMatchSetup } from './playerMatch';

/** A fixture, resolved down to numbers, ready to be played. */
export interface Matchday {
  readonly round: number;
  readonly clubId: string;
  readonly opponentClubId: string;
  readonly isHome: boolean;
  readonly setup: PlayerMatchSetup;
  readonly skills: PlayerSkills;
  readonly plan: PlannedMatch;
}

/** What the screen brings back from ninety minutes. */
export interface MatchdayPerformance {
  /** The minutes he scored in. Its length is his goal count. */
  readonly playerGoalMinutes: readonly number[];
  readonly assists: number;
  readonly rating: number;
}

/**
 * Faith v1: devotion *is* composure.
 *
 * The most direct reading of "the faith pillar changes numbers on the pitch"
 * (CLAUDE.md section 10) — closeness to God is what steadies him over a
 * penalty in the 89th minute. M4.7 refines what feeds it; nothing above this
 * function needs to know when that happens.
 */
export function composureFor(player: Player): number {
  return player.faith.devotion;
}

function squadFor(
  league: LeagueData,
  names: NamePool,
  clubId: string,
  seed: number,
  season: number,
): SquadPlayer[] {
  const data = league.clubs.find((club) => club.id === clubId);
  if (!data) throw new RangeError(`clube ${clubId} não está na liga ${league.id}`);

  return generateSquad(toClub(data), names, squadRngFor(seed, season, clubId));
}

/**
 * The keeper he has to beat.
 *
 * The opponent's best goalkeeper rather than an average or a fixed number: a
 * shot is decided against one man, and which one it is should follow from the
 * club he happens to be facing this week.
 */
function keeperRatingOf(squad: readonly SquadPlayer[]): number {
  const keepers = squad.filter((player) => player.position === 'GK');
  const rated = (keepers.length > 0 ? keepers : squad).map((player) =>
    overall(player.attributes),
  );

  return Math.max(...rated);
}

/**
 * Builds this week's match.
 *
 * Returns undefined when the season has no round left — the career is between
 * seasons, and there is nothing to play until it turns over.
 */
export function prepareMatchday(
  state: GameState,
  league: LeagueData,
  names: NamePool,
): Matchday | undefined {
  const fixture = nextFixture(state, league);
  if (!fixture) return undefined;

  const { season } = state.clock;
  const clubId = state.contract.clubId;

  const own = squadFor(league, names, clubId, state.seed, season);
  const opponent = squadFor(league, names, fixture.opponentClubId, state.seed, season);

  const setup: PlayerMatchSetup = {
    position: state.player.position,
    teamStrength: squadStrength(own),
    opponentStrength: squadStrength(opponent),
    isHome: fixture.isHome,
    energy: state.player.condition.energy,
  };

  return {
    round: fixture.round,
    clubId,
    opponentClubId: fixture.opponentClubId,
    isHome: fixture.isHome,
    setup,
    skills: {
      finishing: state.player.attributes.finishing,
      passing: state.player.attributes.passing,
      dribbling: state.player.attributes.dribbling,
      strength: state.player.attributes.physical,
      composure: composureFor(state.player),
      keeperRating: keeperRatingOf(opponent),
    },
    plan: planMatch(setup, playerMatchRngFor(state.seed, season, fixture.round, state.player.id)),
  };
}

/**
 * The deterministic Rng for what happens after one of his decisions.
 *
 * Forked per moment so that replaying a fixture puts the same luck behind the
 * same shot, and so that taking longer over the third moment cannot change the
 * fourth.
 */
export function actionRngFor(state: GameState, round: number, momentIndex: number): Rng {
  return createRng(
    deriveSeed(state.seed, 'player-action', state.clock.season, round, state.player.id, momentIndex),
  );
}

/** The ball that will roll in for a moment: seeded apart, so it never shifts the action's luck. */
export function deliveryRngFor(state: GameState, round: number, momentIndex: number): Rng {
  return actionRngFor(state, round, momentIndex).fork('delivery');
}

/**
 * Turns ninety minutes into the one record the save keeps.
 *
 * The scoreline is derived from the plan rather than passed in: the screen
 * knows which minutes he scored, and everything else about the result was
 * settled before kickoff. Asking it for the final score too would be asking it
 * to agree with the engine about something it cannot get wrong this way.
 */
export function matchdayResult(
  matchday: Matchday,
  performance: MatchdayPerformance,
): PlayedMatch {
  const score = finalScore(matchday.plan, performance.playerGoalMinutes);
  const opponentId = matchday.opponentClubId;

  return {
    round: matchday.round,
    homeClubId: matchday.isHome ? matchday.clubId : opponentId,
    awayClubId: matchday.isHome ? opponentId : matchday.clubId,
    homeGoals: matchday.isHome ? score.team : score.opponent,
    awayGoals: matchday.isHome ? score.opponent : score.team,
    playerGoals: performance.playerGoalMinutes.length,
    playerAssists: performance.assists,
    rating: performance.rating,
  };
}
