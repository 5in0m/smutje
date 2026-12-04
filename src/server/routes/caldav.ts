// CalDAV on the page „Anbindungen“ (only admin with a session): view, connect with address, name and password (checked with `discover`, answers the calendars), pick or create the calendar, options, sync now, disconnect; never the password in an answer or the log (T7, P13, ADR-032, ADR-040, ADR-041).
import type { z } from 'zod';
import {
  caldavCalendarRequest,
  caldavConnectRequest,
  caldavSettingsRequest,
  caldavView,
  connectCaldav,
  getCaldav,
  pickCaldavCalendar,
  setCaldavSettings,
  type CaldavConnectResult,
} from '../../app/caldav-connection.ts';
import type { CommandContext } from '../../app/context.ts';
import { forgetConnection } from '../../app/google-connection.ts';
import type { CaldavApi, DocumentStore } from '../../domain/ports.ts';
import { requireAdmin } from '../auth/admin.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

export const CALDAV_JOB = 'caldav-calendar';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

export function caldavRoutes(options: {
  documents: DocumentStore;
  caldav: CaldavApi;
  runCaldavNow: () => Promise<'ok' | 'busy' | 'too-soon'>;
  now: () => string;
  newId: () => string;
  log?: (line: string) => void;
}): Route[] {
  const { documents } = options;
  const view = (): ApiResponse => ({ status: 200, body: { caldav: caldavView(documents) } });
  const parse = <S extends z.ZodType>(schema: S, request: ApiRequest): z.infer<S> | undefined => {
    const parsed = schema.safeParse(request.body);
    return parsed.success ? parsed.data : undefined;
  };
  const ctxOf = (by: string): CommandContext => ({ by, now: options.now(), newId: options.newId });
  /** The failure goes to the log only as a code, never with address, name or password. */
  const connected = (result: CaldavConnectResult): ApiResponse => {
    if (result.ok) {
      const calendars = result.value.calendars;
      return {
        status: 200,
        body: { caldav: caldavView(documents), ...(calendars.length > 0 ? { calendars } : {}) },
      };
    }
    if (result.reason === 'connect') {
      options.log?.(`caldav connect failed ${result.error}`);
      return { status: 422, body: { error: result.error } };
    }
    if (result.reason === 'not-found') return notFound;
    if (result.reason === 'invalid') return { status: 422, body: { error: 'invalid' } };
    return { status: 409, body: { error: 'conflict' } };
  };
  const admin = (request: ApiRequest): ApiResponse | string => {
    const refused = requireAdmin(request);
    if (refused !== undefined || request.session === undefined) return refused ?? badRequest;
    return request.session.accountId;
  };

  return [
    {
      method: 'GET',
      pattern: '/api/connections/caldav',
      handler: (request) => requireAdmin(request) ?? view(),
    },
    {
      method: 'POST',
      pattern: '/api/connections/caldav',
      handler: async (request) => {
        const by = admin(request);
        if (typeof by !== 'string') return by;
        const body = parse(caldavConnectRequest, request);
        if (body === undefined) return badRequest;
        return connected(await connectCaldav(documents, ctxOf(by), options.caldav, body));
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/caldav/calendar',
      handler: async (request) => {
        const by = admin(request);
        if (typeof by !== 'string') return by;
        const body = parse(caldavCalendarRequest, request);
        if (body === undefined) return badRequest;
        return connected(await pickCaldavCalendar(documents, ctxOf(by), options.caldav, body));
      },
    },
    {
      method: 'PUT',
      pattern: '/api/connections/caldav',
      handler: (request) => {
        const by = admin(request);
        if (typeof by !== 'string') return by;
        const body = parse(caldavSettingsRequest, request);
        if (body === undefined) return badRequest;
        const result = setCaldavSettings(documents, ctxOf(by), body);
        if (result.ok) return view();
        return result.reason === 'not-found'
          ? notFound
          : { status: 409, body: { error: 'conflict' } };
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/caldav/sync',
      handler: async (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        if (getCaldav(documents)?.conn.calendarHref === undefined) return notFound;
        const outcome = await options.runCaldavNow();
        if (outcome === 'too-soon') return { status: 429, body: { error: 'too-soon' } };
        if (outcome === 'busy') return { status: 409, body: { error: 'busy' } };
        return view();
      },
    },
    {
      method: 'POST',
      pattern: '/api/connections/caldav/disconnect',
      handler: (request) => {
        const by = admin(request);
        if (typeof by !== 'string') return by;
        // Password, calendar choice, records and waiting changes go; the calendar on the server stays.
        const result = forgetConnection(documents, ctxOf(by), 'caldav');
        return result.ok ? view() : { status: 409, body: { error: 'conflict' } };
      },
    },
  ];
}
