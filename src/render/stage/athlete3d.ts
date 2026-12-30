/** A generated body on a real skeleton, ready to be posed and lit. */
import { attribute, float, mix, smoothstep, step, texture, vec2 } from 'three/tsl';
import * as THREE from 'three/webgpu';

import type { Figure } from '../topdownScene';
import { BONES, PARENT, SURFACE, buildBody, jointPositions } from './athleteBody';
import type { BoneName } from './athleteBody';
import { poseFor } from './poses';
import type { FigureAction } from './poses';

const REFERENCE_HEIGHT = 1.8;

export interface AthleteOptions {
  readonly gloves: boolean;
  readonly wetness: number;
  /** Lets each man breathe out of step with the next. */
  readonly phase: number;
}

/** What has to match for a body to be reused instead of rebuilt. */
export function bodyKey(figure: Figure): string {
  return JSON.stringify([figure.appearance, figure.kit, figure.shirtNumber]);
}

function numberTexture(value: number | undefined, colour: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx && value !== undefined) {
    ctx.fillStyle = colour;
    ctx.font = '900 104px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(value), 64, 70, 112);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export class Athlete3D {
  readonly root = new THREE.Group();
  readonly key: string;
  private readonly bones: Record<BoneName, THREE.Bone>;
  private readonly mesh: THREE.SkinnedMesh;
  private readonly material: THREE.MeshPhysicalNodeMaterial;
  private readonly number: THREE.CanvasTexture;
  private readonly hipsRest: THREE.Vector3;
  private readonly scale: number;
  private readonly phase: number;

  constructor(figure: Figure, { gloves, wetness, phase }: AthleteOptions) {
    this.key = bodyKey(figure);
    this.phase = phase;
    this.scale = figure.appearance.height / REFERENCE_HEIGHT;

    const joints = jointPositions(figure.appearance);
    this.bones = Object.fromEntries(
      BONES.map((name) => [name, new THREE.Bone()]),
    ) as Record<BoneName, THREE.Bone>;
    for (const name of BONES) {
      const parent = PARENT[name];
      const [x, y, z] = joints[name];
      const [px, py, pz] = parent ? joints[parent] : [0, 0, 0];
      this.bones[name].position.set(x - px, y - py, z - pz);
      if (parent) this.bones[parent].add(this.bones[name]);
    }
    this.hipsRest = this.bones.hips.position.clone();

    const body = buildBody(figure.appearance, figure.kit, gloves);
    const geometry = new THREE.BufferGeometry();
    const set = (name: string, data: Float32Array | Uint16Array, size: number) =>
      geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
    set('position', body.positions, 3);
    set('normal', body.normals, 3);
    set('tone', body.colours, 3);
    set('shirtUv', body.shirtUv, 2);
    set('surface', body.surface, 1);
    set('skinIndex', body.skinIndex, 4);
    set('skinWeight', body.skinWeight, 4);
    geometry.setIndex(new THREE.BufferAttribute(body.indices, 1));

    this.number = numberTexture(figure.shirtNumber, figure.kit.secondary);
    this.material = athleteMaterial(this.number, wetness);
    this.mesh = new THREE.SkinnedMesh(geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(this.bones.hips);
    this.mesh.bind(new THREE.Skeleton(BONES.map((name) => this.bones[name])));
    this.root.add(this.mesh);
  }

  /** Puts him on the pitch, turned towards `face`, `time` seconds into `action`. */
  place(figure: Figure, action: FigureAction): void {
    this.root.position.set(figure.at.x, figure.height ?? 0, figure.at.y);
    if (figure.face) {
      this.root.rotation.y = Math.atan2(figure.face.x - figure.at.x, figure.face.y - figure.at.y);
    }

    const looping = action.name === 'idle' || action.name === 'ready' || action.name === 'keeper';
    const pose = poseFor(looping ? { ...action, time: action.time + this.phase } : action);
    for (const name of BONES) this.bones[name].rotation.set(...pose.rotations[name]);

    const { hips } = this.bones;
    hips.position.set(...pose.offset).multiplyScalar(this.scale).add(this.hipsRest);
    hips.rotation.x += pose.tilt[0];
    hips.rotation.y += pose.tilt[1];
    hips.rotation.z += pose.tilt[2];
  }

  dispose(): void {
    this.root.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.material.dispose();
    this.number.dispose();
  }
}

/** Skin, cloth, hair and boots in one material, told apart by an attribute. */
function athleteMaterial(number: THREE.Texture, wetness: number): THREE.MeshPhysicalNodeMaterial {
  const material = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, sheen: 1, side: THREE.DoubleSide });
  const surface = attribute<'float'>('surface', 'float');
  const is = (kind: number) => step(kind - 0.5, surface).mul(step(surface, kind + 0.5));
  const cloth = is(SURFACE.cloth);
  const tone = attribute<'vec3'>('tone', 'vec3');

  // The number sits in a window on the back: centred across, upper half.
  // `x` runs right to left there, seen from behind, hence the flip.
  const at = attribute<'vec2'>('shirtUv', 'vec2');
  const window = vec2(float(0.5).sub(at.x.sub(0.5).div(0.24)), at.y.sub(0.4).div(0.48));
  const inside = step(0, window.x).mul(step(window.x, 1)).mul(step(0, window.y)).mul(step(window.y, 1));
  const print = texture(number, window);
  const printed = print.a.mul(inside).mul(cloth);

  // A fold of shade where shirt meets shorts gives cloth some weight.
  const crease = mix(float(1), smoothstep(-0.05, 0.22, at.y).mul(0.3).add(0.7), step(0, at.y));
  const soaked = 1 - wetness * 0.28;
  material.colorNode = mix(tone.mul(crease), print.rgb, printed).mul(mix(float(1), float(soaked), cloth));

  const dry = is(SURFACE.skin).mul(0.5).add(cloth.mul(0.78)).add(is(SURFACE.hair).mul(0.62)).add(is(SURFACE.boot).mul(0.3));
  material.roughnessNode = dry.mul(1 - wetness * 0.4);
  material.sheenNode = tone.mul(cloth).mul(0.35);
  material.sheenRoughnessNode = float(0.5);
  return material;
}
