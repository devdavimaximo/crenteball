import { describe, expect, it } from 'vitest';

import { FrameGovernor } from './governor';

function feed(governor: FrameGovernor, ms: number, frames: number): boolean {
  let lowered = false;
  for (let i = 0; i < frames; i += 1) lowered = governor.push(ms) || lowered;
  return lowered;
}

describe('FrameGovernor', () => {
  it('leaves a smooth device alone', () => {
    expect(feed(new FrameGovernor(), 16.7, 2000)).toBe(false);
  });

  it('steps down on a device that keeps struggling', () => {
    expect(feed(new FrameGovernor(), 34, 400)).toBe(true);
  });

  it('forgives the shader compilation at the start', () => {
    const governor = new FrameGovernor();
    expect(feed(governor, 120, 40)).toBe(false);
    expect(feed(governor, 16, 1000)).toBe(false);
  });

  it('forgives a single bad spell, and a hidden tab', () => {
    const governor = new FrameGovernor();
    feed(governor, 16, 45);
    expect(feed(governor, 40, 60)).toBe(false);
    expect(governor.push(30_000)).toBe(false);
    expect(feed(governor, 16, 600)).toBe(false);
  });
});
