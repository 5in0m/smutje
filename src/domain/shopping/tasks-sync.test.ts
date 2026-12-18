// Tests the rules of the Google Tasks sync, one case each, with invented lines and tasks (T9, ADR-025).
import { describe, expect, it } from 'vitest';
import {
  parseTaskNote,
  planTasksSync,
  taskNote,
  type RemoteTask,
  type TasksSyncLine,
} from './tasks-sync.ts';

const L = 'liste-1';
const line = (key: string, state: TasksSyncLine['state'] = 'planned'): TasksSyncLine => ({
  key,
  title: `Titel ${key}`,
  state,
  openedAt: '2026-12-17T10:00:00.000Z',
});
const task = (id: string, key: string, over: Partial<RemoteTask> = {}): RemoteTask => ({
  taskId: id,
  notes: taskNote(L, key),
  completed: false,
  deleted: false,
  ...over,
});
const none = { insert: [], complete: [], remove: [], checked: [] };

describe('taskNote', () => {
  it('round-trips and rejects foreign notes', () => {
    expect(parseTaskNote(taskNote('a', 'k:1'))).toEqual({ listId: 'a', key: 'k:1' });
    expect(parseTaskNote('Milch kaufen')).toBeUndefined();
    expect(parseTaskNote(undefined)).toBeUndefined();
    expect(parseTaskNote('smutje:nur')).toBeUndefined();
  });
});

describe('planTasksSync', () => {
  it('a planned line without a task is inserted', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [line('a'), line('b')],
      tasks: [task('t1', 'a')],
    });
    expect(plan).toEqual({ ...none, insert: [{ key: 'b', title: 'Titel b' }] });
  });

  it('a task checked at Google for a planned line reports its key; no new task is made', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [line('a')],
      tasks: [task('t1', 'a', { completed: true })],
    });
    expect(plan).toEqual({ ...none, checked: ['a'] });
  });

  it('a bought line completes its open task and gets none if there is no task', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [line('a', 'bought'), line('b', 'bought')],
      tasks: [task('t1', 'a')],
    });
    expect(plan).toEqual({ ...none, complete: ['t1'] });
  });

  it('an open task whose line is gone goes; a completed one stays', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [],
      tasks: [task('t1', 'a'), task('t2', 'b', { completed: true })],
    });
    expect(plan).toEqual({ ...none, remove: ['t1'] });
  });

  it('an open task of a line settled without buying goes; a conflict touches nothing', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [line('a', 'not-bought'), line('b', 'discarded'), line('c', 'conflict')],
      tasks: [task('t1', 'a'), task('t2', 'b'), task('t3', 'c')],
    });
    expect(plan).toEqual({ ...none, remove: ['t1', 't2'] });
  });

  it('a deleted task changes nothing and the planned line is not inserted again', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [line('a')],
      tasks: [task('t1', 'a', { deleted: true })],
    });
    expect(plan).toEqual(none);
  });

  it('a task of another list goes; a new list inserts every planned line', () => {
    const plan = planTasksSync({
      listId: 'liste-2',
      lines: [line('a'), line('b', 'bought')],
      tasks: [task('t1', 'a'), task('t2', 'b')],
    });
    expect(plan).toEqual({
      ...none,
      remove: ['t1', 't2'],
      insert: [{ key: 'a', title: 'Titel a' }],
    });
  });

  it('without a list every task of Smutje goes', () => {
    const plan = planTasksSync({ listId: null, lines: [], tasks: [task('t1', 'a')] });
    expect(plan).toEqual({ ...none, remove: ['t1'] });
  });

  it('a task without a note of Smutje is never touched', () => {
    const foreign: RemoteTask = {
      taskId: 'x',
      notes: 'meine Notiz',
      completed: false,
      deleted: false,
    };
    const bare: RemoteTask = { taskId: 'y', completed: true, deleted: false };
    expect(planTasksSync({ listId: L, lines: [], tasks: [foreign, bare] })).toEqual(none);
  });

  it('a second open task for the same key is cleaned up', () => {
    const plan = planTasksSync({
      listId: L,
      lines: [line('a')],
      tasks: [task('t1', 'a'), task('t2', 'a')],
    });
    expect(plan).toEqual({ ...none, remove: ['t2'] });
  });
  describe('a task from an earlier life of the line (E19)', () => {
    const old = '2026-12-16T09:00:00.000Z';
    const fresh = '2026-12-17T11:00:00.000Z';
    const inserted = { ...none, insert: [{ key: 'a', title: 'Titel a' }] };

    it('a completed old task does not check the line, which gets a new task', () => {
      const tasks = [task('t1', 'a', { completed: true, updatedAt: old })];
      expect(planTasksSync({ listId: L, lines: [line('a')], tasks })).toEqual(inserted);
    });

    it('an open old task is removed and the line gets a new task', () => {
      const tasks = [task('t1', 'a', { updatedAt: old })];
      expect(planTasksSync({ listId: L, lines: [line('a')], tasks })).toEqual({
        ...inserted,
        remove: ['t1'],
      });
    });

    it('a deleted old task is passed over and the line gets a new task', () => {
      const tasks = [task('t1', 'a', { deleted: true, updatedAt: old })];
      expect(planTasksSync({ listId: L, lines: [line('a')], tasks })).toEqual(inserted);
    });

    it('a task completed after the line was opened checks it', () => {
      const tasks = [task('t1', 'a', { completed: true, updatedAt: fresh })];
      expect(planTasksSync({ listId: L, lines: [line('a')], tasks })).toEqual({
        ...none,
        checked: ['a'],
      });
    });

    it('a completed task without a change time checks the line as before', () => {
      const tasks = [task('t1', 'a', { completed: true })];
      expect(planTasksSync({ listId: L, lines: [line('a')], tasks })).toEqual({
        ...none,
        checked: ['a'],
      });
    });
  });
});
