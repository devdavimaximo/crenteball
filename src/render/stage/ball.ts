/** The match ball: 32 panels, stitched seams and a coat of gloss, all computed. */
import { attribute, color, float, mix, smoothstep } from 'three/tsl';
import * as THREE from 'three/webgpu';

export const BALL_RADIUS = 0.11;
/** Drawn larger than life: a regulation ball is a speck on a phone. */
export const BALL_DISPLAY_SCALE = 1.45;

/** Centres of the 12 pentagons and 20 hexagons of a truncated icosahedron. */
export function panelCentres(): { pentagons: THREE.Vector3[]; hexagons: THREE.Vector3[] } {
  const phi = (1 + Math.sqrt(5)) / 2;
  const pentagons: THREE.Vector3[] = [];
  for (const a of [-1, 1]) {
    for (const b of [-phi, phi]) {
      pentagons.push(
        new THREE.Vector3(0, a, b).normalize(),
        new THREE.Vector3(a, b, 0).normalize(),
        new THREE.Vector3(b, 0, a).normalize(),
      );
    }
  }

  // Each hexagon sits over a face: three mutually adjacent pentagons.
  const adjacent = (u: THREE.Vector3, v: THREE.Vector3) => u.dot(v) > 0.4;
  const hexagons: THREE.Vector3[] = [];
  pentagons.forEach((u, i) => {
    pentagons.slice(i + 1).forEach((v, j) => {
      for (const w of pentagons.slice(i + j + 2)) {
        if (adjacent(u, v) && adjacent(v, w) && adjacent(u, w)) {
          hexagons.push(u.clone().add(v).add(w).normalize());
        }
      }
    });
  });
  return { pentagons, hexagons };
}

/** How much nearer a hexagon centre is weighted, so its panels come out larger. */
const HEXAGON_BIAS = 0.045;

export function createBall(): THREE.Mesh {
  const geometry = new THREE.IcosahedronGeometry(BALL_RADIUS * BALL_DISPLAY_SCALE, 24);
  const position = geometry.getAttribute('position');
  const { pentagons, hexagons } = panelCentres();

  // Per vertex: is this a pentagon, and how far is the nearest seam?
  const panel = new Float32Array(position.count * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    v.fromBufferAttribute(position, i).normalize();
    const scores = [
      ...pentagons.map((c) => ({ score: c.dot(v), pentagon: 1 })),
      ...hexagons.map((c) => ({ score: c.dot(v) + HEXAGON_BIAS, pentagon: 0 })),
    ].sort((a, b) => b.score - a.score);
    panel[i * 2] = scores[0]?.pentagon ?? 0;
    panel[i * 2 + 1] = (scores[0]?.score ?? 0) - (scores[1]?.score ?? 0);
  }
  geometry.setAttribute('panel', new THREE.BufferAttribute(panel, 2));

  const material = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const data = attribute<'vec2'>('panel', 'vec2');
  const seam = smoothstep(0.03, 0.006, data.y);
  material.colorNode = mix(mix(color('#f4f6f5'), color('#14161c'), smoothstep(0.45, 0.55, data.x)), color('#3a3f45'), seam.mul(0.7));
  material.roughnessNode = float(0.38).add(seam.mul(0.4));

  const ball = new THREE.Mesh(geometry, material);
  ball.castShadow = true;
  return ball;
}
