/**
 * Staging: who moves where while the ball travels, and where the camera goes.
 *
 * The engine has already decided what happened. This turns that verdict into a
 * little piece of theatre: a run-up, a keeper who gets there or does not, a
 * team-mate who finishes the pass, a celebration. Pure function of time, so
 * any instant of any play can be drawn, tested or photographed on its own.
 */
import type { Point } from '@/engine/domain/pitch';
import { directionTo, distance } from '@/engine/domain/pitch';

import { flightMs, sampleActionAnimation } from '../topdownAnimation';
import type { ActionAnimationSpec, TopDownFrame } from '../topdownAnimation';
import type { Figure, TopDownEffects, TopDownScene } from '../topdownScene';
import type { Shot, Vec3 } from './camera';
import { CELEBRATION_RUN, KICK_CONTACT } from './poses';

/** Boot has to swing before it meets the ball. */
const WINDUP_MS = KICK_CONTACT * 1000;
/** A team-mate's touch between controlling the ball and striking it. */
const CONTROL_MS = 260;
const KEEPER_REACH = 1.75;
const DIVE_LEAD_MS = 430;
const CELEBRATION_SPEED = 5.5;
/** Pause on the ball in the net before cutting to the scorer. */
const CUT_TO_SCORER_MS = 620;

const HOLD_MS = { goal: 3000, other: 1050 };

interface Leg {
  readonly spec: ActionAnimationSpec;
  /** When the kicker starts his swing. */
  readonly startMs: number;
  /** When the boot meets the ball. */
  readonly strikeMs: number;
  readonly arriveMs: number;
}

export interface Play {
  readonly legs: readonly Leg[];
  /** Index into the team-mates of whoever the ball is meant for, or -1. */
  readonly receiver: number;
  readonly goal: boolean;
  readonly durationMs: number;
}

export interface StagedFrame {
  readonly scene: TopDownScene;
  readonly effects: TopDownEffects;
  readonly shot: Shot;
  /** The outcome is now plain to see: time for the banner. */
  readonly settled: boolean;
}

function nearest(figures: readonly Figure[], to: Point): number {
  let best = -1;
  let bestDistance = Infinity;
  figures.forEach((figure, i) => {
    const d = distance(figure.at, to);
    if (d < bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}

function legFrom(spec: ActionAnimationSpec, startMs: number): Leg {
  const strikeMs = startMs + WINDUP_MS;
  return { spec, startMs, strikeMs, arriveMs: strikeMs + flightMs(spec) };
}

/** Breaks a resolved action into kicks. A pass that ends in a goal is two. */
export function planPlay(scene: TopDownScene, spec: ActionAnimationSpec): Play {
  const isPass = spec.outcome === 'complete' || spec.outcome === 'intercepted' || spec.outcome === 'overhit';
  const receiver = isPass ? nearest(scene.teammates, spec.to) : -1;
  const assisted = spec.goal && isPass;

  const first = legFrom(assisted ? { ...spec, goal: false } : spec, 0);
  const legs = [first];
  if (assisted) {
    // He finishes across the keeper, into the far side.
    const far = scene.keeper.at.x > 0 ? -1 : 1;
    legs.push(
      legFrom(
        { from: spec.to, to: { x: far * 2.6, y: -1.4 }, peakHeight: 0.5, outcome: 'goal', goal: true, power: 0.75 },
        first.arriveMs + CONTROL_MS - WINDUP_MS,
      ),
    );
  }

  const last = legs[legs.length - 1]!;
  return {
    legs,
    receiver,
    goal: spec.goal,
    durationMs: last.arriveMs + (spec.goal ? HOLD_MS.goal : HOLD_MS.other),
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const towards = (a: Point, b: Point, t: number): Point => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Where a kicker stands so that his right boot, not his knee, meets the ball. */
export function stanceBehind(ball: Point, facing: Point): Point {
  const right = { x: -facing.y, y: facing.x };
  return { x: ball.x - facing.x * 0.62 - right.x * 0.12, y: ball.y - facing.y * 0.62 - right.y * 0.12 };
}

const ahead = (from: Point, dir: Point, metres = 10): Point => ({ x: from.x + dir.x * metres, y: from.y + dir.y * metres });

/** Everyone waiting: the player addresses the ball, turned the way he aims. */
export function stageWaiting(scene: TopDownScene): TopDownScene {
  const dir = scene.aim?.dir ?? directionTo(scene.ball, { x: 0, y: 0 });
  return { ...scene, player: { ...scene.player, at: stanceBehind(scene.ball, dir), face: ahead(scene.ball, dir) } };
}

/** The same staged scene, for any moment `elapsedMs` after the player lets go. */
export function stagePlay(scene: TopDownScene, play: Play, elapsedMs: number, base: Shot): StagedFrame {
  const legIndex = play.legs.findLastIndex((leg) => elapsedMs >= leg.strikeMs);
  const leg = play.legs[Math.max(0, legIndex)]!;
  const last = play.legs[play.legs.length - 1]!;
  const frame = sampleActionAnimation(leg.spec, Math.max(0, elapsedMs - leg.strikeMs));
  const struck = legIndex >= 0;
  const ball = struck ? flightHeight(leg, frame, elapsedMs) : { x: scene.ball.x, y: scene.ball.y, h: 0 };

  const seconds = (ms: number) => Math.max(0, elapsedMs - ms) / 1000;
  const settled = elapsedMs >= last.arriveMs + (play.goal ? 150 : 250);
  const scorerIsMate = play.legs.length > 1;

  const player = stagePlayer(scene, play, elapsedMs);
  const teammates = scene.teammates.map((mate, i): Figure => {
    if (i === play.receiver) return stageReceiver(mate, play, elapsedMs, ball);
    // The others need a beat to realise it went in.
    const joy = elapsedMs - last.arriveMs - 320;
    if (play.goal && joy > 0) return celebrating(mate, joy / 1000);
    return { ...mate, face: ball };
  });

  const staged: TopDownScene = {
    ...scene,
    aim: null,
    player,
    teammates,
    defenders: stageDefenders(scene, play, elapsedMs, ball),
    keeper: stageKeeper(scene.keeper, last, elapsedMs, ball),
    ball: { x: ball.x, y: ball.y },
    ballHeight: ball.h,
    focus: towards(scene.ball, ball, 0.6),
  };

  const effects: TopDownEffects = {
    trail: struck ? frame.trail : [],
    turf: struck ? frame.turf : [],
    netImpact: frame.netImpact && struck ? { ...frame.netImpact, strength: netSwing(seconds(last.arriveMs)) } : null,
    shakeX: struck ? frame.shakeX * 0.35 : 0,
    shakeY: struck ? frame.shakeY * 0.35 : 0,
    flash: struck ? frame.flash : 0,
  };

  const scorer = scorerIsMate ? (teammates[play.receiver] ?? player) : player;
  return { scene: staged, effects, shot: direct(play, last, elapsedMs, ball, scorer, base), settled };
}

/** A net billows, swings back and settles; it does not just deflate. */
function netSwing(seconds: number): number {
  return Math.exp(-seconds * 2.4) * (0.55 + 0.45 * Math.cos(seconds * 9));
}

/** A team-mate's finish arrives at a height; the 2D view only needed it to arrive. */
function flightHeight(leg: Leg, frame: TopDownFrame, elapsedMs: number): { x: number; y: number; h: number } {
  const { spec } = leg;
  // The engine's own path already has its height.
  if (spec.flight || spec.outcome !== 'goal') return frame.ball;

  const arrival = 0.35 + spec.power * 1.35;
  const u = clamp01((elapsedMs - leg.strikeMs) / (leg.arriveMs - leg.strikeMs));
  const drop = clamp01((elapsedMs - leg.arriveMs) / 480);
  return { ...frame.ball, h: Math.max(0, frame.ball.h * 0.5 * (1 - drop) + arrival * u * (1 - drop * drop)) };
}

/** The way he swings: along the ball's first steps, not where a curl ends up. */
function strikeDirection({ from, to, outcome, flight }: ActionAnimationSpec): Point {
  // A ball he missed runs on behind him.
  if (outcome === 'whiff') return directionTo(to, from);
  return directionTo(from, flight?.points[1] ?? to);
}

function stagePlayer(scene: TopDownScene, play: Play, elapsedMs: number): Figure {
  const first = play.legs[0]!;
  const last = play.legs[play.legs.length - 1]!;
  const dir = strikeDirection(first.spec);
  const at = stanceBehind(scene.ball, dir);
  const figure: Figure = { ...scene.player, at, face: ahead(at, dir), action: { name: 'kick', time: elapsedMs / 1000 } };

  const verdictMs = last.arriveMs + 180;
  if (elapsedMs < verdictMs) return figure;
  const time = (elapsedMs - verdictMs) / 1000;
  if (play.goal) return celebrating(figure, time);

  const failed = last.spec.outcome !== 'complete';
  return { ...figure, action: { name: failed ? 'dejected' : 'idle', time } };
}

/** Peels away towards the near touchline and back up the pitch, then kneels. */
function celebrating(figure: Figure, time: number): Figure {
  const side = figure.at.x >= 0 ? 1 : -1;
  const dir = { x: side * 0.42, y: 0.91 };
  const run = Math.min(time, CELEBRATION_RUN + 0.15) * CELEBRATION_SPEED;
  const at = ahead(figure.at, dir, run);
  return { ...figure, at, face: ahead(at, dir), action: { name: 'celebrate', time } };
}

function stageReceiver(mate: Figure, play: Play, elapsedMs: number, ball: Point): Figure {
  const [first, second] = play.legs;
  const target = first!.spec.to;
  const shotDir = second ? directionTo(target, second.spec.to) : directionTo(target, first!.spec.from);
  const spot = second ? stanceBehind(target, shotDir) : target;
  const reactMs = first!.strikeMs - 60;
  const progress = clamp01((elapsedMs - reactMs) / (first!.arriveMs - reactMs));

  if (second && elapsedMs >= second.arriveMs + 180) {
    return celebrating({ ...mate, at: spot }, (elapsedMs - second.arriveMs - 180) / 1000);
  }
  if (second && elapsedMs >= second.startMs && progress >= 1) {
    return { ...mate, at: spot, face: ahead(spot, shotDir), action: { name: 'kick', time: (elapsedMs - second.startMs) / 1000 } };
  }
  const moving = progress > 0 && progress < 1 && distance(mate.at, spot) > 0.5;
  return {
    ...mate,
    at: towards(mate.at, spot, smooth(progress)),
    face: moving ? spot : ball,
    action: { name: moving ? 'run' : 'idle', time: elapsedMs / 1000 },
  };
}

function stageDefenders(scene: TopDownScene, play: Play, elapsedMs: number, ball: Point): Figure[] {
  const first = play.legs[0]!;
  const { outcome, to } = first.spec;
  const active = outcome === 'blocked' || outcome === 'intercepted' ? nearest(scene.defenders, to) : -1;

  return scene.defenders.map((defender, i): Figure => {
    if (i !== active) {
      // The rest drift with the ball, as a back line does.
      const drift = smooth((elapsedMs - first.strikeMs) / 1400) * 0.12;
      return { ...defender, at: towards(defender.at, { x: ball.x, y: defender.at.y }, drift), face: ball };
    }
    const progress = smooth((elapsedMs - first.startMs - 90) / (first.arriveMs - first.startMs - 90));
    const lunge = elapsedMs - (first.arriveMs - 200);
    return {
      ...defender,
      at: towards(defender.at, stanceBehind(to, directionTo(to, first.spec.from)), progress),
      face: first.spec.from,
      action: lunge > 0
        ? { name: 'block', time: lunge / 1000 }
        : { name: 'run', time: elapsedMs / 1000 },
    };
  });
}

function stageKeeper(keeper: Figure, last: Leg, elapsedMs: number, ball: Point): Figure {
  const { outcome, to, from } = last.spec;
  const facing: Figure = { ...keeper, face: { x: from.x, y: from.y } };
  const isShot = outcome === 'goal' || outcome === 'saved' || outcome === 'post' || outcome === 'off';
  if (!isShot) return { ...keeper, face: ball };

  const gap = to.x - keeper.at.x;
  const side = gap >= 0 ? 1 : -1;
  const near = Math.abs(gap) < 0.7;
  // Beaten means late: the same dive, started after it could have mattered.
  const late = outcome === 'goal' ? 190 : 0;
  const diveMs = Math.max(last.strikeMs + 70, last.arriveMs - DIVE_LEAD_MS) + late;
  if (elapsedMs < diveMs) return facing;

  const time = (elapsedMs - diveMs) / 1000;
  if (near) return { ...facing, action: { name: 'block', time } };

  // Slide across so that a save is made with the hands, not by the scenery.
  const reach = outcome === 'saved' ? to.x - side * KEEPER_REACH : keeper.at.x;
  const at = { x: lerp(keeper.at.x, reach, smooth(time / 0.36)), y: keeper.at.y };
  // Square to the pitch, so that his left and right are the goal's.
  return { ...facing, at, face: { x: at.x, y: at.y + 10 }, action: { name: 'dive', time, side } };
}

/** Follows the ball in, then, for a goal, cuts to a low orbit of the scorer. */
function direct(play: Play, last: Leg, elapsedMs: number, ball: Point & { h: number }, scorer: Figure, base: Shot): Shot {
  const firstStrike = play.legs[0]!.strikeMs;
  const push = smooth((elapsedMs - firstStrike) / (last.arriveMs - firstStrike)) * 0.42;
  const follow: Shot = {
    position: mix3(base.position, [ball.x, Math.max(2.2, base.position[1] * 0.6), ball.y + 6], push),
    target: mix3(base.target, [ball.x, ball.h + 0.8, ball.y], push * 1.5),
  };
  if (!play.goal || elapsedMs < last.arriveMs + CUT_TO_SCORER_MS) return follow;

  const time = (elapsedMs - last.arriveMs - CUT_TO_SCORER_MS) / 1000;
  const angle = 0.35 + time * 0.16;
  const radius = 5.4 - smooth(time / 2.5) * 1.2;
  return {
    // In front of him, looking back towards the goal and the end he scored at.
    position: [scorer.at.x + Math.sin(angle) * radius, 1.15, scorer.at.y + Math.cos(angle) * radius],
    target: [scorer.at.x, 1.35, scorer.at.y],
  };
}
