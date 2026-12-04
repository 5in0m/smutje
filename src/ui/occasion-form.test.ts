// Tests the form of a special day and of a birthday (T3).
import { describe, expect, it } from 'vitest';
import {
  fromBirthdayForm,
  fromOccasionForm,
  toBirthdayForm,
  toOccasionForm,
} from './occasion-form.ts';

describe('occasion form', () => {
  it('builds a draft without empty fields', () => {
    const form = { ...toOccasionForm(undefined, '2026-12-12', 'mitbringparty'), title: ' Party ' };
    expect(fromOccasionForm(form)).toEqual({
      ok: true,
      draft: { title: 'Party', typeId: 'mitbringparty', date: '2026-12-12', repeat: 'once' },
    });
  });

  it('keeps every field and round-trips a stored occasion', () => {
    const stored = {
      id: '00000000-0000-4000-8000-000000000001',
      title: 'Feier',
      typeId: 'feier',
      date: '2026-12-12',
      endDate: '2026-12-13',
      time: '18:00',
      minutes: 240,
      repeat: 'yearly' as const,
      guests: 12,
      note: 'Garten',
    };
    const draft: Record<string, unknown> = { ...stored };
    delete draft['id'];
    expect(fromOccasionForm(toOccasionForm(stored, '2026-12-12'), 240)).toEqual({
      ok: true,
      draft,
    });
  });

  it('names the fields that are wrong', () => {
    const form = {
      ...toOccasionForm(undefined, '2026-12-12'),
      endDate: '2026-12-11',
      guests: '0',
      time: '25:00',
    };
    expect(fromOccasionForm(form)).toEqual({
      ok: false,
      errors: {
        title: 'Bitte einen Titel eintragen.',
        endDate: '„Bis“ liegt vor dem Tag.',
        guests: 'Eine ganze Zahl von 1 bis 200.',
        time: 'Bitte eine Uhrzeit wie 18:30 eingeben.',
      },
    });
  });
});

describe('birthday form', () => {
  it('accepts 29 February and an optional year', () => {
    expect(fromBirthdayForm({ day: '29', month: '2', year: '' })).toEqual({
      ok: true,
      birthday: { month: 2, day: 29 },
    });
    expect(fromBirthdayForm(toBirthdayForm({ month: 5, day: 3, year: 1986 }))).toEqual({
      ok: true,
      birthday: { month: 5, day: 3, year: 1986 },
    });
  });

  it('refuses a day the month does not have', () => {
    for (const form of [
      { day: '30', month: '2', year: '' },
      { day: '31', month: '4', year: '' },
      { day: '', month: '4', year: '' },
      { day: '1', month: '4', year: '86' },
    ]) {
      expect(fromBirthdayForm(form)).toEqual({ ok: false, error: 'Diesen Tag gibt es nicht.' });
    }
  });
});
