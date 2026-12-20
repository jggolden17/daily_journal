import { useMemo, useState } from 'react';
import { MetricsHeader } from '../../components/metrics/MetricsHeader';
import { MonthComparison } from '../../components/metrics/patterns/MonthComparison';
import { YearCard } from '../../components/metrics/patterns/YearCard';
import { calendarRange, METRICS, metricsOf, type CategoryId, type MetricId } from '../../components/metrics/patterns/patternsLogic';
import { InlineLoading } from '../../components/loading/TreeLoader';
import { useMetricDays } from '../../hooks/useMetricDays';
import { localDateKey } from '../../utils/reflectionStatus';

// The sub-option a category opens on.
const DEFAULT_METRIC: Record<CategoryId, MetricId> = {
  mood: 'mood',
  sleep: 'quality',
  activity: 'score',
  productivity: 'overall',
};

/** Patterns: a year of one metric, day by day, and this month against an earlier period. */
export function PatternsPage() {
  const today = useMemo(() => localDateKey(new Date()), []);
  const range = useMemo(() => calendarRange(today), [today]);
  const { days, healthEnabled, loading, error } = useMetricDays(range.from, range.to);
  const [category, setCategory] = useState<CategoryId>('mood');
  const [metricId, setMetricId] = useState<MetricId>('mood');

  // Steps disappear when Fitbit is not connected; fall back to the category's first option.
  const options = metricsOf(category, healthEnabled);
  const metric = options.find((m) => m.id === metricId) ?? options[0] ?? METRICS[0];

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pt-5 pb-10 bg-white min-h-screen">
      <MetricsHeader />
      <section>
        <h2 className="text-xs font-semibold tracking-wider text-gray-500 uppercase mb-2">Your year</h2>
        {error ? (
          <p className="text-sm text-gray-600">{error}</p>
        ) : loading && !days.length ? (
          <InlineLoading text="Gathering your year" />
        ) : (
          <YearCard
            days={days}
            healthEnabled={healthEnabled}
            category={category}
            metric={metric}
            onCategory={(c) => {
              setCategory(c);
              setMetricId(DEFAULT_METRIC[c]);
            }}
            onMetric={setMetricId}
          />
        )}
      </section>
      <MonthComparison today={today} healthEnabled={healthEnabled} />
    </div>
  );
}
