/**
 * Shared utilities for chart components
 */

/**
 * Generate array of all dates between from and to (inclusive)
 */
export function generateDateRange(from: string, to: string): string[] {
  const dates: string[] = [];
  const start = new Date(from);
  const end = new Date(to);

  const current = new Date(start);
  while (current <= end) {
    dates.push(current.toISOString().split('T')[0]);
    current.setDate(current.getDate() + 1);
  }

  return dates;
}

/**
 * Calculate which dates should have tick labels based on the number of days
 * to prevent label overlap
 */
export function calculateDateTicks(dates: string[]): string[] {
  const n = dates.length;
  let step = 1;
  
  // Adjust step based on date range
  if (n > 300) step = 60;      // ~1 year: every 2 months
  else if (n > 180) step = 30;  // ~6 months: every month
  else if (n > 120) step = 15;  // ~4 months: every 2 weeks
  else if (n > 60) step = 7;    // ~2-3 months: every week
  else if (n > 28) step = 4;    // ~1 month: every 4 days
  else if (n > 18) step = 3;    // ~3 weeks: every 3 days
  else if (n > 10) step = 2;    // ~2 weeks: every 2 days

  const ticks: string[] = [];
  dates.forEach((date, idx) => {
    if ((n-idx) % step === 1) {
      ticks.push(date);
    }
  });

  return ticks;
}

/**
 * Format a date string for display on chart axes
 */
export function formatDateLabel(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Calculate label frequency for date axes
 */
export function calculateLabelFrequency(numDays: number): number {
  if (numDays > 300) return 60;     // ~1 year: every 2 months
  if (numDays > 180) return 30;     // ~6 months: every month
  if (numDays > 120) return 15;     // ~4 months: every 2 weeks
  if (numDays > 60) return 7;       // ~2-3 months: every week
  if (numDays > 28) return 4;       // ~1 month: every 4 days
  if (numDays > 18) return 3;       // ~3 weeks: every 3 days
  if (numDays > 10) return 2;       // ~2 weeks: every 2 days
  return 1;
}
