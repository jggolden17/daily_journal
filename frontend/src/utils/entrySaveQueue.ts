import type { JournalEntry } from '../types/journal';

/**
 * Serialises saves for one journal entry so that concurrent autosaves can never create it twice.
 *
 * - The entry id is chosen by the client up front, and the backend treats a create with a known id
 *   as "return the existing entry", so even a retried or racing create cannot duplicate.
 * - Only one request per entry is in flight at a time; saves requested meanwhile are coalesced and
 *   only the latest content is sent once the current request settles.
 * - The first successful save creates the entry, later saves update it.
 */

export interface EntrySaverDeps {
  create: (id: string, content: string, writtenAt?: string) => Promise<JournalEntry>;
  update: (id: string, content: string, writtenAt?: string) => Promise<JournalEntry>;
}

export interface EntrySaver {
  readonly id: string;
  /** Whether the server is known to hold this entry. */
  readonly exists: boolean;
  /** Queue a save of `content`; resolves once it (or a newer queued save) has been persisted. */
  save: (content: string, writtenAt?: string) => Promise<void>;
  /** Resolves when nothing is in flight or queued. */
  idle: () => Promise<void>;
}

interface PendingSave {
  content: string;
  writtenAt?: string;
}

export function createEntrySaver(options: {
  id: string;
  /** Content currently on the server, or null if the entry has not been created yet. */
  serverContent: string | null;
  deps: EntrySaverDeps;
}): EntrySaver {
  const { id, deps } = options;
  let exists = options.serverContent !== null;
  let lastSavedContent: string | null = options.serverContent;
  let pending: PendingSave | null = null;
  let running: Promise<void> | null = null;

  async function persist(next: PendingSave): Promise<void> {
    if (!exists) {
      const created = await deps.create(id, next.content, next.writtenAt);
      exists = true;
      lastSavedContent = created.content;
      // An earlier attempt may already have created the entry, in which case the server returns it unchanged
      if (created.content !== next.content && pending === null) {
        pending = { content: next.content };
      }
      return;
    }
    if (next.content === lastSavedContent && next.writtenAt === undefined) {
      return;
    }
    const updated = await deps.update(id, next.content, next.writtenAt);
    lastSavedContent = updated.content;
  }

  async function drain(): Promise<void> {
    try {
      while (pending !== null) {
        const next = pending;
        pending = null;
        try {
          await persist(next);
        } catch (error) {
          // save() may have queued a newer save while persist() was awaiting (TS can't see that)
          const newer = pending as PendingSave | null;
          // Keep the failed save queued (unless superseded) so the next save() retries it
          if (newer === null) {
            pending = next;
          } else if (newer.writtenAt === undefined && next.writtenAt !== undefined) {
            pending = { ...newer, writtenAt: next.writtenAt };
          }
          throw error;
        }
      }
    } finally {
      running = null;
    }
  }

  return {
    id,
    get exists() {
      return exists;
    },
    save(content: string, writtenAt?: string) {
      // A newer save without a timestamp must not drop a timestamp change still waiting to be sent
      pending = { content, writtenAt: writtenAt ?? pending?.writtenAt };
      if (running === null) {
        running = drain();
      }
      // The current run picks up the queued save before it finishes
      return running;
    },
    async idle() {
      while (running !== null) {
        try {
          await running;
        } catch {
          // failures are reported to the save() caller
        }
      }
    },
  };
}

/** Random UUID that also works outside secure contexts (e.g. a phone hitting the dev server over LAN). */
export function newEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
