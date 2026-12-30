/**
 * A high-dynamic-range sky, computed instead of photographed.
 *
 * The same function paints the dome the player sees and the environment map
 * every PBR surface reflects, so the wet grass and the goalposts always agree
 * with what is overhead.
 */
import {
  Fn,
  cameraPosition,
  color,
  float,
  floor,
  fract,
  mix,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';

import type { Look } from './ambience';
import { FLOODLIGHT_TOWERS } from './layout';

export class Sky {
  readonly dome: THREE.Mesh;
  private readonly clouds: THREE.Texture;
  private readonly look: Look;
  private readonly rain: number;
  readonly drift = uniform(0);

  constructor(look: Look, rain: number, clouds: THREE.Texture) {
    this.look = look;
    this.rain = rain;
    this.clouds = clouds;

    const material = this.material(1);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 24), material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
  }

  private material(detail: number): THREE.MeshBasicNodeMaterial {
    const { look, rain } = this;
    const overcast = Math.max(rain * 0.9, 0.35);
    const celestial = new THREE.Vector3(...look.celestial).normalize();

    const radiance = Fn(() => {
      const dir = normalize(positionWorld.sub(cameraPosition)).toVar();
      const up = dir.y.max(0);

      const base = mix(color(look.horizon), color(look.zenith), pow(up, 0.55)).toVar();

      // Warm band hugging the horizon under the sun, and the disc itself.
      const facing = dir.dot(uniform(celestial)).max(0);
      const band = float(1).sub(up).pow(5);
      base.addAssign(color(look.glow).mul(facing.pow(3).mul(band).mul(look.glowStrength)));
      const disc = smoothstep(0.9993, 0.9998, facing).mul(1 - rain);
      const halo = facing.pow(220).mul(0.6).add(facing.pow(24).mul(0.12)).mul(1 - rain * 0.8);
      base.addAssign(color(look.celestialColour).mul(disc.mul(14).add(halo)));

      // Stars sit on a direction lattice and twinkle slowly.
      if (look.stars > 0 && detail > 0) {
        const cell = floor(dir.mul(420));
        const seed = fract(sin(cell.dot(vec3(12.99, 78.23, 37.72))).mul(43758.55));
        const twinkle = sin(this.drift.mul(90).add(seed.mul(90))).mul(0.3).add(0.7);
        const star = smoothstep(0.9978, 1, seed).mul(twinkle).mul(smoothstep(0.08, 0.4, up));
        base.addAssign(vec3(0.85, 0.92, 1.1).mul(star.mul(look.stars * 1.4 * (1 - rain))));
      }

      // Two sheets of cloud sliding over each other, lit from the glow side.
      const plane = dir.xz.div(up.add(0.18));
      const sheet = texture(this.clouds, plane.mul(0.11).add(vec2(this.drift, 0))).b;
      const wisps = texture(this.clouds, plane.mul(0.27).sub(vec2(0, this.drift.mul(1.7)))).a;
      const density = smoothstep(0.62 - overcast * 0.42, 1.05 - overcast * 0.3, sheet.mul(0.7).add(wisps.mul(0.42)));
      const lit = mix(color(look.zenith).mul(1.5), color(look.horizon), 0.55)
        .add(color(look.glow).mul(facing.pow(2).mul(0.55 * look.glowStrength)));
      base.assign(mix(base, lit.mul(1 - rain * 0.45), density.mul(smoothstep(0.02, 0.22, up)).mul(0.85)));

      return base;
    })();

    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    material.colorNode = radiance;
    return material;
  }

  /**
   * Bakes the environment map: this sky, dark ground, and the floodlight banks
   * as bright panels, which is where the highlights on ball and boots come from.
   */
  bakeEnvironment(renderer: THREE.WebGPURenderer): THREE.CubeRenderTarget {
    const scene = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), this.material(0));
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(300, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#0d2a17') }),
    );
    ground.position.y = -2;
    // The stands, as one dark ring: what a puddle sees below the roofline.
    const stands = new THREE.Mesh(
      new THREE.CylinderGeometry(62, 62, 30, 32, 1, true),
      new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#12161f'), side: THREE.DoubleSide }),
    );
    stands.position.y = 10;
    scene.add(dome, ground, stands);

    if (this.look.floodlights > 0) {
      const panel = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      panel.colorNode = vec3(1, 1.02, 1.08).mul(38 * this.look.floodlights);
      for (const [x, y, z] of FLOODLIGHT_TOWERS) {
        const bank = new THREE.Mesh(new THREE.PlaneGeometry(13, 8), panel);
        // Relative to the middle of the attacking half, where matches happen.
        bank.position.set(x, y, z - 20).multiplyScalar(0.9);
        bank.position.y += 8;
        bank.lookAt(0, 0, 0);
        scene.add(bank);
      }
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(scene, 0.02, 0.1, 600);
    pmrem.dispose();
    disposeTree(scene);
    return target;
  }
}

/** Frees every geometry and material under a node. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mesh = node as THREE.Mesh;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) material.dispose();
  });
}
