/**
 * Turning the player's aim into an action.
 *
 * The top-down promise: you look up, and where you aim decides what you do.
 * Point at the goal and it is a shot; point at a teammate and it is a pass;
 * a wide ball into the box is a cross. This module is the classifier and the
 * dispatcher — it reads the aim, launches the ball from where it was struck,
 * and puts a name to how the flight ended.
 *
 * Pure and deterministic. The aim is a direction plus power, exactly what the
 * slingshot control produces; nothing here knows about pixels or drags.
 */
import { CROSS_MIN_ABS_X } from '@/engine/balance/moment';
import { PASS_TARGET_TOLERANCE, SHOT_MAX_DISTANCE, SHOT_MOUTH_TOLERANCE } from '@/engine/balance/pass';
import { GOAL_HALF_WIDTH } from '@/engine/balance/shot';
import type { Point } from '@/engine/domain/pitch';
import {
  angleToGoal,
  directionTo,
  distanceToGoal,
  distanceToSegment,
  isInsideBox,
} from '@/engine/domain/pitch';
import type { Rng } from '@/engine/rng';

import type { BallFlight } from './ballFlight';
import { flyBall } from './ballFlight';
import type { PassResult } from './pass';
import { assistChance } from './pass';
import type { ShotOutcome, ShotResult } from './shot';
import { chanceQuality } from './shot';
import type { Actor, MatchMoment } from './spatialMoment';
import type { Contact } from './strike';
import { launchFrom } from './strike';

export type ActionKind = 'shot' | 'pass' | 'cross' | 'through-ball';

/** The player's input: a unit direction on the pitch, and how hard he hit it. */
export interface Aim {
  readonly dir: Point;
  readonly power: number;
}

export interface PlayerSkills {
  readonly finishing: number;
  readonly passing: number;
  readonly dribbling: number;
  readonly strength: number;
  readonly composure: number;
  readonly keeperRating: number;
}

export interface ActionResult {
  readonly kind: ActionKind;
  /** Set when the action was a shot. */
  readonly shot: ShotResult | null;
  /** Set when the action was a pass, cross or through-ball. */
  readonly pass: PassResult | null;
  /** The teammate who received the ball, if any. */
  readonly receiverId: string | null;
  /** Did the team score directly from this action? */
  readonly goal: boolean;
  /** True if the player scored it himself; false if he set it up. */
  readonly scoredByPlayer: boolean;
  /** 0..1 quality of the chance created or taken — for the rating. */
  readonly quality: number;
  /** The path the ball really took. Null when he never touched it. */
  readonly flight: BallFlight | null;
}

const GOAL: Point = { x: 0, y: 0 };

/**
 * Where the aim ray crosses the goal line (y = 0), in metres.
 *
 * Infinity when the aim is not heading towards the line at all. This — not a
 * vague "is it pointing goalward" cone — is what tells a shot from a pass: a
 * wide ball played to a teammate near goal points goalward but crosses the
 * line thirty metres wide of the post.
 */
function goalLineCrossingX(ball: Point, aim: Aim): number {
  if (aim.dir.y >= -1e-3) return Infinity;
  const t = ball.y / -aim.dir.y;
  return ball.x + aim.dir.x * t;
}

/**
 * Which teammate, if any, the aim is played towards.
 *
 * The best-aligned teammate ahead of the aim ray, within tolerance of it —
 * so a slightly loose aim still finds the obvious man, but pointing into
 * empty space does not.
 */
function receiverFor(moment: MatchMoment, aim: Aim): Actor | null {
  let best: Actor | null = null;
  let bestOffset = PASS_TARGET_TOLERANCE;

  // A point far along the aim, to measure lane offset against.
  const far: Point = { x: moment.ball.x + aim.dir.x * 60, y: moment.ball.y + aim.dir.y * 60 };

  for (const mate of moment.teammates) {
    const toMate = directionTo(moment.ball, mate.point);
    // Only teammates roughly in the aimed direction.
    if (aim.dir.x * toMate.x + aim.dir.y * toMate.y < 0.3) continue;

    const offset = distanceToSegment(mate.point, moment.ball, far);
    if (offset < bestOffset) {
      bestOffset = offset;
      best = mate;
    }
  }

  return best;
}

export function classifyAction(moment: MatchMoment, aim: Aim): ActionKind {
  const crossX = goalLineCrossingX(moment.ball, aim);
  const aimedAtGoal =
    Math.abs(crossX) <= GOAL_HALF_WIDTH + SHOT_MOUTH_TOLERANCE &&
    distanceToGoal(moment.ball) <= SHOT_MAX_DISTANCE;

  if (aimedAtGoal) return 'shot';

  const receiver = receiverFor(moment, aim);
  if (receiver) {
    const wide = Math.abs(moment.ball.x) >= CROSS_MIN_ABS_X;
    return wide && isInsideBox(receiver.point) ? 'cross' : 'pass';
  }

  return 'through-ball';
}

function defendersInShotLane(moment: MatchMoment): number {
  return moment.defenders.filter((d) => distanceToSegment(d.point, moment.ball, GOAL) < 2.5).length;
}

function shotOf(moment: MatchMoment, outcome: ShotOutcome): ShotResult {
  return {
    outcome,
    xG: chanceQuality({
      distance: distanceToGoal(moment.ball),
      angle: angleToGoal(moment.ball),
      defenders: defendersInShotLane(moment),
    }),
  };
}

/** How a flight ended, if it ended at the goal, whatever he meant by it. */
const AT_GOAL: Partial<Record<BallFlight['end'], ShotOutcome>> = { goal: 'goal', saved: 'saved', post: 'post' };

export function resolveAction(
  moment: MatchMoment,
  aim: Aim,
  contact: Contact,
  skills: PlayerSkills,
  rng: Rng,
): ActionResult {
  const kind = classifyAction(moment, aim);
  const isShot = kind === 'shot';

  const flight = flyBall(
    {
      from: moment.ball,
      launch: launchFrom(aim.dir, aim.power, contact, {
        strength: skills.strength,
        technique: isShot ? skills.finishing : skills.passing,
        dribbling: skills.dribbling,
      }),
      defenders: moment.defenders.map((d) => d.point),
      teammates: isShot ? [] : moment.teammates.map((m) => m.point),
      keeper: moment.keeper,
      keeperRating: skills.keeperRating,
      finishing: skills.finishing,
    },
    rng,
  );

  // A cross that sneaks in is a goal all the same.
  const atGoal = AT_GOAL[flight.end];
  if (isShot || atGoal) {
    const shot = shotOf(moment, atGoal ?? (flight.end === 'defender' ? 'blocked' : 'off-target'));
    const goal = shot.outcome === 'goal';
    return { kind: 'shot', shot, pass: null, receiverId: null, goal, scoredByPlayer: goal, quality: shot.xG, flight };
  }

  const complete = flight.end === 'teammate';
  const chance = complete ? assistChance(flight.at, kind === 'cross', skills.passing) : 0;
  return {
    kind,
    shot: null,
    pass: {
      outcome: complete ? 'complete' : flight.end === 'defender' ? 'intercepted' : 'overhit',
      assistChance: chance,
    },
    receiverId: complete ? (moment.teammates[flight.by ?? -1]?.id ?? null) : null,
    // The team-mate may finish it on the spot.
    goal: complete && rng.chance(chance),
    scoredByPlayer: false,
    quality: chance,
    flight,
  };
}

/** The ball went by and he never touched it. */
export function missedBall(moment: MatchMoment, aim: Aim): ActionResult {
  return {
    kind: classifyAction(moment, aim),
    shot: null,
    pass: null,
    receiverId: null,
    goal: false,
    scoredByPlayer: false,
    quality: 0,
    flight: null,
  };
}
