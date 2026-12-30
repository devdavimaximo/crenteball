import { describe, expect, it } from 'vitest';

import { directionTo } from '@/engine/domain/pitch';
import { createRng } from '@/engine/rng';
import { missedBall, resolveAction } from '@/engine/sim/action';
import { generateMatchMoment } from '@/engine/sim/spatialMoment';
import { sampleActionAnimation } from '@/render/topdownAnimation';

import { animationSpecFor } from './animationSpec';

const SKILLS = { finishing: 50, passing: 50, dribbling: 50, strength: 50, composure: 50, keeperRating: 50 };

describe('animationSpecFor', () => {
  it('draws the very path the engine flew', () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const moment = generateMatchMoment('shot', 30, 0, createRng(seed));
      const aim = { dir: directionTo(moment.ball, { x: 2, y: 0 }), power: 0.8 };
      const result = resolveAction(moment, aim, { x: 0.4, y: -0.3 }, SKILLS, createRng(seed));
      const spec = animationSpecFor(moment.ball, result, aim);

      for (const point of result.flight!.points) {
        const { ball } = sampleActionAnimation(spec, point.t * 1000);
        expect(Math.hypot(ball.x - point.x, ball.y - point.y, ball.h - point.h)).toBeLessThan(0.05);
      }
    }
  });

  it('lets a ball he missed run on behind him', () => {
    const moment = generateMatchMoment('shot', 30, 0, createRng(1));
    const aim = { dir: directionTo(moment.ball, { x: 0, y: 0 }), power: 1 };
    const spec = animationSpecFor(moment.ball, missedBall(moment, aim), aim);
    expect(spec.outcome).toBe('whiff');
    expect(spec.to.y).toBeGreaterThan(moment.ball.y);
  });
});
