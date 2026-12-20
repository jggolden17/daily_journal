/**
 * Durable, per-entry outbox of unsynced journal edits (IndexedDB).
 *
 * Holds the latest local content for each entry until the server has acknowledged it, so edits
 * survive going offline, closing the tab mid-sync, or the browser being killed. Records are removed
 * as soon as they sync. Content is stored in plain text on the device until then.
 */

export interface OutboxRecord {
  id: string;
  date: string; // YYYY-MM-DD the entry belongs to
  content: string;
  /** Explicit written_at change requested by the user, if any. */
  writtenAt?: string;
  /** Server updated_at this edit was based on; null if the entry may not exist on the server yet. */
  baseUpdatedAt: string | null;
  /** When the first unsynced edit was made; used as written_at when the entry is created. */
  firstQueuedAt: string;
  /** Unique per save, so a sync can tell whether the record was superseded while it was in flight. */
  version: string;
}

export interface OutboxStore {
  put: (record: OutboxRecord) => Promise<void>;
  all: () => Promise<OutboxRecord[]>;
  /** Delete the record; with `version`, only if it has not been superseded. */
  remove: (id: string, version?: string) => Promise<void>;
  /** Delete every record (sign-out). */
  clear: () => Promise<void>;
}

const DB_NAME = 'daily-journal';
const DB_VERSION = 1;
const STORE_NAME = 'entry-outbox';

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

export function createIndexedDbOutbox(factory: IDBFactory = indexedDB): OutboxStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const db = () => {
    if (!dbPromise) {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      dbPromise = promisify(request);
      // Allow a later retry if opening failed (e.g. storage temporarily unavailable)
      dbPromise.catch(() => {
        dbPromise = null;
      });
    }
    return dbPromise;
  };

  return {
    async put(record) {
      const tx = (await db()).transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      await transactionDone(tx);
    },
    async all() {
      const tx = (await db()).transaction(STORE_NAME, 'readonly');
      return promisify(tx.objectStore(STORE_NAME).getAll() as IDBRequest<OutboxRecord[]>);
    },
    async remove(id, version) {
      const tx = (await db()).transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const existing = (await promisify(store.get(id))) as OutboxRecord | undefined;
      if (existing && (version === undefined || existing.version === version)) {
        store.delete(id);
      }
      await transactionDone(tx);
    },
    async clear() {
      const tx = (await db()).transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      await transactionDone(tx);
    },
  };
}

/** Non-persistent store, for tests and browsers without IndexedDB. */
export function createMemoryOutbox(initial: OutboxRecord[] = []): OutboxStore & { snapshot: () => OutboxRecord[] } {
  const rows = new Map(initial.map((r) => [r.id, { ...r }]));
  return {
    async put(record) {
      rows.set(record.id, { ...record });
    },
    async all() {
      return [...rows.values()].map((r) => ({ ...r }));
    },
    async remove(id, version) {
      const existing = rows.get(id);
      if (existing && (version === undefined || existing.version === version)) {
        rows.delete(id);
      }
    },
    async clear() {
      rows.clear();
    },
    snapshot: () => [...rows.values()].map((r) => ({ ...r })),
  };
}
