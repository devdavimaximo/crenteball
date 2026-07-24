/**
 * The game state.
 *
 * Plain serializable data — no classes, no Date objects, no functions. It *is*
 * the save file: persisting it is `JSON.stringify`, and loading it needs no
 * reconstruction step that could drift from the original shape.
 *
 * Everything that advances the game is a pure function of this plus a command
 * plus a seeded Rng.
 */
import type { Seed } from '@/engine/rng';

import type { Appearance } from './appearance';
import type { Attributes } from './attributes';
import { createAttributes } from './attributes';
import type { Money } from './money';
import {
  FIRST_SEASON,
  FIRST_WEEK,
  STARTING_AGE,
  STARTING_ATTRIBUTE,
  STARTING_BALANCE,
  STARTING_DEVOTION,
  STARTING_ENERGY,
  STARTING_FORM,
  STARTING_MORALE,
} from '@/engine/balance/career';

export const POSITIONS = ['GK', 'DF', 'MF', 'FW'] as const;
export type Position = (typeof POSITIONS)[number];

/** Where the career is in time. Weeks are the unit every system ticks on. */
export interface Clock {
  readonly season: number;
  readonly week: number;
}

/**
 * Percentages, 0..100. None of the three is permanent.
 *
 * `energy` is spent by matches and training and comes back with rest;
 * `morale` answers to results and to life off the pitch; `form` is the shorter
 * memory of how the last few games actually went. They are kept apart because
 * a player can be exhausted and confident, or fresh and out of touch.
 */
export interface Condition {
  readonly energy: number;
  readonly morale: number;
  readonly form: number;
}

/**
 * The deal that puts him in a shirt.
 *
 * Holds the club rather than the state holding it separately: for this game
 * there is no such thing as a club without a contract, and a single source
 * removes the possibility of the two disagreeing. `untilSeason` is inclusive —
 * a contract signed in season 1 for three seasons expires after season 3.
 */
export interface Contract {
  readonly leagueId: string;
  readonly clubId: string;
  /** Paid every week of the season, in cents. */
  readonly weeklyWage: Money;
  readonly untilSeason: number;
}

/**
 * The faith pillar.
 *
 * `devotion` replaces the "happiness" stat of the genre: it is fed by the
 * post-match devotional and prayer rather than by possessions, and it feeds
 * back into composure, injury recovery and resistance to bad offers.
 *
 * `lastDevotionalWeek` is null before the first devotional — an absolute week
 * number rather than a date, so the save never depends on a clock.
 */
export interface Faith {
  readonly devotion: number;
  readonly lastDevotionalWeek: number | null;
}

export interface Player {
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  readonly age: number;
  /** Parameters, never colours — the renderer decides what they look like. */
  readonly appearance: Appearance;
  readonly attributes: Attributes;
  readonly condition: Condition;
  readonly faith: Faith;
}

export interface Finances {
  readonly balance: Money;
}

/**
 * A match the player's club actually played.
 *
 * The one thing about a season that is *not* derivable from (seed, season):
 * every other club's fixture is resolved statistically and regenerated on
 * demand, but his was decided on the pitch and would be lost forever if it
 * were not written down. So this is all the save keeps of a season — enough to
 * override the derived table and to sum his own numbers, and nothing more.
 *
 * `round` is the week it was played in; the two are the same unit by design,
 * so they can never disagree.
 */
export interface PlayedMatch {
  readonly round: number;
  readonly homeClubId: string;
  readonly awayClubId: string;
  readonly homeGoals: number;
  readonly awayGoals: number;
  readonly playerGoals: number;
  readonly playerAssists: number;
  /** As `matchPerformance` produced it: 1..10, one decimal. */
  readonly rating: number;
}

/**
 * A season, once it is over.
 *
 * The one thing in the save that is written to be kept rather than to be used:
 * this is the sticker album (design pillar 5), and it is also why the save
 * does not grow without bound — a finished season collapses from 38 matches
 * into eight numbers.
 *
 * `tablePosition` is a snapshot because it stops being derivable the moment
 * `seasonMatches` is cleared: the world around him can always be regenerated
 * from the seed, but the matches he decided on the pitch cannot, and a table
 * rebuilt without them would place his club where it never finished.
 */
export interface SeasonRecord {
  readonly season: number;
  readonly leagueId: string;
  readonly clubId: string;
  readonly tablePosition: number;
  readonly appearances: number;
  readonly goals: number;
  readonly assists: number;
  readonly averageRating: number;
}

export interface GameState {
  /** Seeds every random decision. Stored so a career is reproducible. */
  readonly seed: Seed;
  /** ISO 8601 string, not a Date: Date is not JSON and does not survive a save. */
  readonly createdAt: string;
  readonly clock: Clock;
  readonly player: Player;
  readonly contract: Contract;
  readonly finances: Finances;
  /** The current season only, ordered by round. Cleared when a season turns. */
  readonly seasonMatches: readonly PlayedMatch[];
  /** Every season he has finished, oldest first. */
  readonly history: readonly SeasonRecord[];
}

export interface NewCareer {
  readonly seed: Seed;
  readonly name: string;
  readonly position: Position;
  readonly appearance: Appearance;
  /** Which club took him in, and on what terms. See systems/career. */
  readonly contract: Contract;
  /** ISO 8601. Injected rather than read from the clock, so creation is pure. */
  readonly createdAt: string;
  /** Points added on top of the base, per attribute. Validated by the caller. */
  readonly attributes?: Partial<Attributes>;
}

/**
 * Builds the opening state of a career.
 *
 * Pure: same input, same state. No `Date.now()`, no `Math.random()` — both
 * would make saves untestable and careers irreproducible. Choosing the club
 * and the wage is not its job: that needs the league and an Rng, and lives in
 * `systems/career`.
 */
export function createInitialState(career: NewCareer): GameState {
  const base = createAttributes(STARTING_ATTRIBUTE);

  return {
    seed: career.seed,
    createdAt: career.createdAt,
    clock: { season: FIRST_SEASON, week: FIRST_WEEK },
    player: {
      id: `player-${String(career.seed)}`,
      name: career.name,
      position: career.position,
      age: STARTING_AGE,
      appearance: career.appearance,
      attributes: { ...base, ...career.attributes },
      condition: {
        energy: STARTING_ENERGY,
        morale: STARTING_MORALE,
        form: STARTING_FORM,
      },
      faith: { devotion: STARTING_DEVOTION, lastDevotionalWeek: null },
    },
    contract: career.contract,
    finances: { balance: STARTING_BALANCE },
    seasonMatches: [],
    history: [],
  };
}
