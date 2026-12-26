# ADR-007: Fitbit health data in the journal

>**What:** how the journal uses Fitbit data (sleep, activity, vitals) from the separate health_data store  
>**Status:** Decided  
>**Date:** 2026-12-20  
>**Outcome:** fill-when-empty copy of the fields the user can type (sleep times, naps), with a per-field source marker; read everything else live from the store's views

## Requirements

- Fitbit sleep fills in by itself; the user can override, and an override always wins (G1). Never overwrite data the user already has.
- Steps, workouts and vitals visible on the day and later in charts (G2, M2); "done" for a day counts Fitbit sleep (F6).
- Fitbit data comes from the health_data repo's Neon database (Google Health API sync, raw archive in GCS), shared by several personal apps. Its `v_*` views are its stable interface; the journal reads them through a read-only role.
- Near-zero cost; the journal must keep working when the store is down.

## Options considered

### considered and immediately rejected

- Syncing from Google in the journal itself: health_data already does it, with the raw archive.
- Copying everything from the store: a second backup of the health data, which nobody wants.
- Reading long history from the GCS archive or BigQuery by default: needlessly expensive; the store keeps daily values in Neon for good.

### potentials

- Read-through: store only manual values, merge Fitbit values on every read.
- Fill-when-empty: copy the typeable fields into the journal's metrics row when empty; read the rest live.

## Read-through

Pros:
- No copy, Fitbit revisions show at once.

Cons:
- Every day view, calendar and chart depends on a second database (Neon cold starts); whole-day saves from the pop-up and grid would either copy Fitbit values into manual columns or need ghost values throughout the UI.

## Fill-when-empty (chosen)

Pros:
- The journal's own data stays complete: calendar, "done" levels and charts read one database.
- Saves, offline queue and backups work unchanged.

Cons:
- A copy can go stale when Fitbit revises a night; handled by the source marker below.

## Conclusion

- `journal.metrics.field_sources` marks `asleep_by`, `awoke_at` and `naps` as `google` or `manual`; no entry means the value predates tracking and is the user's.
- A fill sets empty, unmarked fields and refreshes `google` ones; it never touches `manual` or untracked values, and never clears a value.
- A save keeps the marker of a value resent unchanged (compared to the minute), marks a changed value `manual`, and keeps a Fitbit value when an empty one is sent over it (a page loaded before a fill would otherwise wipe it). Clearing one's own value drops its marker, so Fitbit can fill it again.
- Fills run on opening a recent day (frontend, background), on a schedule after each health_data sync (`api.jobs.health_fill`, Cloud Run job), and once over all history.
- A fill clears a Fitbit out-of-bed time that comes before the day's new wake time: it is left from a night first synced half-finished.
- "Re-fetch from Fitbit" (morning check-in, metrics pop-up, sleep page) fills the day, then starts health_data's own sync job through the Cloud Run API, since the store only has what its last scheduled sync fetched. The app fills again every few seconds until the day changes or the store's `last_success_at` moves (`utils/sleepRefresh.ts`). It keeps the rule above: the user's own times stay.
- Display-only figures (`/health-data/daily`) are read live with a short timeout; the store being down hides them and shows a warning.
- Only the user named by `HEALTH_DATA_USER_EMAIL` gets any health data.
- Long timelines read Neon's daily views; the archive and BigQuery are never a default read path.
