-- Google sends minutesToFallAsleep = 0 for every night, so sleep onset comes from the stage segments instead.
-- Additive view changes: new columns go at the end (create or replace keeps grants and dependent views).

create or replace view v_sleep_nights as
select
    p.civil_date                                                    as wake_date,
    p.point_key,
    p.start_time,
    p.end_time,
    coalesce((p.payload -> 'sleep' -> 'metadata' ->> 'mainSleep')::boolean, false) as main_sleep,
    p.payload -> 'sleep' ->> 'type'                                 as sleep_type,
    (p.payload -> 'sleep' -> 'summary' ->> 'minutesAsleep')::int    as minutes_asleep,
    (p.payload -> 'sleep' -> 'summary' ->> 'minutesAwake')::int     as minutes_awake,
    (p.payload -> 'sleep' -> 'summary' ->> 'minutesInSleepPeriod')::int as minutes_in_period,
    (p.payload -> 'sleep' -> 'summary' ->> 'minutesToFallAsleep')::int  as minutes_to_fall_asleep,
    stages.deep_minutes,
    stages.light_minutes,
    stages.rem_minutes,
    stages.awake_minutes,
    p.source,
    p.changed_at,
    rtrim(p.payload -> 'sleep' -> 'interval' ->> 'endUtcOffset', 's')::numeric as end_utc_offset_seconds,
    asleep.last_asleep_end,
    asleep.first_asleep_start,
    -- set on nights another app sent to Google (the Oura ring, 2023-24); Fitbit's own have no external id
    (p.payload -> 'sleep' -> 'metadata' ->> 'externalId') is not null as from_other_app
from data_points p
left join lateral (
    select
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'DEEP')  as deep_minutes,
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'LIGHT') as light_minutes,
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'REM')   as rem_minutes,
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'AWAKE') as awake_minutes
    from jsonb_array_elements(coalesce(p.payload -> 'sleep' -> 'summary' -> 'stagesSummary', '[]'::jsonb)) s
) stages on true
left join lateral (
    select max((s ->> 'endTime')::timestamptz) as last_asleep_end,
           min((s ->> 'startTime')::timestamptz) as first_asleep_start
    from jsonb_array_elements(coalesce(p.payload -> 'sleep' -> 'stages', '[]'::jsonb)) s
    where s ->> 'type' <> 'AWAKE'
) asleep on true
where p.data_type = 'sleep' and p.deleted_upstream_at is null;

-- sleep_onset ("asleep by") = first asleep stage; without stages, sleep_start + minutes to fall asleep.
create or replace view v_daily_summary as
with days as (
    select wake_date as civil_date from v_sleep_nights
    union select civil_date from v_daily_activity
    union select civil_date from v_daily_vitals
    union select civil_date from v_exercise_sessions
),
main_sleep as (
    select distinct on (wake_date) *
    from v_sleep_nights
    order by wake_date, main_sleep desc, minutes_asleep desc nulls last
),
exercise as (
    select civil_date, count(*) as sessions, sum(active_seconds) / 60 as active_minutes
    from v_exercise_sessions group by civil_date
)
select
    d.civil_date,
    s.start_time            as sleep_start,
    s.end_time              as sleep_end,
    s.minutes_asleep        as sleep_minutes_asleep,
    s.minutes_awake         as sleep_minutes_awake,
    s.deep_minutes          as sleep_deep_minutes,
    s.light_minutes         as sleep_light_minutes,
    s.rem_minutes           as sleep_rem_minutes,
    a.steps,
    a.distance_km,
    a.active_zone_minutes,
    a.active_kcal,
    a.total_kcal,
    a.heart_rate_avg,
    v.resting_heart_rate,
    v.hrv_avg_ms,
    v.spo2_avg_pct,
    v.respiratory_rate,
    v.vo2_max,
    e.sessions              as exercise_sessions,
    e.active_minutes        as exercise_minutes,
    s.minutes_to_fall_asleep as sleep_minutes_to_fall_asleep,
    s.minutes_in_period     as sleep_minutes_in_period,
    coalesce(
        s.first_asleep_start,
        s.start_time + make_interval(mins => s.minutes_to_fall_asleep)
    )                       as sleep_onset,
    s.last_asleep_end       as sleep_last_asleep_end,
    s.from_other_app        as sleep_from_other_app
from days d
left join main_sleep s on s.wake_date = d.civil_date
left join v_daily_activity a on a.civil_date = d.civil_date
left join v_daily_vitals v on v.civil_date = d.civil_date
left join exercise e on e.civil_date = d.civil_date;

-- One row per stage segment, so a consumer can apply its own rules for waking and naps.
create view v_sleep_segments as
select
    p.civil_date                                                    as wake_date,
    p.point_key,
    coalesce((p.payload -> 'sleep' -> 'metadata' ->> 'mainSleep')::boolean, false) as main_sleep,
    s ->> 'type'                                                    as segment_type,
    (s ->> 'startTime')::timestamptz                                as start_time,
    (s ->> 'endTime')::timestamptz                                  as end_time
from data_points p
cross join lateral jsonb_array_elements(coalesce(p.payload -> 'sleep' -> 'stages', '[]'::jsonb)) s
where p.data_type = 'sleep' and p.deleted_upstream_at is null;

grant select on v_sleep_segments to health_reader;
