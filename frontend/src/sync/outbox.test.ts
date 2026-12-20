import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createIndexedDbOutbox, type OutboxRecord } from './outbox';

const record = (id: string, version: string, content = 'x'): OutboxRecord => ({
  id,
  date: '2026-12-20',
  content,
  baseUpdatedAt: null,
  firstQueuedAt: '2026-12-20T09:00:00Z',
  version,
});

describe('IndexedDB outbox', () => {
  it('persists records across instances (e.g. a reload)', async () => {
    const factory = new IDBFactory();
    await createIndexedDbOutbox(factory).put(record('a', 'v1', 'hello'));

    const reopened = createIndexedDbOutbox(factory);
    expect((await reopened.all()).map((r) => r.content)).toEqual(['hello']);
  });

  it('keeps one record per entry, latest wins', async () => {
    const outbox = createIndexedDbOutbox(new IDBFactory());
    await outbox.put(record('a', 'v1', 'one'));
    await outbox.put(record('a', 'v2', 'two'));
    expect((await outbox.all()).map((r) => r.content)).toEqual(['two']);
  });

  it('only removes a record if it has not been superseded', async () => {
    const outbox = createIndexedDbOutbox(new IDBFactory());
    await outbox.put(record('a', 'v2'));
    await outbox.remove('a', 'v1');
    expect(await outbox.all()).toHaveLength(1);
    await outbox.remove('a', 'v2');
    expect(await outbox.all()).toHaveLength(0);
  });

  it('clears every record, including after a reopen', async () => {
    const factory = new IDBFactory();
    const outbox = createIndexedDbOutbox(factory);
    await outbox.put(record('a', 'v1'));
    await outbox.put(record('b', 'v1'));
    await outbox.clear();
    expect(await outbox.all()).toEqual([]);
    expect(await createIndexedDbOutbox(factory).all()).toEqual([]);
  });
});
