// Accounts (admin only), the own password and sessions, and the people of the household over HTTP; only with a session, never with a key; passwords only in answers, never in the log (ADR-004, ADR-032).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  changeOwnPassword,
  createAccountByAdmin,
  listAccounts,
  logoutEverywhere,
  removeAccount,
  resetPasswordByAdmin,
  setAccountRole,
  type AccountsDeps,
} from '../../app/accounts.ts';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  createPerson,
  deletePerson,
  getPerson,
  listPeople,
  renamePerson,
  updatePreferences,
} from '../../app/people.ts';
import {
  changePasswordRequest,
  createAccountRequest,
  createPersonRequest,
  emptyRequest,
  renamePersonRequest,
  setRoleRequest,
  updatePreferencesRequest,
} from '../../domain/contract/accounts.ts';
import { validate } from '../../domain/model/result.ts';
import { requireAdmin } from '../auth/admin.ts';
import { clearedSessionCookie, isSecureRequest, readSessionToken } from '../auth/session-cookie.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

type Session = NonNullable<ApiRequest['session']>;

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };
const refused = (error: string): ApiResponse => ({ status: 422, body: { error } });

/** 200 (or `status`) with the value, or the error of the command; a finding `has-account` stands alone. */
function answer<T>(result: CommandResult<T>, status = 200): ApiResponse {
  if (result.ok) return { status, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  if (result.findings.some((f) => f.code === 'has-account')) return refused('has-account');
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function accountRoutes(options: {
  accounts: AccountsDeps;
  hashToken: (token: string) => string;
  publicUrl: string | undefined;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { accounts: deps, publicUrl } = options;
  const { documents } = deps;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  const withSession =
    (run: (session: Session, request: ApiRequest) => ApiResponse | Promise<ApiResponse>) =>
    (request: ApiRequest): ApiResponse | Promise<ApiResponse> =>
      request.session === undefined ? unauthorized : run(request.session, request);

  /** Admin with a cookie only; `requireAdmin` refuses every key. */
  const adminOnly =
    (run: (session: Session, request: ApiRequest) => ApiResponse | Promise<ApiResponse>) =>
    (request: ApiRequest): ApiResponse | Promise<ApiResponse> => {
      const refusal = requireAdmin(request);
      if (refusal !== undefined || request.session === undefined) return refusal ?? unauthorized;
      return run(request.session, request);
    };

  /** The body against the schema; 422 with findings otherwise. */
  const parse = <S extends z.ZodType>(
    schema: S,
    body: unknown,
  ): { ok: true; value: z.infer<S> } | { ok: false; response: ApiResponse } => {
    const parsed = validate(schema, body);
    return parsed.ok
      ? { ok: true, value: parsed.value }
      : {
          ok: false,
          response: { status: 422, body: { error: 'invalid', findings: parsed.findings } },
        };
  };

  const ctxOf = (session: Session): CommandContext => ({
    by: session.accountId,
    now: now(),
    newId,
  });
  const id = (request: ApiRequest): string => request.params['id'] ?? '';

  return [
    {
      method: 'GET',
      pattern: '/api/accounts',
      handler: adminOnly((session) => ({
        status: 200,
        body: { accounts: listAccounts(deps, session.accountId) },
      })),
    },
    {
      method: 'POST',
      pattern: '/api/accounts',
      handler: adminOnly(async (session, request) => {
        const parsed = parse(createAccountRequest, request.body);
        if (!parsed.ok) return parsed.response;
        const result = await createAccountByAdmin(deps, session.accountId, parsed.value);
        if (!result.ok) return refused(result.reason);
        return { status: 201, body: { account: result.account, password: result.password } };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/accounts/:id/reset-password',
      handler: adminOnly(async (session, request) => {
        if (!emptyRequest.safeParse(request.body).success) return badRequest;
        const result = await resetPasswordByAdmin(deps, session.accountId, id(request));
        if (result.ok) return { status: 200, body: { password: result.password } };
        return result.reason === 'not-found' ? notFound : refused(result.reason);
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/accounts/:id/role',
      handler: adminOnly((_session, request) => {
        const parsed = parse(setRoleRequest, request.body);
        if (!parsed.ok) return parsed.response;
        const result = setAccountRole(deps, id(request), parsed.value.role);
        if (result.ok) return { status: 200, body: {} };
        return result.reason === 'not-found' ? notFound : refused(result.reason);
      }),
    },
    {
      method: 'DELETE',
      pattern: '/api/accounts/:id',
      handler: adminOnly((session, request) => {
        const result = removeAccount(deps, session.accountId, id(request));
        if (result.ok) return { status: 204 };
        return result.reason === 'not-found' ? notFound : refused(result.reason);
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/me/password',
      handler: withSession(async (session, request) => {
        const parsed = parse(changePasswordRequest, request.body);
        if (!parsed.ok) return parsed.response;
        const token = readSessionToken(request.headers) ?? '';
        const result = await changeOwnPassword(
          deps,
          session.accountId,
          options.hashToken(token),
          parsed.value,
        );
        if (result.ok) return { status: 204 };
        if (result.reason === 'wrong-password')
          return { status: 403, body: { error: result.reason } };
        if (result.reason === 'too-many') {
          return {
            status: 429,
            body: { error: 'too-many', retryAfterSeconds: result.retryAfterSeconds },
            headers: { 'Retry-After': String(result.retryAfterSeconds) },
          };
        }
        return { status: 422, body: { error: 'invalid', findings: result.findings } };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/me/logout-everywhere',
      handler: withSession((session, request) => {
        if (!emptyRequest.safeParse(request.body).success) return badRequest;
        logoutEverywhere(deps, session.accountId);
        return {
          status: 204,
          headers: {
            'Set-Cookie': clearedSessionCookie(isSecureRequest(request.headers, publicUrl)),
          },
        };
      }),
    },
    {
      method: 'GET',
      pattern: '/api/people',
      handler: withSession(() => ({ status: 200, body: listPeople(documents, deps.accounts) })),
    },
    {
      method: 'POST',
      pattern: '/api/people',
      handler: withSession((session, request) => {
        const parsed = createPersonRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return answer(createPerson(documents, ctxOf(session), parsed.data), 201);
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/people/:id',
      handler: withSession((session, request) => {
        const parsed = renamePersonRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return answer(renamePerson(documents, ctxOf(session), id(request), parsed.data));
      }),
    },
    {
      method: 'GET',
      pattern: '/api/people/:id',
      handler: withSession((_session, request) => {
        const found = getPerson(documents, id(request));
        return found === undefined ? notFound : { status: 200, body: found };
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/people/:id/preferences',
      handler: withSession((session, request) => {
        const parsed = updatePreferencesRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return answer(updatePreferences(documents, ctxOf(session), id(request), parsed.data));
      }),
    },
    {
      method: 'DELETE',
      pattern: '/api/people/:id',
      handler: withSession((session, request) => {
        const raw = request.query.get('version') ?? '';
        if (!/^[1-9][0-9]{0,14}$/.test(raw)) return { status: 400, body: { error: 'version' } };
        return answer(
          deletePerson(documents, deps.accounts, ctxOf(session), id(request), Number(raw)),
        );
      }),
    },
  ];
}
