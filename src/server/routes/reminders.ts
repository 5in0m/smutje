// Endpoints of the shortcut „Einkauf nach Erinnerungen“: the open lines for keys with `shopping:read`, checked keys for keys with `shopping:check`; a session works as well (T8, ADR-025, ADR-032).
import { randomUUID } from 'node:crypto';
import { remindersList, reportChecked } from '../../app/reminders.ts';
import { remindersCheckedRequest } from '../../domain/contract/reminders.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

export function remindersRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  return [
    {
      method: 'GET',
      pattern: '/api/reminders/list',
      scope: 'shopping:read',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        return { status: 200, body: remindersList(store) };
      },
    },
    {
      method: 'POST',
      pattern: '/api/reminders/checked',
      scope: 'shopping:check',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = remindersCheckedRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const ctx = { by: request.session.accountId, now: now(), newId };
        const answer = reportChecked(store, ctx, parsed.data);
        if (answer.ok) return { status: 200, body: answer.value };
        if (answer.reason === 'other-list') {
          return { status: 409, body: { error: 'other-list', message: answer.message } };
        }
        return { status: 409, body: { error: 'conflict' } };
      },
    },
  ];
}
