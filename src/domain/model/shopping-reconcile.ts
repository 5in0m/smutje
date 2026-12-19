// Matching the one shopping list with freshly computed lines: own open lines stay, bought ones go with a new range, bought lines needed again are open again, conflicts stay, an open line with an own amount keeps it (P58, E18, E22, ADR-074, ADR-075).
import type { ShoppingLine } from './schema.ts';
import { sameLine, sortLines, type ListDiff } from './shopping.ts';
import { packsOfFields } from './shopping-product.ts';

export interface ReconcileInput {
  /** The lines of the current list. */
  current: readonly ShoppingLine[];
  /** Status per key from the events of the current list (`statusByKey`); a missing key is `planned`. */
  status: ReadonlyMap<string, string>;
  /** The lines `buildShoppingList` computes for the (new) range. */
  fresh: readonly ShoppingLine[];
  /** `from` or `to` differ from the stored range. */
  rangeChanged: boolean;
  /** Timestamp of the command; becomes `openedAt` of new and reopened lines. */
  now: string;
}

export interface Reconciled {
  /** The new lines, sorted with `sortLines`. */
  lines: ShoppingLine[];
  /** Keys whose events go: lines that drop or are open again. */
  resetKeys: string[];
  diff: ListDiff;
}

/** The fresh line with the own amount of the old one; `planAmount` is what the plan computes now, packs follow the own amount (E22, ADR-075). */
function withOwnAmount(fresh: ShoppingLine, old: ShoppingLine): ShoppingLine {
  const next: ShoppingLine = { ...fresh };
  delete next.amount;
  delete next.unit;
  const own: ShoppingLine = {
    ...next,
    ...(old.amount === undefined ? {} : { amount: old.amount }),
    ...(old.unit === undefined ? {} : { unit: old.unit }),
    planAmount: {
      ...(fresh.amount === undefined ? {} : { amount: fresh.amount }),
      ...(fresh.unit === undefined ? {} : { unit: fresh.unit }),
    },
  };
  if (fresh.packs === undefined) return own;
  const packs =
    old.amount === undefined
      ? 1
      : (packsOfFields({ amount: old.amount, unit: old.unit }, fresh) ?? 1);
  return { ...own, packs };
}

const withoutPlanAmount = (line: ShoppingLine): ShoppingLine => {
  const bare = { ...line };
  delete bare.planAmount;
  return bare;
};

const merge = (fresh: ShoppingLine, old: ShoppingLine): ShoppingLine => ({
  ...(old.planAmount === undefined ? fresh : withOwnAmount(fresh, old)),
  manual: old.manual || fresh.manual,
  ...(old.addedAt === undefined ? {} : { addedAt: old.addedAt }),
  ...(old.openedAt === undefined ? {} : { openedAt: old.openedAt }),
});

const canReopen = (fresh: ShoppingLine): boolean =>
  fresh.foodId !== undefined && fresh.amount !== undefined && !fresh.inPantry;

/**
 * Per key (L stored line, F fresh line, S status), see the table in docs/PLAN.md, E18, and ADR-074:
 * new key: added · conflict: stays (F's amount wins) · done (bought/discarded) with a new range:
 * open again with F (its own amount is dropped), or gone without F · done in the same range: open again only if F has a food,
 * an amount, is not in the pantry and differs · open: F wins, but an own amount (`planAmount`) stays; own lines stay without F, plan lines go.
 */
export function reconcileLines(input: ReconcileInput): Reconciled {
  const { current, status, fresh, rangeChanged, now } = input;
  const old = new Map(current.map((line) => [line.key, line]));
  const next = new Map(fresh.map((line) => [line.key, line]));
  const kept: ShoppingLine[] = [];
  const resetKeys: string[] = [];
  const added: ShoppingLine[] = [];
  const reopened: ShoppingLine[] = [];
  const changed: { before: ShoppingLine; after: ShoppingLine }[] = [];
  const removed: ShoppingLine[] = [];

  const reopen = (line: ShoppingLine, was: ShoppingLine): void => {
    const result = { ...merge(line, withoutPlanAmount(was)), openedAt: now };
    kept.push(result);
    reopened.push(result);
    resetKeys.push(was.key);
  };
  const stay = (result: ShoppingLine, was: ShoppingLine): void => {
    kept.push(result);
    if (!sameLine(was, result)) changed.push({ before: was, after: result });
  };

  for (const f of fresh) {
    const l = old.get(f.key);
    if (l === undefined) {
      const line = { ...f, openedAt: now };
      kept.push(line);
      added.push(line);
      continue;
    }
    const s = status.get(l.key) ?? 'planned';
    if (s === 'conflict') stay(merge(f, l), l);
    else if (s === 'bought' || s === 'discarded') {
      if (rangeChanged) reopen(f, l);
      else if (canReopen(f) && !sameLine(l, merge(f, l))) reopen(f, l);
      else stay(merge(f, l), l);
    } else stay(merge(f, l), l);
  }
  for (const l of current) {
    if (next.has(l.key)) continue;
    const s = status.get(l.key) ?? 'planned';
    if (s === 'conflict') kept.push(l);
    else if (s === 'bought' || s === 'discarded') {
      if (rangeChanged) {
        removed.push(l);
        resetKeys.push(l.key);
      } else kept.push(l);
    } else if (l.manual) kept.push(l);
    else {
      removed.push(l);
      resetKeys.push(l.key);
    }
  }

  const lines = sortLines(kept);
  const order = new Map(lines.map((line, index) => [line.key, index]));
  const position = (key: string): number => order.get(key) ?? 0;
  const byOrder = (a: string, b: string): number => position(a) - position(b);
  return {
    lines,
    resetKeys,
    diff: {
      added: added.sort((a, b) => byOrder(a.key, b.key)),
      reopened: reopened.sort((a, b) => byOrder(a.key, b.key)),
      changed: changed.sort((a, b) => byOrder(a.after.key, b.after.key)),
      removed: current.filter((line) => removed.includes(line)),
    },
  };
}
