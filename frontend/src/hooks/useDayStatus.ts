import { useCallback, useEffect, useState } from 'react';
import { journalApi } from '../api/journal';
import { metricsApi } from '../api/metrics';
import type { CalendarEntry } from '../types/journal';
import type { DailyMetrics } from '../types/metrics';
import { getDateRange, getPreviousDay } from '../utils/dateFormatting';

// Enough history for "of 7" counts and most streaks; longer streaks show as "30+".
export const STATUS_HISTORY_DAYS = 31;

export interface DayStatusData {
  calendar: CalendarEntry[];
  yesterdayMetrics: DailyMetrics | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

/** Calendar flags for the last month and yesterday's metrics, for the Today shelf and check-ins. */
export function useDayStatus(date: string): DayStatusData {
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [yesterdayMetrics, setYesterdayMetrics] = useState<DailyMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const yesterday = getPreviousDay(date);
    const { start } = getDateRange(date, STATUS_HISTORY_DAYS);
    try {
      const [days, summary] = await Promise.all([
        journalApi.getCalendarRange(start, date),
        metricsApi.getSummary(yesterday, yesterday),
      ]);
      setCalendar(days);
      setYesterdayMetrics(summary.data.find((d) => d.date === yesterday) ?? null);
    } catch (error) {
      console.warn('Day status unavailable:', error);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  return { calendar, yesterdayMetrics, loading, refresh: load };
}
