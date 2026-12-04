// Changes from the calendar „Smutje“ over HTTP (every account with a session): list with before, after and status, apply, discard; only online, never on the device (T6, P13, ADR-019, ADR-040).
import { applyChange } from '../../app/calendar-change-apply.ts';
import { changeStatus, discardChange, openChanges } from '../../app/calendar-changes.ts';
import type { CommandContext } from '../../app/context.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

export function calendarChangeRoutes(options: {
  documents: DocumentStore;
  now: () => string;
  newId: () => string;
}): Route[] {
  const { documents } = options;
  const ctxOf = (request: ApiRequest): CommandContext | undefined =>
    request.session === undefined
      ? undefined
      : { by: request.session.accountId, now: options.now(), newId: options.newId };

  return [
    {
      method: 'GET',
      pattern: '/api/calendar/changes',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const changes = openChanges(documents).map(({ change }) => ({
          id: change.id,
          kind: change.change.kind,
          ...(change.change.before === undefined ? {} : { before: change.change.before }),
          ...(change.change.after === undefined ? {} : { after: change.change.after }),
          status: changeStatus(documents, change),
          seenAt: change.seenAt,
        }));
        return { status: 200, body: { changes } };
      },
    },
    {
      method: 'POST',
      pattern: '/api/calendar/changes/:id/apply',
      handler: (request) => {
        const ctx = ctxOf(request);
        if (ctx === undefined) return unauthorized;
        const result = applyChange(documents, ctx, request.params['id'] ?? '');
        if (result.ok) return { status: 200, body: { tx: result.value.tx } };
        if (result.reason === 'not-found') return notFound;
        if (result.reason === 'read-only' || result.reason === 'changed-meanwhile') {
          return { status: 422, body: { error: result.reason } };
        }
        return { status: 409, body: { error: 'conflict' } };
      },
    },
    {
      method: 'POST',
      pattern: '/api/calendar/changes/:id/discard',
      handler: (request) => {
        const ctx = ctxOf(request);
        if (ctx === undefined) return unauthorized;
        const result = discardChange(documents, ctx, request.params['id'] ?? '');
        if (result.ok) return { status: 200, body: { tx: result.value.tx } };
        if (result.reason === 'not-found') return notFound;
        return { status: 409, body: { error: 'conflict' } };
      },
    },
  ];
}
