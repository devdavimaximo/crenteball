/**
 * Runtime validation of the game state.
 *
 * TypeScript types vanish at runtime, and a save can arrive from outside the
 * program: a file the player exported months ago, edited by hand, or truncated
 * by a bad download. Loading a malformed state silently produces a career that
 * breaks three screens later, far from the cause.
 *
 * These schemas are the boundary. Anything crossing into the engine from
 * storage or a file goes through them first.
 */
import { z } from 'zod';

import { DEVOTION_MAX, DEVOTION_MIN } from '@/engine/balance/career';
import { MAX_RATING, MIN_RATING } from '@/engine/balance/rating';

import {
  BEARD_STYLES,
  HAIR_COLOUR_COUNT,
  HAIR_STYLES,
  MAX_HEIGHT,
  MIN_HEIGHT,
  SKIN_TONE_COUNT,
} from './appearance';
import { ATTRIBUTE_KEYS, ATTRIBUTE_MAX, ATTRIBUTE_MIN } from './attributes';
import { fromCents } from './money';
import { POSITIONS } from './state';

const uint32 = z.number().int().min(0).max(0xffffffff);

const percentage = z.number().int().min(0).max(100);

const rating = z.number().int().min(ATTRIBUTE_MIN).max(ATTRIBUTE_MAX);

/**
 * Money is always whole cents — the schema is where that rule is enforced,
 * and also where the `Money` brand is restored: JSON carries plain numbers,
 * so anything crossing this boundary re-earns the brand by passing the
 * integer check.
 */
const money = z
  .number()
  .int()
  .transform((cents) => fromCents(cents));

/** A balance may go negative; something the club pays out never can. */
const income = z
  .number()
  .int()
  .nonnegative()
  .transform((cents) => fromCents(cents));

/**
 * Appearance is bounded by what the renderer can actually draw. A hand-edited
 * save asking for skin tone 40 would otherwise reach the paper-doll and fail
 * there, far from the file that caused it.
 */
const appearanceSchema = z.object({
  skinTone: z.number().int().min(0).max(SKIN_TONE_COUNT - 1),
  hairStyle: z.enum(HAIR_STYLES),
  hairColour: z.number().int().min(0).max(HAIR_COLOUR_COUNT - 1),
  beard: z.enum(BEARD_STYLES),
  height: z.number().min(MIN_HEIGHT).max(MAX_HEIGHT),
  build: z.number().min(0).max(1),
});

const attributesSchema = z.object(
  Object.fromEntries(ATTRIBUTE_KEYS.map((key) => [key, rating])) as Record<
    (typeof ATTRIBUTE_KEYS)[number],
    typeof rating
  >,
);

const clockSchema = z.object({
  season: z.number().int().positive(),
  week: z.number().int().positive(),
});

const conditionSchema = z.object({
  energy: percentage,
  morale: percentage,
  form: percentage,
});

const contractSchema = z.object({
  leagueId: z.string().min(1),
  clubId: z.string().min(1),
  weeklyWage: income,
  untilSeason: z.number().int().positive(),
});

const faithSchema = z.object({
  devotion: z.number().int().min(DEVOTION_MIN).max(DEVOTION_MAX),
  lastDevotionalWeek: z.number().int().positive().nullable(),
});

const playerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  position: z.enum(POSITIONS),
  age: z.number().int().min(14).max(50),
  appearance: appearanceSchema,
  attributes: attributesSchema,
  condition: conditionSchema,
  faith: faithSchema,
});

const goalCount = z.number().int().nonnegative();

/**
 * A recorded match. Goals are counts rather than percentages, and the rating
 * is a decimal — the only non-integer the state holds on purpose.
 */
const playedMatchSchema = z.object({
  round: z.number().int().positive(),
  homeClubId: z.string().min(1),
  awayClubId: z.string().min(1),
  homeGoals: goalCount,
  awayGoals: goalCount,
  playerGoals: goalCount,
  playerAssists: goalCount,
  rating: z.number().min(MIN_RATING).max(MAX_RATING),
});

/** A finished season, as the career history keeps it. */
const seasonRecordSchema = z.object({
  season: z.number().int().positive(),
  leagueId: z.string().min(1),
  clubId: z.string().min(1),
  tablePosition: z.number().int().positive(),
  appearances: goalCount,
  goals: goalCount,
  assists: goalCount,
  // Zero rather than MIN_RATING at the bottom: a season with no appearances
  // has no average, and recording it as a 1.0 would read as a terrible year.
  averageRating: z.number().min(0).max(MAX_RATING),
});

export const gameStateSchema = z.object({
  seed: uint32,
  createdAt: z.string().datetime(),
  clock: clockSchema,
  player: playerSchema,
  contract: contractSchema,
  finances: z.object({ balance: money }),
  seasonMatches: z.array(playedMatchSchema),
  history: z.array(seasonRecordSchema),
});

export type ValidatedGameState = z.infer<typeof gameStateSchema>;

/**
 * Validates an unknown value as a game state.
 *
 * Returns a result instead of throwing so callers can show the player a real
 * message ("this save file is not readable") rather than a crash.
 */
export function parseGameState(
  value: unknown,
): { ok: true; state: ValidatedGameState } | { ok: false; issues: string[] } {
  const result = gameStateSchema.safeParse(value);
  if (result.success) return { ok: true, state: result.data };

  return {
    ok: false,
    issues: result.error.issues.map(
      (issue) => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`,
    ),
  };
}
