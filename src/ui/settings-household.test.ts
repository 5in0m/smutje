// Tests the household settings form: round trip, ids of new rows, weekday names, texts of findings (ADR-008).
import { describe, expect, it } from 'vitest';
import type { HouseholdSettings } from '../domain/contract/settings.ts';
import { defaultHealth, defaultPlanWeights } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import { de, fill } from './i18n/de.ts';
import {
  currencyOptions,
  emptyMeal,
  mealFieldErrors,
  NO_LIMIT,
  weekdayShortNames,
  fromHouseholdForm,
  householdFindingTexts,
  householdNumberErrors,
  weightFieldErrors,
  markSettingsNews,
  resetWeights,
  SHOWN_WEIGHTS,
  toHouseholdForm,
  weekdayNames,
} from './settings-household.ts';

const { meals, weekStart, soonDays, locations, householdPersons, scaling } = defaultSettings;
const settings: HouseholdSettings = {
  meals,
  weekStart,
  soonDays,
  locations,
  householdPersons,
  scaling,
  currency: 'EUR',
  openFoodFacts: false,
  weekView: 'today',
  leftoverDays: 3,
  frozenDays: 120,
  unknownRecipeMinutes: 45,
  planWeights: defaultPlanWeights,
  health: { ...defaultHealth, meatMax: 3 },
  tripDefaults: { time: '10:00', minutes: 60 },
  timeZone: 'Europe/Berlin',
  region: 'BY',
  occasionTypes: defaultSettings.occasionTypes,
};

describe('household form', () => {
  it('offers four currencies and keeps a stored other one', () => {
    expect(currencyOptions('EUR')).toEqual(['EUR', 'CHF', 'USD', 'GBP']);
    expect(currencyOptions('SEK')).toEqual(['EUR', 'CHF', 'USD', 'GBP', 'SEK']);
    expect(toHouseholdForm({ ...settings, currency: 'CHF' }).currency).toBe('CHF');
  });

  it('keeps the switch for Open Food Facts, off when an old server sends none', () => {
    expect(
      fromHouseholdForm(toHouseholdForm({ ...settings, openFoodFacts: true })).openFoodFacts,
    ).toBe(true);
    const old: HouseholdSettings = { ...settings };
    delete old.openFoodFacts;
    expect(toHouseholdForm(old).openFoodFacts).toBe(false);
  });

  it('keeps the defaults of a shopping trip, 10:00 and 60 when an old server sends none (T1)', () => {
    const form = toHouseholdForm({ ...settings, tripDefaults: { time: '09:30', minutes: 45 } });
    expect(fromHouseholdForm({ ...form, tripTime: '09:15:00' }).tripDefaults).toEqual({
      time: '09:15',
      minutes: 45,
    });
    const old: HouseholdSettings = { ...settings };
    delete old.tripDefaults;
    expect(toHouseholdForm(old)).toMatchObject({ tripTime: '10:00', tripMinutes: '60' });
  });

  it('keeps the time zone trimmed, Europe/Berlin when an old server sends none (T2)', () => {
    const form = toHouseholdForm({ ...settings, timeZone: 'Europe/Vienna' });
    expect(form.timeZone).toBe('Europe/Vienna');
    expect(fromHouseholdForm({ ...form, timeZone: ' UTC ' }).timeZone).toBe('UTC');
    const old: HouseholdSettings = { ...settings };
    delete old.timeZone;
    expect(toHouseholdForm(old).timeZone).toBe('Europe/Berlin');
  });

  it('names an unknown time zone in a sentence (T2)', () => {
    expect(
      householdFindingTexts(
        [{ level: 'error', path: 'timeZone', code: 'unknown-time-zone' }],
        settings,
      ),
    ).toEqual(['Diese Zeitzone kennt Smutje nicht.']);
  });

  it('keeps the days leftovers last, 3 when an old server sends none', () => {
    expect(fromHouseholdForm(toHouseholdForm({ ...settings, leftoverDays: 5 })).leftoverDays).toBe(
      5,
    );
    const old: HouseholdSettings = { ...settings };
    delete old.leftoverDays;
    expect(toHouseholdForm(old).leftoverDays).toBe('3');
  });

  it('keeps the week view, today when an old server sends none', () => {
    expect(
      fromHouseholdForm(toHouseholdForm({ ...settings, weekView: 'weekStart' })).weekView,
    ).toBe('weekStart');
    const old: HouseholdSettings = { ...settings };
    delete old.weekView;
    expect(toHouseholdForm(old).weekView).toBe('today');
  });

  it('keeps the days a prepared dish lasts in the freezer, 120 when an old server sends none', () => {
    expect(fromHouseholdForm(toHouseholdForm({ ...settings, frozenDays: 90 })).frozenDays).toBe(90);
    const old: HouseholdSettings = { ...settings };
    delete old.frozenDays;
    expect(toHouseholdForm(old).frozenDays).toBe('120');
  });

  it('gives back what it was made from', () => {
    expect(fromHouseholdForm(toHouseholdForm(settings))).toEqual(settings);
  });

  it('sends no federal state as null (T3)', () => {
    expect(fromHouseholdForm({ ...toHouseholdForm(settings), region: '' }).region).toBeNull();
  });

  it('keeps the id of a renamed row and makes ids for new rows', () => {
    const form = toHouseholdForm(settings);
    form.meals[0] = { ...emptyMeal(), id: 'fruehstueck', name: ' Zmorge ' };
    const row = (name: string) => ({ ...emptyMeal(), name });
    form.meals.push(row('Abend'), row('Abend'), row('?'));
    expect(fromHouseholdForm(form).meals.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: 'fruehstueck', name: 'Zmorge' },
      { id: 'mittag', name: 'Mittag' },
      { id: 'abend', name: 'Abend' },
      { id: 'abend-2', name: 'Abend' },
      { id: 'abend-3', name: 'Abend' },
      { id: 'mahlzeit', name: '?' },
    ]);
  });

  it('sends the times of a meal, an empty day as no limit, and all days empty as none', () => {
    const form = toHouseholdForm(settings);
    expect(form.meals[2]).toMatchObject({
      planned: true,
      from: '18:00',
      to: '19:00',
      latest: '19:00',
      cookMinutes: ['45', '45', '45', '45', '45', '90', '90'],
    });
    const abend = form.meals[2];
    if (abend === undefined) throw new Error('no meal');
    abend.cookMinutes[6] = '';
    abend.from = '18:30:00';
    const sent = fromHouseholdForm(form).meals[2];
    expect(sent?.cookMinutes).toEqual([45, 45, 45, 45, 45, 90, NO_LIMIT]);
    expect(sent?.from).toBe('18:30');
    if (sent === undefined) throw new Error('no meal sent');
    expect(toHouseholdForm({ ...settings, meals: [sent] }).meals[0]?.cookMinutes[6]).toBe('');
    abend.cookMinutes = ['', '', '', '', '', '', ''];
    abend.latest = '';
    expect(fromHouseholdForm(form).meals[2]).toEqual({
      id: 'abend',
      name: 'Abend',
      planned: true,
      from: '18:30',
      to: '19:00',
    });
  });

  it('keeps the minutes for recipes without time, 45 when an old server sends none', () => {
    const old: HouseholdSettings = { ...settings };
    delete old.unknownRecipeMinutes;
    expect(toHouseholdForm(old).unknownRecipeMinutes).toBe('45');
    const form = { ...toHouseholdForm(settings), unknownRecipeMinutes: '30' };
    expect(fromHouseholdForm(form).unknownRecipeMinutes).toBe(30);
  });

  it('keeps the weights, resets them to the defaults, takes the defaults from an old server', () => {
    const old: HouseholdSettings = { ...settings };
    delete old.planWeights;
    expect(fromHouseholdForm(toHouseholdForm(old)).planWeights).toEqual(defaultPlanWeights);
    const form = toHouseholdForm({
      ...settings,
      planWeights: { ...defaultPlanWeights, tooSoon: 50 },
    });
    expect(fromHouseholdForm(form).planWeights?.tooSoon).toBe(50);
    resetWeights(form);
    expect(fromHouseholdForm(form).planWeights).toEqual(defaultPlanWeights);
    expect(SHOWN_WEIGHTS.map(([key]) => key)).toContain('leftover'); // M4
    expect(SHOWN_WEIGHTS.map(([key]) => key)).toContain('replanExpires'); // M5
    expect(SHOWN_WEIGHTS.map(([key]) => key)).toContain('occasion');
  });

  it('rounds the factor to steps of 0.05', () => {
    const form = { ...toHouseholdForm(settings), extraPersonFactor: '0,8249999' };
    expect(fromHouseholdForm(form).scaling.extraPersonFactor).toBe(0.8);
  });
});

describe('numbers as typed (Q10)', () => {
  it('reads „1,5“, „1.5“ and „1.000“ the German way', () => {
    const form = { ...toHouseholdForm(settings), extraPersonFactor: '0,5', frozenDays: '1.000' };
    expect(fromHouseholdForm(form).scaling.extraPersonFactor).toBe(0.5);
    expect(fromHouseholdForm({ ...form, extraPersonFactor: '0.5' }).scaling.extraPersonFactor).toBe(
      0.5,
    );
    expect(fromHouseholdForm(form).frozenDays).toBe(1000);
  });

  it('shows stored decimals with a comma and gives no error for a valid form', () => {
    const form = toHouseholdForm({
      ...settings,
      scaling: { linearUpTo: 2, extraPersonFactor: 0.8 },
    });
    expect(form.extraPersonFactor).toBe('0,8');
    expect(householdNumberErrors(form)).toEqual({});
  });

  it('puts „Bitte eine Zahl eingeben.“ at every empty or invalid number, by path', () => {
    const form = toHouseholdForm(settings);
    form.soonDays = '';
    form.planWeights.tooSoon = 'viel';
    form.health.fishMax = ' ';
    const row = form.occasionTypes[1];
    if (row === undefined) throw new Error('no row');
    row.leadDays = '-';
    expect(householdNumberErrors(form)).toEqual({
      soonDays: de.findings.number,
      'planWeights.tooSoon': de.findings.number,
      'health.fishMax': de.findings.number,
      'occasionTypes.1.leadDays': de.findings.number,
    });
  });

  it('puts the finding of a weight at its field and names other fields in the list', () => {
    const findings = [
      {
        level: 'error' as const,
        path: 'planWeights.tooSoon',
        code: 'too_big',
        params: { limit: 100 },
      },
      { level: 'error' as const, path: 'health.meatMax', code: 'too_big', params: { limit: 14 } },
    ];
    expect(weightFieldErrors(findings)).toEqual({
      'planWeights.tooSoon': fill(de.findings.too_big, { limit: 100 }),
    });
    expect(householdFindingTexts(findings, settings)).toEqual([
      `${de.settings.healthMeatMax}: ${fill(de.findings.too_big, { limit: 14 })}`,
    ]);
  });
});

describe('weekdayNames', () => {
  it('names Monday to Sunday', () => {
    expect(weekdayNames().map((day) => day.label)).toEqual([
      'Montag',
      'Dienstag',
      'Mittwoch',
      'Donnerstag',
      'Freitag',
      'Samstag',
      'Sonntag',
    ]);
  });
});

describe('householdFindingTexts', () => {
  it('names a place in use by its name and gives other findings their text', () => {
    expect(
      householdFindingTexts(
        [
          {
            level: 'error',
            path: 'locations',
            code: 'location-in-use',
            params: { id: 'tiefkuehler', count: 2 },
          },
          { level: 'error', path: 'soonDays', code: 'too_big', params: { limit: 30 } },
        ],
        settings,
      ),
    ).toEqual([
      fill(de.settings.inUse, { name: 'Tiefkühler', count: 2 }),
      `${de.settings.soonDays}: ${fill(de.findings.too_big, { limit: 30 })}`,
    ]);
  });
});

describe('meal findings', () => {
  it('stand at the field, not in the list', () => {
    const findings = [
      { level: 'error' as const, path: 'meals.2.to', code: 'meal-window' },
      { level: 'error' as const, path: 'meals.0.latest', code: 'meal-latest' },
    ];
    expect(mealFieldErrors(findings)).toEqual({
      'meals.2.to': de.settings.error.mealWindow,
      'meals.0.latest': de.settings.error.mealLatest,
    });
    expect(householdFindingTexts(findings, settings)).toEqual([]);
  });

  it('names the weekdays short, Monday first', () => {
    expect(weekdayShortNames()).toEqual(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  });
});

describe('markSettingsNews', () => {
  it('marks recipes, pantry and plan once, leaves the rest', () => {
    const news = {
      recipes: { count: 1, ids: ['a'] },
      plan: { count: 0, ids: [] },
      shopping: { count: 0, ids: [] },
      pantry: { count: 0, ids: [] },
    };
    markSettingsNews(news, 'household');
    markSettingsNews(news, 'household');
    expect(news).toEqual({
      recipes: { count: 2, ids: ['a', 'household'] },
      plan: { count: 1, ids: ['household'] },
      shopping: { count: 0, ids: [] },
      pantry: { count: 1, ids: ['household'] },
    });
    expect(() => {
      markSettingsNews(undefined, 'household');
    }).not.toThrow();
  });
});
