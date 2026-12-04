// Endpoint of the shortcut "Zu Smutje": link, text or photos are saved for review at once; open for keys with `recipes:import` and for sessions (ADR-031, ADR-032).
import { randomUUID } from 'node:crypto';
import type { ImportSource } from '../../app/import-preview.ts';
import { importFromShortcut } from '../../app/shortcut-import.ts';
import {
  shortcutRecipeRequest,
  type ShortcutRecipeRequest,
} from '../../domain/contract/shortcut.ts';
import type { AiClient, AiUsageStore, DocumentStore, PageFetcher } from '../../domain/ports.ts';
import type { ApiResponse, Route } from '../http/router.ts';
import { MAX_PHOTOS_BYTES } from './import.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

function sourceOf(request: ShortcutRecipeRequest): ImportSource {
  if (request.url !== undefined) return { kind: 'link', url: request.url };
  if (request.text !== undefined) return { kind: 'text', text: request.text };
  return { kind: 'photos', images: request.images ?? [] };
}

export function shortcutRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  pages: PageFetcher;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client, pages } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  return [
    {
      method: 'POST',
      pattern: '/api/shortcut/recipe',
      body: { kind: 'json', maxBytes: MAX_PHOTOS_BYTES },
      scope: 'recipes:import',
      // Always 200 for a well-formed request, so the shortcut can show the message even when nothing was saved.
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = shortcutRecipeRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const at = now();
        const answer = await importFromShortcut(
          { store, usage, client, pages, now: at },
          { by: request.session.accountId, now: at, newId },
          sourceOf(parsed.data),
        );
        return { status: 200, body: answer };
      },
    },
  ];
}
