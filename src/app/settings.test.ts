// Tests changing the household settings: other fields kept, first save, places in use, conflict, not undoable (ADR-008, ADR-032).
import { beforeEach, describe, expect, it } from 'vitest';
import type { HouseholdSettings } from '../domain/contract/settings.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPantryItem } from './pantry.ts';
import {
  getHouseholdSettings,
  getIgnoredTerms,
  getSettings,
  SETTINGS_ID,
  setIgnoredTerms,
  updateHouseholdSettings,
} from './settings.ts';
import { NOT_UNDOABLE, undoTx } from './undo.ts';

const ITEM_ID = '00000000-0000-4000-8000-000000000001';
const ENTRY_ID = '00000000-0000-4000-8000-000000000002';
const { aiMonthlyBudgetEur, aiPlanning, ...household } = defaultSettings;

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  ctx = { by: 'admin', now: '2026-11-22T10:00:00.000Z', newId: () => ITEM_ID };
});

function save(settings: HouseholdSettings, version: number | null) {
  return updateHouseholdSettings(store, ctx, { settings, version });
}

describe('getHouseholdSettings', () => {
  it('gives the defaults with version null before the first save', () => {
    expect(getHouseholdSettings(store)).toEqual({ settings: household, version: null });
  });
});

describe('updateHouseholdSettings', () => {
  it('saves frozenDays and defaults to 120 (J4)', () => {
    expect(getHouseholdSettings(store).settings.frozenDays).toBe(120);
    const saved = updateHouseholdSettings(store, ctx, {
      version: null,
      settings: { ...getHouseholdSettings(store).settings, frozenDays: 90 },
    });
    expect(saved.ok).toBe(true);
    expect(getHouseholdSettings(store).settings.frozenDays).toBe(90);
  });

  it('saves weekView and keeps the stored one when a save sends none (W2)', () => {
    expect(getHouseholdSettings(store).settings.weekView).toBe('today');
    const first = updateHouseholdSettings(store, ctx, {
      version: null,
      settings: { ...getHouseholdSettings(store).settings, weekView: 'weekStart' },
    });
    expect(first.ok).toBe(true);
    const without = { ...getHouseholdSettings(store).settings };
    delete without.weekView;
    const second = updateHouseholdSettings(store, ctx, {
      version: getHouseholdSettings(store).version,
      settings: without,
    });
    expect(second.ok).toBe(true);
    expect(getHouseholdSettings(store).settings.weekView).toBe('weekStart');
  });

  it('creates the document on the first save with version null', () => {
    const result = save({ ...household, householdPersons: 3 }, null);
    expect(result).toMatchObject({ ok: true, value: { version: 1 } });
    expect(getHouseholdSettings(store)).toEqual({
      settings: { ...household, householdPersons: 3 },
      version: 1,
    });
    expect(getSettings(store).aiMonthlyBudgetEur).toBe(aiMonthlyBudgetEur);
    expect(getSettings(store).aiPlanning).toBe(aiPlanning);
  });

  it('saves the currency, and a request without it keeps the stored one', () => {
    expect(save({ ...household, currency: 'CHF' }, null).ok).toBe(true);
    const withoutCurrency: Partial<HouseholdSettings> = { ...household };
    delete withoutCurrency.currency;
    expect(save(withoutCurrency as HouseholdSettings, 1).ok).toBe(true);
    expect(getSettings(store).currency).toBe('CHF');
  });

  it('saves a known time zone and refuses an unknown one with unknown-time-zone', () => {
    expect(save({ ...household, timeZone: 'America/New_York' }, null).ok).toBe(true);
    expect(getSettings(store).timeZone).toBe('America/New_York');
    expect(save({ ...household, timeZone: 'UTC' }, 1).ok).toBe(true);
    expect(save({ ...household, timeZone: 'Mars/Olympus' }, 2)).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'timeZone', code: 'unknown-time-zone' }],
    });
  });

  it('sets and removes the federal state (T3)', () => {
    expect(save({ ...household, region: 'BY' }, null).ok).toBe(true);
    expect(getSettings(store).region).toBe('BY');
    expect(save({ ...household, region: null }, 1).ok).toBe(true);
    expect(getSettings(store).region).toBeUndefined();
  });

  it('changes kinds of occasions but refuses to remove the required ones (T3)', () => {
    const types = getSettings(store).occasionTypes;
    const renamed = types.map((t) => (t.id === 'feiertag' ? { ...t, name: 'Freier Tag' } : t));
    expect(
      save({ ...household, occasionTypes: renamed.filter((t) => t.id !== 'feier') }, null).ok,
    ).toBe(true);
    expect(getSettings(store).occasionTypes.map((t) => t.id)).not.toContain('feier');
    expect(
      save({ ...household, occasionTypes: types.filter((t) => t.id !== 'geburtstag') }, 1),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        {
          level: 'error',
          path: 'occasionTypes',
          code: 'type-required',
          params: { id: 'geburtstag' },
        },
      ],
    });
  });

  it('saves meal times and unknownRecipeMinutes', () => {
    const meals = household.meals.map((meal) =>
      meal.id === 'mittag' ? { ...meal, planned: true, from: '12:00', to: '12:45' } : meal,
    );
    expect(save({ ...household, meals, unknownRecipeMinutes: 30 }, null).ok).toBe(true);
    const stored = getSettings(store);
    expect(stored.meals[1]).toEqual({
      id: 'mittag',
      name: 'Mittag',
      planned: true,
      from: '12:00',
      to: '12:45',
      latest: '13:00',
    });
    expect(stored.unknownRecipeMinutes).toBe(30);
  });

  it('reports a meal window that ends before it starts at the field', () => {
    const meals = household.meals.map((meal) =>
      meal.id === 'abend' ? { ...meal, from: '19:00', to: '18:00' } : meal,
    );
    const result = save({ ...household, meals }, null);
    expect(!result.ok && result.reason === 'invalid' && result.findings).toContainEqual(
      expect.objectContaining({ path: 'meals.2.to', code: 'meal-window' }),
    );
  });

  it('keeps the AI budget when the persons change', () => {
    store.write({ command: 'settings.ai-budget', by: 'admin', at: ctx.now }, [
      {
        type: 'put',
        kind: 'settings',
        id: SETTINGS_ID,
        expectedVersion: null,
        data: { ...defaultSettings, aiMonthlyBudgetEur: 12 },
      },
    ]);
    expect(save({ ...household, householdPersons: 4 }, 1).ok).toBe(true);
    expect(getSettings(store)).toMatchObject({ householdPersons: 4, aiMonthlyBudgetEur: 12 });
  });

  it('refuses a removed storage place that is still in use and writes nothing', () => {
    createPantryItem(store, ctx, { name: 'Erbsen', locationId: 'tiefkuehler', staple: false });
    const locations = household.locations.filter((place) => place.id !== 'tiefkuehler');
    const result = save({ ...household, locations }, null);
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        {
          level: 'error',
          path: 'locations',
          code: 'location-in-use',
          params: { id: 'tiefkuehler', count: 1 },
        },
      ],
    });
    expect(store.get('settings', SETTINGS_ID)).toBeUndefined();
  });

  it('refuses a removed meal that is still planned', () => {
    store.write({ command: 'test', by: 'admin', at: ctx.now }, [
      {
        type: 'put',
        kind: 'plan-entry',
        id: ENTRY_ID,
        expectedVersion: null,
        data: {
          id: ENTRY_ID,
          date: '2026-11-23',
          mealId: 'mittag',
          text: 'Suppe',
          persons: 2,
          cooked: false,
        },
      },
    ]);
    const meals = household.meals.filter((meal) => meal.id !== 'mittag');
    const result = save({ ...household, meals }, null);
    expect(result).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ code: 'meal-in-use', params: { id: 'mittag', count: 1 } }],
    });
  });

  it('allows removing a place nobody uses', () => {
    const locations = household.locations.filter((place) => place.id !== 'tiefkuehler');
    expect(save({ ...household, locations }, null).ok).toBe(true);
  });

  it('reports schema findings with their paths', () => {
    const result = save({ ...household, householdPersons: 0 }, null);
    expect(result).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'householdPersons', code: 'too_small_number' }],
    });
  });

  it('refuses the AI budget as a field', () => {
    const result = updateHouseholdSettings(store, ctx, {
      settings: { ...household, aiMonthlyBudgetEur: 50 },
      version: null,
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('gives a conflict on a wrong version', () => {
    expect(save(household, null).ok).toBe(true);
    expect(save({ ...household, soonDays: 5 }, null)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 1,
    });
    expect(save({ ...household, soonDays: 5 }, 7)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 1,
    });
  });

  it('cannot be undone', () => {
    expect(NOT_UNDOABLE).toContain('settings.update');
  });
});

describe('ignored terms', () => {
  it('normalizes, drops empty and duplicate entries and sorts', () => {
    expect(getIgnoredTerms(store)).toEqual({ terms: [], version: null });
    const done = setIgnoredTerms(store, ctx, {
      terms: [' Wasser', 'wasser', '', 'Salz'],
      version: null,
    });
    expect(done.ok && done.value.version).toBe(1);
    expect(getIgnoredTerms(store)).toEqual({ terms: ['salz', 'wasser'], version: 1 });
  });

  it('refuses 201 entries', () => {
    const terms = Array.from(
      { length: 201 },
      (_, i) =>
        `begriff ${i.toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[Number(d)] ?? 'q')}`,
    );
    const result = setIgnoredTerms(store, ctx, { terms, version: null });
    expect(result.ok).toBe(false);
    expect(getIgnoredTerms(store).terms).toEqual([]);
  });

  it('conflicts on a wrong version, is undone, and survives a household change', () => {
    const done = setIgnoredTerms(store, ctx, { terms: ['wasser'], version: null });
    if (!done.ok) throw new Error('set failed');
    expect(setIgnoredTerms(store, ctx, { terms: [], version: 5 }).ok).toBe(false);
    expect(save({ ...household, soonDays: 5 }, 1).ok).toBe(true);
    expect(getIgnoredTerms(store).terms).toEqual(['wasser']);
    expect(NOT_UNDOABLE).not.toContain('settings.ignored-terms');
    const first = setIgnoredTerms(store, ctx, { terms: ['salz'], version: 2 });
    if (!first.ok) throw new Error('set failed');
    expect(undoTx(store, ctx, first.value.tx).ok).toBe(true);
    expect(getIgnoredTerms(store).terms).toEqual(['wasser']);
  });
});
