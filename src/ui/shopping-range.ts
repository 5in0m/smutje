// Range of the shopping list: the default in the dialog and the line above the list (P58, E20, ADR-074).
import { de, fill } from './i18n/de.ts';
import { addDays } from './pantry-form.ts';
import { planDayLabel } from './recipe-plan-info.ts';

/** The stored range; if it ended before `today`, today to today + 6. */
export function defaultRange(
  list: { from: string; to: string },
  today: string,
): { from: string; to: string } {
  if (list.to < today) return { from: today, to: addDays(today, 6) };
  return { from: list.from, to: list.to };
}

/** „Plan vom Do. 17.12. bis So. 20.12.“, for one day „Plan für Do. 17.12.“ */
export function rangeText(from: string, to: string): string {
  if (from === to) return fill(de.shopping.rangeOne, { tag: planDayLabel(from, '') });
  return fill(de.shopping.range, { von: planDayLabel(from, ''), bis: planDayLabel(to, '') });
}
