/**
 * Which effects a device gets.
 *
 * Every effect at once does not hold 60fps on a modest phone, and a smooth
 * match matters more than a pretty one. So each effect belongs to a tier, and
 * nothing in the stage decides for itself whether it is affordable.
 */
export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];

export interface QualityProfile {
  /** Ceiling on device pixel ratio: resolution is the most expensive effect. */
  readonly maxPixelRatio: number;
  readonly shadowMapSize: number;
  readonly crowd: number;
  readonly rainDrops: number;
  readonly bloom: boolean;
  /** Mirror pass on wet turf. Draws the scene twice, so never on low. */
  readonly planarReflection: boolean;
  readonly reflectionScale: number;
  /** Ray-march steps through the haze. 0 turns volumetric light off. */
  readonly volumetricSteps: number;
  readonly motionBlur: boolean;
  readonly ambientOcclusion: boolean;
}

export const QUALITY: Record<QualityLevel, QualityProfile> = {
  low: {
    maxPixelRatio: 1.25,
    shadowMapSize: 1024,
    crowd: 4000,
    rainDrops: 900,
    bloom: false,
    planarReflection: false,
    reflectionScale: 0,
    volumetricSteps: 0,
    motionBlur: false,
    ambientOcclusion: false,
  },
  medium: {
    maxPixelRatio: 1.75,
    shadowMapSize: 2048,
    crowd: 7500,
    rainDrops: 2600,
    bloom: true,
    planarReflection: true,
    reflectionScale: 0.4,
    volumetricSteps: 10,
    motionBlur: false,
    ambientOcclusion: false,
  },
  high: {
    maxPixelRatio: 2,
    shadowMapSize: 4096,
    crowd: 11000,
    rainDrops: 6000,
    bloom: true,
    planarReflection: true,
    reflectionScale: 0.6,
    volumetricSteps: 22,
    motionBlur: true,
    ambientOcclusion: true,
  },
};

export interface DeviceHints {
  readonly webgpu: boolean;
  readonly cores: number;
  /** Coarse pointer: a phone or tablet, with a thermal budget to respect. */
  readonly touch: boolean;
}

/** A first guess. The frame-time governor corrects it once the match is running. */
export function initialQuality({ webgpu, cores, touch }: DeviceHints): QualityLevel {
  if (!webgpu) return cores >= 8 && !touch ? 'medium' : 'low';
  if (touch) return cores >= 6 ? 'medium' : 'low';
  return cores >= 8 ? 'high' : 'medium';
}

/** The tier below, or null at the bottom. */
export function lowerQuality(level: QualityLevel): QualityLevel | null {
  return QUALITY_LEVELS[QUALITY_LEVELS.indexOf(level) - 1] ?? null;
}
