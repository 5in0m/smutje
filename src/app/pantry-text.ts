// Pantry from free text: preview (AI or line by line, food matching, location, what is already there) and one undoable commit; the commit calls no AI (ADR-031).
import { pantryFromTextTask } from '../domain/ai/pantry-task.ts';
import type { PantryTextItem, PantryTextPreview } from '../domain/contract/pantry.ts';
import { buildFoodIndex, matchFoodWithSource } from '../domain/foods/match.ts';
import { parsePantryText, MAX_PANTRY_LINES, type PantryLine } from '../domain/model/pantry-text.ts';
import { locationFor } from '../domain/model/pantry.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import {
  localDateSchema,
  pantryItemSchema,
  type Food,
  type PantryItem,
} from '../domain/model/schema.ts';
import type { UnitCode } from '../domain/model/units.ts';
import type { AiClient, AiUsageStore, DocumentStore, WriteOp } from '../domain/ports.ts';
import { runAiTask } from './ai.ts';
import { getAiStatus } from './ai-config.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { learnFoodVariants, listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { getSettings } from './settings.ts';

export interface PantryTextDeps {
  store: DocumentStore;
  usage: AiUsageStore;
  client: AiClient;
  /** ISO timestamp. */
  now: string;
}

const UNIT_TEXT: Readonly<Record<UnitCode, string>> = {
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

const numberText = (value: number): string =>
  String(Math.round(value * 1000) / 1000).replace('.', ',');

/** Amounts of the entries of one food summed per unit: `500 g`, `500 g + 2 Stück`; entries without amount count nothing. */
function sumText(items: readonly PantryItem[]): string | undefined {
  const sums = new Map<string, number>();
  for (const item of items) {
    if (item.amount === undefined) continue;
    const key = item.unit ?? '';
    sums.set(key, (sums.get(key) ?? 0) + item.amount);
  }
  const parts = [...sums].map(([unit, amount]) =>
    unit === '' ? numberText(amount) : `${numberText(amount)} ${UNIT_TEXT[unit as UnitCode]}`,
  );
  return parts.length === 0 ? undefined : parts.join(' + ');
}

/** The answer of the AI as lines; entries with a wrong date or amount lose only that field. */
export function linesOfAnswer(
  answer: readonly {
    name: string;
    amount: number | null;
    unit: UnitCode | null;
    bestBefore: string | null;
    food: string | null;
  }[],
): { line: PantryLine; food: string | null }[] {
  return answer.flatMap((entry) => {
    const name = entry.name.trim().slice(0, 200).trim();
    if (name === '') return [];
    const line: PantryLine = { name };
    if (entry.amount !== null && entry.amount > 0 && entry.amount <= 100000) {
      line.amount = entry.amount;
      if (entry.unit !== null) line.unit = entry.unit;
    }
    if (entry.bestBefore !== null && localDateSchema.safeParse(entry.bestBefore).success) {
      line.bestBefore = entry.bestBefore;
    }
    return [{ line, food: entry.food }];
  });
}

/**
 * Lines with the food the AI named: the rules first, then the AI's food if it is in the list;
 * location from the aisle, and what the pantry already has of that food.
 */
export function previewItems(
  store: DocumentStore,
  foods: readonly Food[],
  lines: readonly { line: PantryLine; food: string | null }[],
): PantryTextItem[] {
  const known = new Map(foods.map((food) => [food.id, food]));
  const index = buildFoodIndex(foods);
  const { locations } = getSettings(store);
  const pantry = listPantry(store).items.map((entry) => entry.item);
  return lines.map(({ line, food }): PantryTextItem => {
    const matched = matchFoodWithSource(line.name, index);
    const found =
      matched ??
      (food !== null && known.has(food) ? { foodId: food, via: 'ai' as const } : undefined);
    const item: PantryTextItem = {
      name: line.name,
      foodId: found?.foodId ?? null,
      via: found?.via ?? null,
      locationId: locationFor(found === undefined ? undefined : known.get(found.foodId), locations),
    };
    if (line.amount !== undefined) item.amount = line.amount;
    if (line.unit !== undefined) item.unit = line.unit;
    if (line.bestBefore !== undefined) item.bestBefore = line.bestBefore;
    if (found !== undefined) {
      const there = sumText(pantry.filter((entry) => entry.foodId === found.foodId));
      if (there !== undefined) item.inPantry = there;
    }
    return item;
  });
}

export async function previewPantryText(
  deps: PantryTextDeps,
  text: string,
  today: string,
): Promise<PantryTextPreview & { items: PantryTextItem[] }> {
  const { store } = deps;
  const foods = listFoods(store).foods.map((entry) => entry.food);
  const ai: PantryTextPreview['ai'] = { used: false, costMicroUsd: 0 };
  let lines: { line: PantryLine; food: string | null }[] | undefined;

  const off = ['off', 'no-key', 'no-model'].includes(
    getAiStatus(store, deps.usage, deps.now).reason ?? '',
  );
  if (!off) {
    const choices = foods.map((food) => ({ id: food.id, name: food.name }));
    const outcome = await runAiTask(deps, pantryFromTextTask(text, today, choices));
    ai.costMicroUsd = outcome.costMicroUsd;
    if (outcome.ok) {
      ai.used = true;
      lines = linesOfAnswer(outcome.value.items).slice(0, MAX_PANTRY_LINES);
    } else ai.failed = outcome.reason;
  }
  lines ??= parsePantryText(text, today).map((line) => ({ line, food: null }));
  const items = previewItems(store, foods, lines);
  return { items, ai };
}

/** Up to 50 new entries, each checked like `createPantryItem`, plus the learned spellings, in one command; nothing is merged. */
export function commitPantryText(
  store: DocumentStore,
  ctx: CommandContext,
  request: { items: readonly unknown[]; corrections: readonly { text: string; foodId: string }[] },
): CommandResult<{ created: number; tx: number | null }> {
  if (request.items.length > MAX_PANTRY_LINES) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'items', code: 'too-many' }],
    };
  }
  const locations = getSettings(store).locations;
  const foodIds = new Set(listFoods(store).foods.map((entry) => entry.food.id));
  const findings: Finding[] = [];
  const ops: WriteOp[] = [];
  for (const [index, input] of request.items.entries()) {
    const base = typeof input === 'object' && input !== null ? input : {};
    const id = ctx.newId();
    const checked = validate(pantryItemSchema, { ...base, id });
    const path = `items.${String(index)}`;
    if (!checked.ok) {
      findings.push(...checked.findings.map((f) => ({ ...f, path: `${path}.${f.path}` })));
      continue;
    }
    const { foodId, locationId } = checked.value;
    if (foodId !== undefined && !foodIds.has(foodId)) {
      findings.push({ level: 'error', path: `${path}.foodId`, code: 'unknown-food' });
    }
    if (!locations.some((location) => location.id === locationId)) {
      findings.push({ level: 'error', path: `${path}.locationId`, code: 'unknown-location' });
    }
    ops.push({
      type: 'put',
      kind: 'pantry-item',
      id,
      expectedVersion: null,
      data: checked.value,
    });
  }
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const created = ops.length;
  ops.push(...learnFoodVariants(store, request.corrections));
  if (created === 0) return { ok: true, value: { created, tx: null } };
  const result = store.write({ command: 'pantry.create-many', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { created, tx: result.tx } };
}
