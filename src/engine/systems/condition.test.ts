import { describe, expect, it } from 'vitest';

import { LIGA_BRASIL } from '@/content';
import {
  CONDITION_MAX,
  CONDITION_MIN,
  MATCH_ENERGY_COST,
  TRAINING_ENERGY_BASE,
  WEEKLY_ENERGY_RECOVERY,
  MORALE_DRAW,
  MORALE_LOSS,
  MORALE_WIN,
} from '@/engine/balance/career';
import { MAX_RATING, MIN_RATING } from '@/engine/balance/rating';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { createAttributes } from '@/engine/domain/attributes';
import { fromUnits } from '@/engine/domain/money';
import { parseGameState } from '@/engine/domain/schema';
import { createInitialState } from '@/engine/domain/state';
import type { Condition, GameState, PlayedMatch } from '@/engine/domain/state';

import { formTargetFor, outcomeFor, settleMatchday } from './condition';

const CLUB_ID = 'sao-luis-maranhense';

function careerWith(condition: Partial<Condition>): GameState {
  const base = createInitialState({
    seed: 20_260_724,
    name: 'Davi Máximo',
    position: 'FW',
    appearance: DEFAULT_APPEARANCE,
    createdAt: '2026-07-24T12:00:00.000Z',
    contract: {
      leagueId: LIGA_BRASIL.id,
      clubId: CLUB_ID,
      weeklyWage: fromUnits(1020),
      untilSeason: 3,
    },
    attributes: createAttributes(30),
  });

  return {
    ...base,
    player: { ...base.player, condition: { ...base.player.condition, ...condition } },
  };
}

/** A recorded match with a given result and personal rating. */
function played(opts: {
  home?: boolean;
  scored: number;
  conceded: number;
  rating?: number;
}): PlayedMatch {
  const home = opts.home ?? true;
  const rating = opts.rating ?? 6;
  return {
    round: 1,
    homeClubId: home ? CLUB_ID : 'opponent-fc',
    awayClubId: home ? 'opponent-fc' : CLUB_ID,
    homeGoals: home ? opts.scored : opts.conceded,
    awayGoals: home ? opts.conceded : opts.scored,
    playerGoals: 0,
    playerAssists: 0,
    rating,
  };
}

describe('outcomeFor', () => {
  it('reads a result from his club’s side, home or away', () => {
    expect(outcomeFor(careerWith({}), played({ home: true, scored: 2, conceded: 1 }))).toBe('win');
    expect(outcomeFor(careerWith({}), played({ home: false, scored: 0, conceded: 3 }))).toBe('loss');
    expect(outcomeFor(careerWith({}), played({ home: false, scored: 1, conceded: 1 }))).toBe('draw');
  });
});

describe('formTargetFor', () => {
  it('leaves form untouched at a neutral rating', () => {
    expect(formTargetFor(6)).toBe((CONDITION_MIN + CONDITION_MAX) / 2);
  });

  it('tops out at a perfect game and bottoms out at the worst', () => {
    expect(formTargetFor(MAX_RATING)).toBe(CONDITION_MAX);
    expect(formTargetFor(MIN_RATING)).toBe(CONDITION_MIN);
  });

  it('rises above neutral and falls below it', () => {
    expect(formTargetFor(8)).toBeGreaterThan(50);
    expect(formTargetFor(4)).toBeLessThan(50);
  });
});

describe('settleMatchday — energy', () => {
  it('spends a match’s worth', () => {
    const { state } = settleMatchday(careerWith({ energy: 90 }), played({ scored: 1, conceded: 1 }));
    expect(state.player.condition.energy).toBe(90 - MATCH_ENERGY_COST);
  });

  it('never falls through the floor', () => {
    const { state } = settleMatchday(careerWith({ energy: 5 }), played({ scored: 1, conceded: 1 }));
    expect(state.player.condition.energy).toBe(CONDITION_MIN);
  });

  it('can be recovered from in a week, with something left to train on', () => {
    // Guards the tuning intent, not the exact numbers.
    expect(WEEKLY_ENERGY_RECOVERY - MATCH_ENERGY_COST).toBeGreaterThanOrEqual(TRAINING_ENERGY_BASE);
  });
});

describe('settleMatchday — morale', () => {
  it('lifts on a win, dips on a defeat, barely stirs on a draw', () => {
    const start = 60;
    const win = settleMatchday(careerWith({ morale: start }), played({ scored: 2, conceded: 0 }));
    const draw = settleMatchday(careerWith({ morale: start }), played({ scored: 1, conceded: 1 }));
    const loss = settleMatchday(careerWith({ morale: start }), played({ scored: 0, conceded: 2 }));

    expect(win.state.player.condition.morale).toBe(start + MORALE_WIN);
    expect(draw.state.player.condition.morale).toBe(start + MORALE_DRAW);
    expect(loss.state.player.condition.morale).toBe(start - MORALE_LOSS);
  });

  it('cannot be driven below zero by a run of defeats', () => {
    let state = careerWith({ morale: 5 });
    for (let match = 0; match < 5; match += 1) {
      state = settleMatchday(state, played({ scored: 0, conceded: 1 })).state;
    }
    expect(state.player.condition.morale).toBe(CONDITION_MIN);
  });

  it('always leaves the next win able to lift it', () => {
    const low = careerWith({ morale: CONDITION_MIN });
    const { state } = settleMatchday(low, played({ scored: 3, conceded: 0 }));
    expect(state.player.condition.morale).toBeGreaterThan(CONDITION_MIN);
  });
});

describe('settleMatchday — form', () => {
  it('pulls toward a strong game without leaping to it', () => {
    const { state } = settleMatchday(careerWith({ form: 50 }), played({ scored: 1, conceded: 0, rating: 9 }));
    const form = state.player.condition.form;

    expect(form).toBeGreaterThan(50);
    expect(form).toBeLessThan(formTargetFor(9));
  });

  it('drifts down after a poor game', () => {
    const { state } = settleMatchday(careerWith({ form: 60 }), played({ scored: 0, conceded: 1, rating: 3 }));
    expect(state.player.condition.form).toBeLessThan(60);
  });

  it('settles into a good run over several matches', () => {
    let state = careerWith({ form: 50 });
    for (let match = 0; match < 6; match += 1) {
      state = settleMatchday(state, played({ scored: 2, conceded: 0, rating: 8 })).state;
    }
    // Closing on the target for an 8, not stuck at the start.
    expect(state.player.condition.form).toBeGreaterThan(70);
  });

  it('does not erase a good run with one bad night', () => {
    const settled = careerWith({ form: 80 });
    const { state } = settleMatchday(settled, played({ scored: 0, conceded: 1, rating: 4 }));

    // It dips, but stays well clear of neutral — one game cannot undo a run.
    expect(state.player.condition.form).toBeLessThan(80);
    expect(state.player.condition.form).toBeGreaterThan(50);
  });

  it('keeps form a whole number', () => {
    const { state } = settleMatchday(careerWith({ form: 53 }), played({ scored: 1, conceded: 0, rating: 7 }));
    expect(Number.isInteger(state.player.condition.form)).toBe(true);
  });
});

describe('settleMatchday — the events', () => {
  it('reports each stat that moved, with the stored value', () => {
    const { state, events } = settleMatchday(
      careerWith({ energy: 90, morale: 50, form: 50 }),
      played({ scored: 2, conceded: 0, rating: 8 }),
    );

    expect(events).toContainEqual({
      kind: 'energy-spent',
      from: 90,
      to: state.player.condition.energy,
    });
    expect(events).toContainEqual({
      kind: 'form-changed',
      from: 50,
      to: state.player.condition.form,
    });
  });

  it('says nothing about a stat already pinned at its bound', () => {
    const { events } = settleMatchday(
      careerWith({ energy: CONDITION_MIN }),
      played({ scored: 1, conceded: 1, rating: 6 }),
    );
    expect(events.some((event) => event.kind === 'energy-spent')).toBe(false);
  });
});

describe('settleMatchday — the whole state', () => {
  it('leaves attributes, faith and finances alone', () => {
    const before = careerWith({ energy: 80 });
    const { state } = settleMatchday(before, played({ scored: 2, conceded: 1, rating: 7 }));

    expect(state.player.attributes).toEqual(before.player.attributes);
    expect(state.player.faith).toEqual(before.player.faith);
    expect(state.finances).toEqual(before.finances);
  });

  it('does not mutate the state it was handed', () => {
    const before = careerWith({ energy: 80 });
    settleMatchday(before, played({ scored: 2, conceded: 0, rating: 8 }));
    expect(before.player.condition.energy).toBe(80);
  });

  it('produces a state the schema still accepts', () => {
    const { state } = settleMatchday(careerWith({ energy: 80 }), played({ scored: 1, conceded: 0, rating: 7 }));
    expect(parseGameState(state).ok).toBe(true);
  });

  it('is deterministic', () => {
    const before = careerWith({ energy: 80, morale: 55, form: 48 });
    const match = played({ scored: 2, conceded: 1, rating: 7.5 });
    expect(settleMatchday(before, match)).toEqual(settleMatchday(before, match));
  });
});
