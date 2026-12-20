import { useState } from 'react';
import { InlineLoading } from '../../components/loading/TreeLoader';
import { SleepLegend, SleepOptionsMenu, SleepWindowsChart } from '../../components/charts/SleepWindowsChart';
import { useSleepOptions } from '../../components/charts/sleepOptions';
import { MetricInfoButton } from '../../components/metrics/MetricInfoButton';
import { MetricsHeader } from '../../components/metrics/MetricsHeader';
import { RangeControl } from '../../components/metrics/RangeControl';
import { ChartCard } from '../../components/metrics/overview/ChartCard';
import { DailyTrendChart } from '../../components/metrics/overview/DailyTrendChart';
import { MoodVolatilityChart } from '../../components/metrics/overview/MoodVolatilityChart';
import { OverviewPicker, type OverviewChart } from '../../components/metrics/overview/OverviewPicker';
import { ProductivityChart } from '../../components/metrics/overview/ProductivityChart';
import { formatHours, tileFigures } from '../../components/metrics/overview/overviewMaths';
import { useMetricDays } from '../../hooks/useMetricDays';
import { useMetricsRangeState } from '../../hooks/useMetricsRangeState';
import { volatilityStart } from '../../utils/metricDays';
import { addDays, type RangePreset } from '../../utils/metricsRange';
import { localDateKey } from '../../utils/reflectionStatus';

const PRESETS: readonly RangePreset[] = ['7d', '30d', '90d', '1y', 'all', 'custom'];
// Days fetched before the range so the first 7-day means are complete.
const LEAD_DAYS = 6;
const CHART_KEY = 'metrics.overview.chart.v1';
const CHARTS: readonly OverviewChart[] = ['mood', 'sleep', 'productivity', 'activity', 'rhr', 'hrv'];

function storedChart(): OverviewChart {
  const v = sessionStorage.getItem(CHART_KEY);
  return CHARTS.includes(v as OverviewChart) ? (v as OverviewChart) : 'mood';
}

const kSteps = (v: number) => (v === 0 ? '0' : `${Math.round(v / 1000)}k`);

function FitbitTag() {
  return <span className="ml-1.5 align-[2px] text-[10px] font-normal text-gray-500 border border-gray-200 rounded px-1">Fitbit</span>;
}

export function OverviewPage() {
  const { range, setRange, earliest } = useMetricsRangeState(PRESETS, '30d');
  const today = localDateKey(new Date());
  const loaded = useMetricDays(addDays(range.from, -LEAD_DAYS), range.to);
  const recent = useMetricDays(addDays(today, -59), today);
  const [chosen, setChosen] = useState<OverviewChart>(storedChart);
  const [sleepOptions, setSleepOptions] = useSleepOptions();

  const healthEnabled = loaded.healthEnabled || recent.healthEnabled;
  const chart: OverviewChart = !healthEnabled && (chosen === 'rhr' || chosen === 'hrv') ? 'mood' : chosen;
  const choose = (c: OverviewChart) => {
    setChosen(c);
    sessionStorage.setItem(CHART_KEY, c);
  };

  const lead = loaded.days.slice(0, LEAD_DAYS);
  const days = loaded.days.slice(LEAD_DAYS);
  const starts = [volatilityStart(loaded.days), volatilityStart(recent.days)].filter((d): d is string => d != null).sort();
  const volStart = starts[0] ?? null;
  const figures = recent.loading || recent.error ? null : tileFigures(recent.days);

  const body = () => {
    if (loaded.loading && !loaded.days.length) return <InlineLoading text="Gathering your days" />;
    if (loaded.error) return <p className="py-6 text-sm text-gray-600">Couldn't load your metrics. Check your connection and try again.</p>;
    switch (chart) {
      case 'mood':
        return <MoodVolatilityChart days={days} lead={lead} volStart={volStart} />;
      case 'sleep':
        return (
          <ChartCard
            title="When and how well you slept"
            details={
              <>
                Each bar runs from falling asleep to waking{sleepOptions.byQuality ? ', coloured by your sleep-quality rating' : ''}.
                {sleepOptions.naps && ' Narrow bars are naps that day.'}
                {sleepOptions.outOfBed && ' The outline below is time awake before getting up.'} Dashed: your median times. Tap a night for its values.
              </>
            }
            right={<SleepOptionsMenu value={sleepOptions} onChange={setSleepOptions} />}
            legend={<SleepLegend days={days} options={sleepOptions} info={<MetricInfoButton metric="sleep_quality" />} />}
          >
            <div className="mt-2">
              <SleepWindowsChart days={days} options={sleepOptions} height={250} />
            </div>
          </ChartCard>
        );
      case 'productivity':
        return <ProductivityChart days={days} />;
      case 'activity':
        return (
          <ChartCard
            title={
              <>
                Your activity score <MetricInfoButton metric="physical_activity" />
              </>
            }
            details="Grey dots: your daily rating. Line: 7-day average. Dashed: your average. Tap a day for its values."
          >
            <DailyTrendChart
              days={days}
              lead={lead}
              get={(d) => d.metrics?.physical_activity}
              label="Activity"
              domain={[1, 7]}
              ticks={[1, 4, 7]}
              fmtValue={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
              empty="No activity score logged in this range."
            />
            {healthEnabled && (
              <>
                <div className="mt-4 pt-3 border-t border-gray-100">
                  <h3 className="text-[15px] font-semibold text-gray-900">
                    Steps
                    <FitbitTag />
                  </h3>
                  <DailyTrendChart
                    days={days}
                    lead={lead}
                    get={(d) => d.health?.steps}
                    label="Steps"
                    kind="bars"
                    zero
                    fmt={kSteps}
                    fmtValue={(v) => Math.round(v).toLocaleString('en-GB')}
                    empty="No Fitbit steps in this range."
                  />
                </div>
                <div className="mt-4 pt-3 border-t border-gray-100">
                  <h3 className="text-[15px] font-semibold text-gray-900">
                    Time working out
                    <FitbitTag />
                  </h3>
                  <DailyTrendChart
                    days={days}
                    lead={lead}
                    get={(d) => (d.health?.exercise_minutes != null ? d.health.exercise_minutes / 60 : null)}
                    label="Worked out"
                    kind="bars"
                    zero
                    fmt={(v) => (v === 0 ? '0' : `${Number(v.toFixed(1))}h`)}
                    fmtValue={formatHours}
                    empty="No Fitbit workouts in this range."
                  />
                </div>
              </>
            )}
          </ChartCard>
        );
      case 'rhr':
        return (
          <ChartCard title="Resting heart rate" badge="Fitbit" details="Beats per minute. Grey dots: daily. Line: 7-day average. Dashed: your average.">
            <DailyTrendChart
              days={days}
              lead={lead}
              get={(d) => d.health?.resting_heart_rate}
              label="Resting HR"
              fmtValue={(v) => `${Math.round(v)} bpm`}
              height={170}
              empty="No Fitbit resting heart rate in this range."
            />
          </ChartCard>
        );
      case 'hrv':
        return (
          <ChartCard title="Heart rate variability" badge="Fitbit" details="Milliseconds. Grey dots: daily. Line: 7-day average. Dashed: your average.">
            <DailyTrendChart
              days={days}
              lead={lead}
              get={(d) => d.health?.hrv_avg_ms}
              label="HRV"
              fmtValue={(v) => `${Math.round(v)} ms`}
              height={170}
              empty="No Fitbit HRV in this range."
            />
          </ChartCard>
        );
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pt-5 pb-10 bg-white min-h-screen">
      <MetricsHeader controls={<RangeControl value={range} onChange={setRange} presets={PRESETS} earliest={earliest} />} />
      <OverviewPicker value={chart} onChange={choose} healthEnabled={healthEnabled} figures={figures} />
      <div className="mt-3.5">{body()}</div>
    </div>
  );
}
