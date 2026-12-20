# ADR-006: Metrics editing grid library

>**What:** how to build the Excel-style metrics editing page (F7)  
>**Status:** Decided  
>**Date:** 2026-12-20  
>**Outcome:** TanStack Table (headless, v9) plus a small own selection/keyboard/clipboard layer

## Requirements

- Rows = days (up to ~a year), columns = ~10 metrics.
- Inline edit, keyboard navigation, copy, paste TSV from Excel/Sheets.
- Paste validated exactly like typing, and rejected whole if any cell is invalid.
- Tailwind styling, usable on a phone (horizontal scroll, sticky date column, tap to edit).

## Options considered

### considered and immediately rejected

- AG Grid Community: clipboard paste and range selection are Enterprise-only.
- Handsontable: heavy, own styling, licence.
- Glide Data Grid: canvas rendering, awkward on mobile and with Tailwind.

### potentials

- TanStack Table + own layer.
- `react-datasheet-grid` (fallback if the own layer grows unwieldy).

## Conclusion

TanStack Table v9 for the row/column model, with our own single-range selection, keyboard handling, inline editor
and clipboard handling (`src/components/metrics/MetricsGrid.tsx`). Owning the paste handler keeps all-or-nothing
validation simple; the pure parts (`src/utils/metricFields.ts`, `src/utils/metricsGrid.ts`,
`src/utils/metricsSaveQueue.ts`) are unit-tested. ~365 × 11 cells needs no virtualisation.

TanStack Table v9 also ships a `cellSelectionFeature` (multi-range selection, drag, keyboard move/extend helpers). It
was not used: a single rectangle covers this page and keeps touch handling in our hands. It is the natural thing to
switch to if multi-range selection is ever wanted.

Saving goes per day through `metricsApi.saveDaily` (the full-day upsert the pop-up uses), so the grid sends the
whole day, keeping fields it doesn't show (naps). Rows are not editable until loaded.

The grid shows exactly what is stored. A paste never clears: blank pasted cells leave values alone, and only Delete
or emptying a cell in the editor clears (decided 20 Dec). Stored values that break the current rules (e.g.
productivity outside 1–7 from old data) are shown and flagged, not changed; a day holding one is not sent until it is
fixed or cleared, because the full-day upsert has no way to leave one field untouched.
