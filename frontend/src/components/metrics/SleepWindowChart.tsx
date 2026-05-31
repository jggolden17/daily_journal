// frontend/src/components/metrics/SleepWindowChart.tsx
import { useState, useRef, useEffect } from 'react';
import type { DailyMetrics } from '../../types/metrics';
import { generateDateRange, calculateLabelFrequency, formatDateLabel } from '../../utils/chartUtils';
import { useChartDimensions } from '../../hooks/useChartDimensions';

type ChartSelection = keyof DailyMetrics | 'sleep_windows';

interface ChartOption {
  key: ChartSelection;
  label: string;
  color?: string;
  type: 'metric' | 'sleep';
}

interface SleepWindowChartProps {
  data: DailyMetrics[];
  fromDate: string;
  toDate: string;
  chartOptions?: ChartOption[];
  onChartChange?: (chartKey: ChartSelection) => void;
}

// Convert ISO datetime string to "shifted" hours in [0, 24),
// where 0 corresponds to 18:00.
function timeToShiftedHours(
  isoString: string | null | undefined,
): number | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  const hours = date.getHours() + date.getMinutes() / 60;
  const shifted = (hours - 18 + 24) % 24;
  return shifted;
}

function calculateSleepDuration(
  asleepBy: string | null | undefined,
  awokeAt: string | null | undefined,
): number | null {
  if (!asleepBy || !awokeAt) return null;

  const asleep = new Date(asleepBy);
  const awoke = new Date(awokeAt);

  if (awoke < asleep) {
    awoke.setDate(awoke.getDate() + 1);
  }

  const diffMs = awoke.getTime() - asleep.getTime();
  return diffMs / (1000 * 60 * 60);
}

function calculateInBedDuration(
  awokeAt: string | null | undefined,
  outOfBedAt: string | null | undefined,
): number | null {
  if (!awokeAt || !outOfBedAt) return null;

  const awoke = new Date(awokeAt);
  const outOfBed = new Date(outOfBedAt);

  const diffMs = outOfBed.getTime() - awoke.getTime();
  return diffMs / (1000 * 60 * 60);
}

interface NapWindow {
  start: number;
  end: number;
}

interface SleepWindowData {
  date: string;
  sleepStart: number | null;
  sleepEnd: number | null;
  inBedStart: number | null;
  inBedEnd: number | null;
  napWindows: NapWindow[];
}

export function SleepWindowChart({
  data,
  fromDate,
  toDate,
  chartOptions,
  onChartChange,
}: SleepWindowChartProps) {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { isMobile, fontSize } = useChartDimensions();

  const largerFontSize: number = isMobile ? fontSize * 1.7 : fontSize;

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

  const handleChartSelect = (key: ChartSelection) => {
    if (onChartChange) {
      onChartChange(key);
      setIsDropdownOpen(false);
    }
  };

  const allDates = generateDateRange(fromDate, toDate);
  const numDays = allDates.length || 1;

  const dataMap = new Map<string, DailyMetrics>();
  data.forEach((d) => dataMap.set(d.date, d));

  const chartData: SleepWindowData[] = allDates.map((date) => {
    const metrics = dataMap.get(date);

    const asleepBy = metrics?.asleep_by;
    const awokeAt = metrics?.awoke_at;
    const outOfBedAt = metrics?.out_of_bed_at;

    const sleepStart = timeToShiftedHours(asleepBy);
    const sleepDuration = calculateSleepDuration(asleepBy, awokeAt);
    const sleepEnd =
      sleepStart !== null && sleepDuration !== null
        ? Math.min(sleepStart + sleepDuration, 24)
        : null;

    const inBedStart = timeToShiftedHours(awokeAt);
    const inBedDuration = calculateInBedDuration(awokeAt, outOfBedAt);
    const inBedEnd =
      inBedStart !== null && inBedDuration !== null
        ? Math.min(inBedStart + inBedDuration, 24)
        : null;

    const napWindows: NapWindow[] = (metrics?.naps ?? [])
      .map((nap) => {
        const start = timeToShiftedHours(nap.asleep_at);
        const duration = calculateSleepDuration(nap.asleep_at, nap.awoke_at);
        if (start === null || duration === null) return null;
        const end = Math.min(start + duration, 24);
        return { start, end };
      })
      .filter((w): w is NapWindow => w !== null);

    return {
      date,
      sleepStart,
      sleepEnd,
      inBedStart,
      inBedEnd,
      napWindows,
    };
  });

  // Chart dimensions and margins
  const yAxisWidth = 60; // Approximate width for Y-axis labels
  const leftMargin = 10;
  const rightMargin = 12;
  const topMargin = 4;
  const bottomMargin = isMobile ? 75 : 24;

  // Calculate total width
  const baseWidth = 1000;
  const effectiveLeftMargin = leftMargin + yAxisWidth;
  const innerWidth = baseWidth - effectiveLeftMargin - rightMargin;
  
  // Use larger height for better vertical space utilization
  // On mobile, use much more vertical space since it's the main content
  const innerHeight = isMobile ? 1000 : 500;

  const totalWidth = baseWidth;
  const totalHeight = topMargin + innerHeight + bottomMargin;
  
  // Calculate actual container height - match useChartDimensions
  const containerHeight = isMobile ? 400 : 500;

  const slotWidth = innerWidth / numDays;
  // Make bars occupy more of each slot so they look less skinny
  const columnWidth = slotWidth * 0.85;
  const columnOffset = slotWidth * 0.5;

  const hourToY = (shiftedHours: number) =>
    topMargin + (shiftedHours / 24) * innerHeight;

  const shiftedToLabel = (shiftedHours: number) => {
    const rawHour = (18 + shiftedHours) % 24;
    const h = Math.round(rawHour);
    const padded = h.toString().padStart(2, '0');
    return `${padded}:00`;
  };

  const timeTicks = [0, 6, 12, 18, 24];

  const labelEvery = calculateLabelFrequency(numDays);

  if (chartData.length === 0) {
    return (
      <div className="w-full">
        <h3 className="text-lg font-semibold mb-2">Sleep Windows</h3>
        <div className="text-sm text-gray-500">No sleep data in this range.</div>
      </div>
    );
  }

  return (
    <div className="w-full">
      {chartOptions && onChartChange ? (
        <div className="relative inline-block mb-2" ref={dropdownRef}>
          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="text-lg font-semibold hover:text-gray-700 transition-colors flex items-center gap-2"
          >
            Sleep Windows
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
                    option.key === 'sleep_windows' ? 'bg-gray-100 font-medium' : ''
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <h3 className="text-lg font-semibold mb-2">Sleep Windows</h3>
      )}
      <div className="w-full" style={{ height: containerHeight }}>
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${totalWidth} ${totalHeight}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {/* Y-axis */}
          <line
            x1={effectiveLeftMargin}
            y1={topMargin}
            x2={effectiveLeftMargin}
            y2={topMargin + innerHeight}
            stroke="#e5e7eb"
            strokeWidth={1}
          />

          {/* Time ticks and horizontal grid */}
          {timeTicks.map((t) => {
            const y = hourToY(t);
            return (
              <g key={t}>
                <line
                  x1={effectiveLeftMargin}
                  y1={y}
                  x2={effectiveLeftMargin + innerWidth}
                  y2={y}
                  stroke="#f3f4f6"
                  strokeWidth={1}
                />
                <line
                  x1={effectiveLeftMargin - 3}
                  y1={y}
                  x2={effectiveLeftMargin}
                  y2={y}
                  stroke="#e5e7eb"
                  strokeWidth={1}
                />
                <text
                  x={effectiveLeftMargin - 6}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  style={{ fontSize: largerFontSize }}
                  className="fill-gray-700"
                >
                  {shiftedToLabel(t)}
                </text>
              </g>
            );
          })}

          {/* Columns per date (including blanks) */}
          {chartData.map((item, index) => {
            const xCenter =
              effectiveLeftMargin + index * slotWidth + columnOffset;
            const sleepWidth = columnWidth;
            const inBedWidth = columnWidth;

            const dateLabel = formatDateLabel(item.date);

            return (
              <g key={item.date}>
                {index % labelEvery === 0 && (
                  <text
                    x={xCenter}
                    y={topMargin + innerHeight + (isMobile ? 28 : 16)}
                    textAnchor={isMobile ? 'end' : 'middle'}
                    style={{ fontSize: largerFontSize }}
                    className="fill-gray-700"
                    transform={isMobile ? `rotate(-45 ${xCenter} ${topMargin + innerHeight + 28})` : undefined}
                  >
                    {dateLabel}
                  </text>
                )}

                {item.sleepStart !== null && item.sleepEnd !== null && (
                  <rect
                    x={xCenter - sleepWidth / 2}
                    y={hourToY(item.sleepStart)}
                    width={sleepWidth}
                    height={Math.max(
                      hourToY(item.sleepEnd) - hourToY(item.sleepStart),
                      2,
                    )}
                    fill="#4a5568"
                    opacity={hoveredDate === item.date ? 1 : 0.85}
                    onMouseEnter={() => setHoveredDate(item.date)}
                    onMouseLeave={() => setHoveredDate(null)}
                    style={{ cursor: 'pointer' }}
                  />
                )}

                {item.napWindows.map((nap, napIdx) => (
                  <rect
                    key={`${item.date}-nap-${napIdx}`}
                    x={xCenter - sleepWidth / 2}
                    y={hourToY(nap.start)}
                    width={sleepWidth}
                    height={Math.max(
                      hourToY(nap.end) - hourToY(nap.start),
                      2,
                    )}
                    fill="#4a5568"
                    opacity={hoveredDate === item.date ? 1 : 0.85}
                    onMouseEnter={() => setHoveredDate(item.date)}
                    onMouseLeave={() => setHoveredDate(null)}
                    style={{ cursor: 'pointer' }}
                  />
                ))}

                {item.inBedStart !== null && item.inBedEnd !== null && (
                  <rect
                    x={xCenter - inBedWidth / 2}
                    y={hourToY(item.inBedStart)}
                    width={inBedWidth}
                    height={Math.max(
                      hourToY(item.inBedEnd) - hourToY(item.inBedStart),
                      2,
                    )}
                    fill="#718096"
                    opacity={hoveredDate === item.date ? 0.85 : 0.65}
                    onMouseEnter={() => setHoveredDate(item.date)}
                    onMouseLeave={() => setHoveredDate(null)}
                    style={{ cursor: 'pointer' }}
                  />
                )}
              </g>
            );
          })}

          {/* Legend */}
          <g
            transform={`translate(${effectiveLeftMargin + innerWidth - 140}, ${
              topMargin + 10
            })`}
          >
            <rect x={0} y={-10} width={10} height={10} fill="#4a5568" opacity={0.85} />
            <text
              x={16}
              y={0}
              style={{ fontSize: largerFontSize }}
              className="fill-gray-700"
            >
              Asleep
            </text>
            <rect x={70} y={-10} width={10} height={10} fill="#718096" opacity={0.65} />
            <text
              x={86}
              y={0}
              style={{ fontSize: largerFontSize }}
              className="fill-gray-700"
            >
              In Bed
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}