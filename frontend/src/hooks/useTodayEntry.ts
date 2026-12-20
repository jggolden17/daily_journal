import { useState, useEffect, useCallback, useRef } from 'react';
import { journalApi } from '../api/journal';
import { useAuth } from './useAuth';
import type { JournalEntry } from '../types/journal';
import { newEntryId } from '../utils/entrySaveQueue';

function getIsoDateOrToday(date?: string) {
  if (date && !Number.isNaN(new Date(date).getTime())) {
    return new Date(date).toISOString().split('T')[0];
  }
  return new Date().toISOString().split('T')[0];
}

// Keep the saving indicator visible long enough to notice, without delaying the save itself
const MIN_SAVING_INDICATOR_MS = 1000;

export function useTodayEntry(date?: string) {
  const targetDate = getIsoDateOrToday(date);
  const targetDateRef = useRef(targetDate);
  targetDateRef.current = targetDate;

  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const inFlightSavesRef = useRef(0);
  const { user } = useAuth();
  const currentUserId = user?.id || null;
  const previousUserIdRef = useRef<string | null>(null);
  const hasInitializedRef = useRef(false);
  const previousDateRef = useRef<string | null>(null);

  const loadEntries = useCallback(async () => {
    if (!currentUserId) {
      setEntries([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const dayEntries = await journalApi.getByDate(targetDate);
      if (targetDateRef.current === targetDate) {
        setEntries(dayEntries);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!errorMessage.includes('not authenticated')) {
        console.error('Failed to load entries:', error);
      }
      setEntries([]);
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
        setEntries([]);
      }
      loadEntries();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, targetDate]);

  const trackSaving = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    const startTime = Date.now();
    inFlightSavesRef.current += 1;
    setSaving(true);
    try {
      return await work();
    } finally {
      const remaining = Math.max(0, MIN_SAVING_INDICATOR_MS - (Date.now() - startTime));
      window.setTimeout(() => {
        inFlightSavesRef.current -= 1;
        if (inFlightSavesRef.current === 0) {
          setSaving(false);
        }
      }, remaining);
    }
  }, []);

  // Responses for a date the user has navigated away from must not leak into the current day
  const upsertLocal = useCallback((saved: JournalEntry) => {
    if (saved.date !== targetDateRef.current) {
      return;
    }
    setEntries((prev) =>
      prev.some((e) => e.id === saved.id)
        ? prev.map((e) => (e.id === saved.id ? saved : e))
        : [...prev, saved]
    );
  }, []);

  /**
   * Create an entry; pass `id` to make the call idempotent (one is generated otherwise).
   * `date` defaults to the hook's date; pass it when the caller is bound to a specific day.
   */
  const createEntry = useCallback(
    async (content: string, options?: { id?: string; date?: string; writtenAt?: string }) => {
      const id = options?.id ?? newEntryId();
      const date = options?.date ?? targetDate;
      try {
        const saved = await trackSaving(() =>
          journalApi.createEntry(date, content, { id, writtenAt: options?.writtenAt })
        );
        upsertLocal(saved);
        return saved;
      } catch (error) {
        console.error('Failed to create entry:', error);
        throw error;
      }
    },
    [targetDate, trackSaving, upsertLocal]
  );

  const updateEntry = useCallback(
    async (id: string, content: string, writtenAt?: string) => {
      try {
        const updated = await trackSaving(() => journalApi.updateEntry(id, content, writtenAt));
        upsertLocal(updated);
        return updated;
      } catch (error) {
        console.error('Failed to update entry:', error);
        throw error;
      }
    },
    [trackSaving, upsertLocal]
  );

  const deleteEntry = useCallback(async (id: string) => {
    try {
      await journalApi.deleteEntry(id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
    } catch (error) {
      console.error('Failed to delete entry:', error);
      throw error;
    }
  }, []);

  return {
    entries,
    loading,
    saving,
    createEntry,
    updateEntry,
    deleteEntry,
    refresh: loadEntries,
  };
}

