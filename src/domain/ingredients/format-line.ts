// Writes ingredients back as text lines, the counterpart of parse-line.ts (ARCHITECTURE.md §6, ADR-010, ADR-072).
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
  zweig: 'Zweig',
  blatt: 'Blatt',
  stange: 'Stange',
};

/** Plural where it differs from the singular (K10, ADR-072). */
const UNIT_PLURALS: Readonly<Partial<Record<UnitCode, string>>> = {
  prise: 'Prisen',
  zehe: 'Zehen',
  scheibe: 'Scheiben',
  dose: 'Dosen',
  packung: 'Packungen',
  flasche: 'Flaschen',
  tasse: 'Tassen',
  zweig: 'Zweige',
  blatt: 'Blätter',
  stange: 'Stangen',
};

/** „Zehe“ or „Zehen“: the plural above 1 or with a range (K10). */
export function unitWord(unit: UnitCode, amount: number, amountMax?: number): string {
  const many = amount > 1 || amountMax !== undefined;
  return (many ? UNIT_PLURALS[unit] : undefined) ?? UNIT_LABELS[unit];
}

/** Whole numbers without decimals, otherwise a decimal comma and at most 2 places: `1,5`, `0,33`. */
export function formatAmount(amount: number): string {
  return String(Math.round(amount * 100) / 100).replace('.', ',');
}

/** The name of a whole piece of a food: „Knolle“ / „Knollen“ (K11, ADR-073). */
export interface PieceName {
  one: string;
  many: string;
}

/** A line of text; with `piece` a Stück reads as the name of the piece („2 Knollen Knoblauch“). */
export function formatIngredientLine(ingredient: Ingredient, piece?: PieceName): string {
  const parts: string[] = [];
  if (ingredient.amount !== undefined) {
    const max = ingredient.amountMax === undefined ? '' : `–${formatAmount(ingredient.amountMax)}`;
    parts.push(`${formatAmount(ingredient.amount)}${max}`);
    if (ingredient.unit !== undefined)
      parts.push(
        ingredient.unit === 'stueck' && piece !== undefined
          ? ingredient.amount > 1 || ingredient.amountMax !== undefined
            ? piece.many
            : piece.one
          : unitWord(ingredient.unit, ingredient.amount, ingredient.amountMax),
      );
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
