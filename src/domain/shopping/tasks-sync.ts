// Pure plan of one sync between the shopping list and the Google Tasks list „Smutje Einkauf“: what to insert, complete and remove at Google and which keys were checked there; stateless, the note `smutje:<listId>:<key>` ties a task to its line (T9, ADR-025, ADR-040).
import type { LineStatus } from '../model/schema.ts';

/** A task as read from Google; `deleted` only if the list was read with deleted ones. */
export interface RemoteTask {
  taskId: string;
  notes?: string;
  completed: boolean;
  deleted: boolean;
  updatedAt?: string; // RFC 3339, last change at Google
}

export interface TasksSyncLine {
  key: string;
  title: string;
  state: LineStatus | 'conflict';
  openedAt: string; // since when the line is open (ADR-074)
}

export interface TasksSyncPlan {
  insert: { key: string; title: string }[];
  /** Task ids to mark as completed (the line is bought in Smutje). */
  complete: string[];
  /** Task ids to delete (old list, line gone or settled without buying). */
  remove: string[];
  /** Keys of lines checked at Google that are still planned here: report them as bought. */
  checked: string[];
}

const NOTE_PREFIX = 'smutje:';

/** The note for a task of `key` on the shopping list `listId`. */
export const taskNote = (listId: string, key: string): string => `${NOTE_PREFIX}${listId}:${key}`;

/** List and key of a note of Smutje; undefined for a foreign task (never touched). */
export function parseTaskNote(
  notes: string | undefined,
): { listId: string; key: string } | undefined {
  if (notes === undefined || !notes.startsWith(NOTE_PREFIX)) return undefined;
  const rest = notes.slice(NOTE_PREFIX.length);
  const cut = rest.indexOf(':');
  if (cut <= 0 || cut === rest.length - 1) return undefined;
  return { listId: rest.slice(0, cut), key: rest.slice(cut + 1) };
}

const isStale = (task: RemoteTask, line: TasksSyncLine): boolean =>
  task.updatedAt !== undefined && Date.parse(task.updatedAt) < Date.parse(line.openedAt);

/**
 * Rules: a task of another list goes; a planned line without a task is inserted; a task checked
 * at Google for a planned line reports the key; a bought line completes its open task; an open task
 * whose line is gone or settled without buying goes; a deleted task changes nothing (and the line
 * gets no new one); a task changed before the line was opened belongs to an earlier life: open it goes,
 * otherwise it is passed over; a conflict touches nothing; tasks without a note of Smutje are never touched.
 */
export function planTasksSync(input: {
  listId: string | null;
  lines: readonly TasksSyncLine[];
  tasks: readonly RemoteTask[];
}): TasksSyncPlan {
  const plan: TasksSyncPlan = { insert: [], complete: [], remove: [], checked: [] };
  const lineOf = new Map(input.lines.map((line) => [line.key, line]));
  const seen = new Set<string>();
  for (const task of input.tasks) {
    const note = parseTaskNote(task.notes);
    if (note === undefined) continue;
    if (note.listId !== input.listId) {
      if (!task.deleted && !task.completed) plan.remove.push(task.taskId);
      continue;
    }
    const line = lineOf.get(note.key);
    // A task from an earlier life of the line (before it was open again) never checks it (E19, ADR-074).
    if (line !== undefined && isStale(task, line)) {
      if (!task.completed && !task.deleted) plan.remove.push(task.taskId);
      continue;
    }
    // A second task for the same key (a raced run) is only cleaned up while open.
    const duplicate = seen.has(note.key);
    seen.add(note.key);
    if (task.deleted) continue;
    if (line === undefined || duplicate) {
      if (!task.completed) plan.remove.push(task.taskId);
      continue;
    }
    if (line.state === 'planned') {
      if (task.completed) plan.checked.push(line.key);
    } else if (line.state === 'bought') {
      if (!task.completed) plan.complete.push(task.taskId);
    } else if (line.state !== 'conflict' && !task.completed) {
      plan.remove.push(task.taskId);
    }
  }
  for (const line of input.lines) {
    if (line.state === 'planned' && !seen.has(line.key)) {
      plan.insert.push({ key: line.key, title: line.title });
    }
  }
  return plan;
}
