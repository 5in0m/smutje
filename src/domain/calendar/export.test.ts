// Tests what goes out to a calendar: categories, details, cook alarm, and that names, preferences, products and prices never do (T2, ADR-023).
import { describe, expect, it } from 'vitest';
import type { PlanEntry, Recipe, Settings, ShoppingLine, ShoppingTrip } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { toIcsEvents, type ExportShoppingLine } from './export.ts';
import { writeIcs } from './ical-write.ts';
import { calendarItems } from './items.ts';
import type { CalendarOptions } from './options.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// Invented household: persons „Erika Muster“ and „Max Muster“, Erika does not tolerate hazelnuts.
const ERIKA = id(901);
const MAX = id(902);
const persons = [
  { id: ERIKA, name: 'Erika Muster', intolerances: ['haselnuss'] },
  { id: MAX, name: 'Max Muster', intolerances: [] },
];
const settings: Settings = {
  ...defaultSettings,
  meals: [
    { id: 'mittag', name: 'Mittag', planned: true, from: '12:30' },
    { id: 'abend', name: 'Abend', planned: true, from: '18:30' },
  ],
  unknownRecipeMinutes: 45,
};
const recipe = (n: number, extra: Partial<Recipe> = {}): Recipe => ({
  id: id(n),
  status: 'approved',
  title: 'Spaghetti mit Tomaten',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 150, unit: 'g', name: 'Spaghetti', foodId: 'spaghetti' },
    { amount: 0.5, unit: 'stueck', name: 'Zwiebel', note: 'gewürfelt' },
  ],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  ...extra,
});
const timed = recipe(1, { totalMinutes: 50 });
const untimed = recipe(2, { title: 'Eintopf' });
const entry = (n: number, recipeId: string, extra: Partial<PlanEntry> = {}): PlanEntry => ({
  id: id(100 + n),
  date: '2026-12-05',
  mealId: 'abend',
  recipeId,
  persons: 4,
  cooked: false,
  personIds: [ERIKA, MAX],
  ...extra,
});
const entries = [entry(1, timed.id), entry(2, untimed.id, { mealId: 'mittag', time: '12:00' })];
const trip: ShoppingTrip = {
  id: id(200),
  date: '2026-12-05',
  time: '10:00',
  minutes: 60,
  repeatWeekly: false,
};
const line = (name: string, amount: number, extra: Partial<ShoppingLine> = {}): ShoppingLine => ({
  key: `${name}|g`,
  name,
  amount,
  unit: 'g',
  aisle: 'sonstiges',
  inPantry: false,
  manual: false,
  recipeIds: [],
  ...extra,
});
const shoppingLines: ExportShoppingLine[] = [
  {
    line: line('Spaghetti', 600, {
      productId: id(300),
      productName: 'Hausmarke Erika',
      unitPriceCents: 199,
      packs: 2,
    }),
    status: 'planned',
  },
  { line: line('Butter', 250), status: 'bought' },
];
const items = calendarItems({
  from: '2026-12-01',
  to: '2026-12-07',
  entries,
  trips: [trip],
  recipeTitles: new Map([
    [timed.id, timed.title],
    [untimed.id, untimed.title],
  ]),
  meals: settings.meals,
});
const run = (options: Partial<CalendarOptions>) =>
  toIcsEvents({
    items,
    options: { categories: ['meals', 'shopping'], details: 'title', cookAlarm: false, ...options },
    entries: new Map(entries.map((e) => [e.id, e])),
    recipes: new Map([timed, untimed].map((r) => [r.id, r])),
    shoppingLines,
    settings,
  });

describe('toIcsEvents', () => {
  it('names meals with the meal and keeps only „Aus Smutje“ with details title', () => {
    const events = run({});
    expect(events.map((e) => e.summary)).toEqual([
      'Einkauf',
      'Mittag: Eintopf',
      'Abend: Spaghetti mit Tomaten',
    ]);
    expect(events.every((e) => e.description === 'Aus Smutje')).toBe(true);
    expect(events.every((e) => e.alarmMinutes === undefined)).toBe(true);
  });

  it('adds „(zum Mitbringen)“ to the title of a dish taken along (T4)', () => {
    const carried = [{ ...entry(1, timed.id), takeAway: true }];
    const [event] = toIcsEvents({
      items: calendarItems({
        from: '2026-12-01',
        to: '2026-12-07',
        entries: carried,
        trips: [],
        recipeTitles: new Map([[timed.id, timed.title]]),
        meals: settings.meals,
      }),
      options: { categories: ['meals'], details: 'title', cookAlarm: false },
      entries: new Map(carried.map((e) => [e.id, e])),
      recipes: new Map([[timed.id, timed]]),
      shoppingLines: null,
      settings,
    });
    expect(event?.summary).toBe('Abend: Spaghetti mit Tomaten (zum Mitbringen)');
  });

  it('keeps only the chosen categories', () => {
    expect(run({ categories: ['shopping'] }).map((e) => e.kind)).toEqual(['trip']);
    expect(run({ categories: ['meals'] }).map((e) => e.kind)).toEqual(['meal', 'meal']);
  });

  it('adds the ingredients for the planned persons with ingredients', () => {
    const meal = run({ details: 'ingredients' }).find((e) => e.key === `meal-${id(101)}`);
    expect(meal?.description).toBe(
      'Zutaten:\n600 g Spaghetti\n2 Stück Zwiebel, gewürfelt\nAus Smutje',
    );
    expect(run({ details: 'ingredients' })[0]?.description).toBe('Aus Smutje');
  });

  it('adds the open lines of the list to the trip with shopping', () => {
    const events = run({ details: 'shopping' });
    expect(events[0]?.description).toBe('Einkaufsliste:\n600 g Spaghetti\nAus Smutje');
    expect(events[2]?.description).toContain('Zutaten:');
  });

  it('sets the cook alarm from the recipe, else the unknown minutes', () => {
    const events = run({ cookAlarm: true });
    expect(events[0]?.alarmMinutes).toBeUndefined();
    expect(events.find((e) => e.key === `meal-${id(101)}`)?.alarmMinutes).toBe(50);
    expect(events.find((e) => e.key === `meal-${id(102)}`)?.alarmMinutes).toBe(45);
  });

  it('never lets names, intolerances, products or prices out', () => {
    const text = writeIcs(run({ details: 'shopping', cookAlarm: true }), {
      timeZone: 'Europe/Berlin',
      stamp: '2026-12-02T08:00:00.000Z',
      calendarName: 'Smutje',
    });
    for (const secret of [
      'Erika',
      'Max',
      'haselnuss',
      '199',
      'Hausmarke',
      ...persons.map((p) => p.id),
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe('special days outside (T3)', () => {
  const special = calendarItems({
    from: '2026-12-01',
    to: '2026-12-31',
    entries: [],
    trips: [],
    recipeTitles: new Map(),
    meals: settings.meals,
    birthdays: [{ personId: ERIKA, name: 'Erika', birthday: { month: 12, day: 15, year: 1986 } }],
    occasions: [
      {
        id: id(300),
        title: 'Mitbringparty',
        typeId: 'mitbringparty',
        date: '2026-12-12',
        repeat: 'once',
        guests: 12,
        note: 'Max bringt Wein',
      },
    ],
    types: settings.occasionTypes,
  });
  const events = toIcsEvents({
    items: special,
    options: { categories: ['occasions'], details: 'ingredients', cookAlarm: true },
    entries: new Map(),
    recipes: new Map(),
    shoppingLines: null,
    settings,
  });

  it('calls a birthday only „Geburtstag“, without name, age or person id', () => {
    const birthday = events.find((e) => e.key.startsWith('birthday-'));
    expect(birthday?.summary).toBe('Geburtstag');
    const text = writeIcs(events, {
      timeZone: 'Europe/Berlin',
      stamp: '2026-12-02T08:00:00.000Z',
      calendarName: 'Smutje',
    });
    expect(text).toContain('SUMMARY:Geburtstag\r\n');
    for (const secret of ['Erika', '(40)', ERIKA, 'Max', '12 ']) expect(text).not.toContain(secret);
  });

  it('keeps own occasions with their title and holidays, only in category occasions', () => {
    expect(events.map((e) => e.summary)).toContain('Mitbringparty');
    expect(events.map((e) => e.summary)).toContain('Weihnachten');
    expect(run({ categories: ['meals', 'shopping'] }).some((e) => e.kind === 'occasion')).toBe(
      false,
    );
  });
});
