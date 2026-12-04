// Device store in IndexedDB: database `smutje`, stores meta, areas and pending (ADR-017).
// Every method resolves only on `oncomplete` of its transaction: only then is a change stored.
// iOS cuts the connection of an app from the home screen in the background („Connection to Indexed
// Database server lost“); a failed transaction therefore opens a new connection and runs once more (X2).
import type { SyncArea } from '../../domain/offline/news.ts';
import {
  byCreatedAt,
  parseArea,
  parseMeta,
  parsePending,
  withoutAccount,
  type LocalStore,
  type PendingChange,
} from './store.ts';

const DB_NAME = 'smutje';
const DB_VERSION = 1;
const META = 'meta';
const AREAS = 'areas';
const PENDING = 'pending';
/** The single record in `meta`. */
const META_KEY = 'device';

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      if (!db.objectStoreNames.contains(AREAS)) db.createObjectStore(AREAS, { keyPath: 'area' });
      if (!db.objectStoreNames.contains(PENDING)) db.createObjectStore(PENDING, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB could not be opened.'));
    };
  });
}

/** Runs `work` in one transaction; resolves with what `work` hands back once the transaction is complete. */
function transact<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => () => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    // Throws at once on a lost connection; the promise then rejects.
    const tx = db.transaction(stores, mode);
    const result = work(tx);
    tx.oncomplete = () => {
      resolve(result());
    };
    const fail = (): void => {
      reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    };
    tx.onerror = fail;
    tx.onabort = fail;
  });
}

export function createIdbStore(
  factory: IDBFactory = indexedDB,
  newId: () => string = () => crypto.randomUUID(),
): LocalStore {
  let opened: Promise<IDBDatabase> | undefined;
  const connect = (): Promise<IDBDatabase> => {
    const next = openDatabase(factory).then((db) => {
      // Closed by the browser: the next transaction opens a new connection.
      db.onclose = () => {
        if (opened === next) opened = undefined;
      };
      return db;
    });
    // A failed open is not kept; the next call tries again.
    next.catch(() => {
      if (opened === next) opened = undefined;
    });
    return next;
  };
  const db = (): Promise<IDBDatabase> => (opened ??= connect());

  /**
   * Runs one transaction; when it fails, drops the connection and runs it once more on a new one.
   * A failed transaction changed nothing, so running it again is safe.
   */
  async function run<T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => () => T,
  ): Promise<T> {
    const first = await db().catch(() => undefined);
    if (first !== undefined) {
      try {
        return await transact(first, stores, mode, work);
      } catch {
        if (opened !== undefined && (await opened.catch(() => undefined)) === first) {
          opened = undefined;
          first.close();
        }
      }
    }
    return transact(await db(), stores, mode, work);
  }

  /** Reads the meta in `tx`, writes it back if it was missing or broken, and hands it to `next`. */
  const withMeta = (
    tx: IDBTransaction,
    next: (meta: ReturnType<typeof parseMeta>, store: IDBObjectStore) => void,
  ): void => {
    const store = tx.objectStore(META);
    const request = store.get(META_KEY);
    request.onsuccess = () => {
      next(parseMeta(request.result, newId), store);
    };
  };

  return {
    async readMeta() {
      return run([META], 'readwrite', (tx) => {
        let meta = parseMeta(undefined, newId);
        withMeta(tx, (current, store) => {
          meta = current;
          store.put(current, META_KEY);
        });
        return () => meta;
      });
    },
    async writeMeta(patch) {
      await run([META], 'readwrite', (tx) => {
        withMeta(tx, (current, store) => {
          store.put({ ...current, ...patch }, META_KEY);
        });
        return () => undefined;
      });
    },
    async readArea(area: SyncArea) {
      return run([AREAS], 'readonly', (tx) => {
        const request = tx.objectStore(AREAS).get(area);
        return () => parseArea(request.result, area);
      });
    },
    async writeArea(stored) {
      await run([AREAS], 'readwrite', (tx) => {
        tx.objectStore(AREAS).put(stored);
        return () => undefined;
      });
    },
    async clearAccount() {
      await run([META, AREAS], 'readwrite', (tx) => {
        withMeta(tx, (current, store) => {
          store.put(withoutAccount(current), META_KEY);
        });
        tx.objectStore(AREAS).clear();
        return () => undefined;
      });
    },
    async listPending() {
      return run([PENDING], 'readonly', (tx) => {
        const request = tx.objectStore(PENDING).getAll();
        return () =>
          (request.result as unknown[])
            .map(parsePending)
            .filter((change): change is PendingChange => change !== undefined)
            .sort(byCreatedAt);
      });
    },
    async addPending(change) {
      await run([PENDING], 'readwrite', (tx) => {
        tx.objectStore(PENDING).put(change);
        return () => undefined;
      });
    },
    async replacePending(change) {
      await run([PENDING], 'readwrite', (tx) => {
        const store = tx.objectStore(PENDING);
        const request = store.get(change.id);
        request.onsuccess = () => {
          if (request.result !== undefined) store.put(change);
        };
        return () => undefined;
      });
    },
    async removePending(ids) {
      await run([PENDING], 'readwrite', (tx) => {
        const store = tx.objectStore(PENDING);
        for (const id of ids) store.delete(id);
        return () => undefined;
      });
    },
  };
}
