// Tests the editor fields: per person on load and save, steps, tags, numbers, findings (ADR-010).
import { describe, expect, it } from 'vitest';
import type { Recipe } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import {
  fieldOf,
  findingsByField,
  fromForm,
  previewFoods,
  splitSteps,
  splitTags,
  toForm,
} from './recipe-form.ts';

const lentils: Recipe = {
  id: '00000000-0000-4000-8000-000000000001',
  status: 'review',
  title: 'Linsensuppe',
  basis: { kind: 'person' },
  sourceServings: 4,
  ingredients: [
    { amount: 50, unit: 'g', name: 'Linsen' },
    { amount: 0.5, name: 'Möhren', note: 'gewürfelt', group: 'Für die Einlage' },
  ],
  steps: ['Kochen.', 'Würzen.'],
  prepMinutes: 10,
  tags: ['Suppe', 'schnell'],
  notes: 'Zeile 1\nZeile 2',
  source: { kind: 'pdf', key: 'erfunden' },
  reviewNotes: [{ path: 'title', code: 'uncertain' }],
};

describe('toForm', () => {
  it('shows a per-person recipe for its persons, unrounded', () => {
    const form = toForm(lentils, 2);
    expect(form.persons).toBe('4');
    expect(form.ingredients).toBe('200 g Linsen\n\nFür die Einlage:\n2 Möhren, gewürfelt');
    expect(form.steps).toBe('Kochen.\n\nWürzen.');
    expect(form.prep).toBe('10');
    expect(form.cook).toBe('');
    expect(form.tags).toBe('Suppe, schnell');
  });

  it('starts a new recipe with the household persons', () => {
    const form = toForm(undefined, 2);
    expect(form).toMatchObject({ persons: '2', basisKind: 'person', title: '', ingredients: '' });
  });

  it('starts with the spices as basics, and shows a recipe that turned them off (M9)', () => {
    expect(toForm(undefined, 2).spicesBasic).toBe(true);
    expect(toForm({ ...lentils, spicesBasic: false }, 2).spicesBasic).toBe(false);
  });

  it('keeps fixed amounts as they are', () => {
    const cookies: Recipe = {
      ...lentils,
      basis: { kind: 'fixed', amount: 1.5, unit: 'Bleche' },
      ingredients: [{ amount: 250, unit: 'g', name: 'Haferflocken' }],
    };
    const form = toForm(cookies, 2);
    expect(form).toMatchObject({ basisKind: 'fixed', fixedAmount: '1,5', fixedUnit: 'Bleche' });
    expect(form.ingredients).toBe('250 g Haferflocken');
  });
});

describe('fromForm', () => {
  it('divides by the persons and keeps source and notes of the stored recipe', () => {
    const result = fromForm({ ...toForm(lentils, 2), persons: '2' }, lentils);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft).toEqual({
      title: 'Linsensuppe',
      basis: { kind: 'person' },
      sourceServings: 2,
      ingredients: [
        { amount: 100, unit: 'g', name: 'Linsen' },
        { amount: 1, name: 'Möhren', note: 'gewürfelt', group: 'Für die Einlage' },
      ],
      steps: ['Kochen.', 'Würzen.'],
      prepMinutes: 10,
      tags: ['Suppe', 'schnell'],
      notes: 'Zeile 1\nZeile 2',
      source: { kind: 'pdf', key: 'erfunden' },
      reviewNotes: [{ path: 'title', code: 'uncertain' }],
    });
  });

  it('reads back what it shows', () => {
    const result = fromForm(toForm(lentils, 2), lentils);
    expect(result.ok && result.draft['ingredients']).toEqual(lentils.ingredients);
  });

  it('builds a new fixed-size recipe from the editor', () => {
    const form = {
      ...toForm(undefined, 2),
      title: 'Kuchen',
      basisKind: 'fixed' as const,
      fixedAmount: '1',
      fixedUnit: 'Springform (26 cm)',
      ingredients: '200 g Mehl',
      total: '60',
      notes: '  ',
    };
    const result = fromForm(form, undefined);
    expect(result.ok && result.draft).toEqual({
      title: 'Kuchen',
      basis: { kind: 'fixed', amount: 1, unit: 'Springform (26 cm)' },
      ingredients: [{ amount: 200, unit: 'g', name: 'Mehl' }],
      steps: [],
      totalMinutes: 60,
      tags: [],
      source: { kind: 'editor' },
      reviewNotes: [],
    });
  });

  it('reads a typed time as a number', () => {
    const result = fromForm({ ...toForm(undefined, 2), prep: '90' }, undefined);
    expect(result.ok && result.draft['prepMinutes']).toBe(90);
  });

  it.each(['0', '101', '2,5', ''])('refuses %j persons', (persons) => {
    expect(fromForm({ ...toForm(undefined, 2), persons }, undefined)).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'sourceServings', code: 'persons-range' }],
    });
  });

  it.each(['-5', '2,5', '10001', 'zehn'])('refuses the time %j on the device (Q3)', (prep) => {
    const result = fromForm({ ...toForm(undefined, 2), prep }, undefined);
    expect(result).toEqual({
      ok: false,
      findings: [
        { level: 'error', path: 'prepMinutes', code: 'minutes-range', params: { max: 10000 } },
      ],
    });
    expect(findingsByField(result.ok ? [] : result.findings)['prep']).toBe(
      'Bitte eine ganze Zahl von 0 bis 10000 eingeben.',
    );
  });

  it('shows persons out of range with the sentence of the plan dialog', () => {
    const result = fromForm({ ...toForm(undefined, 2), persons: '0' }, undefined);
    expect(findingsByField(result.ok ? [] : result.findings)['persons']).toBe(
      de.plan.personsInvalid,
    );
  });
});

it('splits steps at empty lines and tags at commas', () => {
  expect(splitSteps('Eins\nweiter\n\n  \nZwei\r\n\r\nDrei\n')).toEqual([
    'Eins\nweiter',
    'Zwei',
    'Drei',
  ]);
  expect(splitTags(' Suppe,, schnell ,')).toEqual(['Suppe', 'schnell']);
});

describe('spices in the editor (M9)', () => {
  it('writes spicesBasic: false only for an unticked box', () => {
    const off = fromForm({ ...toForm(lentils, 2), spicesBasic: false }, lentils);
    expect(off.ok && off.draft['spicesBasic']).toBe(false);
    const on = fromForm({ ...toForm(lentils, 2), spicesBasic: true }, lentils);
    expect(on.ok && 'spicesBasic' in on.draft).toBe(false);
  });
});

describe('cooking notes in the editor (N1)', () => {
  const noted: Recipe = {
    ...lentils,
    stepNotes: [{ step: 1, text: 'Bei uns länger' }],
    kitchenNotes: 'Mehr Salz.',
  };

  it('keeps the notes when steps are reordered or removed', () => {
    const form = { ...toForm(noted, 4), steps: 'Würzen.\n\nKochen.' };
    const built = fromForm(form, noted);
    expect(built.ok && built.draft).toMatchObject({
      stepNotes: [{ step: 0, text: 'Bei uns länger' }],
      kitchenNotes: 'Mehr Salz.',
    });
    const shorter = fromForm({ ...toForm(noted, 4), steps: 'Kochen.' }, noted);
    expect(shorter.ok && shorter.draft).toMatchObject({
      kitchenNotes: 'Mehr Salz.\nSchritt 2: Bei uns länger',
    });
  });
});

describe('findings', () => {
  it.each([
    ['title', 'title'],
    ['ingredients.3.amount', 'ingredients'],
    ['basis.unit', 'fixedUnit'],
    ['basis.amount', 'fixedAmount'],
    ['sourceServings', 'persons'],
    ['totalMinutes', 'total'],
    ['', 'general'],
    ['source.url', 'general'],
  ])('%s belongs to %s', (path, field) => {
    expect(fieldOf(path)).toBe(field);
  });

  it('puts the texts at their fields', () => {
    expect(
      findingsByField([
        { level: 'error', path: 'title', code: 'too_big', params: { limit: 200 } },
        { level: 'error', path: 'tags', code: 'duplicate-tag' },
        { level: 'error', path: 'ingredients.0.amount', code: 'unknown-code' },
        { level: 'error', path: 'ingredients.1.amount', code: 'unknown-code' },
      ]),
    ).toEqual({
      title: 'Zu lang oder zu groß (höchstens 200).',
      tags: de.findings['duplicate-tag'],
      ingredients: de.findings.other,
    });
  });
});

describe('foods in the editor (F4)', () => {
  const foods = [
    { id: 'walnussoel', name: 'Walnussöl' },
    { id: 'moehre', name: 'Möhre' },
    { id: 'linse', name: 'Linse' },
  ];

  it('sends a chosen food and a correction for a differing spelling', () => {
    const form = { ...toForm(undefined, 2), title: 'Salat', ingredients: '2 EL Nussöl' };
    const result = fromForm(form, undefined, new Map([['nussöl', 'walnussoel']]), foods);
    if (!result.ok) throw new Error('not ok');
    expect(result.draft['ingredients']).toEqual([
      { amount: 1, unit: 'el', name: 'Nussöl', foodId: 'walnussoel' },
    ]);
    expect(result.corrections).toEqual([{ text: 'Nussöl', foodId: 'walnussoel' }]);
  });

  it('sends no correction for the same spelling', () => {
    const form = { ...toForm(undefined, 2), title: 'Salat', ingredients: '2 EL Walnussöl' };
    const result = fromForm(form, undefined, new Map([['walnussöl', 'walnussoel']]), foods);
    expect(result.ok && result.corrections).toEqual([]);
  });

  it('previews choice, then stored food, else automatic; one line per name', () => {
    const lines = [{ name: 'Linsen' }, { name: 'Möhren' }, { name: 'möhren' }, { name: 'Salz' }];
    const preview = previewFoods(lines, lentils, foods, new Map([['möhren', 'moehre']]));
    expect(preview).toEqual([
      { name: 'Linsen', key: 'linsen', foodId: null },
      { name: 'Möhren', key: 'möhren', foodId: 'moehre' },
      { name: 'Salz', key: 'salz', foodId: null },
    ]);
    const stored = { ...lentils, ingredients: [{ name: 'Linsen', foodId: 'linse' }] };
    expect(previewFoods(lines, stored, foods, new Map())[0]?.foodId).toBe('linse');
    expect(previewFoods(lines, stored, foods, new Map(), new Set(['linsen']))[0]?.foodId).toBe(
      null,
    );
    expect(previewFoods(lines, stored, [], new Map())[0]?.foodId).toBe(null);
  });
});
