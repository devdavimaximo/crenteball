/**
 * An athlete's body, generated from the same appearance the save stores.
 *
 * The body is lofted: elliptical rings threaded along each limb, every ring
 * tied to one or two bones. Rings near a joint share their weight between both
 * sides, so a bent knee is a bend and not a hinge between two sausages.
 *
 * Rest pose: standing, facing +Z, arms hanging. His left is +X. Metres.
 */
import type { Appearance } from '@/engine/domain/appearance';

import { hairColour, skinColour } from '../athlete';
import type { Kit } from '../topdownScene';
import type { Vec3 } from './camera';

export const BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
] as const;
export type BoneName = (typeof BONES)[number];

export const PARENT: Record<BoneName, BoneName | null> = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  armL: 'chest', foreL: 'armL', handL: 'foreL',
  armR: 'chest', foreR: 'armR', handR: 'foreR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL',
  thighR: 'hips', shinR: 'thighR', footR: 'shinR',
};

/** Height the proportions below were drawn at. */
const REFERENCE_HEIGHT = 1.8;

const SHOULDER_X = 0.185;
const HIP_X = 0.095;

/** Where each joint sits in the rest pose, for a man of the reference height. */
const JOINTS: Record<BoneName, Vec3> = {
  hips: [0, 0.95, 0], spine: [0, 1.08, 0], chest: [0, 1.25, 0], neck: [0, 1.49, 0], head: [0, 1.57, 0.01],
  armL: [SHOULDER_X, 1.425, 0], foreL: [0.225, 1.14, 0], handL: [0.24, 0.89, 0.02],
  armR: [-SHOULDER_X, 1.425, 0], foreR: [-0.225, 1.14, 0], handR: [-0.24, 0.89, 0.02],
  thighL: [HIP_X, 0.92, 0], shinL: [0.1, 0.5, 0.005], footL: [0.1, 0.085, -0.01],
  thighR: [-HIP_X, 0.92, 0], shinR: [-0.1, 0.5, 0.005], footR: [-0.1, 0.085, -0.01],
};

export function jointPositions(appearance: Appearance): Record<BoneName, Vec3> {
  const scale = appearance.height / REFERENCE_HEIGHT;
  return Object.fromEntries(
    BONES.map((bone) => [bone, JOINTS[bone].map((n) => n * scale)]),
  ) as unknown as Record<BoneName, Vec3>;
}

/** What a surface is made of, so one material can shade them all. */
export const SURFACE = { skin: 0, cloth: 1, hair: 2, boot: 3 } as const;
type Surface = (typeof SURFACE)[keyof typeof SURFACE];

type Weights = readonly (readonly [BoneName, number])[];

interface Ring {
  readonly at: Vec3;
  /** Half width across, half depth front to back. */
  readonly rx: number;
  readonly rz: number;
  readonly weights: Weights;
}

export interface BodyGeometry {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colours: Float32Array;
  /** Around the body 0..1 with 0.5 at the back, and height 0..1 up the shirt; -1 elsewhere. */
  readonly shirtUv: Float32Array;
  readonly surface: Float32Array;
  readonly skinIndex: Uint16Array;
  readonly skinWeight: Float32Array;
  readonly indices: Uint32Array;
}

const only = (bone: BoneName): Weights => [[bone, 1]];
const blend = (a: BoneName, b: BoneName, toB: number): Weights => [[a, 1 - toB], [b, toB]];

/** Parses #rrggbb to linear-light RGB, which is what the shader multiplies. */
function linear(hex: string): Vec3 {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
}

class Builder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colours: number[] = [];
  private readonly shirtUv: number[] = [];
  private readonly surface: number[] = [];
  private readonly skinIndex: number[] = [];
  private readonly skinWeight: number[] = [];
  private readonly indices: number[] = [];
  private readonly segments: number;

  constructor(segments: number) {
    this.segments = segments;
  }

  private vertex(p: Vec3, n: Vec3, colour: Vec3, surface: Surface, weights: Weights, uv: readonly [number, number]) {
    const length = Math.hypot(...n) || 1;
    this.positions.push(...p);
    this.normals.push(n[0] / length, n[1] / length, n[2] / length);
    this.colours.push(...colour);
    this.shirtUv.push(...uv);
    this.surface.push(surface);
    for (let i = 0; i < 4; i += 1) {
      const entry = weights[i];
      this.skinIndex.push(entry ? BONES.indexOf(entry[0]) : 0);
      this.skinWeight.push(entry ? entry[1] : 0);
    }
  }

  /** A closed tube through the rings, listed from the bottom up. */
  loft(rings: readonly Ring[], hex: string, surface: Surface, isShirt = false): void {
    const start = this.positions.length / 3;
    const colour = linear(hex);
    const columns = this.segments + 1;

    rings.forEach((ring, r) => {
      const before = rings[Math.max(0, r - 1)]!;
      const after = rings[Math.min(rings.length - 1, r + 1)]!;
      const rise = after.at[1] - before.at[1] || 1e-3;
      const slope = (after.rx + after.rz - before.rx - before.rz) / 2 / rise;

      for (let s = 0; s < columns; s += 1) {
        // Seam at the front, so the number on the back is never split.
        const angle = (s / this.segments) * Math.PI * 2 + Math.PI / 2;
        const c = Math.cos(angle);
        const d = Math.sin(angle);
        this.vertex(
          [ring.at[0] + c * ring.rx, ring.at[1], ring.at[2] + d * ring.rz],
          [c / Math.max(ring.rx, 1e-3), -slope / Math.max((ring.rx + ring.rz) / 2, 1e-3), d / Math.max(ring.rz, 1e-3)],
          colour,
          surface,
          ring.weights,
          isShirt ? [s / this.segments, r / (rings.length - 1)] : [-1, -1],
        );
      }
    });

    for (let r = 0; r < rings.length - 1; r += 1) {
      for (let s = 0; s < this.segments; s += 1) {
        const a = start + r * columns + s;
        const b = a + columns;
        this.indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  /** An ellipsoid tied to one bone; `from`..`to` keeps a slice, 0 bottom, 1 top. */
  ellipsoid(at: Vec3, radii: Vec3, bone: BoneName, hex: string, surface: Surface, from = 0, to = 1): void {
    const stacks = 10;
    const rings: Ring[] = [];
    for (let i = 0; i <= stacks; i += 1) {
      const phi = (from + ((to - from) * i) / stacks) * Math.PI - Math.PI / 2;
      const spread = Math.max(Math.cos(phi), 0.001);
      rings.push({
        at: [at[0], at[1] + Math.sin(phi) * radii[1], at[2]],
        rx: radii[0] * spread,
        rz: radii[2] * spread,
        weights: only(bone),
      });
    }
    this.loft(rings, hex, surface);
  }

  finish(scale: number): BodyGeometry {
    return {
      positions: Float32Array.from(this.positions, (n) => n * scale),
      normals: Float32Array.from(this.normals),
      colours: Float32Array.from(this.colours),
      shirtUv: Float32Array.from(this.shirtUv),
      surface: Float32Array.from(this.surface),
      skinIndex: Uint16Array.from(this.skinIndex),
      skinWeight: Float32Array.from(this.skinWeight),
      indices: Uint32Array.from(this.indices),
    };
  }
}

const BOOT = '#e9ff4f';
const EYE = '#15110f';

export function buildBody(appearance: Appearance, kit: Kit, gloves = false, segments = 14): BodyGeometry {
  const body = new Builder(segments);
  const skin = skinColour(appearance);
  const hair = hairColour(appearance);
  // Build widens muscle, not bone.
  const w = 0.9 + appearance.build * 0.22;

  // ---- shirt and shorts ----------------------------------------------------
  body.loft(
    [
      { at: [0, 0.885, 0], rx: 0.19 * w, rz: 0.139 * w, weights: only('hips') },
      { at: [0, 0.98, 0], rx: 0.178 * w, rz: 0.128 * w, weights: blend('hips', 'spine', 0.3) },
      { at: [0, 1.08, 0], rx: 0.166 * w, rz: 0.118 * w, weights: blend('hips', 'spine', 0.8) },
      { at: [0, 1.19, 0], rx: 0.17 * w, rz: 0.115 * w, weights: blend('spine', 'chest', 0.5) },
      { at: [0, 1.31, 0.004], rx: 0.192 * w, rz: 0.125 * w, weights: only('chest') },
      { at: [0, 1.4, 0], rx: 0.196 * w, rz: 0.115 * w, weights: only('chest') },
      { at: [0, 1.45, -0.004], rx: 0.155 * w, rz: 0.092 * w, weights: only('chest') },
      { at: [0, 1.485, -0.006], rx: 0.078, rz: 0.07, weights: blend('chest', 'neck', 0.3) },
    ],
    kit.primary, SURFACE.cloth, true,
  );
  // Collar.
  body.loft(
    [
      { at: [0, 1.472, -0.005], rx: 0.084, rz: 0.076, weights: blend('chest', 'neck', 0.25) },
      { at: [0, 1.505, -0.004], rx: 0.069, rz: 0.066, weights: blend('chest', 'neck', 0.45) },
    ],
    kit.secondary, SURFACE.cloth,
  );
  body.loft(
    [
      { at: [0, 0.84, 0], rx: 0.13, rz: 0.1, weights: only('hips') },
      { at: [0, 0.88, 0], rx: 0.166 * w, rz: 0.115 * w, weights: only('hips') },
      { at: [0, 0.97, 0], rx: 0.14 * w, rz: 0.095 * w, weights: only('hips') },
    ],
    kit.secondary, SURFACE.cloth,
  );

  for (const [side, thigh, shin, foot] of [
    [1, 'thighL', 'shinL', 'footL'],
    [-1, 'thighR', 'shinR', 'footR'],
  ] as const) {
    const x = side * 0.1;
    body.loft(
      [
        { at: [x * 1.06, 0.6, 0.004], rx: 0.104 * w, rz: 0.108 * w, weights: only(thigh) },
        { at: [x * 1.02, 0.72, 0.002], rx: 0.1 * w, rz: 0.105 * w, weights: only(thigh) },
        { at: [x * 0.96, 0.84, 0], rx: 0.097 * w, rz: 0.108 * w, weights: blend(thigh, 'hips', 0.3) },
        { at: [x * 0.8, 0.91, 0], rx: 0.07 * w, rz: 0.085 * w, weights: blend(thigh, 'hips', 0.75) },
      ],
      kit.secondary, SURFACE.cloth,
    );
    // Thigh, knee and the start of the shin, in skin.
    body.loft(
      [
        { at: [x, 0.38, -0.008], rx: 0.054 * w, rz: 0.058 * w, weights: only(shin) },
        { at: [x, 0.44, -0.002], rx: 0.052 * w, rz: 0.056 * w, weights: blend(shin, thigh, 0.15) },
        { at: [x, 0.5, 0.008], rx: 0.055 * w, rz: 0.06 * w, weights: blend(shin, thigh, 0.5) },
        { at: [x, 0.56, 0.004], rx: 0.062 * w, rz: 0.066 * w, weights: blend(shin, thigh, 0.87) },
        { at: [x, 0.68, 0.002], rx: 0.08 * w, rz: 0.084 * w, weights: only(thigh) },
      ],
      skin, SURFACE.skin,
    );
    // Sock over a calf, folded at the top.
    body.loft(
      [
        { at: [x, 0.07, -0.012], rx: 0.04, rz: 0.046, weights: blend(shin, foot, 0.7) },
        { at: [x, 0.13, -0.012], rx: 0.038, rz: 0.042, weights: blend(shin, foot, 0.2) },
        { at: [x, 0.27, -0.018], rx: 0.056 * w, rz: 0.062 * w, weights: only(shin) },
        { at: [x, 0.36, -0.012], rx: 0.06 * w, rz: 0.064 * w, weights: only(shin) },
      ],
      kit.primary, SURFACE.cloth,
    );
    body.loft(
      [
        { at: [x, 0.355, -0.011], rx: 0.064 * w, rz: 0.068 * w, weights: only(shin) },
        { at: [x, 0.4, -0.008], rx: 0.061 * w, rz: 0.065 * w, weights: only(shin) },
      ],
      kit.secondary, SURFACE.cloth,
    );
    // Boot: an upper and a flat sole.
    body.ellipsoid([x, 0.05, 0.055], [0.044, 0.05, 0.135], foot, BOOT, SURFACE.boot, 0.18, 1);
    body.ellipsoid([x, 0.022, 0.055], [0.046, 0.022, 0.138], foot, EYE, SURFACE.boot);
  }

  for (const [side, arm, fore, hand] of [
    [1, 'armL', 'foreL', 'handL'],
    [-1, 'armR', 'foreR', 'handR'],
  ] as const) {
    body.loft(
      [
        { at: [side * 0.214, 1.225, 0], rx: 0.062 * w, rz: 0.066 * w, weights: only(arm) },
        { at: [side * 0.208, 1.3, 0], rx: 0.06 * w, rz: 0.066 * w, weights: only(arm) },
        { at: [side * 0.196, 1.39, 0], rx: 0.062 * w, rz: 0.072 * w, weights: blend(arm, 'chest', 0.3) },
        { at: [side * 0.165, 1.455, -0.002], rx: 0.046, rz: 0.055, weights: blend(arm, 'chest', 0.6) },
        { at: [side * 0.13, 1.468, -0.003], rx: 0.01, rz: 0.02, weights: only('chest') },
      ],
      kit.primary, SURFACE.cloth,
    );
    body.loft(
      [
        { at: [side * 0.2145, 1.215, 0], rx: 0.064 * w, rz: 0.068 * w, weights: only(arm) },
        { at: [side * 0.213, 1.24, 0], rx: 0.0635 * w, rz: 0.0675 * w, weights: only(arm) },
      ],
      kit.secondary, SURFACE.cloth,
    );
    body.loft(
      [
        { at: [side * 0.24, 0.9, 0.018], rx: 0.025, rz: 0.03, weights: blend(fore, hand, 0.5) },
        { at: [side * 0.234, 1.0, 0.012], rx: 0.034 * w, rz: 0.037 * w, weights: only(fore) },
        { at: [side * 0.228, 1.08, 0.004], rx: 0.041 * w, rz: 0.043 * w, weights: blend(fore, arm, 0.15) },
        { at: [side * 0.225, 1.14, 0], rx: 0.04 * w, rz: 0.043 * w, weights: blend(fore, arm, 0.5) },
        { at: [side * 0.22, 1.21, 0], rx: 0.045 * w, rz: 0.048 * w, weights: only(arm) },
        { at: [side * 0.212, 1.3, 0], rx: 0.05 * w, rz: 0.053 * w, weights: only(arm) },
      ],
      skin, SURFACE.skin,
    );
    const size = gloves ? 1.5 : 1;
    body.ellipsoid(
      [side * 0.243, 0.845, 0.024],
      [0.024 * size, 0.062 * size, 0.04 * size],
      hand,
      gloves ? '#f4f6f5' : skin,
      gloves ? SURFACE.cloth : SURFACE.skin,
    );
  }

  // ---- neck, head and face -------------------------------------------------
  body.loft(
    [
      { at: [0, 1.46, -0.006], rx: 0.062, rz: 0.06, weights: blend('chest', 'neck', 0.4) },
      { at: [0, 1.52, 0], rx: 0.053, rz: 0.055, weights: only('neck') },
      { at: [0, 1.6, 0.006], rx: 0.054, rz: 0.06, weights: only('head') },
    ],
    skin, SURFACE.skin,
  );
  body.ellipsoid([0, 1.695, 0.01], [0.077, 0.108, 0.096], 'head', skin, SURFACE.skin);
  body.ellipsoid([0, 1.628, 0.036], [0.054, 0.05, 0.06], 'head', skin, SURFACE.skin); // jaw
  body.ellipsoid([0, 1.683, 0.106], [0.012, 0.022, 0.016], 'head', skin, SURFACE.skin); // nose
  for (const side of [1, -1]) {
    body.ellipsoid([side * 0.078, 1.685, 0], [0.01, 0.027, 0.018], 'head', skin, SURFACE.skin); // ear
    body.ellipsoid([side * 0.03, 1.705, 0.093], [0.012, 0.008, 0.008], 'head', EYE, SURFACE.hair);
    body.ellipsoid([side * 0.031, 1.726, 0.094], [0.02, 0.005, 0.008], 'head', hair, SURFACE.hair); // brow
  }
  buildHair(body, appearance, hair);

  return body.finish(appearance.height / REFERENCE_HEIGHT);
}

function buildHair(body: Builder, { hairStyle, beard }: Appearance, hex: string): void {
  const cap = (grow: number, from: number, lift = 0, back = 0): void =>
    body.ellipsoid(
      [0, 1.712 + lift, -0.014 - back],
      [0.077 + grow, 0.1 + grow, 0.09 + grow],
      'head', hex, SURFACE.hair, from, 1,
    );

  switch (hairStyle) {
    case 'bald':
      break;
    case 'buzz':
      cap(0.004, 0.44);
      break;
    case 'short':
      cap(0.01, 0.42, 0.004, 0.009);
      break;
    case 'curly':
      cap(0.02, 0.42, 0.008, 0.016);
      break;
    case 'afro':
      cap(0.055, 0.34, 0.024, 0.042);
      break;
    case 'long':
      cap(0.012, 0.42, 0.004, 0.011);
      body.ellipsoid([0, 1.61, -0.075], [0.07, 0.13, 0.04], 'head', hex, SURFACE.hair);
      break;
    case 'mohawk':
      body.ellipsoid([0, 1.77, -0.008], [0.02, 0.075, 0.1], 'head', hex, SURFACE.hair, 0.3, 1);
      break;
  }

  if (beard === 'full') {
    body.ellipsoid([0, 1.618, 0.038], [0.06, 0.052, 0.064], 'head', hex, SURFACE.hair, 0, 0.62);
  } else if (beard === 'goatee') {
    body.ellipsoid([0, 1.596, 0.082], [0.022, 0.026, 0.018], 'head', hex, SURFACE.hair);
  } else if (beard === 'stubble') {
    body.ellipsoid([0, 1.626, 0.037], [0.0555, 0.0505, 0.0612], 'head', hex, SURFACE.hair, 0, 0.5);
  }
}
