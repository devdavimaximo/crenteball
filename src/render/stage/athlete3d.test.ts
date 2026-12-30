import { describe, expect, it } from 'vitest';

import { DEFAULT_APPEARANCE, HAIR_STYLES, randomAppearance } from '@/engine/domain/appearance';
import { createRng } from '@/engine/rng';

import { BONES, buildBody, jointPositions } from './athleteBody';
import { KICK_CONTACT, poseFor } from './poses';
import type { ActionName } from './poses';

const KIT = { primary: '#c8102e', secondary: '#f2f2f2' };
const ACTIONS: ActionName[] = [
  'idle', 'ready', 'keeper', 'run', 'kick', 'dive', 'block', 'celebrate', 'pray', 'dejected',
];

describe('buildBody', () => {
  it('ties every vertex fully to the skeleton', () => {
    // A vertex whose weights do not add up to one drifts towards the origin
    // as soon as the athlete moves.
    const { skinWeight } = buildBody(DEFAULT_APPEARANCE, KIT);
    for (let i = 0; i < skinWeight.length; i += 4) {
      const total = skinWeight.slice(i, i + 4).reduce((sum, w) => sum + w, 0);
      expect(total).toBeCloseTo(1, 5);
    }
  });

  it('stands as tall as the save says, whatever the hair', () => {
    for (const hairStyle of HAIR_STYLES) {
      const { positions } = buildBody({ ...DEFAULT_APPEARANCE, hairStyle, height: 1.9 }, KIT);
      const heights = positions.filter((_, i) => i % 3 === 1);
      expect(Math.max(...heights), hairStyle).toBeGreaterThan(1.87);
      expect(Math.max(...heights), hairStyle).toBeLessThan(2.06);
      expect(Math.min(...heights), hairStyle).toBeGreaterThan(-0.02);
    }
  });

  it('never produces a broken vertex for any generated athlete', () => {
    const rng = createRng(5);
    for (let i = 0; i < 25; i += 1) {
      const body = buildBody(randomAppearance(rng), KIT, i % 2 === 0);
      expect(body.positions.every(Number.isFinite)).toBe(true);
      expect(body.normals.every(Number.isFinite)).toBe(true);
      expect(Math.max(...body.indices)).toBeLessThan(body.positions.length / 3);
    }
  });
});

describe('poseFor', () => {
  it('gives every bone a finite rotation at any moment of any action', () => {
    for (const name of ACTIONS) {
      for (let time = 0; time < 3; time += 0.07) {
        const pose = poseFor({ name, time });
        for (const bone of BONES) expect(pose.rotations[bone].every(Number.isFinite), name).toBe(true);
      }
    }
  });

  it('never snaps: no joint jumps between two frames', () => {
    for (const name of ACTIONS) {
      let previous = poseFor({ name, time: 0 });
      let worst = { jump: 0, where: '' };
      for (let time = 1 / 120; time < 2.5; time += 1 / 120) {
        const pose = poseFor({ name, time });
        for (const bone of BONES) {
          pose.rotations[bone].forEach((angle, axis) => {
            const jump = Math.abs(angle - (previous.rotations[bone][axis] ?? 0));
            if (jump > worst.jump) worst = { jump, where: `${name} ${bone} at ${time.toFixed(2)}` };
          });
        }
        previous = pose;
      }
      expect(worst.jump, worst.where).toBeLessThan(0.35);
    }
  });

  it('has the kicking leg swinging forward when it meets the ball', () => {
    const before = poseFor({ name: 'kick', time: KICK_CONTACT - 0.05 }).rotations.thighR[0];
    const after = poseFor({ name: 'kick', time: KICK_CONTACT + 0.05 }).rotations.thighR[0];
    expect(after).toBeLessThan(before);
  });

  it('dives to the side it is told', () => {
    const left = poseFor({ name: 'dive', time: 0.5, side: 1 });
    const right = poseFor({ name: 'dive', time: 0.5, side: -1 });
    expect(left.offset[0]).toBeGreaterThan(0.5);
    expect(right.offset[0]).toBeCloseTo(-left.offset[0], 6);
  });
});

describe('jointPositions', () => {
  it('scales the skeleton with the athlete', () => {
    const tall = jointPositions({ ...DEFAULT_APPEARANCE, height: 1.98 });
    const short = jointPositions({ ...DEFAULT_APPEARANCE, height: 1.65 });
    expect(tall.head[1] / short.head[1]).toBeCloseTo(1.2, 5);
  });
});
