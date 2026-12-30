/**
 * Where the match camera stands.
 *
 * Behind the ball and above it, looking up the pitch: low enough to see the
 * stands and the sky, high enough to read the gaps. Pure maths, so "can the
 * player see the team-mate he is meant to find?" is a unit test and not
 * something discovered on a phone.
 *
 * World axes: pitch x is X, height is Y, and pitch y is Z. The goal is at the
 * origin and play runs towards -Z.
 */
import type { Point } from '@/engine/domain/pitch';
import { HALF_WIDTH, PITCH_LENGTH, directionTo } from '@/engine/domain/pitch';

export type Vec3 = readonly [number, number, number];

export const FOV_DEGREES = 56;

export interface Shot {
  readonly position: Vec3;
  readonly target: Vec3;
}

const DISTANCES = { from: 9, to: 48, step: 1.5 };
/** How far the camera may swing off the line to goal, in degrees. */
const YAWS = [0, 8, -8, 16, -16, 26, -26, 38, -38, 52, -52, 66, -66];
/** How far it may slide sideways, as a fraction of its distance. */
const SLIDES = [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36];
/** What a swing or a slide costs, in metres of distance, against stepping back. */
const YAW_COST = 0.16;
const SLIDE_COST = 9;
/** Leaving someone out of frame is worth stepping back this far to avoid. */
const MISSED_COST = 70;
/** Losing sight of the goal matters too, but less than losing a team-mate. */
const GOAL_COST = 40;

/** How much of the frame the action may use; the rest is breathing room. */
const SAFE_X = 0.86;
/** The ball stays further in: the athlete about to strike it stands beside it. */
const SAFE_BALL_X = 0.62;
const SAFE_BOTTOM = -0.78;
const SAFE_TOP = 0.66;
/** Metres of height per metre of distance: the further back, the higher. */
const RISE = 0.4;
const BASE_HEIGHT = 1.9;
/** Looking above the ground rather than at it leaves room for the stadium. */
const AIM_HEIGHT = 1.5;
const AIM_RISE = 0.09;
const CHEST_HEIGHT = 0.9;

/** The camera stays on the grass side of the stands. */
const LIMIT_X = HALF_WIDTH + 4;
const LIMIT_Z = PITCH_LENGTH + 4;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalise = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** Normalised device coordinates of a world point, or null if behind the lens. */
export function toNdc(point: Vec3, shot: Shot, aspect: number): { x: number; y: number } | null {
  const forward = normalise(sub(shot.target, shot.position));
  const right = normalise(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const relative = sub(point, shot.position);
  const depth = dot(relative, forward);
  if (depth <= 0.1) return null;

  const halfHeight = Math.tan((FOV_DEGREES * Math.PI) / 360) * depth;
  return {
    x: dot(relative, right) / (halfHeight * aspect),
    y: dot(relative, up) / halfHeight,
  };
}

function shotAt(ball: Point, forward: Point, distance: number, slide: number): Shot {
  const right = { x: -forward.y, y: forward.x };
  const x = ball.x + right.x * slide * distance;
  const y = ball.y + right.y * slide * distance;
  return {
    position: [x - forward.x * distance, BASE_HEIGHT + distance * RISE, y - forward.y * distance],
    target: [x + forward.x * distance, AIM_HEIGHT + distance * AIM_RISE, y + forward.y * distance],
  };
}

function rotate(v: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return { x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) };
}

/**
 * The tightest shot that keeps the ball and the people he might pass to in the
 * safe part of the frame, preferring to look straight at goal.
 *
 * The ball is always framed. Team-mates on opposite flanks can be 40 metres
 * apart, which no sane camera fits on a tall phone; then it frames as many as
 * it can, and the screen points at the rest (see `edgeMarkers`).
 */
export function frameMoment(ball: Point, others: readonly Point[], aspect: number): Shot {
  const toGoal = directionTo(ball, { x: 0, y: 0 });
  const feet = chest(ball);
  const options = others.map(chest);

  let best: Shot = shotAt(ball, toGoal, DISTANCES.from, 0);
  let bestCost = Infinity;

  for (const yaw of YAWS) {
    const forward = rotate(toGoal, yaw);
    for (const slide of SLIDES) {
      const extra = Math.abs(yaw) * YAW_COST + Math.abs(slide) * SLIDE_COST;
      for (let d = DISTANCES.from; d + extra < bestCost && d <= DISTANCES.to; d += DISTANCES.step) {
        const shot = shotAt(ball, forward, d, slide);
        if (Math.abs(shot.position[0]) > LIMIT_X || shot.position[2] > LIMIT_Z) break;
        if (!isFramed(feet, shot, aspect, SAFE_BALL_X)) continue;

        const missed = options.filter((point) => !isFramed(point, shot, aspect)).length;
        const goal = GOAL_MOUTH.every((point) => isFramed(point, shot, aspect)) ? 0 : GOAL_COST;
        const cost = d + extra + missed * MISSED_COST + goal;
        if (cost < bestCost) {
          best = shot;
          bestCost = cost;
        }
      }
    }
  }
  return best;
}

const GOAL_MOUTH: readonly Vec3[] = [
  [-3.66, 1.2, 0],
  [3.66, 1.2, 0],
];

const chest = (p: Point): Vec3 => [p.x, CHEST_HEIGHT, p.y];

function isFramed(point: Vec3, shot: Shot, aspect: number, safeX = SAFE_X): boolean {
  const ndc = toNdc(point, shot, aspect);
  return (
    ndc !== null && Math.abs(ndc.x) <= safeX && ndc.y >= SAFE_BOTTOM && ndc.y <= SAFE_TOP
  );
}

/**
 * Turns a drag on the screen into a direction on the grass, for a camera
 * looking along `shot`. Dragging down always means "towards me".
 */
export function screenToPitchDirection(dx: number, dy: number, shot: Shot): Point {
  const fx = shot.target[0] - shot.position[0];
  const fz = shot.target[2] - shot.position[2];
  const length = Math.hypot(fx, fz) || 1;
  const forward = { x: fx / length, y: fz / length };
  const right = { x: -forward.y, y: forward.x };
  const x = right.x * dx - forward.x * dy;
  const y = right.y * dx - forward.y * dy;
  const size = Math.hypot(x, y) || 1;
  return { x: x / size, y: y / size };
}

export interface EdgeMarker {
  /** Position on screen, 0..1 from the top left, pinned near the border. */
  readonly x: number;
  readonly y: number;
  /** Which way he is, in radians, 0 pointing right and growing clockwise. */
  readonly angle: number;
}

const EDGE_INSET = 0.9;

/** One marker per person outside the frame, so no option is ever invisible. */
export function edgeMarkers(points: readonly Point[], shot: Shot, aspect: number): EdgeMarker[] {
  const markers: EdgeMarker[] = [];
  for (const point of points) {
    const ndc = toNdc(chest(point), shot, aspect);
    if (!ndc || (Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1)) continue;

    const scale = EDGE_INSET / Math.max(Math.abs(ndc.x), Math.abs(ndc.y));
    markers.push({
      x: (ndc.x * scale + 1) / 2,
      y: (1 - ndc.y * scale) / 2,
      angle: Math.atan2(-ndc.y, ndc.x * aspect),
    });
  }
  return markers;
}
