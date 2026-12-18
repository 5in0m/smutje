// Google Tasks API v1 for the list „Smutje Einkauf“: find or make the list, read all tasks (with completed, hidden and deleted ones), insert, complete, delete; answers read loosely, never a body in an error (T9, P13, ADR-025, ADR-040).
import { z } from 'zod';
import type { GoogleResult } from '../../domain/ports.ts';
import type { RemoteTask } from '../../domain/shopping/tasks-sync.ts';
import { failureOf, googleRequest, type GoogleFetch } from './http.ts';

export const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
/** A shopping list fits in a few pages; more is cut off rather than looping. */
const MAX_PAGES = 20;

const idSchema = z.object({ id: z.string().min(1).max(300) });
const listsSchema = z.object({
  items: z
    .array(z.object({ id: z.string().min(1).max(300), title: z.string().max(1000).optional() }))
    .max(200)
    .optional(),
  nextPageToken: z.string().max(2000).optional(),
});
/** Read loosely: a foreign format; a task without notes is a foreign one. */
const taskSchema = z.object({
  id: z.string().min(1).max(300),
  notes: z.string().max(8192).optional(),
  status: z.string().max(20).optional(),
  deleted: z.boolean().optional(),
  updated: z.string().max(40).optional(),
});
const tasksSchema = z.object({
  items: z.array(z.unknown()).max(1000).optional(),
  nextPageToken: z.string().max(2000).optional(),
});

const tasksUrl = (listId: string) => `${TASKS_API}/lists/${encodeURIComponent(listId)}/tasks`;

export async function ensureTaskList(
  fetch: GoogleFetch,
  token: string,
  title: string,
): Promise<GoogleResult<{ id: string }>> {
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ maxResults: '100' });
    if (pageToken !== undefined) params.set('pageToken', pageToken);
    const answer = await googleRequest(fetch, {
      method: 'GET',
      url: `${TASKS_API}/users/@me/lists?${params.toString()}`,
      token,
    });
    if (!answer.ok) return answer;
    if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
    const parsed = listsSchema.safeParse(answer.json);
    if (!parsed.success) return { ok: false, reason: 'bad-answer' };
    const found = parsed.data.items?.find((item) => item.title === title);
    if (found !== undefined) return { ok: true, value: { id: found.id } };
    pageToken = parsed.data.nextPageToken;
    if (pageToken === undefined) break;
  }
  const made = await googleRequest(fetch, {
    method: 'POST',
    url: `${TASKS_API}/users/@me/lists`,
    token,
    json: { title },
  });
  if (!made.ok) return made;
  if (made.status !== 200) return { ok: false, reason: failureOf(made.status, made.json) };
  const parsed = idSchema.safeParse(made.json);
  return parsed.success
    ? { ok: true, value: { id: parsed.data.id } }
    : { ok: false, reason: 'bad-answer' };
}

export async function listTasks(
  fetch: GoogleFetch,
  token: string,
  listId: string,
): Promise<GoogleResult<RemoteTask[]>> {
  const tasks: RemoteTask[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      showCompleted: 'true',
      showHidden: 'true',
      showDeleted: 'true',
      maxResults: '100',
    });
    if (pageToken !== undefined) params.set('pageToken', pageToken);
    const answer = await googleRequest(fetch, {
      method: 'GET',
      url: `${tasksUrl(listId)}?${params.toString()}`,
      token,
    });
    if (!answer.ok) return answer;
    if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
    const parsed = tasksSchema.safeParse(answer.json);
    if (!parsed.success) return { ok: false, reason: 'bad-answer' };
    for (const item of parsed.data.items ?? []) {
      const task = taskSchema.safeParse(item);
      if (!task.success) continue;
      tasks.push({
        taskId: task.data.id,
        ...(task.data.notes === undefined ? {} : { notes: task.data.notes }),
        completed: task.data.status === 'completed',
        deleted: task.data.deleted === true,
        ...(task.data.updated === undefined ? {} : { updatedAt: task.data.updated }),
      });
    }
    pageToken = parsed.data.nextPageToken;
    if (pageToken === undefined) return { ok: true, value: tasks };
  }
  // More pages than a list can have: better to stop than to plan on half a list.
  return { ok: false, reason: 'bad-answer' };
}

export async function insertTask(
  fetch: GoogleFetch,
  token: string,
  listId: string,
  input: { title: string; notes: string },
): Promise<GoogleResult<{ taskId: string }>> {
  const answer = await googleRequest(fetch, {
    method: 'POST',
    url: tasksUrl(listId),
    token,
    json: { title: input.title, notes: input.notes },
  });
  if (!answer.ok) return answer;
  if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
  const parsed = idSchema.safeParse(answer.json);
  return parsed.success
    ? { ok: true, value: { taskId: parsed.data.id } }
    : { ok: false, reason: 'bad-answer' };
}

export async function completeTask(
  fetch: GoogleFetch,
  token: string,
  listId: string,
  taskId: string,
): Promise<GoogleResult<null>> {
  const answer = await googleRequest(fetch, {
    method: 'PATCH',
    url: `${tasksUrl(listId)}/${encodeURIComponent(taskId)}`,
    token,
    json: { status: 'completed' },
  });
  if (!answer.ok) return answer;
  // A task that is gone meanwhile needs no completing.
  if (answer.status === 200 || answer.status === 404) return { ok: true, value: null };
  return { ok: false, reason: failureOf(answer.status, answer.json) };
}

export async function deleteTask(
  fetch: GoogleFetch,
  token: string,
  listId: string,
  taskId: string,
): Promise<GoogleResult<null>> {
  const answer = await googleRequest(fetch, {
    method: 'DELETE',
    url: `${tasksUrl(listId)}/${encodeURIComponent(taskId)}`,
    token,
  });
  if (!answer.ok) return answer;
  if ([200, 204, 404, 410].includes(answer.status)) return { ok: true, value: null };
  return { ok: false, reason: failureOf(answer.status, answer.json) };
}
