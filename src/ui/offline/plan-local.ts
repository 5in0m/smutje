// Reads and changes the plan snapshot on the device: week, editor and Heute read it, own writes keep it current (ADR-017).
import { planSnapshotResponse, type PlanSnapshot } from '../../domain/contract/plan.ts';
import { planEntrySchema, type PlanEntry } from '../../domain/model/schema.ts';
import type { LocalStore } from '../local/store.ts';
import type { DeviceState } from './device.ts';

/** The snapshot of the device; `undefined` before the first sync or when the copy does not fit. */
export async function readPlanSnapshot(store: LocalStore): Promise<PlanSnapshot | undefined> {
  const stored = await store.readArea('plan');
  const parsed = planSnapshotResponse.safeParse(stored?.data);
  return parsed.success ? parsed.data : undefined;
}

/** Stores the snapshot after an own write; seq and stand stay, the count follows. Without a copy nothing happens. */
export async function changePlan(
  device: DeviceState,
  store: LocalStore,
  change: (snapshot: PlanSnapshot) => PlanSnapshot,
): Promise<void> {
  const stored = await store.readArea('plan');
  const current = await readPlanSnapshot(store);
  if (stored === undefined || current === undefined) return;
  const next = change(current);
  await store.writeArea({ ...stored, data: next });
  const info = device.areas.plan;
  if (info !== undefined) info.count = next.entries.length;
}

/** The entry as the server stored it after `draft` was sent; `undefined` if the draft does not fit the schema. */
export function planEntryFromDraft(
  draft: Record<string, unknown>,
  id: string,
  cooked: boolean,
): PlanEntry | undefined {
  const parsed = planEntrySchema.safeParse({ ...draft, id, cooked });
  return parsed.success ? parsed.data : undefined;
}
