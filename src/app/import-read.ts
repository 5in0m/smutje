// Reads the drafts of one import source: link (JSON-LD, else AI), text and photos (AI), Mela or exchange file; untrusted input, nothing is stored (ARCHITECTURE.md §9, §11, ADR-031).
import { z } from 'zod';
import type { AiFailure, AiOutcome, AiTask } from '../domain/ai/task.ts';
import {
  recipeFromImagesTask,
  recipeFromPageTask,
  recipeFromTextTask,
  toRecipeDraft,
  type AiRecipe,
  type FoodChoice,
} from '../domain/ai/recipe-tasks.ts';
import { parseExchange } from '../domain/model/exchange.ts';
import type { Finding } from '../domain/model/result.ts';
import { recipeDraftSchema, type RecipeDraft, type RecipeSource } from '../domain/model/schema.ts';
import type { PageFetcher } from '../domain/ports.ts';
import { stripImageMetadata } from '../importers/image/strip.ts';
import { stripTags } from '../importers/link/html-text.ts';
import { extractRecipeFromHtml } from '../importers/link/jsonld.ts';
import { normalizeRecipeUrl } from '../importers/link/normalize-url.ts';
import { readMelaFile } from '../importers/mela/file.ts';

export const MAX_SOURCE_TEXT = 100_000;
const MAX_NOTES = 10_000;

export type ImportSource =
  | { kind: 'link'; url: string }
  | { kind: 'text'; text: string }
  | { kind: 'photos'; images: readonly { mime: 'image/jpeg' | 'image/png'; base64: string }[] }
  | { kind: 'file'; name: string; bytes: Uint8Array };

/** A draft and whether its food ids are suggestions of the AI rather than data of the source. */
export interface ReadDraft {
  draft: RecipeDraft;
  fromAi: boolean;
}

export interface ReadOutcome {
  drafts: ReadDraft[];
  findings: Finding[];
}

export interface ReadDeps {
  pages: PageFetcher;
  foods: readonly FoodChoice[];
  /** Tags of the kinds of occasions the AI may choose from (T4). */
  occasionTags?: readonly string[];
  /** Runs one AI task and keeps count of cost and failure. */
  ask: <T>(task: AiTask<T>) => Promise<AiOutcome<T>>;
}

const error = (path: string, code: string, params?: Finding['params']): Finding => ({
  level: 'error',
  path,
  code,
  ...(params === undefined ? {} : { params }),
});
const nothing = (finding: Finding): ReadOutcome => ({ drafts: [], findings: [finding] });

function fromAnswer(
  outcome: AiOutcome<AiRecipe>,
  source: RecipeSource,
  deps: ReadDeps,
): RecipeDraft | AiFailure {
  if (!outcome.ok) return outcome.reason;
  const known = new Set(deps.foods.map((f) => f.id));
  return toRecipeDraft(outcome.value, source, known, deps.occasionTags ?? []) ?? 'bad-answer';
}

/** A draft without ingredients and steps that keeps the text, so it can be finished in the editor. */
function failedDraft(title: string, text: string, source: RecipeSource): RecipeDraft {
  const notes = text.trim().slice(0, MAX_NOTES).trim();
  return {
    title: title.slice(0, 200).trim() || 'Ohne Titel',
    basis: { kind: 'person' },
    ingredients: [],
    steps: [],
    tags: [],
    ...(notes === '' ? {} : { notes }),
    source,
    reviewNotes: [{ path: '', code: 'ai-failed' }],
  };
}

function pageTitle(html: string): string {
  const raw = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html.slice(0, 200_000))?.[1];
  return raw === undefined ? '' : stripTags(raw);
}

async function readLink(url: string, deps: ReadDeps): Promise<ReadOutcome> {
  const key = url.length <= 2000 ? normalizeRecipeUrl(url) : undefined;
  if (key === undefined) return nothing(error('url', 'bad-url'));
  const page = await deps.pages.fetchPage(key);
  if (!page.ok) return nothing(error('url', page.reason));
  const found = extractRecipeFromHtml(page.html, key);
  if (found !== undefined) return { drafts: [{ draft: found, fromAi: false }], findings: [] };
  const source: RecipeSource = {
    kind: 'link',
    url: key,
    ...(key.length <= 200 ? { key } : {}),
  };
  const text = stripTags(page.html).slice(0, MAX_SOURCE_TEXT);
  const read = fromAnswer(
    await deps.ask(recipeFromPageTask(text, key, deps.foods, deps.occasionTags)),
    source,
    deps,
  );
  const draft =
    typeof read === 'string'
      ? failedDraft(pageTitle(page.html) || new URL(key).host, text, source)
      : read;
  return { drafts: [{ draft, fromAi: typeof read !== 'string' }], findings: [] };
}

async function readText(text: string, deps: ReadDeps): Promise<ReadOutcome> {
  if (text.length > MAX_SOURCE_TEXT) return nothing(error('text', 'too-large'));
  if (text.trim() === '') return nothing(error('text', 'empty'));
  const source: RecipeSource = { kind: 'text' };
  const read = fromAnswer(
    await deps.ask(recipeFromTextTask(text, deps.foods, deps.occasionTags)),
    source,
    deps,
  );
  if (typeof read !== 'string') return { drafts: [{ draft: read, fromAi: true }], findings: [] };
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  return {
    drafts: [{ draft: failedDraft(firstLine.trim(), text, source), fromAi: false }],
    findings: [],
  };
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

async function readPhotos(
  images: Extract<ImportSource, { kind: 'photos' }>['images'],
  deps: ReadDeps,
): Promise<ReadOutcome> {
  if (images.length < 1 || images.length > 4) return nothing(error('images', 'count'));
  const clean: { mime: 'image/jpeg' | 'image/png'; base64: string }[] = [];
  for (const [index, image] of images.entries()) {
    const stripped = BASE64.test(image.base64)
      ? stripImageMetadata(new Uint8Array(Buffer.from(image.base64, 'base64')))
      : ({ ok: false, reason: 'bad-image' } as const);
    if (!stripped.ok) return nothing(error(`images.${String(index)}`, stripped.reason, { index }));
    clean.push({ mime: stripped.mime, base64: Buffer.from(stripped.bytes).toString('base64') });
  }
  const read = fromAnswer(
    await deps.ask(recipeFromImagesTask(clean, deps.foods, deps.occasionTags)),
    { kind: 'photo' },
    deps,
  );
  // Photos are never stored: without an answer there is nothing to keep.
  return { drafts: typeof read === 'string' ? [] : [{ draft: read, fromAi: true }], findings: [] };
}

// A plain object drops the keys it does not know; the entries are already checked.
const withoutIdAndStatus = z.object(recipeDraftSchema.shape);
const extensionOf = (name: string): string => /\.[^./\\]+$/.exec(name.toLowerCase())?.[0] ?? '';

function readFile(name: string, bytes: Uint8Array): ReadOutcome {
  const extension = extensionOf(name);
  if (['.melarecipe', '.melarecipes', '.md'].includes(extension)) {
    const read = readMelaFile(name, bytes);
    return {
      drafts: read.recipes.map((draft) => ({ draft, fromAi: false })),
      findings: read.findings,
    };
  }
  if (extension !== '.json') return nothing(error('file', 'bad-file'));
  const parsed = parseExchange(new TextDecoder().decode(bytes));
  if (!parsed.ok) return { drafts: [], findings: parsed.findings };
  // Status and id of the file do not count: everything comes in for review.
  const drafts = parsed.value.recipes.map((entry) => ({
    draft: withoutIdAndStatus.parse(entry),
    fromAi: false,
  }));
  return { drafts, findings: [] };
}

export function readSource(source: ImportSource, deps: ReadDeps): Promise<ReadOutcome> {
  switch (source.kind) {
    case 'link':
      return readLink(source.url, deps);
    case 'text':
      return readText(source.text, deps);
    case 'photos':
      return readPhotos(source.images, deps);
    case 'file':
      return Promise.resolve(readFile(source.name, source.bytes));
  }
}
