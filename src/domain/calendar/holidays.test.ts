// Tests of the computed holidays (T3, ADR-024).
import { describe, expect, it } from 'vitest';
import { easterSunday, firstAdvent, holidays } from './holidays.ts';

const publicOnes = (list: ReturnType<typeof holidays>) => list.filter((h) => h.publicHoliday);

describe('easterSunday', () => {
  it('follows the Gregorian calendar', () => {
    expect(easterSunday(2025)).toBe('2025-04-20');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
  });
});

describe('firstAdvent', () => {
  it('is the fourth Sunday before Christmas', () => {
    expect(firstAdvent(2026)).toBe('2026-11-29');
    expect(firstAdvent(2027)).toBe('2027-11-28');
    // Christmas on a Sunday (2022): the first Advent is 27 November.
    expect(firstAdvent(2022)).toBe('2022-11-27');
  });
});

describe('holidays', () => {
  it('has eight public holidays nationwide', () => {
    expect(publicOnes(holidays(2026))).toHaveLength(8);
  });

  it('adds the holidays of a state', () => {
    expect(publicOnes(holidays(2026, 'BY'))).toHaveLength(11);
    expect(publicOnes(holidays(2026, 'BE'))).toHaveLength(9);
    const sn = publicOnes(holidays(2026, 'SN'));
    expect(sn).toHaveLength(10);
    expect(sn.find((h) => h.code === 'buss-und-bettag')?.date).toBe('2026-11-18');
  });

  it('puts the movable feasts on the right days', () => {
    const nw = holidays(2026, 'NW');
    expect(nw.find((h) => h.code === 'fronleichnam')?.date).toBe('2026-06-04');
    expect(nw.find((h) => h.code === 'himmelfahrt')?.date).toBe('2026-05-14');
    expect(nw.find((h) => h.code === 'pfingstmontag')?.date).toBe('2026-05-25');
    const advent = nw.find((h) => h.code === 'advent');
    expect(advent).toMatchObject({ date: '2026-11-29', endDate: '2026-12-24', typeId: 'advent' });
    expect(nw.find((h) => h.code === 'ostern')).toMatchObject({
      date: '2026-04-05',
      endDate: '2026-04-06',
      typeId: 'ostern',
    });
  });

  it('is sorted by date and gives the other holidays the kind feiertag', () => {
    const list = holidays(2026, 'BW');
    const dates = list.map((h) => h.date);
    expect(dates).toEqual([...dates].sort());
    expect(list.find((h) => h.code === 'einheit')).toMatchObject({
      name: 'Tag der Deutschen Einheit',
      typeId: 'feiertag',
    });
  });
});
