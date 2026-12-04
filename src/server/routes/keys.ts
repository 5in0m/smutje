// API keys over HTTP: list, create (the secret only in this answer), revoke; only with a session, never with a key (ADR-032).
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeyDeps } from '../../app/api-keys.ts';
import { createKeyRequest } from '../../domain/contract/keys.ts';
import { validate } from '../../domain/model/result.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

export function keyRoutes(options: { apiKeys: ApiKeyDeps }): Route[] {
  const deps = options.apiKeys;

  /** Session required; the guard already refused keys, as no route here has a scope. */
  const withSession =
    (run: (owner: NonNullable<ApiRequest['session']>, request: ApiRequest) => ApiResponse) =>
    (request: ApiRequest): ApiResponse =>
      request.session === undefined ? unauthorized : run(request.session, request);

  return [
    {
      method: 'GET',
      pattern: '/api/keys',
      handler: withSession((owner) => ({ status: 200, body: { keys: listApiKeys(deps, owner) } })),
    },
    {
      method: 'POST',
      pattern: '/api/keys',
      handler: withSession((owner, request) => {
        const parsed = validate(createKeyRequest, request.body);
        if (!parsed.ok)
          return { status: 422, body: { error: 'invalid', findings: parsed.findings } };
        const result = createApiKey(deps, owner.accountId, parsed.value);
        if (!result.ok)
          return { status: 422, body: { error: 'invalid', findings: result.findings } };
        return { status: 201, body: { key: result.key, secret: result.secret } };
      }),
    },
    {
      method: 'DELETE',
      pattern: '/api/keys/:id',
      handler: withSession((owner, request) =>
        revokeApiKey(deps, owner, request.params['id'] ?? '').ok ? { status: 204 } : notFound,
      ),
    },
  ];
}
