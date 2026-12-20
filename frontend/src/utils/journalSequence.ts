// The order the header arrows walk through: days, with each week's reflection after its Sunday and
// each month's reflection after the week holding the month's last day (the calendar's order).
import { addDays, getMonthStartEnd } from './reflectionDates';

export type WeekStop = { kind: 'week'; startDate: string; endDate: string };
export type MonthStop = { kind: 'month'; startDate: string; endDate: string };
export type Stop = { kind: 'day'; date: string } | WeekStop | MonthStop;

function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

/** The Monday on or before `date`. */
export function mondayOf(date: string): string {
  const day = weekday(date);
  return addDays(date, day === 0 ? -6 : 1 - day);
}

/** The week (Mon-Sun) stop containing `date`. */
export function weekStop(date: string): WeekStop {
  const start = mondayOf(date);
  return { kind: 'week', startDate: start, endDate: addDays(start, 6) };
}

/** The month stop containing `date`. */
export function monthStop(date: string): MonthStop {
  const [y, m] = date.split('-').map(Number);
  const { start, end } = getMonthStartEnd(y, m - 1);
  return { kind: 'month', startDate: start, endDate: end };
}

// The last day of a month inside the week starting `monday`, if there is one.
function monthEndInWeek(monday: string): string | null {
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(monday, i);
    if (addDays(day, 1).endsWith('-01')) return day;
  }
  return null;
}

/** The stop after `stop`. */
export function nextStop(stop: Stop): Stop {
  switch (stop.kind) {
    case 'day':
      return weekday(stop.date) === 0 ? weekStop(stop.date) : { kind: 'day', date: addDays(stop.date, 1) };
    case 'week': {
      const monthEnd = monthEndInWeek(stop.startDate);
      return monthEnd ? monthStop(monthEnd) : { kind: 'day', date: addDays(stop.endDate, 1) };
    }
    case 'month':
      return { kind: 'day', date: addDays(mondayOf(stop.endDate), 7) };
  }
}

/** The stop before `stop`. */
export function previousStop(stop: Stop): Stop {
  switch (stop.kind) {
    case 'day': {
      if (weekday(stop.date) !== 1) return { kind: 'day', date: addDays(stop.date, -1) };
      const lastMonday = addDays(stop.date, -7);
      const monthEnd = monthEndInWeek(lastMonday);
      return monthEnd ? monthStop(monthEnd) : weekStop(lastMonday);
    }
    case 'week':
      return { kind: 'day', date: stop.endDate };
    case 'month':
      return weekStop(stop.endDate);
  }
}

/** The route of a stop: `/day/2026-12-20`, `/week/2026-12-14`, `/month/2026-12`. */
export function stopPath(stop: Stop): string {
  if (stop.kind === 'day') return `/day/${stop.date}`;
  if (stop.kind === 'week') return `/week/${stop.startDate}`;
  return `/month/${stop.startDate.slice(0, 7)}`;
}
