// Tests turning Mela recipes into drafts, using an invented fixture (ADR-010).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { melaToDraft, parseFreeDuration } from './recipe.ts';

const fixture = (): Record<string, unknown> =>
  JSON.parse(
    readFileSync(new URL('./fixtures/einfach.melarecipe', import.meta.url), 'utf8'),
  ) as Record<string, unknown>;

describe('melaToDraft', () => {
  it('reads the fixture', () => {
    const result = melaToDraft(fixture());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      title: 'Erfundener Bohneneintopf',
      basis: { kind: 'person' },
      sourceServings: 4,
      prepMinutes: 15,
      cookMinutes: 90,
      tags: ['Eintopf', 'vegan'],
      steps: ['Zwiebeln in Öl anbraten.', 'Bohnen dazugeben und garen.'],
      notes: 'Ein erfundener Eintopf für die Tests.',
      source: {
        kind: 'mela',
        url: 'https://example.org/bohnen',
        key: 'mela:erfunden-bohneneintopf-0001',
      },
    });
    expect(result.value.totalMinutes).toBeUndefined();
    expect(result.value.ingredients[0]).toEqual({
      amount: 100,
      unit: 'g',
      name: 'weiße Bohnen',
      group: 'Eintopf',
    });
    expect(result.value.ingredients[3]).toMatchObject({ name: 'Thymian', group: 'Würzen' });
    expect(result.findings).toEqual([
      { level: 'warning', path: 'images', code: 'images-skipped', params: { count: 1 } },
    ]);
  });

  it('rejects an empty or missing title', () => {
    for (const title of ['  ', undefined]) {
      const result = melaToDraft({ ...fixture(), title });
      expect(result).toEqual({
        ok: false,
        findings: [{ level: 'error', path: 'title', code: 'missing-title' }],
      });
    }
  });

  it('rejects input that is not an object or has wrong field types', () => {
    expect(melaToDraft('text').ok).toBe(false);
    expect(melaToDraft({ title: 5 }).ok).toBe(false);
  });

  it('builds the key from the link, then from the title, when there is no id', () => {
    const base = { title: 'Erfundene Brühe' };
    const withLink = melaToDraft({ ...base, link: 'https://example.org/x/?utm_source=a' });
    const withoutLink = melaToDraft({ ...base, link: 'ftp://example.org/x' });
    expect(withLink.ok && withLink.value.source.key).toBe('mela:https://example.org/x');
    expect(withoutLink.ok && withoutLink.value.source).toEqual({
      kind: 'mela',
      key: 'mela:erfundene brühe',
    });
  });

  it('keeps only http and https links as the url', () => {
    const result = melaToDraft({ ...fixture(), link: 'javascript:alert(1)' });
    expect(result.ok && result.value.source.url).toBeUndefined();
  });

  it('is deterministic', () => {
    expect(melaToDraft(fixture())).toEqual(melaToDraft(fixture()));
  });
});

describe('parseFreeDuration', () => {
  it.each([
    ['15 min', 15],
    ['15 Min.', 15],
    ['1 h 30 min', 90],
    ['1 Std. 30 Min.', 90],
    ['1:30', 90],
    ['90', 90],
    ['2 Stunden', 120],
    ['etwa eine Weile', undefined],
    ['', undefined],
    ['99999', undefined],
  ])('reads %j as %j', (text, minutes) => {
    expect(parseFreeDuration(text)).toBe(minutes);
  });
});
