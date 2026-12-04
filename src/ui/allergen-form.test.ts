// Tests for the „Enthält“ form helpers (M10, ADR-059).
import { describe, expect, it } from 'vitest';
import { formToAllergens, toggleAllergen } from './allergen-form.ts';

describe('formToAllergens', () => {
  it('removes the field when the choice equals the default, in any order', () => {
    expect(formToAllergens(['milch', 'gluten'], ['gluten', 'milch'])).toBeUndefined();
    expect(formToAllergens([], [])).toBeUndefined();
  });
  it('keeps a differing choice, in the fixed order', () => {
    expect(formToAllergens(['milch', 'gluten'], ['gluten'])).toEqual(['gluten', 'milch']);
  });
  it('keeps an empty choice when the default has groups', () => {
    expect(formToAllergens([], ['gluten'])).toEqual([]);
  });
});

describe('toggleAllergen', () => {
  it('ticks and unticks', () => {
    expect(toggleAllergen([], 'ei')).toEqual(['ei']);
    expect(toggleAllergen(['ei'], 'ei')).toEqual([]);
  });
});
