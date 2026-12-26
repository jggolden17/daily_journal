// Pure logic for the metrics grid: columns, TSV clipboard text, and validating a paste
// (all-or-nothing) and a clear against the shared field definitions.
import { awakeHours } from './awakePeriods';
import { zoneOf } from './dayZone';
import type { DailyMetrics } from '../types/metrics';
import {
  METRIC_FIELDS,
  getMetricValue,
  metricValuesEqual,
  type MetricField,
  type MetricFieldKey,
  type MetricValue,
} from './metricFields';

export interface GridColumn {
  id: string;
  label: string;
  shortLabel: string;
  /** Editable field, or null for a read-only derived column. */
  field: MetricField | null;
  format: (metrics: DailyMetrics | null, date: string) => string;
}

function formatDuration(totalMinutes: number): string {
  const sign = totalMinutes < 0 ? '-' : '';
  const abs = Math.abs(Math.round(totalMinutes));
  return `${sign}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, '0')}`;
}

function minutesBetween(fromIso: string, toIso: string): number | null {
  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return (to - from) / 60000;
}

/** Summarise naps as "count · total time", e.g. "2 · 1h05". */
export function formatNapsSummary(metrics: DailyMetrics | null): string {
  const naps = metrics?.naps;
  if (!naps || naps.length === 0) return '';
  const total = naps.reduce((sum, nap) => sum + (minutesBetween(nap.asleep_at, nap.awoke_at) ?? 0), 0);
  return `${naps.length} · ${formatDuration(total)}`;
}

/** Format time asleep (asleep by → awoke at, less awake periods), e.g. "7h30". */
export function formatSleepDuration(metrics: DailyMetrics | null): string {
  if (!metrics?.asleep_by || !metrics.awoke_at) return '';
  const minutes = minutesBetween(metrics.asleep_by, metrics.awoke_at);
  if (minutes === null) return '';
  return formatDuration(Math.round(minutes - awakeHours(metrics.awake_periods, metrics.asleep_by, metrics.awoke_at) * 60));
}

export const GRID_COLUMNS: readonly GridColumn[] = [
  ...METRIC_FIELDS.map(
    (field): GridColumn => ({
      id: field.key,
      label: field.label,
      shortLabel: field.shortLabel,
      field,
      format: (metrics, date) => field.format(getMetricValue(metrics, field.key), date, zoneOf(metrics)),
    }),
  ),
  // Read-only, kept last so pastes across the editable columns stay contiguous.
  {
    id: 'sleep_duration',
    label: 'Time asleep (read-only)',
    shortLabel: 'Slept',
    field: null,
    format: (metrics) => formatSleepDuration(metrics),
  },
  {
    id: 'naps',
    label: 'Naps (read-only, edit in the day pop-up)',
    shortLabel: 'Naps',
    field: null,
    format: (metrics) => formatNapsSummary(metrics),
  },
];

/**
 * Split clipboard text (TSV as copied from Excel or Google Sheets) into rows of cells.
 *
 * Handles quoted cells (which may contain tabs, newlines and doubled quotes), CRLF line
 * endings and the trailing newline spreadsheets add. Empty text gives no rows.
 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let i = 0;
  let atCellStart = true;
  while (i < text.length) {
    const ch = text[i];
    if (atCellStart && ch === '"') {
      // Quoted cell: read to the closing quote.
      let j = i + 1;
      let quoted = '';
      let closed = false;
      while (j < text.length) {
        if (text[j] === '"') {
          if (text[j + 1] === '"') {
            quoted += '"';
            j += 2;
            continue;
          }
          closed = true;
          j += 1;
          break;
        }
        quoted += text[j];
        j += 1;
      }
      const next = text[j];
      if (closed && (j >= text.length || next === '\t' || next === '\n' || next === '\r')) {
        cell = quoted;
        i = j;
        atCellStart = false;
        continue;
      }
      // Not a well-formed quoted cell: treat the quote literally.
    }
    atCellStart = false;
    if (ch === '\t') {
      row.push(cell);
      cell = '';
      atCellStart = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      atCellStart = true;
    } else {
      cell += ch;
    }
    i += 1;
  }
  if (!atCellStart || cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function quoteTsvCell(text: string): string {
  return /[\t\n\r"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Join rows of cell text as TSV for the clipboard. */
export function toTsv(rows: string[][]): string {
  return rows.map((r) => r.map(quoteTsvCell).join('\t')).join('\n');
}

export interface CellRange {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

export interface CellError {
  row: number;
  col: number;
  message: string;
}

export type RowChanges = Partial<Record<MetricFieldKey, MetricValue>>;

export type GridPlan =
  | { ok: true; changes: Record<string, RowChanges>; changedCells: number; blankCells: number }
  | { ok: false; summary: string; errors: CellError[] };

export interface GridSnapshot {
  dates: readonly string[];
  columns: readonly GridColumn[];
  getMetrics: (date: string) => DailyMetrics | null;
}

/** Order a range so r0 <= r1 and c0 <= c1. */
export function normaliseRange(range: CellRange): CellRange {
  return {
    r0: Math.min(range.r0, range.r1),
    r1: Math.max(range.r0, range.r1),
    c0: Math.min(range.c0, range.c1),
    c1: Math.max(range.c0, range.c1),
  };
}

function addChange(
  changes: Record<string, RowChanges>,
  grid: GridSnapshot,
  date: string,
  field: MetricField,
  value: MetricValue,
): boolean {
  const current = getMetricValue(grid.getMetrics(date), field.key);
  if (metricValuesEqual(field, current, value)) return false;
  changes[date] = { ...changes[date], [field.key]: value };
  return true;
}

/**
 * Validate pasting `matrix` into the grid at `selection` and return the changes, or the reasons
 * it is rejected.
 *
 * The paste starts at the selection's top-left cell. A single copied cell fills the whole
 * selection. Any invalid cell rejects the whole paste. A read-only cell accepts only its current
 * text (so a block copied from the grid pastes back). Blank cells leave the existing value as it is
 * (only Delete or clearing a cell in the editor clears), and so does text equal to what the cell shows
 * (so old out-of-range values copy and paste back unchanged).
 */
export function planPaste(grid: GridSnapshot, selection: CellRange, matrix: string[][]): GridPlan {
  const sel = normaliseRange(selection);
  if (matrix.length === 0 || matrix.every((r) => r.length === 0)) {
    return { ok: false, summary: 'Nothing to paste: the clipboard is empty.', errors: [] };
  }
  const width = Math.max(...matrix.map((r) => r.length));
  const single = matrix.length === 1 && width === 1;
  const height = single ? sel.r1 - sel.r0 + 1 : matrix.length;
  const cols = single ? sel.c1 - sel.c0 + 1 : width;

  const rowsLeft = grid.dates.length - sel.r0;
  const colsLeft = grid.columns.length - sel.c0;
  if (height > rowsLeft || cols > colsLeft) {
    return {
      ok: false,
      summary: `Paste rejected: ${height} rows × ${cols} columns do not fit from the selected cell (room for ${rowsLeft} × ${colsLeft}). Nothing was changed.`,
      errors: [],
    };
  }

  const errors: CellError[] = [];
  const changes: Record<string, RowChanges> = {};
  let changedCells = 0;
  let blankCells = 0;
  for (let dr = 0; dr < height; dr++) {
    const rowIndex = sel.r0 + dr;
    const date = grid.dates[rowIndex];
    const metrics = grid.getMetrics(date);
    for (let dc = 0; dc < cols; dc++) {
      const colIndex = sel.c0 + dc;
      const column = grid.columns[colIndex];
      const text = single ? matrix[0][0] : (matrix[dr][dc] ?? '');
      if (text.trim() === '') {
        blankCells += 1;
        continue;
      }
      if (text.trim() === column.format(metrics, date).trim()) continue;
      if (column.field === null) {
        errors.push({ row: rowIndex, col: colIndex, message: `${column.shortLabel} is read-only` });
        continue;
      }
      const parsed = column.field.parse(text, date, zoneOf(metrics));
      if (!parsed.ok) {
        errors.push({ row: rowIndex, col: colIndex, message: parsed.error });
        continue;
      }
      if (addChange(changes, grid, date, column.field, parsed.value)) changedCells += 1;
    }
  }

  if (errors.length > 0) {
    const n = errors.length;
    return {
      ok: false,
      summary: `Paste rejected: ${n} invalid cell${n === 1 ? '' : 's'}. Nothing was changed.`,
      errors,
    };
  }
  return { ok: true, changes, changedCells, blankCells };
}

/** Changes that clear every editable cell in `selection` (read-only cells are skipped). */
export function planClear(grid: GridSnapshot, selection: CellRange): Record<string, RowChanges> {
  const sel = normaliseRange(selection);
  const changes: Record<string, RowChanges> = {};
  for (let r = sel.r0; r <= sel.r1; r++) {
    const date = grid.dates[r];
    for (let c = sel.c0; c <= sel.c1; c++) {
      const field = grid.columns[c]?.field;
      if (field) addChange(changes, grid, date, field, null);
    }
  }
  return changes;
}

/** Text of the cells in `selection` as rows, for copying. */
export function selectionText(grid: GridSnapshot, selection: CellRange): string[][] {
  const sel = normaliseRange(selection);
  const rows: string[][] = [];
  for (let r = sel.r0; r <= sel.r1; r++) {
    const date = grid.dates[r];
    const metrics = grid.getMetrics(date);
    const row: string[] = [];
    for (let c = sel.c0; c <= sel.c1; c++) row.push(grid.columns[c].format(metrics, date));
    rows.push(row);
  }
  return rows;
}

/** Apply changes to a day's metrics, keeping every other field (incl. naps) as it is. */
export function applyRowChanges(date: string, metrics: DailyMetrics | null, changes: RowChanges): DailyMetrics {
  // Each field's parser yields that field's type (ISO string for times, number otherwise).
  return { ...(metrics ?? { date }), ...changes, date } as DailyMetrics;
}
