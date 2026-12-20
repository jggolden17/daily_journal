function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOrdinalSuffix(day: number): string {
  if (day > 3 && day < 21) return 'th';
  switch (day % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
}

export function getMonthStartEnd(year: number, monthIndex: number): { start: string; end: string } {
  const start = new Date(year, monthIndex, 1);
  const end = new Date(year, monthIndex + 1, 0);
  return { start: formatDateString(start), end: formatDateString(end) };
}

export function getISOWeekStart(date: Date): Date {
  const day = date.getDay(); // 0 (Sun) - 6 (Sat)
  const diff = day === 0 ? -6 : 1 - day; // Monday as start
  const start = new Date(date);
  start.setDate(date.getDate() + diff);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function getISOWeekEnd(weekStart: Date): Date {
  const end = new Date(weekStart);
  end.setDate(weekStart.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return end;
}

export function getWeeksStartingInMonth(year: number, monthIndex: number): Array<{
  start: string;
  end: string;
}> {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const firstMonday = new Date(firstOfMonth);
  while (firstMonday.getDay() !== 1) {
    firstMonday.setDate(firstMonday.getDate() + 1);
  }

  const weeks: Array<{ start: string; end: string }> = [];
  const current = new Date(firstMonday);
  while (current.getMonth() === monthIndex) {
    const weekStart = new Date(current);
    const weekEnd = getISOWeekEnd(weekStart);
    weeks.push({
      start: formatDateString(weekStart),
      end: formatDateString(weekEnd),
    });
    current.setDate(current.getDate() + 7);
  }

  return weeks;
}

export function formatMonthLabel(year: number, monthIndex: number): string {
  const date = new Date(year, monthIndex, 1);
  return date.toLocaleDateString('en-US', { month: 'long' });
}

export function formatMonthlyTitle(startDate: string): string {
  const date = parseLocalDate(startDate);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  return `${month} ${date.getFullYear()} reflection`;
}

export function formatWeekLabel(startDate: string, endDate: string): string {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  const startDay = `${start.toLocaleDateString('en-US', { weekday: 'short' })} ${start.getDate()}${getOrdinalSuffix(start.getDate())} ${start.toLocaleDateString('en-US', { month: 'short' })}`;
  const endDay = `${end.toLocaleDateString('en-US', { weekday: 'short' })} ${end.getDate()}${getOrdinalSuffix(end.getDate())} ${end.toLocaleDateString('en-US', { month: 'short' })}`;
  return `${startDay} - ${endDay}`;
}

export function formatWeeklyTitle(startDate: string, endDate: string): string {
  return formatWeekLabel(startDate, endDate);
}

export function getYearFromDate(dateStr: string): number {
  return parseLocalDate(dateStr).getFullYear();
}

export function getMonthIndexFromDate(dateStr: string): number {
  return parseLocalDate(dateStr).getMonth();
}

export function toDateKey(dateStr: string): string {
  return formatDateString(parseLocalDate(dateStr));
}

/** Add `days` to a YYYY-MM-DD date. */
export function addDays(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return formatDateString(d);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const ms = parseLocalDate(to).getTime() - parseLocalDate(from).getTime();
  return Math.round(ms / 86_400_000);
}

/** Short week range: "14–20 Dec", "30 Nov – 6 Dec"; the year is added when it isn't `currentYear`. */
export function formatShortRange(startDate: string, endDate: string, currentYear?: number): string {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  const month = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short' });
  const yearSuffix = currentYear !== undefined && end.getFullYear() !== currentYear ? ` ${end.getFullYear()}` : '';
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()}–${end.getDate()} ${month(end)}${yearSuffix}`;
  }
  return `${start.getDate()} ${month(start)} – ${end.getDate()} ${month(end)}${yearSuffix}`;
}

/** Month name for a period start: "November", or "November 2025" when not `currentYear`. */
export function formatMonthName(startDate: string, currentYear?: number): string {
  const d = parseLocalDate(startDate);
  const name = d.toLocaleDateString('en-GB', { month: 'long' });
  return currentYear !== undefined && d.getFullYear() !== currentYear ? `${name} ${d.getFullYear()}` : name;
}

/** Short weekday and day number for a date: ["Mon", "14"]. */
export function formatDayParts(dateStr: string): [string, string] {
  const d = parseLocalDate(dateStr);
  return [d.toLocaleDateString('en-GB', { weekday: 'short' }), String(d.getDate())];
}
