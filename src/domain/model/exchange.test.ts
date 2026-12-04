// Tests the exchange format: round trip, order, size limit, bad input (ADR-008).
import { describe, expect, it } from 'vitest';
import { demoRecipes } from './demo.ts';
import { MAX_EXCHANGE_CHARS, parseExchange, toExchange } from './exchange.ts';
import type { Recipe } from './schema.ts';

const withIds = (): Recipe[] =>
  demoRecipes.map((recipe, i) => ({
    ...recipe,
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    status: i % 2 === 0 ? 'approved' : 'review',
  }));

describe('exchange', () => {
  it('survives a round trip with id and status', () => {
    const recipes = withIds();
    const result = parseExchange(JSON.stringify(toExchange(recipes)));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(toExchange(recipes));
    if (result.ok) expect(result.value.recipes).toHaveLength(recipes.length);
  });

  it('sorts by title, then by id', () => {
    const [a, b, c] = withIds() as [Recipe, Recipe, Recipe];
    const first = { ...a, title: 'Zebra' };
    const second = { ...b, title: 'Ähre' };
    const third = { ...c, title: 'Ähre', id: '00000000-0000-4000-8000-000000000000' };
    const titles = toExchange([first, second, third]).recipes.map((r) => r.id);
    expect(titles).toEqual([third.id, second.id, first.id]);
  });

  it('refuses too long input without parsing it', () => {
    const result = parseExchange('x'.repeat(MAX_EXCHANGE_CHARS + 1));
    expect(result).toEqual({
      ok: false,
      findings: [{ level: 'error', path: '', code: 'too-large' }],
    });
  });

  it('reads version 1 without the new fields', () => {
    const [recipe] = demoRecipes as [Recipe, ...Recipe[]];
    const result = parseExchange(
      JSON.stringify({ format: 'smutje.recipes', version: 1, recipes: [recipe] }),
    );
    expect(result.ok).toBe(true);
  });

  it('writes version 2 and keeps both note fields in a round trip', () => {
    const [recipe] = withIds() as [Recipe, ...Recipe[]];
    const noted: Recipe = {
      ...recipe,
      steps: ['a', 'b'],
      stepNotes: [{ step: 1, text: 'Bei uns 10 Minuten länger' }],
      kitchenNotes: 'Mehr Salz.',
    };
    const exchange = toExchange([noted]);
    expect(exchange.version).toBe(2);
    const result = parseExchange(JSON.stringify(exchange));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(exchange);
  });

  it('refuses version 3', () => {
    const result = parseExchange(
      JSON.stringify({ format: 'smutje.recipes', version: 3, recipes: [] }),
    );
    expect(result.ok).toBe(false);
  });

  it('reports broken JSON', () => {
    expect(parseExchange('{').findings).toEqual([{ level: 'error', path: '', code: 'bad-json' }]);
  });

  it('refuses a foreign format', () => {
    const result = parseExchange(JSON.stringify({ format: 'other', version: 1, recipes: [] }));
    expect(result.findings).toEqual([{ level: 'error', path: 'format', code: 'invalid_value' }]);
  });
});
