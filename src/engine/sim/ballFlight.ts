/**
 * The ball in flight, and the first thing it meets.
 *
 * Steps a real trajectory — gravity, drag, spin, bounce, grass — and stops at
 * whatever happens first: a defender in the way, a team-mate, the keeper, the
 * frame, the net. What the player sees is this very path, so nothing on the
 * screen can disagree with the result.
 */
import type { Reach } from '@/engine/balance/flight';
import {
  AFTERMATH_SECONDS,
  AIR_DRAG,
  BALL_RADIUS,
  BOUNCE,
  DEFENDER_REACH,
  GRAVITY,
  KEEPER_COMFORT,
  KEEPER_CURL_DECEPTION,
  KEEPER_DIVE_SPEED,
  KEEPER_DOUBT,
  KEEPER_DOUBT_STRETCH,
  KEEPER_FINISHING_DISGUISE,
  KEEPER_HIGH_COST,
  KEEPER_LOW_COST,
  KEEPER_MAX_REACH,
  KEEPER_REACTION,
  KEEPER_STRETCH,
  MAX_FLIGHT_SECONDS,
  REBOUND,
  ROLL_BELOW,
  ROLL_FRICTION,
  SPIN_DECAY,
  STEPS_PER_POINT,
  STEP_SECONDS,
  STOPPED_BELOW,
  TEAMMATE_REACH,
} from '@/engine/balance/flight';
import { GOAL_HALF_WIDTH, GOAL_HEIGHT, NET_DEPTH, POST_RADIUS } from '@/engine/balance/shot';
import { CURL_RATE, CURL_SKILL } from '@/engine/balance/strike';
import type { Point } from '@/engine/domain/pitch';
import { HALF_WIDTH, PITCH_LENGTH, distance } from '@/engine/domain/pitch';
import type { Rng } from '@/engine/rng';

import type { Launch } from './strike';

/** A ball position, `h` metres from the grass to its underside, `t` seconds after the strike. */
export interface FlightPoint {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly h: number;
}

export type FlightEnd = 'goal' | 'saved' | 'post' | 'wide' | 'defender' | 'teammate' | 'loose';

export interface BallFlight {
  readonly points: readonly FlightPoint[];
  readonly end: FlightEnd;
  /** Where and when it was settled; the path carries on a little after it. */
  readonly at: FlightPoint;
  /** Who got to it, when it ended with a defender or a team-mate. */
  readonly by: number | null;
}

export interface FlightContext {
  readonly from: Point;
  readonly launch: Launch;
  readonly defenders: readonly Point[];
  /** Empty for a shot: they stand clear of it. */
  readonly teammates: readonly Point[];
  readonly keeper: Point;
  readonly keeperRating: number;
  /** 0..100. How well he hides where the ball is going. */
  readonly finishing: number;
}

interface Body {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  curl: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function launchBody(from: Point, launch: Launch): Body {
  const angle = (launch.elevation * Math.PI) / 180;
  const along = launch.speed * Math.cos(angle);
  return {
    ...from,
    h: 0,
    vx: launch.dir.x * along,
    vy: launch.dir.y * along,
    vh: launch.speed * Math.sin(angle),
    curl: launch.curl,
  };
}

/** One step of physics, in place: this runs a few hundred times a strike. */
function advance(ball: Body, dt: number): void {
  const speed = Math.hypot(ball.vx, ball.vy, ball.vh);
  const rolling = ball.h <= 0 && ball.vh === 0;
  const along = Math.hypot(ball.vx, ball.vy);

  let keep = Math.max(0, 1 - AIR_DRAG * speed * dt);
  if (rolling && along > 0) keep *= Math.max(0, 1 - (ROLL_FRICTION * dt) / along);

  // Spin turns the direction of travel; it neither adds nor takes speed.
  const turn = ball.curl * dt;
  const vx = (ball.vx * Math.cos(turn) - ball.vy * Math.sin(turn)) * keep;
  const vy = (ball.vx * Math.sin(turn) + ball.vy * Math.cos(turn)) * keep;
  ball.vx = vx;
  ball.vy = vy;
  ball.curl *= 1 - SPIN_DECAY * dt;
  ball.x += vx * dt;
  ball.y += vy * dt;
  if (rolling) return;

  ball.vh = ball.vh * keep - GRAVITY * dt;
  ball.h += ball.vh * dt;
  if (ball.h > 0) return;

  ball.h = 0;
  const up = -ball.vh * BOUNCE.up;
  ball.vh = up < ROLL_BELOW ? 0 : up;
  if (ball.vh > 0) {
    ball.vx *= BOUNCE.along;
    ball.vy *= BOUNCE.along;
  }
}

function covers(reach: Reach, seconds: number): number {
  return reach.stretch + Math.min(reach.maxRun, reach.speed * Math.max(0, seconds - reach.reaction));
}

/** The closest of `people` who can play the ball right now, or -1. */
function whoReaches(ball: Body, people: readonly Point[], reach: Reach, seconds: number): number {
  if (ball.h + BALL_RADIUS > reach.height) return -1;
  let best = -1;
  let bestGap = covers(reach, seconds);
  people.forEach((person, i) => {
    const gap = distance(person, ball);
    if (gap <= bestGap) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
}

/**
 * A team-mate lets the ball come: he takes it when it is at his feet, or at
 * the point where it passes closest to him.
 */
function isNearest(ball: Body, mate: Point): boolean {
  if (distance(mate, ball) <= TEAMMATE_REACH.stretch) return true;
  return (ball.x - mate.x) * ball.vx + (ball.y - mate.y) * ball.vy >= 0;
}

function keeperSaves(ball: Body, context: FlightContext, seconds: number, doubt: number): boolean {
  const skill = context.keeperRating / 100;
  const curl = Math.abs(context.launch.curl) / (CURL_RATE * CURL_SKILL.max);
  const reaction =
    lerp(KEEPER_REACTION.worst, KEEPER_REACTION.best, skill) +
    curl * KEEPER_CURL_DECEPTION +
    (context.finishing / 100) * KEEPER_FINISHING_DISGUISE +
    doubt;
  const dive = lerp(KEEPER_DIVE_SPEED.worst, KEEPER_DIVE_SPEED.best, skill) * Math.max(0, seconds - reaction);

  const height = ball.h + BALL_RADIUS;
  const awkward =
    Math.max(0, KEEPER_COMFORT.low - height) * KEEPER_LOW_COST +
    Math.max(0, height - KEEPER_COMFORT.high) * KEEPER_HIGH_COST;
  const reach = Math.min(KEEPER_MAX_REACH - doubt * KEEPER_DOUBT_STRETCH, KEEPER_STRETCH + dive);
  return Math.abs(ball.x - context.keeper.x) + awkward <= reach;
}

function atTheGoalLine(ball: Body): 'goal' | 'post' | 'wide' {
  const height = ball.h + BALL_RADIUS;
  const side = Math.abs(ball.x);
  const touch = POST_RADIUS + BALL_RADIUS;
  if (side < GOAL_HALF_WIDTH - touch && height < GOAL_HEIGHT - touch) return 'goal';
  return side < GOAL_HALF_WIDTH + touch && height < GOAL_HEIGHT + touch ? 'post' : 'wide';
}

/** How deep the net hangs behind the line, at a given height. */
const netDepth = (h: number): number => lerp(NET_DEPTH.ground, NET_DEPTH.top, Math.min(1, h / GOAL_HEIGHT));

/** The net gives nothing back: past the line, the ball stays inside the goal. */
function holdInNet(ball: Body): void {
  const side = GOAL_HALF_WIDTH - BALL_RADIUS;
  ball.x = Math.max(-side, Math.min(side, ball.x));
  ball.y = Math.max(ball.y, -netDepth(ball.h));
}

export function flyBall(context: FlightContext, rng: Rng): BallFlight {
  const doubt = Math.max(-2 * KEEPER_DOUBT, Math.min(2 * KEEPER_DOUBT, rng.gaussian(0, KEEPER_DOUBT)));
  const ball = launchBody(context.from, context.launch);
  const points: FlightPoint[] = [];
  let step = 0;
  const now = (): FlightPoint => ({ t: step * STEP_SECONDS, x: ball.x, y: ball.y, h: ball.h });
  const move = () => {
    if (step % STEPS_PER_POINT === 0) points.push(now());
    advance(ball, STEP_SECONDS);
    step += 1;
  };

  const settle = (end: FlightEnd, by: number | null = null): BallFlight => {
    // It has to reach the net before the net can stop it, unless it dies on the way.
    while (end === 'goal' && ball.y > -netDepth(ball.h) && Math.hypot(ball.vx, ball.vy) > STOPPED_BELOW) {
      move();
      holdInNet(ball);
    }
    const at = now();
    points.push(at);
    rebound(ball, end);
    const last = step + AFTERMATH_SECONDS / STEP_SECONDS;
    step += 1;
    while (step < last) {
      move();
      if (end === 'goal') holdInNet(ball);
    }
    return { points, end, at, by };
  };

  while (step * STEP_SECONDS < MAX_FLIGHT_SECONDS) {
    const before = ball.y;
    move();
    const seconds = step * STEP_SECONDS;

    const defender = whoReaches(ball, context.defenders, DEFENDER_REACH, seconds);
    if (defender >= 0) return settle('defender', defender);

    const mate = whoReaches(ball, context.teammates, TEAMMATE_REACH, seconds);
    if (mate >= 0 && isNearest(ball, context.teammates[mate]!)) return settle('teammate', mate);

    const passesKeeper = before > context.keeper.y && ball.y <= context.keeper.y;
    if (passesKeeper && atTheGoalLine(ball) !== 'wide' && keeperSaves(ball, context, seconds, doubt)) {
      return settle('saved');
    }
    if (before > 0 && ball.y <= 0) return settle(atTheGoalLine(ball));
    if (Math.abs(ball.x) > HALF_WIDTH || ball.y > PITCH_LENGTH) return settle('loose');
    if (ball.h === 0 && Math.hypot(ball.vx, ball.vy) < STOPPED_BELOW) return settle('loose');
  }
  return settle('loose');
}

/** What each ending does to the ball's movement. Only the picture depends on it. */
function rebound(ball: Body, end: FlightEnd): void {
  const scale = (along: number, back = 1) => {
    ball.vx *= along;
    ball.vy *= along * back;
  };
  switch (end) {
    case 'goal':
      scale(REBOUND.net);
      ball.vh *= REBOUND.net;
      break;
    case 'post':
      scale(REBOUND.post, -1);
      break;
    case 'defender':
      scale(REBOUND.block, -1);
      break;
    case 'saved':
    case 'teammate':
      // Under control: it drops at his feet, or into his arms.
      scale(0);
      ball.vh = Math.min(0, ball.vh);
      break;
    case 'wide':
    case 'loose':
      break;
  }
  ball.curl = 0;
}
