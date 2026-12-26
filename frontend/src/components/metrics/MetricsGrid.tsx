// Spreadsheet-style metrics editor: TanStack Table for rows/columns, plus our own single-range
// selection, keyboard navigation, inline editing and clipboard handling.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import type { Row } from '@tanstack/react-table';
import type { DailyMetrics } from '../../types/metrics';
import { importedFrom } from '../../types/metrics';
import { zoneOf } from '../../utils/dayZone';
import { getMetricValue, metricValuesEqual } from '../../utils/metricFields';
import type { RowSaveStatus } from '../../utils/metricsSaveQueue';
import {
  GRID_COLUMNS,
  normaliseRange,
  parseTsv,
  planClear,
  planPaste,
  selectionText,
  toTsv,
  type CellRange,
  type GridSnapshot,
  type RowChanges,
} from '../../utils/metricsGrid';

export interface GridRow {
  date: string;
  metrics: DailyMetrics | null;
}

interface CellPos {
  r: number;
  c: number;
}

interface EditState extends CellPos {
  text: string;
  error: string | null;
}

interface Banner {
  kind: 'info' | 'error';
  text: string;
  details?: string[];
}

interface MetricsGridProps {
  rows: GridRow[];
  rowStatus: Record<string, RowSaveStatus | undefined>;
  onChange: (changes: Record<string, RowChanges>) => void;
  onRetry: (date: string) => void;
}

const features = tableFeatures({});
const helper = createColumnHelper<typeof features, GridRow>();
const columns = helper.columns([
  helper.accessor('date', { header: 'Date' }),
  ...GRID_COLUMNS.map((col) =>
    helper.accessor((row: GridRow) => col.format(row.metrics, row.date), { id: col.id, header: col.shortLabel }),
  ),
]);
const getRowId = (row: GridRow) => row.date;

const LAST_COL = GRID_COLUMNS.length - 1;
const cellKey = (date: string, colId: string) => `${date}|${colId}`;

function formatRowDate(date: string): { main: string; sub: string } {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const sameYear = y === new Date().getFullYear();
  const main = dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: '2-digit' }) });
  const sub = dt.toLocaleDateString('en-GB', { weekday: 'short' });
  return { main, sub };
}

function StatusMark({ status, onRetry }: { status: RowSaveStatus | undefined; onRetry: () => void }) {
  if (!status) return null;
  if (status.state === 'saving') {
    return (
      <span className="text-[10px] text-jade-600" title="Saving…" aria-label="Saving">
        saving
      </span>
    );
  }
  if (status.state === 'saved') {
    return (
      <span className="text-[10px] text-green-600" title="Saved" aria-label="Saved">
        ✓
      </span>
    );
  }
  return (
    <button
      type="button"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={onRetry}
      className="text-[10px] font-semibold text-red-600 underline"
      title={`Not saved: ${status.message}. Click to retry.`}
    >
      retry
    </button>
  );
}

interface RowViewProps {
  row: Row<typeof features, GridRow>;
  rowIndex: number;
  status: RowSaveStatus | undefined;
  selCols: { c0: number; c1: number } | null;
  focusCol: number | null;
  editing: EditState | null;
  errors: Record<string, string> | undefined;
  onCellPointerDown: (e: ReactPointerEvent, pos: CellPos) => void;
  onCellPointerEnter: (pos: CellPos) => void;
  onCellPointerUp: (e: ReactPointerEvent, pos: CellPos) => void;
  onCellDoubleClick: (pos: CellPos) => void;
  onEditTextChange: (text: string) => void;
  onEditKeyDown: (e: ReactKeyboardEvent<HTMLInputElement>) => void;
  onEditBlur: () => void;
  onRetry: (date: string) => void;
}

const RowView = memo(function RowView({
  row,
  rowIndex,
  status,
  selCols,
  focusCol,
  editing,
  errors,
  onCellPointerDown,
  onCellPointerEnter,
  onCellPointerUp,
  onCellDoubleClick,
  onEditTextChange,
  onEditKeyDown,
  onEditBlur,
  onRetry,
}: RowViewProps) {
  const { date } = row.original;
  const { main, sub } = formatRowDate(date);
  const cells = row.getAllCells();
  const rowError = status?.state === 'error';
  return (
    <tr>
      <th
        scope="row"
        className={`sticky left-0 z-10 border-b border-r border-gray-200 px-2 py-1 text-left font-normal whitespace-nowrap ${
          rowError ? 'bg-red-50' : 'bg-gray-50'
        }`}
        title={date}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-sm text-gray-900">
            {main} <span className="text-xs text-gray-500">{sub}</span>
          </span>
          <StatusMark status={status} onRetry={() => onRetry(date)} />
        </div>
      </th>
      {cells.slice(1).map((cell, c) => {
        const column = GRID_COLUMNS[c];
        const readOnly = column.field === null;
        const selected = selCols !== null && c >= selCols.c0 && c <= selCols.c1;
        const focused = focusCol === c;
        const isEditing = editing !== null && editing.c === c;
        const error = errors?.[column.id];
        // Old data that breaks today's rules is shown as stored and flagged, never changed silently.
        const storedProblem = column.field
          ? column.field.storedProblem(getMetricValue(row.original.metrics, column.field.key))
          : null;
        const fieldKey = column.field?.key;
        const fromDevice =
          (fieldKey === 'went_to_bed_at' || fieldKey === 'asleep_by' || fieldKey === 'awoke_at' || fieldKey === 'out_of_bed_at') &&
          importedFrom(row.original.metrics?.field_sources?.[fieldKey]);
        const text = cell.getValue() as string;
        const pos = { r: rowIndex, c };
        let cls = 'relative border-b border-r border-gray-200 px-2 py-1 text-sm whitespace-nowrap select-none';
        cls += readOnly ? ' text-gray-500 bg-gray-50' : fromDevice ? ' text-jade-700 bg-white' : ' text-gray-900 bg-white';
        if (selected) cls += ' !bg-jade-50';
        if (storedProblem) cls += ' !bg-amber-100';
        if (error) cls += ' !bg-red-100';
        return (
          <td
            key={cell.id}
            data-cell={`${rowIndex}:${c}`}
            className={cls}
            style={{
              boxShadow: isEditing
                ? `inset 0 0 0 2px ${editing?.error ? '#dc2626' : '#404E3B'}`
                : focused
                  ? 'inset 0 0 0 2px #404E3B'
                  : error
                    ? 'inset 0 0 0 1px #dc2626'
                    : storedProblem
                      ? 'inset 0 0 0 1px #d97706'
                      : undefined,
              touchAction: 'manipulation',
              scrollMarginLeft: '7.5rem',
              scrollMarginTop: '2.5rem',
            }}
            data-stored-problem={storedProblem ? 'true' : undefined}
            data-from-fitbit={fromDevice ? 'true' : undefined}
            title={
              error ??
              (storedProblem
                ? `${storedProblem}. Edit or clear it to save this day.`
                : fromDevice
                  ? `From ${fromDevice}. Type a different time to replace it.`
                  : readOnly
                    ? column.label
                    : undefined)
            }
            onPointerDown={(e) => onCellPointerDown(e, pos)}
            onPointerEnter={() => onCellPointerEnter(pos)}
            onPointerUp={(e) => onCellPointerUp(e, pos)}
            onDoubleClick={() => onCellDoubleClick(pos)}
          >
            {isEditing && editing ? (
              <>
                <input
                  autoFocus
                  value={editing.text}
                  onChange={(e) => onEditTextChange(e.target.value)}
                  onKeyDown={onEditKeyDown}
                  onBlur={onEditBlur}
                  inputMode={column.field?.kind === 'time' ? 'text' : 'decimal'}
                  aria-label={`${column.label}, ${date}`}
                  aria-invalid={editing.error !== null}
                  size={1}
                  className="w-full min-w-0 bg-transparent text-sm outline-none"
                />
                {editing.error && (
                  <div
                    role="alert"
                    className="absolute left-0 top-full z-30 mt-0.5 w-56 whitespace-normal rounded bg-red-600 px-2 py-1 text-xs text-white shadow"
                  >
                    {editing.error}
                  </div>
                )}
              </>
            ) : (
              <span className="block min-h-[1.25rem]">{text}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
});

/** Excel-style grid for a range of days' metrics. */
export function MetricsGrid({ rows, rowStatus, onChange, onRetry }: MetricsGridProps) {
  const table = useTable({ features, columns, data: rows, getRowId });
  const tableRows = table.getRowModel().rows;

  const containerRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<CellPos>({ r: Math.max(rows.length - 1, 0), c: 0 });
  const [focus, setFocus] = useState<CellPos>({ r: Math.max(rows.length - 1, 0), c: 0 });
  const [editing, setEditing] = useState<EditState | null>(null);
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const dragging = useRef(false);
  const focusAtPointerDown = useRef<CellPos | null>(null);

  // Latest values for stable callbacks and document listeners.
  const latest = useRef({ rows, anchor, focus, editing, onChange });
  latest.current = { rows, anchor, focus, editing, onChange };

  const snapshot = useCallback((): GridSnapshot => {
    const byDate = new Map(latest.current.rows.map((r) => [r.date, r.metrics]));
    return {
      dates: latest.current.rows.map((r) => r.date),
      columns: GRID_COLUMNS,
      getMetrics: (d) => byDate.get(d) ?? null,
    };
  }, []);

  const lastRow = rows.length - 1;
  const clampPos = useCallback(
    (p: CellPos): CellPos => ({
      r: Math.min(Math.max(p.r, 0), Math.max(latest.current.rows.length - 1, 0)),
      c: Math.min(Math.max(p.c, 0), LAST_COL),
    }),
    [],
  );

  // Keep the selection inside the grid when the date range changes.
  useEffect(() => {
    setAnchor((a) => clampPos(a));
    setFocus((f) => clampPos(f));
  }, [rows.length, clampPos]);

  // Start at the most recent day.
  const firstRows = useRef(true);
  useEffect(() => {
    if (!firstRows.current || rows.length === 0) return;
    firstRows.current = false;
    const start = { r: rows.length - 1, c: 0 };
    setAnchor(start);
    setFocus(start);
  }, [rows.length]);

  useEffect(() => {
    const el = containerRef.current?.querySelector(`[data-cell="${focus.r}:${focus.c}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [focus]);

  const selection: CellRange = useMemo(
    () => normaliseRange({ r0: anchor.r, c0: anchor.c, r1: focus.r, c1: focus.c }),
    [anchor, focus],
  );

  const select = useCallback(
    (to: CellPos, extend: boolean) => {
      const p = clampPos(to);
      setFocus(p);
      if (!extend) setAnchor(p);
    },
    [clampPos],
  );

  const refocusGrid = () => containerRef.current?.focus({ preventScroll: true });

  // Clear the ref too, so the blur caused by refocusing the grid does not commit the edit again.
  const endEdit = useCallback(() => {
    latest.current.editing = null;
    setEditing(null);
  }, []);

  const applyChanges = useCallback((changes: Record<string, RowChanges>) => {
    if (Object.keys(changes).length === 0) return;
    setCellErrors((prev) => {
      const next = { ...prev };
      for (const [date, rowChanges] of Object.entries(changes)) {
        for (const key of Object.keys(rowChanges)) delete next[cellKey(date, key)];
      }
      return next;
    });
    latest.current.onChange(changes);
  }, []);

  const startEdit = useCallback((pos: CellPos, initialText?: string) => {
    const row = latest.current.rows[pos.r];
    const column = GRID_COLUMNS[pos.c];
    if (!row) return;
    if (column.field === null) {
      setBanner({ kind: 'info', text: `${column.label}.` });
      return;
    }
    const text = initialText ?? column.format(row.metrics, row.date);
    setEditing({ ...pos, text, error: null });
  }, []);

  // Validate the edit; returns false (and keeps editing) if the text is invalid.
  const commitEdit = useCallback((): boolean => {
    const edit = latest.current.editing;
    if (!edit) return true;
    const row = latest.current.rows[edit.r];
    const field = GRID_COLUMNS[edit.c].field;
    if (!row || !field) {
      endEdit();
      return true;
    }
    const parsed = field.parse(edit.text, row.date, zoneOf(row.metrics));
    if (!parsed.ok) {
      setEditing({ ...edit, error: parsed.error });
      setBanner({ kind: 'error', text: `${field.label} on ${row.date}: ${parsed.error}. Fix it or press Esc to cancel.` });
      return false;
    }
    endEdit();
    setBanner(null);
    // Unchanged text is not a change, even if re-parsing would normalise the stored value.
    const current = getMetricValue(row.metrics, field.key);
    if (edit.text !== field.format(current, row.date, zoneOf(row.metrics)) && !metricValuesEqual(field, current, parsed.value)) {
      // Unlike a paste, an emptied editor clears the value.
      applyChanges({ [row.date]: { [field.key]: parsed.value } });
    }
    return true;
  }, [applyChanges, endEdit]);

  const onEditTextChange = useCallback((text: string) => {
    setEditing((e) => (e ? { ...e, text, error: null } : e));
  }, []);

  const onEditKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLInputElement>) => {
      const edit = latest.current.editing;
      if (!edit) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        endEdit();
        setBanner(null);
        refocusGrid();
        return;
      }
      const moves: Record<string, CellPos | undefined> = {
        Enter: { r: edit.r + (e.shiftKey ? -1 : 1), c: edit.c },
        Tab: { r: edit.r, c: edit.c + (e.shiftKey ? -1 : 1) },
      };
      const to = moves[e.key];
      if (!to) return;
      e.preventDefault();
      if (!commitEdit()) return;
      select(to, false);
      refocusGrid();
    },
    [commitEdit, endEdit, select],
  );

  const onEditBlur = useCallback(() => {
    const edit = latest.current.editing;
    if (!edit) return;
    const row = latest.current.rows[edit.r];
    const field = GRID_COLUMNS[edit.c].field;
    if (!row || !field) return;
    const parsed = field.parse(edit.text, row.date, zoneOf(row.metrics));
    if (parsed.ok) {
      commitEdit();
      return;
    }
    // Leaving an invalid edit discards it; the cell keeps the reason until it is edited again.
    endEdit();
    setCellErrors((prev) => ({ ...prev, [cellKey(row.date, field.key)]: `Not saved: ${parsed.error}` }));
    setBanner({ kind: 'error', text: `${field.label} on ${row.date} not saved: ${parsed.error}` });
  }, [commitEdit, endEdit]);

  const onCellPointerDown = useCallback(
    (e: ReactPointerEvent, pos: CellPos) => {
      if (latest.current.editing && latest.current.editing.r === pos.r && latest.current.editing.c === pos.c) return;
      focusAtPointerDown.current = latest.current.focus;
      if (e.pointerType === 'mouse') {
        if (e.button !== 0) return;
        dragging.current = true;
      }
      select(pos, e.shiftKey);
      refocusGrid();
    },
    [select],
  );

  const onCellPointerEnter = useCallback(
    (pos: CellPos) => {
      if (dragging.current) select(pos, true);
    },
    [select],
  );

  // Tapping the already-selected cell edits it (touch only; mouse uses double-click).
  const onCellPointerUp = useCallback(
    (e: ReactPointerEvent, pos: CellPos) => {
      const before = focusAtPointerDown.current;
      focusAtPointerDown.current = null;
      if (e.pointerType === 'mouse' || !before) return;
      if (before.r === pos.r && before.c === pos.c) startEdit(pos);
    },
    [startEdit],
  );

  const onCellDoubleClick = useCallback((pos: CellPos) => startEdit(pos), [startEdit]);

  useEffect(() => {
    const end = () => {
      dragging.current = false;
    };
    document.addEventListener('pointerup', end);
    return () => document.removeEventListener('pointerup', end);
  }, []);

  // Clipboard: only while the grid itself (not an edit input) has focus.
  useEffect(() => {
    const gridHasFocus = () => document.activeElement === containerRef.current && !latest.current.editing;
    const sel = () => {
      const { anchor: a, focus: f } = latest.current;
      return normaliseRange({ r0: a.r, c0: a.c, r1: f.r, c1: f.c });
    };
    const onCopy = (e: ClipboardEvent) => {
      if (!gridHasFocus() || !e.clipboardData) return;
      e.preventDefault();
      const s = sel();
      e.clipboardData.setData('text/plain', toTsv(selectionText(snapshot(), s)));
      const n = (s.r1 - s.r0 + 1) * (s.c1 - s.c0 + 1);
      setBanner({ kind: 'info', text: `Copied ${n} cell${n === 1 ? '' : 's'}.` });
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!gridHasFocus() || !e.clipboardData) return;
      e.preventDefault();
      const matrix = parseTsv(e.clipboardData.getData('text/plain'));
      const grid = snapshot();
      const s = sel();
      const plan = planPaste(grid, s, matrix);
      if (!plan.ok) {
        const errs: Record<string, string> = {};
        for (const err of plan.errors) errs[cellKey(grid.dates[err.row], GRID_COLUMNS[err.col].id)] = err.message;
        setCellErrors(errs);
        setBanner({
          kind: 'error',
          text: plan.summary,
          details: plan.errors
            .slice(0, 5)
            .map((err) => `${grid.dates[err.row]} ${GRID_COLUMNS[err.col].label}: ${err.message}`)
            .concat(plan.errors.length > 5 ? [`…and ${plan.errors.length - 5} more (highlighted)`] : []),
        });
        return;
      }
      setCellErrors({});
      applyChanges(plan.changes);
      // Select what was pasted.
      const single = matrix.length === 1 && matrix[0].length === 1;
      if (!single) {
        const width = Math.max(...matrix.map((r) => r.length));
        setAnchor({ r: s.r0, c: s.c0 });
        setFocus({ r: s.r0 + matrix.length - 1, c: s.c0 + width - 1 });
      }
      const days = Object.keys(plan.changes).length;
      const changed =
        plan.changedCells === 0
          ? 'Pasted: nothing changed.'
          : `Pasted ${plan.changedCells} changed cell${plan.changedCells === 1 ? '' : 's'} across ${days} day${days === 1 ? '' : 's'}.`;
      const blanks =
        plan.blankCells === 0
          ? ''
          : ` ${plan.blankCells} blank cell${plan.blankCells === 1 ? '' : 's'} left as they were (use Delete to clear).`;
      setBanner({ kind: 'info', text: changed + blanks });
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, [applyChanges, snapshot]);

  const onGridKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (editing || e.target !== containerRef.current) return;
    const mod = e.metaKey || e.ctrlKey;
    const { r, c } = focus;
    const jump = (step: number, edge: number) => (mod ? edge : step);
    let to: CellPos | null = null;
    switch (e.key) {
      case 'ArrowUp':
        to = { r: jump(r - 1, 0), c };
        break;
      case 'ArrowDown':
        to = { r: jump(r + 1, lastRow), c };
        break;
      case 'ArrowLeft':
        to = { r, c: jump(c - 1, 0) };
        break;
      case 'ArrowRight':
        to = { r, c: jump(c + 1, LAST_COL) };
        break;
      case 'Home':
        to = { r: mod ? 0 : r, c: 0 };
        break;
      case 'End':
        to = { r: mod ? lastRow : r, c: LAST_COL };
        break;
      case 'Tab': {
        const back = e.shiftKey;
        const next = back ? c - 1 : c + 1;
        if (next < 0) to = { r: r - 1, c: LAST_COL };
        else if (next > LAST_COL) to = { r: r + 1, c: 0 };
        else to = { r, c: next };
        e.preventDefault();
        select(to, false);
        return;
      }
      case 'Enter':
      case 'F2':
        e.preventDefault();
        startEdit(focus);
        return;
      case 'Escape':
        setAnchor(focus);
        setCellErrors({});
        setBanner(null);
        return;
      case 'Delete':
      case 'Backspace': {
        e.preventDefault();
        const changes = planClear(snapshot(), selection);
        applyChanges(changes);
        const n = Object.values(changes).reduce((sum, ch) => sum + Object.keys(ch).length, 0);
        setBanner({ kind: 'info', text: n === 0 ? 'Nothing to clear.' : `Cleared ${n} cell${n === 1 ? '' : 's'}.` });
        return;
      }
      default:
        if (mod && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          setAnchor({ r: 0, c: 0 });
          setFocus({ r: lastRow, c: LAST_COL });
          return;
        }
        // Typing a character starts an edit that replaces the cell.
        if (e.key.length === 1 && !mod && !e.altKey) {
          e.preventDefault();
          startEdit(focus, e.key);
        }
        return;
    }
    e.preventDefault();
    select(to, e.shiftKey);
  };

  // Per-row props, so only rows whose look changes re-render.
  const errorsByDate = useMemo(() => {
    const out: Record<string, Record<string, string>> = {};
    for (const [key, message] of Object.entries(cellErrors)) {
      const [date, colId] = key.split('|');
      (out[date] ??= {})[colId] = message;
    }
    return out;
  }, [cellErrors]);

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={containerRef}
        tabIndex={0}
        role="grid"
        aria-label="Daily metrics"
        aria-rowcount={rows.length}
        onKeyDown={onGridKeyDown}
        className="relative max-h-[70vh] overflow-auto rounded-md border border-gray-200 bg-white outline-none focus:ring-2 focus:ring-jade-200"
      >
        <table className="border-separate border-spacing-0">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header, i) => {
                  const col = i === 0 ? null : GRID_COLUMNS[i - 1];
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      title={col?.label}
                      style={{ minWidth: i === 0 ? '7.5rem' : col?.field?.kind === 'time' ? '4.75rem' : '4.25rem' }}
                      className={`sticky top-0 border-b border-r border-gray-200 px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${
                        i === 0 ? 'left-0 z-20 bg-gray-100 text-gray-700' : 'z-10 bg-gray-100'
                      } ${col && col.field === null ? 'text-gray-400' : 'text-gray-700'}`}
                    >
                      <table.FlexRender header={header} />
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {tableRows.map((row, r) => (
              <RowView
                key={row.id}
                row={row}
                rowIndex={r}
                status={rowStatus[row.original.date]}
                selCols={r >= selection.r0 && r <= selection.r1 ? { c0: selection.c0, c1: selection.c1 } : null}
                focusCol={focus.r === r ? focus.c : null}
                editing={editing && editing.r === r ? editing : null}
                errors={errorsByDate[row.original.date]}
                onCellPointerDown={onCellPointerDown}
                onCellPointerEnter={onCellPointerEnter}
                onCellPointerUp={onCellPointerUp}
                onCellDoubleClick={onCellDoubleClick}
                onEditTextChange={onEditTextChange}
                onEditKeyDown={onEditKeyDown}
                onEditBlur={onEditBlur}
                onRetry={onRetry}
              />
            ))}
          </tbody>
        </table>
      </div>
      {banner && (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-md px-3 py-2 text-sm ${
            banner.kind === 'error' ? 'bg-red-50 text-red-800' : 'bg-gray-100 text-gray-700'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <span>{banner.text}</span>
            <button type="button" className="text-xs text-gray-500" onClick={() => setBanner(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
          {banner.details && (
            <ul className="mt-1 list-disc pl-5 text-xs">
              {banner.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
