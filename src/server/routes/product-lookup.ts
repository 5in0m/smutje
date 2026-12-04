// Looking up a product at Open Food Facts over HTTP: preview and apply, only with session and switch; the server
// sends at most 1 lookup per second and 15 requests per minute over all three services (ARCHITECTURE.md §11,
// ADR-027, ADR-062).
import { randomUUID } from 'node:crypto';
import {
  applyLookup,
  lookupByCode,
  previewLookup,
  type LookupRefusal,
  type OffLookup,
} from '../../app/product-lookup.ts';
import { applyLookupRequest, codeLookupRequest } from '../../domain/contract/products.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { FACTS_SOURCES, type FactsResult } from '../../importers/off/lookup.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';
import { createRateLimit } from '../http/rate-limit.ts';

const FACTS_COUNT = FACTS_SOURCES.length;
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const disabled: ApiResponse = { status: 403, body: { error: 'off-disabled' } };

/** Status and error per refusal; the answer of Open Food Facts itself never reaches the device. */
function refused(reason: LookupRefusal): ApiResponse {
  switch (reason) {
    case 'off-disabled':
      return disabled;
    case 'not-found':
      return { status: 404, body: { error: 'not-found' } };
    case 'unknown-code':
      return { status: 404, body: { error: 'unknown-code' } };
    case 'no-code':
      return { status: 400, body: { error: 'no-code' } };
    case 'slow-down':
      return { status: 429, body: { error: 'slow-down' } };
    default:
      return { status: 502, body: { error: 'off-failed', reason } };
  }
}

export function productLookupRoutes(options: {
  documents: DocumentStore;
  /** Asks the services; `take` is asked before every request after the first (V15). */
  lookup: (code: string, take: () => boolean) => Promise<FactsResult>;
  /** Milliseconds; tests hand in an invented clock. */
  clock?: () => number;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;
  const clock = options.clock ?? Date.now;
  // A tap counts once against 1 per second, so that each service is asked at most once per second. Every request,
  // also the second and third of one tap, counts against the 15 per minute for all three together (ADR-062).
  const taps = createRateLimit({ perSecond: 1, perMinute: 15, now: clock });
  const requests = createRateLimit({ perSecond: FACTS_COUNT, perMinute: 15, now: clock });
  const lookup: OffLookup = (code) =>
    taps.take() && requests.take()
      ? options.lookup(code, () => requests.take())
      : Promise.resolve({ ok: false, reason: 'slow-down' });
  const id = (request: ApiRequest): string => request.params['id'] ?? '';

  return [
    {
      // Before the `:id` routes, so that nothing with a parameter hides it (V13, ADR-056).
      method: 'POST',
      pattern: '/api/products/lookup',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = codeLookupRequest.safeParse(request.body);
        if (!parsed.success) return { status: 400, body: { error: 'bad-request' } };
        const result = await lookupByCode({ store, lookup }, parsed.data.code);
        return result.ok ? { status: 200, body: result.value } : refused(result.reason);
      },
    },
    {
      method: 'POST',
      pattern: '/api/products/:id/lookup',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const result = await previewLookup({ store, lookup }, id(request));
        return result.ok ? { status: 200, body: result.value } : refused(result.reason);
      },
    },
    {
      method: 'POST',
      pattern: '/api/products/:id/lookup/apply',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = applyLookupRequest.safeParse(request.body);
        if (!parsed.success) return { status: 400, body: { error: 'bad-request' } };
        const ctx = { by: request.session.accountId, now: now(), newId };
        const result = applyLookup(store, ctx, id(request), parsed.data);
        if (result.ok) return { status: 200, body: result.value };
        if (result.reason === 'off-disabled') return disabled;
        if (result.reason === 'not-found') return { status: 404, body: { error: 'not-found' } };
        if (result.reason === 'conflict') {
          return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
        }
        return { status: 422, body: { error: 'invalid', findings: result.findings } };
      },
    },
  ];
}
