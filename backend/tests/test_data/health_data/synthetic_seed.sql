-- Synthetic seed for consumer-app tests. Every value is made up; none comes from a real person.
-- Load into a fresh database after applying migrations/*.sql in order. Payloads mirror the API shapes the views parse.
--
-- 2000-07-03: main sleep with stages (wake-up date, BST offset; last asleep 05:50 UTC, awake in bed until 06:00), a nap, an exercise session (with elevation gain), vitals, activity rollups (with zone minutes).
-- 2000-07-04: steps but no sleep; one exercise session marked deleted upstream (hidden by the views).
-- recent_intraday: heart rate every 5 s through the 2000-07-03 run (11:00-11:30 UTC), 361 samples, compact format.
-- sync_runs: an older successful daily run, then a failed one (relative to now(), so the backup is not stale).

insert into data_points (data_type, point_key, civil_date, start_time, end_time, source, payload, payload_sha256) values
(
    'sleep', 'synthetic-sleep-main', '2000-07-03', '2000-07-02 22:00:00+00', '2000-07-03 06:00:00+00',
    null,
    '{"dataPointName": "synthetic-sleep-main", "sleep": {
        "interval": {"startTime": "2000-07-02T22:00:00Z", "startUtcOffset": "3600s",
                     "endTime": "2000-07-03T06:00:00Z", "endUtcOffset": "3600s"},
        "type": "STAGES", "stages": [
            {"type": "AWAKE", "startTime": "2000-07-02T22:00:00Z", "endTime": "2000-07-02T22:15:00Z"},
            {"type": "LIGHT", "startTime": "2000-07-02T22:15:00Z", "endTime": "2000-07-03T01:00:00Z"},
            {"type": "DEEP", "startTime": "2000-07-03T01:00:00Z", "endTime": "2000-07-03T02:20:00Z"},
            {"type": "REM", "startTime": "2000-07-03T02:20:00Z", "endTime": "2000-07-03T05:50:00Z"},
            {"type": "AWAKE", "startTime": "2000-07-03T05:50:00Z", "endTime": "2000-07-03T06:00:00Z"}],
        "metadata": {"stagesStatus": "SUCCEEDED", "processed": true, "mainSleep": true},
        "summary": {"minutesInSleepPeriod": "480", "minutesAsleep": "440", "minutesAwake": "40",
                    "minutesToFallAsleep": "15", "minutesAfterWakeUp": "5",
                    "stagesSummary": [{"type": "DEEP", "minutes": "80", "count": "4"},
                                      {"type": "LIGHT", "minutes": "250", "count": "20"},
                                      {"type": "REM", "minutes": "110", "count": "6"},
                                      {"type": "AWAKE", "minutes": "40", "count": "10"}]}}}',
    'synthetic-1'
),
(
    'sleep', 'synthetic-sleep-nap', '2000-07-03', '2000-07-03 13:00:00+00', '2000-07-03 13:40:00+00',
    null,
    '{"dataPointName": "synthetic-sleep-nap", "sleep": {
        "interval": {"startTime": "2000-07-03T13:00:00Z", "startUtcOffset": "3600s",
                     "endTime": "2000-07-03T13:40:00Z", "endUtcOffset": "3600s"},
        "type": "CLASSIC", "stages": [],
        "metadata": {"stagesStatus": "SUCCEEDED", "processed": true, "mainSleep": false},
        "summary": {"minutesInSleepPeriod": "40", "minutesAsleep": "35", "minutesAwake": "5",
                    "minutesToFallAsleep": "0", "minutesAfterWakeUp": "0", "stagesSummary": []}}}',
    'synthetic-2'
),
(
    'exercise', 'synthetic-exercise-run', '2000-07-03', '2000-07-03 11:00:00+00', '2000-07-03 11:30:00+00',
    '{"recordingMethod": "ACTIVELY_MEASURED", "device": {"displayName": "Synthetic Band"}, "platform": "FITBIT"}',
    '{"name": "synthetic-exercise-run",
      "dataSource": {"recordingMethod": "ACTIVELY_MEASURED", "device": {"displayName": "Synthetic Band"}, "platform": "FITBIT"},
      "exercise": {
        "interval": {"startTime": "2000-07-03T11:00:00Z", "startUtcOffset": "3600s",
                     "endTime": "2000-07-03T11:30:00Z", "endUtcOffset": "3600s"},
        "exerciseType": "RUNNING", "displayName": "Run", "activeDuration": "1800s",
        "metricsSummary": {"caloriesKcal": 250, "distanceMillimeters": 5000000, "steps": "5000",
                           "averageHeartRateBeatsPerMinute": "140", "activeZoneMinutes": "25",
                           "elevationGainMillimeters": 42500}}}',
    'synthetic-3'
),
(
    'exercise', 'synthetic-exercise-deleted', '2000-07-04', '2000-07-04 11:00:00+00', '2000-07-04 11:20:00+00',
    null,
    '{"name": "synthetic-exercise-deleted", "exercise": {
        "interval": {"startTime": "2000-07-04T11:00:00Z", "startUtcOffset": "3600s",
                     "endTime": "2000-07-04T11:20:00Z", "endUtcOffset": "3600s"},
        "exerciseType": "WALKING", "displayName": "Walk", "activeDuration": "1200s",
        "metricsSummary": {"caloriesKcal": 100}}}',
    'synthetic-4'
),
(
    'daily-resting-heart-rate', 'synthetic-rhr', '2000-07-03', null, null, null,
    '{"dailyRestingHeartRate": {"date": {"year": 2000, "month": 7, "day": 3}, "beatsPerMinute": "55"}}',
    'synthetic-5'
),
(
    'daily-heart-rate-variability', 'synthetic-hrv', '2000-07-03', null, null, null,
    '{"dailyHeartRateVariability": {"date": {"year": 2000, "month": 7, "day": 3},
        "averageHeartRateVariabilityMilliseconds": 40.5,
        "deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds": 45.5}}',
    'synthetic-6'
),
(
    'daily-oxygen-saturation', 'synthetic-spo2', '2000-07-03', null, null, null,
    '{"dailyOxygenSaturation": {"date": {"year": 2000, "month": 7, "day": 3}, "averagePercentage": 96.5}}',
    'synthetic-7'
),
(
    'daily-respiratory-rate', 'synthetic-resp', '2000-07-03', null, null, null,
    '{"dailyRespiratoryRate": {"date": {"year": 2000, "month": 7, "day": 3}, "breathsPerMinute": 15.5}}',
    'synthetic-8'
);

update data_points set deleted_upstream_at = now() where point_key = 'synthetic-exercise-deleted';

insert into daily_rollups (data_type, civil_date, payload, payload_sha256) values
(
    'steps', '2000-07-03',
    '{"civilStartTime": {"date": {"year": 2000, "month": 7, "day": 3}, "time": {}},
      "civilEndTime": {"date": {"year": 2000, "month": 7, "day": 4}, "time": {}},
      "steps": {"countSum": "10000"}}',
    'synthetic-r1'
),
(
    'distance', '2000-07-03',
    '{"civilStartTime": {"date": {"year": 2000, "month": 7, "day": 3}, "time": {}},
      "civilEndTime": {"date": {"year": 2000, "month": 7, "day": 4}, "time": {}},
      "distance": {"millimetersSum": "7500000"}}',
    'synthetic-r2'
),
(
    'heart-rate', '2000-07-03',
    '{"civilStartTime": {"date": {"year": 2000, "month": 7, "day": 3}, "time": {}},
      "civilEndTime": {"date": {"year": 2000, "month": 7, "day": 4}, "time": {}},
      "heartRate": {"beatsPerMinuteAvg": 70.5, "beatsPerMinuteMin": "50", "beatsPerMinuteMax": "150"}}',
    'synthetic-r3'
),
(
    'steps', '2000-07-04',
    '{"civilStartTime": {"date": {"year": 2000, "month": 7, "day": 4}, "time": {}},
      "civilEndTime": {"date": {"year": 2000, "month": 7, "day": 5}, "time": {}},
      "steps": {"countSum": "2000"}}',
    'synthetic-r4'
),
(
    'active-zone-minutes', '2000-07-03',
    '{"civilStartTime": {"date": {"year": 2000, "month": 7, "day": 3}, "time": {}},
      "civilEndTime": {"date": {"year": 2000, "month": 7, "day": 4}, "time": {}},
      "activeZoneMinutes": {"sumInFatBurnHeartZone": "10", "sumInCardioHeartZone": "20", "sumInPeakHeartZone": "6"}}',
    'synthetic-r5'
);

-- Compact rows are [start_epoch_s, end_epoch_s | null, source_index, bpm as a string]; 962622000 = 2000-07-03 11:00 UTC.
-- Made-up curve: a 5-minute ramp from 100 to 150 bpm, then 150 +/- 5.
insert into recent_intraday (data_type, civil_date, point_count, compact, payload_sha256)
select
    'heart-rate', '2000-07-03', count(*),
    jsonb_build_object(
        'fields', jsonb_build_array('beatsPerMinute'),
        'sources', jsonb_build_array(
            '{"recordingMethod": "PASSIVELY_MEASURED", "device": {"displayName": "Synthetic Band"}, "platform": "FITBIT"}'::jsonb
        ),
        'rows', jsonb_agg(jsonb_build_array(962622000 + i * 5, null, 0, bpm::text) order by i)
    ),
    'synthetic-i1'
from (
    select i, case when i < 60 then 100 + i * 50 / 60 else 150 + round(5 * sin(i / 10.0))::int end as bpm
    from generate_series(0, 360) as i
) samples;

insert into sync_runs (kind, started_at, finished_at, status, window_start, window_end, stats, error) values
('daily', now() - interval '12 hours', now() - interval '12 hours' + interval '2 minutes', 'success',
 '2000-07-02', '2000-07-05', '{}', null),
('daily', now() - interval '1 hour', now() - interval '1 hour' + interval '1 minute', 'failed',
 '2000-07-02', '2000-07-05', '{}', 'synthetic failure: upstream returned HTTP 503');
