import { describe, expect, it } from 'vitest';

import { KEY_MOMENT_TYPES } from '@/engine/balance/keyMoments';
import { createRng } from '@/engine/rng';
import type { Point } from '@/engine/domain/pitch';
import { generateMatchMoment } from '@/engine/sim/spatialMoment';
import type { MatchMoment } from '@/engine/sim/spatialMoment';

import { edgeMarkers, frameMoment, screenToPitchDirection, toNdc } from './camera';
import type { Shot } from './camera';

const PHONE = 390 / 780;
const DESKTOP = 16 / 9;

function eachMoment(aspect: number, check: (moment: MatchMoment, shot: Shot, label: string) => void) {
  for (const type of KEY_MOMENT_TYPES) {
    for (let seed = 0; seed < 60; seed += 1) {
      const moment = generateMatchMoment(type, 30, 0, createRng(seed));
      const shot = frameMoment(moment.ball, moment.teammates.map((m) => m.point), aspect);
      check(moment, shot, `${type} seed ${String(seed)} aspect ${aspect.toFixed(2)}`);
    }
  }
}

function inFrame(p: Point, shot: Shot, aspect: number): boolean {
  const ndc = toNdc([p.x, 0.9, p.y], shot, aspect);
  return ndc !== null && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
}

describe('frameMoment', () => {
  it('always shows the ball', () => {
    for (const aspect of [PHONE, DESKTOP]) {
      eachMoment(aspect, (moment, shot, label) => {
        expect(inFrame(moment.ball, shot, aspect), label).toBe(true);
      });
    }
  });

  it('keeps the athlete standing over the ball whole', () => {
    for (const aspect of [PHONE, DESKTOP]) {
      eachMoment(aspect, (moment, shot, label) => {
        for (const side of [-0.8, 0.8]) {
          expect(inFrame({ x: moment.ball.x + side, y: moment.ball.y }, shot, aspect), label).toBe(true);
        }
      });
    }
  });

  it('shows every team-mate on a wide screen', () => {
    eachMoment(DESKTOP, (moment, shot, label) => {
      for (const mate of moment.teammates) {
        expect(inFrame(mate.point, shot, DESKTOP), label).toBe(true);
      }
    });
  });

  it('shows a team-mate, or points at him, on a phone', () => {
    eachMoment(PHONE, (moment, shot, label) => {
      const points = moment.teammates.map((mate) => mate.point);
      const visible = points.filter((p) => inFrame(p, shot, PHONE)).length;
      expect(visible + edgeMarkers(points, shot, PHONE).length, label).toBe(points.length);
      if (points.length > 0) expect(visible, label).toBeGreaterThan(0);
    });
  });

  it('never puts the camera inside the stands', () => {
    eachMoment(PHONE, (_, shot, label) => {
      expect(Math.abs(shot.position[0]), label).toBeLessThanOrEqual(38);
      expect(shot.position[2], label).toBeLessThanOrEqual(109);
    });
  });
});

describe('screenToPitchDirection', () => {
  const shot = frameMoment({ x: 0, y: 20 }, [], PHONE);

  it('reads a drag up the screen as towards the goal', () => {
    const dir = screenToPitchDirection(0, -50, shot);
    expect(dir.x).toBeCloseTo(0, 5);
    expect(dir.y).toBeCloseTo(-1, 5);
  });

  it('reads a drag to the right as towards the right touchline', () => {
    const dir = screenToPitchDirection(50, 0, shot);
    expect(dir.x).toBeCloseTo(1, 5);
    expect(dir.y).toBeCloseTo(0, 5);
  });

  it('turns with the camera when the ball is out wide', () => {
    const wide = frameMoment({ x: 25, y: 15 }, [], PHONE);
    const dir = screenToPitchDirection(0, -50, wide);
    expect(dir.x).toBeLessThan(-0.5);
  });
});
