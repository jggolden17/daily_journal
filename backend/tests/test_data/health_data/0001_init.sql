-- Core tables. Neon holds compact, query-ready data; the full raw copy lives in the archive (bucket).

create table data_points (
    data_type           text        not null,
    point_key           text        not null,  -- upstream name, or a hash of type + time + source
    civil_date          date        not null,  -- local date; sleep uses the wake-up date
    start_time          timestamptz,
    end_time            timestamptz,
    source              jsonb,
    payload             jsonb       not null,  -- the data point exactly as the API returned it
    payload_sha256      text        not null,
    first_synced_at     timestamptz not null default now(),
    last_synced_at      timestamptz not null default now(),
    changed_at          timestamptz not null default now(),
    deleted_upstream_at timestamptz,           -- set when a re-sync no longer returns the point
    primary key (data_type, point_key)
);
create index data_points_type_date on data_points (data_type, civil_date);

create table daily_rollups (
    data_type      text        not null,
    civil_date     date        not null,
    payload        jsonb       not null,       -- one dailyRollUp entry as returned
    payload_sha256 text        not null,
    first_synced_at timestamptz not null default now(),
    last_synced_at  timestamptz not null default now(),
    changed_at      timestamptz not null default now(),
    primary key (data_type, civil_date)
);

-- High-volume intraday data for the last N days only, compacted to one row per type and day:
-- {"fields": [...], "rows": [[start_epoch_s, end_epoch_s|null, value...], ...], "sources": [...]}
create table recent_intraday (
    data_type      text        not null,
    civil_date     date        not null,
    point_count    integer     not null,
    compact        jsonb       not null,
    payload_sha256 text        not null,
    synced_at      timestamptz not null default now(),
    primary key (data_type, civil_date)
);

create table archive_objects (
    data_type   text        not null,
    civil_date  date        not null,
    uri         text        not null,
    point_count integer     not null,
    sha256      text        not null,
    size_bytes  integer     not null,
    written_at  timestamptz not null default now(),
    primary key (data_type, civil_date)
);

create table sync_runs (
    id           bigint generated always as identity primary key,
    kind         text        not null check (kind in ('daily', 'backfill', 'prune')),
    started_at   timestamptz not null default now(),
    finished_at  timestamptz,
    status       text        not null default 'running' check (status in ('running', 'success', 'partial', 'failed')),
    window_start date,
    window_end   date,                          -- exclusive
    stats        jsonb       not null default '{}'::jsonb,
    error        text
);

-- Backfill resumes by skipping chunks already completed.
create table backfill_chunks (
    data_type    text        not null,
    window_start date        not null,
    window_end   date        not null,
    point_count  integer     not null,
    completed_at timestamptz not null default now(),
    primary key (data_type, window_start, window_end)
);
