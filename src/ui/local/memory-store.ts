// Device store in memory for tests; copies on write and read like IndexedDB does (ADR-017).
import type { SyncArea } from '../../domain/offline/news.ts';
import {
  byCreatedAt,
  parseArea,
  parseMeta,
  parsePending,
  withoutAccount,
  type DeviceMeta,
  type LocalStore,
  type PendingChange,
} from './store.ts';

export function createMemoryStore(newId: () => string = () => crypto.randomUUID()): LocalStore {
  let meta: unknown;
  const areas = new Map<SyncArea, unknown>();
  const pending = new Map<string, unknown>();

  const currentMeta = (): DeviceMeta => {
    const current = parseMeta(meta, newId);
    meta = structuredClone(current);
    return current;
  };

  return {
    readMeta: () => Promise.resolve(currentMeta()),
    writeMeta: (patch) => {
      meta = structuredClone({ ...currentMeta(), ...patch });
      return Promise.resolve();
    },
    readArea: (area) => Promise.resolve(parseArea(structuredClone(areas.get(area)), area)),
    writeArea: (stored) => {
      areas.set(stored.area, structuredClone(stored));
      return Promise.resolve();
    },
    clearAccount: () => {
      meta = withoutAccount(currentMeta());
      areas.clear();
      return Promise.resolve();
    },
    listPending: () =>
      Promise.resolve(
        [...pending.values()]
          .map((raw) => parsePending(structuredClone(raw)))
          .filter((change): change is PendingChange => change !== undefined)
          .sort(byCreatedAt),
      ),
    addPending: (change) => {
      pending.set(change.id, structuredClone(change));
      return Promise.resolve();
    },
    replacePending: (change) => {
      if (pending.has(change.id)) pending.set(change.id, structuredClone(change));
      return Promise.resolve();
    },
    removePending: (ids) => {
      for (const id of ids) pending.delete(id);
      return Promise.resolve();
    },
  };
}
