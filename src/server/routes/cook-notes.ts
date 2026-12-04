// Cooking notes with AI over HTTP: preview, apply the accepted changes, save as note; every route needs a session, the key never leaves the server (N2, ADR-020, ADR-029).
import { randomUUID } from 'node:crypto';
import type { CommandResult } from '../../app/command-result.ts';
import { appendNote, applyNotes, previewNotes } from '../../app/cook-notes.ts';
import {
  cookNotesAppendRequest,
  cookNotesApplyRequest,
  cookNotesPreviewRequest,
} from '../../domain/contract/cook-notes.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

/** 200 with the value, or the error of the command. */
function answer<T>(result: CommandResult<T>): ApiResponse {
  if (result.ok) return { status: 200, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function cookNoteRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  today: () => string;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client, today } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;
  const id = (request: ApiRequest): string => request.params['id'] ?? '';
  const ctxOf = (request: ApiRequest) =>
    request.session === undefined
      ? undefined
      : { by: request.session.accountId, now: now(), newId };

  return [
    {
      method: 'POST',
      pattern: '/api/recipes/:id/notes/preview',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = cookNotesPreviewRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const preview = await previewNotes(
          { store, usage, client, now: now() },
          { recipeId: id(request), text: parsed.data.text },
        );
        return preview === undefined ? notFound : { status: 200, body: preview };
      },
    },
    {
      method: 'POST',
      pattern: '/api/recipes/:id/notes/apply',
      handler: (request) => {
        const ctx = ctxOf(request);
        if (ctx === undefined) return unauthorized;
        const parsed = cookNotesApplyRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return answer(applyNotes(store, ctx, id(request), parsed.data));
      },
    },
    {
      method: 'POST',
      pattern: '/api/recipes/:id/notes/append',
      handler: (request) => {
        const ctx = ctxOf(request);
        if (ctx === undefined) return unauthorized;
        const parsed = cookNotesAppendRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return answer(appendNote(store, ctx, id(request), parsed.data, today()));
      },
    },
  ];
}
