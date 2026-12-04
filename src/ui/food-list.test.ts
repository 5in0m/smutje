// Tests search, filters, month texts, spellings and the default of the page "Lebensmittel" with a fixed date (ADR-022, ADR-031).
import { describe, expect, it } from 'vitest';
import { AISLES, type Food } from '../domain/model/schema.ts';
import {
  addSynonym,
  filterFoods,
  FOOD_AISLES,
  foodFindings,
  foodLine,
  MAX_SYNONYMS,
  monthsLabel,
  sameAsDefault,
  withGroup,
  type FoodFilter,
} from './food-list.ts';
import { de } from './i18n/de.ts';

const year = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({
  id,
  name,
  synonyms: [],
  aisle: 'gemuese',
  season: [],
  available: year,
  diet: 'vegan',
  ...extra,
});

const foods = [
  food('spargel', 'Spargel', {
    synonyms: ['weißer Spargel'],
    season: [4, 5, 6],
    available: [4, 5, 6],
  }),
  food('apfel', 'Apfel', { aisle: 'obst', season: [8, 9, 10], learned: ['boskop'] }),
  food('gruenkohl', 'Grünkohl', { season: [11, 12, 1, 2], available: [10, 11, 12, 1, 2, 3] }),
  food('mehl', 'Mehl', { aisle: 'backzutaten' }),
];
const all: FoodFilter = { query: '', aisle: '', season: false, unavailable: false };
const ids = (list: readonly Food[]): string[] => list.map((f) => f.id);
const MAY = '2026-05-10';

describe('filterFoods', () => {
  it('sorts by name and keeps all without filter', () => {
    expect(ids(filterFoods(foods, all, MAY))).toEqual(['apfel', 'gruenkohl', 'mehl', 'spargel']);
  });

  it('finds name, spelling and learned spelling, ignoring case and punctuation', () => {
    expect(ids(filterFoods(foods, { ...all, query: 'WEISSER' }, MAY))).toEqual([]);
    expect(ids(filterFoods(foods, { ...all, query: 'Weißer!' }, MAY))).toEqual(['spargel']);
    expect(ids(filterFoods(foods, { ...all, query: 'Boskop' }, MAY))).toEqual(['apfel']);
    expect(ids(filterFoods(foods, { ...all, query: 'grün' }, MAY))).toEqual(['gruenkohl']);
  });

  it('filters by aisle, season and "gerade nicht erhältlich" on the given day', () => {
    expect(ids(filterFoods(foods, { ...all, aisle: 'obst' }, MAY))).toEqual(['apfel']);
    expect(ids(filterFoods(foods, { ...all, season: true }, MAY))).toEqual(['spargel']);
    expect(ids(filterFoods(foods, { ...all, unavailable: true }, MAY))).toEqual(['gruenkohl']);
    expect(ids(filterFoods(foods, { ...all, unavailable: true }, '2026-11-19'))).toEqual([
      'spargel',
    ]);
  });
});

describe('texts', () => {
  it('names aisle and diet', () => {
    expect(foodLine({ aisle: 'oele-saucen', diet: 'fish' })).toBe('Öle und Soßen · mit Fisch');
  });

  it('names months, all year and none', () => {
    expect(monthsLabel([11, 12, 1, 2])).toBe('Nov. bis Feb.');
    expect(monthsLabel(year)).toBe(de.foods.allYear);
    expect(monthsLabel([])).toBe(de.foods.noMonths);
  });
});

describe('addSynonym', () => {
  it('adds a trimmed spelling at the end', () => {
    expect(addSynonym('Spargel', ['weißer spargel'], '  grüner Spargel ')).toEqual([
      'weißer spargel',
      'grüner Spargel',
    ]);
  });

  it('refuses empty, duplicates after normalizing and more than the maximum', () => {
    expect(addSynonym('Spargel', [], ' ,; ')).toBe('empty');
    expect(addSynonym('Spargel', ['weißer spargel'], 'Weißer  Spargel.')).toBe('duplicate');
    expect(addSynonym('Spargel', [], 'SPARGEL')).toBe('duplicate');
    const full = Array.from({ length: MAX_SYNONYMS }, (_, i) => `variante ${'x'.repeat(i + 1)}`);
    expect(addSynonym('Spargel', full, 'neu')).toBe('too-many');
  });
});

describe('sameAsDefault', () => {
  const preset = foods[0] as Food;

  it('ignores learned spellings', () => {
    expect(sameAsDefault({ ...preset, learned: ['spargl'] }, preset)).toBe(true);
  });

  it('sees a change in months, spellings, aisle, diet, group or name', () => {
    expect(sameAsDefault({ ...preset, available: [4, 5] }, preset)).toBe(false);
    expect(sameAsDefault({ ...preset, season: [5, 6] }, preset)).toBe(false);
    expect(sameAsDefault({ ...preset, synonyms: [] }, preset)).toBe(false);
    expect(sameAsDefault({ ...preset, aisle: 'sonstiges' }, preset)).toBe(false);
    expect(sameAsDefault({ ...preset, diet: 'meat' }, preset)).toBe(false);
    expect(sameAsDefault({ ...preset, group: 'wurst' }, preset)).toBe(false);
    expect(sameAsDefault({ ...preset, name: 'Stangenspargel' }, preset)).toBe(false);
  });
});

describe('withGroup', () => {
  it('sets a chosen group and leaves the field out for Automatisch', () => {
    const plain = food('linsen', 'Linsen');
    expect(withGroup(plain, 'wurst')).toEqual({ ...plain, group: 'wurst' });
    const chosen = withGroup({ ...plain, group: 'wurst' }, '');
    expect(chosen).toEqual(plain);
    expect('group' in chosen).toBe(false);
  });
});

describe('foodFindings, own foods', () => {
  it('names a taken name at the name and a food in use with its numbers', () => {
    expect(
      foodFindings([
        { level: 'error', path: 'id', code: 'name-taken' },
        {
          level: 'error',
          path: 'id',
          code: 'in-use',
          params: { recipes: 2, pantry: 1, products: 3 },
        },
      ]),
    ).toEqual({
      name: de.foods.nameTaken,
      general: 'Wird noch benutzt: 2 Rezepte, 1 Einträge im Vorrat, 3 Produkte.',
    });
  });
});

describe('foodFindings', () => {
  it('puts findings at their field and names the season rule', () => {
    expect(
      foodFindings([
        { level: 'error', path: 'season', code: 'season-not-available' },
        { level: 'error', path: 'name', code: 'too_small' },
        { level: 'error', path: 'synonyms.2', code: 'too_big', params: { limit: 60 } },
        { level: 'error', path: 'id', code: 'id-mismatch' },
      ]),
    ).toEqual({
      months: de.foods.seasonNotAvailable,
      name: de.findings.too_small,
      synonyms: 'Zu lang oder zu groß (höchstens 60).',
      general: de.findings.other,
    });
  });
});

describe('filterFoods and household articles', () => {
  it('leaves out toilettenpapier (D2)', () => {
    const paper = food('toilettenpapier', 'Toilettenpapier', {
      aisle: 'haushalt',
      household: true,
    });
    expect(ids(filterFoods([...foods, paper], all, MAY))).not.toContain('toilettenpapier');
    expect(ids(filterFoods([paper], { ...all, query: 'toilette' }, MAY))).toEqual([]);
  });
});

describe('FOOD_AISLES', () => {
  it('leaves out drugstore, household and garden but keeps the rest', () => {
    expect(FOOD_AISLES).not.toContain('drogerie');
    expect(FOOD_AISLES).not.toContain('haushalt');
    expect(FOOD_AISLES).not.toContain('garten');
    expect(FOOD_AISLES).toContain('obst');
    expect(FOOD_AISLES).toContain('sonstiges');
  });

  it('keeps the order of AISLES', () => {
    expect(FOOD_AISLES).toEqual(AISLES.filter((aisle) => FOOD_AISLES.includes(aisle)));
  });
});
