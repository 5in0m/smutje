// Tests search, expiry label, amount, quick dates, form fields and findings of the pantry (ADR-011).
import { describe, expect, it } from 'vitest';
import type { Food, PantryItem } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import {
  addDays,
  addMonths,
  expiryLabel,
  filterPantry,
  findFood,
  fromPantryForm,
  pantryAmount,
  pantryFindings,
  lacksHouseholdLocations,
  pantryOfView,
  QUICK_DATES,
  quickDate,
  showsBestBefore,
  toPantryForm,
  unitLabel,
} from './pantry-form.ts';

const TODAY = '2026-11-20';

const item = (name: string, extra: Partial<PantryItem> = {}): PantryItem => ({
  id: '00000000-0000-4000-8000-000000000001',
  name,
  locationId: 'kuehlschrank',
  ...extra,
});

const butter: Food = {
  id: 'butter',
  name: 'Butter',
  synonyms: [],
  aisle: 'kuehlregal',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian',
};

describe('filterPantry', () => {
  it('finds names ignoring case and keeps everything for an empty query', () => {
    const items = [item('Butter'), item('Erdnussbutter'), item('Linsen')];
    expect(filterPantry(items, 'BUTTER').map((i) => i.name)).toEqual(['Butter', 'Erdnussbutter']);
    expect(filterPantry(items, '  ')).toHaveLength(3);
    expect(filterPantry(items, 'Reis')).toEqual([]);
  });
});

describe('expiryLabel', () => {
  it.each([
    ['2026-11-19', 'Abgelaufen seit 1 Tag'],
    ['2026-11-15', 'Abgelaufen seit 5 Tagen'],
    ['2026-11-20', 'Läuft heute ab'],
    ['2026-11-21', 'Läuft morgen ab'],
    ['2026-11-23', 'Läuft in 3 Tagen ab'],
    ['2026-11-24', ''],
  ])('%s → %s', (bestBefore, label) => {
    expect(expiryLabel(item('Milch', { bestBefore }), TODAY, 3)).toBe(label);
  });

  it('says nothing without a date', () => {
    expect(expiryLabel(item('Salz'), TODAY, 3)).toBe('');
  });
});

describe('pantryAmount and unitLabel', () => {
  it('writes amount and unit like recipes, or that the amount is open', () => {
    expect(pantryAmount(item('Mehl', { amount: 500, unit: 'g' }))).toBe('500 g');
    expect(pantryAmount(item('Eier', { amount: 1.5, unit: 'stueck' }))).toBe('1,5 Stück');
    expect(pantryAmount(item('Äpfel', { amount: 6 }))).toBe('6');
    expect(pantryAmount(item('Salz'))).toBe(de.pantry.noAmount);
    expect(unitLabel('el')).toBe('EL');
    expect(unitLabel('handvoll')).toBe('Handvoll');
  });
});

describe('addDays and addMonths', () => {
  it('counts across months, years and leap days', () => {
    expect(addDays(TODAY, 7)).toBe('2026-11-27');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2028-02-26', 7)).toBe('2028-03-04');
    expect(addMonths(TODAY, 1)).toBe('2026-12-20');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });
});

describe('form', () => {
  it('reads an item into fields and back to the same draft', () => {
    const stored = item('Butter', {
      foodId: 'butter',
      amount: 0.25,
      unit: 'kg',
      bestBefore: '2026-12-01',
      productId: '00000000-0000-4000-8000-000000000077',
      photoId: '00000000-0000-4000-8000-000000000088',
    });
    const form = toPantryForm(stored, [butter], 'vorratsschrank');
    expect(form).toEqual({
      name: 'Butter',
      food: 'Butter',
      amount: '0,25',
      unit: 'kg',
      locationId: 'kuehlschrank',
      bestBefore: '2026-12-01',
      productId: '00000000-0000-4000-8000-000000000077',
      photoId: '00000000-0000-4000-8000-000000000088',
    });
    expect(fromPantryForm(form, [butter])).toEqual({
      ok: true,
      draft: {
        name: 'Butter',
        foodId: 'butter',
        amount: 0.25,
        unit: 'kg',
        locationId: 'kuehlschrank',
        bestBefore: '2026-12-01',
        productId: '00000000-0000-4000-8000-000000000077',
        photoId: '00000000-0000-4000-8000-000000000088',
      },
    });
  });

  it('starts empty at the given location and leaves out empty fields', () => {
    const form = toPantryForm(undefined, [], 'vorratsschrank');
    form.name = ' Salz ';
    expect(fromPantryForm(form, [])).toEqual({
      ok: true,
      draft: { name: 'Salz', locationId: 'vorratsschrank' },
    });
  });

  it('finds a food by name ignoring case and refuses an unknown one', () => {
    expect(findFood([butter], ' butter ')?.id).toBe('butter');
    expect(findFood([butter], '')).toBeUndefined();
    const form = { ...toPantryForm(undefined, [], 'kuehlschrank'), name: 'X', food: 'Margarine' };
    expect(fromPantryForm(form, [butter])).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'foodId', code: 'unknown-food' }],
    });
  });

  it.each(['0', 'abc', '-1', '1,000.5'])('refuses the amount %j at the field (Q3)', (amount) => {
    const form = { ...toPantryForm(undefined, [], 'kuehlschrank'), name: 'X', amount };
    expect(fromPantryForm(form, [])).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'amount', code: 'amount' }],
    });
  });

  it('reads 1.000 as a thousand and an empty amount as none', () => {
    const base = { ...toPantryForm(undefined, [], 'kuehlschrank'), name: 'X' };
    const thousand = fromPantryForm({ ...base, amount: '1.000' }, []);
    expect(thousand.ok && thousand.draft['amount']).toBe(1000);
    const none = fromPantryForm({ ...base, amount: '' }, []);
    expect(none.ok && 'amount' in none.draft).toBe(false);
  });
});

describe('pantryFindings', () => {
  it('puts findings at their field and the rest at general', () => {
    expect(
      pantryFindings([
        { level: 'error', path: 'name', code: 'too_small' },
        { level: 'error', path: 'locationId', code: 'unknown-location' },
        { level: 'error', path: '', code: 'other' },
      ]),
    ).toEqual({
      name: de.findings.too_small,
      locationId: de.findings.other,
      general: de.findings.other,
    });
  });
});

describe('household articles in the pantry (D2)', () => {
  const foods = [{ id: 'zahnpasta', household: true as const }, { id: 'milch' }];

  it('shows "Haltbar bis" for foods, unknown and no food, not for household articles', () => {
    expect(showsBestBefore('zahnpasta', foods)).toBe(false);
    expect(showsBestBefore('milch', foods)).toBe(true);
    expect(showsBestBefore(undefined, foods)).toBe(true);
    expect(showsBestBefore('unbekannt', foods)).toBe(true);
  });

  it('splits entries by view; entries without food belong to the foods', () => {
    const items = [{ foodId: 'zahnpasta' }, { foodId: 'milch' }, {}];
    expect(pantryOfView(items, foods, 'household')).toEqual([{ foodId: 'zahnpasta' }]);
    expect(pantryOfView(items, foods, 'food')).toEqual([{ foodId: 'milch' }, {}]);
  });

  it('notices when both household places are missing', () => {
    expect(lacksHouseholdLocations([{ id: 'vorratsschrank' }])).toBe(true);
    expect(lacksHouseholdLocations([{ id: 'bad' }])).toBe(false);
    expect(lacksHouseholdLocations([{ id: 'haushaltsschrank' }])).toBe(false);
  });

  it('drops a typed date once the food is a household article', () => {
    const list: Food[] = [
      { ...butter, id: 'zahnpasta', name: 'Zahnpasta', household: true },
      butter,
    ];
    const base = { ...toPantryForm(undefined, list, 'bad'), bestBefore: '2027-01-01' };
    const soap = fromPantryForm({ ...base, food: 'Zahnpasta', name: 'Zahnpasta' }, list);
    const dairy = fromPantryForm({ ...base, food: 'Butter', name: 'Butter' }, list);
    expect(soap.ok && soap.draft['bestBefore']).toBeUndefined();
    expect(dairy.ok && dairy.draft['bestBefore']).toBe('2027-01-01');
  });
});

describe('quick dates of „Haltbar bis“ (A12)', () => {
  it('has the same three buttons everywhere: +3 Tage, +1 Woche, +1 Monat', () => {
    expect(QUICK_DATES.map((q) => q.label)).toEqual([
      de.scan.plus3d,
      de.scan.plus1w,
      de.scan.plus1m,
    ]);
    expect(QUICK_DATES.map((q) => quickDate('2026-12-14', q))).toEqual([
      '2026-12-17',
      '2026-12-21',
      '2027-01-14',
    ]);
  });

  it('counts the month like addMonths, also at the end of a month', () => {
    const month = QUICK_DATES[2];
    expect(month).toBeDefined();
    if (month !== undefined) expect(quickDate('2027-01-31', month)).toBe('2027-02-28');
  });
});

describe('pantryAmount with the name of the piece (K12)', () => {
  it('reads 2 stueck as 2 Knollen', () => {
    expect(
      pantryAmount(item('Knoblauch', { amount: 2, unit: 'stueck' }), {
        one: 'Knolle',
        many: 'Knollen',
      }),
    ).toBe('2 Knollen');
    expect(pantryAmount(item('Knoblauch', { amount: 2 }), { one: 'Knolle', many: 'Knollen' })).toBe(
      '2',
    );
  });
});
