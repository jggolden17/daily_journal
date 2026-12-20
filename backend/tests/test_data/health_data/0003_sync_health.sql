-- One row describing whether the backup is healthy, for apps to show a warning when it is not.
create view v_sync_health as
select
    (select max(finished_at) from sync_runs where kind = 'daily' and status = 'success') as last_success_at,
    (select status from sync_runs where kind = 'daily' order by id desc limit 1)          as last_daily_status,
    (select error from sync_runs where kind = 'daily' order by id desc limit 1)           as last_daily_error,
    (select max(wake_date) from v_sleep_nights)                                           as latest_sleep_date,
    (select max(civil_date) from daily_rollups where data_type = 'steps')                 as latest_steps_date,
    coalesce(
        (select max(finished_at) from sync_runs where kind = 'daily' and status = 'success')
            < now() - interval '36 hours',
        true
    )                                                                                     as is_stale;
