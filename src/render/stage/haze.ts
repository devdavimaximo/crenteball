/**
 * Volumetric light and fog.
 *
 * A ray is marched from the eye to whatever it hits. At each step it asks how
 * thick the air is there, and how much floodlight reaches it: that is what
 * turns lamps into beams and gives a night match its depth. One pass, at a
 * fraction of the screen's resolution.
 */
import { Fn, If, Loop, color, exp, float, getViewPosition, interleavedGradientNoise, length, normalize, screenCoordinate, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';

import type { Look } from './ambience';
import { FLOODLIGHT_TOWERS } from './layout';

const MAX_REACH = 135;
/** Where each bank is trained: its own side of the attacking half. */
const AIMS = [
  new THREE.Vector3(-4, 0, 14),
  new THREE.Vector3(4, 0, 14),
  new THREE.Vector3(6, 0, 60),
  new THREE.Vector3(-6, 0, 60),
] as const;

export interface HazeOptions {
  readonly camera: THREE.Camera;
  readonly depth: THREE.TextureNode;
  readonly look: Look;
  readonly rain: number;
  readonly noise: THREE.Texture;
  readonly drift: THREE.UniformNode<'float'>;
  readonly steps: number;
}

/** Light scattered towards the eye in RGB, and how much of the scene gets through in A. */
export function hazeNode({ camera, depth, look, rain, noise, drift, steps }: HazeOptions) {
  const unproject = uniform(camera.projectionMatrixInverse);
  const world = uniform(camera.matrixWorld);
  const thickness = 0.00036 + rain * 0.00042;
  const lamps = look.floodlights;
  const beams = lamps > 0 ? FLOODLIGHT_TOWERS.slice(0, steps > 14 ? 4 : 2) : [];

  return Fn(() => {
    const view = getViewPosition(screenUV, depth.sample(screenUV).r, unproject);
    const eye = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
    const ray = world.mul(vec4(view, 1)).xyz.sub(eye).toVar();
    const reach = length(ray).min(MAX_REACH).toVar();
    const direction = normalize(ray).toVar();
    const stride = reach.div(steps).toVar();
    // Starting each ray at a different depth trades banding for fine grain.
    const jitter = interleavedGradientNoise(screenCoordinate.xy).toVar();

    const light = vec3(0).toVar();
    const clear = float(1).toVar();

    Loop(steps, ({ i }) => {
      const p = eye.add(direction.mul(stride.mul(float(i).add(jitter)))).toVar();
      // Mist hugs the ground and drifts; `level` because this is inside a loop.
      const wisps = texture(noise, p.xz.mul(0.016).add(vec2(drift.mul(6), p.y.mul(0.02)))).level(float(0)).b;
      const density = exp(p.y.max(0).mul(-0.07))
        .mul(wisps.mul(1.3).add(0.25))
        .add(0.28)
        .mul(thickness)
        .toVar();

      const glow = color(look.haze).mul(0.5 + (1 - lamps) * 0.6).toVar();
      beams.forEach((tower, n) => {
        const lamp = vec3(...tower);
        const axis = normalize(vec3(AIMS[n] ?? AIMS[0]).sub(lamp));
        const toPoint = p.sub(lamp).toVar();
        const away = length(toPoint).toVar();
        const heading = toPoint.div(away).toVar();
        const cone = smoothstep(0.9, 0.99, heading.dot(axis)).toVar();
        If(cone.greaterThan(0.001), () => {
          // Gaps between lamps and struts break the cone into shafts.
          const shafts = texture(noise, heading.xy.mul(2.3).add(heading.z)).level(float(0)).a;
          glow.addAssign(
            vec3(0.82, 0.92, 1.12)
              .mul(cone)
              .mul(smoothstep(0.35, 0.8, shafts).mul(2.4).add(0.15))
              .mul(float(11 * lamps).div(away.mul(0.05).add(1))),
          );
        });
      });

      const through = exp(density.mul(stride).negate());
      light.addAssign(clear.mul(float(1).sub(through)).mul(glow));
      clear.mulAssign(through);
    });

    return vec4(light, clear);
  })();
}
