/**
 * How a body moves: every action is a pure function of time.
 *
 * No clips to load and no blending state to go wrong: ask for "0.31 seconds
 * into a dive" and you always get the same skeleton. Angles are in radians on
 * each joint's own axes. He faces +Z with his left at +X, so on X a negative
 * angle swings a limb forward and a positive one leans the trunk forward.
 */
import { BONES } from './athleteBody';
import type { BoneName } from './athleteBody';
import type { Vec3 } from './camera';

export type ActionName =
  | 'idle' | 'ready' | 'keeper' | 'run' | 'kick' | 'dive' | 'block' | 'celebrate' | 'pray' | 'dejected';

export interface FigureAction {
  readonly name: ActionName;
  /** Seconds since the action began. */
  readonly time: number;
  /** For a dive: -1 to his right, +1 to his left. */
  readonly side?: number;
}

export interface Pose {
  readonly rotations: Readonly<Record<BoneName, Vec3>>;
  /** Moves the hips, in metres at the reference height. */
  readonly offset: Vec3;
  /** Tips the whole body, for a dive. */
  readonly tilt: Vec3;
}

type BonePose = Partial<Record<BoneName, Vec3>>;
interface Draft {
  readonly bones: BonePose;
  readonly offset?: Vec3;
  readonly tilt?: Vec3;
}

const REST: Vec3 = [0, 0, 0];
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

function mixDrafts(a: Draft, b: Draft, t: number): Draft {
  const bones: BonePose = {};
  for (const bone of BONES) {
    if (a.bones[bone] || b.bones[bone]) {
      bones[bone] = lerp3(a.bones[bone] ?? REST, b.bones[bone] ?? REST, t);
    }
  }
  return {
    bones,
    offset: lerp3(a.offset ?? REST, b.offset ?? REST, t),
    tilt: lerp3(a.tilt ?? REST, b.tilt ?? REST, t),
  };
}

/** Plays through poses pinned to moments in time, easing between them. */
function keyframes(frames: readonly (readonly [at: number, pose: Draft])[], time: number): Draft {
  const next = frames.findIndex(([at]) => at > time);
  if (next === 0) return frames[0]![1];
  if (next === -1) return frames[frames.length - 1]![1];
  const [t0, a] = frames[next - 1]!;
  const [t1, b] = frames[next]!;
  return mixDrafts(a, b, smooth((time - t0) / (t1 - t0)));
}

function idle(time: number): Draft {
  const breath = Math.sin(time * 1.9);
  const sway = Math.sin(time * 0.8);
  return {
    bones: {
      spine: [0.05 + breath * 0.012, sway * 0.04, 0],
      chest: [0.04 + breath * 0.02, 0, 0],
      head: [-0.05, sway * 0.12, 0],
      armL: [0.06, 0, 0.17 + breath * 0.015], foreL: [-0.35, 0, 0],
      armR: [0.06, 0, -0.17 - breath * 0.015], foreR: [-0.35, 0, 0],
      thighL: [-0.1, 0, 0.09], shinL: [0.16, 0, 0], footL: [-0.05, 0, -0.08],
      thighR: [-0.02, 0, -0.09], shinR: [0.06, 0, 0], footR: [-0.03, 0, 0.08],
    },
    offset: [sway * 0.012, -0.012, 0],
  };
}

/** A defender on his toes: knees bent, arms out, never still. */
function ready(time: number): Draft {
  const bob = Math.abs(Math.sin(time * 4.2));
  return {
    bones: {
      spine: [0.28, 0, 0], chest: [0.14, 0, 0], head: [-0.32, 0, 0],
      armL: [-0.15, 0, 0.62], foreL: [-0.75, 0, 0],
      armR: [-0.15, 0, -0.62], foreR: [-0.75, 0, 0],
      thighL: [-0.62 - bob * 0.06, 0, 0.24], shinL: [0.98 + bob * 0.1, 0, 0], footL: [-0.36, 0, -0.2],
      thighR: [-0.5 - bob * 0.06, 0, -0.24], shinR: [0.86 + bob * 0.1, 0, 0], footR: [-0.36, 0, 0.2],
    },
    offset: [0, -0.115 - bob * 0.02, 0],
  };
}

function keeper(time: number): Draft {
  const base = ready(time * 1.15);
  return {
    ...base,
    bones: {
      ...base.bones,
      armL: [-0.5, 0, 0.78], foreL: [-0.85, 0, 0.1],
      armR: [-0.5, 0, -0.78], foreR: [-0.85, 0, -0.1],
    },
  };
}

const STRIDE_RATE = 9.4;

function run(time: number): Draft {
  const s = Math.sin(time * STRIDE_RATE);
  const c = Math.cos(time * STRIDE_RATE);
  return {
    bones: {
      hips: [0, s * 0.12, 0],
      spine: [0.2, -s * 0.12, 0], chest: [0.08, -s * 0.16, 0], head: [-0.2, s * 0.16, 0],
      armL: [s * 0.85, 0, 0.14], foreL: [-1.45, 0, 0],
      armR: [-s * 0.85, 0, -0.14], foreR: [-1.45, 0, 0],
      // The knee folds hardest while its thigh is swinging through.
      thighL: [-0.25 - s * 0.85, 0, 0.02], shinL: [0.45 + Math.max(0, -c) * 1.25, 0, 0], footL: [0.1, 0, 0],
      thighR: [-0.25 + s * 0.85, 0, -0.02], shinR: [0.45 + Math.max(0, c) * 1.25, 0, 0], footR: [0.1, 0, 0],
    },
    offset: [0, -0.045 + Math.abs(c) * 0.055, 0],
  };
}

/** Seconds from the start of `kick` until boot meets ball. */
export const KICK_CONTACT = 0.3;

const BACKSWING: Draft = {
  bones: {
    hips: [0, -0.35, 0], spine: [0.1, 0.2, 0], chest: [-0.12, 0.35, 0], head: [0.18, 0, 0],
    armL: [-0.5, 0, 1.25], foreL: [-0.4, 0, 0], armR: [0.65, 0, -0.45], foreR: [-0.6, 0, 0],
    thighL: [-0.34, 0, 0.06], shinL: [0.42, 0, 0], footL: [-0.12, 0, 0],
    thighR: [0.85, 0, -0.12], shinR: [1.55, 0, 0], footR: [0.65, 0, 0],
  },
  offset: [0, -0.05, 0],
};
const STRIKE: Draft = {
  bones: {
    hips: [0, 0.2, 0], spine: [0.24, -0.1, 0], chest: [0.16, -0.2, 0], head: [0.15, 0, 0],
    armL: [0.25, 0, 0.95], foreL: [-0.5, 0, 0], armR: [-0.35, 0, -0.65], foreR: [-0.5, 0, 0],
    thighL: [-0.1, 0, 0.08], shinL: [0.24, 0, 0], footL: [-0.12, 0, 0],
    thighR: [-0.5, 0, -0.06], shinR: [0.32, 0, 0], footR: [0.75, 0, 0],
  },
  offset: [0, -0.025, 0],
};
const FOLLOW_THROUGH: Draft = {
  bones: {
    hips: [0, 0.45, 0], spine: [-0.06, -0.2, 0], chest: [0.05, -0.32, 0], head: [-0.02, 0, 0],
    armL: [0.55, 0, 0.75], foreL: [-0.6, 0, 0], armR: [-0.95, 0, -0.55], foreR: [-0.45, 0, 0],
    thighL: [0.06, 0, 0.06], shinL: [0.08, 0, 0], footL: [0.3, 0, 0],
    thighR: [-1.45, 0, 0.12], shinR: [0.22, 0, 0], footR: [0.5, 0, 0],
  },
  offset: [0, 0.045, 0.05],
};

function kick(time: number): Draft {
  return keyframes(
    [
      [0, idle(0)],
      [0.2, BACKSWING],
      [KICK_CONTACT, STRIKE],
      [0.46, FOLLOW_THROUGH],
      [0.95, idle(0.95)],
    ],
    time,
  );
}

function dive(time: number, side: number): Draft {
  const s = side >= 0 ? 1 : -1;
  const push: Draft = {
    bones: {
      spine: [0.35, 0, -0.2 * s], chest: [0.15, 0, -0.1 * s], head: [-0.35, 0, 0],
      armL: [-0.8, 0, 0.9], foreL: [-0.6, 0, 0], armR: [-0.8, 0, -0.9], foreR: [-0.6, 0, 0],
      thighL: [-0.95, 0, 0.3], shinL: [1.45, 0, 0], footL: [-0.5, 0, 0],
      thighR: [-0.95, 0, -0.3], shinR: [1.45, 0, 0], footR: [-0.5, 0, 0],
    },
    offset: [0.1 * s, -0.24, 0],
    tilt: [0, 0, -0.3 * s],
  };
  const flight: Draft = {
    bones: {
      spine: [-0.1, 0, -0.1 * s], chest: [-0.12, 0, -0.1 * s], head: [-0.15, 0, 0.1 * s],
      // Both arms thrown past the head, towards the ball.
      armL: [0, 0, 2.75], foreL: [-0.15, 0, 0], armR: [0, 0, -2.75], foreR: [-0.15, 0, 0],
      thighL: [-0.25, 0, 0.16], shinL: [0.5, 0, 0], footL: [0.5, 0, 0],
      thighR: [0.12, 0, -0.16], shinR: [0.65, 0, 0], footR: [0.5, 0, 0],
    },
    offset: [0.75 * s, 0.05, 0],
    tilt: [0, 0, -1.38 * s],
  };
  const landed: Draft = { ...flight, offset: [1.05 * s, -0.74, 0], tilt: [0, 0, -1.52 * s] };
  return keyframes([[0, keeper(0)], [0.13, push], [0.42, flight], [0.74, landed]], time);
}

function block(time: number): Draft {
  const lunge: Draft = {
    bones: {
      spine: [0.12, 0, 0], chest: [0.05, 0, 0], head: [-0.1, 0, 0],
      armL: [0.35, 0, 0.35], foreL: [-1.0, 0, 0], armR: [0.35, 0, -0.35], foreR: [-1.0, 0, 0],
      thighL: [-1.05, 0, 0.2], shinL: [0.35, 0, 0], footL: [-0.2, 0, 0],
      thighR: [0.35, 0, -0.16], shinR: [0.85, 0, 0], footR: [0.3, 0, 0],
    },
    offset: [0, -0.2, 0.12],
  };
  return keyframes([[0, ready(0)], [0.22, lunge], [0.6, lunge], [1.0, ready(1)]], time);
}

const KNEEL: Draft = {
  bones: {
    spine: [-0.12, 0, 0], chest: [-0.2, 0, 0], neck: [-0.15, 0, 0], head: [-0.4, 0, 0],
    armL: [-2.55, 0, 0.32], foreL: [-0.18, 0, 0], armR: [-2.55, 0, -0.32], foreR: [-0.18, 0, 0],
    thighL: [-0.18, 0, 0.12], shinL: [1.72, 0, 0], footL: [1.15, 0, 0],
    thighR: [-0.18, 0, -0.12], shinR: [1.72, 0, 0], footR: [1.15, 0, 0],
  },
  offset: [0, -0.44, 0],
};

/** Away with his arms wide, then down on his knees with both hands to the sky. */
function celebrate(time: number): Draft {
  const wings = run(time);
  const running: Draft = {
    ...wings,
    bones: {
      ...wings.bones,
      armL: [0.1, 0, 1.5], foreL: [-0.1, 0, 0],
      armR: [0.1, 0, -1.5], foreR: [-0.1, 0, 0],
      head: [-0.35, 0, 0],
    },
  };
  return mixDrafts(running, KNEEL, smooth((time - CELEBRATION_RUN) / 0.4));
}
export const CELEBRATION_RUN = 0.85;

/** On one knee, head bowed, hands together. */
const PRAYER: Draft = {
  bones: {
    spine: [0.22, 0, 0], chest: [0.14, 0, 0], neck: [0.2, 0, 0], head: [0.4, 0, 0],
    armL: [-0.75, 0, -0.12], foreL: [-1.75, 0, -0.42], armR: [-0.75, 0, 0.12], foreR: [-1.75, 0, 0.42],
    thighL: [-1.5, 0, 0.08], shinL: [1.5, 0, 0], footL: [0, 0, 0],
    thighR: [0.02, 0, -0.08], shinR: [1.52, 0, 0], footR: [1.1, 0, 0],
  },
  offset: [0, -0.43, 0],
};

const HANDS_ON_HEAD: Draft = {
  bones: {
    spine: [0.12, 0, 0], chest: [0.02, 0, 0], head: [0.16, 0, 0],
    armL: [-2.2, 0, 0.75], foreL: [-1.95, 0, -0.35], armR: [-2.2, 0, -0.75], foreR: [-1.95, 0, 0.35],
    thighL: [-0.05, 0, 0.1], shinL: [0.12, 0, 0], footL: [-0.05, 0, -0.08],
    thighR: [-0.05, 0, -0.1], shinR: [0.12, 0, 0], footR: [-0.05, 0, 0.08],
  },
  offset: [0, -0.01, 0],
};

function draftFor({ name, time, side = 1 }: FigureAction): Draft {
  switch (name) {
    case 'idle':
      return idle(time);
    case 'ready':
      return ready(time);
    case 'keeper':
      return keeper(time);
    case 'run':
      return run(time);
    case 'kick':
      return kick(time);
    case 'dive':
      return dive(time, side);
    case 'block':
      return block(time);
    case 'celebrate':
      return celebrate(time);
    case 'pray':
      return mixDrafts(idle(time), PRAYER, smooth(time / 0.6));
    case 'dejected':
      return mixDrafts(idle(time), HANDS_ON_HEAD, smooth(time / 0.45));
  }
}

export function poseFor(action: FigureAction): Pose {
  const draft = draftFor(action);
  return {
    rotations: Object.fromEntries(
      BONES.map((bone) => [bone, draft.bones[bone] ?? REST]),
    ) as unknown as Record<BoneName, Vec3>,
    offset: draft.offset ?? REST,
    tilt: draft.tilt ?? REST,
  };
}
