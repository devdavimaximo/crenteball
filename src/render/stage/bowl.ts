/**
 * The shape of the stadium, as maths.
 *
 * A closed ring around the pitch, a rounded rectangle, and cross-sections
 * swept along it. Seats are points on that ring, so stands and crowd can never
 * drift apart. No GPU in here, which is what makes it testable.
 */
import { HALF_WIDTH, PITCH_LENGTH } from '@/engine/domain/pitch';
import type { Rng } from '@/engine/rng';

import type { Vec3 } from './camera';
import { RUNOFF } from './layout';

const HALF_X = HALF_WIDTH + RUNOFF;
const HALF_Z = PITCH_LENGTH / 2 + RUNOFF;
const CORNER = 11;
const CENTRE_Z = PITCH_LENGTH / 2;

const STRAIGHT_X = 2 * (HALF_X - CORNER);
const STRAIGHT_Z = 2 * (HALF_Z - CORNER);
const QUARTER = (Math.PI / 2) * CORNER;

/** Length of the innermost ring, in metres. */
export const RING_LENGTH = 2 * (STRAIGHT_X + STRAIGHT_Z) + 4 * QUARTER;

export interface RingPoint {
  readonly x: number;
  readonly z: number;
  /** Unit vector pointing away from the pitch. */
  readonly outX: number;
  readonly outZ: number;
}

/**
 * A point `metres` along the ring, `offset` metres back from it. Starts behind
 * the attacked goal at its left corner and runs clockwise seen from above.
 */
export function ringPoint(metres: number, offset: number): RingPoint {
  let s = ((metres % RING_LENGTH) + RING_LENGTH) % RING_LENGTH;
  const straights = [STRAIGHT_X, STRAIGHT_Z, STRAIGHT_X, STRAIGHT_Z];
  // Outward angle of each side: -Z, +X, +Z, -X.
  let side = 0;
  for (; side < 3; side += 1) {
    const length = (straights[side] ?? 0) + QUARTER;
    if (s < length) break;
    s -= length;
  }

  const base = -Math.PI / 2 + (side * Math.PI) / 2;
  const straight = straights[side] ?? 0;
  const along = Math.min(s, straight);
  const angle = base + Math.max(0, s - straight) / CORNER;

  const outX = Math.cos(angle);
  const outZ = Math.sin(angle);
  // Centre of the corner arc that this side runs into.
  const cornerX = side === 0 || side === 1 ? HALF_X - CORNER : CORNER - HALF_X;
  const cornerZ = side === 1 || side === 2 ? HALF_Z - CORNER : CORNER - HALF_Z;
  const tangentX = -Math.sin(base);
  const tangentZ = Math.cos(base);
  const remaining = straight - along;

  return {
    x: cornerX - tangentX * remaining + outX * (CORNER + offset),
    z: CENTRE_Z + cornerZ - tangentZ * remaining + outZ * (CORNER + offset),
    outX,
    outZ,
  };
}

/** One corner of a cross-section: metres back from the ring, metres up. */
export type ProfilePoint = readonly [offset: number, height: number];

export interface Sweep {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Metres along the ring, metres along the profile. */
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
}

/** Sweeps a cross-section round the ring, flat-shaded along the profile. */
export function sweepRing(profile: readonly ProfilePoint[], segments = 176): Sweep {
  const strips = profile.length - 1;
  const vertices = strips * (segments + 1) * 2;
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const uvs = new Float32Array(vertices * 2);
  const indices = new Uint32Array(strips * segments * 6);

  let v = 0;
  let i = 0;
  let travelled = 0;
  for (let strip = 0; strip < strips; strip += 1) {
    const [o0, h0] = profile[strip]!;
    const [o1, h1] = profile[strip + 1]!;
    const length = Math.hypot(o1 - o0, h1 - h0) || 1;
    // Perpendicular to the profile, on the side that faces the pitch.
    const back = -(h1 - h0) / length;
    const up = (o1 - o0) / length;

    for (let s = 0; s <= segments; s += 1) {
      const metres = (s / segments) * RING_LENGTH;
      for (const [offset, height, along] of [
        [o0, h0, travelled],
        [o1, h1, travelled + length],
      ] as const) {
        const p = ringPoint(metres, offset);
        positions.set([p.x, height, p.z], v * 3);
        normals.set([p.outX * back, up, p.outZ * back], v * 3);
        uvs.set([metres, along], v * 2);
        v += 1;
      }
      if (s < segments) {
        const a = v - 2;
        indices.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i);
        i += 6;
      }
    }
    travelled += length;
  }
  return { positions, normals, uvs, indices };
}

export interface Tier {
  readonly offset: number;
  readonly height: number;
  readonly rows: number;
  readonly rowDepth: number;
  readonly rowRise: number;
}

export const TIERS: readonly Tier[] = [
  { offset: 1.6, height: 1.5, rows: 17, rowDepth: 0.82, rowRise: 0.46 },
  { offset: 17.2, height: 12.2, rows: 11, rowDepth: 0.8, rowRise: 0.62 },
];

export interface Seat {
  readonly position: Vec3;
  /** Rotation about Y that turns a spectator towards the pitch. */
  readonly facing: number;
  /** 0..1 round the ring: who sits where. */
  readonly around: number;
}

export const SEAT_PITCH = 0.62;
/** An aisle this wide, once every so many metres of the inner ring. */
export const AISLE_EVERY = 16.1;
export const AISLE_WIDTH = 1.25;
/** Beyond this the match camera never looks, so nobody is drawn there. */
const VISIBLE_Z = 64;

/** Picks `count` occupied seats among those the match camera can see. */
export function seatCrowd(count: number, rng: Rng): Seat[] {
  const seats: Seat[] = [];

  for (const tier of TIERS) {
    for (let row = 0; row < tier.rows; row += 1) {
      const offset = tier.offset + (row + 0.45) * tier.rowDepth;
      for (let metres = 0; metres < RING_LENGTH; ) {
        const p = ringPoint(metres, offset);
        const at = metres;
        // Corners fan out, so the same step along the ring is a longer walk.
        const next = ringPoint(metres + 0.1, offset);
        metres += (SEAT_PITCH * 0.1) / Math.hypot(next.x - p.x, next.z - p.z);
        // Aisles, at the same place in every row.
        if (at % AISLE_EVERY < AISLE_WIDTH) continue;
        if (p.z > VISIBLE_Z) continue;
        seats.push({
          position: [p.x, tier.height + row * tier.rowRise, p.z],
          facing: Math.atan2(-p.outX, -p.outZ),
          around: at / RING_LENGTH,
        });
      }
    }
  }

  if (seats.length <= count) return seats;
  // Fisher-Yates, only as far as needed.
  for (let i = 0; i < count; i += 1) {
    const j = rng.int(i, seats.length - 1);
    [seats[i], seats[j]] = [seats[j]!, seats[i]!];
  }
  return seats.slice(0, count);
}
