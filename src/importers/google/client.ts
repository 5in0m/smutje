// The Google adapter behind the port `GoogleApi`: OAuth, Calendar API v3 and Tasks API v1 over safeFetch; tests hand in an invented fetch (T6, ADR-040).
import type { GoogleApi } from '../../domain/ports.ts';
import { safeFetch } from '../fetch/safe-fetch.ts';
import { createCalendar, deleteEvent, insertEvent, listEvents, patchEvent } from './calendar.ts';
import type { GoogleFetch } from './http.ts';
import { completeTask, deleteTask, ensureTaskList, insertTask, listTasks } from './tasks.ts';
import { exchangeCode, refreshAccess, revokeToken } from './oauth.ts';

export function createGoogleApi(
  options: { fetch?: GoogleFetch; nowMs?: () => number } = {},
): GoogleApi {
  const fetch = options.fetch ?? safeFetch;
  const nowMs = options.nowMs ?? Date.now;
  return {
    exchangeCode: (client, input) => exchangeCode(fetch, nowMs, client, input),
    refresh: (client, refreshToken) => refreshAccess(fetch, nowMs, client, refreshToken),
    revoke: (token) => revokeToken(fetch, token),
    createCalendar: (token, input) => createCalendar(fetch, token, input),
    listEvents: (token, calendarId, input, timeZone) =>
      listEvents(fetch, token, calendarId, input, timeZone),
    insertEvent: (token, calendarId, event, timeZone) =>
      insertEvent(fetch, token, calendarId, event, timeZone),
    patchEvent: (token, calendarId, remoteId, event, timeZone) =>
      patchEvent(fetch, token, calendarId, remoteId, event, timeZone),
    deleteEvent: (token, calendarId, remoteId) => deleteEvent(fetch, token, calendarId, remoteId),
    ensureTaskList: (token, title) => ensureTaskList(fetch, token, title),
    listTasks: (token, listId) => listTasks(fetch, token, listId),
    insertTask: (token, listId, input) => insertTask(fetch, token, listId, input),
    completeTask: (token, listId, taskId) => completeTask(fetch, token, listId, taskId),
    deleteTask: (token, listId, taskId) => deleteTask(fetch, token, listId, taskId),
  };
}
