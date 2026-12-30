/** The goal, and how good a chance is. What the ball does lives in `flight.ts`. */

/** Regulation goal, in metres. The frame everything is measured against. */
export const GOAL_WIDTH = 7.32;
export const GOAL_HEIGHT = 2.44;
export const GOAL_HALF_WIDTH = GOAL_WIDTH / 2;
export const POST_RADIUS = 0.06;
/** How far behind the line the net hangs, under the bar and at the grass. */
export const NET_DEPTH = { top: 0.9, ground: 2.1 };

/** Expected-goals heuristic, for the rating only — never for resolving a shot. */
export const XG_DISTANCE_SCALE = 11;
export const XG_MIN = 0.01;
export const XG_MAX = 0.95;
/** How much each defender in the lane takes off a chance. */
export const XG_DEFENDER_WEIGHT = 0.45;
