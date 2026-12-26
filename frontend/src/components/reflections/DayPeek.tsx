import { useEffect, useState } from 'react';
import { journalApi } from '../../api/journal';
import type { JournalEntry } from '../../types/journal';
import type { DailyMetrics } from '../../types/metrics';
import { awakeHours } from '../../utils/awakePeriods';
import { clockIn, zoneOf } from '../../utils/dayZone';
import { InlineLoading } from '../loading/TreeLoader';
import { ReadOnlyMarkdown } from './ReviewParts';

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function sleepLabel(m: DailyMetrics): string | null {
  if (!m.asleep_by || !m.awoke_at) return null;
  const inWindow = (new Date(m.awoke_at).getTime() - new Date(m.asleep_by).getTime()) / 60_000;
  const minutes = Math.round(inWindow - awakeHours(m.awake_periods, m.asleep_by, m.awoke_at) * 60);
  const at = (iso: string) => clockIn(iso, zoneOf(m))?.time;
  if (!(minutes > 0 && minutes < 24 * 60)) return null;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')} · ${at(m.asleep_by)}–${at(m.awoke_at)}`;
}

function chips(m: DailyMetrics | undefined): Array<[string, string]> {
  if (!m) return [];
  const out: Array<[string, string]> = [];
  const add = (label: string, v: number | null | undefined) => v != null && out.push([label, String(v)]);
  add('Mood', m.overall_mood);
  add('Volatility', m.mood_volatility);
  const sleep = sleepLabel(m);
  if (sleep) out.push(['Sleep', sleep]);
  add('Sleep quality', m.sleep_quality);
  add('Activity', m.physical_activity);
  add('Paid', m.paid_productivity);
  add('Personal', m.personal_productivity);
  return out;
}

interface DayPeekProps {
  date: string;
  metrics?: DailyMetrics;
}

/** A day read back inside a reflection: its ratings, then each entry with its time. Read-only. */
export function DayPeek({ date, metrics }: DayPeekProps) {
  const [entries, setEntries] = useState<JournalEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    journalApi
      .getByDate(date)
      .then((list) => !cancelled && setEntries([...list].sort((a, b) => (a.writtenAt < b.writtenAt ? -1 : 1))))
      .catch((error) => {
        console.error('Failed to load day:', error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  const rated = chips(metrics);
  return (
    <div className="px-3.5 py-3">
      {rated.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {rated.map(([label, value]) => (
            <span key={label} className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2 py-0.5 text-xs text-gray-700">
              {label} <b className="font-semibold tabular-nums">{value}</b>
            </span>
          ))}
        </div>
      )}
      {failed ? (
        <p className="py-2 text-sm text-gray-500">Couldn't load this day. Open it to try again.</p>
      ) : entries === null ? (
        <InlineLoading text="Opening the day" />
      ) : entries.length === 0 ? (
        <p className="py-2 text-sm text-gray-400">Nothing written.</p>
      ) : (
        <div className="divide-y divide-gray-100">
          {entries.map((e) => (
            <div key={e.id} className="py-2.5">
              <div className="text-xs text-gray-400 tabular-nums mb-0.5">{clock(e.writtenAt)}</div>
              <ReadOnlyMarkdown content={e.content} small />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
