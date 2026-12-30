/**
 * Procedural texture maths: tileable noise, and the maps derived from it.
 *
 * Everything the 3D stage wears is baked from here at load — there is still
 * not one image file in the project. Baking on the CPU, instead of evaluating
 * noise per pixel, buys real mipmaps: grass that stays calm at a distance and
 * costs a phone one texture read.
 *
 * Pure and seeded by a plain integer: same arguments, same pixels, always.
 */

/** Integer lattice hash to 0..1. Not cryptographic, only well mixed. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** Value noise on a lattice that repeats every `cellsX` by `cellsY` cells. */
export function tileableNoise(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  seed: number,
): number {
  const x = u * cellsX;
  const y = v * cellsY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const at = (i: number, j: number) => hash(wrap(x0 + i, cellsX), wrap(y0 + j, cellsY), seed);

  return lerp(lerp(at(0, 0), at(1, 0), fx), lerp(at(0, 1), at(1, 1), fx), fy);
}

export interface FbmOptions {
  readonly size: number;
  readonly cellsX: number;
  readonly cellsY: number;
  readonly octaves: number;
  readonly seed: number;
  /** How much each finer octave contributes, 0..1. */
  readonly gain?: number;
}

/** Fractal noise, normalised to fill 0..1, as a square height field that tiles. */
export function fbmField({
  size,
  cellsX,
  cellsY,
  octaves,
  seed,
  gain = 0.5,
}: FbmOptions): Float32Array {
  const field = new Float32Array(size * size);
  let min = Infinity;
  let max = -Infinity;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let amplitude = 1;
      let sum = 0;
      for (let o = 0; o < octaves; o += 1) {
        const scale = 2 ** o;
        sum += amplitude * tileableNoise(x / size, y / size, cellsX * scale, cellsY * scale, seed + o);
        amplitude *= gain;
      }
      field[y * size + x] = sum;
      min = Math.min(min, sum);
      max = Math.max(max, sum);
    }
  }

  const range = max - min || 1;
  return field.map((value) => (value - min) / range);
}

const toByte = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 255);

/**
 * Packs a height field into RGBA: the tangent-space normal's x and y in RG,
 * height in B, and the roughness detail in A. One texture read, three maps.
 */
export function packSurface(
  height: Float32Array,
  roughness: Float32Array,
  size: number,
  strength: number,
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[wrap(y, size) * size + wrap(x, size)] ?? 0;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out[i] = toByte((-dx / length) * 0.5 + 0.5);
      out[i + 1] = toByte((-dy / length) * 0.5 + 0.5);
      out[i + 2] = toByte(at(x, y));
      out[i + 3] = toByte(roughness[y * size + x] ?? 0);
    }
  }
  return out;
}
