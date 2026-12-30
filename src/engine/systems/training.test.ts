import { describe, expect, it } from 'vitest';

import { LIGA_BRASIL } from '@/content';
import { MATCH_ENERGY_COST, STARTING_ATTRIBUTE } from '@/engine/balance/career';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { ATTRIBUTE_MAX, createAttributes } from '@/engine/domain/attributes';
import { parseGameState } from '@/engine/domain/schema';
import type { GameState } from '@/engine/domain/state';
import { topSpeed } from '@/engine/sim/strike';

import { firstClubRngFor, startCareer } from './career';
import { trainStrength, trainingCost, trainingRefusal } from './training';
import { advanceWeek } from './week';

function career(energy = 100, physical = STARTING_ATTRIBUTE): GameState {
  const state = startCareer(
    {
      seed: 7,
      name: 'Davi',
      position: 'FW',
      appearance: DEFAULT_APPEARANCE,
      createdAt: '2026-12-30T12:00:00.000Z',
      attributes: { ...createAttributes(STARTING_ATTRIBUTE), physical },
    },
    LIGA_BRASIL,
    firstClubRngFor(7),
  );
  const { player } = state;
  return { ...state, player: { ...player, condition: { ...player.condition, energy } } };
}

describe('trainStrength', () => {
  it('trades energy for one point, and touches nothing else', () => {
    const before = career();
    const result = trainStrength(before);
    if (!result.ok) throw new Error(result.reason);

    const { player } = result.state;
    expect(player.attributes).toEqual({ ...before.player.attributes, physical: STARTING_ATTRIBUTE + 1 });
    expect(player.condition).toEqual({ ...before.player.condition, energy: 100 - trainingCost(STARTING_ATTRIBUTE) });
    expect({ ...result.state, player: before.player }).toEqual(before);
    expect(parseGameState(result.state).ok).toBe(true);
  });

  it('makes him hit the ball harder', () => {
    expect(topSpeed(STARTING_ATTRIBUTE + 1)).toBeGreaterThan(topSpeed(STARTING_ATTRIBUTE));
  });

  it('refuses a man with nothing left, and leaves him as he was', () => {
    const cost = trainingCost(STARTING_ATTRIBUTE);
    expect(trainStrength(career(cost - 1))).toEqual({ ok: false, reason: 'too-tired' });
    expect(trainStrength(career(cost)).ok).toBe(true);
  });

  it('stops at the top', () => {
    expect(trainingRefusal(career(100, ATTRIBUTE_MAX))).toBe('at-peak');
  });

  it('asks more for every stretch of progress', () => {
    expect(trainingCost(90)).toBeGreaterThan(trainingCost(60));
    expect(trainingCost(60)).toBeGreaterThan(trainingCost(STARTING_ATTRIBUTE));
  });

  it('leaves years of progress ahead, playing and training every week', () => {
    // One season of a man who plays every round and trains on what is left.
    let state = career();
    for (let week = 1; week < 38; week += 1) {
      const energy = Math.max(0, state.player.condition.energy - MATCH_ENERGY_COST);
      state = { ...state, player: { ...state.player, condition: { ...state.player.condition, energy } } };
      state = advanceWeek(state, LIGA_BRASIL).state;
      const trained = state.player.condition.energy >= MATCH_ENERGY_COST + 10 ? trainStrength(state) : null;
      if (trained?.ok) state = trained.state;
    }
    const gained = state.player.attributes.physical - STARTING_ATTRIBUTE;
    expect(gained).toBeGreaterThan(12);
    expect(gained).toBeLessThan(40);
  });
});
