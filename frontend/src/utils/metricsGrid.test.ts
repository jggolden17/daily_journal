import { describe, expect, it } from 'vitest';
import type { DailyMetrics } from '../types/metrics';
import {
  GRID_COLUMNS,
  formatNapsSummary,
  applyRowChanges,
  parseTsv,
  planClear,
  planPaste,
  selectionText,
  toTsv,
  type GridSnapshot,
} from './metricsGrid';

const col = (id: string) => GRID_COLUMNS.findIndex((c) => c.id === id);
const local = (y: number, m: number, d: number, h: number, min: number) =>
  new Date(y, m - 1, d, h, min).toISOString();

function snapshot(rows: Record<string, DailyMetrics>, dates: string[]): GridSnapshot {
  return { dates, columns: GRID_COLUMNS, getMetrics: (d) => rows[d] ?? null };
}

const DATES = ['2026-03-01', '2026-03-02', '2026-03-03'];

describe('parseTsv', () => {
  it('splits Excel/Sheets TSV and drops the trailing newline', () => {
    expect(parseTsv('1\t2\n3\t4\n')).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('handles CRLF and a single cell', () => {
    expect(parseTsv('a\tb\r\nc\td\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parseTsv('5')).toEqual([['5']]);
  });

  it('keeps empty cells', () => {
    expect(parseTsv('1\t\t3\n\t\t')).toEqual([
      ['1', '', '3'],
      ['', '', ''],
    ]);
  });

  it('unquotes quoted cells containing tabs, newlines and quotes', () => {
    expect(parseTsv('"a\tb"\t"line1\nline2"\t"say ""hi"""\n')).toEqual([['a\tb', 'line1\nline2', 'say "hi"']]);
  });

  it('treats a stray quote literally', () => {
    expect(parseTsv('5"\t"x')).toEqual([['5"', '"x']]);
  });

  it('gives no rows for empty text', () => {
    expect(parseTsv('')).toEqual([]);
  });

  it('round-trips with toTsv', () => {
    const rows = [['a\tb', 'c'], ['"q"', '']];
    expect(parseTsv(toTsv(rows))).toEqual(rows);
  });
});

describe('planPaste', () => {
  it('applies a valid multi-cell block from the selected cell', () => {
    const grid = snapshot({}, DATES);
    const plan = planPaste(
      grid,
      { r0: 0, c0: col('sleep_quality'), r1: 0, c1: col('sleep_quality') },
      parseTsv('5\t4\t6\n3\t2\t7\n'),
    );
    expect(plan).toEqual({
      ok: true,
      changedCells: 6,
      blankCells: 0,
      changes: {
        '2026-03-01': { sleep_quality: 5, physical_activity: 4, overall_mood: 6 },
        '2026-03-02': { sleep_quality: 3, physical_activity: 2, overall_mood: 7 },
      },
    });
  });

  it('parses times against each row date', () => {
    const grid = snapshot({}, DATES);
    const plan = planPaste(grid, { r0: 1, c0: col('asleep_by'), r1: 1, c1: col('asleep_by') }, [['23:30', '07:00']]);
    expect(plan).toEqual({
      ok: true,
      changedCells: 2,
      blankCells: 0,
      changes: { '2026-03-02': { asleep_by: local(2026, 3, 1, 23, 30), awoke_at: local(2026, 3, 2, 7, 0) } },
    });
  });

  it('rejects the whole paste when any cell is invalid, listing each bad cell', () => {
    const grid = snapshot({}, DATES);
    const plan = planPaste(grid, { r0: 0, c0: col('overall_mood'), r1: 0, c1: col('overall_mood') }, [
      ['5', '9'],
      ['x', '3'],
    ]);
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.summary).toContain('2 invalid cells');
    expect(plan.errors.map((e) => [e.row, e.col])).toEqual([
      [0, col('mood_volatility')],
      [1, col('overall_mood')],
    ]);
    expect(plan.errors[0].message).toContain('1 to 7');
  });

  it('rejects a paste that runs past the last row or column', () => {
    const grid = snapshot({}, DATES);
    const tooTall = planPaste(grid, { r0: 2, c0: col('overall_mood'), r1: 2, c1: col('overall_mood') }, [['5'], ['4']]);
    expect(tooTall.ok).toBe(false);
    if (!tooTall.ok) expect(tooTall.summary).toContain('do not fit');

    const tooWide = planPaste(grid, { r0: 0, c0: GRID_COLUMNS.length - 1, r1: 0, c1: GRID_COLUMNS.length - 1 }, [
      ['', ''],
    ]);
    expect(tooWide.ok).toBe(false);
  });

  it('fills the whole selection from a single copied cell', () => {
    const grid = snapshot({}, DATES);
    const plan = planPaste(grid, { r0: 2, c0: col('overall_mood'), r1: 0, c1: col('mood_volatility') }, [['4']]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.changedCells).toBe(6);
    expect(plan.changes['2026-03-03']).toEqual({ overall_mood: 4, mood_volatility: 4 });
  });

  it('leaves existing values alone for blank pasted cells', () => {
    const rows = {
      '2026-03-01': { date: '2026-03-01', overall_mood: 5, mood_volatility: 2 },
      '2026-03-02': { date: '2026-03-02', overall_mood: 4, mood_volatility: 3 },
    };
    const plan = planPaste(snapshot(rows, DATES), { r0: 0, c0: col('overall_mood'), r1: 0, c1: col('overall_mood') }, [
      ['6', ''],
      ['  ', '1'],
    ]);
    expect(plan).toEqual({
      ok: true,
      changedCells: 2,
      blankCells: 2,
      changes: { '2026-03-01': { overall_mood: 6 }, '2026-03-02': { mood_volatility: 1 } },
    });
  });

  it('does nothing when a single blank cell is pasted over a selection', () => {
    const rows = { '2026-03-01': { date: '2026-03-01', overall_mood: 5 } };
    const plan = planPaste(snapshot(rows, DATES), { r0: 0, c0: col('overall_mood'), r1: 2, c1: col('overall_mood') }, [['']]);
    expect(plan).toEqual({ ok: true, changedCells: 0, blankCells: 3, changes: {} });
  });

  it('rejects productivity above 7', () => {
    const plan = planPaste(snapshot({}, DATES), { r0: 0, c0: col('paid_productivity'), r1: 0, c1: col('paid_productivity') }, [
      ['8', '7'],
    ]);
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.errors).toEqual([{ row: 0, col: col('paid_productivity'), message: '"8" must be a number from 1 to 7' }]);
  });

  it('pastes an old out-of-range value back unchanged without rejecting it', () => {
    const rows = { '2026-03-01': { date: '2026-03-01', paid_productivity: 9 } };
    const c = col('paid_productivity');
    const plan = planPaste(snapshot(rows, DATES), { r0: 0, c0: c, r1: 0, c1: c }, [['9']]);
    expect(plan).toEqual({ ok: true, changedCells: 0, blankCells: 0, changes: {} });
  });

  it('accepts read-only cells only when the text is unchanged', () => {
    const rows = {
      '2026-03-01': {
        date: '2026-03-01',
        naps: [{ asleep_at: local(2026, 3, 1, 14, 0), awoke_at: local(2026, 3, 1, 14, 30), quality: 4 }],
      },
    };
    const grid = snapshot(rows, DATES);
    const napsCol = col('naps');
    const same = planPaste(grid, { r0: 0, c0: napsCol, r1: 0, c1: napsCol }, [['1 · 0h30']]);
    expect(same).toEqual({ ok: true, changedCells: 0, blankCells: 0, changes: {} });
    const changed = planPaste(grid, { r0: 0, c0: napsCol, r1: 0, c1: napsCol }, [['2']]);
    expect(changed.ok).toBe(false);
    if (!changed.ok) expect(changed.errors[0].message).toContain('read-only');
  });

  it('pastes back a block copied from the grid without changes', () => {
    const rows = {
      '2026-03-02': { date: '2026-03-02', asleep_by: local(2026, 3, 1, 22, 45), overall_mood: 6, paid_productivity: 4.5 },
    };
    const grid = snapshot(rows, DATES);
    const all = { r0: 0, c0: 0, r1: DATES.length - 1, c1: GRID_COLUMNS.length - 1 };
    const text = toTsv(selectionText(grid, all));
    const plan = planPaste(grid, all, parseTsv(text));
    expect(plan.ok && plan.changedCells === 0 && Object.keys(plan.changes).length === 0).toBe(true);
  });

  it('rejects an empty clipboard', () => {
    expect(planPaste(snapshot({}, DATES), { r0: 0, c0: 0, r1: 0, c1: 0 }, []).ok).toBe(false);
  });
});

describe('planClear and applyRowChanges', () => {
  it('clears only editable cells that have a value', () => {
    const rows = {
      '2026-03-01': { date: '2026-03-01', overall_mood: 5, naps: [] },
      '2026-03-02': { date: '2026-03-02' },
    };
    const changes = planClear(snapshot(rows, DATES), { r0: 0, c0: 0, r1: 1, c1: GRID_COLUMNS.length - 1 });
    expect(changes).toEqual({ '2026-03-01': { overall_mood: null } });
  });

  it('keeps fields the change does not touch, including naps', () => {
    const nap = { asleep_at: local(2026, 3, 1, 14, 0), awoke_at: local(2026, 3, 1, 14, 30), quality: 4 };
    const merged = applyRowChanges(
      '2026-03-01',
      { date: '2026-03-01', thread_id: 't1', overall_mood: 5, sleep_quality: 3, naps: [nap] },
      { overall_mood: null },
    );
    expect(merged).toEqual({ date: '2026-03-01', thread_id: 't1', overall_mood: null, sleep_quality: 3, naps: [nap] });
    expect(applyRowChanges('2026-03-02', null, { overall_mood: 2 })).toEqual({ date: '2026-03-02', overall_mood: 2 });
  });
});

describe('formatNapsSummary', () => {
  it('copes with naps whose quality is not set', () => {
    const naps = [
      { asleep_at: local(2026, 3, 1, 13, 0), awoke_at: local(2026, 3, 1, 13, 20), quality: null as unknown as number },
      { asleep_at: local(2026, 3, 1, 16, 0), awoke_at: local(2026, 3, 1, 16, 45), quality: 5 },
    ];
    expect(formatNapsSummary({ date: '2026-03-01', naps })).toBe('2 · 1h05');
    expect(formatNapsSummary({ date: '2026-03-01', naps: [] })).toBe('');
    expect(formatNapsSummary(null)).toBe('');
  });
});
