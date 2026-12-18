// Tests the Google Tasks adapter with an invented fetch and invented answers: list found on page two or made, all pages with completed and deleted tasks, writes, quota, only Google hosts (T9, ADR-025, ADR-040).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SafeFetchOptions, SafeFetchResult } from '../fetch/safe-fetch.ts';
import { createGoogleApi } from './client.ts';
import type { GoogleFetch } from './http.ts';
import { authUrl } from './oauth.ts';

const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

interface Call {
  url: string;
  options: SafeFetchOptions;
}
function fakeFetch(answers: readonly { status: number; file?: string; json?: string }[]): {
  fetch: GoogleFetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetch: GoogleFetch = (url, options) => {
    calls.push({ url, options });
    const next = answers[calls.length - 1];
    if (next === undefined) return Promise.resolve({ ok: false, reason: 'network' });
    const body =
      next.file !== undefined ? fixture(next.file) : new TextEncoder().encode(next.json ?? '');
    const result: SafeFetchResult = {
      ok: true,
      status: next.status,
      url,
      contentType: 'application/json',
      body,
    };
    return Promise.resolve(result);
  };
  return { fetch, calls };
}

describe('Google Tasks adapter', () => {
  it('finds the list „Smutje Einkauf“ on the second page and makes none', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 200, file: 'tasklists-page-1.json' },
      { status: 200, file: 'tasklists-page-2.json' },
    ]);
    expect(await createGoogleApi({ fetch }).ensureTaskList('tok', 'Smutje Einkauf')).toEqual({
      ok: true,
      value: { id: 'liste-einkauf' },
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toContain('pageToken=seite-2');
    expect(calls.every((c) => c.options.method === 'GET')).toBe(true);
  });

  it('makes the list if there is none', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 200, json: '{"items":[{"id":"x","title":"Privat"}]}' },
      { status: 200, file: 'tasklist-created.json' },
    ]);
    expect(await createGoogleApi({ fetch }).ensureTaskList('tok', 'Smutje Einkauf')).toEqual({
      ok: true,
      value: { id: 'liste-neu' },
    });
    expect(calls[1]?.options.method).toBe('POST');
    expect(String(calls[1]?.options.body)).toBe('{"title":"Smutje Einkauf"}');
  });

  it('reads all pages with completed, hidden and deleted tasks; unreadable items are skipped', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 200, file: 'tasks-page-1.json' },
      { status: 200, file: 'tasks-page-2.json' },
    ]);
    const result = await createGoogleApi({ fetch }).listTasks('tok', 'liste-einkauf');
    expect(result).toEqual({
      ok: true,
      value: [
        {
          taskId: 't1',
          notes: 'smutje:zettel-1:zeile-a',
          completed: false,
          deleted: false,
          updatedAt: '2026-12-17T11:00:00.000Z',
        },
        { taskId: 't2', completed: false, deleted: false },
        { taskId: 't3', notes: 'smutje:zettel-1:zeile-b', completed: true, deleted: false },
        { taskId: 't4', notes: 'smutje:zettel-1:zeile-c', completed: false, deleted: true },
      ],
    });
    const first = new URL(calls[0]?.url ?? '');
    expect(first.searchParams.get('showCompleted')).toBe('true');
    expect(first.searchParams.get('showHidden')).toBe('true');
    expect(first.searchParams.get('showDeleted')).toBe('true');
    expect(calls[1]?.url).toContain('pageToken=seite-2');
  });

  it('inserts with the note, completes and deletes; a gone task counts as done', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 200, file: 'task-inserted.json' },
      { status: 200, json: '{}' },
      { status: 404 },
      { status: 204 },
      { status: 410 },
    ]);
    const api = createGoogleApi({ fetch });
    expect(
      await api.insertTask('tok', 'l', { title: '2 × Spaghetti 500 g', notes: 'smutje:z:k' }),
    ).toEqual({ ok: true, value: { taskId: 't-neu' } });
    expect(JSON.parse(String(calls[0]?.options.body))).toEqual({
      title: '2 × Spaghetti 500 g',
      notes: 'smutje:z:k',
    });
    expect(await api.completeTask('tok', 'l', 't1')).toEqual({ ok: true, value: null });
    expect(JSON.parse(String(calls[1]?.options.body))).toEqual({ status: 'completed' });
    expect(calls[1]?.options.method).toBe('PATCH');
    expect(await api.completeTask('tok', 'l', 't2')).toEqual({ ok: true, value: null });
    expect(await api.deleteTask('tok', 'l', 't3')).toEqual({ ok: true, value: null });
    expect(await api.deleteTask('tok', 'l', 't4')).toEqual({ ok: true, value: null });
  });

  it('404 on the list is not-found, 403 without a rate limit means the right is missing, 429 is quota', async () => {
    const { fetch } = fakeFetch([
      { status: 404 },
      { status: 403, json: '{"error":{"message":"insufficientPermissions"}}' },
      { status: 429 },
    ]);
    const api = createGoogleApi({ fetch });
    expect(await api.listTasks('t', 'weg')).toEqual({ ok: false, reason: 'not-found' });
    expect(await api.ensureTaskList('t', 'S')).toEqual({ ok: false, reason: 'reauth' });
    expect(await api.deleteTask('t', 'l', 'x')).toEqual({ ok: false, reason: 'quota' });
  });

  it('only calls Google hosts, and the consent asks for Tasks only on request', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, file: 'tasklists-page-2.json' }]);
    await createGoogleApi({ fetch }).ensureTaskList('t', 'Smutje Einkauf');
    expect(new URL(calls[0]?.url ?? '').hostname).toBe('tasks.googleapis.com');
    const base = {
      clientId: 'erfunden-client.apps.example',
      redirectUri: 'https://h.example/cb',
      state: 's',
      codeChallenge: 'c',
    };
    const scopeOf = (url: string) => new URL(url).searchParams.get('scope');
    expect(scopeOf(authUrl(base))).toBe('https://www.googleapis.com/auth/calendar.app.created');
    expect(scopeOf(authUrl({ ...base, tasks: true }))).toBe(
      'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/tasks',
    );
  });
});
