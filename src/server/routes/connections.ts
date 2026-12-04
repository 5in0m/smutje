// The .ics import (preview and take over, every account) and the subscribed calendar of the page „Anbindungen“ (show, set, read now; only admin with a session) over HTTP (T5, P13, ADR-024, ADR-032).
import type { z } from 'zod';
import { importOccasions, previewIcs } from '../../app/calendar-import.ts';
import type { CommandContext } from '../../app/context.ts';
import { feedView, setFeed } from '../../app/occasion-feed.ts';
import { getSettings } from '../../app/settings.ts';
import { ICS_LIMITS } from '../../domain/calendar/ical-read.ts';
import {
  icsImportRequest,
  icsPreviewRequest,
  setFeedRequest,
} from '../../domain/contract/connections.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { requireAdmin } from '../auth/admin.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

/** The JSON body may hold the whole file plus the picks. */
const IMPORT_BODY = { kind: 'json', maxBytes: 1_200_000 } as const;
export const FEED_JOB = 'occasion-feed';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const tooLarge: ApiResponse = { status: 422, body: { error: 'too-large' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

const fileTooLarge = (text: string): boolean =>
  new TextEncoder().encode(text).length > ICS_LIMITS.maxBytes;

export function connectionRoutes(options: {
  documents: DocumentStore;
  /** Runs the job that reads the subscribed calendar now (scheduler, at most once a minute). */
  runFeedNow: () => Promise<'ok' | 'busy' | 'too-soon'>;
  now: () => string;
  newId: () => string;
}): Route[] {
  const { documents } = options;

  const parse = <S extends z.ZodType>(schema: S, request: ApiRequest): z.infer<S> | undefined => {
    const parsed = schema.safeParse(request.body);
    return parsed.success ? parsed.data : undefined;
  };
  const ctxOf = (request: ApiRequest): CommandContext | undefined =>
    request.session === undefined
      ? undefined
      : { by: request.session.accountId, now: options.now(), newId: options.newId };

  return [
    {
      method: 'POST',
      pattern: '/api/calendar/import/preview',
      body: IMPORT_BODY,
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const body = parse(icsPreviewRequest, request);
        if (body === undefined) return badRequest;
        if (fileTooLarge(body.text)) return tooLarge;
        const preview = previewIcs(documents, body.text, getSettings(documents));
        if ('error' in preview) return { status: 422, body: { error: preview.error } };
        return { status: 200, body: preview };
      },
    },
    {
      method: 'POST',
      pattern: '/api/calendar/import',
      body: IMPORT_BODY,
      handler: (request) => {
        const ctx = ctxOf(request);
        if (ctx === undefined) return unauthorized;
        const body = parse(icsImportRequest, request);
        if (body === undefined) return badRequest;
        if (fileTooLarge(body.text)) return tooLarge;
        const result = importOccasions(documents, ctx, body);
        if (result.ok) return { status: 201, body: result.value };
        if (result.reason === 'invalid') {
          return { status: 422, body: { error: 'invalid', findings: result.findings } };
        }
        return { status: 409, body: { error: 'conflict' } };
      },
    },
    {
      method: 'GET',
      pattern: '/api/connections/feed',
      handler: (request) =>
        requireAdmin(request) ?? { status: 200, body: { feed: feedView(documents) } },
    },
    {
      method: 'PUT',
      pattern: '/api/connections/feed',
      handler: (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        const ctx = ctxOf(request);
        const body = parse(setFeedRequest, request);
        if (ctx === undefined || body === undefined) return badRequest;
        const result = setFeed(documents, ctx, body.url);
        if (result.ok) return { status: 200, body: { feed: result.value.feed } };
        if (result.reason === 'invalid') {
          return { status: 422, body: { error: 'invalid', findings: result.findings } };
        }
        return { status: 409, body: { error: 'conflict' } };
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/feed/refresh',
      handler: async (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        if (feedView(documents) === null) return notFound;
        const outcome = await options.runFeedNow();
        if (outcome === 'too-soon') return { status: 429, body: { error: 'too-soon' } };
        if (outcome === 'busy') return { status: 409, body: { error: 'busy' } };
        return { status: 200, body: { feed: feedView(documents) } };
      },
    },
  ];
}
