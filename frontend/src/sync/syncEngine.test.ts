import { describe, expect, it } from 'vitest';
import type { JournalEntry } from '../types/journal';
import { newEntryId } from '../utils/ids';
import { createMemoryOutbox, type OutboxStore } from './outbox';
import { SyncEngine, type SyncApi, type SyncEvent } from './syncEngine';

const DATE = '2026-12-20';

/** In-memory backend mirroring the real one: idempotent creates and optimistic-concurrency updates. */
function fakeServer() {
  const rows = new Map<string, JournalEntry>();
  const calls: string[] = [];
  let clock = 0;
  let failNext: 'network' | 'response-lost' | null = null;
  let manual = false;
  const gates: Array<() => void> = [];

  const tick = () => new Date(Date.UTC(2026, 11, 20, 9, 0, clock++)).toISOString();
  const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

  async function respond<T>(apply: () => T): Promise<T> {
    if (manual) {
      await new Promise<void>((resolve) => gates.push(resolve));
    }
    const mode = failNext;
    failNext = null;
    if (mode === 'network') {
      throw new Error('Failed to fetch');
    }
    const result = apply();
    if (mode === 'response-lost') {
      throw new Error('Failed to fetch');
    }
    return result;
  }

  const api: SyncApi = {
    create: ({ id, date, content, writtenAt }) => {
      calls.push(`create:${content}`);
      return respond(() => {
        const existing = rows.get(id);
        if (existing) return existing;
        const now = tick();
        const entry = { id, date, content, writtenAt, createdAt: now, updatedAt: now };
        rows.set(id, entry);
        return entry;
      });
    },
    update: ({ id, content, writtenAt, expectedUpdatedAt }) => {
      calls.push(`update:${content}`);
      return respond(() => {
        const current = rows.get(id);
        if (!current) throw httpError(404);
        if (current.updatedAt !== expectedUpdatedAt) throw httpError(409);
        const updated = { ...current, content, writtenAt: writtenAt ?? current.writtenAt, updatedAt: tick() };
        rows.set(id, updated);
        return updated;
      });
    },
    get: async (id) => rows.get(id) ?? null,
  };

  return {
    rows,
    calls,
    api,
    failNext: (mode: 'network' | 'response-lost') => {
      failNext = mode;
    },
    /** Hold requests until release() so tests control interleaving. */
    holdRequests: () => {
      manual = true;
    },
    async release() {
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 0));
        const gate = gates.shift();
        if (gate) gate();
      }
      manual = false;
      gates.splice(0).forEach((g) => g());
    },
    /** Simulate another device writing directly. */
    editElsewhere(id: string, content: string) {
      const current = rows.get(id)!;
      rows.set(id, { ...current, content, updatedAt: tick() });
    },
  };
}

function makeEngine(server: ReturnType<typeof fakeServer>, options?: { store?: OutboxStore; online?: { value: boolean } }) {
  const online = options?.online ?? { value: true };
  const events: SyncEvent[] = [];
  const engine = new SyncEngine({
    store: options?.store ?? createMemoryOutbox(),
    api: server.api,
    isOnline: () => online.value,
    newId: newEntryId,
    retryDelaysMs: [60_000], // tests drive retries explicitly
  });
  engine.subscribe((e) => {
    if (e.type !== 'change') events.push(e);
  });
  return { engine, online, events };
}

describe('SyncEngine: duplicates (F1 regressions)', () => {
  it('creates once when saves arrive while the first create is in flight', async () => {
    const server = fakeServer();
    const { engine } = makeEngine(server);
    const id = newEntryId();
    server.holdRequests();

    await engine.save({ id, date: DATE, content: 'Hello' });
    await engine.save({ id, date: DATE, content: 'Hello wor' });
    await engine.save({ id, date: DATE, content: 'Hello world' });
    await server.release();
    await engine.idle();

    expect(server.rows.size).toBe(1);
    expect(server.rows.get(id)?.content).toBe('Hello world');
    expect(server.calls).toEqual(['create:Hello', 'update:Hello world']);
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 });
  });

  it('never duplicates when a create is retried after its response was lost', async () => {
    const server = fakeServer();
    const { engine } = makeEngine(server);
    const id = newEntryId();

    server.failNext('response-lost');
    await engine.save({ id, date: DATE, content: 'first' });
    await engine.idle();
    expect(engine.getStatus().state).toBe('offline');

    await engine.flush();
    expect(server.rows.size).toBe(1);
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 });
  });
});

describe('SyncEngine: offline (F2)', () => {
  it('keeps edits made offline and syncs them on reconnect', async () => {
    const server = fakeServer();
    const { engine, online } = makeEngine(server, { online: { value: false } });
    const id = newEntryId();

    await engine.save({ id, date: DATE, content: 'on the train' });
    await engine.save({ id, date: DATE, content: 'on the train, no signal' });
    await engine.idle();
    expect(server.calls).toEqual([]);
    expect(engine.getStatus()).toEqual({ state: 'offline', pending: 1 });
    expect(engine.pendingForDate(DATE).map((r) => r.content)).toEqual(['on the train, no signal']);

    online.value = true;
    await engine.flush();
    expect(server.rows.get(id)?.content).toBe('on the train, no signal');
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 });
  });

  it('uses the time of writing, not the time of syncing, as written_at for new entries', async () => {
    const server = fakeServer();
    const online = { value: false };
    const writtenAt = new Date('2026-12-20T07:00:00Z');
    const engine = new SyncEngine({
      store: createMemoryOutbox(),
      api: server.api,
      isOnline: () => online.value,
      newId: newEntryId,
      now: () => writtenAt,
    });
    const id = newEntryId();
    await engine.save({ id, date: DATE, content: 'early' });
    online.value = true;
    await engine.flush();
    expect(server.rows.get(id)?.writtenAt).toBe(writtenAt.toISOString());
  });

  it('finishes syncing after the tab was closed mid-sync', async () => {
    const server = fakeServer();
    const store = createMemoryOutbox();
    const id = newEntryId();

    // First session: the create reaches the server, but the tab dies before the response arrives
    const dyingApi: SyncApi = {
      ...server.api,
      create: async (input) => {
        await server.api.create(input);
        return new Promise<JournalEntry>(() => {});
      },
    };
    const first = new SyncEngine({ store, api: dyingApi, isOnline: () => true, newId: newEntryId });
    await first.save({ id, date: DATE, content: 'written before closing' });
    await new Promise((r) => setTimeout(r, 0));
    expect(server.rows.size).toBe(1);
    expect(store.snapshot()).toHaveLength(1);

    // Next session starts from the persisted outbox and must not duplicate
    const second = makeEngine(server, { store }).engine;
    await second.start();
    await second.idle();

    expect(server.rows.size).toBe(1);
    expect(server.rows.get(id)?.content).toBe('written before closing');
    expect(store.snapshot()).toHaveLength(0);
  });

  it('keeps a failed save queued and retries it', async () => {
    const server = fakeServer();
    const { engine } = makeEngine(server);
    const id = newEntryId();

    server.failNext('network');
    await engine.save({ id, date: DATE, content: 'draft' });
    await engine.idle();
    expect(server.rows.size).toBe(0);
    expect(engine.getStatus()).toEqual({ state: 'offline', pending: 1 });

    await engine.flush();
    expect(server.rows.get(id)?.content).toBe('draft');
  });

  it('reports non-network failures as errors without dropping the edit', async () => {
    const server = fakeServer();
    const api: SyncApi = { ...server.api, create: async () => Promise.reject(Object.assign(new Error('Unauthorised'), { status: 401 })) };
    const engine = new SyncEngine({ store: createMemoryOutbox(), api, isOnline: () => true, newId: newEntryId, retryDelaysMs: [60_000] });

    await engine.save({ id: newEntryId(), date: DATE, content: 'keep me' });
    await engine.idle();
    expect(engine.getStatus()).toMatchObject({ state: 'error', pending: 1, message: 'Unauthorised' });
  });
});

describe('SyncEngine: two devices (F2)', () => {
  async function syncedEntry(server: ReturnType<typeof fakeServer>, content: string) {
    const id = newEntryId();
    const { engine } = makeEngine(server);
    await engine.save({ id, date: DATE, content });
    await engine.idle();
    return server.rows.get(id)!;
  }

  it('does not overwrite a newer edit from another device; keeps both versions', async () => {
    const server = fakeServer();
    const original = await syncedEntry(server, 'original');

    // Device B loaded the entry, then device A edited it
    const b = makeEngine(server);
    b.engine.noteServerEntries([original]);
    server.editElsewhere(original.id, 'edited on device A');

    await b.engine.save({ id: original.id, date: DATE, content: 'edited on device B' });
    await b.engine.idle();

    const contents = [...server.rows.values()].map((e) => e.content).sort();
    expect(contents).toEqual(['edited on device A', 'edited on device B']);
    expect(server.rows.get(original.id)?.content).toBe('edited on device A');

    const conflict = b.events.find((e) => e.type === 'conflict');
    expect(conflict).toMatchObject({ type: 'conflict', current: { id: original.id, content: 'edited on device A' } });
    expect(b.engine.getStatus()).toEqual({ state: 'synced', pending: 0 });
  });

  it('does not report a conflict when its own update landed but the response was lost', async () => {
    const server = fakeServer();
    const original = await syncedEntry(server, 'v1');
    const { engine, events } = makeEngine(server);
    engine.noteServerEntries([original]);

    server.failNext('response-lost');
    await engine.save({ id: original.id, date: DATE, content: 'v2' });
    await engine.idle();
    await engine.flush();

    expect(server.rows.size).toBe(1);
    expect(server.rows.get(original.id)?.content).toBe('v2');
    expect(events.some((e) => e.type === 'conflict')).toBe(false);
  });

  it('ignores a stale (cached) load that would otherwise cause a false conflict', async () => {
    const server = fakeServer();
    const original = await syncedEntry(server, 'v1');
    const { engine, events } = makeEngine(server);
    engine.noteServerEntries([original]);

    await engine.save({ id: original.id, date: DATE, content: 'v2' });
    await engine.idle();
    engine.noteServerEntries([original]); // e.g. served from the offline cache
    await engine.save({ id: original.id, date: DATE, content: 'v3' });
    await engine.idle();

    expect(server.rows.get(original.id)?.content).toBe('v3');
    expect(events.some((e) => e.type === 'conflict')).toBe(false);
  });

  it('recreates an entry deleted elsewhere rather than losing local edits', async () => {
    const server = fakeServer();
    const original = await syncedEntry(server, 'v1');
    const { engine } = makeEngine(server);
    engine.noteServerEntries([original]);
    server.rows.delete(original.id);

    await engine.save({ id: original.id, date: DATE, content: 'still writing' });
    await engine.idle();
    expect(server.rows.get(original.id)?.content).toBe('still writing');
  });
});

describe('SyncEngine: sign-out', () => {
  it('clears queued edits from memory and the device', async () => {
    const server = fakeServer();
    const store = createMemoryOutbox();
    const { engine } = makeEngine(server, { store, online: { value: false } });

    await engine.save({ id: newEntryId(), date: DATE, content: 'unsynced one' });
    await engine.save({ id: newEntryId(), date: DATE, content: 'unsynced two' });
    expect(engine.getStatus()).toEqual({ state: 'offline', pending: 2 });

    await engine.clear();
    expect(engine.getStatus()).toEqual({ state: 'synced', pending: 0 });
    expect(engine.pendingForDate(DATE)).toEqual([]);
    expect(store.snapshot()).toEqual([]);

    // a fresh start (e.g. the next sign-in) finds nothing to send
    const next = makeEngine(server, { store });
    await next.engine.start();
    expect(next.engine.getStatus()).toEqual({ state: 'synced', pending: 0 });
    expect(server.calls).toEqual([]);
  });

  it('does not re-queue an edit whose send was in flight when it cleared', async () => {
    const server = fakeServer();
    const store = createMemoryOutbox();
    const { engine } = makeEngine(server, { store });
    server.holdRequests();

    await engine.save({ id: newEntryId(), date: DATE, content: 'in flight' });
    await engine.clear();
    await server.release();
    await engine.idle();

    expect(store.snapshot()).toEqual([]);
    expect(engine.getStatus().pending).toBe(0);
  });
});
