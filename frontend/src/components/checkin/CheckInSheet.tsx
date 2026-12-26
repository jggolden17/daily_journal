import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { healthApi } from '../../api/health';
import { metricsApi } from '../../api/metrics';
import { usePrompts } from '../../hooks/usePrompts';
import { useSleepRefresh } from '../../hooks/useSleepRefresh';
import { importedFrom, type DailyMetrics } from '../../types/metrics';
import { getPreviousDay } from '../../utils/dateFormatting';
import { clockIn, zoneOf } from '../../utils/dayZone';
import { missingDayRatings } from '../../utils/dayStatus';
import type { RatingKey } from '../../utils/metricInfo';
import { reflectionPath, type DueReflection } from '../../utils/reflectionStatus';
import { useSettings } from '../../utils/settings';
import { LoadingScreen } from '../loading/TreeLoader';
import { RatingButtons } from '../metrics/RatingButtons';
import { SleepRefreshButton } from '../metrics/sleep/SleepRefreshButton';
import { CloseIcon, MoonIcon, ReflectIcon, SunIcon } from '../ui/icons';

// Morning (H1) and end-of-day (H2) check-ins: the metrics flow built from whatever is missing,
// ordered for the time of day. Every step saves when you move on (F4).

export type CheckInFlow = 'morning' | 'evening';

type Step = 'sleep' | 'catchup' | 'line' | 'ratings' | 'questions' | 'reflection' | 'nothing';

interface CheckInSheetProps {
  flow: CheckInFlow;
  /** The page's date: the morning flow asks about its night and the day before it. */
  date: string;
  isOpen: boolean;
  onClose: () => void;
  createEntry: (content: string) => Promise<unknown>;
  /** Called after anything was saved, so the page can reload metrics and status. */
  onSaved: () => void;
  /** Open the full metrics pop-up (to edit sleep times). */
  onOpenMetrics: () => void;
  weekly: DueReflection | null;
  monthly: DueReflection | null;
}

function formatTime(iso: string | null | undefined, zone: string): string | null {
  return iso ? (clockIn(iso, zone)?.time ?? null) : null;
}

function isSunday(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
}

function isLastDayOfMonth(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + 1).getDate() === 1;
}

function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long' });
}

export function CheckInSheet({
  flow,
  date,
  isOpen,
  onClose,
  createEntry,
  onSaved,
  onOpenMetrics,
  weekly,
  monthly,
}: CheckInSheetProps) {
  const navigate = useNavigate();
  const [settings] = useSettings();
  const { prompts } = usePrompts();
  const yesterday = getPreviousDay(date);

  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState<DailyMetrics>({ date });
  const [prev, setPrev] = useState<DailyMetrics>({ date: yesterday });
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [line, setLine] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ratings the flow asks for are fixed when it opens, so a rating doesn't vanish once you tap it.
  const [askToday, setAskToday] = useState<RatingKey[]>([]);
  const [askPrev, setAskPrev] = useState<RatingKey[]>([]);

  // Runs on if the sheet moves to another step, so a later save never resends the old times.
  const sleepRefresh = useSleepRefresh(date, async () => {
    const fresh = await metricsApi.getDaily(date);
    if (!fresh) return;
    const { thread_id, went_to_bed_at, asleep_by, awoke_at, out_of_bed_at, awake_periods, naps, timezone, field_sources } = fresh;
    setToday((m) => ({ ...m, thread_id, went_to_bed_at, asleep_by, awoke_at, out_of_bed_at, awake_periods, naps, timezone, field_sources }));
    onSaved();
  });

  const questions = useMemo(
    () => prompts.filter((p) => p.category === 'evening' && !p.hidden).sort((a, b) => a.position - b.position),
    [prompts],
  );

  const reflectionDue = useMemo((): DueReflection | null => {
    if (flow === 'evening') {
      if (monthly && !monthly.written && isLastDayOfMonth(date)) return monthly;
      if (weekly && !weekly.written && isSunday(date)) return weekly;
      return null;
    }
    if (weekly && !weekly.written) return weekly;
    if (monthly && !monthly.written) return monthly;
    return null;
  }, [flow, date, weekly, monthly]);

  // Load (and for mornings, fetch last night from Fitbit first), then build the steps.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setIndex(0);
    setLine('');
    setAnswers({});
    setError(null);
    (async () => {
      if (flow === 'morning') {
        try {
          await healthApi.fill(date, date);
        } catch (e) {
          console.warn('Fitbit fill skipped:', e);
        }
      }
      let todayMetrics: DailyMetrics = { date };
      let prevMetrics: DailyMetrics = { date: yesterday };
      try {
        const summary = await metricsApi.getSummary(yesterday, date);
        todayMetrics = summary.data.find((d) => d.date === date) ?? todayMetrics;
        prevMetrics = summary.data.find((d) => d.date === yesterday) ?? prevMetrics;
      } catch (e) {
        console.warn('Could not load metrics for the check-in:', e);
      }
      if (cancelled) return;
      const opts = { skipPaidAtWeekends: settings.skipPaidAtWeekends };
      const prevMissing = missingDayRatings(prevMetrics, yesterday, opts);
      const todayMissing = missingDayRatings(todayMetrics, date, opts);
      const built: Step[] = [];
      if (flow === 'morning') {
        if (todayMetrics.sleep_quality == null) built.push('sleep');
        if (prevMissing.length > 0) built.push('catchup');
        built.push('line');
      } else {
        if (todayMissing.length > 0) built.push('ratings');
        built.push('questions');
      }
      if (reflectionDue) built.push('reflection');
      setToday(todayMetrics);
      setPrev(prevMetrics);
      setAskPrev(prevMissing);
      setAskToday(todayMissing);
      setSteps(built);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // Rebuild only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Evening questions arrive with the prompts; with none and nothing missing there is nothing to ask.
  const visibleSteps = useMemo(
    () => (flow === 'evening' && questions.length === 0 ? steps.filter((s) => s !== 'questions') : steps),
    [flow, questions.length, steps],
  );
  const activeSteps: Step[] = visibleSteps.length > 0 ? visibleSteps : ['nothing'];
  const step = activeSteps[Math.min(index, activeSteps.length - 1)];
  const isLast = index >= activeSteps.length - 1;

  const saveStep = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    setError(null);
    try {
      if (step === 'sleep' || step === 'ratings') {
        await metricsApi.saveDaily(date, { ...today, date });
        onSaved();
      } else if (step === 'catchup') {
        await metricsApi.saveDaily(yesterday, { ...prev, date: yesterday });
        onSaved();
      } else if (step === 'line' && line.trim()) {
        await createEntry(`### Morning\n\n${line.trim()}`);
        setLine('');
        onSaved();
      } else if (step === 'questions') {
        const answered = questions.filter((q) => answers[q.id]?.trim());
        if (answered.length > 0) {
          await createEntry(`### End of day\n\n${answered.map((q) => `**${q.text}**\n\n${answers[q.id].trim()}`).join('\n\n')}`);
          setAnswers({});
          onSaved();
        }
      }
      return true;
    } catch (e) {
      console.error('Check-in save failed:', e);
      setError(navigator.onLine ? 'Could not save. Try again.' : "You're offline: this step couldn't be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  }, [step, date, today, yesterday, prev, line, questions, answers, createEntry, onSaved]);

  const next = async () => {
    if (!(await saveStep())) return;
    if (isLast) onClose();
    else setIndex((i) => i + 1);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const title = flow === 'morning' ? 'Morning check-in' : 'End of day';
  const TitleIcon = flow === 'morning' ? SunIcon : MoonIcon;
  const toBed = formatTime(today.went_to_bed_at, zoneOf(today));
  const asleep = formatTime(today.asleep_by, zoneOf(today));
  const awoke = formatTime(today.awoke_at, zoneOf(today));
  const up = formatTime(today.out_of_bed_at, zoneOf(today));
  const sources = today.field_sources;
  const device = importedFrom(sources?.asleep_by) ?? importedFrom(sources?.awoke_at) ?? importedFrom(sources?.out_of_bed_at);
  const awake = (today.awake_periods ?? []).map((p) => `${formatTime(p.awake_from, zoneOf(today))}–${formatTime(p.awake_to, zoneOf(today))}`);

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/25" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col max-h-[88vh]">
        <div className="flex items-center gap-2 px-5 pt-4 pb-3">
          <TitleIcon className="w-5 h-5 text-jade-600" />
          <h2 className="text-[15px] font-semibold text-gray-900">{title}</h2>
          {!loading && activeSteps.length > 1 && (
            <div className="flex gap-1 ml-2" aria-label={`Step ${index + 1} of ${activeSteps.length}`}>
              {activeSteps.map((s, i) => (
                <i key={s} className={`w-1.5 h-1.5 rounded-full ${i === index ? 'bg-jade-600' : i < index ? 'bg-jade-300' : 'bg-gray-200'}`} />
              ))}
            </div>
          )}
          <button type="button" onClick={onClose} className="ml-auto p-1.5 -mr-1.5 text-gray-400 hover:text-gray-700 rounded-md" aria-label="Close">
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pb-4 overflow-y-auto">
          {loading ? (
            <LoadingScreen fullScreen={false} note={flow === 'morning' ? 'Fetching last night’s sleep from Fitbit…' : 'Getting today ready…'} />
          ) : (
            <>
              {step === 'sleep' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">Last night</h3>
                    {asleep && awoke ? (
                      <p className="mt-1 text-sm text-gray-600">
                        {toBed && <>To bed {toBed} · </>}
                        {toBed ? 'asleep' : 'Asleep'} {asleep} · awake {awoke}
                        {up && <> · up {up}</>}
                        {awake.length > 0 && <> · awake in the night {awake.join(', ')}</>}
                        {device && <span className="text-gray-400"> · from {device}</span>}{' '}
                        <button type="button" onClick={onOpenMetrics} className="text-gray-400 hover:text-jade-600 underline-offset-2 hover:underline">
                          edit
                        </button>
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-gray-500">
                        No sleep times yet.{' '}
                        <button type="button" onClick={onOpenMetrics} className="text-jade-600 hover:underline">
                          Add them
                        </button>
                      </p>
                    )}
                    <div className="mt-2">
                      <SleepRefreshButton refresh={sleepRefresh} />
                    </div>
                  </div>
                  <RatingButtons
                    metric="sleep_quality"
                    value={today.sleep_quality}
                    onChange={(v) => setToday((m) => ({ ...m, sleep_quality: v }))}
                  />
                </div>
              )}

              {step === 'catchup' && (
                <div className="space-y-5">
                  <p className="text-sm text-gray-600">Still empty from {dayLabel(yesterday)}:</p>
                  {askPrev.map((key) => (
                    <RatingButtons key={key} metric={key} value={prev[key]} onChange={(v) => setPrev((m) => ({ ...m, [key]: v }))} />
                  ))}
                </div>
              )}

              {step === 'line' && (
                <div>
                  <label htmlFor="morning-line" className="text-sm font-semibold text-gray-900">
                    One line to start the day <span className="font-normal text-gray-400">(optional)</span>
                  </label>
                  <textarea
                    id="morning-line"
                    rows={3}
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    placeholder="What's on your mind this morning?"
                    className="mt-2 w-full rounded-lg border border-gray-200 px-3 py-2 text-[15px] focus:outline-none focus:ring-2 focus:ring-jade-300"
                  />
                  <p className="mt-1 text-xs text-gray-400">Saved as a “Morning” entry.</p>
                </div>
              )}

              {step === 'ratings' && (
                <div className="space-y-5">
                  {askToday.map((key) => (
                    <RatingButtons key={key} metric={key} value={today[key]} onChange={(v) => setToday((m) => ({ ...m, [key]: v }))} />
                  ))}
                </div>
              )}

              {step === 'questions' && (
                <div className="space-y-4">
                  {questions.map((q) => (
                    <div key={q.id}>
                      <label htmlFor={`q-${q.id}`} className="text-sm font-medium text-gray-800">
                        {q.text}
                      </label>
                      <textarea
                        id={`q-${q.id}`}
                        rows={2}
                        value={answers[q.id] ?? ''}
                        onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                        className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2 text-[15px] focus:outline-none focus:ring-2 focus:ring-jade-300"
                      />
                    </div>
                  ))}
                  <div className="text-xs text-gray-400">
                    <p>Empty answers are dropped. The rest are saved as one “End of day” entry.</p>
                    <Link to="/prompts?filter=evening" onClick={onClose} className="inline-block mt-2 text-gray-400 hover:text-jade-600">
                      Edit questions
                    </Link>
                  </div>
                </div>
              )}

              {step === 'reflection' && reflectionDue && (
                <div className="text-center py-4">
                  <ReflectIcon className="w-8 h-8 mx-auto text-jade-600" />
                  <p className="mt-3 text-[15px] text-gray-800">
                    {reflectionDue.type === 'weekly'
                      ? flow === 'evening'
                        ? 'It’s Sunday: this week’s reflection is ready.'
                        : 'Last week’s reflection is still to write.'
                      : 'The month’s reflection is ready.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(reflectionPath(reflectionDue));
                    }}
                    className="mt-4 px-4 py-2 text-sm font-medium text-white bg-jade-600 rounded-lg hover:bg-jade-700"
                  >
                    Write it now
                  </button>
                  <p className="mt-2 text-xs text-gray-400">Or later: it stays in the Today shelf until it’s written.</p>
                </div>
              )}

              {step === 'nothing' && <p className="py-6 text-center text-sm text-gray-600">Nothing left to fill in for today.</p>}
              {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            </>
          )}
        </div>

        {!loading && (
          <div className="flex items-center gap-2 px-5 py-3 border-t border-gray-100">
            {index > 0 && (
              <button type="button" onClick={() => setIndex((i) => i - 1)} className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900">
                Back
              </button>
            )}
            {!isLast && step !== 'nothing' && (
              <button type="button" onClick={() => setIndex((i) => i + 1)} className="ml-auto px-3 py-2 text-sm text-gray-400 hover:text-gray-700">
                Skip
              </button>
            )}
            <button
              type="button"
              onClick={next}
              disabled={saving}
              className={`${isLast || step === 'nothing' ? 'ml-auto' : ''} px-4 py-2 text-sm font-medium text-white bg-jade-600 rounded-lg hover:bg-jade-700 disabled:opacity-60`}
            >
              {saving ? 'Saving…' : isLast ? (step === 'reflection' ? 'Later' : 'Done') : 'Next'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
