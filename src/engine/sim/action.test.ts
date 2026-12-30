import { describe, expect, it } from 'vitest';

import { KEY_MOMENT_TYPES } from '@/engine/balance/keyMoments';
import type { Point } from '@/engine/domain/pitch';
import { directionTo } from '@/engine/domain/pitch';
import { createRng } from '@/engine/rng';

import { classifyAction, missedBall, resolveAction } from './action';
import type { Aim, PlayerSkills } from './action';
import { generateMatchMoment } from './spatialMoment';
import type { MatchMoment } from './spatialMoment';

const SEED = 20260721;

const SKILLS: PlayerSkills = {
  finishing: 60,
  passing: 60,
  dribbling: 55,
  strength: 50,
  composure: 55,
  keeperRating: 52,
};

/** A clean strike through the middle of the ball. */
const CENTRE = { x: 0, y: 0 };

/** A moment with a ball, one teammate wide, and defenders in front of goal. */
function moment(overrides: Partial<MatchMoment> = {}): MatchMoment {
  return {
    id: 'm',
    minute: 30,
    type: 'shot',
    ball: { x: -6, y: 16 },
    teammates: [{ id: 'mate-0', point: { x: 12, y: 8 } }],
    defenders: [{ id: 'def-0', point: { x: -3, y: 9 } }],
    keeper: { x: -1, y: 0.7 },
    ...overrides,
  };
}

/** An aim pointing from the ball towards a pitch point. */
function aimAt(from: Point, to: Point, power = 0.6): Aim {
  return { dir: directionTo(from, to), power };
}

describe('classifyAction — the aim decides', () => {
  it('reads an aim at the goal as a shot', () => {
    const m = moment();
    expect(classifyAction(m, aimAt(m.ball, { x: 0, y: 0 }))).toBe('shot');
  });

  it('reads an aim at a teammate as a pass', () => {
    const m = moment();
    expect(classifyAction(m, aimAt(m.ball, m.teammates[0]!.point))).toBe('pass');
  });

  it('reads a wide ball aimed at a teammate in the box as a cross', () => {
    const m = moment({
      ball: { x: 26, y: 14 },
      teammates: [{ id: 'mate-0', point: { x: 2, y: 8 } }],
    });
    expect(classifyAction(m, aimAt(m.ball, m.teammates[0]!.point))).toBe('cross');
  });

  it('reads an aim into empty space as a through-ball', () => {
    const m = moment({ teammates: [] });
    // Aim sideways into space, away from goal and any teammate.
    expect(classifyAction(m, aimAt(m.ball, { x: 30, y: 30 }))).toBe('through-ball');
  });

  it('does not read a long ball from the halfway line as a shot', () => {
    const m = moment({ ball: { x: 0, y: 50 } });
    expect(classifyAction(m, aimAt(m.ball, { x: 0, y: 0 }))).not.toBe('shot');
  });
});

describe('resolveAction — shots', () => {
  it('produces a shot result when aimed at goal', () => {
    const m = moment();
    const result = resolveAction(m, aimAt(m.ball, { x: 0, y: 0 }), CENTRE, SKILLS, createRng(SEED));
    expect(result.kind).toBe('shot');
    expect(result.shot).not.toBeNull();
    expect(result.pass).toBeNull();
  });

  it('a goal is scored by the player himself', () => {
    const m = moment({ ball: { x: 0, y: 7 }, defenders: [] });
    const rng = createRng(SEED);
    let goals = 0;
    let playerGoals = 0;
    for (let i = 0; i < 400; i += 1) {
      const result = resolveAction(m, aimAt(m.ball, { x: 3, y: 0 }), CENTRE, SKILLS, rng);
      if (result.goal) {
        goals += 1;
        if (result.scoredByPlayer) playerGoals += 1;
      }
    }
    expect(goals).toBeGreaterThan(0);
    expect(playerGoals).toBe(goals);
  });
});

describe('resolveAction — passes', () => {
  it('produces a pass result when aimed at a teammate', () => {
    const m = moment();
    const result = resolveAction(
      m,
      aimAt(m.ball, m.teammates[0]!.point),
      CENTRE,
      SKILLS,
      createRng(SEED),
    );
    expect(result.kind).toBe('pass');
    expect(result.pass).not.toBeNull();
    expect(result.receiverId).toBe('mate-0');
  });

  it('a goal from a pass is credited as a setup, not scored by the player', () => {
    // Teammate in the box: a completed ball can be finished by him.
    const m = moment({
      ball: { x: 18, y: 12 },
      teammates: [{ id: 'mate-0', point: { x: 2, y: 7 } }],
      defenders: [],
    });
    const rng = createRng(SEED);
    let assisted = 0;
    for (let i = 0; i < 600; i += 1) {
      const result = resolveAction(m, aimAt(m.ball, m.teammates[0]!.point), CENTRE, SKILLS, rng);
      if (result.goal) {
        expect(result.scoredByPlayer).toBe(false);
        assisted += 1;
      }
    }
    expect(assisted).toBeGreaterThan(0);
  });
});

describe('determinism', () => {
  it('replays the same action identically', () => {
    const m = moment();
    const aim = aimAt(m.ball, { x: 0, y: 0 });
    expect(resolveAction(m, aim, CENTRE, SKILLS, createRng(SEED))).toEqual(
      resolveAction(m, aim, CENTRE, SKILLS, createRng(SEED)),
    );
  });
});

describe('the flight decides', () => {
  it('counts a cross that sneaks in as his own goal', () => {
    const m = moment({
      ball: { x: 20, y: 6 },
      teammates: [{ id: 'mate-0', point: { x: -16, y: 2 } }],
      defenders: [],
      keeper: { x: 3.4, y: 0.7 },
    });
    const aim = aimAt(m.ball, { x: -14, y: 2.5 }, 1);
    expect(classifyAction(m, aim)).toBe('cross');
    // Struck hard on its left, it bends in towards the goal.
    const result = resolveAction(m, aim, { x: -0.6, y: 0 }, SKILLS, createRng(SEED));
    expect(result).toMatchObject({ kind: 'shot', goal: true, scoredByPlayer: true, pass: null });
  });

  it('changes with the contact, from the very same aim', () => {
    const m = moment({ defenders: [], keeper: { x: 3, y: 0.7 } });
    const aim = aimAt(m.ball, { x: -2.5, y: 0 }, 1);
    const outcome = (y: number) => resolveAction(m, aim, { x: 0, y }, SKILLS, createRng(SEED)).shot?.outcome;
    expect(outcome(0)).toBe('goal');
    expect(outcome(-0.95)).toBe('off-target');
  });

  it('has a verdict for every moment the game can create', () => {
    for (const type of KEY_MOMENT_TYPES) {
      for (let seed = 0; seed < 40; seed += 1) {
        const m = generateMatchMoment(type, 30, 0, createRng(seed));
        const rng = createRng(seed + 1000);
        const angle = rng.float(0, Math.PI * 2);
        const result = resolveAction(
          m,
          { dir: { x: Math.cos(angle), y: Math.sin(angle) }, power: rng.next() },
          { x: rng.float(-0.7, 0.7), y: rng.float(-0.7, 0.7) },
          SKILLS,
          rng,
        );
        expect(Boolean(result.shot) !== Boolean(result.pass), `${type} ${String(seed)}`).toBe(true);
        expect(result.goal).toBe(result.scoredByPlayer || (result.goal && result.receiverId !== null));
      }
    }
  });
});

describe('missedBall', () => {
  it('is nobody’s shot and nobody’s pass', () => {
    const m = moment();
    expect(missedBall(m, aimAt(m.ball, { x: 0, y: 0 }))).toMatchObject({ kind: 'shot', shot: null, pass: null, goal: false, flight: null });
  });
});
