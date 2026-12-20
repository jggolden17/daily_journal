import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { TipTapEditor } from '../components/editor/TipTapEditor';
import { MetricsSlider } from '../components/metrics/MetricsSlider';
import { SyncIcon } from '../components/ui/SyncIcon';
import { useAuth } from '../hooks/useAuth';
import { useReflection, useReflectionMetrics, useReflectionNavigation } from '../hooks/useReflections';
import type { ReflectionType } from '../types/reflections';
import { formatMonthlyTitle, formatWeeklyTitle } from '../utils/reflectionDates';

function isReflectionType(value: string | null): value is ReflectionType {
  return value === 'weekly' || value === 'monthly';
}

export function ReflectionView() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;

  const type = searchParams.get('type');
  const startDate = searchParams.get('start');
  const endDate = searchParams.get('end');

  const reflectionType = isReflectionType(type) ? type : null;
  const hasParams = Boolean(reflectionType && startDate && endDate);

  const { reflection, loading, saving, saveReflection } = useReflection(
    reflectionType || 'weekly',
    startDate || '',
    endDate || ''
  );
  const {
    metrics,
    saving: metricsSaving,
    saveMetrics,
  } = useReflectionMetrics(reflectionType || 'weekly', startDate || '', endDate || '');
  const { navigation } = useReflectionNavigation(reflectionType || 'weekly', startDate || '');

  const [content, setContent] = useState('');
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const lastSavedContentRef = useRef('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    if (!reflection) {
      setContent('');
      lastSavedContentRef.current = '';
      return;
    }
    const nextContent = reflection.content || '';
    setContent(nextContent);
    lastSavedContentRef.current = nextContent;
    setHasUnsavedChanges(false);
  }, [reflection]);

  useEffect(() => {
    setSatisfaction(metrics?.satisfaction ?? null);
  }, [metrics]);

  useEffect(() => {
    setHasUnsavedChanges(content.trim() !== lastSavedContentRef.current.trim());
  }, [content]);

  const title = useMemo(() => {
    if (!reflectionType || !startDate || !endDate) return 'Reflection';
    return reflectionType === 'monthly'
      ? formatMonthlyTitle(startDate)
      : formatWeeklyTitle(startDate, endDate);
  }, [reflectionType, startDate, endDate]);

  const handleSave = useCallback(
    async (value: string) => {
      if (!reflectionType || !startDate || !endDate || !userId) {
        return;
      }
      const entry = {
        id: reflection?.id,
        userId,
        type: reflectionType,
        startDate,
        endDate,
        content: value,
        writtenAt: reflection?.writtenAt || new Date().toISOString(),
      };
      const saved = await saveReflection(entry);
      lastSavedContentRef.current = saved.content;
      setHasUnsavedChanges(false);
    },
    [reflectionType, startDate, endDate, userId, reflection?.id, reflection?.writtenAt, saveReflection]
  );

  const handleMetricsChange = useCallback(
    async (value: number | null) => {
      if (!reflectionType || !startDate || !endDate || !userId) {
        setSatisfaction(value);
        return;
      }
      setSatisfaction(value);
      await saveMetrics({
        id: metrics?.id,
        userId,
        type: reflectionType,
        startDate,
        endDate,
        satisfaction: value,
      });
    },
    [reflectionType, startDate, endDate, userId, saveMetrics, metrics?.id]
  );

  const navigateTo = useCallback(
    (nextType: ReflectionType, nextStart: string, nextEnd: string) => {
      navigate(`/reflections/view?type=${nextType}&start=${nextStart}&end=${nextEnd}`);
    },
    [navigate]
  );

  if (!hasParams) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-white">
        <div className="text-gray-500">Missing reflection parameters.</div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-white">
        <div className="text-gray-500">Loading reflection...</div>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-white">
      <div className="w-full max-w-3xl mx-auto px-4 pt-5 pb-12">
        <div className="flex items-start gap-3 mb-6 pb-1 border-b border-gray-200">
          <div className="flex flex-col items-start gap-1">
            <div className="text-xl font-semibold text-gray-900">{title}</div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (navigation.previous && reflectionType) {
                    navigateTo(reflectionType, navigation.previous.startDate, navigation.previous.endDate);
                  }
                }}
                className="p-1.5 hover:bg-gray-100 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Previous reflection"
                disabled={!navigation.previous}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-3.5 w-3.5 text-gray-700"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (navigation.next && reflectionType) {
                    navigateTo(reflectionType, navigation.next.startDate, navigation.next.endDate);
                  }
                }}
                className="p-1.5 hover:bg-gray-100 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Next reflection"
                disabled={!navigation.next}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-3.5 w-3.5 text-gray-700"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>

          <div className="ml-auto flex items-center">
            <SyncIcon status={{ state: saving || metricsSaving ? 'syncing' : 'synced', pending: 0 }} hasUnsavedChanges={hasUnsavedChanges} />
          </div>
        </div>

        <div className="mb-6">
          <MetricsSlider
            value={satisfaction}
            onChange={handleMetricsChange}
            label="Overall satisfaction"
          />
        </div>

        <TipTapEditor
          value={content}
          onChange={(value) => setContent(value)}
          onSave={handleSave}
          placeholder="Start writing..."
          autoSaveDelay={1500}
          noBorder
        />
      </div>
    </div>
  );
}
