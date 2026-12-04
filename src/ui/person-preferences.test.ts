// Tests the food lists of the preferences page: search by spelling, chosen ones left out, names (M1).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import { foodChoices, foodName, MAX_CHOICES, sectionTitle } from './person-preferences.ts';

describe('sectionTitle', () => {
  it('shows the count in brackets only when something is chosen', () => {
    expect(sectionTitle('Mag nicht', 0)).toBe('Mag nicht');
    expect(sectionTitle('Mag nicht', 3)).toBe('Mag nicht (3)');
  });
});

describe('foodChoices', () => {
  it('finds by name, leaves out the chosen ones and offers nothing without a query', () => {
    expect(foodChoices(foodCatalog, 'haselnu', []).map((food) => food.id)).toContain('haselnuss');
    expect(foodChoices(foodCatalog, 'haselnu', ['haselnuss']).map((f) => f.id)).not.toContain(
      'haselnuss',
    );
    expect(foodChoices(foodCatalog, '  ', [])).toEqual([]);
  });

  it(`offers at most ${String(MAX_CHOICES)}`, () => {
    expect(foodChoices(foodCatalog, 'e', [])).toHaveLength(MAX_CHOICES);
  });
});

describe('foodName', () => {
  it('names a known food and shows the id of an unknown one', () => {
    expect(foodName(foodCatalog, 'haselnuss')).toBe('Haselnuss');
    expect(foodName(foodCatalog, 'einhorn')).toBe('einhorn');
  });
});
