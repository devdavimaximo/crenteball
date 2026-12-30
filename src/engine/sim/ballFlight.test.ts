import { describe, expect, it } from 'vitest';

import { GOAL_HALF_WIDTH, NET_DEPTH } from '@/engine/balance/shot';
import { directionTo } from '@/engine/domain/pitch';
import type { Point } from '@/engine/domain/pitch';
import { createRng } from '@/engine/rng';

import { flyBall } from './ballFlight';
import type { BallFlight, FlightContext } from './ballFlight';
import { launchFrom } from './strike';

const FROM: Point = { x: 0, y: 18 };
/** A keeper standing off to one side, out of the story. */
const AWAY: Point = { x: 30, y: 0.7 };

interface Kick {
  readonly to?: Point;
  readonly power?: number;
  readonly x?: number;
  readonly y?: number;
}

function fly(kick: Kick = {}, around: Partial<FlightContext> = {}, seed = 1): BallFlight {
  const from = around.from ?? FROM;
  return flyBall(
    {
      from,
      launch: launchFrom(
        directionTo(from, kick.to ?? { x: 0, y: 0 }),
        kick.power ?? 0.7,
        { x: kick.x ?? 0, y: kick.y ?? 0 },
        { strength: 50, technique: 50, dribbling: 50 },
      ),
      defenders: [],
      teammates: [],
      keeper: AWAY,
      keeperRating: 50,
      finishing: 50,
      ...around,
    },
    createRng(seed),
  );
}

const highest = (flight: BallFlight) => Math.max(...flight.points.map((p) => p.h));
const savedOf = (kick: Kick, around: Partial<FlightContext>) =>
  Array.from({ length: 300 }, (_, seed) => fly(kick, around, seed)).filter((f) => f.end === 'saved').length;

describe('the direction never lies', () => {
  it('crosses the line exactly where he aimed, every single time', () => {
    for (const x of [-3, -1.2, 0, 2.5, 3.3]) {
      for (let seed = 0; seed < 20; seed += 1) {
        const flight = fly({ to: { x, y: 0 } }, {}, seed);
        const crossing = flight.points.find((p) => p.y <= 0)!;
        expect(Math.abs(crossing.x - x)).toBeLessThan(0.08);
        expect(flight.end).toBe('goal');
      }
    }
  });

  it('leaves along the aim even when it is going to bend', () => {
    const [start, next] = fly({ x: 0.9 }).points;
    expect(Math.abs(next!.x - start!.x)).toBeLessThan(0.02);
  });
});

describe('where the contact takes it', () => {
  it('keeps a ball hit on top on the grass', () => {
    expect(highest(fly({ y: 0.6 }))).toBe(0);
  });

  it('puts a ball hit right under over the bar', () => {
    expect(fly({ y: -0.9 }).end).toBe('wide');
    expect(highest(fly({ y: -0.9 }))).toBeGreaterThan(3);
  });

  it('bends left when struck on the right, and right when struck on the left', () => {
    expect(fly({ x: 0.8 }).at.x).toBeLessThan(-0.8);
    expect(fly({ x: -0.8 }).at.x).toBeGreaterThan(0.8);
  });

  it('brings a ball aimed outside the post back in', () => {
    const aim = { to: { x: GOAL_HALF_WIDTH + 1, y: 0 } };
    expect(fly(aim).end).toBe('wide');
    expect(fly({ ...aim, x: 0.7 }).end).toBe('goal');
  });

  it('hits the post when he aims at the post', () => {
    expect(fly({ to: { x: GOAL_HALF_WIDTH, y: 0 } }).end).toBe('post');
  });
});

describe('who is in the way', () => {
  const wall = { defenders: [{ x: 0, y: 10 }] };

  it('is blocked by a man in the lane, and by nobody else', () => {
    expect(fly({}, wall)).toMatchObject({ end: 'defender', by: 0 });
    expect(fly({}, { defenders: [{ x: 5, y: 10 }] }).end).toBe('goal');
  });

  it('can go over him', () => {
    expect(fly({ y: -0.8, power: 0.45 }, wall).end).not.toBe('defender');
  });

  it('can go around him and still go in', () => {
    const around = fly({ to: { x: 3.9, y: 0 }, x: 0.8, power: 1 }, wall);
    expect(around.end).toBe('goal');
  });

  it('finds the team-mate it was played to', () => {
    const mate = { x: 8, y: 9 };
    expect(fly({ to: mate, power: 0.4 }, { teammates: [mate] })).toMatchObject({ end: 'teammate', by: 0 });
  });

  it('is not taken by a team-mate long before it gets to him', () => {
    const mate = { x: 0, y: 4 };
    const flight = fly({ to: mate, power: 0.4 }, { teammates: [mate] });
    expect(Math.abs(flight.at.y - mate.y)).toBeLessThan(1.3);
  });
});

describe('the keeper', () => {
  const keeper = { x: 0, y: 0.7 };

  it('takes one hit straight at him', () => {
    expect(savedOf({}, { keeper })).toBe(300);
  });

  it('is beaten more often in the corner, by power and by a finisher', () => {
    // From close in, where he has no time to cover the whole goal.
    const close = { keeper, from: { x: 0, y: 12 } };
    const near = { to: { x: 2, y: 0 }, power: 0.7 };
    const base = savedOf(near, close);
    expect(savedOf({ ...near, to: { x: 3.1, y: 0 } }, close)).toBeLessThan(base);
    expect(savedOf({ ...near, power: 1 }, close)).toBeLessThan(base);
    expect(savedOf(near, { ...close, finishing: 95 })).toBeLessThan(base);
  });

  it('reads a bending ball later than a straight one to the same spot', () => {
    const bending = { to: { x: 5, y: 0 }, power: 1, x: 0.5 };
    const spot = fly(bending).points.find((p) => p.y <= 0.7)!.x;
    const straight = savedOf({ to: { x: spot, y: 0 }, power: 1 }, { keeper });
    expect(savedOf(bending, { keeper })).toBeLessThan(straight);
  });

  it('is a better keeper when he is a better keeper', () => {
    const corner = { to: { x: 2.4, y: 0 }, power: 1 };
    expect(savedOf(corner, { keeper, keeperRating: 90 })).toBeGreaterThan(savedOf(corner, { keeper, keeperRating: 20 }));
  });
});

describe('the path that is drawn', () => {
  it('has no jumps, never sinks, and stays in the net', () => {
    for (const kick of [{}, { y: -0.4 }, { y: 0.6 }, { x: 0.8, y: -0.2 }, { power: 0.05 }, { to: { x: 3.66, y: 0 } }]) {
      const { points, end, at } = fly(kick);
      points.slice(1).forEach((p, i) => {
        const q = points[i]!;
        expect(p.t).toBeGreaterThanOrEqual(q.t);
        expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(0.8);
        expect(p.h).toBeGreaterThanOrEqual(0);
      });
      expect(points[points.length - 1]!.t).toBeGreaterThan(at.t + 0.9);
      if (end === 'goal') expect(Math.min(...points.map((p) => p.y))).toBeGreaterThanOrEqual(-NET_DEPTH.ground);
    }
  });

  it('is held by the side of the net too', () => {
    const { end, points } = fly({ to: { x: -13, y: 0 }, x: -0.9, power: 1 }, { from: { x: 20, y: 6 } });
    if (end === 'goal') expect(points.filter((p) => p.y < -0.3).every((p) => Math.abs(p.x) < GOAL_HALF_WIDTH)).toBe(true);
  });

  it('is the same path every time', () => {
    expect(fly({ x: 0.3, y: -0.3 })).toEqual(fly({ x: 0.3, y: -0.3 }));
  });
});
