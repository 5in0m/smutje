// Tests reading the Markdown export of Mela, using an invented fixture (ADR-010).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { markdownToMela } from './markdown.ts';
import { melaToDraft } from './recipe.ts';

const fixture = readFileSync(new URL('./fixtures/einfach.md', import.meta.url), 'utf8');

describe('markdownToMela', () => {
  it('reads the parts of the export', () => {
    expect(markdownToMela(fixture)).toEqual({
      title: 'Erfundene Kürbissuppe',
      text: 'Eine erfundene Suppe für die Tests.',
      link: 'https://example.org/kuerbis?utm_source=x',
      yield: '2',
      ingredients: '# Suppe\n400 g Kürbis\n1/2 EL Butter\nSalz\n# Topping\n2 EL Kürbiskerne',
      instructions: 'Kürbis würfeln und weich kochen.\nPürieren und salzen.',
      notes: 'Tipp\nSchmeckt am nächsten Tag besser.',
    });
  });

  it('becomes a draft with a key from the link', () => {
    const result = melaToDraft(markdownToMela(fixture));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      title: 'Erfundene Kürbissuppe',
      sourceServings: 2,
      source: { kind: 'mela', key: 'mela:https://example.org/kuerbis' },
    });
    expect(result.value.ingredients[1]).toEqual({
      amount: 0.25,
      unit: 'el',
      name: 'Butter',
      group: 'Suppe',
    });
    expect(result.findings).toEqual([]);
  });

  it('survives text without any structure', () => {
    const result = melaToDraft(markdownToMela('nur ein Satz'));
    expect(result.ok).toBe(false);
  });
});
