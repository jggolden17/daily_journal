// frontend/src/pages/MetricsPage.tsx
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { MetricsChart } from '../components/metrics/MetricsChart';
import { SleepWindowChart } from '../components/metrics/SleepWindowChart';
import { DateRangeSelector } from '../components/metrics/DateRangeSelector';
import { useMetricsSummary } from '../hooks/useMetrics';
import { metricsApi } from '../api/metrics';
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

function defaultDateRange() {
  const today = new Date();
  const from = new Date(today);
  from.setDate(from.getDate() - 29);
  return {
    from: from.toISOString().split('T')[0],
    to: today.toISOString().split('T')[0],
  };
}

export function MetricsPage() {
  const [dateRange, setDateRange] = useState(defaultDateRange);
  const [earliestDate, setEarliestDate] = useState<string | null>(null);

  const [selectedChart, setSelectedChart] =
    useState<ChartSelection>('overall_mood');

  const { summary, loading } = useMetricsSummary(dateRange.from, dateRange.to);

  useEffect(() => {
    let cancelled = false;
    metricsApi
      .getEarliestDate()
      .then((date) => {
        if (!cancelled) setEarliestDate(date);
      })
      .catch((error) => {
        console.error('Failed to load earliest metrics date:', error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
      <div className="mb-6 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Metrics</h1>
        <Link
          to="/metrics/grid"
          className="px-3 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-100 transition-colors"
        >
          Edit in bulk
        </Link>
      </div>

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
