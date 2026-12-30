/** Uploads baked procedural maps to the GPU, with mipmaps so they never shimmer. */
import * as THREE from 'three/webgpu';

import { fbmField, packSurface } from './noise';

function tilingTexture(data: Uint8Array, size: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Grass blades: noise stretched along the pitch, so it reads as combed turf. */
export function turfSurface(): THREE.DataTexture {
  const size = 512;
  const height = fbmField({ size, cellsX: 96, cellsY: 26, octaves: 3, seed: 11, gain: 0.6 });
  const roughness = fbmField({ size, cellsX: 24, cellsY: 24, octaves: 3, seed: 23 });
  return tilingTexture(packSurface(height, roughness, size, 3.2), size);
}

/** Broad, soft variation: worn patches, puddles, clouds, drifting haze. */
export function cloudSurface(): THREE.DataTexture {
  const size = 256;
  const height = fbmField({ size, cellsX: 4, cellsY: 4, octaves: 6, seed: 5, gain: 0.55 });
  const detail = fbmField({ size, cellsX: 7, cellsY: 7, octaves: 5, seed: 91 });
  return tilingTexture(packSurface(height, detail, size, 6), size);
}
