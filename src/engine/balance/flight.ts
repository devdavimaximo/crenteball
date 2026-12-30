/**
 * Tuning for the ball in flight and the people it meets on the way.
 *
 * Real football physics, lightly rounded: gravity, air, spin, grass. Nobody
 * rolls a dice for a block or an interception — a defender gets there or he
 * does not, which is what makes going over or around him a real choice.
 */

/** Simulation step, in seconds. Fine enough that no ball skips past a post. */
export const STEP_SECONDS = 1 / 120;
/** Every how many steps a point is kept for drawing. */
export const STEPS_PER_POINT = 2;
export const MAX_FLIGHT_SECONDS = 6;
/** How long the ball is followed after its fate is settled, for the picture. */
export const AFTERMATH_SECONDS = 1.1;

export const BALL_RADIUS = 0.11;
export const GRAVITY = 9.81;
/** Air drag, per metre travelled. */
export const AIR_DRAG = 0.012;
/** Spin fades at this rate per second. */
export const SPIN_DECAY = 0.45;
/** Speed kept, up and along, when it bounces. */
export const BOUNCE = { up: 0.55, along: 0.82 };
/** A bounce slower than this, in m/s, becomes a roll. */
export const ROLL_BELOW = 1.1;
/** Grass braking a rolling ball, in m/s². */
export const ROLL_FRICTION = 3.2;
export const STOPPED_BELOW = 0.5;

/** How far a player covers: a stretch, plus running once he has reacted. */
export interface Reach {
  readonly stretch: number;
  readonly reaction: number;
  readonly speed: number;
  readonly maxRun: number;
  /** Highest ball centre he can play, in metres. */
  readonly height: number;
}

export const DEFENDER_REACH: Reach = { stretch: 0.42, reaction: 0.3, speed: 1.6, maxRun: 0.7, height: 1.7 };
export const TEAMMATE_REACH: Reach = { stretch: 1, reaction: 0.25, speed: 6, maxRun: 11, height: 2.15 };

/** The keeper's dive. Speed and reaction improve with his rating. */
export const KEEPER_STRETCH = 0.7;
export const KEEPER_MAX_REACH = 2.75;
export const KEEPER_REACTION = { worst: 0.36, best: 0.16 };
export const KEEPER_DIVE_SPEED = { worst: 3.6, best: 6.6 };
/**
 * Seconds of doubt, either way. The only luck left in the strike, and it is
 * the keeper's: some days he reads it early.
 */
export const KEEPER_DOUBT = 0.13;
/** Metres of full stretch he loses for every second of that doubt. */
export const KEEPER_DOUBT_STRETCH = 3;
/** Extra time he needs to read a ball with full curl. */
export const KEEPER_CURL_DECEPTION = 0.14;
/** Extra time he needs to read a born finisher, who hides where it is going. */
export const KEEPER_FINISHING_DISGUISE = 0.12;
/** Balls above this height, or along the grass, cost him reach. */
export const KEEPER_COMFORT = { low: 0.45, high: 1.35 };
export const KEEPER_LOW_COST = 0.3;
export const KEEPER_HIGH_COST = 1.2;

/** How the ball comes off each thing it hits: fraction of speed kept. */
export const REBOUND = { post: 0.5, block: 0.28, net: 0.05 };
