// One run of the Google Tasks sync: access (refresh once), the list „Smutje Einkauf“, plan from the current shopping list and the tasks, tasks checked at Google become „gekauft“ (`via: 'tasks'`), then complete, delete, insert; stateless, the note of a task ties it to its line (T9, P13, ADR-025, ADR-040).
import {
  hasTasksScope,
  type ConnectionError,
  type GoogleConnection,
} from '../domain/calendar/connection.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import { lineState } from '../domain/model/shopping.ts';
import { shoppingLineTitle } from '../domain/model/shopping-title.ts';
import type { DocumentStore, GoogleFailure } from '../domain/ports.ts';
import { planTasksSync, taskNote, type RemoteTask } from '../domain/shopping/tasks-sync.ts';
import { accessor, type SyncDeps } from './calendar-sync.ts';
import { checkLines } from './check-lines.ts';
import { getGoogle } from './google-connection.ts';
import { listFoods } from './foods.ts';
import { getCurrentList, listEvents } from './shopping.ts';

/** The title of the list at Google. */
export const TASK_LIST_TITLE = 'Smutje Einkauf';
/** At most this many writes at Google per run; the rest follows in the next one (as at the calendar). */
export const MAX_TASK_WRITES = 500;

export type TasksOutcome =
  | { ran: false; why: 'off' }
  | {
      ran: true;
      error?: ConnectionError;
      inserted: number;
      completed: number;
      removed: number;
      checked: number;
    };

const errorOf = (reason: GoogleFailure): ConnectionError =>
  reason === 'reauth' ? 'reauth' : reason === 'quota' ? 'quota' : 'network';

/**
 * Saves refreshed tokens and the list id on top of the newest version. Only `reauth` is stored as
 * an error: it is the one the household has to act on, and the calendar's own state stays its own.
 */
function saveAccess(
  store: DocumentStore,
  deps: SyncDeps,
  from: GoogleConnection,
  error: ConnectionError | undefined,
): void {
  const latest = getGoogle(store);
  if (latest === undefined) return; // disconnected meanwhile
  const next: GoogleConnection = { ...latest.conn };
  for (const field of ['accessToken', 'accessExpiresAt', 'refreshToken'] as const) {
    const value = from[field];
    if (value !== undefined) next[field] = value;
  }
  const listId = from.tasks?.listId;
  if (listId !== undefined && next.tasks !== undefined) next.tasks = { ...next.tasks, listId };
  if (error === 'reauth') next.lastError = 'reauth';
  if (JSON.stringify(next) === JSON.stringify(latest.conn)) return;
  store.write({ command: 'calendar-sync.update', by: latest.conn.setBy, at: deps.now }, [
    {
      type: 'put',
      kind: 'connection',
      id: latest.conn.id,
      expectedVersion: latest.version,
      data: next,
    },
  ]);
}

/** The open lines with their state, titled for outside, in the order of the list. */
function currentLines(store: DocumentStore) {
  const current = getCurrentList(store);
  if (current === undefined) return { listId: null, lines: [] };
  const events = listEvents(store, current.list.id).map((entry) => entry.event);
  const foods = new Map(listFoods(store).foods.map(({ food }) => [food.id, food]));
  return {
    listId: current.list.id,
    lines: current.list.lines.map((line) => ({
      key: line.key,
      title: shoppingLineTitle(
        line,
        measuresOf(line.foodId === undefined ? undefined : foods.get(line.foodId)).piece,
      ),
      state: lineState(events.filter((e) => e.key === line.key)).status,
      openedAt: line.openedAt ?? line.addedAt ?? current.list.createdAt,
    })),
  };
}

/** One run; does nothing while off, without the right for Tasks or after `reauth`. */
export async function syncGoogleTasks(deps: SyncDeps): Promise<TasksOutcome> {
  const { store } = deps;
  const found = getGoogle(store)?.conn;
  if (
    found === undefined ||
    found.tasks?.enabled !== true ||
    found.refreshToken === undefined ||
    found.lastError === 'reauth' ||
    !hasTasksScope(found)
  ) {
    return { ran: false, why: 'off' };
  }
  const { state, call } = accessor(deps, found);
  const counts = { inserted: 0, completed: 0, removed: 0, checked: 0 };
  const stop = (reason: GoogleFailure): TasksOutcome => {
    const error = errorOf(reason);
    saveAccess(store, deps, state.conn, error);
    return { ran: true, error, ...counts };
  };
  const setList = (id: string): void => {
    state.conn = { ...state.conn, tasks: { enabled: true, listId: id } };
  };

  if (state.conn.tasks?.listId === undefined) {
    const made = await call((token) => deps.api.ensureTaskList(token, TASK_LIST_TITLE));
    if (!made.ok) return stop(made.reason);
    setList(made.value.id);
  }
  const listId = (): string => state.conn.tasks?.listId ?? '';
  let tasks = await call((token) => deps.api.listTasks(token, listId()));
  if (!tasks.ok && tasks.reason === 'not-found') {
    // The list was deleted at Google: a new one, everything written anew.
    const made = await call((token) => deps.api.ensureTaskList(token, TASK_LIST_TITLE));
    if (!made.ok) return stop(made.reason);
    setList(made.value.id);
    tasks = await call((token) => deps.api.listTasks(token, listId()));
  }
  if (!tasks.ok) return stop(tasks.reason);
  const remote: readonly RemoteTask[] = tasks.value;

  const { listId: shoppingListId, lines } = currentLines(store);
  const plan = planTasksSync({ listId: shoppingListId, lines, tasks: remote });
  if (shoppingListId !== null && plan.checked.length > 0) {
    // A refused write (a race) is not a failure of the run; the keys come up again next time.
    const checked = checkLines(
      store,
      { listId: shoppingListId, keys: plan.checked, via: 'tasks' },
      { by: state.conn.setBy, now: deps.now, newId: deps.newId },
    );
    if (checked.ok) counts.checked = checked.value.accepted.length;
  }

  let budget = MAX_TASK_WRITES;
  let failure: GoogleFailure | undefined;
  const spend = async (run: () => Promise<{ ok: boolean; reason?: GoogleFailure }>) => {
    if (failure !== undefined || budget <= 0) return false;
    budget -= 1;
    const result = await run();
    if (!result.ok) failure = result.reason ?? 'network';
    return result.ok;
  };
  for (const taskId of plan.complete) {
    if (await spend(() => call((t) => deps.api.completeTask(t, listId(), taskId)))) {
      counts.completed += 1;
    }
  }
  for (const taskId of plan.remove) {
    if (await spend(() => call((t) => deps.api.deleteTask(t, listId(), taskId)))) {
      counts.removed += 1;
    }
  }
  // Google puts a new task on top; inserted back to front, the first line ends up first.
  for (const line of [...plan.insert].reverse()) {
    const notes = taskNote(shoppingListId ?? '', line.key);
    const done = await spend(() =>
      call((t) => deps.api.insertTask(t, listId(), { title: line.title, notes })),
    );
    if (done) counts.inserted += 1;
  }
  if (failure !== undefined) return stop(failure);
  saveAccess(store, deps, state.conn, undefined);
  return { ran: true, ...counts };
}
