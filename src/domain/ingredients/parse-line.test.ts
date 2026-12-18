// Tests reading of ingredient lines (ADR-010).
import { describe, expect, it } from 'vitest';
import { parseIngredientLine, parseIngredientLines } from './parse-line.ts';

describe('parseIngredientLine', () => {
  it.each([
    ['2 Zweige Thymian', { amount: 2, unit: 'zweig', name: 'Thymian' }],
    ['3 Stiele Basilikum', { amount: 3, unit: 'zweig', name: 'Basilikum' }],
    ['2 Blätter Lorbeer', { amount: 2, unit: 'blatt', name: 'Lorbeer' }],
    [
      '2 Stangen Staudensellerie, in Scheiben',
      { amount: 2, unit: 'stange', name: 'Staudensellerie', note: 'in Scheiben' },
    ],
    ['1 Knolle Knoblauch', { amount: 1, name: 'Knolle Knoblauch' }],
    ['Saft von 1 Zitrone', { amount: 1, name: 'Zitrone', note: 'Saft' }],
    ['Saft einer Limette', { amount: 1, name: 'Limette', note: 'Saft' }],
    ['Abrieb von ½ Bio-Zitrone', { amount: 0.5, name: 'Bio-Zitrone', note: 'Abrieb' }],
    ['Saft und Abrieb von 2 Orangen', { amount: 2, name: 'Orangen', note: 'Saft und Abrieb' }],
    [
      'Schale einer Zitrone, fein gerieben',
      { amount: 1, name: 'Zitrone', note: 'Schale, fein gerieben' },
    ],
    ['Saft von Zitronen', { name: 'Saft von Zitronen' }],
    ['Saftschinken', { name: 'Saftschinken' }],
    ['1 Zitrone, Saft', { amount: 1, name: 'Zitrone', note: 'Saft' }],
  ])('reads K10 line %s', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });

  it.each([
    ['1.000 g Mehl', { amount: 1000, unit: 'g', name: 'Mehl' }],
    ['1.5 kg Kartoffeln', { amount: 1.5, unit: 'kg', name: 'Kartoffeln' }],
    ['200 g Mehl', { amount: 200, unit: 'g', name: 'Mehl' }],
    ['200g Mehl', { amount: 200, unit: 'g', name: 'Mehl' }],
    [
      '1,5 kg Kartoffeln, festkochend',
      { amount: 1.5, unit: 'kg', name: 'Kartoffeln', note: 'festkochend' },
    ],
    ['1/2 TL Salz', { amount: 0.5, unit: 'tl', name: 'Salz' }],
    ['½ Bund Petersilie', { amount: 0.5, unit: 'bund', name: 'Petersilie' }],
    ['1 ½ EL Öl', { amount: 1.5, unit: 'el', name: 'Öl' }],
    ['1½ EL Öl', { amount: 1.5, unit: 'el', name: 'Öl' }],
    ['1 1/2 EL Öl', { amount: 1.5, unit: 'el', name: 'Öl' }],
    ['2-3 Zwiebeln', { amount: 2, amountMax: 3, name: 'Zwiebeln' }],
    ['2 – 3 Knoblauchzehen', { amount: 2, amountMax: 3, name: 'Knoblauchzehen' }],
    ['2 bis 3 Möhren', { amount: 2, amountMax: 3, name: 'Möhren' }],
    ['Salz und Pfeffer', { name: 'Salz und Pfeffer' }],
    ['3 Eier (Größe M)', { amount: 3, name: 'Eier', note: 'Größe M' }],
    ['1 Dose Tomaten (400 g)', { amount: 1, unit: 'dose', name: 'Tomaten', note: '400 g' }],
    ['1 Prise Zucker', { amount: 1, unit: 'prise', name: 'Zucker' }],
    ['4 Stück Lachsfilet', { amount: 4, unit: 'stueck', name: 'Lachsfilet' }],
    [
      '250 ml Milch, lauwarm (nicht heiß)',
      { amount: 250, unit: 'ml', name: 'Milch', note: 'lauwarm, nicht heiß' },
    ],
    ['1 Liter Brühe', { amount: 1, unit: 'l', name: 'Brühe' }],
    ['2 Pck. Vanillezucker', { amount: 2, unit: 'packung', name: 'Vanillezucker' }],
    ['1 große Zwiebel', { amount: 1, name: 'große Zwiebel' }],
    ['0,25 l Sahne', { amount: 0.25, unit: 'l', name: 'Sahne' }],
    ['0.25 l Sahne', { amount: 0.25, unit: 'l', name: 'Sahne' }],
    ['2 Flaschen Bier', { amount: 2, unit: 'flasche', name: 'Bier' }],
    ['1 Fl. Weißwein', { amount: 1, unit: 'flasche', name: 'Weißwein' }],
    ['⅓ Tasse Zucker', { amount: 1 / 3, unit: 'tasse', name: 'Zucker' }],
    ['3', { name: '3' }],
    ['200 g', { name: '200 g' }],
    ['0 g Salz', { name: '0 g Salz' }],
    ['1/0 EL Salz', { name: '1/0 EL Salz' }],
    ['12/0 EL Salz', { name: '12/0 EL Salz' }],
  ])('%s', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });

  it('returns nothing for a blank line', () => {
    expect(parseIngredientLine('   ')).toBeUndefined();
    expect(parseIngredientLine('')).toBeUndefined();
  });

  it('keeps a falling range as a single amount', () => {
    expect(parseIngredientLine('3-2 Eier')).toEqual({ amount: 3, name: '-2 Eier' });
  });

  it('cuts a long name to 200 characters', () => {
    expect(parseIngredientLine(`1 ${'a'.repeat(300)}`)?.name).toHaveLength(200);
  });
});

describe('parseIngredientLines', () => {
  it('sets groups from "Name:" and "# Name" lines', () => {
    expect(parseIngredientLines('Für den Teig:\n200 g Mehl\n\n# Belag\n2 Äpfel')).toEqual([
      { amount: 200, unit: 'g', name: 'Mehl', group: 'Für den Teig' },
      { amount: 2, name: 'Äpfel', group: 'Belag' },
    ]);
  });

  it('handles Windows line endings and a lone # that ends a group', () => {
    expect(parseIngredientLines('Teig:\r\n1 Ei\r\n#\r\nSalz')).toEqual([
      { amount: 1, name: 'Ei', group: 'Teig' },
      { name: 'Salz' },
    ]);
  });

  it('returns nothing for empty text', () => {
    expect(parseIngredientLines('')).toEqual([]);
  });
});
