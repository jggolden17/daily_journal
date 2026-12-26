-- Additive view changes: new columns go at the end (create or replace keeps grants and dependent views).

-- azm_*_minutes: the active-zone-minutes rollup per heart rate zone. These are Active Zone Minutes as credited, not
-- minutes in the zone: each cardio or peak minute earns 2 (the API's ActiveZoneMinutes.activeZoneMinutes is 1 for
-- fat burn, 2 for cardio and peak, and the rollup sums it per zone). Their sum is active_zone_minutes.
create or replace view v_daily_activity as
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
    max(last_synced_at)                                                                                              as last_synced_at,
    max((payload -> 'activeZoneMinutes' ->> 'sumInFatBurnHeartZone')::int)
                                                                   filter (where data_type = 'active-zone-minutes')  as azm_fat_burn_minutes,
    max((payload -> 'activeZoneMinutes' ->> 'sumInCardioHeartZone')::int)
                                                                   filter (where data_type = 'active-zone-minutes')  as azm_cardio_minutes,
    max((payload -> 'activeZoneMinutes' ->> 'sumInPeakHeartZone')::int)
                                                                   filter (where data_type = 'active-zone-minutes')  as azm_peak_minutes
from daily_rollups
group by civil_date;

-- elevation_gain_m: exercise.metricsSummary.elevationGainMillimeters (optional; null when the session has none).
create or replace view v_exercise_sessions as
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
    p.changed_at,
    (p.payload -> 'exercise' -> 'metricsSummary' ->> 'elevationGainMillimeters')::numeric / 1e3 as elevation_gain_m
from data_points p
where p.data_type = 'exercise' and p.deleted_upstream_at is null;
