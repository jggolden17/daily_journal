import { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore } from 'react';
import { journalApi } from '../api/journal';
import { useAuth } from './useAuth';
import type { JournalEntry } from '../types/journal';
import { newEntryId } from '../utils/ids';
import { mergePending, syncEngine } from '../sync';

function getIsoDateOrToday(date?: string) {
  if (date && !Number.isNaN(new Date(date).getTime())) {
    return new Date(date).toISOString().split('T')[0];
  }
  return new Date().toISOString().split('T')[0];
}

export interface EntryConflict {
  /** The entry as another device left it (now shown under its id). */
  current: JournalEntry;
  /** New entry holding the text written here. */
  copyId: string;
}

export interface UseTodayEntryOptions {
  onConflict?: (conflict: EntryConflict) => void;
}

const subscribeToSync = (onChange: () => void) => syncEngine.subscribe(onChange);

export function useTodayEntry(date?: string, options?: UseTodayEntryOptions) {
  const targetDate = getIsoDateOrToday(date);
  const targetDateRef = useRef(targetDate);
  targetDateRef.current = targetDate;
  const onConflictRef = useRef(options?.onConflict);
  onConflictRef.current = options?.onConflict;

  const [serverEntries, setServerEntries] = useState<JournalEntry[]>([]);
  const [outboxTick, setOutboxTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const syncStatus = useSyncExternalStore(subscribeToSync, () => syncEngine.getStatus());
  const { user } = useAuth();
  const currentUserId = user?.id || null;
  const previousUserIdRef = useRef<string | null>(null);
  const hasInitializedRef = useRef(false);
  const previousDateRef = useRef<string | null>(null);

  const upsertServer = useCallback((entry: JournalEntry) => {
    // Responses for a date the user has navigated away from must not leak into the current day
    if (entry.date !== targetDateRef.current) {
      return;
    }
    setServerEntries((prev) =>
      prev.some((e) => e.id === entry.id) ? prev.map((e) => (e.id === entry.id ? entry : e)) : [...prev, entry]
    );
  }, []);

  useEffect(
    () =>
      syncEngine.subscribe((event) => {
        if (event.type === 'saved') {
          upsertServer(event.entry);
        } else if (event.type === 'conflict') {
          upsertServer(event.current);
          if (event.current.date === targetDateRef.current) {
            onConflictRef.current?.({ current: event.current, copyId: event.copyId });
          }
        }
        setOutboxTick((tick) => tick + 1);
      }),
    [upsertServer]
  );

  const loadEntries = useCallback(async () => {
    if (!currentUserId) {
      setServerEntries([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const dayEntries = await journalApi.getByDate(targetDate);
      syncEngine.noteServerEntries(dayEntries);
      if (targetDateRef.current === targetDate) {
        setServerEntries(dayEntries);
      }
    } catch (error) {
      // Offline: queued local edits for this day are still shown via the outbox
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!errorMessage.includes('not authenticated')) {
        console.error('Failed to load entries:', error);
      }
      setServerEntries([]);
    } finally {
      setLoading(false);
    }
  }, [currentUserId, targetDate]);

  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    const hasInitialized = hasInitializedRef.current;
    const dateChanged = previousDateRef.current !== targetDate;

    if (currentUserId !== previousUserId || !hasInitialized || dateChanged) {
      previousUserIdRef.current = currentUserId;
      previousDateRef.current = targetDate;
      hasInitializedRef.current = true;
      // Clear entries immediately when date changes so we never show the previous day's entries
      if (dateChanged) {
        setServerEntries([]);
      }
      loadEntries();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, targetDate]);

  const entries = useMemo(
    () => mergePending(serverEntries, syncEngine.pendingForDate(targetDate)),
    // outboxTick re-merges when queued edits change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serverEntries, targetDate, outboxTick]
  );

  /** Queue an edit (or a new entry) for an explicit day; resolves once stored on the device. */
  const saveEntry = useCallback(
    (input: { id: string; date: string; content: string; writtenAt?: string }) => syncEngine.save(input),
    []
  );

  /** Create a new entry on this day; returns its id. */
  const createEntry = useCallback(
    async (content: string) => {
      const id = newEntryId();
      await syncEngine.save({ id, date: targetDate, content });
      return id;
    },
    [targetDate]
  );

  /** Delete an entry. Needs a connection unless the entry was never synced. */
  const deleteEntry = useCallback(async (id: string) => {
    // Let an in-flight save land first so it cannot recreate the entry after the delete
    await syncEngine.idle(id);
    if (syncEngine.isOnServer(id) || !syncEngine.hasPending(id)) {
      await journalApi.deleteEntry(id);
    }
    await syncEngine.discard(id);
    setServerEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  return {
    entries,
    loading,
    syncStatus,
    saving: syncStatus.state === 'syncing',
    createEntry,
    saveEntry,
    deleteEntry,
    refresh: loadEntries,
  };
}
