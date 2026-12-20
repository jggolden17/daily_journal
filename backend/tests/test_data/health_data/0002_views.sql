-- Read interface for consumer apps (daily_journal and others). Apps read these views, not the raw tables.
-- Numbers arrive from the API as strings, hence the casts.

create view v_sleep_nights as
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
    p.changed_at
from data_points p
left join lateral (
    select
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'DEEP')  as deep_minutes,
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'LIGHT') as light_minutes,
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'REM')   as rem_minutes,
        sum((s ->> 'minutes')::int) filter (where s ->> 'type' = 'AWAKE') as awake_minutes
    from jsonb_array_elements(coalesce(p.payload -> 'sleep' -> 'summary' -> 'stagesSummary', '[]'::jsonb)) s
) stages on true
where p.data_type = 'sleep' and p.deleted_upstream_at is null;

create view v_exercise_sessions as
select
    p.civil_date,
    p.point_key,
    p.start_time,
    p.end_time,
    p.payload -> 'exercise' ->> 'exerciseType'                                   as exercise_type,
    p.payload -> 'exercise' ->> 'displayName'                                    as display_name,
    rtrim(p.payload -> 'exercise' ->> 'activeDuration', 's')::numeric            as active_seconds,
    (p.payload -> 'exercise' -> 'metricsSummary' ->> 'caloriesKcal')::numeric   as calories_kcal,
    (p.payload -> 'exercise' -> 'metricsSummary' ->> 'distanceMillimeters')::numeric / 1e6 as distance_km,
    (p.payload -> 'exercise' -> 'metricsSummary' ->> 'steps')::int               as steps,
    (p.payload -> 'exercise' -> 'metricsSummary' ->> 'averageHeartRateBeatsPerMinute')::int as avg_heart_rate,
    (p.payload -> 'exercise' -> 'metricsSummary' ->> 'activeZoneMinutes')::int   as active_zone_minutes,
    p.source,
    p.changed_at
from data_points p
where p.data_type = 'exercise' and p.deleted_upstream_at is null;

create view v_daily_activity as
select
    civil_date,
    max((payload -> 'steps' ->> 'countSum')::bigint)               filter (where data_type = 'steps')                as steps,
    max((payload -> 'distance' ->> 'millimetersSum')::numeric / 1e6) filter (where data_type = 'distance')          as distance_km,
    max((payload -> 'activeEnergyBurned' ->> 'kcalSum')::numeric)  filter (where data_type = 'active-energy-burned') as active_kcal,
    max((payload -> 'totalCalories' ->> 'kcalSum')::numeric)       filter (where data_type = 'total-calories')       as total_kcal,
    max((payload -> 'heartRate' ->> 'beatsPerMinuteAvg')::numeric) filter (where data_type = 'heart-rate')           as heart_rate_avg,
    max((payload -> 'heartRate' ->> 'beatsPerMinuteMin')::int)     filter (where data_type = 'heart-rate')           as heart_rate_min,
    max((payload -> 'heartRate' ->> 'beatsPerMinuteMax')::int)     filter (where data_type = 'heart-rate')           as heart_rate_max,
    max(coalesce((payload -> 'activeZoneMinutes' ->> 'sumInFatBurnHeartZone')::int, 0)
        + coalesce((payload -> 'activeZoneMinutes' ->> 'sumInCardioHeartZone')::int, 0)
        + coalesce((payload -> 'activeZoneMinutes' ->> 'sumInPeakHeartZone')::int, 0))
                                                                   filter (where data_type = 'active-zone-minutes')  as active_zone_minutes,
    max(last_synced_at)                                                                                              as last_synced_at
from daily_rollups
group by civil_date;

create view v_daily_vitals as
select
    civil_date,
    max((payload -> 'dailyRestingHeartRate' ->> 'beatsPerMinute')::int)
        filter (where data_type = 'daily-resting-heart-rate')                              as resting_heart_rate,
    max((payload -> 'dailyHeartRateVariability' ->> 'averageHeartRateVariabilityMilliseconds')::numeric)
        filter (where data_type = 'daily-heart-rate-variability')                          as hrv_avg_ms,
    max((payload -> 'dailyHeartRateVariability' ->> 'deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds')::numeric)
        filter (where data_type = 'daily-heart-rate-variability')                          as hrv_deep_sleep_rmssd_ms,
    max((payload -> 'dailyOxygenSaturation' ->> 'averagePercentage')::numeric)
        filter (where data_type = 'daily-oxygen-saturation')                               as spo2_avg_pct,
    max((payload -> 'dailyRespiratoryRate' ->> 'breathsPerMinute')::numeric)
        filter (where data_type = 'daily-respiratory-rate')                                as respiratory_rate,
    max((payload -> 'dailyVo2Max' ->> 'vo2Max')::numeric)
        filter (where data_type = 'daily-vo2-max')                                         as vo2_max,
    max(payload -> 'dailyVo2Max' ->> 'cardioFitnessLevel')
        filter (where data_type = 'daily-vo2-max')                                         as cardio_fitness_level,
    max((payload -> 'dailySleepTemperatureDerivations' ->> 'nightlyTemperatureCelsius')::numeric)
        filter (where data_type = 'daily-sleep-temperature-derivations')                   as nightly_temperature_c,
    max((payload -> 'dailySleepTemperatureDerivations' ->> 'baselineTemperatureCelsius')::numeric)
        filter (where data_type = 'daily-sleep-temperature-derivations')                   as baseline_temperature_c
from data_points
where data_type like 'daily-%' and deleted_upstream_at is null
group by civil_date;

-- One row per day with any data: the journal's main read (G1/G2/F6).
create view v_daily_summary as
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
    e.active_minutes        as exercise_minutes
from days d
left join main_sleep s on s.wake_date = d.civil_date
left join v_daily_activity a on a.civil_date = d.civil_date
left join v_daily_vitals v on v.civil_date = d.civil_date
left join exercise e on e.civil_date = d.civil_date;
