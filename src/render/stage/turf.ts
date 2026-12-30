/**
 * The pitch, as one physically based surface.
 *
 * Mowing stripes, blade detail, wear and paint are all in the material: no
 * decals to fight for depth, and the lines stay razor sharp at any distance
 * because they are distances in metres, not pixels in a texture.
 */
import {
  Fn,
  abs,
  cameraPosition,
  cameraViewMatrix,
  color,
  float,
  fwidth,
  length,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';

import {
  BOX_DEPTH,
  BOX_HALF_WIDTH,
  HALF_WIDTH,
  PENALTY_SPOT_Y,
  PITCH_LENGTH,
  SIX_YARD_DEPTH,
} from '@/engine/domain/pitch';

const LINE_HALF = 0.06;
const STRIPE_METRES = 5.25;
const CIRCLE_RADIUS = 9.15;
const SIX_YARD_HALF_WIDTH = 9.16;
const CORNER_RADIUS = 1;

type FloatNode = THREE.Node<'float'>;
type Vec2Node = THREE.Node<'vec2'>;

/** Distance to the outline of an axis-aligned box given by centre and half size. */
const boxOutline = (p: Vec2Node, cx: number, cy: number, hx: number, hy: number): FloatNode => {
  const q = abs(p.sub(vec2(cx, cy))).sub(vec2(hx, hy));
  return abs(length(max(q, 0)).add(min(max(q.x, q.y), 0)));
};

/** Distance to the nearest painted line. The far half mirrors the near one. */
const markingDistance = (p: Vec2Node): FloatNode => {
  const half = PITCH_LENGTH / 2;
  const m = vec2(abs(p.x), float(half).sub(abs(p.y.sub(half))));

  const boundary = boxOutline(p, 0, half, HALF_WIDTH, half);
  const halfway = max(abs(p.y.sub(half)), abs(p.x).sub(HALF_WIDTH));
  const circle = abs(length(p.sub(vec2(0, half))).sub(CIRCLE_RADIUS));
  const box = boxOutline(m, 0, BOX_DEPTH / 2, BOX_HALF_WIDTH, BOX_DEPTH / 2);
  const sixYard = boxOutline(m, 0, SIX_YARD_DEPTH / 2, SIX_YARD_HALF_WIDTH, SIX_YARD_DEPTH / 2);
  const spot = length(m.sub(vec2(0, PENALTY_SPOT_Y))).sub(0.06);
  const centreSpot = length(p.sub(vec2(0, half))).sub(0.06);
  // The D exists only outside the box; the corner arc only inside the pitch.
  const arc = max(
    abs(length(m.sub(vec2(0, PENALTY_SPOT_Y))).sub(CIRCLE_RADIUS)),
    float(BOX_DEPTH).sub(m.y),
  );
  const corner = max(
    abs(length(m.sub(vec2(HALF_WIDTH, 0))).sub(CORNER_RADIUS)),
    max(m.x.sub(HALF_WIDTH), m.y.negate()),
  );

  return [halfway, circle, box, sixYard, spot, centreSpot, arc, corner].reduce<FloatNode>(
    (nearest, next) => min(nearest, next),
    boundary,
  );
};

export interface TurfOptions {
  readonly blades: THREE.Texture;
  readonly patches: THREE.Texture;
  /** 0 dry, 1 waterlogged. */
  readonly wetness: number;
  /** Mirrored scene colour, sampled with a ripple offset. Null when dry or on low. */
  readonly reflection: ((ripple: Vec2Node) => THREE.Node<'vec3'>) | null;
}

export function createTurf({ blades, patches, wetness, reflection }: TurfOptions): THREE.Mesh {
  const material = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 });

  const p = positionWorld.xz;
  const fine = texture(blades, p.mul(0.42));
  const coarse = texture(blades, p.yx.mul(0.135));
  const wear = texture(patches, p.mul(0.021)).b;
  const distance = length(cameraPosition.sub(positionWorld));
  const near = smoothstep(75, 12, distance);

  // Mowing leans the blades away or towards you, which is what a stripe is.
  const stripe = smoothstep(-0.05, 0.05, sin(p.y.mul(Math.PI / STRIPE_METRES)));

  const d = markingDistance(p);
  const feather = fwidth(d).max(0.012);
  const paint = smoothstep(feather.negate(), feather, float(LINE_HALF).sub(d))
    .mul(fine.b.mul(0.35).add(0.72))
    .toVar();

  const hollow = texture(patches, p.mul(0.052).add(vec2(0.37, 0.11))).b;
  // Water collects in the hollows first.
  const puddle = smoothstep(0.88 - wetness * 0.2, 1.08 - wetness * 0.2, hollow.add(fine.b.mul(0.05)))
    .mul(wetness > 0 ? 1 : 0)
    .toVar();

  material.colorNode = Fn(() => {
    const grass = mix(color('#2a5a1d'), color('#3c7426'), stripe).toVar();
    grass.mulAssign(mix(float(0.72), float(1.22), fine.b).mul(near).add(float(1).sub(near)));
    grass.mulAssign(coarse.b.mul(0.3).add(0.85));
    // Dry, trodden straw shows through where the pitch is worn.
    grass.assign(mix(grass, color('#74803a'), smoothstep(0.66, 1, wear).mul(0.3)));
    grass.assign(mix(grass, color('#e9efe9'), paint));
    return grass.mul(1 - wetness * 0.3).mul(float(1).sub(puddle.mul(0.55)));
  })();

  const dryRoughness = fine.a.mul(0.18).add(0.74).sub(stripe.mul(0.06));
  material.roughnessNode = mix(dryRoughness.sub(wetness * 0.26), float(0.06), puddle);

  // Blades scatter light rather than mirror it, so dry grass must not glare at
  // a grazing angle the way a flat plastic sheet would. Water does.
  material.specularIntensityNode = mix(float(0.18 + wetness * 0.3), float(reflection ? 0.3 : 1), puddle);

  // The baked normal map, tilted by the stripe and flattened under water.
  material.normalNode = Fn(() => {
    const blade = fine.rg.sub(0.5).mul(near.mul(1.5)).add(coarse.rg.sub(0.5).mul(0.6));
    const lean = vec2(0, stripe.sub(0.5).mul(0.22));
    const tilt = blade.add(lean).mul(float(1).sub(puddle.mul(0.96)));
    const world = normalize(vec3(tilt.x, 1, tilt.y));
    return normalize(cameraViewMatrix.transformDirection(world));
  })();

  if (reflection) {
    const view = normalize(cameraPosition.sub(positionWorld));
    const fresnel = float(1).sub(view.y.max(0)).pow(4).mul(0.85).add(0.06);
    const film = puddle.mul(1.15).add(wetness * 0.3);
    material.emissiveNode = reflection(fine.rg.sub(0.5).mul(mix(float(0.09), float(0.012), puddle)))
      .mul(fresnel)
      .mul(film);
  }

  const turf = new THREE.Mesh(new THREE.PlaneGeometry(190, 230).rotateX(-Math.PI / 2), material);
  turf.position.set(0, 0, PITCH_LENGTH / 2);
  turf.receiveShadow = true;
  return turf;
}
