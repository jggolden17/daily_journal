import { useMemo, useState } from 'react';
import { useMetricDays } from '../../../hooks/useMetricDays';
import { JADE, NOT_RATED } from '../../../theme';
import { InlineLoading } from '../../loading/TreeLoader';
import { MiniDumbbell } from './MiniDumbbell';
import {
  CATEGORIES,
  COMPARE_LABELS,
  comparisonPeriods,
  lastMonthRange,
  metricsOf,
  monthToDate,
  nowLegendLabel,
  periodMean,
  rowScale,
  type CompareOption,
  type DateRange,
} from './patternsLogic';

const OPTIONS: readonly CompareOption[] = ['lastMonth', 'last3Months', 'sameMonthLastYear', 'custom'];

function DateFields({ label, value, onChange, max }: { label: string; value: DateRange; onChange: (r: DateRange) => void; max: string }) {
  return (
    <fieldset className="text-sm text-gray-600 sm:flex sm:items-center sm:gap-3">
      <legend className="float-left mb-1 text-gray-700 sm:mb-0 sm:w-[92px]">{label}</legend>
      <div className="clear-left flex items-center gap-1.5 sm:clear-none">
        <label className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
          From
          <input
            type="date"
            value={value.from}
            max={value.to}
            onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
            className="min-w-0 flex-1 border border-gray-300 rounded-md px-2 py-1 bg-white"
          />
        </label>
        <label className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
          to
          <input
            type="date"
            value={value.to}
            min={value.from}
            max={max}
            onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
            className="min-w-0 flex-1 border border-gray-300 rounded-md px-2 py-1 bg-white"
          />
        </label>
      </div>
    </fieldset>
  );
}

/** "This month vs …": one row per sub-metric, grouped by category, each on its own scale. */
export function MonthComparison({ today, healthEnabled }: { today: string; healthEnabled: boolean }) {
  const [option, setOption] = useState<CompareOption>('lastMonth');
  const [customNow, setCustomNow] = useState<DateRange>(() => monthToDate(today));
  const [customBefore, setCustomBefore] = useState<DateRange>(() => lastMonthRange(today));

  const { now, before } = useMemo(
    () => comparisonPeriods(option, today, { now: customNow, before: customBefore }),
    [option, today, customNow, customBefore],
  );
  const from = before.from < now.from ? before.from : now.from;
  const to = before.to > now.to ? before.to : now.to;
  const { days, loading, error } = useMetricDays(from, to);

  const groups = useMemo(
    () =>
      CATEGORIES.map((c) => ({
        ...c,
        rows: metricsOf(c.id, healthEnabled).map((metric) => {
          const b = periodMean(days, before, metric);
          const n = periodMean(days, now, metric);
          return { metric, before: b, now: n, scale: rowScale(metric.kind, [b.value, n.value]) };
        }),
      })),
    [days, before, now, healthEnabled],
  );

  return (
    <section className="mt-8">
      <label className="flex items-center gap-2">
        <span className="text-xs font-semibold tracking-wider text-gray-500 uppercase">This month vs</span>
        <select
          value={option}
          onChange={(e) => setOption(e.target.value as CompareOption)}
          className="text-sm text-gray-900 border border-gray-300 rounded-md pl-2 pr-7 py-1 bg-white"
        >
          {OPTIONS.map((o) => (
            <option key={o} value={o}>
              {COMPARE_LABELS[o]}
            </option>
          ))}
        </select>
      </label>
      {option === 'custom' && (
        <div className="mt-3 space-y-3">
          <DateFields label="This period" value={customNow} onChange={setCustomNow} max={today} />
          <DateFields label="Compare to" value={customBefore} onChange={setCustomBefore} max={today} />
        </div>
      )}

      <p className="mt-3 text-sm font-medium text-gray-800">
        {now.label} vs {before.label}
      </p>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full" style={{ background: NOT_RATED }} />
          {option === 'custom' ? before.label : `${before.label} (whole ${option === 'last3Months' ? 'period' : 'month'})`}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full" style={{ background: JADE.accent }} />
          {nowLegendLabel(now, today)}
        </span>
      </div>

      {error ? (
        <p className="mt-3 text-sm text-gray-600">{error}</p>
      ) : loading && !days.length ? (
        <InlineLoading text="Gathering the months" />
      ) : (
        <div className={`mt-3 grid gap-3 md:grid-cols-2 ${loading ? 'opacity-60' : ''}`}>
          {groups.map((g) => (
            <div key={g.id} className="min-w-0 rounded-xl border border-gray-200 bg-white px-4 pt-3 pb-2">
              <h3 className="text-[13px] font-semibold text-gray-900 mb-1">{g.label}</h3>
              {g.rows.map((r) => (
                <MiniDumbbell
                  key={r.metric.id}
                  label={r.metric.label}
                  kind={r.metric.kind}
                  before={{ ...r.before, label: before.label }}
                  now={{ ...r.now, label: now.label }}
                  lo={r.scale.lo}
                  hi={r.scale.hi}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      <details className="mt-3 text-xs text-gray-500">
        <summary className="cursor-pointer text-gray-400 hover:text-gray-600 w-fit">Details</summary>
        <p className="mt-1 leading-relaxed max-w-prose">
          Each row has its own scale. Averages are over days with a value; tap a row for the figures and day counts. Overall productivity is the
          mean of paid and personal.
        </p>
      </details>
    </section>
  );
}
