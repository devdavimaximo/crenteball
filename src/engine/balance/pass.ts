/** Tuning for telling a pass from a shot, and for what a completed one creates. */

/**
 * A ball received in a dangerous position doesn't just arrive — the team-mate
 * attacks it. This is the chance it becomes a goal outright.
 */
export const ASSIST_CONVERSION_BASE = 0.45;
/** A cross is met in a crowd. */
export const ASSIST_CROSS_FACTOR = 0.8;
/** A cross met outside the box is worth this much of one met inside. */
export const ASSIST_OUTSIDE_BOX_FACTOR = 0.6;
/**
 * A good passer puts it on the right foot: how much passing swings that
 * chance around the base, either way.
 */
export const PASSING_REFERENCE = 50;
export const PASSING_SWING = 0.3;

/** How close the aim must run to a team-mate to count as aimed at him, metres. */
export const PASS_TARGET_TOLERANCE = 6;

/**
 * How a shot is told from a pass: the aim ray must cross the goal line within
 * a post's width of the frame, from inside shooting range. Pointing merely
 * "towards goal" is not enough — a wide ball to a teammate does that too.
 */
export const SHOT_MOUTH_TOLERANCE = 2.5;
export const SHOT_MAX_DISTANCE = 34;
