// Import with preview over HTTP for every account: link or text, photos, file, then commit; nothing is stored before the commit (ARCHITECTURE.md §9, ADR-031).
import { randomUUID } from 'node:crypto';
import type { CommandResult } from '../../app/command-result.ts';
import { commitImport } from '../../app/import-commit.ts';
import { previewImport, type ImportPreview, type ImportSource } from '../../app/import-preview.ts';
import { photosRequest, previewRequest } from '../../domain/contract/import.ts';
import type { AiClient, AiUsageStore, DocumentStore, PageFetcher } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

export const MAX_PHOTOS_BYTES = 28_000_000;
export const MAX_FILE_BYTES = 200_000_000;
export const MAX_COMMIT_BYTES = 20_000_000;
const MAX_FILE_NAME = 255;

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

/** 200 with the value, or the error of the command, as in the other routes. */
function answer<T>(result: CommandResult<T>): ApiResponse {
  if (result.ok) return { status: 200, body: result.value };
  if (result.reason === 'not-found') return { status: 404, body: { error: 'not-found' } };
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function importRoutes(options: {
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

  async function preview(source: ImportSource): Promise<ApiResponse> {
    const result = await previewImport({ store, usage, client, pages, now: now() }, source);
    return result.ok
      ? { status: 200, body: { preview: result.value } }
      : answer<ImportPreview>(result);
  }

  /** Session required; the source comes from the request or the request is bad. */
  const withSource =
    (read: (request: ApiRequest) => ImportSource | undefined) =>
    async (request: ApiRequest): Promise<ApiResponse> => {
      if (request.session === undefined) return unauthorized;
      const source = read(request);
      return source === undefined ? badRequest : preview(source);
    };

  return [
    {
      method: 'POST',
      pattern: '/api/import/preview',
      handler: withSource((request) => previewRequest.safeParse(request.body).data),
    },
    {
      method: 'POST',
      pattern: '/api/import/photos',
      body: { kind: 'json', maxBytes: MAX_PHOTOS_BYTES },
      handler: withSource((request) => {
        const parsed = photosRequest.safeParse(request.body);
        return parsed.success ? { kind: 'photos', images: parsed.data.images } : undefined;
      }),
    },
    {
      method: 'POST',
      pattern: '/api/import/file',
      body: { kind: 'binary', maxBytes: MAX_FILE_BYTES },
      handler: withSource((request) => {
        const name = request.query.get('name') ?? '';
        if (name === '' || name.length > MAX_FILE_NAME || !(request.body instanceof Uint8Array)) {
          return undefined;
        }
        return { kind: 'file', name, bytes: request.body };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/import/commit',
      body: { kind: 'json', maxBytes: MAX_COMMIT_BYTES },
      handler: (request) =>
        request.session === undefined
          ? unauthorized
          : answer(
              commitImport(
                store,
                { by: request.session.accountId, now: now(), newId },
                request.body,
              ),
            ),
    },
  ];
}
