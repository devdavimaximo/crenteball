/** Remembers which picture quality this device can really sustain. */
import { QUALITY_LEVELS, initialQuality } from '@/render/stage/quality';
import type { QualityLevel } from '@/render/stage/quality';

const KEY = 'crenteball.quality';

export function rememberQuality(level: QualityLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Private browsing: the governor will simply find out again next match.
  }
}

function remembered(): QualityLevel | null {
  try {
    const stored = localStorage.getItem(KEY);
    return QUALITY_LEVELS.find((level) => level === stored) ?? null;
  } catch {
    return null;
  }
}

/** `navigator.gpu` may exist and still have no adapter behind it, so ask. */
async function hasWebGpu(): Promise<boolean> {
  const { gpu } = navigator as Navigator & {
    readonly gpu?: { requestAdapter(): Promise<unknown> };
  };
  if (!gpu) return false;
  return gpu.requestAdapter().then(Boolean, () => false);
}

export async function detectQuality(): Promise<QualityLevel> {
  return (
    remembered() ??
    initialQuality({
      webgpu: await hasWebGpu(),
      cores: navigator.hardwareConcurrency || 4,
      touch: window.matchMedia('(pointer: coarse)').matches,
    })
  );
}
