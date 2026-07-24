import { describe, expect, it } from 'vitest';

import { LIGA_BRASIL } from '@/content';
import { CONDITION_MAX, WEEKLY_ENERGY_RECOVERY } from '@/engine/balance/career';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { createAttributes } from '@/engine/domain/attributes';
import { fromUnits } from '@/engine/domain/money';
import { parseGameState } from '@/engine/domain/schema';
import { createInitialState } from '@/engine/domain/state';
import type { GameState } from '@/engine/domain/state';

import { seasonRounds } from './playerSeason';
import { advanceWeek } from './week';

const WAGE = fromUnits(1020);

function freshCareer(): GameState {
  return createInitialState({
    seed: 20_260_724,
    name: 'Davi Máximo',
    position: 'FW',
    appearance: DEFAULT_APPEARANCE,
    createdAt: '2026-07-24T12:00:00.000Z',
    contract: {
      leagueId: LIGA_BRASIL.id,
      clubId: 'sao-luis-maranhense',
      weeklyWage: WAGE,
      untilSeason: 3,
    },
    attributes: createAttributes(30),
  });
}

/** A career mid-season, worn down by it. */
function tired(energy: number, week = 10): GameState {
  const base = freshCareer();
  return {
    ...base,
    clock: { season: 1, week },
    player: { ...base.player, condition: { ...base.player.condition, energy } },
  };
}

describe('advanceWeek — the clock', () => {
  it('moves on exactly one week', () => {
    const { state } = advanceWeek(freshCareer(), LIGA_BRASIL);
    expect(state.clock.week).toBe(2);
  });

  it('leaves the season where it was', () => {
    const { state } = advanceWeek(tired(80, 20), LIGA_BRASIL);
    expect(state.clock.season).toBe(1);
  });

  it('walks a whole season one week at a time', () => {
    const rounds = seasonRounds(LIGA_BRASIL);

    let state = freshCareer();
    for (let tick = 1; tick < rounds; tick += 1) {
      state = advanceWeek(state, LIGA_BRASIL).state;
    }

    expect(state.clock.week).toBe(rounds);
  });

  it('does not mutate the state it was handed', () => {
    const before = freshCareer();
    advanceWeek(before, LIGA_BRASIL);
    expect(before.clock.week).toBe(1);
  });
});

describe('advanceWeek — the wage', () => {
  it('credits exactly one week of the contract', () => {
    const before = freshCareer();
    const { state } = advanceWeek(before, LIGA_BRASIL);

    expect(state.finances.balance - before.finances.balance).toBe(WAGE);
  });

  it('reports what was paid, so a screen never has to subtract to find out', () => {
    const { events } = advanceWeek(freshCareer(), LIGA_BRASIL);
    expect(events).toContainEqual({ kind: 'wage-paid', amount: WAGE });
  });

  it('keeps the balance a whole number of cents across a season', () => {
    let state = freshCareer();
    for (let tick = 1; tick < seasonRounds(LIGA_BRASIL); tick += 1) {
      state = advanceWeek(state, LIGA_BRASIL).state;
    }

    expect(Number.isInteger(state.finances.balance)).toBe(true);
    expect(state.finances.balance).toBe(
      freshCareer().finances.balance + WAGE * (seasonRounds(LIGA_BRASIL) - 1),
    );
  });
});

describe('advanceWeek — energy', () => {
  it('gives back a week of rest', () => {
    const { state } = advanceWeek(tired(40), LIGA_BRASIL);
    expect(state.player.condition.energy).toBe(40 + WEEKLY_ENERGY_RECOVERY);
  });

  it('never pushes past a full tank', () => {
    const { state } = advanceWeek(tired(CONDITION_MAX - 1), LIGA_BRASIL);
    expect(state.player.condition.energy).toBe(CONDITION_MAX);
  });

  it('brings an exhausted player back to full within a handful of weeks', () => {
    let state = tired(0);
    let weeks = 0;

    while (state.player.condition.energy < CONDITION_MAX) {
      state = advanceWeek(state, LIGA_BRASIL).state;
      weeks += 1;
    }

    expect(weeks).toBeLessThanOrEqual(6);
  });

  it('says nothing about energy when there was none to give back', () => {
    const { events } = advanceWeek(tired(CONDITION_MAX), LIGA_BRASIL);
    expect(events.some((event) => event.kind === 'energy-recovered')).toBe(false);
  });

  it('reports the move when there was one', () => {
    const { events } = advanceWeek(tired(40), LIGA_BRASIL);
    expect(events).toContainEqual({
      kind: 'energy-recovered',
      from: 40,
      to: 40 + WEEKLY_ENERGY_RECOVERY,
    });
  });

  it('leaves morale and form to the systems that own them', () => {
    const before = tired(40);
    const { state } = advanceWeek(before, LIGA_BRASIL);

    expect(state.player.condition.morale).toBe(before.player.condition.morale);
    expect(state.player.condition.form).toBe(before.player.condition.form);
  });
});

describe('advanceWeek — the end of the season', () => {
  it('refuses to move past the final round', () => {
    const final = tired(50, seasonRounds(LIGA_BRASIL));
    const { state } = advanceWeek(final, LIGA_BRASIL);

    expect(state.clock.week).toBe(seasonRounds(LIGA_BRASIL));
  });

  it('says the season is over instead of silently doing nothing', () => {
    const final = tired(50, seasonRounds(LIGA_BRASIL));
    const { events } = advanceWeek(final, LIGA_BRASIL);

    expect(events).toEqual([{ kind: 'season-ended', season: 1 }]);
  });

  it('pays nothing and recovers nothing on a tick that did not happen', () => {
    const final = tired(50, seasonRounds(LIGA_BRASIL));
    const { state } = advanceWeek(final, LIGA_BRASIL);

    expect(state).toBe(final);
  });

  it('stays put however many times it is called', () => {
    const final = tired(50, seasonRounds(LIGA_BRASIL));

    const twice = advanceWeek(advanceWeek(final, LIGA_BRASIL).state, LIGA_BRASIL);
    expect(twice.state.clock.week).toBe(seasonRounds(LIGA_BRASIL));
    expect(twice.state.finances.balance).toBe(final.finances.balance);
  });
});

describe('advanceWeek — what comes out is still a save', () => {
  it('produces a state the schema accepts, week after week', () => {
    let state = tired(0);
    for (let tick = 0; tick < 10; tick += 1) {
      state = advanceWeek(state, LIGA_BRASIL).state;
    }

    expect(parseGameState(state).ok).toBe(true);
  });

  it('is deterministic — the same week twice gives the same week', () => {
    const before = tired(40);
    expect(advanceWeek(before, LIGA_BRASIL)).toEqual(advanceWeek(before, LIGA_BRASIL));
  });
});
