// frontend/src/pages/MetricsPage.tsx
import { useState, useMemo } from 'react';
import { MetricsChart } from '../components/metrics/MetricsChart';
import { SleepWindowChart } from '../components/metrics/SleepWindowChart';
import { DateRangeSelector } from '../components/metrics/DateRangeSelector';
import { useMetricsSummary } from '../hooks/useMetrics';
import type { DailyMetrics } from '../types/metrics';

type ChartSelection = keyof DailyMetrics | 'sleep_windows';

type ChartOption = {
  key: ChartSelection;
  label: string;
  color?: string;
  type: 'metric' | 'sleep';
};

const CHART_OPTIONS: ChartOption[] = [
  { key: 'overall_mood', label: 'Overall Mood', color: '#ff7300', type: 'metric' },
  { key: 'sleep_quality', label: 'Sleep Quality', color: '#8884d8', type: 'metric' },
  { key: 'physical_activity', label: 'Physical Activity', color: '#82ca9d', type: 'metric' },
  { key: 'paid_productivity', label: 'Paid Productivity', color: '#ffc658', type: 'metric' },
  { key: 'personal_productivity', label: 'Personal Productivity', color: '#00ff00', type: 'metric' },
  { key: 'sleep_windows', label: 'Sleep Windows', type: 'sleep' },
];

export function MetricsPage() {
  const [dateRange, setDateRange] = useState({
    from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0],
    to: new Date().toISOString().split('T')[0],
  });

  const [selectedChart, setSelectedChart] =
    useState<ChartSelection>('overall_mood');

  const { summary, loading } = useMetricsSummary(dateRange.from, dateRange.to);

  // Calculate earliest date from data
  const earliestDate = useMemo(() => {
    if (!summary || !summary.data.length) return null;
    return summary.data.reduce((earliest, metric) => {
      return !earliest || metric.date < earliest ? metric.date : earliest;
    }, summary.data[0].date);
  }, [summary]);

  const handleDateRangeChange = (from: string, to: string) => {
    setDateRange({ from, to });
  };

  if (loading) {
    return <div className="text-center p-8">Loading metrics...</div>;
  }

  const selectedChartOption =
    CHART_OPTIONS.find((opt) => opt.key === selectedChart) ||
    CHART_OPTIONS[0];

  const isSleepChart = selectedChart === 'sleep_windows';

  return (
    <div className="px-4 py-6 bg-white min-h-screen">
      <h1 className="text-2xl font-bold mb-6">Metrics</h1>

      {/* Date Range Selector */}
      <div className="mb-6">
        <DateRangeSelector
          dateRange={dateRange}
          onChange={handleDateRangeChange}
          earliestDate={earliestDate}
        />
      </div>

      {/* Single Chart Display */}
      <div className="mb-6">
        {summary && summary.data.length > 0 ? (
          isSleepChart ? (
            <SleepWindowChart
              data={summary.data}
              fromDate={dateRange.from}
              toDate={dateRange.to}
              chartOptions={CHART_OPTIONS}
              onChartChange={setSelectedChart}
            />
          ) : (
            <MetricsChart
              data={summary.data}
              metricKey={selectedChart as keyof DailyMetrics}
              label={selectedChartOption.label}
              color={selectedChartOption.color || '#8884d8'}
              fromDate={dateRange.from}
              toDate={dateRange.to}
              chartOptions={CHART_OPTIONS}
              onChartChange={setSelectedChart}
            />
          )
        ) : (
          <div className="text-center p-8 text-gray-500">
            No data available for the selected date range.
          </div>
        )}
      </div>
    </div>
  );
}