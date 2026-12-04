// Use cases of the week plan: list, create, update (also to move), delete; every change is one command (ARCHITECTURE.md §5, ADR-007).
import type { PlanEntryEntry } from '../domain/contract/plan.ts';
import { entryDefaults } from '../domain/model/meal-time.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { planEntrySchema, type PlanEntry } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getRecipe } from './recipes.ts';
import { getSettings } from './settings.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Valid entries from `from` to `to` (both inclusive, `to` open when missing) by date, meal order, id; invalid documents are counted. */
export function listPlan(
  store: DocumentStore,
  range: { from: string; to?: string | undefined },
): { entries: PlanEntryEntry[]; invalid: number } {
  const meals = getSettings(store).meals.map((meal) => meal.id);
  const mealIndex = (id: string): number => {
    const index = meals.indexOf(id);
    return index < 0 ? meals.length : index;
  };
  const entries: PlanEntryEntry[] = [];
  let invalid = 0;
  for (const doc of store.list('plan-entry')) {
    const parsed = planEntrySchema.safeParse(doc.data);
    if (!parsed.success) {
      invalid += 1;
      continue;
    }
    const { date } = parsed.data;
    if (date < range.from || (range.to !== undefined && date > range.to)) continue;
    entries.push({ entry: parsed.data, version: doc.version });
  }
  entries.sort(
    (a, b) =>
      compareText(a.entry.date, b.entry.date) ||
      mealIndex(a.entry.mealId) - mealIndex(b.entry.mealId) ||
      compareText(a.entry.id, b.entry.id),
  );
  return { entries, invalid };
}

export function listPlanFrom(
  store: DocumentStore,
  fromDate: string,
): { entries: PlanEntryEntry[]; invalid: number } {
  return listPlan(store, { from: fromDate });
}

type Kept = Pick<PlanEntry, 'cooked' | 'cookLog' | 'origin' | 'leftoverId'>;

/** The request without the fields only the server sets. */
function requestFields(input: unknown): Record<string, unknown> {
  // `cooked`, `cookLog` and `origin` come only from the stored entry, never from the request.
  return Object.fromEntries(
    Object.entries(typeof input === 'object' && input !== null ? input : {}).filter(
      ([key]) => key !== 'cookLog' && key !== 'origin',
    ),
  );
}

/** The entry as the schema reads it, plus findings for an unknown meal, recipe or person, or a multiple without fixed basis. */
function check(
  store: DocumentStore,
  id: string,
  base: Record<string, unknown>,
  kept: Kept,
): { ok: true; entry: PlanEntry } | { ok: false; findings: Finding[] } {
  const checked = validate(planEntrySchema, { ...base, id, ...kept });
  if (!checked.ok) return checked;
  const findings: Finding[] = [];
  const { mealId, recipeId, multiple, personIds } = checked.value;
  if (!getSettings(store).meals.some((meal) => meal.id === mealId)) {
    findings.push({ level: 'error', path: 'mealId', code: 'unknown-meal' });
  }
  (personIds ?? []).forEach((personId, index) => {
    if (store.get('person', personId) === undefined) {
      findings.push({ level: 'error', path: `personIds.${String(index)}`, code: 'unknown-person' });
    }
  });
  const recipe = recipeId === undefined ? undefined : getRecipe(store, recipeId);
  if (recipeId !== undefined && recipe === undefined) {
    findings.push({ level: 'error', path: 'recipeId', code: 'unknown-recipe' });
  }
  if (multiple !== undefined && recipe !== undefined && recipe.recipe.basis.kind !== 'fixed') {
    findings.push({ level: 'error', path: 'multiple', code: 'multiple-needs-fixed' });
  }
  return findings.length > 0 ? { ok: false, findings } : { ok: true, entry: checked.value };
}

function put(entry: PlanEntry, expectedVersion: number | null): WriteOp {
  return { type: 'put', kind: 'plan-entry', id: entry.id, expectedVersion, data: entry };
}

/** `cooked` is always `false` for a new entry (E3 sets it); missing time and minutes come from the meal's window (M1). */
export function createPlanEntry(
  store: DocumentStore,
  ctx: CommandContext,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  const id = ctx.newId();
  const base = requestFields(input);
  const meal = getSettings(store).meals.find((m) => m.id === base['mealId']);
  const defaults = meal === undefined ? {} : entryDefaults(meal);
  const checked = check(store, id, { ...defaults, ...base }, { cooked: false });
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write({ command: 'plan.create', by: ctx.by, at: ctx.now }, [
    put(checked.entry, null),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

const BY_HAND = ['recipeId', 'text', 'date', 'mealId'] as const;

/**
 * Also moves an entry (new `date` and `mealId`); `cooked`, `cookLog` and, without a recipe,
 * `leftoverId` stay as stored.
 * An entry Smutje planned becomes `manual` when its recipe, text, day or meal changes (P9).
 */
export function updatePlanEntry(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  const stored = store.get('plan-entry', id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const before = planEntrySchema.safeParse(stored.data);
  // The form knows no leftover (M4): it comes only from the stored entry, while there is no recipe.
  const base = requestFields(input);
  delete base['leftoverId'];
  const kept: Kept = before.success
    ? {
        cooked: before.data.cooked,
        ...(before.data.cookLog === undefined ? {} : { cookLog: before.data.cookLog }),
        ...(before.data.origin === undefined ? {} : { origin: before.data.origin }),
        ...(before.data.leftoverId === undefined || base['recipeId'] !== undefined
          ? {}
          : { leftoverId: before.data.leftoverId }),
      }
    : { cooked: false };
  if (before.success && BY_HAND.some((key) => base[key] !== before.data[key])) {
    if (kept.origin !== undefined) kept.origin = 'manual';
  }
  const checked = check(store, id, base, kept);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write({ command: 'plan.update', by: ctx.by, at: ctx.now }, [
    put(checked.entry, expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

export function deletePlanEntry(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (store.get('plan-entry', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'plan.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'plan-entry', id, expectedVersion },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}
