// A recipe from an external AI: checked as one recipe of the exchange format, matched to foods like every import, saved for review; never approved, a known one is not written again (ADR-036, ADR-031).
import { createHash } from 'node:crypto';
import {
  idSchema,
  recipeDraftSchema,
  recipeSourceSchema,
  recipeStatusSchema,
} from '../../domain/model/schema.ts';
import type { AiClient, AiUsageStore, DocumentStore, PageFetcher } from '../../domain/ports.ts';
import type { CommandContext } from '../context.ts';
import { commitImport } from '../import-commit.ts';
import { previewImport } from '../import-preview.ts';
import { fillMessage, MAX_ERROR_PATHS, MESSAGES } from './messages.ts';

/** Id and status are ignored; the source is set here, the rest must fit a recipe of the exchange format. */
const chatRecipeSchema = recipeDraftSchema.extend({
  id: idSchema.optional(),
  status: recipeStatusSchema.optional(),
  source: recipeSourceSchema.optional(),
  reviewNotes: recipeDraftSchema.shape.reviewNotes.optional(),
});

export interface AddRecipeResult {
  status: 'saved' | 'known' | 'failed';
  recipeId: string | null;
  title: string | null;
  message: string;
}

const failed = (reason: string): AddRecipeResult => ({
  status: 'failed',
  recipeId: null,
  title: null,
  message: fillMessage(MESSAGES.recipe.failed, { reason }),
});

/** No AI and no page behind this tool: foods are matched by learned spellings and rules only. */
function offlineDeps(store: DocumentStore, now: string) {
  const usage: AiUsageStore = { add: () => undefined, get: () => ({ calls: 0, costMicroUsd: 0 }) };
  const client: AiClient = {
    complete: () => Promise.resolve({ ok: false, reason: 'http' }),
    listModels: () => Promise.resolve({ ok: false, reason: 'http' }),
  };
  const pages: PageFetcher = { fetchPage: () => Promise.resolve({ ok: false, reason: 'network' }) };
  return { store, usage, client, pages, now };
}

/** The same recipe has the same key, so that sending it twice saves it once. */
function chatKey(content: object): string {
  const digest = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  return `chat:${digest.slice(0, 32)}`;
}

export async function addRecipeFromAssistant(
  store: DocumentStore,
  ctx: CommandContext,
  recipe: unknown,
): Promise<AddRecipeResult> {
  const parsed = chatRecipeSchema.safeParse(recipe);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join('.') || '(Rezept)');
    return failed(paths.slice(0, MAX_ERROR_PATHS).join(', '));
  }
  // Id, status and source of the sender do not count; the exchange reader drops id and status too.
  const content = { ...parsed.data, id: undefined, status: undefined, source: undefined };
  const source = { kind: 'text', key: chatKey(content) };
  const draft = { ...content, source, reviewNotes: parsed.data.reviewNotes ?? [] };
  const bytes = new TextEncoder().encode(
    JSON.stringify({ format: 'smutje.recipes', version: 2, recipes: [draft] }),
  );
  const deps = offlineDeps(store, ctx.now);
  const preview = await previewImport(deps, { kind: 'file', name: 'chat.json', bytes });
  const item = preview.ok ? preview.value.items[0] : undefined;
  if (item === undefined) return failed('Das Rezept ließ sich nicht lesen.');
  const title = item.draft.title;
  if (item.status !== 'new') {
    return {
      status: 'known',
      recipeId: item.existing?.id ?? null,
      title,
      message: fillMessage(MESSAGES.recipe.known, { title }),
    };
  }
  const recipeId = ctx.newId();
  const commit = commitImport(
    store,
    { ...ctx, newId: () => recipeId },
    { items: [{ draft: item.draft, action: 'create' }], corrections: [] },
  );
  if (!commit.ok) return failed('Das Rezept ließ sich nicht speichern.');
  return {
    status: 'saved',
    recipeId,
    title,
    message: fillMessage(MESSAGES.recipe.saved, { title }),
  };
}
