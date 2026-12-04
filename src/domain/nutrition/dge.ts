// Reference values of the DGE per person and day for the week balance: energy by age, sex and activity, sodium, fibre and shares of the energy (M14, ADR-061).
// Source: Deutsche Gesellschaft für Ernährung (DGE), Referenzwerte für die Nährstoffzufuhr, Referenzwerte-Tool, Export vom 2026-12-02; Auszug.
import type { Person } from '../model/schema.ts';

export interface Reference {
  kcal: number;
  sodiumMg: number;
  fiberMinG?: number;
  fatMaxPct: number;
  carbsMinPct: number;
  satFatMaxPct: number;
}

/** Energy in kcal per day as [women, men]. */
type Pair = readonly [number, number];

interface Group {
  /** First age (years) of the group. */
  from: number;
  /** PAL 1,4 · 1,6 · 1,8; the last is missing for 1 to under 4 years (PAL 1,6 counts then). */
  pal: readonly [Pair, Pair, Pair | undefined];
  sodiumMg: number;
  fiberMinG?: number;
  /** Upper end of the range of fat (30–40 → 40, 30–35 → 35, 30 → 30). */
  fatMaxPct: number;
}

// Carbohydrates "> 50 %" and saturated fatty acids "≤ 10 %" hold for every group.
const CARBS_MIN_PCT = 50;
const SAT_FAT_MAX_PCT = 10;

const GROUPS: readonly Group[] = [
  { from: 1, pal: [[1100, 1200], [1200, 1300], undefined], sodiumMg: 400, fatMaxPct: 40 },
  {
    from: 4,
    pal: [
      [1300, 1400],
      [1500, 1600],
      [1700, 1800],
    ],
    sodiumMg: 500,
    fatMaxPct: 35,
  },
  {
    from: 7,
    pal: [
      [1500, 1700],
      [1800, 1900],
      [2000, 2100],
    ],
    sodiumMg: 750,
    fatMaxPct: 35,
  },
  {
    from: 10,
    pal: [
      [1700, 1900],
      [2000, 2200],
      [2200, 2400],
    ],
    sodiumMg: 1100,
    fatMaxPct: 35,
  },
  {
    from: 13,
    pal: [
      [1900, 2300],
      [2200, 2600],
      [2500, 2900],
    ],
    sodiumMg: 1400,
    fatMaxPct: 35,
  },
  {
    from: 15,
    pal: [
      [2000, 2600],
      [2300, 3000],
      [2600, 3400],
    ],
    sodiumMg: 1500,
    fatMaxPct: 30,
  },
  {
    from: 19,
    pal: [
      [1900, 2400],
      [2200, 2800],
      [2500, 3100],
    ],
    sodiumMg: 1500,
    fiberMinG: 30,
    fatMaxPct: 30,
  },
  {
    from: 25,
    pal: [
      [1800, 2300],
      [2100, 2700],
      [2400, 3000],
    ],
    sodiumMg: 1500,
    fiberMinG: 30,
    fatMaxPct: 30,
  },
  {
    from: 51,
    pal: [
      [1700, 2200],
      [2000, 2500],
      [2200, 2800],
    ],
    sodiumMg: 1500,
    fiberMinG: 30,
    fatMaxPct: 30,
  },
  {
    from: 65,
    pal: [
      [1700, 2100],
      [1900, 2500],
      [2100, 2800],
    ],
    sodiumMg: 1500,
    fiberMinG: 30,
    fatMaxPct: 30,
  },
];

/** The group for 25 to under 51 years, which holds without a birth year. */
const ADULT_FROM = 25;

/** Whole years on `today` (`YYYY-MM-DD`), counted from the birth year and the day of the birthday; `undefined` without a year. */
function ageOn(birthday: Person['birthday'], today: string): number | undefined {
  if (birthday?.year === undefined) return undefined;
  const [year = 0, month = 1, day = 1] = today.split('-').map(Number);
  const had = month > birthday.month || (month === birthday.month && day >= birthday.day);
  return Math.max(0, year - birthday.year - (had ? 0 : 1));
}

function groupOf(age: number): Group {
  let found = GROUPS[0];
  for (const group of GROUPS) if (age >= group.from) found = group;
  // GROUPS is never empty.
  return found ?? (GROUPS[0] as Group);
}

const PAL_INDEX = { low: 0, mid: 1, high: 2 } as const;

/** Today is a parameter; age from the birth year, else 25–50; without sex the mean of both, rounded to 10 kcal. */
export function referenceFor(
  person: Pick<Person, 'birthday' | 'sex' | 'activity'>,
  today: string,
): Reference {
  const group = groupOf(ageOn(person.birthday, today) ?? ADULT_FROM);
  const index = PAL_INDEX[person.activity ?? 'low'];
  const pair = group.pal[index] ?? group.pal[1];
  const [women, men] = pair;
  const kcal =
    person.sex === 'f' ? women : person.sex === 'm' ? men : Math.round((women + men) / 2 / 10) * 10;
  return {
    kcal,
    sodiumMg: group.sodiumMg,
    ...(group.fiberMinG === undefined ? {} : { fiberMinG: group.fiberMinG }),
    fatMaxPct: group.fatMaxPct,
    carbsMinPct: CARBS_MIN_PCT,
    satFatMaxPct: SAT_FAT_MAX_PCT,
  };
}
