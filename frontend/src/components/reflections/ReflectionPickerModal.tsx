import { useEffect, useMemo, useRef, useState } from 'react';
import { useReflectionAvailability } from '../../hooks/useReflections';
import type { ReflectionType } from '../../types/reflections';
import {
  formatMonthLabel,
  formatWeekLabel,
  getMonthStartEnd,
  getWeeksStartingInMonth,
} from '../../utils/reflectionDates';

interface ReflectionPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (type: ReflectionType, startDate: string, endDate: string) => void;
}

function getYearRange(year: number) {
  return {
    start: `${year}-01-01`,
    end: `${year}-12-31`,
  };
}

export function ReflectionPickerModal({ isOpen, onClose, onSelect }: ReflectionPickerModalProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  const now = new Date();
  const [reflectionType, setReflectionType] = useState<ReflectionType>('weekly');
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [weekIndex, setWeekIndex] = useState(0);

  const yearRange = useMemo(() => getYearRange(year), [year]);
  const weeklyAvailability = useReflectionAvailability(
    'weekly',
    yearRange.start,
    yearRange.end
  );
  const monthlyAvailability = useReflectionAvailability(
    'monthly',
    yearRange.start,
    yearRange.end
  );

  const weeks = useMemo(
    () => getWeeksStartingInMonth(year, monthIndex),
    [year, monthIndex]
  );

  useEffect(() => {
    if (weekIndex >= weeks.length) {
      setWeekIndex(0);
    }
  }, [weeks, weekIndex]);

  const selectedPeriod = useMemo(() => {
    if (reflectionType === 'weekly') {
      const week = weeks[weekIndex];
      if (!week) {
        return null;
      }
      return week;
    }
    return getMonthStartEnd(year, monthIndex);
  }, [reflectionType, weeks, weekIndex, year, monthIndex]);

  const weeklyStartSet = useMemo(() => {
    const set = new Set(
      weeklyAvailability.availability?.periods.map((p) => p.startDate) ?? []
    );
    return set;
  }, [weeklyAvailability.availability]);

  const monthlyStartSet = useMemo(() => {
    const set = new Set(
      monthlyAvailability.availability?.periods.map((p) => p.startDate) ?? []
    );
    return set;
  }, [monthlyAvailability.availability]);

  const hasExisting = useMemo(() => {
    if (!selectedPeriod) return false;
    return reflectionType === 'weekly'
      ? weeklyStartSet.has(selectedPeriod.start)
      : monthlyStartSet.has(selectedPeriod.start);
  }, [selectedPeriod, reflectionType, weeklyStartSet, monthlyStartSet]);

  useEffect(() => {
    if (!isOpen) return;
    // Reset to current date only when modal opens; compute inside effect so we don't depend on `now` (which would re-run on every render).
    const current = new Date();
    setReflectionType('weekly');
    setYear(current.getFullYear());
    setMonthIndex(current.getMonth());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const years = Array.from({ length: 11 }, (_, idx) => now.getFullYear() - 5 + idx);
  const months = Array.from({ length: 12 }, (_, idx) => ({
    value: idx,
    label: formatMonthLabel(year, idx),
  }));

  return (
    <>
      <div className="fixed inset-0 bg-black bg-opacity-25 z-40" />
      <div
        ref={popupRef}
        className="fixed z-50 bg-white rounded-lg shadow-lg w-full max-w-md p-6 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-gray-900">Add reflection</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="flex gap-2 mb-5">
          {(['weekly', 'monthly'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setReflectionType(type)}
              className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
                reflectionType === type
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {type === 'weekly' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Year</label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {years.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Month</label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2"
              value={monthIndex}
              onChange={(e) => setMonthIndex(Number(e.target.value))}
            >
              {months.map((month) => (
                <option key={month.value} value={month.value}>
                  {month.label}
                </option>
              ))}
            </select>
          </div>

          {reflectionType === 'weekly' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Week</label>
              <select
                className="w-full border border-gray-300 rounded-md px-3 py-2"
                value={weekIndex}
                onChange={(e) => setWeekIndex(Number(e.target.value))}
              >
                {weeks.map((week, index) => (
                  <option key={week.start} value={index}>
                    {formatWeekLabel(week.start, week.end)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <button
          type="button"
          className="mt-6 w-full py-2 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors"
          onClick={() => {
            if (!selectedPeriod) {
              return;
            }
            onSelect(reflectionType, selectedPeriod.start, selectedPeriod.end);
            onClose();
          }}
        >
          {hasExisting ? 'Edit reflection' : 'Create reflection'}
        </button>
      </div>
    </>
  );
}
