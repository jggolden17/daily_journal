// Which reflections are due now, and links to them. Shared by the Today shelf, the + button,
// the calendar and the reflections pages.
//
// Rules (decision, Dec 2026): a weekly reflection (Mon-Sun) is due from its Sunday until the
// following Sunday; after that it counts as missed (still writable late). A monthly reflection is
// due from the month's last day until the 7th of the next month.
import { useEffect, useState } from 'react';
import { reflectionsApi } from '../api/reflections';
import type { ReflectionType } from '../types/reflections';
import { getISOWeekStart, getMonthStartEnd } from './reflectionDates';

export interface ReflectionPeriod {
  type: ReflectionType;
  startDate: string;
  endDate: string;
}

export interface DueReflection extends ReflectionPeriod {
  written: boolean;
}

const MONTHLY_GRACE_DAYS = 7;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local YYYY-MM-DD for a Date. */
export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Route of a reflection's page (reading and writing are the same page). */
export function reflectionPath(period: ReflectionPeriod): string {
  return `/reflections/view?type=${period.type}&start=${period.startDate}&end=${period.endDate}`;
}

/** The ISO week (Mon-Sun) containing `date`. */
export function weekPeriod(date: Date): ReflectionPeriod {
  const start = getISOWeekStart(date);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { type: 'weekly', startDate: localDateKey(start), endDate: localDateKey(end) };
}

/** The calendar month containing `date`. */
export function monthPeriod(date: Date): ReflectionPeriod {
  const { start, end } = getMonthStartEnd(date.getFullYear(), date.getMonth());
  return { type: 'monthly', startDate: start, endDate: end };
}

/** The weekly period that is due on `today`: this week on a Sunday, otherwise last week. */
export function dueWeekPeriod(today: Date): ReflectionPeriod {
  const isSunday = today.getDay() === 0;
  const ref = new Date(today);
  if (!isSunday) ref.setDate(today.getDate() - 7);
  return weekPeriod(ref);
}

/** The monthly period that is due on `today`, or null outside the window. */
export function dueMonthPeriod(today: Date): ReflectionPeriod | null {
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (tomorrow.getDate() === 1) return monthPeriod(today);
  if (today.getDate() <= MONTHLY_GRACE_DAYS) {
    const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    return monthPeriod(lastMonth);
  }
  return null;
}

async function withWritten(period: ReflectionPeriod): Promise<DueReflection> {
  const availability = await reflectionsApi.getAvailability(period.type, period.startDate, period.endDate);
  const written = availability.periods.some((p) => p.startDate === period.startDate);
  return { ...period, written };
}

export interface ReflectionStatus {
  weekly: DueReflection | null;
  monthly: DueReflection | null;
  loading: boolean;
}

/** The weekly and monthly reflections due today, and whether each is written. */
export function useReflectionStatus(today: Date = new Date()): ReflectionStatus {
  const todayKey = localDateKey(today);
  const [status, setStatus] = useState<ReflectionStatus>({ weekly: null, monthly: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    const day = new Date(`${todayKey}T12:00:00`);
    const monthly = dueMonthPeriod(day);
    Promise.all([withWritten(dueWeekPeriod(day)), monthly ? withWritten(monthly) : Promise.resolve(null)])
      .then(([w, m]) => !cancelled && setStatus({ weekly: w, monthly: m, loading: false }))
      .catch((error) => {
        console.warn('Reflection status unavailable:', error);
        if (!cancelled) setStatus({ weekly: null, monthly: null, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [todayKey]);

  return status;
}
