import { describe, expect, it } from 'vitest';

import { DELIVERY_BALL_RADIUS, DELIVERY_SECONDS } from '@/engine/balance/strike';
import { createRng } from '@/engine/rng';

import { contactFrom, deliveredBallAt, launchFrom, nerves, rollDelivery, topSpeed } from './strike';
import type { Striker } from './strike';

const AHEAD = { x: 0, y: -1 };
const STRIKER: Striker = { strength: 50, technique: 50, dribbling: 50 };
const strike = (x: number, y: number, power = 0.7, striker: Partial<Striker> = {}) =>
  launchFrom(AHEAD, power, { x, y }, { ...STRIKER, ...striker });

describe('the aim is surgical', () => {
  it('sends the ball off exactly where he pointed, whatever he touched', () => {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.37) {
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      for (const contact of [{ x: 0, y: 0 }, { x: 0.9, y: 0 }, { x: -0.5, y: -0.8 }]) {
        expect(launchFrom(dir, 1, contact, { strength: 1, technique: 1, dribbling: 1 }).dir).toEqual(dir);
      }
    }
  });
});

describe('where he hits it is what the ball does', () => {
  it('climbs when struck underneath, more the lower he gets', () => {
    expect(strike(0, -0.3).elevation).toBeGreaterThan(strike(0, 0).elevation);
    expect(strike(0, -0.9).elevation).toBeGreaterThan(strike(0, -0.3).elevation + 15);
  });

  it('runs along the grass when struck on top', () => {
    expect(strike(0, 0.6).elevation).toBe(0);
  });

  it('bends away from the side he struck, and not at all through the middle', () => {
    expect(strike(0.8, 0).curl).toBeLessThan(0);
    expect(strike(-0.8, 0).curl).toBeGreaterThan(0);
    expect(strike(0, -0.5).curl).toBeCloseTo(0);
  });

  it('loses pace on a contact at the edge', () => {
    expect(strike(1, 0).speed).toBeLessThan(strike(0, 0).speed);
  });
});

describe('power is the pull, and strength is its ceiling', () => {
  it('gives a full pull all the strength he has', () => {
    expect(strike(0, 0, 1).speed).toBeCloseTo(topSpeed(50));
    expect(strike(0, 0, 3).speed).toBeCloseTo(topSpeed(50));
  });

  it('grows with the pull and with strength', () => {
    expect(strike(0, 0, 0.8).speed).toBeGreaterThan(strike(0, 0, 0.4).speed);
    expect(strike(0, 0, 1, { strength: 80 }).speed).toBeGreaterThan(strike(0, 0, 1).speed);
  });

  it('never comes from skill: two men of the same strength hit it alike', () => {
    expect(strike(0, 0, 1, { technique: 99, dribbling: 99 }).speed).toBe(strike(0, 0, 1).speed);
  });

  it('asks for technique to keep a hammered ball down', () => {
    expect(strike(0, -0.4, 1).elevation).toBeGreaterThan(strike(0, -0.4, 0.3).elevation);
    expect(strike(0, -0.4, 1, { technique: 95 }).elevation).toBeLessThan(strike(0, -0.4, 1, { technique: 10 }).elevation);
  });
});

describe('the ball that comes', () => {
  it('stays reachable, and goes by in the end', () => {
    for (let seed = 0; seed < 200; seed += 1) {
      const delivery = rollDelivery(1, 0, createRng(seed));
      for (let t = 0; t <= delivery.seconds; t += 0.02) {
        const ball = deliveredBallAt(delivery, t)!;
        expect(Math.abs(ball.x) + ball.radius).toBeLessThanOrEqual(1 + 1e-9);
      }
      expect(deliveredBallAt(delivery, delivery.seconds / 2)!.radius).toBeCloseTo(DELIVERY_BALL_RADIUS);
      expect(deliveredBallAt(delivery, delivery.seconds + 0.01)).toBeNull();
    }
  });

  it('comes a different way each time, and the same way for the same seed', () => {
    expect(rollDelivery(0.5, 50, createRng(1))).toEqual(rollDelivery(0.5, 50, createRng(1)));
    expect(rollDelivery(0.5, 50, createRng(1))).not.toEqual(rollDelivery(0.5, 50, createRng(2)));
  });

  it('slows down for a man at peace — the faith pillar, in numbers', () => {
    const seconds = (pressure: number, composure: number) => rollDelivery(pressure, composure, createRng(3)).seconds;
    expect(seconds(1, 90)).toBeGreaterThan(seconds(1, 20) + 0.3);
    // It answers the occasion; it is not a bonus on a quiet afternoon.
    expect(seconds(0, 90)).toBe(seconds(0, 20));
    expect(nerves(1, 0)).toBe(1);
    expect(seconds(1, 0)).toBeCloseTo(DELIVERY_SECONDS.frantic);
  });
});

describe('contactFrom', () => {
  const ball = { x: 0.2, y: -0.1, radius: 0.3 };

  it('reads the touch from the centre of the ball', () => {
    expect(contactFrom(ball, { x: 0.2, y: -0.1 })).toEqual({ x: 0, y: 0 });
    expect(contactFrom(ball, { x: 0.35, y: -0.1 })!.x).toBeCloseTo(0.5);
    expect(contactFrom(ball, { x: 0.2, y: -0.34 })!.y).toBeCloseTo(-0.8);
  });

  it('forgives a graze and ignores a miss', () => {
    const graze = contactFrom(ball, { x: 0.2 + 0.32, y: -0.1 })!;
    expect(Math.hypot(graze.x, graze.y)).toBeCloseTo(1);
    expect(contactFrom(ball, { x: 0.8, y: -0.1 })).toBeNull();
  });
});
