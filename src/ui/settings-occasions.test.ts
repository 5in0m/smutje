// Tests the rows of the section „Anlässe“ on the household page (T3).
import { describe, expect, it } from 'vitest';
import { defaultOccasionTypes } from '../domain/model/occasion-types.ts';
import {
  emptyOccasionRow,
  fromOccasionRows,
  isRequiredType,
  regionOptions,
  splitList,
  toOccasionRows,
} from './settings-occasions.ts';

describe('occasion rows', () => {
  it('round-trips the defaults', () => {
    expect(fromOccasionRows(toOccasionRows(defaultOccasionTypes))).toEqual(defaultOccasionTypes);
  });

  it('gives a new kind an id from its name and splits the lists', () => {
    const rows = [
      ...toOccasionRows(defaultOccasionTypes),
      { ...emptyOccasionRow(), name: 'Grillfest', tags: 'Grillen, salat, ,Grillen', leadDays: '2' },
    ];
    expect(fromOccasionRows(rows).at(-1)).toEqual({
      id: 'grillfest',
      name: 'Grillfest',
      tags: ['grillen', 'salat'],
      leadDays: 2,
      match: [],
    });
    expect(splitList(' Party,FEIER ')).toEqual(['party', 'feier']);
  });

  it('knows the required kinds and offers „keins“ first', () => {
    expect(isRequiredType('geburtstag')).toBe(true);
    expect(isRequiredType('feier')).toBe(false);
    expect(regionOptions()[0]).toEqual({ value: '', label: 'keins (nur bundesweite Feiertage)' });
    expect(regionOptions()).toHaveLength(17);
    expect(regionOptions().find((o) => o.value === 'NW')?.label).toBe('Nordrhein-Westfalen');
  });
});
