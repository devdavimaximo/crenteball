/**
 * Reading the slingshot gesture.
 *
 * You pull back from the ball and let go; the ball launches the *opposite*
 * way, harder the further you pulled — a catapult, the New Star Soccer feel.
 * A live arrow shows where it will go while you drag.
 *
 * Pure: screen points and a way to lay a drag on the grass in, a pitch-space aim out. Turning the pull
 * into a launch direction is the part that decides whether the control feels
 * right, so it is the part that must be testable without a device.
 */
import type { Point } from '@/engine/domain/pitch';
import type { DragProjector } from '@/ui/match/pitch';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface SlingConfig {
  /** Shorter pulls than this are a cancel, not a weak shot. */
  readonly minDragPx: number;
  /** The limit: a pull this long is full power, and a longer one is no stronger. */
  readonly maxDragPx: number;
  /** Any committed pull launches at least this hard. */
  readonly minPower: number;
}

export interface SlingReading {
  /** Unit launch direction, in pitch space. */
  readonly dir: Point;
  /** 0..1 power. */
  readonly power: number;
  /** Pull length in pixels — for the UI to show tension building. */
  readonly dragPx: number;
}

/**
 * One limit for every ball of the match, whatever the moment: the same pull is
 * always the same power. Sized so that a pull starting on the
 * ball itself, low on the screen, still has room to reach it.
 */
export function defaultSlingConfig(viewport: { readonly width: number; readonly height: number }): SlingConfig {
  const maxDragPx = Math.min(viewport.width * 0.3, viewport.height * 0.135);
  return { minDragPx: maxDragPx * 0.14, maxDragPx, minPower: 0.1 };
}

/**
 * The launch direction and power for a pull from `start` to `current`.
 *
 * The pull is measured in screen pixels for a consistent feel at any zoom,
 * then laid on the pitch by whichever camera is looking — so a straight pull
 * launches straight on screen — and negated, because the ball goes away from
 * the pull.
 */
function launch(
  start: ScreenPoint,
  current: ScreenPoint,
  project: DragProjector,
): { dir: Point; dragPx: number } {
  const dxPx = current.x - start.x;
  const dyPx = current.y - start.y;
  const dragPx = Math.hypot(dxPx, dyPx);

  return { dir: project(-dxPx, -dyPx), dragPx };
}

/**
 * A finished pull. Null if it was too short to be a shot — a tap or a twitch
 * must never launch the ball.
 */
export function readSling(
  start: ScreenPoint,
  current: ScreenPoint,
  project: DragProjector,
  config: SlingConfig,
): SlingReading | null {
  const { dir, dragPx } = launch(start, current, project);
  if (dragPx < config.minDragPx) return null;

  return { dir, power: powerFor(dragPx, config), dragPx };
}

/**
 * The live reading while the finger is still down — never null, because there
 * is always an arrow to draw mid-pull.
 */
export function previewSling(
  start: ScreenPoint,
  current: ScreenPoint,
  project: DragProjector,
  config: SlingConfig,
): SlingReading {
  const { dir, dragPx } = launch(start, current, project);
  return { dir, power: powerFor(dragPx, config), dragPx };
}

function powerFor(dragPx: number, config: SlingConfig): number {
  return Math.min(1, Math.max(config.minPower, dragPx / config.maxDragPx));
}
