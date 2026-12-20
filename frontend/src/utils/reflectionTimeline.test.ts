import { describe, expect, it } from 'vitest';
import {
  agoLabel,
  buildTimeline,
  missingPeriods,
  monthsBetween,
  pickLookBack,
  satisfactionStrip,
  weeksBetween,
  type WrittenReflection,
} from './reflectionTimeline';

const day = (s: string) => new Date(`${s}T12:00:00`);

const week = (start: string, end: string, content = '## What went well\n\nInvented line.', satisfaction: number | null = 5): WrittenReflection => ({
  type: 'weekly',
  startDate: start,
  endDate: end,
  content,
  satisfaction,
});

const month = (start: string, end: string, content = 'Invented month.'): WrittenReflection => ({
  type: 'monthly',
  startDate: start,
  endDate: end,
  content,
  satisfaction: null,
});

describe('weeksBetween / monthsBetween', () => {
  it('lists whole weeks ending before the cut-off', () => {
    expect(weeksBetween('2026-11-30', '2026-12-14').map((w) => w.startDate)).toEqual(['2026-11-30', '2026-12-07']);
  });

  it('lists whole months ending before the cut-off, across a year end', () => {
    expect(monthsBetween('2025-11-01', '2026-02-10').map((m) => m.startDate)).toEqual([
      '2025-11-01',
      '2025-12-01',
      '2026-01-01',
    ]);
  });
});

describe('missingPeriods', () => {
  // Wednesday 16 Dec 2026: the due week is 7-13 Dec; the monthly window for November has closed.
  const today = day('2026-12-16');

  it('finds unwritten weeks between the first reflection and the due week', () => {
    const written = [week('2026-11-16', '2026-11-22'), week('2026-12-07', '2026-12-13')];
    const missing = missingPeriods(written, today).filter((p) => p.type === 'weekly');
    expect(missing.map((p) => p.startDate)).toEqual(['2026-11-23', '2026-11-30']);
  });

  it('never counts the due week or weeks before the first reflection', () => {
    const missing = missingPeriods([week('2026-11-30', '2026-12-06')], today);
    expect(missing).toEqual([]);
  });

  it('finds unwritten months past their window, but not the month due', () => {
    const written = [month('2026-09-01', '2026-09-30')];
    expect(missingPeriods(written, today).map((p) => p.startDate)).toEqual(['2026-10-01', '2026-11-01']);
    // 3 Dec: November is still due, so only October is missing.
    expect(missingPeriods(written, day('2026-12-03')).map((p) => p.startDate)).toEqual(['2026-10-01']);
  });

  it('is empty with no reflections at all', () => {
    expect(missingPeriods([], today)).toEqual([]);
  });
});

describe('buildTimeline', () => {
  it('puts the due periods first and orders rows newest first, months before same-day weeks', () => {
    // Monday 30 Nov 2026: week 23-29 Nov due, November due (window to 7 Dec).
    const written = [week('2026-11-16', '2026-11-22'), month('2026-10-01', '2026-10-31'), week('2026-10-26', '2026-11-01')];
    const t = buildTimeline(written, day('2026-11-30'));
    expect(t.due.map((d) => `${d.type}:${d.startDate}:${d.written}`)).toEqual([
      'monthly:2026-11-01:false',
      'weekly:2026-11-23:false',
    ]);
    expect(t.items.map((i) => `${i.kind}:${i.type}:${i.startDate}`)).toEqual([
      'written:weekly:2026-11-16',
      'missing:weekly:2026-11-09',
      'missing:weekly:2026-11-02',
      'written:weekly:2026-10-26',
      'written:monthly:2026-10-01',
    ]);
  });

  it('shows a written due period as a row and marks it written', () => {
    const t = buildTimeline([week('2026-12-07', '2026-12-13')], day('2026-12-16'));
    expect(t.due[0]).toMatchObject({ startDate: '2026-12-07', written: true });
    expect(t.items[0]).toMatchObject({ kind: 'written', firstLine: 'Invented line.', satisfaction: 5 });
  });
});

describe('pickLookBack', () => {
  const today = day('2026-12-20');
  const yearAgo = week('2025-12-15', '2025-12-21', 'Year-old line.');
  const monthAgo = week('2026-11-16', '2026-11-22', 'Recent line.');
  const recent = week('2026-12-07', '2026-12-13', 'Too recent.');

  it('prefers about a year ago', () => {
    expect(pickLookBack([recent, monthAgo, yearAgo], today, 0.9)).toMatchObject({ label: 'A year ago', firstLine: 'Year-old line.' });
  });

  it('falls back to about four weeks ago, never the last three weeks', () => {
    expect(pickLookBack([recent, monthAgo], today, 0)).toMatchObject({ label: '4 weeks ago', firstLine: 'Recent line.' });
    expect(pickLookBack([recent], today, 0)).toBeNull();
  });

  it('varies with the draw among candidates and skips empty reflections', () => {
    const a = week('2026-11-09', '2026-11-15', 'A.');
    const b = week('2026-11-16', '2026-11-22', 'B.');
    const empty = week('2026-11-02', '2026-11-08', '## What went well\n');
    expect(pickLookBack([a, b, empty], today, 0)?.firstLine).toBe('A.');
    expect(pickLookBack([a, b, empty], today, 0.99)?.firstLine).toBe('B.');
  });

  it('labels older periods in months or years', () => {
    expect(agoLabel(90)).toBe('3 months ago');
    expect(agoLabel(800)).toBe('2 years ago');
  });
});

describe('satisfactionStrip', () => {
  it('gives 12 weeks ending at the due week, oldest first', () => {
    const strip = satisfactionStrip(new Map([['2026-12-14', 6]]), new Set(['2026-12-14']), day('2026-12-20'));
    expect(strip).toHaveLength(12);
    expect(strip[11]).toMatchObject({ startDate: '2026-12-14', satisfaction: 6, written: true });
    expect(strip[0]).toMatchObject({ startDate: '2026-09-28', satisfaction: null, written: false });
  });
});
