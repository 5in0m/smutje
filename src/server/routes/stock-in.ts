// Stock-in over HTTP: find a product by its barcode and book scanned lines; every route needs a session (ADR-012, ADR-026, ADR-038).
import { randomUUID } from 'node:crypto';
import { bookBasket, findProductByCode } from '../../app/stock-in.ts';
import { previewStocktake, stocktake } from '../../app/stocktake.ts';
import { bookBasketRequest, MAX_BASKET_BODY_BYTES } from '../../domain/contract/stock-in.ts';
import { parseScan } from '../../domain/model/ean.ts';
import { stocktakeRequest } from '../../domain/model/stocktake.ts';
import type { CommandResult } from '../../app/command-result.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

export function stockInRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  const byCode = (request: ApiRequest): ApiResponse => {
    if (request.session === undefined) return unauthorized;
    const scan = parseScan(request.params['code'] ?? '');
    if (!scan.ok) return { status: 400, body: { error: 'bad-code' } };
    const entry = findProductByCode(store, scan.code);
    return entry === undefined
      ? { status: 404, body: { error: 'unknown-code' } }
      : { status: 200, body: entry };
  };

  const book = (request: ApiRequest): ApiResponse => {
    if (request.session === undefined) return unauthorized;
    const parsed = bookBasketRequest.safeParse(request.body);
    if (!parsed.success) return { status: 400, body: { error: 'bad-request' } };
    const ctx = { by: request.session.accountId, now: now(), newId };
    const { photos, ...basket } = parsed.data;
    const result = bookBasket(store, ctx, basket, photos);
    if (result.ok) return { status: 200, body: result.value };
    if (result.reason === 'invalid') {
      return { status: 422, body: { error: 'invalid', findings: result.findings } };
    }
    if (result.reason === 'conflict') {
      return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
    }
    return { status: 404, body: { error: 'not-found' } };
  };

  const answer = (result: CommandResult<unknown>): ApiResponse => {
    if (result.ok) return { status: 200, body: result.value };
    if (result.reason === 'invalid') {
      return { status: 422, body: { error: 'invalid', findings: result.findings } };
    }
    if (result.reason === 'conflict') {
      return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
    }
    return { status: 404, body: { error: 'not-found' } };
  };

  const takeStock =
    (run: (...args: Parameters<typeof stocktake>) => CommandResult<unknown>) =>
    (request: ApiRequest): ApiResponse => {
      if (request.session === undefined) return unauthorized;
      const parsed = stocktakeRequest.safeParse(request.body);
      if (!parsed.success) return { status: 400, body: { error: 'bad-request' } };
      return answer(run(store, { by: request.session.accountId, now: now(), newId }, parsed.data));
    };

  return [
    { method: 'GET', pattern: '/api/products/by-code/:code', handler: byCode },
    {
      method: 'POST',
      pattern: '/api/pantry/basket',
      body: { kind: 'json', maxBytes: MAX_BASKET_BODY_BYTES },
      handler: book,
    },
    {
      method: 'POST',
      pattern: '/api/pantry/stocktake/preview',
      body: { kind: 'json', maxBytes: 1_000_000 },
      handler: takeStock(previewStocktake),
    },
    {
      method: 'POST',
      pattern: '/api/pantry/stocktake',
      body: { kind: 'json', maxBytes: 1_000_000 },
      handler: takeStock(stocktake),
    },
  ];
}
