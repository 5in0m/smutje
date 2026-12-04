// Reads the schema.org recipe embedded in a page (JSON-LD) without AI; the page is untrusted input (ARCHITECTURE.md §11, ADR-010).
import { parseIngredientLine } from '../../domain/ingredients/parse-line.ts';
import { parseYield, toPerPerson } from '../../domain/ingredients/yield.ts';
import { validate } from '../../domain/model/result.ts';
import { recipeDraftSchema } from '../../domain/model/schema.ts';
import type { Ingredient, RecipeDraft } from '../../domain/model/schema.ts';
import { parseIsoDuration } from './duration.ts';
import { stripTags } from './html-text.ts';
import { normalizeRecipeUrl } from './normalize-url.ts';

export const MAX_HTML_CHARS = 5_000_000;
const MAX_DEPTH = 6;
const MAX_MINUTES = 10000;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

function hasType(node: Json, type: string): boolean {
  return asList(node['@type']).some(
    (entry) => typeof entry === 'string' && entry.split('/').pop() === type,
  );
}

function findRecipe(node: unknown, depth = 0): Json | undefined {
  if (depth > MAX_DEPTH) return undefined;
  if (Array.isArray(node)) {
    for (const entry of node) {
      const found = findRecipe(entry, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isObject(node)) return undefined;
  if (hasType(node, 'Recipe')) return node;
  return findRecipe(node['@graph'], depth + 1);
}

function jsonLdBlocks(html: string): string[] {
  const blocks: string[] = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\btype\s*=\s*["']?application\/ld\+json["']?/i.test(match[1] ?? '')) {
      blocks.push(match[2] ?? '');
    }
  }
  return blocks;
}

function text(value: unknown): string | undefined {
  const raw = typeof value === 'number' ? String(value) : value;
  if (typeof raw !== 'string') return undefined;
  const clean = stripTags(raw);
  return clean === '' ? undefined : clean;
}

function textList(value: unknown, splitAtComma: boolean): string[] {
  return asList(value).flatMap((entry) => {
    const clean = text(entry);
    if (clean === undefined) return [];
    return splitAtComma ? clean.split(',').map((part) => part.trim()) : [clean];
  });
}

function instructionSteps(value: unknown, depth = 0): string[] {
  if (depth > MAX_DEPTH || value === undefined || value === null) return [];
  if (typeof value === 'string') {
    return value.split(/\r?\n/).flatMap((line) => text(line) ?? []);
  }
  if (Array.isArray(value)) return value.flatMap((entry) => instructionSteps(entry, depth + 1));
  if (!isObject(value)) return [];
  if (hasType(value, 'HowToSection')) return instructionSteps(value['itemListElement'], depth + 1);
  return instructionSteps(value['text'] ?? value['name'], depth + 1);
}

function minutes(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const parsed = parseIsoDuration(value);
  return parsed === undefined || parsed > MAX_MINUTES ? undefined : parsed;
}

function yieldText(value: unknown): string | undefined {
  const entries = asList(value).flatMap((entry) => text(entry) ?? []);
  return entries.sort((a, b) => b.length - a.length)[0];
}

function readIngredients(value: unknown): Ingredient[] {
  return asList(value).flatMap((entry) => {
    const line = text(entry);
    return line === undefined ? [] : (parseIngredientLine(line) ?? []);
  });
}

function toDraft(recipe: Json, pageUrl: string): RecipeDraft | undefined {
  const parsedYield = parseYield(yieldText(recipe['recipeYield']));
  const key = normalizeRecipeUrl(pageUrl);
  const tags = [
    ...new Set(
      [...textList(recipe['keywords'], true), ...textList(recipe['recipeCategory'], true)]
        .map((tag) => tag.slice(0, 40).trim())
        .filter((tag) => tag !== ''),
    ),
  ].slice(0, 30);
  const draft: Record<string, unknown> = {
    title: text(recipe['name'])?.slice(0, 200),
    basis: parsedYield.basis,
    ingredients: toPerPerson(
      readIngredients(recipe['recipeIngredient']).slice(0, 200),
      parsedYield,
    ),
    steps: instructionSteps(recipe['recipeInstructions'])
      .slice(0, 100)
      .map((step) => step.slice(0, 5000)),
    prepMinutes: minutes(recipe['prepTime']),
    cookMinutes: minutes(recipe['cookTime']),
    totalMinutes: minutes(recipe['totalTime']),
    tags,
    notes: text(recipe['description'])?.slice(0, 10000),
    source: {
      kind: 'link',
      url: pageUrl,
      ...(key !== undefined && key.length <= 200 ? { key } : {}),
    },
    reviewNotes: parsedYield.notes,
  };
  if (parsedYield.sourceServings !== undefined)
    draft['sourceServings'] = parsedYield.sourceServings;
  const checked = validate(recipeDraftSchema, draft);
  return checked.ok ? checked.value : undefined;
}

/** The first schema.org recipe of the page as a draft, or `undefined` if there is none or it is invalid. */
export function extractRecipeFromHtml(html: string, pageUrl: string): RecipeDraft | undefined {
  if (html.length > MAX_HTML_CHARS) return undefined;
  for (const block of jsonLdBlocks(html)) {
    let data: unknown;
    try {
      data = JSON.parse(block);
    } catch {
      continue;
    }
    const recipe = findRecipe(data);
    if (recipe !== undefined) return toDraft(recipe, pageUrl);
  }
  return undefined;
}
