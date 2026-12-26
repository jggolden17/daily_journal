# Frontend Overview

While the backend was written ~entirely by me with ai sometimes used for code-completion/help with docs, I made heavy use of gen-ai tools when writing the frontend, as I am not a FE dev and the focus of the project is not me learning react.

## Architecture

The frontend is built with **React** and **TypeScript**, using a component-based architecture:

- **Pages** - Top-level route components
- **Components** - Reusable UI components
- **Hooks** - Custom React hooks for data fetching and state management
- **API Client** - TypeScript API client for backend communication
- **Types** - TypeScript type definitions

## Project Structure

Under `src/`:
- `pages/`: one per route; `pages/metrics/` holds Overview, Sleep and Patterns.
- `components/`: by area (`layout`, `today`, `checkin`, `fab`, `calendar`, `prompts`, `reflections`, `settings`, `metrics` with `overview/`, `sleep/`, `patterns/`, `charts`, `loading`, `editor`, `ui`).
- `hooks/`, `api/` (one module per backend area), `types/`, `utils/` (pure logic, most with vitest tests), `sync/` (offline outbox, ADR-005).
- `theme.ts`: the palette and chart colour tokens; `tailwind.config.js` has the same palette as `jade-*`, `pebble`, `mist`.

## Key Components

### Pages

- **TodayPage / DayPage** wrap **JournalDayView**: the day's entries, the collapsible "today" shelf (check-ins, reflections due, a prompt), the check-in sheet and the + button (tap: new entry; double tap: metrics pop-up).
- **CalendarPage** (`/calendar`): month and week views marking each day written / ratings / sleep known, with reflection rows; the home page on wide screens.
- **PromptsPage** (`/prompts`): built-in and own prompts by category (server-side, `api/prompts.ts`); `?filter=` preselects a category. **PromptSheet** opens a prompt into a new entry (`?prompt=<id>` on a day).
- **ReflectionsPage / ReflectionView**: weekly and monthly reflections, a look back at the period, carry-forward items and per-device heading templates. In the look back, a day (or, on a month, a week) opens in place, read-only, instead of navigating away.
- **WeekStopPage / MonthStopPage** (`/week/:start`, `/month/YYYY-MM`): a reflection read back between the days, with the day header, so the arrows run through it. Order (`utils/journalSequence.ts`, as in the calendar): a week after its Sunday; a month after the week holding its last day.
- **Period volatility** (`utils/periodVolatility.ts`): the mean of recorded daily volatility and the day-to-day swing in mood (RMSSD mapped to 1–7), shown on both reflection views.
- **Metrics** (`/metrics`, `/metrics/sleep`, `/metrics/patterns`), sharing a range control (7d to All, Custom; kept for the session) and `useMetricDays`, which merges metrics with Fitbit days:
  - **OverviewPage**: one chart at a time (chips on a phone, tiles with last-30-day figures on desktop): mood with swing shading, sleep windows, productivity (both / paid / personal; a missing score since that part was first logged is a grey bar, paid at 4 and personal at 2, left out of averages; paid only on weekdays unless paid is tracked at weekends), activity with steps and time working out, resting HR, HRV.
  - **SleepPage**: last night (the phone default), then sleep windows, hours of sleep, sleep quality or quality-adjusted sleep, and the Fitbit stage chart. "Re-fetch from Fitbit" gets last night again (also in the morning check-in and the metrics pop-up).
  - **PatternsPage**: a 12-month calendar per metric and "this month vs" a chosen period.
  Charts are hand-drawn SVG (`components/metrics/overview/chartKit`, `chartGeometry`, `useDayPointer`): hover or tap a day for its values, tap again to open it.
- **MetricsGridPage** (`/metrics/grid`): spreadsheet-style editor, see below.
- **SettingsPage** (`/settings/:tab`): General (check-in times, paid productivity at weekends, Fitbit status, sign out), Backups, Issues.
- **LoginPage**: Google Sign-In.

### Components

#### Layout
- **AppLayout**, **NavDrawer** (menu button opens a drawer; closes on navigation), **PageHeader**, **DateHeader** (day/week/month navigation in journal order, calendar popup, sync status).

#### Loading
- **TreeLoader**: a looping line-drawn tree, shown after 300 ms. `index.html` draws the same tree until React mounts (slow networks, Cloud Run cold starts); keep the two in step.

#### Editor
- **EntryBlock** - Individual journal entry block component that wraps TipTapEditor, handles timestamps, separators, and auto-save (the only debounce; a pending save is flushed on unmount and when the tab is hidden)
- **TipTapEditor** - WYSIWYG markdown editor built on TipTap, converts between markdown and HTML, supports keyboard shortcuts (Cmd/Ctrl+Enter to save)
- **MarkdownPreview** - Rendered markdown preview component

#### Metrics input
- **MetricsPopup** (multi-page daily metrics), **MetricsSlider** / **RatingButtons** (1–7, with an (i) button: `MetricInfoButton`, wording in `utils/metricInfo.ts`), **MetricsGrid** (TanStack Table plus our own selection, keyboard, edit and clipboard layer).

### Hooks and API client

Hooks wrap data fetching (`useAuth`, `useTodayEntry`, `useMetrics`, `useMetricDays`, `usePrompts`, `useReflections`, `useCalendarRange`, `useDayStatus`). `src/api/` has one typed module per backend area on top of `client.ts`.

## Routing

React Router with HashRouter. Public: `/login`. Protected (redirect to `/login`): `/` (today), `/day/:date`, `/week/:start`, `/month/:month`, `/calendar`, `/prompts`, `/reflections`, `/reflections/view`, `/metrics`, `/metrics/sleep`, `/metrics/patterns`, `/metrics/grid`, `/settings` and `/settings/:tab` (`/backups` and `/issues` redirect there).

## State Management

State management is handled through:
- **React hooks** (useState, useEffect)
- **Custom hooks** for data fetching
- **Context** (if needed for global state)

No external state management library is used - React's built-in state management is sufficient.

## Styling

- **Tailwind CSS** with the green palette (`jade-*`; accent `#404E3B`, i.e. `jade-600`), white background, grey text. Chart colours come from `theme.ts`.
- **Tailwind Typography** for markdown content; custom CSS in `index.css`.

## TypeScript

The project uses TypeScript for type safety:
- Type definitions in `src/types/`
- API response types defined in API client files
- Component props are typed

## Development

### Running the Development Server

```bash
cd frontend
npm run dev
```

### Building for Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

### Linting

```bash
npm run lint
```

## Environment Variables

Frontend environment variables (prefixed with `VITE_`):
- `VITE_API_URL` - Backend API URL (default: http://localhost:8000)
- `VITE_API_BACKEND_URL` - Internal backend URL for Docker networking (dev only; the Vite dev server proxies `/api` to it)
- `VITE_GOOGLE_CLIENT_ID` - Google OAuth client id, baked in at build time

Production builds leave `VITE_API_BACKEND_URL` unset, so the API base is the relative `/api`: the backend serves the built app on the same origin ([ADR-008](../ADRs/adr-008-same-origin-frontend.md)). The service worker precaches the app shell only and never caches `/api` responses.

## Dependencies

Key dependencies:
- `react` & `react-dom` - React framework
- `react-router-dom` - Routing
- `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-link`, `@tiptap/extension-placeholder` - WYSIWYG editor
- `marked` - Markdown to HTML conversion
- `turndown` - HTML to Markdown conversion
- `react-markdown` - Markdown rendering (for preview)
- `recharts` - still a dependency; the metrics charts are hand-drawn SVG
- `@tanstack/react-table` - Headless table for the metrics grid
- `@react-oauth/google` - Google Sign-In integration
- `vite` - Build tool and dev server
- `tailwindcss` & `@tailwindcss/typography` - CSS framework and typography plugin
- `typescript` - Type safety

See `package.json` for the complete list of dependencies.

## Features

### Authentication

- Google Sign-In integration using @react-oauth/google
- Protected routes with automatic redirects
- User session management via useAuth hook
- Local environment support with mock authentication

### Journal Entries

- WYSIWYG markdown editor (TipTap) with automatic markdown conversion
- Create, edit, and delete entries with auto-save
- Local-first saving that works offline: edits go to an IndexedDB outbox and are synced by `src/sync/` (one request per entry, idempotent creates, conflict-safe updates). The header shows synced / syncing / saved on device / error. See [ADR-005](../ADRs/adr-005-offline-sync.md). Unit tests: `npm test` (vitest)
- Multiple entries per day with timestamps
- View entries by date with date navigation
- Calendar popup for date selection and navigation
- Manual save with Cmd/Ctrl+Enter keyboard shortcut

### Metrics

- Daily metrics: sleep (times, quality, naps, out of bed), productivity (paid/personal), physical activity, mood and mood volatility; entered in the pop-up, the check-in sheet or the grid.
- Charts on Overview, Sleep and Patterns (see Pages). Fitbit figures (steps, workouts, sleep stages, resting HR, HRV) appear only when the health store is connected.
- Editing grid (Metrics page → Edit in bulk), see [ADR-006](../ADRs/adr-006-metrics-grid.md):
  - Edit inline (type, Enter/F2, double-click, or tap a selected cell on a phone); arrows/Tab/Enter move, Esc cancels, Delete clears the selection (saved as null).
  - Copy and paste TSV (Excel, Google Sheets). One copied cell fills the selection. Blank pasted cells leave the stored value alone: only Delete or emptying a cell in the editor clears.
  - Validation lives in `src/utils/metricFields.ts` (one parse/format per field, mirroring the backend schema) and is shared by typing and paste. Invalid typed text is not saved; a paste with any invalid cell is rejected whole, with the bad cells highlighted.
  - Scales are whole numbers 1–7; productivity is 1–7 with decimals. Old stored values outside these rules show as stored, highlighted amber with the reason; a day holding one is not saved until that value is fixed or cleared (the row says why), since the full-day upsert would otherwise reject or clear it.
  - Times are typed as `23:15` / `11:15pm`; a bedtime from 15:00 onwards is the evening before, earlier is the day itself (as in the pop-up). A time on any other date shows, and can be typed, as `YYYY-MM-DD HH:mm`.
  - Each day saves through `metricsApi.saveDaily` (the same full-day upsert the pop-up uses), one save at a time per day, later edits coalesced. Each row shows saving / saved / retry; failed edits are kept (also across in-app navigation) until retried.
  - Naps and time asleep are read-only columns.

### Calendar

- The calendar page marks each day written / ratings / sleep known and shows whether each week's and month's reflection is read, due or missed; the popup from the DateHeader still jumps to a date.
