/** The goal: painted steel, and a net that gives when the ball hits it. */
import { abs, color, float, fract, fwidth, max, mix, positionLocal, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

import { GOAL_HALF_WIDTH, GOAL_HEIGHT } from '@/engine/balance/shot';

const POST_RADIUS = 0.06;
const NET_DEPTH_TOP = 0.9;
const NET_DEPTH_BOTTOM = 2.1;
const MESH_METRES = 0.12;

export interface Goal {
  readonly group: THREE.Group;
  /** Pushes the net out around a point, in metres. Strength 0 lets it hang. */
  bulge(at: Vec3Like, strength: number): void;
}
interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function bar(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material) {
  const length = from.distanceTo(to);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16), material);
  mesh.position.copy(from).lerp(to, 0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    to.clone().sub(from).normalize(),
  );
  mesh.castShadow = true;
  return mesh;
}

/** A four-cornered sheet of netting, finely divided so that it can bulge. */
function sheet(corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], material: THREE.Material) {
  const [a, b, c, d] = corners;
  const across = 40;
  const down = 16;
  const geometry = new THREE.PlaneGeometry(1, 1, across, down);
  const position = geometry.getAttribute('position');
  const coords = geometry.getAttribute('uv');
  const width = a.distanceTo(b);
  const height = a.distanceTo(d);
  const top = new THREE.Vector3();
  const bottom = new THREE.Vector3();

  for (let i = 0; i < position.count; i += 1) {
    const u = coords.getX(i);
    const v = 1 - coords.getY(i);
    top.lerpVectors(a, b, u);
    bottom.lerpVectors(d, c, u);
    top.lerp(bottom, v);
    position.setXYZ(i, top.x, top.y, top.z);
    coords.setXY(i, (u * width) / MESH_METRES, (v * height) / MESH_METRES);
  }
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export function createGoal(): Goal {
  const paint = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#f7faf9'),
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
  });
  const steel = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#9aa3a8'), roughness: 0.45, metalness: 0.8 });

  const impact = uniform(new THREE.Vector3());
  const strength = uniform(0);

  const net = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
  });
  const cell = abs(fract(uv()).sub(0.5));
  const thickness = float(0.44);
  const width = fwidth(uv());
  const thread = max(
    smoothstep(thickness.sub(width.x), thickness.add(width.x), cell.x),
    smoothstep(thickness.sub(width.y), thickness.add(width.y), cell.y),
  );
  // Far away the cells fall below a pixel; fade to the average cover instead
  // of letting the grid turn into moire.
  net.opacityNode = mix(thread.mul(0.85), float(0.26), smoothstep(0.35, 0.9, max(width.x, width.y)));
  net.colorNode = color('#eef4f2');
  const away = positionLocal.sub(impact);
  const push = away.dot(away).mul(-0.9).exp().mul(strength);
  net.positionNode = positionLocal.add(vec3(0, push.mul(0.12), push.negate()));

  const w = GOAL_HALF_WIDTH + POST_RADIUS;
  const h = GOAL_HEIGHT + POST_RADIUS;
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const group = new THREE.Group();
  group.add(
    bar(at(-w, 0, 0), at(-w, h, 0), POST_RADIUS, paint),
    bar(at(w, 0, 0), at(w, h, 0), POST_RADIUS, paint),
    bar(at(-w - POST_RADIUS, h, 0), at(w + POST_RADIUS, h, 0), POST_RADIUS, paint),
  );
  for (const x of [-w, w]) {
    group.add(
      bar(at(x, h, 0), at(x, h, -NET_DEPTH_TOP), 0.022, steel),
      bar(at(x, h, -NET_DEPTH_TOP), at(x, 0, -NET_DEPTH_BOTTOM), 0.022, steel),
      bar(at(x, 0.02, 0), at(x, 0.02, -NET_DEPTH_BOTTOM), 0.022, steel),
      sheet(
        [at(x, h, 0), at(x, h, -NET_DEPTH_TOP), at(x, 0, -NET_DEPTH_BOTTOM), at(x, 0, 0)],
        net,
      ),
    );
  }
  group.add(
    sheet([at(-w, h, 0), at(w, h, 0), at(w, h, -NET_DEPTH_TOP), at(-w, h, -NET_DEPTH_TOP)], net),
    sheet(
      [at(-w, h, -NET_DEPTH_TOP), at(w, h, -NET_DEPTH_TOP), at(w, 0, -NET_DEPTH_BOTTOM), at(-w, 0, -NET_DEPTH_BOTTOM)],
      net,
    ),
  );

  return {
    group,
    bulge(point, amount) {
      impact.value.set(point.x, point.y, point.z);
      strength.value = amount;
    },
  };
}
