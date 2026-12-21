-- Intraday heart rate for consumer apps: one row per sample, from recent_intraday (kept RECENT_DAYS, 30).
-- recent_intraday.compact rows are [start_epoch_s, end_epoch_s | null, source_index, *values in `fields` order];
-- bpm is found by name in `fields`, and values may be strings or numbers as the API sent them.
-- Filter on civil_date first: it is recent_intraday's key, so only those days' rows are expanded.

create view v_recent_heart_rate as
select
    r.civil_date,
    to_timestamp((sample ->> 0)::bigint)                    as sample_time,
    round((sample ->> (3 + bpm_field.idx))::numeric)::int   as bpm
from recent_intraday r
cross join lateral (
    select (f.ord - 1)::int as idx
    from jsonb_array_elements_text(r.compact -> 'fields') with ordinality as f(name, ord)
    where f.name = 'beatsPerMinute'
) bpm_field
cross join lateral jsonb_array_elements(r.compact -> 'rows') as sample
where r.data_type = 'heart-rate'
  and sample ->> 0 is not null
  and sample ->> (3 + bpm_field.idx) is not null;

grant select on v_recent_heart_rate to health_reader;
