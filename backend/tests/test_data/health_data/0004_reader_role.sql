-- Read-only access for consumer apps: SELECT on the v_* views only, never on the tables.
-- The views are not security_invoker, so they read the tables with their owner's privileges.
-- Login roles (with passwords) are created by hand as members of health_reader; see README "For consumers".
-- Any later migration that adds a view must grant select on it to health_reader.

do $$
begin
    if not exists (select from pg_roles where rolname = 'health_reader') then
        create role health_reader nologin;
    end if;
end
$$;

grant usage on schema public to health_reader;

grant select on
    v_sleep_nights,
    v_exercise_sessions,
    v_daily_activity,
    v_daily_vitals,
    v_daily_summary,
    v_sync_health
to health_reader;
