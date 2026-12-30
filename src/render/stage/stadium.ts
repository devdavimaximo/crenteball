/** The stands, roof, floodlights and advertising boards round the pitch. */
import { abs, color, float, floor, fract, length, mix, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

import type { Look } from './ambience';
import { AISLE_EVERY, AISLE_WIDTH, RING_LENGTH, SEAT_PITCH, TIERS, sweepRing } from './bowl';
import type { ProfilePoint } from './bowl';
import { FLOODLIGHT_TOWERS } from './layout';

export interface ClubColours {
  readonly primary: string;
  readonly secondary: string;
}

export interface Stadium {
  readonly group: THREE.Group;
  /** Seconds, for whatever moves by itself. */
  update(seconds: number): void;
}

const BOARD_HEIGHT = 0.95;
/** Metres of board that one full pass of the message covers. */
const MESSAGE_METRES = 44;

function sweptMesh(profile: readonly ProfilePoint[], material: THREE.Material): THREE.Mesh {
  const { positions, normals, uvs, indices } = sweepRing(profile);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return new THREE.Mesh(geometry, material);
}

/** Draws the running message once; the shader turns it into lit pixels. */
function boardTexture(messages: readonly string[], colours: ClubColours): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const slot = canvas.width / messages.length;
    messages.forEach((message, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#04070d' : colours.primary;
      ctx.fillRect(i * slot, 0, slot, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.fillText(message, (i + 0.5) * slot, canvas.height / 2 + 2, slot * 0.9);
    });
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

export function createStadium(
  look: Look,
  colours: ClubColours,
  messages: readonly string[],
): Stadium {
  const group = new THREE.Group();
  const seconds = uniform(0);
  const lights = look.floodlights;

  // ---- Terraces: concrete steps with rows of coloured seats -------------
  for (const tier of TIERS) {
    const top: ProfilePoint = [
      tier.offset + tier.rows * tier.rowDepth,
      tier.height + tier.rows * tier.rowRise,
    ];
    const terrace = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
    const run = Math.hypot(tier.rowDepth, tier.rowRise);
    const row = uv().y.div(run);
    const seatRow = smoothstep(0.35, 0.45, fract(row)).mul(smoothstep(0.98, 0.9, fract(row)));
    const seat = smoothstep(0.08, 0.16, abs(fract(uv().x.div(SEAT_PITCH)).sub(0.5)).mul(-1).add(0.5));
    const aisle = smoothstep(AISLE_WIDTH - 0.05, AISLE_WIDTH + 0.05, uv().x.mod(AISLE_EVERY));
    const block = fract(floor(uv().x.div(AISLE_EVERY)).mul(0.5)).mul(2);
    const paint = mix(color(colours.primary), color(colours.secondary), block.mul(0.55)).mul(0.22);
    terrace.colorNode = mix(color('#20242b'), paint, seatRow.mul(seat).mul(aisle));
    group.add(sweptMesh([[tier.offset, tier.height], top], terrace));
  }

  // ---- Walls between the tiers, and the roof ----------------------------
  const concrete = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#1d222b'), roughness: 0.8, side: THREE.DoubleSide });
  group.add(
    sweptMesh([[1.6, 0], [1.6, 1.5]], concrete),
    sweptMesh([[15.5, 9.3], [17.2, 11], [17.2, 12.2]], concrete),
    sweptMesh([[26, 19], [29, 19.2], [29, 25.6]], concrete),
  );
  const roof = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#2a303b'), roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide });
  group.add(sweptMesh([[13.5, 23.4], [30, 25.4]], roof), sweptMesh([[13.5, 23.4], [13.5, 24.3], [30, 26.6]], roof));

  // ---- Emissive strips: roof edge and tier fascia -----------------------
  const strip = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  strip.colorNode = mix(color('#dfeaff'), color(colours.primary), 0.35).mul(0.25 + lights * 3.2);
  group.add(sweptMesh([[13.45, 23.45], [13.45, 23.8]], strip));

  const ribbon = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const wave = smoothstep(0.35, 0.5, abs(fract(uv().x.div(9).sub(seconds.mul(0.35))).sub(0.5)));
  ribbon.colorNode = mix(color(colours.primary), color('#ffffff'), wave.mul(0.8)).mul(0.25 + lights * 0.45);
  group.add(sweptMesh([[17.1, 11.1], [17.1, 11.9]], ribbon));

  // ---- Advertising boards: LED pixels with real gaps between them -------
  const board = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const repeats = Math.round(RING_LENGTH / MESSAGE_METRES);
  // The ring runs left to right as seen from the pitch, as text must.
  const scroll = vec2(uv().x.div(RING_LENGTH).mul(repeats).add(seconds.mul(0.03)), uv().y.div(BOARD_HEIGHT));
  const pixel = length(fract(uv().mul(26)).sub(0.5));
  const led = smoothstep(0.62, 0.3, pixel).mul(0.55).add(0.6);
  const message = texture(boardTexture(messages, colours), scroll).rgb;
  board.colorNode = message.mul(led).mul(1.0 + lights * 0.85);
  group.add(sweptMesh([[0, 0.02], [0.12, BOARD_HEIGHT]], board));

  // ---- Floodlight towers ------------------------------------------------
  const steel = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#5c6570'), roughness: 0.5, metalness: 0.8 });
  const lamps = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const lamp = smoothstep(0.46, 0.2, length(fract(uv().mul(vec2(9, 6))).sub(0.5)));
  lamps.colorNode = mix(vec3(0.05, 0.055, 0.065), vec3(1, 1.03, 1.1).mul(5 + lights * 16), lamp.mul(lights > 0 ? 1 : 0.02));

  const halo = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const falloff = float(1).sub(length(uv().sub(0.5)).mul(2)).max(0);
  halo.colorNode = color('#bcd3ff').mul(falloff.pow(3).mul(0.42 * lights));

  for (const [x, y, z] of FLOODLIGHT_TOWERS) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.3, y, 10), steel);
    mast.position.set(x, y / 2, z);
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(13, 8), lamps);
    bank.position.set(x, y + 2, z);
    bank.lookAt(0, 0, 22);
    group.add(mast, bank);

    if (lights > 0) {
      const glow = new THREE.Sprite(halo);
      glow.position.set(x, y + 2, z);
      glow.scale.setScalar(54);
      group.add(glow);
    }
  }

  return {
    group,
    update: (time) => {
      seconds.value = time;
    },
  };
}

