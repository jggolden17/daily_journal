// frontend/src/components/metrics/MetricsChart.tsx
import {
  ComposedChart,
  Bar,
  Line,
  Legend,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { useState, useRef, useEffect } from 'react';
import type { DailyMetrics } from '../../types/metrics';
import { generateDateRange, calculateDateTicks, formatDateLabel } from '../../utils/chartUtils';
import { useChartDimensions } from '../../hooks/useChartDimensions';

type ChartSelection = keyof DailyMetrics | 'sleep_windows';

interface ChartOption {
  key: ChartSelection;
  label: string;
  color?: string;
  type: 'metric' | 'sleep';
}

interface MetricsChartProps {
  data: DailyMetrics[];
  metricKey: keyof DailyMetrics;
  label: string;
  color?: string;
  fromDate: string;
  toDate: string;
  chartOptions: ChartOption[];
  onChartChange: (chartKey: ChartSelection) => void;
}

function isOneToSevenScale(metricKey: keyof DailyMetrics): boolean {
  return ['sleep_quality', 'physical_activity', 'overall_mood'].includes(
    metricKey as string,
  );
}

export function MetricsChart({
  data,
  metricKey,
  label,
  color = '#8884d8',
  fromDate,
  toDate,
  chartOptions,
  onChartChange,
}: MetricsChartProps) {
  const { isMobile, height, fontSize, bottomMargin } = useChartDimensions();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };

    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  const allDates = generateDateRange(fromDate, toDate);
  const dataMap = new Map<string, DailyMetrics>();
  data.forEach((d) => dataMap.set(d.date, d));

  const showMoodVolatility = metricKey === 'overall_mood';

  const chartData = allDates.map((date) => {
    const existingData = dataMap.get(date);
    const value = existingData?.[metricKey];
    const volatility = existingData?.mood_volatility;
    return {
      date,
      value: typeof value === 'number' ? value : null,
      volatility: typeof volatility === 'number' ? volatility : null,
    };
  });

  const isOneToSeven = isOneToSevenScale(metricKey);
  const xTicks = calculateDateTicks(allDates);
  const n = chartData.length;

  const handleChartSelect = (key: ChartSelection) => {
    onChartChange(key);
    setIsDropdownOpen(false);
  };

  return (
    <div className="w-full">
      <div className="relative inline-block mb-2" ref={dropdownRef}>
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="text-lg font-semibold hover:text-gray-700 transition-colors flex items-center gap-2"
        >
          {label}
          <svg
            className={`w-4 h-4 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </button>

        {isDropdownOpen && (
          <div className="absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-md shadow-lg z-10 min-w-[200px]">
            {chartOptions.map((option) => (
              <button
                key={option.key}
                onClick={() => handleChartSelect(option.key)}
                className={`w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors ${
                  option.key === metricKey ? 'bg-gray-100 font-medium' : ''
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={chartData}
            margin={{ top: 4, right: 12, left: 10, bottom: bottomMargin }}
            barCategoryGap={n > 14 ? '20%' : '30%'}
          >
            <XAxis
              dataKey="date"
              ticks={xTicks}
              tickFormatter={formatDateLabel}
              tick={{
                fontSize,
              }}
              height={isMobile ? 40 : 24}
              interval={0}
              tickLine={false}
              axisLine={{ stroke: '#e5e7eb' }}
              angle={isMobile ? -45 : 0}
              textAnchor={isMobile ? 'end' : 'middle'}
            />
            <YAxis
              domain={isOneToSeven ? [0, 7] : undefined}
              tickLine={false}
              axisLine={{ stroke: '#e5e7eb' }}
              allowDecimals={!isOneToSeven}
              tick={{ fontSize }}
            />
            <Tooltip
              labelFormatter={(value) =>
                new Date(value as string).toLocaleDateString()
              }
              formatter={(value: unknown) => {
                if (value === null || value === undefined) return 'No data';
                return typeof value === 'number' ? value : String(value);
              }}
            />
            {showMoodVolatility && <Legend />}
            <Bar dataKey="value" fill={color} name={label} />
            {showMoodVolatility && (
              <Line
                dataKey="volatility"
                name="Mood Volatility"
                stroke="#111827"
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}