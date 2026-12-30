import { describe, expect, it } from 'vitest';

import type { FlightOutcome } from '../topdownAnimation';
import type { Play } from './choreography';
import { cuesBetween } from './cues';

const play = (outcome: FlightOutcome): Play => ({
  legs: [
    {
      spec: { from: { x: 0, y: 16 }, to: { x: 1, y: 0 }, peakHeight: 1, outcome, goal: outcome === 'goal', power: 0.7 },
      startMs: 0,
      strikeMs: 300,
      arriveMs: 800,
    },
  ],
  receiver: -1,
  goal: outcome === 'goal',
  durationMs: 3000,
});

describe('cuesBetween', () => {
  it('plays every sound exactly once, however the frames fall', () => {
    for (const step of [7, 16.7, 40, 333]) {
      const heard: string[] = [];
      for (let t = 0; t < 3000; t += step) heard.push(...cuesBetween(play('goal'), t, t + step));
      expect(heard, `step ${String(step)}`).toEqual(['kick', 'net', 'roar']);
    }
  });

  it('does not make the sound of a kick that never connected', () => {
    expect(cuesBetween(play('whiff'), 0, 5000)).toEqual(['groan']);
  });

  it('never cheers a miss', () => {
    for (const outcome of ['saved', 'post', 'off', 'blocked', 'intercepted', 'whiff'] as const) {
      expect(cuesBetween(play(outcome), 0, 5000)).not.toContain('roar');
    }
  });
});
