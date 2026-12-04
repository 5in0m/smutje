// Google Calendar on the page „Anbindungen“ (only admin with a session): view, client, options, start of the consent, the way back from Google (public, bound by `state`), disconnect, sync now; never secret or token in an answer or the log (T6, P13, ADR-029, ADR-032, ADR-040).
import type { z } from 'zod';
import { googleStartRequest } from '../../domain/contract/connections.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  disconnectGoogle,
  getGoogle,
  googleClientRequest,
  googleSettingsRequest,
  googleView,
  setGoogleClient,
  setGoogleSettings,
  storeGoogleTokens,
} from '../../app/google-connection.ts';
import type { DocumentStore, GoogleApi } from '../../domain/ports.ts';
import { authUrl } from '../../importers/google/oauth.ts';
import { requireAdmin } from '../auth/admin.ts';
import type { GoogleStateStore } from '../google-state.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

export const GOOGLE_JOB = 'google-calendar';
export const GOOGLE_TASKS_JOB = 'google-tasks';
export const CALLBACK_PATH = '/api/connections/google/callback';
const PAGE = '/einstellungen/anbindungen';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };
const back = (outcome: 'ok' | 'error'): ApiResponse => ({
  status: 303,
  headers: { Location: `${PAGE}?google=${outcome}` },
});

/** The address Google sends the browser back to; only with an https public address. */
export function redirectUriOf(publicUrl: string | undefined): string | undefined {
  if (publicUrl === undefined || !publicUrl.startsWith('https://')) return undefined;
  return `${publicUrl.replace(/\/+$/, '')}${CALLBACK_PATH}`;
}

export function googleRoutes(options: {
  documents: DocumentStore;
  google: GoogleApi;
  states: GoogleStateStore;
  publicUrl: string | undefined;
  runGoogleNow: () => Promise<'ok' | 'busy' | 'too-soon'>;
  /** The Tasks job (T9); the button „Jetzt abgleichen“ runs it after the calendar. */
  runTasksNow: () => Promise<'ok' | 'busy' | 'too-soon'>;
  now: () => string;
  newId: () => string;
  log?: (line: string) => void;
}): Route[] {
  const { documents } = options;
  const redirectUri = redirectUriOf(options.publicUrl);
  const view = () => ({ status: 200, body: { google: googleView(documents, redirectUri) } });
  const parse = <S extends z.ZodType>(schema: S, request: ApiRequest): z.infer<S> | undefined => {
    const parsed = schema.safeParse(request.body);
    return parsed.success ? parsed.data : undefined;
  };
  const ctxOf = (by: string): CommandContext => ({ by, now: options.now(), newId: options.newId });
  const written = (result: { ok: boolean; reason?: string }): ApiResponse => {
    if (result.ok) return view();
    if (result.reason === 'not-found') return notFound;
    if (result.reason === 'invalid') return { status: 422, body: { error: 'invalid' } };
    return { status: 409, body: { error: 'conflict' } };
  };

  return [
    {
      method: 'GET',
      pattern: '/api/connections/google',
      handler: (request) => requireAdmin(request) ?? view(),
    },
    {
      method: 'PUT',
      pattern: '/api/connections/google/client',
      handler: (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined || request.session === undefined) return refused ?? badRequest;
        const body = parse(googleClientRequest, request);
        if (body === undefined) return badRequest;
        return written(setGoogleClient(documents, ctxOf(request.session.accountId), body));
      },
    },
    {
      method: 'PUT',
      pattern: '/api/connections/google',
      handler: (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined || request.session === undefined) return refused ?? badRequest;
        const body = parse(googleSettingsRequest, request);
        if (body === undefined) return badRequest;
        return written(setGoogleSettings(documents, ctxOf(request.session.accountId), body));
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/google/start',
      handler: (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined || request.session === undefined) return refused ?? badRequest;
        if (redirectUri === undefined) return { status: 409, body: { error: 'public-url' } };
        const conn = getGoogle(documents)?.conn;
        if (conn === undefined) return notFound;
        // `{}` (the plain connect) or `{ tasks: true }` („Für Tasks neu verbinden“, T9).
        const body = parse(googleStartRequest, request);
        if (body === undefined) return badRequest;
        const { state, codeChallenge } = options.states.start(request.session.accountId);
        const url = authUrl({
          clientId: conn.clientId,
          redirectUri,
          state,
          codeChallenge,
          ...(body.tasks === true ? { tasks: true } : {}),
        });
        return { status: 200, body: { url } };
      },
    },
    {
      method: 'GET',
      pattern: CALLBACK_PATH,
      handler: async (request) => {
        // No session here: Google's redirect comes without the SameSite=Strict cookie (ADR-040).
        const state = request.query.get('state');
        const code = request.query.get('code');
        const pending = state === null ? undefined : options.states.take(state);
        if (
          pending === undefined ||
          code === null ||
          code.length > 2000 ||
          redirectUri === undefined
        ) {
          return back('error');
        }
        const conn = getGoogle(documents)?.conn;
        if (conn === undefined) return back('error');
        const tokens = await options.google.exchangeCode(conn, {
          code,
          codeVerifier: pending.codeVerifier,
          redirectUri,
        });
        if (!tokens.ok) {
          options.log?.(`google connect failed ${tokens.reason}`);
          return back('error');
        }
        const stored = storeGoogleTokens(documents, ctxOf(pending.accountId), tokens.value);
        return back(stored.ok ? 'ok' : 'error');
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/google/disconnect',
      handler: async (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined || request.session === undefined) return refused ?? badRequest;
        const result = await disconnectGoogle(
          documents,
          ctxOf(request.session.accountId),
          options.google,
        );
        return written(result);
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/google/sync',
      handler: async (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        if (getGoogle(documents)?.conn.refreshToken === undefined) return notFound;
        const outcome = await options.runGoogleNow();
        if (outcome === 'too-soon') return { status: 429, body: { error: 'too-soon' } };
        if (outcome === 'busy') return { status: 409, body: { error: 'busy' } };
        // Tasks after the calendar; a refusal there (just run after a new list) is no error of the button.
        await options.runTasksNow();
        return view();
      },
    },
  ];
}
