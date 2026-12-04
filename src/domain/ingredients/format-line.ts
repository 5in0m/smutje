// Writes ingredients back as text lines, the counterpart of parse-line.ts (ARCHITECTURE.md §6, ADR-010).
import type { Ingredient } from '../model/schema.ts';
import type { UnitCode } from '../model/units.ts';

const UNIT_LABELS: Readonly<Record<UnitCode, string>> = {
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'l',
  tl: 'TL',
  el: 'EL',
  prise: 'Prise',
  stueck: 'Stück',
  bund: 'Bund',
  zehe: 'Zehe',
  scheibe: 'Scheibe',
  dose: 'Dose',
  packung: 'Packung',
  becher: 'Becher',
  flasche: 'Flasche',
  tasse: 'Tasse',
  handvoll: 'Handvoll',
};

/** Whole numbers without decimals, otherwise a decimal comma and at most 2 places: `1,5`, `0,33`. */
export function formatAmount(amount: number): string {
  return String(Math.round(amount * 100) / 100).replace('.', ',');
}

export function formatIngredientLine(ingredient: Ingredient): string {
  const parts: string[] = [];
  if (ingredient.amount !== undefined) {
    const max = ingredient.amountMax === undefined ? '' : `–${formatAmount(ingredient.amountMax)}`;
    parts.push(`${formatAmount(ingredient.amount)}${max}`);
    if (ingredient.unit !== undefined) parts.push(UNIT_LABELS[ingredient.unit]);
  }
  parts.push(ingredient.name);
  const line = parts.join(' ');
  return ingredient.note === undefined ? line : `${line}, ${ingredient.note}`;
}

/** A line `<group>:` at each change of group; a lone `#` ends a group, so the text reads back the same. */
export function formatIngredientLines(ingredients: readonly Ingredient[]): string {
  const lines: string[] = [];
  let group: string | undefined;
  for (const ingredient of ingredients) {
    if (ingredient.group !== group) {
      group = ingredient.group;
      if (lines.length > 0) lines.push('');
      lines.push(group === undefined ? '#' : `${group}:`);
    }
    lines.push(formatIngredientLine(ingredient));
  }
  return lines.join('\n');
}
