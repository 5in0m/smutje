// Puts one line on the shopping list: on the server with a connection, else waiting on the device until „Senden“; shared by „Was fehlt?“ and „Wird knapp“ (P34, step V11, ADR-043).
import { invalidResponse, writeResponse } from '../../domain/contract/recipes.ts';
import { sendJson } from '../api/client.ts';
import type { LocalStore } from '../local/store.ts';
import type { AddChoice } from '../shopping-view.ts';
import type { DeviceState } from './device.ts';
import { addPendingLine, pendingOfAdd, type Catalog, type Clock } from './shopping-local.ts';

/** `added`: the server has it (`tx` of its command); `waiting`: it waits on the device; `there`: a line with this key is already on the list, nothing was written; `elsewhere`: the server already has a line with this key (another device or the plan put it there), nothing was written; `failed`: the server refused. */
export type AddOutcome =
  | { kind: 'added'; tx: number }
  | { kind: 'waiting' }
  | { kind: 'there'; key: string }
  | { kind: 'elsewhere'; key: string }
  | { kind: 'failed' };

export interface AddInput {
  store: LocalStore;
  device: DeviceState;
  /** The current list and its version. */
  list: { id: string; version: number };
  offline: boolean;
  choice: AddChoice;
  catalog: Catalog;
  /** Keys of the lines on the list now, the ones waiting on the device included. */
  knownKeys: ReadonlySet<string>;
  clock: Clock;
  fetcher?: typeof fetch;
}

/** The line waits on the device; one with the same key already there is not written twice. */
async function writeDown(input: AddInput): Promise<AddOutcome> {
  const { store, device, list, choice, catalog, clock } = input;
  const add = addPendingLine({ listId: list.id, ...choice, ...catalog }, clock);
  if (input.knownKeys.has(add.key)) return { kind: 'there', key: add.key };
  await store.addPending(pendingOfAdd(add));
  device.pending = (await store.listPending()).length;
  return { kind: 'waiting' };
}

/** Online `POST …/lines`; without a connection (offline, or the request does not get through) the line is written down on the device (ADR-043). */
export async function putLineOnList(input: AddInput): Promise<AddOutcome> {
  if (input.offline) return writeDown(input);
  const result = await sendJson(
    'POST',
    `/api/shopping/lists/${encodeURIComponent(input.list.id)}/lines`,
    { version: input.list.version, ...input.choice },
    writeResponse,
    input.fetcher,
  );
  if (!result.ok) {
    if (result.status === 0) return writeDown(input);
    const invalid = invalidResponse.safeParse(result.body);
    if (invalid.success && invalid.data.findings.some((f) => f.code === 'duplicate-line')) {
      const { list, choice, catalog, clock } = input;
      return {
        kind: 'elsewhere',
        key: addPendingLine({ listId: list.id, ...choice, ...catalog }, clock).key,
      };
    }
    return { kind: 'failed' };
  }
  return { kind: 'added', tx: result.value.tx };
}
