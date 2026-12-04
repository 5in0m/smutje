// Reads and changes the pantry snapshot on the device: list, editor and Heute read it, own writes keep it current (ADR-011, ADR-017).
import { pantrySnapshotResponse, type PantrySnapshot } from '../../domain/contract/pantry.ts';
import { pantryItemSchema, type PantryItem } from '../../domain/model/schema.ts';
import type { LocalStore } from '../local/store.ts';
import type { DeviceState } from './device.ts';

/** The snapshot of the device; `undefined` before the first sync or when the copy does not fit. */
export async function readPantrySnapshot(store: LocalStore): Promise<PantrySnapshot | undefined> {
  const stored = await store.readArea('pantry');
  const parsed = pantrySnapshotResponse.safeParse(stored?.data);
  return parsed.success ? parsed.data : undefined;
}

/** Stores the snapshot after an own write; seq and stand stay, the count follows. Without a copy nothing happens. */
export async function changePantry(
  device: DeviceState,
  store: LocalStore,
  change: (snapshot: PantrySnapshot) => PantrySnapshot,
): Promise<void> {
  const stored = await store.readArea('pantry');
  const current = await readPantrySnapshot(store);
  if (stored === undefined || current === undefined) return;
  const next = change(current);
  await store.writeArea({ ...stored, data: next });
  const info = device.areas.pantry;
  if (info !== undefined) info.count = next.items.length;
}

/** The item as the server stored it after `draft` was sent; `undefined` if the draft does not fit the schema. */
export function pantryItemFromDraft(
  draft: Record<string, unknown>,
  id: string,
): PantryItem | undefined {
  const parsed = pantryItemSchema.safeParse({ ...draft, id });
  return parsed.success ? parsed.data : undefined;
}
