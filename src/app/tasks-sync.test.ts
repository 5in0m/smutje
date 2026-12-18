// Tests the Google Tasks run with an invented Google in memory (never the network): list and insert, quiet second run, checked at Google → bought via tasks, bought in Smutje → completed, deleted task and deleted list, off without the right, reauth (T9, ADR-025, ADR-040).
import { beforeEach, describe, expect, it } from 'vitest';
import { shoppingEventSchema } from '../domain/model/schema.ts';
import type { DocumentStore, GoogleApi, GoogleResult } from '../domain/ports.ts';
import { GOOGLE_CALENDAR_SCOPE, GOOGLE_TASKS_SCOPE } from '../domain/calendar/connection.ts';
import type { RemoteTask } from '../domain/shopping/tasks-sync.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { SyncDeps } from './calendar-sync.ts';
import type { CommandContext } from './context.ts';
import {
  getGoogle,
  setGoogleClient,
  setGoogleSettings,
  storeGoogleTokens,
} from './google-connection.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { addShoppingLine } from './shopping-lines.ts';
import { createShoppingList, getCurrentList } from './shopping.ts';
import { syncGoogleTasks } from './tasks-sync.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2026-12-02T10:00:00.000Z';

/** Google Tasks in memory: lists by title, tasks by id; every call is counted. */
class FakeTasks {
  lists = new Map<string, string>();
  tasks = new Map<string, RemoteTask & { title: string }>();
  calls: string[] = [];
  next = 0;
  failWith: GoogleResult<never> | undefined;
  /** The household checks, deletes or keeps a task in the app. */
  outside(taskId: string, change: Partial<RemoteTask>) {
    const task = this.tasks.get(taskId);
    if (task !== undefined) this.tasks.set(taskId, { ...task, ...change });
  }
  byNote(key: string) {
    return [...this.tasks.values()].find((t) => t.notes?.endsWith(`:${key}`));
  }
  refresh() {
    return Promise.resolve({
      ok: true as const,
      value: { accessToken: 'zugang-neu', expiresAt: '2026-12-02T11:00:00.000Z' },
    });
  }
  ensureTaskList(_t: string, title: string) {
    this.calls.push('ensure');
    if (this.failWith !== undefined) return Promise.resolve(this.failWith);
    let id = [...this.lists.entries()].find(([, name]) => name === title)?.[0];
    if (id === undefined) {
      this.next += 1;
      id = `liste-${String(this.next)}`;
      this.lists.set(id, title);
    }
    return Promise.resolve({ ok: true as const, value: { id } });
  }
  listTasks(_t: string, listId: string) {
    this.calls.push('list');
    if (!this.lists.has(listId))
      return Promise.resolve({ ok: false as const, reason: 'not-found' as const });
    return Promise.resolve({
      ok: true as const,
      value: [...this.tasks.values()].map(({ taskId, notes, completed, deleted, updatedAt }) => ({
        taskId,
        ...(notes === undefined ? {} : { notes }),
        completed,
        deleted,
        ...(updatedAt === undefined ? {} : { updatedAt }),
      })),
    });
  }
  insertTask(_t: string, _l: string, input: { title: string; notes: string }) {
    this.calls.push('insert');
    this.next += 1;
    const taskId = `aufgabe-${String(this.next)}`;
    this.tasks.set(taskId, { taskId, ...input, completed: false, deleted: false });
    return Promise.resolve({ ok: true as const, value: { taskId } });
  }
  completeTask(_t: string, _l: string, taskId: string) {
    this.calls.push('complete');
    this.outside(taskId, { completed: true });
    return Promise.resolve({ ok: true as const, value: null });
  }
  deleteTask(_t: string, _l: string, taskId: string) {
    this.calls.push('delete');
    this.tasks.delete(taskId);
    return Promise.resolve({ ok: true as const, value: null });
  }
}

let store: DocumentStore;
let ctx: CommandContext;
let google: FakeTasks;
let n: number;
let listId: string;
let keys: Record<string, string>;
const run = () => {
  const deps: SyncDeps = {
    store,
    api: google as unknown as GoogleApi,
    now: NOW,
    today: '2026-12-02',
    newId: () => ID((n += 1)),
  };
  return syncGoogleTasks(deps);
};
const events = () => store.list('shopping-event').map((d) => shoppingEventSchema.parse(d.data));

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 100;
  ctx = { by: ID(900), now: NOW, newId: () => ID((n += 1)) };
  google = new FakeTasks();
  setGoogleClient(store, ctx, {
    clientId: 'erfunden-client-id',
    clientSecret: 'erfunden-geheimnis',
  });
  storeGoogleTokens(store, ctx, {
    accessToken: 'zugang',
    expiresAt: '2026-12-02T10:30:00.000Z',
    refreshToken: 'erneuern',
    scopes: [GOOGLE_CALENDAR_SCOPE, GOOGLE_TASKS_SCOPE],
  });
  setGoogleSettings(store, ctx, { tasksEnabled: true });
  const list = createShoppingList(store, ctx, { from: '2026-12-02', to: '2026-12-08' });
  if (!list.ok) throw new Error(list.reason);
  listId = list.value.id;
  for (const name of ['Milch', 'Brot', 'Äpfel']) addShoppingLine(store, ctx, listId, { name });
  keys = Object.fromEntries(
    (getCurrentList(store)?.list.lines ?? []).map((line) => [line.name, line.key]),
  );
});

describe('syncGoogleTasks', () => {
  it('makes the list and inserts every open line with its note; the list id is kept', async () => {
    const outcome = await run();
    expect(outcome).toMatchObject({ ran: true, inserted: 3, completed: 0, removed: 0, checked: 0 });
    expect(outcome.ran && outcome.error).toBeUndefined();
    expect([...google.lists.values()]).toEqual(['Smutje Einkauf']);
    expect(google.byNote(keys['Milch'] ?? '')).toMatchObject({
      title: 'Milch',
      notes: `smutje:${listId}:${keys['Milch'] ?? ''}`,
    });
    expect(getGoogle(store)?.conn.tasks).toEqual({ enabled: true, listId: 'liste-1' });
  });

  it('inserts back to front, so the first line of the list ends up on top at Google', async () => {
    await run();
    const listed = (getCurrentList(store)?.list.lines ?? []).map((line) => line.name);
    expect([...google.tasks.values()].map((t) => t.title)).toEqual([...listed].reverse());
  });

  it('a second run changes nothing at Google and nothing in Smutje', async () => {
    await run();
    google.calls = [];
    const before = events().length;
    const outcome = await run();
    expect(outcome).toMatchObject({ ran: true, inserted: 0, completed: 0, removed: 0, checked: 0 });
    expect(google.calls).toEqual(['list']);
    expect(events()).toHaveLength(before);
  });

  it('a task checked at Google makes the line bought via tasks; a second run does nothing more', async () => {
    await run();
    const milk = google.byNote(keys['Milch'] ?? '');
    google.outside(milk?.taskId ?? '', { completed: true });
    expect(await run()).toMatchObject({ ran: true, checked: 1, inserted: 0 });
    expect(events()).toMatchObject([
      { key: keys['Milch'], status: 'bought', via: 'tasks', by: ID(900) },
    ]);
    google.calls = [];
    expect(await run()).toMatchObject({ ran: true, checked: 0, completed: 0 });
    expect(events()).toHaveLength(1);
    expect(google.calls).toEqual(['list']);
  });

  it('a line bought in Smutje completes its task at Google', async () => {
    await run();
    const sent = sendShoppingEvents(store, ctx, [
      { id: ID(50), listId, key: keys['Brot'] ?? '', basedOn: null, status: 'bought', at: NOW },
    ]);
    expect(sent.ok).toBe(true);
    expect(await run()).toMatchObject({ ran: true, completed: 1, checked: 0 });
    expect(google.byNote(keys['Brot'] ?? '')?.completed).toBe(true);
  });

  it('a line open again gets a new task although its old one is completed at Google', async () => {
    await run();
    const key = keys['Milch'] ?? '';
    google.outside(google.byNote(key)?.taskId ?? '', {
      completed: true,
      updatedAt: '2026-12-02T09:00:00.000Z',
    });
    // What `refreshShoppingList` does for a bought line the plan needs again: no events, `openedAt` now.
    const current = getCurrentList(store);
    if (current === undefined) throw new Error('no list');
    const lines = current.list.lines.map((l) =>
      l.key === key ? { ...l, openedAt: '2026-12-02T09:30:00.000Z' } : l,
    );
    const written = store.write({ command: 'test', by: ID(900), at: NOW }, [
      {
        type: 'put',
        kind: 'shopping-list',
        id: listId,
        expectedVersion: current.version,
        data: { ...current.list, lines },
      },
    ]);
    expect(written.ok).toBe(true);
    expect(await run()).toMatchObject({ ran: true, checked: 0, inserted: 1 });
    expect(events()).toHaveLength(0);
    const forKey = [...google.tasks.values()].filter((t) => t.notes?.endsWith(`:${key}`));
    expect(forKey.map((t) => t.completed)).toEqual([true, false]);
  });

  it('a task deleted at Google changes nothing, and the line gets no new one', async () => {
    await run();
    google.outside(google.byNote(keys['Äpfel'] ?? '')?.taskId ?? '', { deleted: true });
    google.calls = [];
    expect(await run()).toMatchObject({
      ran: true,
      inserted: 0,
      removed: 0,
      completed: 0,
      checked: 0,
    });
    expect(google.calls).toEqual(['list']);
  });

  it('a task without a note of Smutje is never touched', async () => {
    google.lists.set('liste-1', 'Smutje Einkauf');
    google.tasks.set('eigene', {
      taskId: 'eigene',
      title: 'Eigene',
      completed: false,
      deleted: false,
    });
    await run();
    expect(google.tasks.get('eigene')).toMatchObject({ completed: false, deleted: false });
  });

  it('a list deleted at Google is made again and filled anew', async () => {
    await run();
    google.lists.clear();
    google.tasks.clear();
    expect(await run()).toMatchObject({ ran: true, inserted: 3 });
    expect(google.lists.size).toBe(1);
    expect(getGoogle(store)?.conn.tasks?.listId).toBe([...google.lists.keys()][0]);
  });

  it('does nothing while the switch is off or the right for Tasks is missing', async () => {
    setGoogleSettings(store, ctx, { tasksEnabled: false });
    expect(await run()).toEqual({ ran: false, why: 'off' });
    expect(google.calls).toEqual([]);
    const current = getGoogle(store);
    expect(current?.conn.tasks?.enabled).toBe(false);
  });

  it('refuses to switch on without the right for Tasks', () => {
    storeGoogleTokens(store, ctx, {
      accessToken: 'zugang',
      expiresAt: '2026-12-02T10:30:00.000Z',
      scopes: [GOOGLE_CALENDAR_SCOPE],
    });
    setGoogleSettings(store, ctx, { tasksEnabled: false });
    const result = setGoogleSettings(store, ctx, { tasksEnabled: true });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('after a failure of the access the connection says reauth and the next run stays off', async () => {
    google.failWith = { ok: false, reason: 'reauth' };
    const outcome = await run();
    expect(outcome).toMatchObject({ ran: true, error: 'reauth' });
    expect(getGoogle(store)?.conn.lastError).toBe('reauth');
    expect(await run()).toEqual({ ran: false, why: 'off' });
  });

  it('a quota failure is reported but not stored at the connection', async () => {
    google.failWith = { ok: false, reason: 'quota' };
    expect(await run()).toMatchObject({ ran: true, error: 'quota' });
    expect(getGoogle(store)?.conn.lastError).toBeUndefined();
  });
});
