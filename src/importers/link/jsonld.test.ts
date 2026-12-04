// Tests reading recipes from JSON-LD in invented pages (fixtures use example.org).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractRecipeFromHtml, MAX_HTML_CHARS } from './jsonld.ts';

const page = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('extractRecipeFromHtml', () => {
  it('reads a simple recipe and converts it to one person', () => {
    const draft = extractRecipeFromHtml(
      page('einfach.html'),
      'https://example.org/rezepte/linsensuppe?utm_source=x#top',
    );
    expect(draft).toMatchObject({
      title: 'Erfundene Linsensuppe',
      basis: { kind: 'person' },
      sourceServings: 4,
      reviewNotes: [],
      steps: ['Linsen und Gemüse in der Brühe kochen.', 'Mit Salz abschmecken.'],
      prepMinutes: 15,
      cookMinutes: 20,
      totalMinutes: 35,
      tags: ['Suppe', 'vegan', 'schnell', 'Hauptgericht'],
      source: {
        kind: 'link',
        url: 'https://example.org/rezepte/linsensuppe?utm_source=x#top',
        key: 'https://example.org/rezepte/linsensuppe',
      },
    });
    expect(draft?.ingredients).toHaveLength(5);
    expect(draft?.ingredients[0]).toEqual({ amount: 62.5, unit: 'g', name: 'rote Linsen' });
    expect(draft?.ingredients[4]).toEqual({ name: 'Salz' });
  });

  it('finds the recipe in a graph with several types and reads sections and fixed yields', () => {
    const draft = extractRecipeFromHtml(page('graph.html'), 'https://example.org/apfelkuchen');
    expect(draft).toMatchObject({
      title: 'Erfundener Apfelkuchen & Streusel',
      basis: { kind: 'fixed', amount: 12, unit: 'Stück' },
      steps: ['Teig kneten.', 'Äpfel schneiden.', 'Backen.'],
      totalMinutes: 75,
      notes: 'Ein erfundener Kuchen.',
    });
    expect(draft?.sourceServings).toBeUndefined();
    expect(draft?.ingredients[0]).toEqual({ amount: 300, unit: 'g', name: 'Mehl' });
  });

  it('returns nothing for a page without a recipe', () => {
    expect(
      extractRecipeFromHtml(page('ohne-rezept.html'), 'https://example.org/x'),
    ).toBeUndefined();
  });

  it('skips a broken block and uses the next one', () => {
    expect(extractRecipeFromHtml(page('kaputt.html'), 'https://example.org/reis')?.title).toBe(
      'Erfundener Reis',
    );
  });

  it('keeps no markup from a hostile page', () => {
    const draft = extractRecipeFromHtml(page('boese.html'), 'https://example.org/brot');
    expect(draft?.title).toBe('Erfundenes Brot');
    expect(draft?.ingredients[0]).toEqual({ amount: 125, unit: 'g', name: 'Mehl' });
    expect(draft?.sourceServings).toBe(4);
    expect(draft?.reviewNotes).toEqual([
      { path: 'basis', code: 'basis', text: 'Personenzahl fehlt, 4 angenommen' },
    ]);
    const json = JSON.stringify(draft);
    expect(json).not.toContain('<');
    expect(json).not.toContain('script');
  });

  it('refuses a page over the size limit', () => {
    expect(
      extractRecipeFromHtml('a'.repeat(MAX_HTML_CHARS + 1), 'https://example.org/x'),
    ).toBeUndefined();
  });

  it('returns nothing when the draft is invalid', () => {
    const html = '<script type="application/ld+json">{"@type":"Recipe","name":""}</script>';
    expect(extractRecipeFromHtml(html, 'https://example.org/x')).toBeUndefined();
  });
});
