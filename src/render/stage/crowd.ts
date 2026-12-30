/**
 * Thousands of people in one draw call.
 *
 * Each spectator is a handful of triangles with a shirt colour; the crowd
 * comes alive in the vertex shader, so the CPU never touches it after setup.
 */
import { abs, attribute, color, float, hash, instanceIndex, mix, positionGeometry, positionLocal, sin, smoothstep, step, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three/webgpu';

import type { Rng } from '@/engine/rng';

import { SKIN_TONES } from '../palette';
import { seatCrowd } from './bowl';
import type { ClubColours } from './stadium';

const NEUTRAL_SHIRTS = ['#e8e6df', '#20242c', '#7c8594', '#b98b52', '#39506e', '#8c2f2f'] as const;
/** The away end: a block round the ring that wears the visitors' colours. */
const AWAY_BLOCK = { from: 0.16, to: 0.25 };

/** Height the arms swing from. */
const SHOULDER = float(1.0);

export interface Crowd {
  readonly mesh: THREE.InstancedMesh;
  update(seconds: number, excitement: number): void;
}

/** Torso, head and two raised-able arms. `part` tells skin from shirt. */
function spectatorGeometry(): THREE.BufferGeometry {
  const tag = (geometry: THREE.BufferGeometry, part: number) => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    plain.deleteAttribute('uv');
    const count = plain.getAttribute('position').count;
    plain.setAttribute('part', new THREE.BufferAttribute(new Float32Array(count).fill(part), 1));
    return plain;
  };
  const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.62, 5, 1, true).scale(1.1, 1, 0.7).translate(0, 0.72, 0);
  const head = new THREE.IcosahedronGeometry(0.125, 0).translate(0, 1.2, 0);
  const arm = (side: number) =>
    new THREE.CylinderGeometry(0.045, 0.05, 0.5, 3, 1, true).rotateZ(side * -0.35).translate(side * 0.3, 0.78, 0.05);
  const merged = mergeGeometries([tag(torso, 0), tag(head, 1), tag(arm(-1), 2), tag(arm(1), 2)]);
  return merged;
}

export function createCrowd(
  count: number,
  home: ClubColours,
  away: ClubColours,
  rng: Rng,
): Crowd {
  const seats = seatCrowd(count, rng);
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(spectatorGeometry(), material, seats.length);

  const shirts = new Float32Array(seats.length * 3);
  const skins = new Float32Array(seats.length * 3);
  const tint = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  seats.forEach((seat, i) => {
    const isAway = seat.around > AWAY_BLOCK.from && seat.around < AWAY_BLOCK.to;
    const club = isAway ? away : home;
    const roll = rng.float(0, 1);
    const shirt = roll < 0.5 ? club.primary : roll < 0.66 ? club.secondary : rng.pick(NEUTRAL_SHIRTS);
    tint.set(shirt).multiplyScalar(rng.float(0.2, 0.5)).toArray(shirts, i * 3);
    tint.set(rng.pick(SKIN_TONES)).multiplyScalar(0.5).toArray(skins, i * 3);

    turn.setFromAxisAngle(up, seat.facing + rng.float(-0.35, 0.35));
    const size = rng.float(0.9, 1.1);
    matrix.compose(new THREE.Vector3(...seat.position), turn, new THREE.Vector3(size, size, size));
    mesh.setMatrixAt(i, matrix);
  });
  mesh.geometry.setAttribute('shirt', new THREE.InstancedBufferAttribute(shirts, 3));
  mesh.geometry.setAttribute('skin', new THREE.InstancedBufferAttribute(skins, 3));
  mesh.frustumCulled = false;

  const seconds = uniform(0);
  const excitement = uniform(0.12);
  const part = attribute<'float'>('part', 'float');
  const isHead = step(0.5, part).mul(step(part, 1.5));
  const isArm = step(1.5, part);

  // Everyone keeps their own time, so the stand ripples instead of marching.
  const phase = hash(instanceIndex).mul(6.283);
  const keen = hash(instanceIndex.add(7919));
  const beat = seconds.mul(keen.mul(2.5).add(5)).add(phase);
  const jump = abs(sin(beat)).mul(excitement).mul(keen.mul(0.34).add(0.08));
  const sway = sin(seconds.mul(1.1).add(phase)).mul(0.025);
  // Raising an arm mirrors it about the shoulder; adding height would stretch it.
  const raised = SHOULDER.sub(positionGeometry.y).mul(2);
  const armLift = isArm.mul(raised).mul(smoothstep(0.2, 0.7, excitement)).mul(step(0.3, keen));
  material.positionNode = positionLocal.add(vec3(sway, jump.add(armLift), 0));

  const shirtColour = attribute<'vec3'>('shirt', 'vec3');
  const skinColour = attribute<'vec3'>('skin', 'vec3');
  // Heads get hair by darkening the top half.
  const hair = step(1.21, positionGeometry.y).mul(isHead);
  material.colorNode = mix(mix(shirtColour, skinColour, isHead), color('#17120f'), hair.mul(0.85));

  return {
    mesh,
    update(time, level) {
      seconds.value = time;
      excitement.value = level;
    },
  };
}
