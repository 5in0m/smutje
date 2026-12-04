// „Wird knapp“ on „Heute“: the rows for what runs short and the line each one puts on the shopping list (P34, step V11, ADR-053).
import type { ShortItem } from '../domain/model/keep.ts';
import { lineKey } from '../domain/model/shopping.ts';
import type { UnitCode } from '../domain/model/units.ts';
import { isPackUnit } from '../domain/model/keep.ts';
import { de, fill } from './i18n/de.ts';
import { packUnitText } from './product-form.ts';
import { amountText } from './recipe-display.ts';
import type { AddChoice } from './shopping-view.ts';

export interface KeepRow {
  foodId: string;
  name: string;
  /** „noch 2 Packungen“, or „Keins mehr da“ without a minimum. */
  text: string;
  /** What the button puts on the list: the food with the missing amount. */
  choice: AddChoice;
  /** Key the line gets; the same one as a line of the same food and unit. */
  key: string;
}

/** „2 Packungen“ for a pack unit, else „500 g“. */
function missingText(amount: number, unit: UnitCode): string {
  if (isPackUnit(unit) && unit in de.packUnit) {
    return `${amountText({ amount, name: '' }).trim()} ${packUnitText(unit as keyof typeof de.packUnit, amount)}`;
  }
  return amountText({ amount, unit, name: '' });
}

/** One row per food that runs short, in the order given (by name); no limit, what is short should be seen. */
export function keepRows(short: readonly ShortItem[]): KeepRow[] {
  return short.map(({ food, missing }) => {
    const choice: AddChoice =
      missing === undefined
        ? { name: food.name, foodId: food.id }
        : { name: food.name, foodId: food.id, amount: missing.amount, unit: missing.unit };
    return {
      foodId: food.id,
      name: food.name,
      text:
        missing === undefined
          ? de.today.keepEmpty
          : fill(de.today.keepMissing, { amount: missingText(missing.amount, missing.unit) }),
      choice,
      key: lineKey({
        name: food.name,
        foodId: food.id,
        ...(missing === undefined ? {} : { unit: missing.unit }),
      }),
    };
  });
}
