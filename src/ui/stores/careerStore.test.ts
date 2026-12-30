// fake-indexeddb gives Dexie a real database in Node, so these tests exercise
// the actual persistence path rather than a mock of it.
import 'fake-indexeddb/auto';

import { beforeEach, describe, expect, it } from 'vitest';

import { BRASIL_NAMES, LIGA_BRASIL } from '@/content';
import { DEFAULT_APPEARANCE } from '@/engine/domain/appearance';
import { createAttributes } from '@/engine/domain/attributes';
import type { GameState } from '@/engine/domain/state';
import { STARTING_ATTRIBUTE } from '@/engine/balance/career';
import { SCHEMA_VERSION } from '@/engine/meta';
import { matchdayResult, prepareMatchday } from '@/engine/systems/matchday';
import { seasonRounds } from '@/engine/systems/playerSeason';
import { AUTO_SLOT, db } from '@/persistence/db';
import { readSave, writeSave } from '@/persistence/saves';

import { useCareerStore } from './careerStore';
import type { CareerDraft } from './careerStore';

const DRAFT: CareerDraft = {
  name: 'Davi Máximo',
  position: 'FW',
  appearance: DEFAULT_APPEARANCE,
  attributes: createAttributes(STARTING_ATTRIBUTE),
};

const NOW = new Date('2026-07-24T12:00:00.000Z');

const store = () => useCareerStore.getState();

beforeEach(async () => {
  await db.saves.clear();
  useCareerStore.setState({ status: 'loading', state: null, savedAt: null, error: null });
});

describe('load', () => {
  it('reports an empty slot rather than an error — a first run is not a failure', async () => {
    await store().load();
    expect(store().status).toBe('empty');
    expect(store().state).toBeNull();
  });

  it('picks up a career written by an earlier session', async () => {
    await store().create(DRAFT, NOW);
    const created = store().state;

    useCareerStore.setState({ status: 'loading', state: null, savedAt: null, error: null });
    await store().load();

    expect(store().status).toBe('ready');
    expect(store().state).toEqual(created);
  });

  it('surfaces a corrupt save instead of quietly starting over', async () => {
    await db.saves.put({
      id: AUTO_SLOT,
      envelope: { schemaVersion: 1, savedAt: NOW.toISOString(), state: { nonsense: true } },
    });

    await store().load();

    expect(store().status).toBe('error');
    expect(store().error?.kind).toBe('invalid-state');
    // The bad record is still there: recovering a career is the player's call.
    await expect(db.saves.get(AUTO_SLOT)).resolves.toBeDefined();
  });
});

describe('create', () => {
  it('writes the new career to the automatic slot straight away', async () => {
    await store().create(DRAFT, NOW);

    const persisted = await readSave(AUTO_SLOT);
    expect(persisted.ok).toBe(true);
    if (persisted.ok) expect(persisted.state).toEqual(store().state);
  });

  it('signs him to a club in the league the game ships with', async () => {
    await store().create(DRAFT, NOW);

    const contract = store().state?.contract;
    expect(contract?.leagueId).toBe(LIGA_BRASIL.id);
    expect(LIGA_BRASIL.clubs.map((club) => club.id)).toContain(contract?.clubId);
  });

  it('keeps the name, position and face the player chose', async () => {
    await store().create(DRAFT, NOW);

    const player = store().state?.player;
    expect(player?.name).toBe(DRAFT.name);
    expect(player?.position).toBe(DRAFT.position);
    expect(player?.appearance).toEqual(DEFAULT_APPEARANCE);
  });

  it('is reproducible — same name, same instant, same career', async () => {
    await store().create(DRAFT, NOW);
    const first = store().state;

    await db.saves.clear();
    await store().create(DRAFT, NOW);

    expect(store().state).toEqual(first);
  });

  it('gives careers created at different moments different seeds', async () => {
    await store().create(DRAFT, NOW);
    const first = store().state?.seed;

    await store().create(DRAFT, new Date('2026-07-24T12:00:01.000Z'));

    expect(store().state?.seed).not.toBe(first);
  });
});

describe('trainStrength', () => {
  it('writes the stronger, more tired man to the save', async () => {
    await store().create(DRAFT, NOW);
    await store().trainStrength();

    const persisted = await readSave(AUTO_SLOT);
    if (!persisted.ok) throw new Error('save missing');
    expect(persisted.state.player.attributes.physical).toBe(STARTING_ATTRIBUTE + 1);
    expect(persisted.state.player.condition.energy).toBeLessThan(100);
  });
});

describe('save', () => {
  it('persists what the engine produced, so a reload sees it', async () => {
    await store().create(DRAFT, NOW);
    const current = store().state;
    if (!current) throw new Error('career was not created');

    const advanced = { ...current, clock: { season: 1, week: 5 } };
    await store().save(advanced);

    const persisted = await readSave(AUTO_SLOT);
    expect(persisted.ok).toBe(true);
    if (persisted.ok) expect(persisted.state.clock.week).toBe(5);
  });
});

describe('the career’s three moves', () => {
  /** The store orchestrates; these tests check it wires the engine, not the rules. */
  async function career(): Promise<GameState> {
    await store().create(DRAFT, NOW);
    const current = store().state;
    if (!current) throw new Error('career was not created');
    return current;
  }

  it('records a match the player finished, and writes it through', async () => {
    const state = await career();
    const matchday = prepareMatchday(state, LIGA_BRASIL, BRASIL_NAMES);
    if (!matchday) throw new Error('no fixture to play');

    const played = matchdayResult(matchday, {
      playerGoalMinutes: [22, 71],
      assists: 1,
      rating: 8.3,
    });
    await store().playedMatch(played);

    expect(store().state?.seasonMatches).toEqual([played]);

    const persisted = await readSave(AUTO_SLOT);
    expect(persisted.ok).toBe(true);
    if (persisted.ok) expect(persisted.state.seasonMatches[0]?.playerGoals).toBe(2);
  });

  it('moves the week on and pays for it', async () => {
    const state = await career();
    await store().advanceWeek();

    expect(store().state?.clock.week).toBe(2);
    expect(store().state?.finances.balance).toBe(
      state.finances.balance + state.contract.weeklyWage,
    );
  });

  it('turns the season over, archiving what was played', async () => {
    const state = await career();
    await store().save({ ...state, clock: { season: 1, week: seasonRounds(LIGA_BRASIL) } });
    await store().endSeason();

    expect(store().state?.clock).toEqual({ season: 2, week: 1 });
    expect(store().state?.history).toHaveLength(1);
  });

  it('does nothing at all without a career loaded', async () => {
    await store().discard();

    await store().advanceWeek();
    await store().endSeason();

    expect(store().status).toBe('empty');
    expect(store().state).toBeNull();
  });
});

describe('discard', () => {
  it('empties the slot and returns to creation', async () => {
    await store().create(DRAFT, NOW);
    await store().discard();

    expect(store().status).toBe('empty');
    expect(store().state).toBeNull();
    await expect(db.saves.get(AUTO_SLOT)).resolves.toBeUndefined();
  });
});

describe('a save written by an older schema', () => {
  it('is rewritten at the current version, so the migration is paid once', async () => {
    await store().create(DRAFT, NOW);
    const current = store().state;
    if (!current) throw new Error('career was not created');

    // Downgrade the envelope in place: strip back to the v1 shape and claim
    // v1, which is what a real pre-migration record looks like from outside.
    const {
      player,
      contract: _contract,
      seasonMatches: _seasonMatches,
      history: _history,
      ...rest
    } = current;
    const { appearance: _appearance, condition, ...playerRest } = player;
    const { form: _form, ...conditionRest } = condition;
    await db.saves.put({
      id: AUTO_SLOT,
      envelope: {
        schemaVersion: 1,
        savedAt: NOW.toISOString(),
        state: { ...rest, player: { ...playerRest, condition: conditionRest } },
      },
    });

    await store().load();
    expect(store().status).toBe('ready');

    const record = await db.saves.get(AUTO_SLOT);
    expect(record?.envelope.schemaVersion).toBe(SCHEMA_VERSION);
  });
});

describe('writeSave from an unrelated slot', () => {
  it('does not leak into the automatic slot', async () => {
    await store().create(DRAFT, NOW);
    const current = store().state;
    if (!current) throw new Error('career was not created');

    await writeSave(current, 'manual-1', NOW.toISOString());
    await store().discard();

    await expect(db.saves.get('manual-1')).resolves.toBeDefined();
    await expect(db.saves.get(AUTO_SLOT)).resolves.toBeUndefined();
  });
});
