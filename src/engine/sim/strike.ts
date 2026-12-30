/**
 * The strike: a ball comes, he connects, and the contact becomes a launch.
 *
 * Pure. The UI asks where the coming ball is, says where it was touched, and
 * gets a launch back. Coordinates of the strike area run -1..1 across, with y
 * growing upwards; a contact is measured from the centre of the ball in units
 * of its radius, so (0, -1) is right underneath.
 */
import {
  CENTRE_ELEVATION,
  CONTACT_FORGIVENESS,
  CURL_RATE,
  CURL_SKILL,
  DELIVERY_ARRIVES_AT,
  DELIVERY_BALL_RADIUS,
  DELIVERY_BASE_NERVES,
  DELIVERY_FAR_SCALE,
  DELIVERY_SECONDS,
  DELIVERY_SWAY,
  DELIVERY_SWAY_TURNS,
  EDGE_SPEED_LOSS,
  ELEVATION_CURVE,
  ELEVATION_HARD,
  ELEVATION_SOFT,
  GROUND_CONTACT,
  MAX_ELEVATION,
  MIN_LAUNCH_SPEED,
  TOP_SPEED,
} from '@/engine/balance/strike';
import type { Point } from '@/engine/domain/pitch';
import type { Rng } from '@/engine/rng';

/** Where the boot met the ball: x to the right, y up, inside the unit circle. */
export interface Contact {
  readonly x: number;
  readonly y: number;
}

/** A ball on its way to be struck. Plain data, so any instant can be asked for. */
export interface Delivery {
  readonly seconds: number;
  readonly from: Point;
  readonly to: Point;
  readonly sway: number;
  readonly swayTurns: number;
  readonly swayPhase: number;
}

export interface DeliveredBall {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface Launch {
  /** Horizontal unit direction: exactly the aim, always. */
  readonly dir: Point;
  /** Metres per second. */
  readonly speed: number;
  /** Degrees above the grass. */
  readonly elevation: number;
  /** Radians per second the path turns; positive bends to his right. */
  readonly curl: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** What is left of the occasion once composure has answered it, 0..1. */
export function nerves(pressure: number, composure: number): number {
  const exposed = clamp01(pressure) * (1 - clamp01(composure / 100));
  return DELIVERY_BASE_NERVES + (1 - DELIVERY_BASE_NERVES) * exposed;
}

export function rollDelivery(pressure: number, composure: number, rng: Rng): Delivery {
  const tension = nerves(pressure, composure);
  return {
    seconds: lerp(DELIVERY_SECONDS.calm, DELIVERY_SECONDS.frantic, tension),
    from: { x: rng.float(-1, 1), y: rng.float(0.9, 1.35) },
    to: { x: rng.float(-0.75, 0.75), y: rng.float(-1.45, -1.1) },
    sway: lerp(DELIVERY_SWAY.calm, DELIVERY_SWAY.frantic, tension) * rng.float(0.7, 1.3),
    swayTurns: rng.float(DELIVERY_SWAY_TURNS.min, DELIVERY_SWAY_TURNS.max),
    swayPhase: rng.float(0, Math.PI * 2),
  };
}

/** Where the ball is, or null once it has gone by. */
export function deliveredBallAt(delivery: Delivery, seconds: number): DeliveredBall | null {
  if (seconds < 0 || seconds > delivery.seconds) return null;

  const u = seconds / delivery.seconds;
  // The sway opens and closes with the path, so it starts and ends on its line.
  const sway =
    delivery.sway *
    Math.sin(Math.PI * u) *
    Math.sin(delivery.swayPhase + u * delivery.swayTurns * Math.PI * 2);
  const limit = 1 - DELIVERY_BALL_RADIUS;
  return {
    x: Math.max(-limit, Math.min(limit, lerp(delivery.from.x, delivery.to.x, u) + sway)),
    y: lerp(delivery.from.y, delivery.to.y, u) + sway * 0.4,
    radius: DELIVERY_BALL_RADIUS * lerp(DELIVERY_FAR_SCALE, 1, clamp01(u / DELIVERY_ARRIVES_AT)),
  };
}

/** The contact a touch makes, or null if it missed the ball altogether. */
export function contactFrom(ball: DeliveredBall, touch: Point): Contact | null {
  const x = (touch.x - ball.x) / ball.radius;
  const y = (touch.y - ball.y) / ball.radius;
  const off = Math.hypot(x, y);
  if (off > CONTACT_FORGIVENESS) return null;
  const scale = off > 1 ? 1 / off : 1;
  return { x: x * scale, y: y * scale };
}

function elevationFor(height: number, power: number, technique: number): number {
  const angle =
    height >= 0
      ? CENTRE_ELEVATION * (1 - clamp01(height / GROUND_CONTACT))
      : lerp(CENTRE_ELEVATION, MAX_ELEVATION, Math.min(1, -height) ** ELEVATION_CURVE);
  const hard = lerp(ELEVATION_HARD.raw, ELEVATION_HARD.polished, technique / 100);
  return angle * lerp(ELEVATION_SOFT, hard, power);
}

export interface Striker {
  /** Sets the ceiling of his power, and nothing else. */
  readonly strength: number;
  /** Finishing for a shot, passing for anything else. */
  readonly technique: number;
  readonly dribbling: number;
}

/** The fastest he can strike a ball, in m/s: a full pull, cleanly hit. */
export function topSpeed(strength: number): number {
  return lerp(TOP_SPEED.weakest, TOP_SPEED.strongest, strength / 100);
}

/** Turns aim, power and contact into a launch. No luck involved. */
export function launchFrom(dir: Point, power: number, contact: Contact, striker: Striker): Launch {
  const off = Math.min(1, Math.hypot(contact.x, contact.y));

  return {
    dir,
    speed: lerp(MIN_LAUNCH_SPEED, topSpeed(striker.strength), clamp01(power)) * (1 - EDGE_SPEED_LOSS * off * off),
    elevation: elevationFor(contact.y, clamp01(power), striker.technique),
    // As on a real pitch: struck on its right, the ball bends to the left.
    curl: -contact.x * CURL_RATE * lerp(CURL_SKILL.min, CURL_SKILL.max, striker.dribbling / 100),
  };
}
