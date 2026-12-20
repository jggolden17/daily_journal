import type { JournalEntry } from '../types/journal';
import type { OutboxRecord, OutboxStore } from './outbox';

/**
 * Local-first sync for journal entries (F2).
 *
 * - save() records the edit in the durable outbox and resolves; the network happens afterwards.
 * - One request per entry is in flight at a time; edits made meanwhile are coalesced to the latest.
 * - Creates carry a client id and are idempotent server-side, so a create whose response was lost
 *   can be retried safely (F1).
 * - Updates carry the server version they were based on. If another device changed the entry since,
 *   the server rejects the write (409) and the local text is moved to a new entry instead of
 *   overwriting: nothing is lost on either side.
 * - Failures never drop an edit: it stays queued and is retried with backoff, on reconnect, when
 *   the app becomes visible and on the next start.
 */

export interface SyncApi {
  create: (input: { id: string; date: string; content: string; writtenAt: string }) => Promise<JournalEntry>;
  update: (input: {
    id: string;
    date: string;
    content: string;
    writtenAt?: string;
    expectedUpdatedAt: string;
  }) => Promise<JournalEntry>;
  /** Fetch an entry, or null if it no longer exists. */
  get: (id: string) => Promise<JournalEntry | null>;
}

export type SyncState = 'synced' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  state: SyncState;
  /** Entries with edits not yet acknowledged by the server. */
  pending: number;
  message?: string;
}

export type SyncEvent =
  | { type: 'saved'; entry: JournalEntry }
  /** Another device changed `current` first; the local text now lives in the pending entry `copyId`. */
  | { type: 'conflict'; current: JournalEntry; copyId: string }
  | { type: 'change' };

export interface SyncEngineDeps {
  store: OutboxStore;
  api: SyncApi;
  isOnline: () => boolean;
  newId: () => string;
  now?: () => Date;
  retryDelaysMs?: number[];
}

const DEFAULT_RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000];

function httpStatus(error: unknown): number | undefined {
  if (error !== null && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  if (error !== null && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

function isNewer(candidate: string, than: string): boolean {
  return new Date(candidate).getTime() > new Date(than).getTime();
}

export class SyncEngine {
  private readonly deps: SyncEngineDeps;
  private readonly records = new Map<string, OutboxRecord>();
  // Latest server version seen per entry (from loads and our own writes)
  private readonly server = new Map<string, { updatedAt: string; content: string }>();
  private readonly chains = new Map<string, Promise<void>>();
  private readonly listeners = new Set<(event: SyncEvent) => void>();
  private persistChain: Promise<void> = Promise.resolve();
  private inFlight = 0;
  private lastFailure: { network: boolean; message: string } | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  private cachedStatus: SyncStatus = { state: 'synced', pending: 0 };
  // Bumped by clear(), so sends already in flight do not re-queue anything afterwards
  private generation = 0;

  constructor(deps: SyncEngineDeps) {
    this.deps = deps;
  }

  /** Load the persisted outbox (edits from earlier sessions) and start syncing it. */
  async start(): Promise<void> {
    for (const record of await this.deps.store.all()) {
      if (!this.records.has(record.id)) {
        this.records.set(record.id, record);
      }
    }
    this.changed();
    await this.flush();
  }

  subscribe(listener: (event: SyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Stable snapshot (same object until something changes), suitable for useSyncExternalStore. */
  getStatus(): SyncStatus {
    return this.cachedStatus;
  }

  pendingForDate(date: string): OutboxRecord[] {
    return [...this.records.values()].filter((record) => record.date === date);
  }

  hasPending(id: string): boolean {
    return this.records.has(id);
  }

  /** Whether the server is known to hold this entry. */
  isOnServer(id: string): boolean {
    return this.server.has(id);
  }

  /** Record server versions from a load; never moves a version backwards (e.g. a stale cached response). */
  noteServerEntries(entries: JournalEntry[]): void {
    for (const entry of entries) {
      const known = this.server.get(entry.id);
      if (!known || isNewer(entry.updatedAt, known.updatedAt)) {
        this.server.set(entry.id, { updatedAt: entry.updatedAt, content: entry.content });
      }
    }
  }

  /** Queue an edit. Resolves once it is stored on the device; syncing continues in the background. */
  async save(input: { id: string; date: string; content: string; writtenAt?: string }): Promise<void> {
    const previous = this.records.get(input.id);
    const record: OutboxRecord = {
      id: input.id,
      date: input.date,
      content: input.content,
      // A newer edit without a timestamp must not drop a timestamp change still waiting to be sent
      writtenAt: input.writtenAt ?? previous?.writtenAt,
      baseUpdatedAt: this.server.get(input.id)?.updatedAt ?? previous?.baseUpdatedAt ?? null,
      firstQueuedAt: previous?.firstQueuedAt ?? this.now().toISOString(),
      version: this.deps.newId(),
    };
    this.records.set(record.id, record);
    this.changed();
    void this.flushEntry(record.id).catch(() => {
      // reported through status; the record stays queued
    });
    await this.persist(() => this.deps.store.put(record));
  }

  /** Forget any queued edit for an entry (after it has been deleted). */
  async discard(id: string): Promise<void> {
    this.records.delete(id);
    this.server.delete(id);
    this.changed();
    await this.persist(() => this.deps.store.remove(id));
  }

  /** Drop every queued edit, in memory and on the device (sign-out). Unsynced edits are lost. */
  async clear(): Promise<void> {
    this.generation += 1;
    this.records.clear();
    this.server.clear();
    this.lastFailure = null;
    this.retryAttempt = 0;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.changed();
    await this.persist(() => this.deps.store.clear());
  }

  /** Try to send everything queued now. */
  async flush(): Promise<void> {
    await Promise.all([...this.records.keys()].map((id) => this.flushEntry(id).catch(() => undefined)));
  }

  /** Resolves when nothing is in flight for `id` (or for any entry when omitted). */
  async idle(id?: string): Promise<void> {
    for (;;) {
      const pending = id === undefined ? [...this.chains.values()] : [this.chains.get(id)].filter(Boolean);
      if (pending.length === 0) {
        return;
      }
      await Promise.all(pending.map((p) => p!.catch(() => undefined)));
    }
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }

  private emit(event: SyncEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private changed(): void {
    const next = this.computeStatus();
    const previous = this.cachedStatus;
    if (next.state !== previous.state || next.pending !== previous.pending || next.message !== previous.message) {
      this.cachedStatus = next;
    }
    this.emit({ type: 'change' });
  }

  private computeStatus(): SyncStatus {
    const pending = this.records.size;
    if (this.inFlight > 0) {
      return { state: 'syncing', pending };
    }
    if (pending === 0) {
      return { state: 'synced', pending };
    }
    if (this.lastFailure && !this.lastFailure.network) {
      return { state: 'error', pending, message: this.lastFailure.message };
    }
    if (this.lastFailure?.network || !this.deps.isOnline()) {
      return { state: 'offline', pending };
    }
    return { state: 'syncing', pending };
  }

  private persist(operation: () => Promise<void>): Promise<void> {
    const next = this.persistChain.then(operation, operation);
    this.persistChain = next.catch((error) => {
      console.error('Failed to write offline outbox', error);
    });
    return next;
  }

  private flushEntry(id: string): Promise<void> {
    const previous = this.chains.get(id) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => this.sendLatest(id));
    const tracked: Promise<void> = run.finally(() => {
      if (this.chains.get(id) === tracked) {
        this.chains.delete(id);
      }
    });
    this.chains.set(id, tracked);
    return tracked;
  }

  private async sendLatest(id: string): Promise<void> {
    for (;;) {
      const record = this.records.get(id);
      if (!record) {
        return;
      }
      if (!this.deps.isOnline()) {
        this.lastFailure = { network: true, message: 'Offline' };
        this.changed();
        return;
      }

      this.inFlight += 1;
      this.changed();
      let complete: boolean;
      try {
        complete = await this.send(record);
        this.lastFailure = null;
        this.retryAttempt = 0;
      } catch (error) {
        const status = httpStatus(error);
        this.lastFailure = { network: status === undefined || status >= 500, message: errorMessage(error) };
        this.scheduleRetry();
        throw error;
      } finally {
        this.inFlight -= 1;
        this.changed();
      }

      const latest = this.records.get(id);
      if (latest && latest.version === record.version) {
        if (complete) {
          this.records.delete(id);
          this.changed();
          await this.persist(() => this.deps.store.remove(id, record.version));
          return;
        }
        // e.g. an idempotent create returned older content: loop to send an update
      } else if (latest) {
        // Superseded while in flight: rebase the newer edit onto the version we just wrote
        const known = this.server.get(id);
        if (known && latest.baseUpdatedAt !== known.updatedAt) {
          latest.baseUpdatedAt = known.updatedAt;
          const snapshot = { ...latest };
          await this.persist(() => this.deps.store.put(snapshot));
        }
      }
    }
  }

  /** Send one record. Returns false if the server holds different content and another send is needed. */
  private async send(record: OutboxRecord): Promise<boolean> {
    const expectedUpdatedAt = this.server.get(record.id)?.updatedAt ?? record.baseUpdatedAt;
    if (expectedUpdatedAt === null) {
      return this.create(record);
    }
    try {
      const updated = await this.deps.api.update({
        id: record.id,
        date: record.date,
        content: record.content,
        writtenAt: record.writtenAt,
        expectedUpdatedAt,
      });
      this.noteOwnWrite(updated);
      return true;
    } catch (error) {
      const status = httpStatus(error);
      if (status === 409) {
        return this.resolveConflict(record);
      }
      if (status === 404) {
        // Deleted elsewhere while edited here: keep the local text by recreating it
        this.server.delete(record.id);
        return this.create(record);
      }
      throw error;
    }
  }

  private async create(record: OutboxRecord): Promise<boolean> {
    const created = await this.deps.api.create({
      id: record.id,
      date: record.date,
      content: record.content,
      writtenAt: record.writtenAt ?? record.firstQueuedAt,
    });
    this.noteOwnWrite(created);
    return created.content === record.content;
  }

  private async resolveConflict(record: OutboxRecord): Promise<boolean> {
    const generation = this.generation;
    const current = await this.deps.api.get(record.id);
    if (generation !== this.generation) {
      return true;
    }
    if (current === null) {
      this.server.delete(record.id);
      return this.create(record);
    }
    this.noteOwnWrite(current);
    const latest = this.records.get(record.id) ?? record;
    // Our own earlier write landed but its response was lost: not a real conflict
    if (current.content === record.content || current.content === latest.content) {
      return true;
    }

    // Genuine conflict: move all unsynced local text for this entry to a new entry
    const copy: OutboxRecord = {
      ...latest,
      id: this.deps.newId(),
      baseUpdatedAt: null,
      version: this.deps.newId(),
    };
    this.records.delete(record.id);
    this.records.set(copy.id, copy);
    this.changed();
    await this.persist(() => this.deps.store.put(copy));
    await this.persist(() => this.deps.store.remove(record.id));
    this.emit({ type: 'conflict', current, copyId: copy.id });
    void this.flushEntry(copy.id).catch(() => undefined);
    return true;
  }

  private noteOwnWrite(entry: JournalEntry): void {
    this.server.set(entry.id, { updatedAt: entry.updatedAt, content: entry.content });
    this.emit({ type: 'saved', entry });
  }

  private scheduleRetry(): void {
    if (this.retryTimer !== null) {
      return;
    }
    const delays = this.deps.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    const delay = delays[Math.min(this.retryAttempt, delays.length - 1)];
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush();
    }, delay);
  }
}
