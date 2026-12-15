// Editor fields of a recipe: from the stored recipe to text fields and back to a draft (ARCHITECTURE.md §7, ADR-010).
// Per-person recipes are stored per person; the editor shows the amounts for n persons and divides by n when saving.
// Foods chosen in the editor go along as `foodId` and as corrections; the server matches the rest (ADR-031, F4).
import { parseDecimal } from '../domain/model/decimal.ts';
import type { z } from 'zod';
import type { findingSchema } from '../domain/contract/recipes.ts';
import { storedFoods } from '../domain/foods/assign.ts';
import { normalizeName } from '../domain/foods/normalize.ts';
import { formatIngredientLines } from '../domain/ingredients/format-line.ts';
import { parseIngredientLines } from '../domain/ingredients/parse-line.ts';
import type { Ingredient, Recipe } from '../domain/model/schema.ts';
import { divideIngredients } from '../domain/model/scale.ts';
import { foldIntoKitchenNotes, reconcileStepNotes } from '../domain/model/step-notes.ts';
import { de, fill } from './i18n/de.ts';

export type Finding = z.infer<typeof findingSchema>;

export interface RecipeForm {
  title: string;
  basisKind: 'person' | 'fixed';
  fixedAmount: string;
  fixedUnit: string;
  /** The amounts in the ingredients field hold for this many persons. */
  persons: string;
  ingredients: string;
  steps: string;
  prep: string;
  cook: string;
  total: string;
  tags: string;
  notes: string;
  /** „Gewürze sind Grundausstattung“; on unless the recipe says otherwise (M9, ADR-058). */
  spicesBasic: boolean;
}

/** Form fields that findings can point to; `general` takes the rest. */
export type FormField = keyof RecipeForm | 'general';

const decimal = (value: number): string => String(value).replace('.', ',');

/** Linear and unrounded, the counterpart of `divideIngredients`. */
function multiplyIngredients(ingredients: readonly Ingredient[], factor: number): Ingredient[] {
  return ingredients.map((ingredient) => {
    const copy = { ...ingredient };
    if (copy.amount !== undefined) copy.amount *= factor;
    if (copy.amountMax !== undefined) copy.amountMax *= factor;
    return copy;
  });
}

export function toForm(recipe: Recipe | undefined, householdPersons: number): RecipeForm {
  const persons = recipe?.sourceServings ?? householdPersons;
  const basis = recipe?.basis ?? { kind: 'person' };
  const ingredients = recipe?.ingredients ?? [];
  const shown = basis.kind === 'person' ? multiplyIngredients(ingredients, persons) : ingredients;
  const minutes = (value: number | undefined): string => (value === undefined ? '' : String(value));
  return {
    title: recipe?.title ?? '',
    spicesBasic: recipe?.spicesBasic !== false,
    basisKind: basis.kind,
    fixedAmount: basis.kind === 'fixed' ? decimal(basis.amount) : '1',
    fixedUnit: basis.kind === 'fixed' ? basis.unit : '',
    persons: String(persons),
    ingredients: formatIngredientLines(shown),
    steps: (recipe?.steps ?? []).join('\n\n'),
    prep: minutes(recipe?.prepMinutes),
    cook: minutes(recipe?.cookMinutes),
    total: minutes(recipe?.totalMinutes),
    tags: (recipe?.tags ?? []).join(', '),
    notes: recipe?.notes ?? '',
  };
}

/** Empty stays empty; anything that is no number goes to the server as text, which names the field. */
function readNumber(text: string): number | string | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return parseDecimal(trimmed) ?? trimmed;
}

export function splitSteps(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((step) => step.trim())
    .filter((step) => step !== '');
}

export function splitTags(text: string): string[] {
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '');
}

/** Normalized ingredient name → food chosen in the editor. */
export type FoodChoices = ReadonlyMap<string, string>;

export interface FoodCorrection {
  text: string;
  foodId: string;
}

export interface FoodLine {
  /** The ingredient as written. */
  name: string;
  /** Normalized name, the key of `FoodChoices`. */
  key: string;
  /** `null`: the rules match it on save, if they can. */
  foodId: string | null;
}

/**
 * One line per distinct ingredient name, with the food the server keeps: the choice in the
 * editor, then the food of the stored version (steps 1 and 2 of `assignFoods`). An ignored text
 * keeps no stored food.
 */
export function previewFoods(
  lines: readonly Ingredient[],
  base: Recipe | undefined,
  foods: readonly { id: string }[],
  choices: FoodChoices,
  ignored: ReadonlySet<string> = new Set(),
): FoodLine[] {
  const known = new Set(foods.map((food) => food.id));
  const stored = storedFoods(base?.ingredients);
  const result: FoodLine[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const key = normalizeName(line.name);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    const chosen = choices.get(key);
    const previous = ignored.has(key) ? undefined : stored.get(key);
    const foodId = [chosen, previous].find((id) => id !== undefined && known.has(id)) ?? null;
    result.push({ name: line.name, key, foodId });
  }
  return result;
}

export type FormResult =
  | { ok: true; draft: Record<string, unknown>; corrections: FoodCorrection[] }
  | { ok: false; findings: Finding[] };

/** Chosen foods go to their ingredients; a choice whose text differs from the food's name is a correction. */
function applyChoices(
  ingredients: readonly Ingredient[],
  choices: FoodChoices,
  foods: readonly { id: string; name: string }[],
): { ingredients: Ingredient[]; corrections: FoodCorrection[] } {
  const corrections: FoodCorrection[] = [];
  const named = new Set<string>();
  const nameOf = new Map(foods.map((food) => [food.id, food.name]));
  const chosen = ingredients.map((ingredient) => {
    const key = normalizeName(ingredient.name);
    const foodId = choices.get(key);
    if (foodId === undefined) return ingredient;
    const name = nameOf.get(foodId);
    if (name !== undefined && normalizeName(name) !== key && !named.has(key)) {
      named.add(key);
      corrections.push({ text: ingredient.name, foodId });
    }
    return { ...ingredient, foodId };
  });
  return { ingredients: chosen, corrections };
}

const MAX_MINUTES = 10000;
const MINUTE_FIELDS = [
  ['prepMinutes', 'prep'],
  ['cookMinutes', 'cook'],
  ['totalMinutes', 'total'],
] as const;

/** Times that are no whole number from 0 to the limit of the schema, checked on the device (Q3). */
function minuteProblems(form: RecipeForm): Finding[] {
  const problems: Finding[] = [];
  for (const [path, field] of MINUTE_FIELDS) {
    const text = form[field].trim();
    if (text === '') continue;
    if (!/^\d{1,5}$/.test(text) || Number(text) > MAX_MINUTES) {
      problems.push({ level: 'error', path, code: 'minutes-range', params: { max: MAX_MINUTES } });
    }
  }
  return problems;
}

/** Builds the draft for `POST` or `PUT`; source and review notes of `base` stay. */
export function fromForm(
  form: RecipeForm,
  base: Recipe | undefined,
  choices: FoodChoices = new Map(),
  foods: readonly { id: string; name: string }[] = [],
): FormResult {
  const { ingredients, corrections } = applyChoices(
    parseIngredientLines(form.ingredients),
    choices,
    foods,
  );
  const draft: Record<string, unknown> = {
    title: form.title,
    ingredients,
    steps: splitSteps(form.steps),
    tags: splitTags(form.tags),
    source: base?.source ?? { kind: 'editor' },
    reviewNotes: base?.reviewNotes ?? [],
  };
  const problems = minuteProblems(form);
  if (form.basisKind === 'person') {
    const persons = Number(form.persons.trim());
    if (!Number.isInteger(persons) || persons < 1 || persons > 100) {
      problems.unshift({ level: 'error', path: 'sourceServings', code: 'persons-range' });
    }
    if (problems.length > 0) return { ok: false, findings: problems };
    draft['basis'] = { kind: 'person' };
    draft['sourceServings'] = persons;
    draft['ingredients'] = divideIngredients(ingredients, persons);
  } else {
    if (problems.length > 0) return { ok: false, findings: problems };
    draft['basis'] = {
      kind: 'fixed',
      amount: readNumber(form.fixedAmount),
      unit: form.fixedUnit,
    };
    if (base?.sourceServings !== undefined) draft['sourceServings'] = base.sourceServings;
  }
  carryNotesOver(draft, base);
  if (!form.spicesBasic) draft['spicesBasic'] = false;
  const optional: [string, unknown][] = [
    ['prepMinutes', readNumber(form.prep)],
    ['cookMinutes', readNumber(form.cook)],
    ['totalMinutes', readNumber(form.total)],
    ['notes', form.notes.trim() === '' ? undefined : form.notes],
  ];
  for (const [key, value] of optional) if (value !== undefined) draft[key] = value;
  return { ok: true, draft, corrections };
}

/** The household's cooking notes stay with the recipe; notes of steps that vanished go to the kitchen notes (N1, ADR-020). */
function carryNotesOver(draft: Record<string, unknown>, base: Recipe | undefined): void {
  if (base === undefined) return;
  const steps = draft['steps'] as string[];
  const { stepNotes, lost } = reconcileStepNotes(base.steps, steps, base.stepNotes ?? []);
  const kitchen = foldIntoKitchenNotes(base.kitchenNotes, lost);
  if (stepNotes.length > 0) draft['stepNotes'] = stepNotes;
  if (kitchen !== undefined) draft['kitchenNotes'] = kitchen;
}

const FIELD_OF_PATH: Readonly<Record<string, FormField>> = {
  title: 'title',
  basis: 'fixedAmount',
  sourceServings: 'persons',
  ingredients: 'ingredients',
  steps: 'steps',
  prepMinutes: 'prep',
  cookMinutes: 'cook',
  totalMinutes: 'total',
  tags: 'tags',
  notes: 'notes',
};

/** The field a finding belongs to, from the first part of its path; `basis.unit` goes to the unit. */
export function fieldOf(path: string): FormField {
  if (path === 'basis.unit') return 'fixedUnit';
  const first = path.split('.')[0] ?? '';
  return Object.hasOwn(FIELD_OF_PATH, first) ? (FIELD_OF_PATH[first] ?? 'general') : 'general';
}

export function findingText(finding: Finding): string {
  // Same texts as in the plan dialog (Q3): one sentence for the same mistake.
  if (finding.code === 'persons-range') return de.plan.personsInvalid;
  if (finding.code === 'minutes-range') return fill(de.editor.minutesInvalid, finding.params ?? {});
  const texts: Readonly<Record<string, string>> = de.findings;
  const text = Object.hasOwn(texts, finding.code) ? texts[finding.code] : undefined;
  return fill(text ?? de.findings.other, finding.params ?? {});
}

/** Texts per field; several findings of one field are joined. */
export function findingsByField(findings: readonly Finding[]): Partial<Record<FormField, string>> {
  const result: Partial<Record<FormField, string>> = {};
  for (const finding of findings) {
    const field = fieldOf(finding.path);
    const text = findingText(finding);
    const before = result[field];
    if (before === undefined) result[field] = text;
    else if (!before.includes(text)) result[field] = `${before} ${text}`;
  }
  return result;
}
