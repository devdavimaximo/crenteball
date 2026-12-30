import { describe, expect, it } from 'vitest';

import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { distance } from '@/engine/domain/pitch';
import { createRng } from '@/engine/rng';
import { generateMatchMoment } from '@/engine/sim/spatialMoment';

import { buildScene } from '../buildScene';
import type { ActionAnimationSpec, FlightOutcome } from '../topdownAnimation';
import { frameMoment } from './camera';
import { planPlay, stagePlay, stageWaiting } from './choreography';

const KIT = { primary: '#c8102e', secondary: '#f2f2f2' };
const scene = buildScene({
  moment: generateMatchMoment('through-ball', 30, 0, createRng(4)),
  appearance: DEFAULT_APPEARANCE,
  kits: { player: KIT, opponent: KIT, keeper: KIT },
  rng: createRng(1),
});
const shot = frameMoment(scene.ball, scene.teammates.map((m) => m.at), 0.5);
const mate = scene.teammates[0]!.at;

const spec = (outcome: FlightOutcome, over: Partial<ActionAnimationSpec> = {}): ActionAnimationSpec => ({
  from: scene.ball,
  to: { x: 2.4, y: -1.4 },
  peakHeight: 1,
  outcome,
  goal: outcome === 'goal',
  power: 0.7,
  ...over,
});
const at = (s: ActionAnimationSpec, ms: number) => stagePlay(scene, planPlay(scene, s), ms, shot);

describe('stagePlay', () => {
  it('swings at the goal even when the ball runs on behind him', () => {
    const behind = { x: scene.ball.x, y: scene.ball.y + 7 };
    const { player } = at(spec('whiff', { to: behind, goal: false }), 200).scene;
    expect(player.face!.y).toBeLessThan(player.at.y);
  });

  it('keeps the ball still until the boot reaches it', () => {
    const early = at(spec('goal'), 200).scene;
    expect(early.ball).toEqual({ x: scene.ball.x, y: scene.ball.y });
    expect(at(spec('goal'), 420).scene.ball.y).toBeLessThan(scene.ball.y);
  });

  it('starts from where everyone was standing, with no jump on release', () => {
    const waiting = stageWaiting(scene);
    const released = at(spec('goal'), 0).scene;
    released.defenders.forEach((d, i) => expect(distance(d.at, waiting.defenders[i]!.at)).toBeLessThan(0.01));
    released.teammates.forEach((m, i) => expect(distance(m.at, waiting.teammates[i]!.at)).toBeLessThan(0.01));
    expect(distance(released.keeper.at, waiting.keeper.at)).toBeLessThan(0.01);
  });

  it('puts the ball in the net for a goal and shakes it', () => {
    const play = planPlay(scene, spec('goal'));
    const frame = stagePlay(scene, play, play.legs[0]!.arriveMs + 20, shot);
    expect(frame.scene.ball.y).toBeLessThan(0);
    expect(frame.effects.netImpact?.strength).toBeGreaterThan(0.5);
  });

  it('gets the keeper to a shot he saves', () => {
    // Aimed at the side he is not standing on, so that he has to move.
    const side = scene.keeper.at.x > 0 ? -1 : 1;
    const save = spec('saved', { to: { x: side * 2.6, y: 0.7 } });
    const play = planPlay(scene, save);
    const { keeper } = stagePlay(scene, play, play.legs[0]!.arriveMs, shot).scene;
    expect(keeper.action?.name).toBe('dive');
    expect(keeper.action?.side).toBe(side);
    expect(Math.abs(save.to.x - keeper.at.x)).toBeLessThan(2);
  });

  it('has the team-mate finish a pass that ends in a goal', () => {
    // The engine reports one action; what must be seen is a pass and a shot.
    const play = planPlay(scene, spec('complete', { to: { x: mate.x + 1, y: mate.y - 2 }, goal: true }));
    expect(play.legs).toHaveLength(2);
    const reception = stagePlay(scene, play, play.legs[0]!.arriveMs + 5, shot);
    expect(reception.effects.netImpact).toBeNull();
    expect(reception.settled).toBe(false);
    const end = stagePlay(scene, play, play.durationMs, shot);
    expect(end.scene.ball.y).toBeLessThan(0);
    expect(end.settled).toBe(true);
  });

  it('never announces the outcome before the ball arrives', () => {
    for (const outcome of ['goal', 'saved', 'post', 'off', 'blocked', 'intercepted'] as const) {
      const play = planPlay(scene, spec(outcome));
      const { arriveMs } = play.legs[play.legs.length - 1]!;
      expect(stagePlay(scene, play, arriveMs, shot).settled, outcome).toBe(false);
      expect(stagePlay(scene, play, play.durationMs, shot).settled, outcome).toBe(true);
    }
  });

  it('never teleports anyone, for any outcome', () => {
    // 60fps and nobody faster than a sprint with a slide on the end of it.
    const LIMIT = 45 / 60;
    for (const outcome of ['goal', 'saved', 'post', 'off', 'blocked', 'complete', 'intercepted'] as const) {
      const target = outcome === 'complete' ? { x: mate.x + 1, y: mate.y - 1 } : undefined;
      const play = planPlay(scene, spec(outcome, target ? { to: target } : {}));
      let previous = stagePlay(scene, play, 0, shot).scene;
      for (let ms = 0; ms <= play.durationMs; ms += 1000 / 60) {
        const now = stagePlay(scene, play, ms, shot).scene;
        const pairs = [
          [previous.player, now.player],
          [previous.keeper, now.keeper],
          ...now.teammates.map((m, i) => [previous.teammates[i]!, m] as const),
          ...now.defenders.map((d, i) => [previous.defenders[i]!, d] as const),
        ] as const;
        for (const [a, b] of pairs) {
          expect(distance(a.at, b.at), `${outcome} at ${ms.toFixed(0)}`).toBeLessThan(LIMIT);
        }
        previous = now;
      }
    }
  });
});
