// Setup, login, logout and the own account: /api/setup, /api/login, /api/logout, /api/me (ADR-004).
import type { Auth } from '../../app/auth.ts';
import { loginRequestSchema, setupRequestSchema } from '../../domain/contract/auth.ts';
import { validate } from '../../domain/model/result.ts';
import {
  clearedSessionCookie,
  isSecureRequest,
  readSessionToken,
  sessionCookie,
} from '../auth/session-cookie.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

export function authRoutes(options: {
  auth: Auth;
  setupCode: string;
  publicUrl: string | undefined;
}): Route[] {
  const { auth, publicUrl } = options;
  const signedIn = (request: ApiRequest, token: string): ApiResponse => ({
    status: 204,
    headers: { 'Set-Cookie': sessionCookie(token, isSecureRequest(request.headers, publicUrl)) },
  });

  return [
    {
      method: 'GET',
      pattern: '/api/setup',
      handler: () => ({ status: 200, body: auth.setupStatus() }),
    },
    {
      method: 'POST',
      pattern: '/api/setup',
      handler: async (request) => {
        const parsed = validate(setupRequestSchema, request.body);
        if (!parsed.ok)
          return { status: 422, body: { error: 'invalid', findings: parsed.findings } };
        const result = await auth.setupFirstAccount(options.setupCode, parsed.value);
        if (result.ok) return signedIn(request, result.token);
        return result.reason === 'setup-code'
          ? { status: 400, body: { error: 'setup-code' } }
          : { status: 409, body: { error: 'already-set-up' } };
      },
    },
    {
      method: 'POST',
      pattern: '/api/login',
      handler: async (request) => {
        const parsed = loginRequestSchema.safeParse(request.body);
        if (!parsed.success) return { status: 400, body: { error: 'bad-request' } };
        const result = await auth.login(parsed.data);
        if (result.ok) return signedIn(request, result.token);
        if (result.reason === 'too-many') {
          return {
            status: 429,
            body: { error: 'too-many', retryAfterSeconds: result.retryAfterSeconds },
            headers: { 'Retry-After': String(result.retryAfterSeconds) },
          };
        }
        return { status: 401, body: { error: 'login-failed' } };
      },
    },
    {
      method: 'POST',
      pattern: '/api/logout',
      handler: (request) => {
        const token = readSessionToken(request.headers);
        if (token !== undefined) auth.logout(token);
        return {
          status: 204,
          headers: {
            'Set-Cookie': clearedSessionCookie(isSecureRequest(request.headers, publicUrl)),
          },
        };
      },
    },
    {
      method: 'GET',
      pattern: '/api/me',
      handler: (request) => {
        const me = request.session && auth.me(request.session.accountId);
        return me === undefined
          ? { status: 401, body: { error: 'unauthorized' } }
          : { status: 200, body: me };
      },
    },
  ];
}
