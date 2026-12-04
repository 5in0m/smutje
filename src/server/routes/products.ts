// Products over HTTP: list, create, change, set the price, add a barcode, delete; every route needs a session (ARCHITECTURE.md §5, ADR-012).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  addProductEan,
  createProduct,
  deleteProduct,
  listProducts,
  setProductPrice,
  updateProduct,
} from '../../app/products.ts';
import {
  addEanRequest,
  createProductRequest,
  setPriceRequest,
  updateProductRequest,
} from '../../domain/contract/products.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const WHOLE = /^(0|[1-9][0-9]{0,14})$/;
const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

/** 200 (or `status`) with the value, or the error of the command. */
function answer<T>(result: CommandResult<T>, status = 200): ApiResponse {
  if (result.ok) return { status, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function productRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  /** Runs a command for the account of the session. */
  const command =
    (run: (ctx: CommandContext, request: ApiRequest) => ApiResponse) =>
    (request: ApiRequest): ApiResponse =>
      request.session === undefined
        ? unauthorized
        : run({ by: request.session.accountId, now: now(), newId }, request);

  /** Checks the body against the request schema before the command runs. */
  const withBody =
    <S extends z.ZodType>(
      schema: S,
      run: (ctx: CommandContext, body: z.infer<S>, request: ApiRequest) => ApiResponse,
    ) =>
    (ctx: CommandContext, request: ApiRequest): ApiResponse => {
      const parsed = schema.safeParse(request.body);
      return parsed.success ? run(ctx, parsed.data, request) : badRequest;
    };

  const id = (request: ApiRequest): string => request.params['id'] ?? '';

  return [
    {
      method: 'GET',
      pattern: '/api/products',
      handler: command(() => ({ status: 200, body: listProducts(store) })),
    },
    {
      method: 'POST',
      pattern: '/api/products',
      handler: command(
        withBody(createProductRequest, (ctx, body) =>
          answer(createProduct(store, ctx, body.product, body.cents), 201),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/products/:id',
      handler: command(
        withBody(updateProductRequest, (ctx, body, request) =>
          answer(updateProduct(store, ctx, id(request), body.version, body.product)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/products/:id/price',
      handler: command(
        withBody(setPriceRequest, (ctx, body, request) =>
          answer(setProductPrice(store, ctx, id(request), body.version, body.cents)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/products/:id/ean',
      handler: command(
        withBody(addEanRequest, (ctx, body, request) =>
          answer(addProductEan(store, ctx, id(request), body.version, body.code)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/products/:id',
      handler: command((ctx, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && WHOLE.test(raw) ? Number(raw) : 0;
        if (version < 1) return { status: 400, body: { error: 'version' } };
        return answer(deleteProduct(store, ctx, id(request), version));
      }),
    },
  ];
}
