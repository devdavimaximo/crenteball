/**
 * The mood of a match: time of day and weather, as plain numbers.
 *
 * Pure presentation. The engine does not know it is raining, so nothing here
 * may ever read as if the weather changed the result.
 */
import type { Rng } from '@/engine/rng';

export const TIMES_OF_DAY = ['afternoon', 'dusk', 'night'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export interface Ambience {
  readonly time: TimeOfDay;
  /** 0 dry, 1 downpour. */
  readonly rain: number;
}

export interface Look {
  readonly zenith: string;
  readonly horizon: string;
  /** The band of light around the sun, or the city glow at night. */
  readonly glow: string;
  readonly glowStrength: number;
  /** Direction of the sun or moon, in world axes. */
  readonly celestial: readonly [number, number, number];
  readonly celestialIntensity: number;
  readonly celestialColour: string;
  readonly stars: number;
  readonly environmentIntensity: number;
  /** 0 off, 1 the only thing lighting the pitch. */
  readonly floodlights: number;
  readonly haze: string;
  readonly exposure: number;
  /** Colour grade: multiplied into the shadows and the highlights. */
  readonly shadowTint: readonly [number, number, number];
  readonly highlightTint: readonly [number, number, number];
  readonly saturation: number;
}

export const LOOKS: Record<TimeOfDay, Look> = {
  afternoon: {
    zenith: '#2f6fc4',
    horizon: '#b9d6ec',
    glow: '#fff0cf',
    glowStrength: 1.1,
    celestial: [0.62, 0.58, -0.34],
    celestialIntensity: 4.4,
    celestialColour: '#fff1d8',
    stars: 0,
    environmentIntensity: 0.75,
    floodlights: 0,
    haze: '#c4d9e6',
    exposure: 0.8,
    shadowTint: [0.95, 0.99, 1.07],
    highlightTint: [1.04, 1.01, 0.95],
    saturation: 1.12,
  },
  dusk: {
    zenith: '#1a2a5c',
    horizon: '#e8835a',
    glow: '#ffb066',
    glowStrength: 1.9,
    celestial: [-0.45, 0.14, -0.88],
    celestialIntensity: 1.1,
    celestialColour: '#ffb27a',
    stars: 0.15,
    environmentIntensity: 0.7,
    floodlights: 0.7,
    haze: '#8a6a78',
    exposure: 0.95,
    shadowTint: [0.9, 0.96, 1.14],
    highlightTint: [1.08, 1.0, 0.91],
    saturation: 1.14,
  },
  night: {
    zenith: '#04060f',
    horizon: '#141c30',
    glow: '#3a4d6e',
    glowStrength: 0.5,
    celestial: [0.4, 0.6, -0.7],
    celestialIntensity: 0.12,
    celestialColour: '#b9cdf5',
    stars: 1,
    environmentIntensity: 0.6,
    floodlights: 1,
    haze: '#4a6390',
    exposure: 1.0,
    shadowTint: [0.88, 0.98, 1.16],
    highlightTint: [1.03, 1.01, 0.97],
    saturation: 1.12,
  },
};

/** Weather for a fixture. Seeded, so reopening a match finds the same sky. */
export function ambienceFor(rng: Rng): Ambience {
  const time = rng.weighted([
    ['night', 5],
    ['dusk', 3],
    ['afternoon', 3],
  ] as const);
  const wet = rng.float(0, 1) < 0.35;
  return { time, rain: wet ? Math.round(rng.float(0.45, 1) * 100) / 100 : 0 };
}
