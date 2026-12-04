// Import from the shortcut "Zu Smutje": preview, then save a new recipe for review at once, or say it is known or why it failed; the messages for the phone live here (ADR-031, ADR-032).
import type { ShortcutRecipeResponse } from '../domain/contract/shortcut.ts';
import type { CommandContext } from './context.ts';
import { commitImport } from './import-commit.ts';
import { previewImport, type ImportSource, type PreviewDeps } from './import-preview.ts';

/** German on purpose: the shortcut has no interface of Smutje and shows the message as it is. */
const MESSAGES = {
  saved: 'Gespeichert: {title}. Es wartet in Smutje unter „Zu prüfen“.',
  savedNoAi: 'Gespeichert ohne KI: {title}. Bitte in Smutje vervollständigen.',
  known: 'Schon in Smutje: {title}.',
  failed: 'Nicht gespeichert. {reason}',
} as const;

const REASONS = {
  'bad-url': 'Der Link ist ungültig.',
  'blocked-address': 'Diese Adresse ist nicht erlaubt.',
  timeout: 'Die Seite antwortet nicht.',
  'too-large': 'Das ist zu groß.',
  'bad-image': 'Ein Foto ließ sich nicht lesen.',
  'photos-need-ai': 'Fotos gehen nur mit KI, und die KI ist gerade nicht verfügbar.',
  other: 'Etwas ist schiefgegangen. Versuch es in der App.',
} as const;
export type ShortcutReason = keyof typeof REASONS;

/** AI failures that mean the AI cannot be used right now, not that it failed on this source. */
const AI_UNAVAILABLE = new Set(['off', 'no-key', 'no-model', 'budget', 'no-images']);

/** The reason for the phone, from the code of the first finding or of the AI failure. */
export function shortcutReason(
  code: string | undefined,
  kind: ImportSource['kind'],
): ShortcutReason {
  if (code === undefined) return 'other';
  if (kind === 'photos' && AI_UNAVAILABLE.has(code)) return 'photos-need-ai';
  if (code === 'bad-url' || code === 'blocked-address' || code === 'timeout') return code;
  if (code === 'too-large' || code === 'bad-image') return code;
  return 'other';
}

/** A function as replacement, so that `$&` in a title stays as it is. */
const fill = (template: string, key: string, value: string): string =>
  template.replace(`{${key}}`, () => value);

function failed(reason: ShortcutReason): ShortcutRecipeResponse {
  return {
    status: 'failed',
    message: fill(MESSAGES.failed, 'reason', REASONS[reason]),
    title: null,
    recipeId: null,
  };
}

/** Saves the first draft of the source as a new recipe in review; a known source is not written again. */
export async function importFromShortcut(
  deps: PreviewDeps,
  ctx: CommandContext,
  source: ImportSource,
): Promise<ShortcutRecipeResponse> {
  const preview = await previewImport(deps, source);
  if (!preview.ok) return failed('other');
  const { items, findings, ai } = preview.value;
  const item = items[0];
  if (item === undefined)
    return failed(shortcutReason(findings[0]?.code ?? ai.failed, source.kind));
  const title = item.draft.title;
  if (item.status !== 'new') {
    return {
      status: 'known',
      message: fill(MESSAGES.known, 'title', title),
      title,
      recipeId: item.existing?.id ?? null,
    };
  }
  // One draft to create: the command asks for exactly one new id.
  const recipeId = ctx.newId();
  const commit = commitImport(
    deps.store,
    { ...ctx, newId: () => recipeId },
    { items: [{ draft: item.draft, action: 'create' }], corrections: [] },
  );
  if (!commit.ok) return failed('other');
  const noAi = item.draft.reviewNotes.some((note) => note.code === 'ai-failed');
  return {
    status: 'saved',
    message: fill(noAi ? MESSAGES.savedNoAi : MESSAGES.saved, 'title', title),
    title,
    recipeId,
  };
}
