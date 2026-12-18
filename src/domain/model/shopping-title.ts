// The title of a shopping line as plain text for outside (Reminders, later Google Tasks): amount, unit and name, with packs „2 × Spaghetti 500 g“; never product, price or store (T8, ADR-025).
import { formatIngredientLine, type PieceName } from '../ingredients/format-line.ts';
import { largeUnit } from './package.ts';
import type { ShoppingLine } from './schema.ts';

/** „500 g“ or „1,5 l“: an amount with its unit, without a name. */
function quantity(amount: number, unit: ShoppingLine['unit']): string {
  return formatIngredientLine({ name: '', amount, ...(unit === undefined ? {} : { unit }) }).trim();
}

/**
 * „500 g Tomaten“, „3 Zwiebeln“, „Salz“; with packs of a product with fill „2 × Spaghetti 500 g“,
 * without fill „2 × Spaghetti“. The name is the line's own, never the product's.
 */
export function shoppingLineTitle(line: ShoppingLine, piece?: PieceName): string {
  if (line.packs !== undefined) {
    const head = `${String(line.packs)} × ${line.name}`;
    if (line.pack === undefined) return head;
    const pack = largeUnit(line.pack.amount, line.pack.unit);
    return `${head} ${quantity(pack.amount, pack.unit)}`;
  }
  return formatIngredientLine(
    {
      name: line.name,
      ...(line.amount === undefined ? {} : { amount: line.amount }),
      ...(line.unit === undefined ? {} : { unit: line.unit }),
    },
    piece,
  );
}
