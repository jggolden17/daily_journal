import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { usePrompts } from '../hooks/usePrompts';
import { EntryBlock } from '../components/editor/EntryBlock';
import { useTodayEntry, type EntryConflict } from '../hooks/useTodayEntry';
import { DateHeader } from '../components/layout/DateHeader';
import { ActionFAB } from '../components/fab/ActionFAB';
import { MetricsPopup } from '../components/metrics/MetricsPopup';
import { PromptSheet } from '../components/prompts/PromptSheet';
import { MetricsCompletionPrompt } from '../components/metrics/MetricsCompletionPrompt';
import { useMetrics } from '../hooks/useMetrics';
import { getDateRange, getPreviousDay } from '../utils/dateFormatting';
import { LoadingScreen } from '../components/loading/TreeLoader';
import { TodayShelf, type ShelfSummary } from '../components/today/TodayShelf';
import { CheckInSheet, type CheckInFlow } from '../components/checkin/CheckInSheet';
import { useDayStatus } from '../hooks/useDayStatus';
import { doneInLast, missingDayRatings, sleepKnown, streak } from '../utils/dayStatus';
import { localDateKey, reflectionPath, useReflectionStatus } from '../utils/reflectionStatus';
import { checkInKindAt, useSettings } from '../utils/settings';
import { getDatesWithIncompleteMetrics } from '../utils/metricsHelpers';
import type { DailyMetrics } from '../types/metrics';
import { newEntryId } from '../utils/ids';
import { Toast } from '../components/ui/Toast';

interface JournalDayViewProps {
  date: string;
  loadingMessage?: string;
  fullScreen?: boolean;
}

function normalizeDate(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString().split('T')[0];
  }
  return parsed.toISOString().split('T')[0];
}

interface Draft {
  id: string;
  date: string;
  startedAt: string;
}

function newDraft(date: string): Draft {
  return { id: newEntryId(), date, startedAt: new Date().toISOString() };
}

export function JournalDayView({ date, loadingMessage = 'Loading entries...', fullScreen = true }: JournalDayViewProps) {
  const targetDate = useMemo(() => normalizeDate(date), [date]);
  const navigate = useNavigate();
  const conflictHandlerRef = useRef<((conflict: EntryConflict) => void) | null>(null);
  const { entries, loading, syncStatus, createEntry, saveEntry, deleteEntry, refresh } = useTodayEntry(targetDate, {
    onConflict: (conflict) => conflictHandlerRef.current?.(conflict),
  });
  const [notice, setNotice] = useState<string | null>(null);
  const { metrics, loading: metricsLoading, saving: metricsSaving, saveMetrics, refresh: refreshMetrics, reloadQuietly } = useMetrics(targetDate);
  const [settings] = useSettings();
  const isToday = targetDate === localDateKey(new Date());
  const dayStatus = useDayStatus(targetDate);
  const reflectionStatus = useReflectionStatus();
  const [isShelfOpen, setIsShelfOpen] = useState(false);
  const [checkInFlow, setCheckInFlow] = useState<CheckInFlow | null>(null);
  
  const [isMetricsPopupOpen, setIsMetricsPopupOpen] = useState(false);
  const [isPromptSheetOpen, setIsPromptSheetOpen] = useState(false);
  const typingEditorsRef = useRef<Set<string>>(new Set());
  const [isTyping, setIsTyping] = useState(false);
  
  // State for metrics completion prompt
  const [isCompletionPromptOpen, setIsCompletionPromptOpen] = useState(false);
  const [pendingIncompleteDates, setPendingIncompleteDates] = useState<string[]>([]);
  const [lastSavedDate, setLastSavedDate] = useState<string | null>(null);
  const [shouldOpenMetricsPopup, setShouldOpenMetricsPopup] = useState(false);
  const isProcessingMetricsCompletionRef = useRef(false);

  // Local editor contents by entry id. Server responses only replace content the user has not changed since.
  const [entryContents, setEntryContents] = useState<Record<string, string>>({});
  const serverContentsRef = useRef<Record<string, string>>({});
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  // The draft's id is fixed before its first save so every save of it targets the same entry (see F1)
  const [draft, setDraft] = useState<Draft>(() => newDraft(targetDate));
  const [draftContent, setDraftContent] = useState('');
  if (draft.date !== targetDate) {
    // Adjusting state during render so the old draft block unmounts (and flushes) with its own date
    setDraft(newDraft(targetDate));
    setDraftContent('');
  }

  // Another device changed an entry first: show its version; our text was moved to a new entry
  conflictHandlerRef.current = ({ current }) => {
    setEntryContents((prev) => ({ ...prev, [current.id]: current.content }));
    if (current.id === draft.id) {
      setDraftContent(current.content);
    }
    setNotice('This entry was changed on another device. Your version was kept as a separate entry.');
  };

  // Open the metrics popup after navigating from the completion flow
  useEffect(() => {
    if (!shouldOpenMetricsPopup) {
      return;
    }
    setShouldOpenMetricsPopup(false);
    const timeoutId = window.setTimeout(() => setIsMetricsPopupOpen(true), 100);
    return () => window.clearTimeout(timeoutId);
  }, [targetDate, shouldOpenMetricsPopup]);

  // Merge loaded/saved entries into local contents without clobbering newer local edits
  useEffect(() => {
    const previousServerContents = serverContentsRef.current;
    const nextServerContents: Record<string, string> = {};
    entries.forEach((entry) => {
      nextServerContents[entry.id] = entry.content || '';
    });
    serverContentsRef.current = nextServerContents;
    setEntryContents((prev) => {
      const next: Record<string, string> = {};
      entries.forEach((entry) => {
        const serverContent = nextServerContents[entry.id];
        const local = prev[entry.id];
        next[entry.id] = local === undefined || local === previousServerContents[entry.id] ? serverContent : local;
      });
      return next;
    });
  }, [entries]);

  const handleEntryChange = useCallback((id: string, content: string) => {
    setEntryContents((prev) => ({ ...prev, [id]: content }));
  }, []);

  const handleEntrySave = useCallback(
    async (id: string, content: string, _isManualSave?: boolean, writtenAt?: string) => {
      const entry = entriesRef.current.find((e) => e.id === id);
      if (!entry) {
        return;
      }
      const trimmed = content.trim();
      if (trimmed === (entry.content || '').trim() && writtenAt === undefined) {
        return;
      }

      try {
        if (!trimmed) {
          // Only reachable via a manual save: autosave never fires for empty content
          await deleteEntry(id);
          await refresh();
          return;
        }
        await saveEntry({ id, date: entry.date, content: trimmed, writtenAt });
      } catch (error) {
        console.error('Failed to save entry', error);
        if (!trimmed) {
          setNotice(navigator.onLine ? 'Could not delete this entry.' : "Can't delete while offline.");
        }
      }
    },
    [deleteEntry, refresh, saveEntry]
  );

  const handleDraftChange = useCallback((content: string) => {
    setDraftContent(content);
  }, []);
  
  const handleTypingChange = useCallback((entryId: string, isTypingNow: boolean) => {
    if (isTypingNow) {
      typingEditorsRef.current.add(entryId);
    } else {
      typingEditorsRef.current.delete(entryId);
    }
    setIsTyping(typingEditorsRef.current.size > 0);
  }, []);

  const handleDraftSave = useCallback(
    async (content: string, _isManualSave?: boolean, writtenAt?: string) => {
      const trimmed = content.trim();
      if (!trimmed) {
        return;
      }
      try {
        await saveEntry({ id: draft.id, date: draft.date, content: trimmed, writtenAt });
      } catch (error) {
        console.error('Failed to save entry', error);
      }
    },
    [draft, saveEntry]
  );

  const handleDeleteEntry = useCallback(
    async (id: string) => {
      try {
        await deleteEntry(id);
      } catch (error) {
        setNotice(navigator.onLine ? 'Could not delete this entry.' : "Can't delete while offline.");
        throw error;
      }
      if (draft.id === id) {
        setDraft(newDraft(targetDate));
        setDraftContent('');
      }
      await refresh();
    },
    [deleteEntry, draft.id, refresh, targetDate]
  );

  const draftEntry = entries.find((e) => e.id === draft.id) ?? null;
  const otherEntries = useMemo(
    () =>
      entries
        .filter((entry) => entry.id !== draft.id)
        .sort((a, b) => new Date(a.writtenAt).getTime() - new Date(b.writtenAt).getTime()),
    [entries, draft.id]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (loading) {
      return false;
    }
    const serverById = new Map(entries.map((e) => [e.id, (e.content || '').trim()]));
    const editedExisting = Object.entries(entryContents).some(([id, content]) => {
      const serverContent = serverById.get(id);
      return id !== draft.id && serverContent !== undefined && content.trim() !== serverContent;
    });
    if (editedExisting) {
      return true;
    }
    const draftServerContent = serverById.get(draft.id);
    return draftServerContent === undefined
      ? draftContent.trim() !== ''
      : draftContent.trim() !== draftServerContent;
  }, [loading, entries, entryContents, draft.id, draftContent]);

  // Handle metrics save completion - check for incomplete metrics in last 7 days
  const handleMetricsSaveComplete = useCallback(async (savedMetrics: DailyMetrics) => {
    // Prevent multiple simultaneous checks
    if (isProcessingMetricsCompletionRef.current) {
      return;
    }
    
    isProcessingMetricsCompletionRef.current = true;
    
    try {
      const savedDate = savedMetrics.date;
      setLastSavedDate(savedDate);
      
      // Calculate date range for last 7 days (including the saved date)
      const { start, end } = getDateRange(savedDate, 7);
      
      // Get dates with incomplete metrics
      const incompleteDates = await getDatesWithIncompleteMetrics(start, end);
      
      // Filter out the date we just saved
      const otherIncompleteDates = incompleteDates.filter((d) => d !== savedDate);
      
      if (otherIncompleteDates.length > 0) {
        // Store pending dates and show prompt
        setPendingIncompleteDates(otherIncompleteDates);
        setIsCompletionPromptOpen(true);
      }
    } catch (error) {
      console.error('Failed to check for incomplete metrics:', error);
    } finally {
      isProcessingMetricsCompletionRef.current = false;
    }
  }, []);

  // Handle confirmation to add metrics for missing dates
  const handleCompletionPromptConfirm = useCallback(() => {
    setIsCompletionPromptOpen(false);
    
    if (pendingIncompleteDates.length > 0) {
      // Navigate to the most recent date with incomplete metrics
      const nextDate = pendingIncompleteDates[0];
      setShouldOpenMetricsPopup(true);
      navigate(`/day/${nextDate}`);
      // The metrics popup will be opened by the useEffect when targetDate changes
    }
  }, [pendingIncompleteDates, navigate]);

  // Handle completion prompt close
  const handleCompletionPromptClose = useCallback(() => {
    setIsCompletionPromptOpen(false);
    setPendingIncompleteDates([]);
  }, []);

  // Handle prompt selected: create entry with "# <Prompt>\n\n"
  const handlePromptSelected = useCallback(
    async (promptText: string) => {
      const content = `### Prompt:\n\n> ${promptText}\n\n### Entry\n\n`;
      try {
        await createEntry(content);
        setIsPromptSheetOpen(false);
      } catch (error) {
        console.error('Failed to create prompt entry:', error);
      }
    },
    [createEntry]
  );

  // "Write about this" on the prompts page lands here as ?prompt=<id> (use is already recorded there).
  const [searchParams, setSearchParams] = useSearchParams();
  const { prompts: allPrompts, loading: promptsLoading } = usePrompts();
  const promptParam = searchParams.get('prompt');
  useEffect(() => {
    if (!promptParam || promptsLoading || loading) return;
    const prompt = allPrompts.find((p) => p.id === promptParam);
    setSearchParams({}, { replace: true });
    if (prompt) handlePromptSelected(prompt.text);
  }, [promptParam, promptsLoading, loading, allPrompts, setSearchParams, handlePromptSelected]);

  // Notifications link here as ?checkin=morning|evening to open that check-in.
  const checkInParam = searchParams.get('checkin');
  useEffect(() => {
    if (!checkInParam || loading) return;
    setSearchParams({}, { replace: true });
    if (checkInParam === 'morning' || checkInParam === 'evening') setCheckInFlow(checkInParam);
  }, [checkInParam, loading, setSearchParams]);

  // Handle metrics save - handles both normal saves and completion flow saves
  const handleMetricsSave = useCallback(async (updatedMetrics: DailyMetrics) => {
    const saved = await saveMetrics(updatedMetrics);
    
    // If we're in the completion flow, remove the current date from pending list
    if (pendingIncompleteDates.length > 0 && pendingIncompleteDates[0] === targetDate) {
      const remainingDates = pendingIncompleteDates.slice(1);
      setPendingIncompleteDates(remainingDates);
      
      if (remainingDates.length > 0) {
        // More dates to process - show prompt again
        setIsCompletionPromptOpen(true);
        setIsMetricsPopupOpen(false);
      } else {
        // All done - close popup
        setIsMetricsPopupOpen(false);
      }
    }
    // For normal saves, handleMetricsSaveComplete will be called via onSaveComplete
    
    return saved;
  }, [saveMetrics, pendingIncompleteDates, targetDate]);

  if (loading) {
    return <LoadingScreen fullScreen={fullScreen} note={loadingMessage} />;
  }

  const now = new Date();
  const timeKind = checkInKindAt(now, settings);
  const fabCheckIn: CheckInFlow = now.getHours() < settings.morningUntilHour ? 'morning' : 'evening';
  const ratingOpts = { skipPaidAtWeekends: settings.skipPaidAtWeekends };
  const yesterdayMissing = missingDayRatings(dayStatus.yesterdayMetrics, getPreviousDay(targetDate), ratingOpts);
  const todayMissing = missingDayRatings(metrics, targetDate, ratingOpts);
  const sleepQualityMissing = metrics?.sleep_quality == null;
  const shelfSummary: ShelfSummary = {
    kind: timeKind,
    toDo:
      timeKind === 'morning'
        ? Number(sleepQualityMissing) + yesterdayMissing.length
        : timeKind === 'evening'
          ? todayMissing.length
          : Number(sleepQualityMissing) + todayMissing.length,
    sleepDone: sleepKnown(metrics),
    ratingsDone: !sleepQualityMissing && todayMissing.length === 0,
    writtenDone: entries.length > 0,
    writtenStreak: streak(dayStatus.calendar, 'written', targetDate),
    writtenOf7: doneInLast(dayStatus.calendar, 'written', targetDate, 7),
    ratingsOf7: doneInLast(dayStatus.calendar, 'ratings', targetDate, 7),
    weekly: reflectionStatus.weekly,
    monthly: reflectionStatus.monthly,
  };
  // The chevron is tinted when yesterday still has empty ratings, or the morning is over and last night isn't rated.
  const shelfAttention =
    !dayStatus.loading && !metricsLoading && (yesterdayMissing.length > 0 || (timeKind !== 'morning' && sleepQualityMissing));

  const openCheckIn = (flow: CheckInFlow | 'day') => {
    if (flow === 'day') setIsMetricsPopupOpen(true);
    else setCheckInFlow(flow);
  };
  const openReflection = () => {
    const due = [reflectionStatus.weekly, reflectionStatus.monthly].find((r) => r && !r.written);
    navigate(due ? reflectionPath(due) : '/reflections');
  };
  const handleCheckInSaved = () => {
    refreshMetrics();
    dayStatus.refresh();
  };

  const containerClass = fullScreen ? 'fixed inset-0 bg-white' : 'min-h-screen bg-white';
  const innerClass = fullScreen
    ? 'w-full max-w-3xl mx-auto px-4 pt-5 pb-8 h-full overflow-auto'
    : 'w-full max-w-3xl mx-auto px-4 pt-5 pb-8';

  return (
    <div className={containerClass}>
      <div className={innerClass}>
        <DateHeader
          stop={{ kind: 'day', date: targetDate }}
          syncStatus={syncStatus}
          hasUnsavedChanges={hasUnsavedChanges}
          shelf={isToday ? { open: isShelfOpen, onToggle: () => setIsShelfOpen((o) => !o), attention: shelfAttention } : undefined}
        />
        {isToday && isShelfOpen && <TodayShelf summary={shelfSummary} onCheckIn={() => openCheckIn(timeKind)} />}
        {otherEntries.map((entry, index) => (
          <EntryBlock
            key={entry.id}
            entry={entry}
            value={entryContents[entry.id] ?? ''}
            onChange={(val) => handleEntryChange(entry.id, val)}
            onSave={(val, isManual, writtenAt) => handleEntrySave(entry.id, val, isManual, writtenAt)}
            onDelete={handleDeleteEntry}
            onTypingChange={(isTypingNow) => handleTypingChange(entry.id, isTypingNow)}
            placeholder="Start writing..."
            showSeparator={index < otherEntries.length - 1}
            autoSaveDelay={1500}
          />
        ))}

        <EntryBlock
          key={`draft-${draft.id}`}
          entry={draftEntry}
          value={draftContent}
          onChange={handleDraftChange}
          onSave={handleDraftSave}
          onDelete={draftEntry ? handleDeleteEntry : undefined}
          onTypingChange={(isTypingNow) => handleTypingChange('draft', isTypingNow)}
          placeholder="Start writing..."
          showSeparator={false}
          showSeparatorAbove={otherEntries.length > 0}
          timestampOverride={draftEntry ? draftEntry.writtenAt : draft.startedAt}
          autoSaveDelay={1500}
        />
      </div>
      
      {/* Action FAB - Hide when typing */}
      {!(isTyping) && (
        <ActionFAB
          checkIn={fabCheckIn}
          onOpenMetrics={() => setIsMetricsPopupOpen(true)}
          onOpenCheckIn={() => openCheckIn(fabCheckIn)}
          onOpenPrompt={() => setIsPromptSheetOpen(true)}
          onOpenReflection={openReflection}
        />
      )}
      
      {/* Metrics Popup */}
      <MetricsPopup
        isOpen={isMetricsPopupOpen}
        onClose={() => setIsMetricsPopupOpen(false)}
        date={targetDate}
        metrics={metrics}
        loading={metricsLoading}
        saving={metricsSaving}
        onSave={handleMetricsSave}
        onSleepRefetched={reloadQuietly}
        onSaveComplete={pendingIncompleteDates.length === 0 ? handleMetricsSaveComplete : undefined}
      />
      
      {/* Metrics Completion Prompt */}
      <MetricsCompletionPrompt
        isOpen={isCompletionPromptOpen}
        onClose={handleCompletionPromptClose}
        savedDate={lastSavedDate || targetDate}
        missingCount={pendingIncompleteDates.length}
        onConfirm={handleCompletionPromptConfirm}
      />

      {/* Prompt Menu */}
      <PromptSheet
        isOpen={isPromptSheetOpen}
        onClose={() => setIsPromptSheetOpen(false)}
        onWrite={(prompt) => handlePromptSelected(prompt.text)}
      />

      <CheckInSheet
        flow={checkInFlow ?? 'morning'}
        date={targetDate}
        isOpen={checkInFlow !== null}
        onClose={() => setCheckInFlow(null)}
        createEntry={createEntry}
        onSaved={handleCheckInSaved}
        onOpenMetrics={() => {
          setCheckInFlow(null);
          setIsMetricsPopupOpen(true);
        }}
        weekly={reflectionStatus.weekly}
        monthly={reflectionStatus.monthly}
      />

      <Toast message={notice ?? ''} show={notice !== null} onHide={() => setNotice(null)} duration={5000} />

    </div>
  );
}
