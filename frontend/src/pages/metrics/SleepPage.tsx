import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { HoursSleptChart, SleepLegend, SleepOptionsMenu, SleepWindowsChart } from '../../components/charts/SleepWindowsChart';
import { useSleepOptions } from '../../components/charts/sleepOptions';
import { MetricInfoButton } from '../../components/metrics/MetricInfoButton';
import { ChartCard } from '../../components/metrics/overview/ChartCard';
import { DailyTrendChart } from '../../components/metrics/overview/DailyTrendChart';
import { formatHours } from '../../components/metrics/overview/overviewMaths';
import { InlineLoading } from '../../components/loading/TreeLoader';
import { MetricsHeader } from '../../components/metrics/MetricsHeader';
import { RangeControl } from '../../components/metrics/RangeControl';
import { CompositionChart } from '../../components/metrics/sleep/CompositionChart';
import { LastNightCard } from '../../components/metrics/sleep/LastNightCard';
import { SleepRefreshButton } from '../../components/metrics/sleep/SleepRefreshButton';
import { StageLegend } from '../../components/metrics/sleep/StageBar';
import { formatClock, formatDay, formatHM, selectLastNight, summarise } from '../../components/metrics/sleep/sleepModel';
import { useIsPhone } from '../../components/metrics/sleep/useIsPhone';
import { useMetricDays } from '../../hooks/useMetricDays';
import { useMetricsRangeState } from '../../hooks/useMetricsRangeState';
import { useSleepRefresh } from '../../hooks/useSleepRefresh';
import type { MetricDay } from '../../utils/metricDays';
import { addDays, qualityAdjustedHours, rangeForPreset, type MetricsRange, type RangePreset } from '../../utils/metricsRange';
import { localDateKey } from '../../utils/reflectionStatus';

const PHONE_PRESETS: readonly RangePreset[] = ['lastNight', '7d', '30d', '90d', '1y', 'all', 'custom'];
// Days fetched before the range so the first 7-day means are complete.
const LEAD_DAYS = 6;

type SleepView = 'windows' | 'hours' | 'quality' | 'adjusted';
const VIEWS: ReadonlyArray<readonly [SleepView, string]> = [
  ['windows', 'Sleep windows'],
  ['hours', 'Hours of sleep'],
  ['quality', 'Sleep quality'],
  ['adjusted', 'Quality-adjusted'],
];
const VIEW_KEY = 'metrics.sleep.view.v1';

const DESKTOP_PRESETS: readonly RangePreset[] = ['7d', '30d', '90d', '1y', 'all', 'custom'];

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mt-6 mb-2.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-gray-500">{children}</h2>;
}

function longDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function spanTitle(range: MetricsRange, nights: number): string {
  if (range.preset === 'custom') return `${longDate(range.from)} – ${longDate(range.to)} · ${nights} nights`;
  if (range.preset === 'all') return `All · ${nights} nights`;
  return `Last ${nights} nights`;
}

function Summary({ days }: { days: MetricDay[] }) {
  const s = summarise(days);
  const parts = [
    s.averageHours != null ? `Average ${formatHM(s.averageHours * 60)} asleep` : null,
    s.medianAsleep != null && s.medianAwake != null ? `median ${formatClock(s.medianAsleep)} → ${formatClock(s.medianAwake)}` : null,
    `${s.nightsRated} of ${s.nights} nights rated`,
  ].filter((p): p is string => p != null);
  return (
    <p className="-mt-1 mb-3 text-sm text-gray-600 tabular-nums">
      {parts.map((p, i) => (
        <Fragment key={p}>
          {i > 0 && ' · '}
          <span className="whitespace-nowrap">{p}</span>
        </Fragment>
      ))}
    </p>
  );
}

function ViewPills({ value, onChange }: { value: SleepView; onChange: (v: SleepView) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 mb-3" role="radiogroup" aria-label="Chart">
      {VIEWS.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`flex-none px-3 py-1.5 text-[13px] rounded-full border transition-colors ${
            value === v ? 'bg-jade-600 border-jade-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function storedView(): SleepView {
  const v = sessionStorage.getItem(VIEW_KEY);
  return VIEWS.some(([k]) => k === v) ? (v as SleepView) : 'windows';
}

function ViewChart({ view, days, lead }: { view: SleepView; days: MetricDay[]; lead: MetricDay[] }) {
  const [options, setOptions] = useSleepOptions();
  if (view === 'windows') {
    return (
      <ChartCard
        title="When you slept"
        details={
          <>
            Each bar runs from falling asleep to waking{options.byQuality ? ', coloured by your sleep-quality rating' : ''}.
            {options.naps && ' Narrow bars are naps that day.'}
            {options.outOfBed && ' The outline below is time awake before getting up.'} Dashed: your median times. Tap a night for its values, tap again to open it.
          </>
        }
        right={<SleepOptionsMenu value={options} onChange={setOptions} />}
        legend={<SleepLegend days={days} options={options} info={<MetricInfoButton metric="sleep_quality" />} />}
      >
        <div className="mt-2">
          <SleepWindowsChart days={days} options={options} />
        </div>
      </ChartCard>
    );
  }
  if (view === 'hours') {
    return (
      <ChartCard
        title="Hours of sleep"
        details={
          <>
            Each bar is the hours you slept that night{options.byQuality ? ', coloured by your sleep-quality rating' : ''}.
            {options.naps && ' Narrow bars on top are naps that day.'}
            {options.outOfBed && ' The outline on top is time awake before getting up.'} Dashed: your median. Tap a night for its values, tap again to open it.
          </>
        }
        right={<SleepOptionsMenu value={options} onChange={setOptions} />}
        legend={<SleepLegend days={days} options={options} info={<MetricInfoButton metric="sleep_quality" />} />}
      >
        <div className="mt-2">
          <HoursSleptChart days={days} options={options} />
        </div>
      </ChartCard>
    );
  }
  if (view === 'quality') {
    return (
      <ChartCard
        title={
          <>
            Sleep quality <MetricInfoButton metric="sleep_quality" />
          </>
        }
        details="Grey dots: your rating each night, 1–7. Line: 7-day average. Dashed: your average. Tap a night for its values."
      >
        <DailyTrendChart
          days={days}
          lead={lead}
          get={(d) => d.metrics?.sleep_quality}
          label="Quality"
          domain={[1, 7]}
          ticks={[1, 4, 7]}
          fmtValue={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
          height={200}
          empty="No sleep rated in this range."
        />
      </ChartCard>
    );
  }
  const adjusted = (d: MetricDay) => {
    const q = d.metrics?.sleep_quality;
    return d.hoursAsleep != null && q != null ? qualityAdjustedHours(d.hoursAsleep, q) : null;
  };
  return (
    <ChartCard
      title="Quality-adjusted sleep"
      details={
        <>
          Hours asleep, weighted by how well you slept: a night rated 7 counts almost in full, a 4 counts three quarters, a 1 about half (hours × (0.5 + 0.5 ×
          σ(1.2 × (quality − 4))), σ the logistic curve). Naps and unrated nights aren&apos;t included. Line: 7-day average. Dashed: your average.
        </>
      }
    >
      <DailyTrendChart
        days={days}
        lead={lead}
        get={adjusted}
        label="Adjusted"
        kind="bars"
        zero
        fmt={(v) => `${v}h`}
        fmtValue={formatHours}
        height={200}
        empty="No nights with both hours and a rating in this range."
      />
    </ChartCard>
  );
}

function RangeCharts({ days, lead, healthEnabled }: { days: MetricDay[]; lead: MetricDay[]; healthEnabled: boolean }) {
  const [view, setView] = useState<SleepView>(storedView);
  const choose = (v: SleepView) => {
    setView(v);
    sessionStorage.setItem(VIEW_KEY, v);
  };
  const hasStages = healthEnabled && days.some((d) => d.health?.sleep_deep_minutes != null);
  return (
    <>
      <Summary days={days} />
      <ViewPills value={view} onChange={choose} />
      <div className={`grid gap-4 ${hasStages ? 'lg:grid-cols-2' : ''}`}>
        <ViewChart view={view} days={days} lead={lead} />
        {hasStages && (
          <ChartCard title="How you slept" badge="Fitbit" details="Time in each sleep stage per night (weekly averages on long ranges); awake as an outline on top. Dashed: average time asleep.">
            <div className="mt-2 mb-2">
              <StageLegend />
            </div>
            <CompositionChart days={days} height={230} />
          </ChartCard>
        )}
      </div>
    </>
  );
}

/** Sleep: last night (phone default, always above on desktop) and the range charts. */
export function SleepPage() {
  const phone = useIsPhone();
  const { range: stored, setRange, earliest } = useMetricsRangeState(PHONE_PRESETS, phone ? 'lastNight' : '30d');
  // "Last night" is a phone-only preset; on desktop last night is always shown above the range.
  const range = !phone && stored.preset === 'lastNight' ? rangeForPreset('30d', earliest) : stored;
  const lastNightOnly = range.preset === 'lastNight';

  const today = localDateKey(new Date());
  const recentFrom = addDays(today, -30);
  const recent = useMetricDays(recentFrom, today);
  const ranged = useMetricDays(addDays(lastNightOnly ? recentFrom : range.from, -LEAD_DAYS), lastNightOnly ? today : range.to);
  const refresh = useSleepRefresh(today, async () => {
    recent.reload();
    ranged.reload();
  });
  const rangedLead = ranged.days.slice(0, LEAD_DAYS);
  const rangedDays = ranged.days.slice(LEAD_DAYS);
  const last = useMemo(() => selectLastNight(recent.days, today), [recent.days, today]);

  const lastNightSection = (
    <section>
      <SectionTitle>{last && !last.isToday ? `Latest night · ${formatDay(last.day.date)}` : `Last night · ${formatDay(today)}`}</SectionTitle>
      {recent.loading ? (
        <InlineLoading text="Loading last night" />
      ) : recent.error ? (
        <p className="text-sm text-gray-500">{recent.error}</p>
      ) : last ? (
        <LastNightCard last={last} healthEnabled={recent.healthEnabled} />
      ) : (
        <p className="text-sm text-gray-500">No sleep logged in the last 30 nights.</p>
      )}
      {recent.healthEnabled && (
        <div className="mt-3">
          <SleepRefreshButton refresh={refresh} />
        </div>
      )}
    </section>
  );

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pt-5 pb-10 bg-white min-h-screen">
      <MetricsHeader
        controls={<RangeControl value={range} onChange={setRange} presets={phone ? PHONE_PRESETS : DESKTOP_PRESETS} earliest={earliest} />}
      />
      {(!phone || lastNightOnly) && lastNightSection}
      {lastNightOnly ? (
        <p className="mt-3 text-xs text-gray-500">Pick 7d, 30d or longer above for the charts.</p>
      ) : (
        <section>
          <SectionTitle>{spanTitle(range, rangedDays.length)}</SectionTitle>
          {ranged.loading ? (
            <InlineLoading text="Loading sleep" />
          ) : ranged.error ? (
            <p className="text-sm text-gray-500">{ranged.error}</p>
          ) : (
            <RangeCharts days={rangedDays} lead={rangedLead} healthEnabled={ranged.healthEnabled} />
          )}
        </section>
      )}
    </div>
  );
}
