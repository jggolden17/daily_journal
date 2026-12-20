import { journalApi } from '../api/journal';
import { newEntryId } from '../utils/ids';
import { createIndexedDbOutbox, createMemoryOutbox } from './outbox';
import { SyncEngine } from './syncEngine';

export type { SyncStatus, SyncState, SyncEvent } from './syncEngine';
export { mergePending } from './mergePending';

const store = typeof indexedDB !== 'undefined' ? createIndexedDbOutbox() : createMemoryOutbox();

/** The app-wide sync engine for journal entries. */
export const syncEngine = new SyncEngine({
  store,
  newId: newEntryId,
  isOnline: () => typeof navigator === 'undefined' || navigator.onLine,
  api: {
    create: ({ id, date, content, writtenAt }) => journalApi.createEntry(date, content, { id, writtenAt }),
    update: ({ id, date, content, writtenAt, expectedUpdatedAt }) =>
      journalApi.updateEntry(id, content, writtenAt, { date, expectedUpdatedAt }),
    get: (id) => journalApi.getById(id),
  },
});

let started = false;

/** Load queued edits from earlier sessions and keep syncing on reconnect / return to the app. */
export function startSync(): void {
  if (started) {
    return;
  }
  started = true;
  window.addEventListener('online', () => void syncEngine.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void syncEngine.flush();
    }
  });
  void syncEngine.start().catch((error) => console.error('Failed to start sync', error));
}
