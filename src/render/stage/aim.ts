/** The aim, painted on the grass in light: chevrons flowing where the ball will go. */
import { abs, float, fract, max, smoothstep, step, uniform, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';

import type { Point } from '@/engine/domain/pitch';
import type { ActionKind } from '@/engine/sim/action';

import type { AimIndicator } from '../topdownScene';

const COLOURS: Record<ActionKind, string> = {
  shot: '#5dffa0',
  pass: '#5aa8ff',
  cross: '#ffc13d',
  'through-ball': '#cfdcff',
};
const WIDTH = 0.85;
const MIN_LENGTH = 5;
const POWER_LENGTH = 22;
const START_GAP = 0.45;

export interface AimRibbon {
  readonly mesh: THREE.Mesh;
  update(ball: Point, aim: AimIndicator | null, seconds: number): void;
}

export function createAimRibbon(): AimRibbon {
  const tint = uniform(new THREE.Color());
  const metres = uniform(1);
  const seconds = uniform(0);

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  // `along` runs from the ball outwards, `across` from the centre line out.
  const along = uv().y;
  const across = abs(uv().x.sub(0.5)).mul(2);
  const flow = fract(along.mul(metres).div(1.1).add(across.mul(0.45)).sub(seconds.mul(2.2)));
  const chevron = smoothstep(0.42, 0.5, flow).mul(smoothstep(0.98, 0.9, flow));
  const rails = smoothstep(0.86, 0.92, across).mul(step(across, 0.985));
  const fade = smoothstep(0, 0.06, along).mul(smoothstep(1, 0.72, along));
  material.colorNode = tint.mul(2.1);
  material.opacityNode = max(chevron.mul(0.6), max(rails.mul(0.5), float(0.08))).mul(fade);

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
  mesh.visible = false;
  mesh.renderOrder = 4;

  return {
    mesh,
    update(ball, aim, time) {
      mesh.visible = aim !== null;
      if (!aim) return;
      const length = MIN_LENGTH + aim.power * POWER_LENGTH;
      const middle = START_GAP + length / 2;
      mesh.position.set(ball.x + aim.dir.x * middle, 0.03, ball.y + aim.dir.y * middle);
      mesh.rotation.y = Math.atan2(-aim.dir.x, -aim.dir.y);
      mesh.scale.set(WIDTH, 1, length);
      tint.value.set(COLOURS[aim.kind]);
      metres.value = length;
      seconds.value = time;
    },
  };
}
