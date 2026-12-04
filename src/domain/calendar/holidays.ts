// Holidays of a year, nationwide and per federal state (only those valid in the whole state), plus Advent, Christmas, Easter and New Year's Eve; computed without the net (T3, ADR-024).
import type { Region } from '../model/schema.ts';
import { addDays } from '../model/week.ts';

export interface Holiday {
  code: string;
  name: string;
  date: string;
  endDate?: string;
  typeId: string;
  publicHoliday: boolean;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const iso = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
/** 0 = Sunday … 6 = Saturday. */
const weekday = (date: string): number => {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/** Easter Sunday by the anonymous Gregorian algorithm (Gauss, Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

/** The fourth Sunday before 25 December. */
export function firstAdvent(year: number): string {
  const christmas = iso(year, 12, 25);
  const back = weekday(christmas) === 0 ? 7 : weekday(christmas);
  return addDays(christmas, -back - 21);
}

/** The Wednesday before 23 November. */
function repentanceDay(year: number): string {
  const day = iso(year, 11, 22);
  return addDays(day, -((weekday(day) - 3 + 7) % 7));
}

const STATE_HOLIDAYS: readonly {
  code: string;
  name: string;
  date: (year: number, easter: string) => string;
  regions: readonly Region[];
}[] = [
  {
    code: 'heilige-drei-koenige',
    name: 'Heilige Drei Könige',
    date: (y) => iso(y, 1, 6),
    regions: ['BW', 'BY', 'ST'],
  },
  {
    code: 'frauentag',
    name: 'Internationaler Frauentag',
    date: (y) => iso(y, 3, 8),
    regions: ['BE', 'MV'],
  },
  {
    code: 'fronleichnam',
    name: 'Fronleichnam',
    date: (_, easter) => addDays(easter, 60),
    regions: ['BW', 'BY', 'HE', 'NW', 'RP', 'SL'],
  },
  {
    code: 'mariae-himmelfahrt',
    name: 'Mariä Himmelfahrt',
    date: (y) => iso(y, 8, 15),
    regions: ['SL'],
  },
  { code: 'weltkindertag', name: 'Weltkindertag', date: (y) => iso(y, 9, 20), regions: ['TH'] },
  {
    code: 'reformationstag',
    name: 'Reformationstag',
    date: (y) => iso(y, 10, 31),
    regions: ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'],
  },
  {
    code: 'allerheiligen',
    name: 'Allerheiligen',
    date: (y) => iso(y, 11, 1),
    regions: ['BW', 'BY', 'NW', 'RP', 'SL'],
  },
  { code: 'buss-und-bettag', name: 'Buß- und Bettag', date: repentanceDay, regions: ['SN'] },
];

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The holidays of `year`; without `region` only the nationwide ones. Sorted by date, then code. */
export function holidays(year: number, region?: Region): Holiday[] {
  const easter = easterSunday(year);
  const day = (code: string, name: string, date: string, typeId = 'feiertag'): Holiday => ({
    code,
    name,
    date,
    typeId,
    publicHoliday: true,
  });
  const list: Holiday[] = [
    day('neujahr', 'Neujahr', iso(year, 1, 1)),
    day('karfreitag', 'Karfreitag', addDays(easter, -2)),
    { ...day('ostern', 'Ostern', easter, 'ostern'), endDate: addDays(easter, 1) },
    day('tag-der-arbeit', 'Tag der Arbeit', iso(year, 5, 1)),
    day('himmelfahrt', 'Christi Himmelfahrt', addDays(easter, 39)),
    day('pfingstmontag', 'Pfingstmontag', addDays(easter, 50)),
    day('einheit', 'Tag der Deutschen Einheit', iso(year, 10, 3)),
    {
      ...day('weihnachten', 'Weihnachten', iso(year, 12, 24), 'weihnachten'),
      endDate: iso(year, 12, 26),
    },
    {
      code: 'advent',
      name: 'Advent',
      date: firstAdvent(year),
      endDate: iso(year, 12, 24),
      typeId: 'advent',
      publicHoliday: false,
    },
    {
      code: 'silvester',
      name: 'Silvester',
      date: iso(year, 12, 31),
      typeId: 'feiertag',
      publicHoliday: false,
    },
  ];
  if (region !== undefined) {
    for (const extra of STATE_HOLIDAYS) {
      if (extra.regions.includes(region))
        list.push(day(extra.code, extra.name, extra.date(year, easter)));
    }
  }
  return list.sort((a, b) => compareText(a.date, b.date) || compareText(a.code, b.code));
}
