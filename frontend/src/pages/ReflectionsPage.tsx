import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ReflectionPickerModal } from '../components/reflections/ReflectionPickerModal';
import { useReflectionAvailability } from '../hooks/useReflections';
import {
  formatMonthLabel,
  formatWeekLabel,
  getMonthStartEnd,
  getWeeksStartingInMonth,
  getYearFromDate,
  getMonthIndexFromDate,
} from '../utils/reflectionDates';
import type { ReflectionAvailabilityPeriod } from '../types/reflections';

const RANGE_START = '1970-01-01';
const RANGE_END = '2100-12-31';

function toMonthKey(year: number, monthIndex: number) {
  return `${year}-${monthIndex}`;
}

export function ReflectionsPage() {
  const navigate = useNavigate();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [expandedYears, setExpandedYears] = useState<Set<number>>(new Set());
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  const { availability: weeklyAvailability, loading: weeklyLoading } =
    useReflectionAvailability('weekly', RANGE_START, RANGE_END);
  const { availability: monthlyAvailability, loading: monthlyLoading } =
    useReflectionAvailability('monthly', RANGE_START, RANGE_END);

  const weeklyPeriods = useMemo(() => weeklyAvailability?.periods ?? [], [weeklyAvailability]);
  const monthlyPeriods = useMemo(() => monthlyAvailability?.periods ?? [], [monthlyAvailability]);

  const years = useMemo(() => {
    const yearSet = new Set<number>();
    weeklyPeriods.forEach((period) => yearSet.add(getYearFromDate(period.startDate)));
    monthlyPeriods.forEach((period) => yearSet.add(getYearFromDate(period.startDate)));
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [weeklyPeriods, monthlyPeriods]);

  const weeklyByStart = useMemo(() => {
    const map = new Map<string, ReflectionAvailabilityPeriod>();
    weeklyPeriods.forEach((period) => map.set(period.startDate, period));
    return map;
  }, [weeklyPeriods]);

  const monthlyByStart = useMemo(() => {
    const map = new Map<string, ReflectionAvailabilityPeriod>();
    monthlyPeriods.forEach((period) => map.set(period.startDate, period));
    return map;
  }, [monthlyPeriods]);

  const hasMonthReflections = (year: number, monthIndex: number) => {
    return (
      Array.from(weeklyByStart.keys()).some((start) => {
        return (
          getYearFromDate(start) === year &&
          getMonthIndexFromDate(start) === monthIndex
        );
      }) ||
      Array.from(monthlyByStart.keys()).some((start) => {
        return (
          getYearFromDate(start) === year &&
          getMonthIndexFromDate(start) === monthIndex
        );
      })
    );
  };

  const toggleYear = (year: number) => {
    setExpandedYears((prev) => {
      const next = new Set(prev);
      if (next.has(year)) {
        next.delete(year);
      } else {
        next.add(year);
      }
      return next;
    });
  };

  const toggleMonth = (year: number, monthIndex: number) => {
    const key = toMonthKey(year, monthIndex);
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleNavigate = (type: 'weekly' | 'monthly', start: string, end: string) => {
    navigate(`/reflections/view?type=${type}&start=${start}&end=${end}`);
  };

  return (
    <div className="w-full h-full bg-white">
      <div className="w-full max-w-3xl mx-auto px-4 pt-5 pb-12">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-semibold text-gray-900">Reflections</h1>
          <button
            type="button"
            onClick={() => setIsPickerOpen(true)}
            className="px-4 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            Add reflection
          </button>
        </div>

        {(weeklyLoading || monthlyLoading) && (
          <div className="text-sm text-gray-500">Loading reflections...</div>
        )}

        {!weeklyLoading && !monthlyLoading && years.length === 0 && (
          <div className="text-sm text-gray-500">No reflections yet.</div>
        )}

        <div className="space-y-4">
          {years.map((year) => {
            const isYearExpanded = expandedYears.has(year);
            return (
              <div key={year} className="space-y-2">
                <button
                  type="button"
                  onClick={() => toggleYear(year)}
                  className="text-left text-lg font-medium text-gray-900 hover:text-blue-600 transition-colors"
                >
                  {year}
                </button>

                {isYearExpanded && (
                  <div className="pl-4 space-y-2">
                    {Array.from({ length: 12 }, (_, monthIndex) => {
                      const monthHasData = hasMonthReflections(year, monthIndex);
                      const monthKey = toMonthKey(year, monthIndex);
                      const isMonthExpanded = expandedMonths.has(monthKey);
                      return (
                        <div key={monthKey} className="space-y-2">
                          <button
                            type="button"
                            onClick={() => monthHasData && toggleMonth(year, monthIndex)}
                            className={`text-left text-sm font-medium transition-colors ${
                              monthHasData
                                ? 'text-gray-800 hover:text-blue-600'
                                : 'text-gray-400 cursor-not-allowed'
                            }`}
                          >
                            {formatMonthLabel(year, monthIndex)}
                          </button>

                          {isMonthExpanded && (
                            <div className="pl-4 space-y-1">
                              {(() => {
                                const monthRange = getMonthStartEnd(year, monthIndex);
                                const monthlyReflection = monthlyByStart.get(monthRange.start);
                                return monthlyReflection ? (
                                  <button
                                    type="button"
                                    className="text-left text-sm text-gray-700 hover:text-blue-600"
                                    onClick={() =>
                                      handleNavigate(
                                        'monthly',
                                        monthlyReflection.startDate,
                                        monthlyReflection.endDate
                                      )
                                    }
                                  >
                                    Monthly reflection
                                  </button>
                                ) : null;
                              })()}

                              {getWeeksStartingInMonth(year, monthIndex).map((week) => {
                                const weeklyReflection = weeklyByStart.get(week.start);
                                const hasWeekly = Boolean(weeklyReflection);
                                return (
                                  <button
                                    key={week.start}
                                    type="button"
                                    onClick={() =>
                                      hasWeekly &&
                                      handleNavigate(
                                        'weekly',
                                        weeklyReflection?.startDate || week.start,
                                        weeklyReflection?.endDate || week.end
                                      )
                                    }
                                    className={`text-left text-sm transition-colors ${
                                      hasWeekly
                                        ? 'text-gray-700 hover:text-blue-600'
                                        : 'text-gray-400 cursor-not-allowed'
                                    }`}
                                  >
                                    {formatWeekLabel(week.start, week.end)}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <ReflectionPickerModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelect={(type, startDate, endDate) => {
          handleNavigate(type, startDate, endDate);
        }}
      />
    </div>
  );
}
