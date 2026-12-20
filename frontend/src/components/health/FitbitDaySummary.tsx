import { useEffect, useState } from 'react';
import { healthApi, type HealthDaily, type HealthDay } from '../../api/health';

// One quiet line of Fitbit figures for the day (G2), plus a warning when the Fitbit backup is stale or unreachable.
// Renders nothing for users without health data.

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function summaryParts(day: HealthDay): string[] {
  const parts: string[] = [];
  if (day.sleep_minutes_asleep !== null) parts.push(`${formatDuration(day.sleep_minutes_asleep)} asleep`);
  if (day.steps !== null) parts.push(`${day.steps.toLocaleString()} steps`);
  if (day.active_zone_minutes) parts.push(`${day.active_zone_minutes} active zone min`);
  if (day.exercise_sessions) {
    const minutes = day.exercise_minutes ? ` (${formatDuration(day.exercise_minutes)})` : '';
    parts.push(`${day.exercise_sessions} workout${day.exercise_sessions > 1 ? 's' : ''}${minutes}`);
  }
  if (day.resting_heart_rate !== null) parts.push(`resting HR ${day.resting_heart_rate}`);
  if (day.hrv_avg_ms !== null) parts.push(`HRV ${Math.round(day.hrv_avg_ms)} ms`);
  return parts;
}

interface FitbitDaySummaryProps {
  date: string;
}

export function FitbitDaySummary({ date }: FitbitDaySummaryProps) {
  const [health, setHealth] = useState<HealthDaily | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHealth(null);
    healthApi
      .getDaily(date, date)
      .then((result) => {
        if (!cancelled) setHealth(result);
      })
      .catch((error) => console.warn('Fitbit summary unavailable:', error));
    return () => {
      cancelled = true;
    };
  }, [date]);

  if (!health?.enabled) return null;

  const day = health.days.find((d) => d.date === date);
  const parts = day ? summaryParts(day) : [];
  const warning = !health.available
    ? 'Fitbit data unavailable right now'
    : health.sync?.is_stale
      ? 'Fitbit backup is stale: no successful sync in the last 36 hours'
      : null;

  if (parts.length === 0 && warning === null) return null;

  return (
    <div className="mb-4 text-xs text-gray-500" aria-label="Fitbit summary">
      {parts.length > 0 && (
        <p>
          <span className="font-medium text-teal-700">Fitbit</span> · {parts.join(' · ')}
        </p>
      )}
      {warning && <p className="mt-1 text-amber-700">{warning}</p>}
    </div>
  );
}
