import { describe, expect, it } from 'vitest';
import type { JournalEntry } from '../types/journal';
import { createEntrySaver, newEntryId } from './entrySaveQueue';

/** In-memory stand-in for the backend: creates with a known id return the stored entry unchanged. */
function fakeServer() {
  const rows = new Map<string, JournalEntry>();
  const calls: string[] = [];
  let failNext = false;
  const gates: Array<() => void> = [];

  const respond = async <T,>(make: () => T): Promise<T> => {
    // Each request waits until the test releases it, so we control interleaving
    await new Promise<void>((resolve) => gates.push(resolve));
    if (failNext) {
      failNext = false;
      throw new Error('network down');
    }
    return make();
  };

  const entry = (id: string, content: string, writtenAt?: string): JournalEntry => ({
    id,
    date: '2026-12-20',
    content,
    writtenAt: writtenAt ?? '2026-12-20T09:00:00Z',
    createdAt: '2026-12-20T09:00:00Z',
    updatedAt: '2026-12-20T09:00:00Z',
  });

  return {
    rows,
    calls,
    failNextRequest: () => {
      failNext = true;
    },
    /** Release queued requests one at a time until none are left. */
    async settle() {
      for (let i = 0; i < 50; i++) {
        await new Promise((r) => setTimeout(r, 0));
        const gate = gates.shift();
        if (!gate) return;
        gate();
      }
    },
    deps: {
      create: (id: string, content: string, writtenAt?: string) => {
        calls.push(`create:${content}`);
        return respond(() => {
          const existing = rows.get(id);
          if (existing) return existing;
          const created = entry(id, content, writtenAt);
          rows.set(id, created);
          return created;
        });
      },
      update: (id: string, content: string, writtenAt?: string) => {
        calls.push(`update:${content}`);
        return respond(() => {
          const current = rows.get(id);
          if (!current) throw new Error('404');
          const updated = { ...current, content, writtenAt: writtenAt ?? current.writtenAt };
          rows.set(id, updated);
          return updated;
        });
      },
    },
  };
}

describe('createEntrySaver', () => {
  it('creates once when autosaves fire while the first create is in flight (F1 regression)', async () => {
    const server = fakeServer();
    const saver = createEntrySaver({ id: newEntryId(), serverContent: null, deps: server.deps });

    // Typing continues while the first create is pending: previously each of these created a new entry
    const saves = [saver.save('Hello'), saver.save('Hello wor'), saver.save('Hello world')];
    await server.settle();
    await Promise.all(saves);

    expect(server.rows.size).toBe(1);
    expect([...server.rows.values()][0].content).toBe('Hello world');
    // Intermediate content is coalesced: one create, then one update with the latest text
    expect(server.calls).toEqual(['create:Hello', 'update:Hello world']);
  });

  it('never duplicates when two savers share an id (e.g. a stale callback after navigation)', async () => {
    const server = fakeServer();
    const id = newEntryId();
    const a = createEntrySaver({ id, serverContent: null, deps: server.deps });
    const b = createEntrySaver({ id, serverContent: null, deps: server.deps });

    const saves = [a.save('first'), b.save('first and more')];
    await server.settle();
    await Promise.all(saves);

    expect(server.rows.size).toBe(1);
    // b's create hit the existing row and returned stale content, so it followed up with an update
    expect(server.rows.get(id)?.content).toBe('first and more');
  });

  it('keeps a failed save queued and retries it on the next save', async () => {
    const server = fakeServer();
    const saver = createEntrySaver({ id: newEntryId(), serverContent: null, deps: server.deps });

    server.failNextRequest();
    const failed = saver.save('draft').then(
      () => null,
      (error: Error) => error
    );
    await server.settle();
    expect((await failed)?.message).toBe('network down');
    expect(server.rows.size).toBe(0);
    expect(saver.exists).toBe(false);

    const retried = saver.save('draft, continued');
    await server.settle();
    await retried;
    expect(server.rows.size).toBe(1);
    expect([...server.rows.values()][0].content).toBe('draft, continued');
  });

  it('skips updates when content is unchanged, but always sends a timestamp change', async () => {
    const server = fakeServer();
    const id = newEntryId();
    server.rows.set(id, {
      id,
      date: '2026-12-20',
      content: 'same',
      writtenAt: '2026-12-20T09:00:00Z',
      createdAt: '2026-12-20T09:00:00Z',
      updatedAt: '2026-12-20T09:00:00Z',
    });
    const saver = createEntrySaver({ id, serverContent: 'same', deps: server.deps });

    await saver.save('same');
    expect(server.calls).toEqual([]);

    const timed = saver.save('same', '2026-12-20T07:15:00Z');
    await server.settle();
    await timed;
    expect(server.rows.get(id)?.writtenAt).toBe('2026-12-20T07:15:00Z');
  });

  it('does not drop a queued timestamp change when newer text arrives without one', async () => {
    const server = fakeServer();
    const id = newEntryId();
    const saver = createEntrySaver({ id, serverContent: null, deps: server.deps });

    const saves = [saver.save('a'), saver.save('ab', '2026-12-20T06:00:00Z'), saver.save('abc')];
    await server.settle();
    await Promise.all(saves);

    expect(server.rows.get(id)?.content).toBe('abc');
    expect(server.rows.get(id)?.writtenAt).toBe('2026-12-20T06:00:00Z');
  });
});
