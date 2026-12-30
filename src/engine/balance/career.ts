/**
 * Tuning constants for the start of a career.
 *
 * Every number the game balances on lives in balance/, never inline in the
 * rules. When `npm run sim:seasons` says careers peak too early, this is the
 * file to open — not six systems.
 */
import { fromUnits } from '@/engine/domain/money';

/** Where a youth player's six attributes start before any distribution. */
export const STARTING_ATTRIBUTE = 30;

/** Points the player distributes freely at career creation. */
export const STARTING_ATTRIBUTE_POINTS = 30;

/** Most a single attribute can be raised during creation, to prevent a 99/1 build. */
export const MAX_STARTING_ATTRIBUTE = 55;

export const STARTING_AGE = 17;

/** Energy, morale and form are percentages. A career starts rested and hopeful. */
export const STARTING_ENERGY = 100;
export const STARTING_MORALE = 60;

/**
 * Form is the short-term memory of recent performances, and it starts neutral:
 * nobody arrives in a first team already in a run of good or bad games.
 */
export const STARTING_FORM = 50;

/**
 * Devotion — closeness to God — is the game's happiness stat.
 *
 * It starts modest rather than full: the first season should feel like
 * building the habit, not defending a bar that only goes down.
 */
export const STARTING_DEVOTION = 40;

export const DEVOTION_MIN = 0;
export const DEVOTION_MAX = 100;

/** Energy, morale and form are percentages, and none of them leaves this range. */
export const CONDITION_MIN = 0;
export const CONDITION_MAX = 100;

/**
 * Energy a week of ordinary life gives back.
 *
 * A match and a little more: playing every week is sustainable, and what is
 * left over is his to spend. Below the cost of a match, as this once was, the
 * tank ran dry by round ten whatever he did, and training could only ever be
 * a mistake. The choice is meant to be between a stronger leg and a fresher
 * Saturday, not between training and playing at all.
 */
export const WEEKLY_ENERGY_RECOVERY = 45;

/**
 * Energy a match costs.
 *
 * A flat cost: what a match takes out of a player scaling with his position,
 * the opponent or how hard the game was is a fatigue curve, and belongs to the
 * balance pass that can compare it with a season of training.
 */
export const MATCH_ENERGY_COST = 35;

/**
 * How a result moves morale.
 *
 * Morale answers to results, and these are its steps: a win lifts, a draw
 * barely stirs it, a defeat dips it. Moderate and symmetric on purpose — it
 * must never crater, and the next win must always be able to bring it back
 * (the spirit of section 1.2, applied to morale rather than faith). The bounds
 * are CONDITION_MIN/MAX, so it can neither overflow nor fall through the floor.
 */
export const MORALE_WIN = 12;
export const MORALE_DRAW = 2;
export const MORALE_LOSS = 10;

/**
 * How quickly form follows performance.
 *
 * Form is the short memory of recent games, so a rating pulls it part of the
 * way toward where that game says it should sit, not all of it. At 0.4 a good
 * run takes a few matches to settle in, and one bad night does not erase it.
 */
export const FORM_INERTIA = 0.4;

/**
 * The rating that leaves form where it is.
 *
 * A 6.0 is an anonymous afternoon (see BASE_RATING) — it should neither build
 * nor break form. Ratings above it pull form up, below it pull down, and the
 * span from here to the rating extremes is what maps onto the 0..100 range.
 */
export const FORM_NEUTRAL_RATING = 6;

/**
 * Strength training: one session, one point, paid in energy.
 *
 * Everyone starts with the same leg (STARTING_ATTRIBUTE), so how hard he hits
 * in his tenth season is entirely what he put into it. Each point costs a
 * little more than the last — early gains are quick, the last ones are a
 * career's work.
 */
export const TRAINING_ENERGY_BASE = 10;
/** Points of strength above the start that add one more energy to the cost. */
export const TRAINING_POINTS_PER_EXTRA_ENERGY = 6;

/** A first professional contract does not make anyone rich. */
export const STARTING_BALANCE = fromUnits(500);

/**
 * How many of the league's weakest clubs can give a 17-year-old his first
 * chance.
 *
 * Nobody starts at the top: the arc of the game is climbing from a club with
 * nothing to lose to one with everything to defend (design pillar 2). A pool
 * rather than a single club keeps two careers from opening identically.
 */
export const FIRST_CLUB_POOL = 5;

/**
 * A first weekly wage, as a function of the club's reputation.
 *
 * Linear on purpose — at this end of the career there is no negotiation, no
 * agent and no leverage; a bigger club simply pays more. Wages that respond to
 * performance belong to contracts (M6), not here.
 */
export const FIRST_WAGE_BASE = fromUnits(400);
export const FIRST_WAGE_PER_REPUTATION = fromUnits(20);

/** Seasons a first contract runs for, counting the one it is signed in. */
export const FIRST_CONTRACT_SEASONS = 3;

/**
 * PROVISIONAL — how long an expiring contract is silently extended for.
 *
 * There is no transfer market yet (M6), and a career whose contract lapses
 * with nothing to replace it would be a dead end rather than a decision. So
 * the club simply keeps him, on the same terms, and the rollover says so in an
 * event. M6 replaces this with an actual negotiation; nothing else should come
 * to depend on it.
 */
export const AUTO_RENEWAL_SEASONS = 2;

/**
 * Seasons run on a weekly clock, and the week *is* the round: week 7 of a
 * season is its seventh fixture.
 *
 * Two fields that can disagree is a bug waiting to happen, so there is no
 * stored round and no preseason week. The day a season needs a midwinter break,
 * the mapping becomes a function here — never a second field in the save.
 */
export const FIRST_SEASON = 1;
export const FIRST_WEEK = 1;
