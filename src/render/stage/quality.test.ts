import { describe, expect, it } from 'vitest';

import { QUALITY, initialQuality, lowerQuality } from './quality';

describe('initialQuality', () => {
  it('gives a desktop with webgpu everything', () => {
    expect(initialQuality({ webgpu: true, cores: 12, touch: false })).toBe('high');
  });

  it('never starts a phone on high, however many cores it claims', () => {
    expect(initialQuality({ webgpu: true, cores: 16, touch: true })).toBe('medium');
  });

  it('starts an old phone on low', () => {
    expect(initialQuality({ webgpu: false, cores: 8, touch: true })).toBe('low');
  });
});

describe('quality tiers', () => {
  it('step down one at a time and stop at low', () => {
    expect(lowerQuality('high')).toBe('medium');
    expect(lowerQuality('medium')).toBe('low');
    expect(lowerQuality('low')).toBeNull();
  });

  it('never draw the scene twice on low', () => {
    expect(QUALITY.low.planarReflection).toBe(false);
  });
});
