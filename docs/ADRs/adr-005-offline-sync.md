# ADR-005: Offline editing and sync

>**What:** how journal edits survive being offline, and what happens when two devices edit the same entry  
>**Status:** Decided  
>**Date:** 2026-12-20  
>**Outcome:** local-first outbox in IndexedDB, idempotent creates, optimistic concurrency on updates; conflicts keep both versions

## Requirements

- No silent data loss: an edit made offline, or just before the tab is closed, must reach the server eventually.
- Visible sync state: the user can tell "saved on this device" from "synced".
- Retries must never duplicate entries (see F1).
- Two devices editing the same entry must not silently overwrite each other.
- Zero cost, no new backend infrastructure; single user.

## Options considered

### considered and immediately rejected

- Background Sync API in the service worker: not supported on iOS Safari, and the service worker only exists in production builds.
- CRDT / operational transforms (e.g. Yjs): far more than a single-user journal needs, and incompatible with storing entries as encrypted markdown blobs.
- localStorage for the queue: synchronous, small, and evicted more aggressively than IndexedDB.

### potentials

- Last-write-wins: simplest, but a stale device silently overwrites newer text.
- Prompt on conflict: needs a merge UI; easy to dismiss wrongly on a phone.
- Keep both: reject the stale write and save the local text as a new entry.

## Conclusion

- **Outbox.** Every save is written to an IndexedDB outbox (`frontend/src/sync/outbox.ts`), one record per entry holding the latest content, before any network call. The UI overlays queued edits on server data (`mergePending.ts`), so queued text is visible offline and after a reload.
- **Sync engine** (`frontend/src/sync/syncEngine.ts`). One request per entry in flight; edits made meanwhile are coalesced. Sends on save, on start (edits from earlier sessions), on the `online` event, when the app becomes visible, and with backoff after failures. A record is removed only once the server has acknowledged that exact version.
- **Idempotent creates.** New entries get a client UUID; `POST /entries/with-thread` with a known id returns the existing entry unchanged, so a create whose response was lost can be retried. `written_at` is the time of writing, not of syncing.
- **Optimistic concurrency.** Updates send `expected_updated_at`; the server returns 409 if the entry changed since. The client then fetches the current entry: if it already equals the local text (our own write landed but the response was lost) it is treated as success; otherwise the local text is moved to a new entry and the user is told. Nothing is overwritten, and both versions remain for the user to merge by hand. An entry deleted elsewhere while edited here is recreated.
- **Status.** The header shows synced, syncing, "saved on device · N" (offline) or an error.

Known limits:

- Deleting an entry needs a connection (except an entry that never synced).
- Queued text sits unencrypted in IndexedDB on the device until it syncs. Nothing else of the journal is stored offline: the service worker caches only the app shell, never API responses ([ADR-008](adr-008-same-origin-frontend.md)).
- If the user is typing in an entry at the exact moment a conflict is detected, the editor keeps their text (it is not replaced mid-typing), and their next save is based on the other device's version.
- Signing out clears the outbox. If edits are still queued, the user is asked first ("N unsynced edits on this phone will be lost").
