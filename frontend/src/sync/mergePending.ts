import type { JournalEntry } from '../types/journal';
import type { OutboxRecord } from './outbox';

/** Overlay unsynced local edits on server entries, so the UI always shows the latest local text. */
export function mergePending(serverEntries: JournalEntry[], pending: OutboxRecord[]): JournalEntry[] {
  const byId = new Map(serverEntries.map((entry) => [entry.id, entry]));
  for (const record of pending) {
    const existing = byId.get(record.id);
    byId.set(
      record.id,
      existing
        ? { ...existing, content: record.content, writtenAt: record.writtenAt ?? existing.writtenAt }
        : {
            id: record.id,
            date: record.date,
            content: record.content,
            writtenAt: record.writtenAt ?? record.firstQueuedAt,
            createdAt: record.firstQueuedAt,
            updatedAt: record.firstQueuedAt,
          }
    );
  }
  return [...byId.values()];
}
