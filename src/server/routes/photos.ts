// Photos of pantry items over HTTP: upload, show, delete and „Was ist das?“; every route needs a session, every account may (ADR-038).
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import type { CommandResult } from '../../app/command-result.ts';
import { suggestFromPhoto } from '../../app/photo-suggest.ts';
import { createPhoto, deletePhoto, getPhoto } from '../../app/photos.ts';
import { createPhotoRequest, MAX_PHOTO_BODY_BYTES } from '../../domain/contract/photos.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

function answer<T>(result: CommandResult<T>, status = 200): ApiResponse {
  if (result.ok) return { status, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function photoRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;
  const id = (request: ApiRequest): string => request.params['id'] ?? '';
  const ctxOf = (accountId: string) => ({ by: accountId, now: now(), newId });

  return [
    {
      method: 'POST',
      pattern: '/api/photos',
      body: { kind: 'json', maxBytes: MAX_PHOTO_BODY_BYTES },
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = createPhotoRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return answer(
          createPhoto(store, ctxOf(request.session.accountId), parsed.data.base64),
          201,
        );
      },
    },
    {
      method: 'GET',
      pattern: '/api/photos/:id',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const photo = getPhoto(store, id(request));
        if (photo === undefined) return notFound;
        return {
          status: 200,
          body: new Uint8Array(Buffer.from(photo.base64, 'base64')),
          headers: { 'Content-Type': photo.mime },
        };
      },
    },
    {
      method: 'DELETE',
      pattern: '/api/photos/:id',
      handler: (request) =>
        request.session === undefined
          ? unauthorized
          : answer(deletePhoto(store, ctxOf(request.session.accountId), id(request))),
    },
    {
      method: 'POST',
      pattern: '/api/photos/:id/suggest',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        return answer(await suggestFromPhoto({ store, usage, client, now: now() }, id(request)));
      },
    },
  ];
}
