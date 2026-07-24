import { describe, expect, it } from 'vitest';

import { BRASIL_NAMES, LIGA_BRASIL } from '@/content';
import { AUTO_RENEWAL_SEASONS, CONDITION_MAX, STARTING_AGE } from '@/engine/balance/career';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { createAttributes } from '@/engine/domain/attributes';
import { fromUnits } from '@/engine/domain/money';
import { parseGameState } from '@/engine/domain/schema';
import { createInitialState } from '@/engine/domain/state';
import type { GameState, PlayedMatch } from '@/engine/domain/state';
import { createEnvelope } from '@/engine/save/envelope';
import { loadSave } from '@/engine/save/load';
import { seasonCalendar } from '@/engine/sim/season';
import { findRow } from '@/engine/sim/table';

import { finalTable, recordMatch, seasonRounds, seasonStats } from './playerSeason';
import { advanceSeason, archiveSeason } from './seasonRollover';

const SEED = 20_260_724;
const CLUB_ID = 'sao-luis-maranhense';
const WAGE = fromUnits(1020);
const ROUNDS = seasonRounds(LIGA_BRASIL);

function freshCareer(): GameState {
  return createInitialState({
    seed: SEED,
    name: 'Davi Máximo',
    position: 'FW',
    appearance: DEFAULT_APPEARANCE,
    createdAt: '2026-07-24T12:00:00.000Z',
    contract: {
      leagueId: LIGA_BRASIL.id,
      clubId: CLUB_ID,
      weeklyWage: WAGE,
      untilSeason: 3,
    },
    attributes: createAttributes(30),
  });
}

/** A career standing on the final round, with the season behind it. */
function endOfSeason(): GameState {
  return { ...freshCareer(), clock: { season: 1, week: ROUNDS } };
}

/** A match his club won 2-0, with him scoring both. */
function winIn(round: number, rating = 7.5): PlayedMatch {
  const calendar = seasonCalendar(LIGA_BRASIL, SEED, 1);
  const fixture = calendar.find(
    (candidate) =>
      candidate.round === round &&
      (candidate.homeClubId === CLUB_ID || candidate.awayClubId === CLUB_ID),
  );
  if (!fixture) throw new Error(`sem partida na rodada ${String(round)}`);

  const home = fixture.homeClubId === CLUB_ID;
  return {
    round,
    homeClubId: fixture.homeClubId,
    awayClubId: fixture.awayClubId,
    homeGoals: home ? 2 : 0,
    awayGoals: home ? 0 : 2,
    playerGoals: 2,
    playerAssists: 1,
    rating,
  };
}

/** A season in which he played every round and won the lot. */
function perfectSeason(): GameState {
  const rounds = Array.from({ length: ROUNDS }, (_, index) => index + 1);
  return rounds.reduce((state, round) => recordMatch(state, winIn(round)), endOfSeason());
}

describe('archiveSeason', () => {
  it('records his own numbers, not his club’s', () => {
    const state = perfectSeason();
    const record = archiveSeason(state, LIGA_BRASIL, BRASIL_NAMES);

    expect(record.appearances).toBe(ROUNDS);
    expect(record.goals).toBe(ROUNDS * 2);
    expect(record.assists).toBe(ROUNDS);
    expect(record.averageRating).toBe(7.5);
  });

  it('lifts a club that won everything to the top of the table', () => {
    const record = archiveSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES);
    expect(record.tablePosition).toBe(1);
  });

  it('files the position from the full season, not the part he played', () => {
    // He skipped the final round; the club still played it.
    const played = Array.from({ length: ROUNDS - 1 }, (_, index) => index + 1);
    const state = played.reduce((acc, round) => recordMatch(acc, winIn(round)), endOfSeason());

    const record = archiveSeason(state, LIGA_BRASIL, BRASIL_NAMES);
    const row = findRow(finalTable(state, LIGA_BRASIL, BRASIL_NAMES), CLUB_ID);

    expect(row?.played).toBe(ROUNDS);
    expect(record.tablePosition).toBe(row?.position);
    expect(record.appearances).toBe(ROUNDS - 1);
  });

  it('reads as an empty year when he never played', () => {
    const record = archiveSeason(endOfSeason(), LIGA_BRASIL, BRASIL_NAMES);

    expect(record.appearances).toBe(0);
    expect(record.goals).toBe(0);
    // Not 1.0: a season without appearances has no average to show.
    expect(record.averageRating).toBe(0);
  });

  it('keeps the club and league he played it for', () => {
    const record = archiveSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES);

    expect(record.season).toBe(1);
    expect(record.clubId).toBe(CLUB_ID);
    expect(record.leagueId).toBe(LIGA_BRASIL.id);
  });
});

describe('advanceSeason — the calendar', () => {
  it('opens the next season on week one', () => {
    const { state } = advanceSeason(endOfSeason(), LIGA_BRASIL, BRASIL_NAMES);
    expect(state.clock).toEqual({ season: 2, week: 1 });
  });

  it('refuses to run while the season is still being played', () => {
    const midSeason = { ...freshCareer(), clock: { season: 1, week: ROUNDS - 1 } };
    expect(() => advanceSeason(midSeason, LIGA_BRASIL, BRASIL_NAMES)).toThrow(RangeError);
  });

  it('does not mutate the state it was handed', () => {
    const before = perfectSeason();
    advanceSeason(before, LIGA_BRASIL, BRASIL_NAMES);

    expect(before.clock.season).toBe(1);
    expect(before.seasonMatches).toHaveLength(ROUNDS);
    expect(before.history).toEqual([]);
  });
});

describe('advanceSeason — the record', () => {
  it('files the season and empties the one just played', () => {
    const { state } = advanceSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES);

    expect(state.seasonMatches).toEqual([]);
    expect(state.history).toHaveLength(1);
    expect(state.history[0]?.goals).toBe(ROUNDS * 2);
  });

  it('keeps every season, oldest first', () => {
    const first = advanceSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES).state;
    const second = advanceSeason(
      { ...first, clock: { season: 2, week: ROUNDS } },
      LIGA_BRASIL,
      BRASIL_NAMES,
    ).state;

    expect(second.history.map((record) => record.season)).toEqual([1, 2]);
  });

  it('announces what it filed, so a summary screen never re-derives it', () => {
    const { events, state } = advanceSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES);
    const archived = events.find((event) => event.kind === 'season-archived');

    expect(archived).toBeDefined();
    if (archived?.kind === 'season-archived') {
      expect(archived.record).toEqual(state.history[0]);
    }
  });

  it('survives the season it describes being wiped', () => {
    const before = perfectSeason();
    const statsBefore = seasonStats(before);
    const { state } = advanceSeason(before, LIGA_BRASIL, BRASIL_NAMES);

    // The matches are gone and the totals are still right — the point of the
    // aggregate.
    expect(seasonStats(state)).toEqual({
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goals: 0,
      assists: 0,
      averageRating: 0,
      bestRating: null,
    });
    expect(state.history[0]?.goals).toBe(statsBefore.goals);
  });
});

describe('advanceSeason — the player', () => {
  it('has a birthday', () => {
    const { state, events } = advanceSeason(endOfSeason(), LIGA_BRASIL, BRASIL_NAMES);

    expect(state.player.age).toBe(STARTING_AGE + 1);
    expect(events).toContainEqual({ kind: 'birthday', age: STARTING_AGE + 1 });
  });

  it('reports for preseason rested', () => {
    const spent = {
      ...endOfSeason(),
      player: {
        ...endOfSeason().player,
        condition: { energy: 12, morale: 30, form: 40 },
      },
    };

    const { state } = advanceSeason(spent, LIGA_BRASIL, BRASIL_NAMES);

    expect(state.player.condition.energy).toBe(CONDITION_MAX);
    // Morale and form belong to other systems; a rollover does not touch them.
    expect(state.player.condition.morale).toBe(30);
    expect(state.player.condition.form).toBe(40);
  });

  it('leaves devotion exactly where it was', () => {
    const { state } = advanceSeason(endOfSeason(), LIGA_BRASIL, BRASIL_NAMES);
    expect(state.player.faith).toEqual(endOfSeason().player.faith);
  });
});

describe('advanceSeason — the money', () => {
  it('pays the final week, which advanceWeek could not', () => {
    const before = endOfSeason();
    const { state, events } = advanceSeason(before, LIGA_BRASIL, BRASIL_NAMES);

    expect(state.finances.balance - before.finances.balance).toBe(WAGE);
    expect(events).toContainEqual({ kind: 'wage-paid', amount: WAGE });
  });

  it('pays it on the deal he played the season under', () => {
    // Season 3 is the last of his contract: the wage is paid, then renewed.
    const lastSeason = { ...freshCareer(), clock: { season: 3, week: ROUNDS } };
    const { state, events } = advanceSeason(lastSeason, LIGA_BRASIL, BRASIL_NAMES);

    expect(events).toContainEqual({ kind: 'wage-paid', amount: WAGE });
    expect(state.contract.weeklyWage).toBe(WAGE);
  });
});

describe('advanceSeason — the contract', () => {
  it('leaves a deal with seasons left alone', () => {
    const { state, events } = advanceSeason(endOfSeason(), LIGA_BRASIL, BRASIL_NAMES);

    expect(state.contract).toEqual(freshCareer().contract);
    expect(events.some((event) => event.kind === 'contract-renewed')).toBe(false);
  });

  it('keeps him at the club when the deal runs out, rather than stranding him', () => {
    const lastSeason = { ...freshCareer(), clock: { season: 3, week: ROUNDS } };
    const { state, events } = advanceSeason(lastSeason, LIGA_BRASIL, BRASIL_NAMES);

    expect(state.contract.clubId).toBe(CLUB_ID);
    expect(state.contract.untilSeason).toBe(4 + AUTO_RENEWAL_SEASONS - 1);
    expect(events).toContainEqual({
      kind: 'contract-renewed',
      untilSeason: 4 + AUTO_RENEWAL_SEASONS - 1,
    });
  });

  it('never leaves the new season outside the contract', () => {
    let state = { ...freshCareer(), clock: { season: 3, week: ROUNDS } };

    for (let turn = 0; turn < 6; turn += 1) {
      state = advanceSeason(state, LIGA_BRASIL, BRASIL_NAMES).state;
      expect(state.clock.season).toBeLessThanOrEqual(state.contract.untilSeason);
      state = { ...state, clock: { ...state.clock, week: ROUNDS } };
    }
  });
});

describe('advanceSeason — what comes out is still a save', () => {
  it('produces a state the schema accepts', () => {
    const { state } = advanceSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES);
    expect(parseGameState(state).ok).toBe(true);
  });

  it('survives a save round trip with the history intact', () => {
    const { state } = advanceSeason(perfectSeason(), LIGA_BRASIL, BRASIL_NAMES);
    const result = loadSave(createEnvelope(state, '2026-07-24T12:00:00.000Z'));

    expect(result.ok, result.ok ? '' : JSON.stringify(result.error)).toBe(true);
    if (result.ok) expect(result.state.history).toEqual(state.history);
  });

  it('is deterministic — the same season turns the same way twice', () => {
    const before = perfectSeason();
    expect(advanceSeason(before, LIGA_BRASIL, BRASIL_NAMES)).toEqual(
      advanceSeason(before, LIGA_BRASIL, BRASIL_NAMES),
    );
  });
});
