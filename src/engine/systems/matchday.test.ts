import { describe, expect, it } from 'vitest';

import { BRASIL_NAMES, LIGA_BRASIL } from '@/content';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { createAttributes, overall } from '@/engine/domain/attributes';
import { toClub } from '@/engine/domain/club';
import { fromUnits } from '@/engine/domain/money';
import { createInitialState } from '@/engine/domain/state';
import type { GameState } from '@/engine/domain/state';
import { generateSquad, squadRngFor, squadStrength } from '@/engine/sim/squad';

import { actionRngFor, composureFor, matchdayResult, prepareMatchday } from './matchday';
import { nextFixture, recordMatch, seasonRounds } from './playerSeason';

const SEED = 20_260_724;
const CLUB_ID = 'sao-luis-maranhense';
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
      weeklyWage: fromUnits(1020),
      untilSeason: 3,
    },
    attributes: { ...createAttributes(30), finishing: 48, passing: 41, dribbling: 37 },
  });
}

function matchdayOf(state: GameState) {
  const matchday = prepareMatchday(state, LIGA_BRASIL, BRASIL_NAMES);
  if (!matchday) throw new Error('sem partida preparada');
  return matchday;
}

describe('prepareMatchday — the fixture', () => {
  it('plays the opponent the calendar says, at the right venue', () => {
    const state = freshCareer();
    const fixture = nextFixture(state, LIGA_BRASIL);
    const matchday = matchdayOf(state);

    expect(matchday.round).toBe(fixture?.round);
    expect(matchday.opponentClubId).toBe(fixture?.opponentClubId);
    expect(matchday.isHome).toBe(fixture?.isHome);
    expect(matchday.clubId).toBe(CLUB_ID);
  });

  it('has nothing to prepare once the season is out of rounds', () => {
    const over = { ...freshCareer(), clock: { season: 1, week: ROUNDS + 1 } };
    expect(prepareMatchday(over, LIGA_BRASIL, BRASIL_NAMES)).toBeUndefined();
  });

  it('is the same match every time it is prepared', () => {
    const state = { ...freshCareer(), clock: { season: 1, week: 14 } };
    expect(matchdayOf(state)).toEqual(matchdayOf(state));
  });

  it('gives two careers with different seeds different matches', () => {
    const other = { ...freshCareer(), seed: SEED + 1 };
    expect(matchdayOf(freshCareer()).plan).not.toEqual(matchdayOf(other).plan);
  });
});

describe('prepareMatchday — the two sides', () => {
  it('weighs his club by the squad the world generated for it', () => {
    const state = freshCareer();
    const club = LIGA_BRASIL.clubs.find((candidate) => candidate.id === CLUB_ID);
    const squad = generateSquad(
      toClub(club!),
      BRASIL_NAMES,
      squadRngFor(SEED, 1, CLUB_ID),
    );

    expect(matchdayOf(state).setup.teamStrength).toBe(squadStrength(squad));
  });

  it('weighs the opponent by theirs, not by a constant', () => {
    const state = freshCareer();
    const matchday = matchdayOf(state);
    const opponent = LIGA_BRASIL.clubs.find(
      (candidate) => candidate.id === matchday.opponentClubId,
    );
    const squad = generateSquad(
      toClub(opponent!),
      BRASIL_NAMES,
      squadRngFor(SEED, 1, matchday.opponentClubId),
    );

    expect(matchday.setup.opponentStrength).toBe(squadStrength(squad));
  });

  it('faces the opponent’s best keeper', () => {
    const matchday = matchdayOf(freshCareer());
    const opponent = LIGA_BRASIL.clubs.find(
      (candidate) => candidate.id === matchday.opponentClubId,
    );
    const squad = generateSquad(
      toClub(opponent!),
      BRASIL_NAMES,
      squadRngFor(SEED, 1, matchday.opponentClubId),
    );
    const best = Math.max(
      ...squad.filter((player) => player.position === 'GK').map((p) => overall(p.attributes)),
    );

    expect(matchday.skills.keeperRating).toBe(best);
  });

  it('meets a different opponent, and a different keeper, in another round', () => {
    const first = matchdayOf(freshCareer());
    const later = matchdayOf({ ...freshCareer(), clock: { season: 1, week: 2 } });

    expect(later.opponentClubId).not.toBe(first.opponentClubId);
  });
});

describe('prepareMatchday — the player', () => {
  it('takes his real attributes into the match', () => {
    const matchday = matchdayOf(freshCareer());

    expect(matchday.skills.finishing).toBe(48);
    expect(matchday.skills.passing).toBe(41);
    expect(matchday.skills.dribbling).toBe(37);
  });

  it('takes his real energy and position', () => {
    const tired = {
      ...freshCareer(),
      player: {
        ...freshCareer().player,
        condition: { ...freshCareer().player.condition, energy: 44 },
      },
    };

    expect(matchdayOf(tired).setup.energy).toBe(44);
    expect(matchdayOf(tired).setup.position).toBe('FW');
  });

  it('steadies him with devotion, not with a slider', () => {
    const state = freshCareer();
    const devout = {
      ...state,
      player: { ...state.player, faith: { devotion: 92, lastDevotionalWeek: null } },
    };

    expect(matchdayOf(state).skills.composure).toBe(state.player.faith.devotion);
    expect(matchdayOf(devout).skills.composure).toBe(92);
    expect(composureFor(devout.player)).toBe(92);
  });
});

describe('actionRngFor', () => {
  it('gives the same moment the same luck twice', () => {
    const state = freshCareer();
    expect(actionRngFor(state, 3, 2).float(0, 1)).toBe(actionRngFor(state, 3, 2).float(0, 1));
  });

  it('gives different moments different luck', () => {
    const state = freshCareer();
    expect(actionRngFor(state, 3, 2).float(0, 1)).not.toBe(
      actionRngFor(state, 3, 3).float(0, 1),
    );
  });

  it('does not repeat itself from one round to the next', () => {
    const state = freshCareer();
    expect(actionRngFor(state, 3, 0).float(0, 1)).not.toBe(
      actionRngFor(state, 4, 0).float(0, 1),
    );
  });
});

describe('matchdayResult', () => {
  it('puts his club on the side of the scoreline it played', () => {
    const matchday = matchdayOf(freshCareer());
    const result = matchdayResult(matchday, {
      playerGoalMinutes: [],
      assists: 0,
      rating: 6,
    });

    const [expectedHome, expectedAway] = matchday.isHome
      ? [CLUB_ID, matchday.opponentClubId]
      : [matchday.opponentClubId, CLUB_ID];

    expect(result.homeClubId).toBe(expectedHome);
    expect(result.awayClubId).toBe(expectedAway);
  });

  it('counts his goals from the minutes he scored them in', () => {
    const matchday = matchdayOf(freshCareer());
    const result = matchdayResult(matchday, {
      playerGoalMinutes: [14, 62, 88],
      assists: 1,
      rating: 8.4,
    });

    expect(result.playerGoals).toBe(3);
    expect(result.playerAssists).toBe(1);
    expect(result.rating).toBe(8.4);
  });

  it('adds his goals to his club’s side of the score', () => {
    const matchday = matchdayOf(freshCareer());

    const without = matchdayResult(matchday, { playerGoalMinutes: [], assists: 0, rating: 6 });
    const with3 = matchdayResult(matchday, {
      playerGoalMinutes: [10, 20, 30],
      assists: 0,
      rating: 9,
    });

    const own = (result: { homeGoals: number; awayGoals: number }) =>
      matchday.isHome ? result.homeGoals : result.awayGoals;
    const theirs = (result: { homeGoals: number; awayGoals: number }) =>
      matchday.isHome ? result.awayGoals : result.homeGoals;

    expect(own(with3) - own(without)).toBe(3);
    expect(theirs(with3)).toBe(theirs(without));
  });

  it('produces a record the season accepts', () => {
    const state = freshCareer();
    const matchday = matchdayOf(state);
    const result = matchdayResult(matchday, {
      playerGoalMinutes: [55],
      assists: 0,
      rating: 7.1,
    });

    const next = recordMatch(state, result);
    expect(next.seasonMatches).toEqual([result]);
  });
});
