/**
 * Rain, as particles that live entirely on the GPU.
 *
 * Every drop derives its place from its own index and the clock, so there is
 * no per-frame upload and nothing to simulate: thousands of streaks cost the
 * CPU one uniform.
 */
import { cameraPosition, color, float, floor, fract, hash, instanceIndex, length, mix, normalize, positionGeometry, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

const BOX = { x: 46, y: 20, z: 46 };
const FALL_SPEED = 19;
const WIND = { x: 0.13, z: 0.05 };
const SPLASHES_PER_DROP = 0.6;

export interface Rain {
  readonly group: THREE.Group;
  update(seconds: number, focusX: number, focusZ: number): void;
}

function instanced(source: THREE.BufferGeometry, count: number): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(source.index);
  for (const name of ['position', 'uv', 'normal']) {
    geometry.setAttribute(name, source.getAttribute(name));
  }
  geometry.instanceCount = count;
  return geometry;
}

export function createRain(amount: number, drops: number, brightness: number): Rain {
  const group = new THREE.Group();
  const seconds = uniform(0);
  const focus = uniform(new THREE.Vector3());
  const count = Math.round(drops * amount);
  const pick = (salt: number) => hash(instanceIndex.add(salt));

  // ---- streaks, in a box of weather that follows the camera ---------------
  const streaks = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  const speed = pick(3).mul(0.35).add(0.82).mul(FALL_SPEED);
  const fall = fract(pick(2).add(seconds.mul(speed).div(BOX.y)));
  const height = float(1).sub(fall).mul(BOX.y);
  // Wrapped in world space, so a moving camera flies through standing weather.
  const wrap = (at: THREE.Node<'float'>, around: THREE.Node<'float'>, size: number) =>
    fract(at.sub(around).div(size)).mul(size).sub(size / 2).add(around);
  const drift = height.negate();
  const base = vec3(
    wrap(pick(0).mul(BOX.x).add(drift.mul(WIND.x)), cameraPosition.x, BOX.x),
    height,
    wrap(pick(1).mul(BOX.z).add(drift.mul(WIND.z)), cameraPosition.z, BOX.z),
  );
  const down = normalize(vec3(WIND.x, -1, WIND.z));
  const across = normalize(down.cross(cameraPosition.sub(base)));
  const streakLength = pick(4).mul(0.3).add(0.42);
  streaks.positionNode = base
    .add(across.mul(positionGeometry.x.mul(0.008)))
    .add(down.mul(positionGeometry.y.mul(streakLength)));
  const ends = smoothstep(0, 0.3, uv().y).mul(smoothstep(1, 0.7, uv().y));
  const reach = length(cameraPosition.sub(base));
  streaks.colorNode = color('#cfe0f5').mul(brightness);
  streaks.opacityNode = ends.mul(smoothstep(0.8, 3, reach)).mul(smoothstep(24, 9, reach)).mul(0.26);
  const streakMesh = new THREE.Mesh(instanced(new THREE.PlaneGeometry(1, 1), count), streaks);

  // ---- splashes: rings that open and die on the grass ----------------------
  const splashes = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const clock = seconds.mul(2.6).add(pick(9).mul(17));
  const life = fract(clock);
  // A new spot for every life, from the drop's index and which life it is on.
  const cycle = floor(clock);
  const spot = (salt: number) => fract(pick(salt).add(cycle.mul(0.7548)));
  const radius = mix(float(0.015), float(0.075), life);
  splashes.positionNode = vec3(
    focus.x.add(spot(11).sub(0.5).mul(34)).add(positionGeometry.x.mul(radius)),
    0.012,
    focus.z.add(spot(12).sub(0.5).mul(34)).add(positionGeometry.z.mul(radius)),
  );
  const ring = length(uv().sub(0.5)).mul(2);
  splashes.colorNode = color('#dfeaf8').mul(brightness);
  splashes.opacityNode = smoothstep(0.62, 0.86, ring).mul(smoothstep(1, 0.9, ring)).mul(float(1).sub(life)).mul(0.5);
  const splashMesh = new THREE.Mesh(
    instanced(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), Math.round(count * SPLASHES_PER_DROP)),
    splashes,
  );

  for (const mesh of [streakMesh, splashMesh]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
  }

  return {
    group,
    update(time, x, z) {
      seconds.value = time;
      focus.value.set(x, 0, z);
    },
  };
}
