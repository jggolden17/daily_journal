import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TipTapEditor } from '../components/editor/TipTapEditor';
import { MenuButton } from '../components/layout/NavDrawer';
import { LoadingScreen } from '../components/loading/TreeLoader';
import { CarryForwardCard } from '../components/reflections/CarryForwardCard';
import { PeriodReviewPanel } from '../components/reflections/PeriodReviewPanel';
import { SatisfactionPicker } from '../components/reflections/Satisfaction';
import { TemplateEditor } from '../components/reflections/TemplateEditor';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/ui/icons';
import { SyncIcon } from '../components/ui/SyncIcon';
import { useAuth } from '../hooks/useAuth';
import {
  useCarryForwardFrom,
  usePeriodReview,
  useReflection,
  useReflectionMetrics,
  useReflectionNavigation,
} from '../hooks/useReflections';
import type { ReflectionAvailabilityPeriod, ReflectionType } from '../types/reflections';
import {
  composeReflection,
  isUntouchedTemplate,
  loadTemplate,
  parseReflection,
  type CarryForwardAnswer,
  type CarryForwardReview,
} from '../utils/reflectionContent';
import { addDays, daysBetween, formatMonthName, formatShortRange } from '../utils/reflectionDates';
import { reflectionPath } from '../utils/reflectionStatus';

function isReflectionType(value: string | null): value is ReflectionType {
  return value === 'weekly' || value === 'monthly';
}

// Only ask "did it happen?" about a recent reflection: within four weeks, or three months for monthly.
function isRecentPrevious(type: ReflectionType, startDate: string, previous: ReflectionAvailabilityPeriod | null | undefined) {
  if (!previous) return false;
  return daysBetween(previous.endDate, startDate) <= (type === 'weekly' ? 28 : 93);
}

function carryForwardWhen(type: ReflectionType, startDate: string, previous: ReflectionAvailabilityPeriod | null | undefined) {
  const currentYear = new Date().getFullYear();
  if (type === 'weekly') {
    if (!previous) return 'Last week';
    const range = formatShortRange(previous.startDate, previous.endDate, currentYear);
    return previous.startDate === addDays(startDate, -7) ? `Last week (${range})` : `On ${range}`;
  }
  if (!previous) return 'Last month';
  const name = formatMonthName(previous.startDate, currentYear);
  return daysBetween(previous.endDate, startDate) === 1 ? `Last month (${name})` : `In ${name}`;
}

/** Route `/reflections/view?type=weekly|monthly&start=YYYY-MM-DD&end=YYYY-MM-DD`. */
export function ReflectionView() {
  const [searchParams] = useSearchParams();
  const type = searchParams.get('type');
  const startDate = searchParams.get('start') || '';
  const endDate = searchParams.get('end') || '';

  if (!isReflectionType(type) || !startDate || !endDate) {
    return (
      <div className="w-full max-w-xl mx-auto px-4 pt-5">
        <div className="flex items-center gap-2 mb-5">
          <MenuButton />
          <Link to="/reflections" className="text-sm text-gray-500 hover:text-gray-800">
            Reflections
          </Link>
        </div>
        <p className="text-gray-500">This link doesn&apos;t name a reflection period.</p>
      </div>
    );
  }
  // One mount per period, so pending text is always flushed to the period it was written for.
  return <ReflectionPeriodView key={`${type}:${startDate}:${endDate}`} type={type} startDate={startDate} endDate={endDate} />;
}

interface ReflectionPeriodViewProps {
  type: ReflectionType;
  startDate: string;
  endDate: string;
}

function ReflectionPeriodView({ type, startDate, endDate }: ReflectionPeriodViewProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;

  const { reflection, loading, saving, saveReflection } = useReflection(type, startDate, endDate);
  const { metrics, saving: metricsSaving, saveMetrics } = useReflectionMetrics(type, startDate, endDate);
  const { navigation } = useReflectionNavigation(type, startDate);
  const review = usePeriodReview(type, startDate, endDate);
  const recentPrevious = isRecentPrevious(type, startDate, navigation.previous) ? navigation.previous : null;
  const { carryForward } = useCarryForwardFrom(type, recentPrevious);

  const [template, setTemplate] = useState(() => loadTemplate(type));
  const [body, setBody] = useState('');
  const [savedReview, setSavedReview] = useState<CarryForwardReview | null>(null);
  const [answer, setAnswer] = useState<CarryForwardAnswer | null>(null);
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [lastSaved, setLastSaved] = useState('');
  const [reviewOpen, setReviewOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const existsRef = useRef(false);

  // Load the document once; later server responses (our own saves) must not reset the editor.
  useEffect(() => {
    if (loading || ready) return;
    const content = reflection?.content ?? '';
    const parsed = parseReflection(content);
    setBody(parsed.body.trim() ? parsed.body : template);
    setSavedReview(parsed.review);
    setAnswer(parsed.review?.answer ?? null);
    setLastSaved(content);
    existsRef.current = Boolean(reflection);
    setReady(true);
  }, [loading, ready, reflection, template]);

  useEffect(() => {
    setSatisfaction(metrics?.satisfaction ?? null);
  }, [metrics]);

  const quote = savedReview?.quote || carryForward || '';
  const reviewToStore = useMemo<CarryForwardReview | null>(
    () => (answer && quote ? { quote, answer } : savedReview),
    [answer, quote, savedReview],
  );

  const fullDocument = useMemo(() => composeReflection(type, reviewToStore, body), [type, reviewToStore, body]);
  // Nothing to save while a new reflection is still just the template.
  const isEmptyNew = !existsRef.current && isUntouchedTemplate(body, template);
  const hasUnsavedChanges = ready && !isEmptyNew && fullDocument.trim() !== lastSaved.trim();

  // Saves run one at a time so an older request can never land after a newer one.
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const persist = useCallback(
    (content: string) => {
      if (!userId) return;
      const run = async () => {
        try {
          const saved = await saveReflection({
            id: reflection?.id,
            userId,
            type,
            startDate,
            endDate,
            content,
            writtenAt: reflection?.writtenAt || new Date().toISOString(),
          });
          existsRef.current = true;
          setLastSaved(saved.content);
          setSaveError(false);
        } catch (error) {
          console.error('Failed to save reflection:', error);
          setSaveError(true);
        }
      };
      queueRef.current = queueRef.current.then(run, run);
    },
    [userId, saveReflection, reflection?.id, reflection?.writtenAt, type, startDate, endDate],
  );

  const handleBodySave = useCallback(
    (value: string) => {
      if (!existsRef.current && isUntouchedTemplate(value, template)) return;
      persist(composeReflection(type, reviewToStore, value));
    },
    [persist, type, reviewToStore, template],
  );

  const handleAnswer = useCallback(
    (next: CarryForwardAnswer) => {
      setAnswer(next);
      // Writing creates a reflection, answering alone does not: the answer is saved with the first text.
      if (existsRef.current || !isUntouchedTemplate(body, template)) {
        persist(composeReflection(type, { quote, answer: next }, body));
      }
    },
    [body, template, persist, type, quote],
  );

  // Flush unsaved text when the app is hidden or the page closes (the editor drops its debounce on unmount).
  const flushRef = useRef<() => void>(() => {});
  flushRef.current = () => {
    if (hasUnsavedChanges) persist(fullDocument);
  };
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushRef.current();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flushRef.current();
    };
  }, []);

  const handleSatisfaction = useCallback(
    async (value: number) => {
      setSatisfaction(value);
      if (!userId) return;
      try {
        await saveMetrics({ id: metrics?.id, userId, type, startDate, endDate, satisfaction: value });
      } catch (error) {
        console.error('Failed to save satisfaction:', error);
        setSaveError(true);
      }
    },
    [userId, saveMetrics, metrics?.id, type, startDate, endDate],
  );

  const handleTemplateSaved = (next: string) => {
    // A new, untouched reflection switches to the new template; written text is never replaced.
    if (!existsRef.current && isUntouchedTemplate(body, template)) setBody(next);
    setTemplate(next);
  };

  const goTo = (period: ReflectionAvailabilityPeriod | null | undefined) => {
    if (period) navigate(reflectionPath({ type, startDate: period.startDate, endDate: period.endDate }));
  };

  if (!ready) {
    return <LoadingScreen fullScreen={false} note="Opening your reflection" />;
  }

  const currentYear = new Date().getFullYear();
  const isWeekly = type === 'weekly';
  const title = isWeekly ? formatShortRange(startDate, endDate, currentYear) : formatMonthName(startDate, currentYear);
  const reviewTitle = `${isWeekly ? 'Your week' : 'Your month'} · ${title}`;

  return (
    <div className="w-full bg-white min-h-screen">
      <div className="w-full max-w-6xl mx-auto px-4 lg:px-8 pt-5 pb-16">
        <div className="flex items-center gap-2 mb-4">
          <MenuButton />
          <Link to="/reflections" className="inline-flex items-center gap-0.5 text-sm text-gray-500 hover:text-gray-800">
            <ChevronLeftIcon className="w-4 h-4" />
            Reflections
          </Link>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => goTo(navigation.previous)}
              disabled={!navigation.previous}
              className="p-2 rounded-md text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label={`Previous ${type} reflection`}
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => goTo(navigation.next)}
              disabled={!navigation.next}
              className="p-2 rounded-md text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label={`Next ${type} reflection`}
            >
              <ChevronRightIcon className="w-4 h-4" />
            </button>
            <div className="ml-1">
              <SyncIcon
                status={
                  saveError
                    ? { state: 'error', pending: 0, message: 'not saved' }
                    : { state: saving || metricsSaving ? 'syncing' : 'synced', pending: 0 }
                }
                hasUnsavedChanges={hasUnsavedChanges}
              />
            </div>
          </div>
        </div>

        <div className="mb-5">
          <div className="text-sm text-gray-500">{isWeekly ? 'Weekly reflection' : 'Monthly reflection'}</div>
          <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        </div>

        {saveError && (
          <div className="mb-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>Not saved yet. Your text is still here.</span>
            <button
              type="button"
              onClick={() => persist(fullDocument)}
              className="ml-auto min-h-[32px] px-3 rounded-md border border-red-300 bg-white text-red-700 hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        )}

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8 lg:items-start">
          <div className="space-y-3 mb-6 lg:mb-0">
            {quote && (
              <CarryForwardCard
                whenLabel={carryForwardWhen(type, startDate, recentPrevious)}
                quote={quote}
                answer={answer}
                onAnswer={handleAnswer}
              />
            )}
            <button
              type="button"
              onClick={() => setReviewOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1 min-h-[32px] text-sm text-gray-500"
              aria-expanded={reviewOpen}
            >
              {isWeekly ? 'Your week' : 'Your month'}
              <ChevronRightIcon className={`w-3.5 h-3.5 transition-transform ${reviewOpen ? 'rotate-90' : ''}`} />
            </button>
            <div className={reviewOpen ? '' : 'hidden lg:block'}>
              <PeriodReviewPanel type={type} title={reviewTitle} review={review} />
            </div>
          </div>

          <div className="lg:rounded-xl lg:border lg:border-gray-200 lg:px-6 lg:py-5">
            <div className="mb-5">
              <SatisfactionPicker
                value={satisfaction}
                onChange={handleSatisfaction}
                label={`How satisfied are you with the ${isWeekly ? 'week' : 'month'}?`}
              />
            </div>
            {/* Reflection headings read as section labels, not page titles. */}
            <div className="[&_.ProseMirror]:min-h-[12rem] [&_.ProseMirror_h2]:!text-lg [&_.ProseMirror_h2]:!font-semibold [&_.ProseMirror_h2]:!mt-6 [&_.ProseMirror_h2]:!mb-1.5 [&_.ProseMirror_h2:first-child]:!mt-0 [&_.ProseMirror_h3]:!text-base [&_.ProseMirror_h3]:!font-semibold [&_.ProseMirror_h3]:!mt-4">
              <TipTapEditor
                value={body}
                onChange={setBody}
                onSave={handleBodySave}
                placeholder="Write..."
                autoSaveDelay={1500}
                noBorder
              />
            </div>
            <div className="mt-4">
              <TemplateEditor type={type} onSaved={handleTemplateSaved} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
