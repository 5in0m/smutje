// Google OAuth for web server apps with PKCE: address for the browser, exchange of the code, refresh, revoke; answers checked with zod, tokens never in a log or an error (T6, ADR-040).
import { z } from 'zod';
import { GOOGLE_CALENDAR_SCOPE, GOOGLE_TASKS_SCOPE } from '../../domain/calendar/connection.ts';
import type { GoogleClientSecret, GoogleResult, GoogleTokens } from '../../domain/ports.ts';
import { failureOf, googleRequest, type GoogleFetch } from './http.ts';

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

/** Read loosely: a foreign format; only what is needed. */
const tokenSchema = z.object({
  access_token: z.string().min(1).max(4000),
  expires_in: z
    .number()
    .int()
    .min(1)
    .max(86_400 * 30),
  refresh_token: z.string().min(1).max(2000).optional(),
  scope: z.string().max(2000).optional(),
});
const errorSchema = z.object({ error: z.string().max(100) });

/** The address the browser opens; `accounts.google.com` is never called by the server. */
export function authUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  /** Also ask for the right for Google Tasks (T9). */
  tasks?: boolean;
}): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: 'code',
    scope:
      input.tasks === true
        ? `${GOOGLE_CALENDAR_SCOPE} ${GOOGLE_TASKS_SCOPE}`
        : GOOGLE_CALENDAR_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

function tokensOf(json: unknown, nowMs: number): GoogleResult<GoogleTokens> {
  const parsed = tokenSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: 'bad-answer' };
  const { access_token, expires_in, refresh_token, scope } = parsed.data;
  return {
    ok: true,
    value: {
      accessToken: access_token,
      expiresAt: new Date(nowMs + expires_in * 1000).toISOString(),
      ...(refresh_token === undefined ? {} : { refreshToken: refresh_token }),
      ...(scope === undefined
        ? {}
        : {
            scopes: scope
              .split(' ')
              .filter((s) => s !== '')
              .slice(0, 5),
          }),
    },
  };
}

async function tokenCall(
  fetch: GoogleFetch,
  form: Record<string, string>,
  nowMs: () => number,
): Promise<GoogleResult<GoogleTokens>> {
  const answer = await googleRequest(fetch, { method: 'POST', url: GOOGLE_TOKEN_URL, form });
  if (!answer.ok) return answer;
  if (answer.status === 200) return tokensOf(answer.json, nowMs());
  // invalid_grant: the code or the refresh token is no longer good; the household connects anew.
  const error = errorSchema.safeParse(answer.json);
  if (answer.status === 400 && error.success && error.data.error === 'invalid_grant') {
    return { ok: false, reason: 'reauth' };
  }
  if (answer.status === 401 || (error.success && error.data.error === 'invalid_client')) {
    return { ok: false, reason: 'reauth' };
  }
  return { ok: false, reason: failureOf(answer.status, null) };
}

export function exchangeCode(
  fetch: GoogleFetch,
  nowMs: () => number,
  client: GoogleClientSecret,
  input: { code: string; codeVerifier: string; redirectUri: string },
): Promise<GoogleResult<GoogleTokens>> {
  return tokenCall(
    fetch,
    {
      grant_type: 'authorization_code',
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
      client_id: client.clientId,
      client_secret: client.clientSecret,
    },
    nowMs,
  );
}

export function refreshAccess(
  fetch: GoogleFetch,
  nowMs: () => number,
  client: GoogleClientSecret,
  refreshToken: string,
): Promise<GoogleResult<GoogleTokens>> {
  return tokenCall(
    fetch,
    {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: client.clientId,
      client_secret: client.clientSecret,
    },
    nowMs,
  );
}

/** True when Google confirmed; a failure does not stop the disconnect. */
export async function revokeToken(fetch: GoogleFetch, token: string): Promise<boolean> {
  const answer = await googleRequest(fetch, {
    method: 'POST',
    url: GOOGLE_REVOKE_URL,
    form: { token },
  });
  return answer.ok && answer.status === 200;
}
