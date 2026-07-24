import { describe, expect, it } from 'vitest';

import { BRASIL_NAMES, LIGA_BRASIL } from '@/content';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { createAttributes } from '@/engine/domain/attributes';
import { fromUnits } from '@/engine/domain/money';
import { parseGameState } from '@/engine/domain/schema';
import { createInitialState } from '@/engine/domain/state';
import type { GameState, PlayedMatch } from '@/engine/domain/state';
import { createEnvelope } from '@/engine/save/envelope';
import { loadSave } from '@/engine/save/load';
import { fixtureForClubInRound, opponentOf } from '@/engine/sim/calendar';
import { leagueClubIds, seasonCalendar, simulateSeason } from '@/engine/sim/season';
import { findRow } from '@/engine/sim/table';

import {
  nextFixture,
  recordMatch,
  seasonRounds,
  seasonStats,
  seasonTable,
} from './playerSeason';

const SEED = 20_260_724;
const CLUB_ID = 'sao-luis-maranhense';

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
      weeklyWage: fromUnits(1020),
      untilSeason: 3,
    },
    attributes: createAttributes(30),
  });
}

/** The result the world would have produced, so a test can override exactly it. */
function derivedResultFor(state: GameState, round: number) {
  const simulated = simulateSeason(LIGA_BRASIL, BRASIL_NAMES, state.seed, state.clock.season);
  const index = simulated.calendar.findIndex(
    (fixture) =>
      fixture.round === round &&
      (fixture.homeClubId === CLUB_ID || fixture.awayClubId === CLUB_ID),
  );
  const fixture = simulated.calendar[index];
  const result = simulated.results[index];
  if (!fixture || !result) throw new Error(`sem partida do clube na rodada ${String(round)}`);
  return { fixture, result };
}

/** A comfortable win for his club in a given round. */
function winIn(state: GameState, round: number, rating = 7.5): PlayedMatch {
  const { fixture } = derivedResultFor(state, round);
  const home = fixture.homeClubId === CLUB_ID;

  return {
    round,
    homeClubId: fixture.homeClubId,
    awayClubId: fixture.awayClubId,
    homeGoals: home ? 3 : 0,
    awayGoals: home ? 0 : 3,
    playerGoals: 2,
    playerAssists: 1,
    rating,
  };
}

describe('nextFixture', () => {
  it('gives the fixture of the week the clock is on', () => {
    const state = freshCareer();
    const fixture = nextFixture(state, LIGA_BRASIL);

    expect(fixture?.round).toBe(1);
  });

  it('agrees with the calendar the rest of the world is simulated from', () => {
    const state = { ...freshCareer(), clock: { season: 1, week: 9 } };

    const calendar = seasonCalendar(LIGA_BRASIL, state.seed, 1);
    const expected = fixtureForClubInRound(calendar, CLUB_ID, 9);
    const fixture = nextFixture(state, LIGA_BRASIL);

    expect(expected).toBeDefined();
    expect(fixture?.opponentClubId).toBe(opponentOf(expected!, CLUB_ID));
    expect(fixture?.isHome).toBe(expected!.homeClubId === CLUB_ID);
  });

  it('plays exactly as many home matches as away ones across the season', () => {
    const rounds = seasonRounds(LIGA_BRASIL);
    let home = 0;

    for (let week = 1; week <= rounds; week += 1) {
      const fixture = nextFixture({ ...freshCareer(), clock: { season: 1, week } }, LIGA_BRASIL);
      expect(fixture).toBeDefined();
      if (fixture?.isHome) home += 1;
    }

    expect(home).toBe(rounds / 2);
  });

  it('has nothing left once the season runs out of rounds', () => {
    const week = seasonRounds(LIGA_BRASIL) + 1;
    expect(nextFixture({ ...freshCareer(), clock: { season: 1, week } }, LIGA_BRASIL)).toBeUndefined();
  });

  it('is the same fixture every time it is asked — the season is derived, not drawn', () => {
    const state = { ...freshCareer(), clock: { season: 2, week: 12 } };
    expect(nextFixture(state, LIGA_BRASIL)).toEqual(nextFixture(state, LIGA_BRASIL));
  });
});

describe('seasonTable', () => {
  it('lists every club in the league before a ball is kicked', () => {
    const table = seasonTable(freshCareer(), LIGA_BRASIL, BRASIL_NAMES);

    expect(table).toHaveLength(LIGA_BRASIL.clubs.length);
    expect(table.every((row) => row.played === 0)).toBe(true);
  });

  it('counts a full round once the player has played his match in it', () => {
    const state = recordMatch(freshCareer(), winIn(freshCareer(), 1));
    const table = seasonTable(state, LIGA_BRASIL, BRASIL_NAMES);

    expect(table.every((row) => row.played === 1)).toBe(true);
  });

  it('leaves the current round out while the player has not played it', () => {
    const state = { ...freshCareer(), clock: { season: 1, week: 5 } };
    const table = seasonTable(state, LIGA_BRASIL, BRASIL_NAMES);

    // Weeks 1-4 are behind him; week 5 is still to be played by everyone.
    expect(table.every((row) => row.played === 4)).toBe(true);
  });

  it('uses his result, not the simulated one, for his own club', () => {
    const base = freshCareer();
    const played = winIn(base, 1);
    const state = recordMatch(base, played);

    const row = findRow(seasonTable(state, LIGA_BRASIL, BRASIL_NAMES), CLUB_ID);

    expect(row?.won).toBe(1);
    expect(row?.goalsFor).toBe(3);
    expect(row?.goalsAgainst).toBe(0);
  });

  it('gives his opponent the other side of that same result', () => {
    const base = freshCareer();
    const played = winIn(base, 1);
    const opponentId = played.homeClubId === CLUB_ID ? played.awayClubId : played.homeClubId;

    const row = findRow(
      seasonTable(recordMatch(base, played), LIGA_BRASIL, BRASIL_NAMES),
      opponentId,
    );

    expect(row?.lost).toBe(1);
    expect(row?.goalsAgainst).toBe(3);
  });

  it('never counts his match twice — the derived one is dropped', () => {
    const base = freshCareer();
    const state = recordMatch(base, winIn(base, 1));
    const table = seasonTable(state, LIGA_BRASIL, BRASIL_NAMES);

    expect(findRow(table, CLUB_ID)?.played).toBe(1);
  });

  it('leaves the rest of the league exactly as the world simulated it', () => {
    const base = freshCareer();
    const played = winIn(base, 1);
    const state = recordMatch(base, played);

    const simulated = simulateSeason(LIGA_BRASIL, BRASIL_NAMES, SEED, 1);
    const untouched = leagueClubIds(LIGA_BRASIL).find(
      (id) => id !== played.homeClubId && id !== played.awayClubId,
    );
    expect(untouched).toBeDefined();

    const firstRound = simulated.calendar
      .map((fixture, index) => ({ fixture, result: simulated.results[index] }))
      .filter((entry) => entry.fixture.round === 1)
      .find(
        (entry) =>
          entry.fixture.homeClubId === untouched || entry.fixture.awayClubId === untouched,
      );

    const row = findRow(seasonTable(state, LIGA_BRASIL, BRASIL_NAMES), untouched as string);
    const home = firstRound?.fixture.homeClubId === untouched;
    const scored = home ? firstRound?.result?.homeGoals : firstRound?.result?.awayGoals;

    expect(row?.goalsFor).toBe(scored);
  });

  it('adds up to one match per club per completed round', () => {
    const base = { ...freshCareer(), clock: { season: 1, week: 10 } };
    const state = recordMatch(base, winIn(base, 10));

    const table = seasonTable(state, LIGA_BRASIL, BRASIL_NAMES);
    const totalPlayed = table.reduce((sum, row) => sum + row.played, 0);

    expect(totalPlayed).toBe(LIGA_BRASIL.clubs.length * 10);
  });
});

describe('seasonStats', () => {
  it('reads as an empty season before anything is played', () => {
    expect(seasonStats(freshCareer())).toEqual({
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goals: 0,
      assists: 0,
      averageRating: 0,
      bestRating: null,
    });
  });

  it('sums goals and assists across the matches he played', () => {
    const base = freshCareer();
    const state = [1, 2, 3].reduce((acc, round) => recordMatch(acc, winIn(base, round)), base);

    const stats = seasonStats(state);
    expect(stats.played).toBe(3);
    expect(stats.goals).toBe(6);
    expect(stats.assists).toBe(3);
  });

  it('counts a win, a draw and a defeat from his club’s point of view', () => {
    const base = freshCareer();

    const scoreline = (round: number, scored: number, conceded: number): PlayedMatch => {
      const { fixture } = derivedResultFor(base, round);
      // The venue changes from round to round: which side of the scoreline is
      // his has to be read per fixture, never assumed.
      const home = fixture.homeClubId === CLUB_ID;

      return {
        ...winIn(base, round),
        round,
        homeClubId: fixture.homeClubId,
        awayClubId: fixture.awayClubId,
        homeGoals: home ? scored : conceded,
        awayGoals: home ? conceded : scored,
      };
    };

    const state = [scoreline(1, 2, 0), scoreline(2, 1, 1), scoreline(3, 0, 4)].reduce(
      (acc, match) => recordMatch(acc, match),
      base,
    );

    const stats = seasonStats(state);
    expect([stats.won, stats.drawn, stats.lost]).toEqual([1, 1, 1]);
  });

  it('averages the ratings to the precision a rating is shown at', () => {
    const base = freshCareer();
    const state = [
      winIn(base, 1, 7.4),
      winIn(base, 2, 6.1),
      winIn(base, 3, 8.2),
    ].reduce((acc, match) => recordMatch(acc, match), base);

    // 21.7 / 3 = 7.2333…, shown as 7.2.
    expect(seasonStats(state).averageRating).toBe(7.2);
    expect(seasonStats(state).bestRating).toBe(8.2);
  });
});

describe('recordMatch', () => {
  it('keeps the season ordered by round however the matches arrive', () => {
    const base = freshCareer();
    const state = [3, 1, 2].reduce((acc, round) => recordMatch(acc, winIn(base, round)), base);

    expect(state.seasonMatches.map((match) => match.round)).toEqual([1, 2, 3]);
  });

  it('replaces a round instead of appending it twice', () => {
    const base = freshCareer();
    const once = recordMatch(base, winIn(base, 4, 6.0));
    const again = recordMatch(once, winIn(base, 4, 9.0));

    expect(again.seasonMatches).toHaveLength(1);
    expect(again.seasonMatches[0]?.rating).toBe(9);
  });

  it('does not mutate the state handed to it', () => {
    const base = freshCareer();
    recordMatch(base, winIn(base, 1));

    expect(base.seasonMatches).toEqual([]);
  });

  it('refuses a match his club did not play', () => {
    const base = freshCareer();
    const alien = { ...winIn(base, 1), homeClubId: 'a-fc', awayClubId: 'b-fc' };

    expect(() => recordMatch(base, alien)).toThrow(RangeError);
  });

  it('produces a state the save schema still accepts', () => {
    const base = freshCareer();
    const state = recordMatch(base, winIn(base, 1));

    expect(parseGameState(state).ok).toBe(true);
  });

  it('survives a save round trip with the match intact', () => {
    const base = freshCareer();
    const state = recordMatch(base, winIn(base, 1));

    const result = loadSave(createEnvelope(state, '2026-07-24T12:00:00.000Z'));

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.seasonMatches).toEqual(state.seasonMatches);
  });
});
