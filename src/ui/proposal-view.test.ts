// Tests the helpers of „Planen lassen“: the places of a week from today, changes by day with titles, texts of dropped changes (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import type { PlanEntry } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import { dropText, originText, reviewDays, weekPlaces } from './proposal-view.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DAYS = [
  '2026-11-23',
  '2026-11-24',
  '2026-11-25',
  '2026-11-26',
  '2026-11-27',
  '2026-11-28',
  '2026-11-29',
];
const settings = {
  meals: [
    { ...defaultSettings.meals[0], id: 'mittag', name: 'Mittag', planned: false },
    { ...defaultSettings.meals[0], id: 'abend', name: 'Abend', planned: true },
  ],
};

describe('weekPlaces', () => {
  it('lists the free planned places from today on', () => {
    const places = weekPlaces(DAYS, '2026-11-27', settings, [
      { date: '2026-11-28', mealId: 'abend' },
    ]);
    expect(places).toEqual([
      { date: '2026-11-27', mealId: 'abend' },
      { date: '2026-11-29', mealId: 'abend' },
    ]);
  });

  it('is empty for a week that is over', () => {
    expect(weekPlaces(DAYS, '2026-12-01', settings, [])).toEqual([]);
  });
});

describe('reviewDays', () => {
  const entry: PlanEntry = {
    id: id(10),
    date: '2026-11-24',
    mealId: 'abend',
    recipeId: id(2),
    persons: 2,
    cooked: false,
    origin: 'auto',
  };
  it('groups by day with titles, a move from where the entry is now and a remove on its day', () => {
    const days = reviewDays(
      {
        changes: [
          { index: 0, change: { op: 'add', date: '2026-11-25', mealId: 'abend', recipeId: id(1) } },
          {
            index: 1,
            change: { op: 'add', date: '2026-11-24', mealId: 'abend', text: 'Rest von Suppe' },
          },
          {
            index: 3,
            change: { op: 'move', entryId: id(10), date: '2026-11-25', mealId: 'abend' },
          },
          { index: 4, change: { op: 'remove', entryId: id(10) } },
        ],
        before: { [id(10)]: entry },
        titles: { [id(1)]: 'Kürbissuppe', [id(2)]: 'Linsen' },
      },
      settings,
    );
    expect(days.map((d) => [d.date, d.items.map((i) => [i.index, i.op, i.title])])).toEqual([
      [
        '2026-11-24',
        [
          [1, 'add', 'Rest von Suppe'],
          [4, 'remove', 'Linsen'],
        ],
      ],
      [
        '2026-11-25',
        [
          [0, 'add', 'Kürbissuppe'],
          [3, 'move', 'Linsen'],
        ],
      ],
    ]);
    expect(days[1]?.items[1]).toMatchObject({
      from: 'Dienstag, 24.11., Abend',
      place: 'Mittwoch, 25.11., Abend',
    });
  });
});

describe('reviewDays with a reason of the AI', () => {
  it('carries the free text of the change', () => {
    const [day] = reviewDays(
      {
        changes: [
          {
            index: 0,
            change: {
              op: 'add',
              date: '2026-11-25',
              mealId: 'abend',
              recipeId: id(1),
              reason: 'Der Kürbis läuft bald ab.',
            },
          },
        ],
        before: {},
        titles: { [id(1)]: 'Kürbissuppe' },
      },
      settings,
    );
    expect(day?.items[0]?.reason).toBe('Der Kürbis läuft bald ab.');
  });
});

describe('dropText', () => {
  it('names why a change cannot be applied', () => {
    expect(dropText('fixed-entry')).toBe('Nicht übernehmbar: Eintrag ist fest');
  });
});

describe('originText', () => {
  const proposal = (source: 'planner' | 'ai' | 'external') => ({
    format: 'smutje.plan-proposal' as const,
    version: 1 as const,
    source,
    changes: [{ op: 'remove' as const, entryId: id(1) }],
  });

  it('names the key of a proposal over MCP', () => {
    expect(
      originText({ proposal: proposal('external'), from: { channel: 'mcp', keyName: 'Claude' } }),
    ).toBe('Von „Claude“ (KI-Assistent)');
  });

  it('says pasted, or from outside without origin', () => {
    expect(originText({ proposal: proposal('external'), from: { channel: 'paste' } })).toBe(
      'Aus einem Chat eingefügt',
    );
    expect(originText({ proposal: proposal('external') })).toBe('Von außen');
  });

  it('says nothing for Smutje and its own AI', () => {
    expect(originText({ proposal: proposal('planner') })).toBeUndefined();
    expect(originText({ proposal: proposal('ai') })).toBeUndefined();
  });
});
