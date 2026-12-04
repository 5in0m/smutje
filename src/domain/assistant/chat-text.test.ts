// Tests the text for a chat: what it contains, what never goes in, and the cut at 40 000 characters (Z4).
import { describe, expect, it } from 'vitest';
import { buildChatText, CHAT_TEXT_MAX, type ChatTextInput } from './chat-text.ts';

const input: ChatTextInput = {
  today: '2026-11-25',
  slots: [{ date: '2026-11-26', mealId: 'abend', mealName: 'Abendessen' }],
  household: { persons: 3, diet: { diets: [{ diet: 'vegetarisch', count: 1 }], avoid: [] } },
  pantry: [
    {
      name: 'Kürbis',
      amount: 1,
      unit: 'Stk',
      bestBefore: '2026-11-27',
      expiring: true,
      leftoverPortions: null,
    },
    {
      name: 'Linsensuppe',
      amount: null,
      unit: null,
      bestBefore: '2026-11-28',
      expiring: false,
      leftoverPortions: 2,
    },
  ],
  plan: [{ date: '2026-11-25', mealId: 'abend', title: 'Pizza' }],
  shopping: [{ name: 'Milch', amount: 1, unit: 'l' }],
  inSeason: ['Kürbis', 'Rosenkohl'],
  candidates: [
    { id: 'r-1', title: 'Kürbissuppe', tags: ['suppe'], minutes: 30 },
    { id: 'r-2', title: 'Linsen\nmit Spätzle', tags: [], minutes: null },
  ],
};

describe('buildChatText', () => {
  it('names the format, the places and every candidate', () => {
    const { text, truncated } = buildChatText(input);
    expect(truncated).toBe(false);
    expect(text).toContain('smutje.plan-proposal');
    expect(text).toContain('2026-11-26 Abendessen (mealId abend)');
    expect(text).toContain('Haushalt: 3 Personen. Ernährung: vegetarisch (1).');
    expect(text).toContain('Läuft bald ab: Kürbis (bis 2026-11-27)');
    expect(text).toContain('Reste: Linsensuppe (2 Portionen)');
    expect(text).toContain('Vorrat: Kürbis 1 Stk, Linsensuppe');
    expect(text).toContain('Schon geplant: 2026-11-25 abend: Pizza');
    expect(text).toContain('Auf der Einkaufsliste: Milch 1 l');
    expect(text).toContain('Hat Saison: Kürbis, Rosenkohl');
    for (const candidate of input.candidates) expect(text).toContain(candidate.id);
    expect(text).toContain('r-2 · Linsen mit Spätzle · – · ');
    expect(text).not.toContain('Testperson');
  });

  it('leaves out the parts of an area that is off', () => {
    const { text } = buildChatText({
      today: input.today,
      slots: input.slots,
      household: { persons: 3 },
      inSeason: input.inSeason,
      candidates: input.candidates,
    });
    for (const label of [
      'Vorrat:',
      'Reste:',
      'Läuft bald ab:',
      'Schon geplant:',
      'Einkaufsliste:',
    ]) {
      expect(text).not.toContain(label);
    }
    expect(text).not.toContain('Ernährung');
  });

  it('cuts recipes from the end first when 2000 candidates are too many', () => {
    const candidates = Array.from({ length: 2000 }, (_, n) => ({
      id: `r-${String(n)}`,
      title: `Gericht Nummer ${String(n)} mit langem Namen`,
      tags: ['a', 'b'],
      minutes: 20,
    }));
    const { text, truncated } = buildChatText({ ...input, candidates });
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(CHAT_TEXT_MAX);
    expect(text).toContain('r-0 ·');
    expect(text).not.toContain('r-1999 ·');
    expect(text).toContain('Vorrat:');
  });

  it('drops the pantry, then the plan, when even without recipes it is too long', () => {
    const pantry = Array.from({ length: 3000 }, (_, n) => ({
      name: `Vorrat ${String(n)} mit einem sehr langen Namen`,
      amount: 1,
      unit: 'Stk',
      bestBefore: null,
      expiring: false,
      leftoverPortions: null,
    }));
    const { text, truncated } = buildChatText({ ...input, pantry });
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(CHAT_TEXT_MAX);
    expect(text).not.toContain('Vorrat:');
    expect(text).toContain('Schon geplant:');
    expect(text).toContain('r-1 ·');
  });
});
