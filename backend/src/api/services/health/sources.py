"""Rules for health-fillable metrics: what a fill from Fitbit may change, and what a save by the user does.

`field_sources` on a metrics row maps a field to "google" (Fitbit), "oura" (the Oura ring, by way of Google) or
"manual" (the user's own). Every value has an entry; one without would count as the user's own.
"""

import datetime as dt
from dataclasses import dataclass
from typing import Any, Final
from zoneinfo import ZoneInfo

from api.services.health.nights import MIN_SLEEP, Sleep, Span, split_sleeps
from api.services.health.reader import HealthDay, HealthNap

GOOGLE: Final = "google"
OURA: Final = "oura"
MANUAL: Final = "manual"

IMPORTED: Final = frozenset({GOOGLE, OURA})

FILLABLE_FIELDS: Final = ("asleep_by", "went_to_bed_at", "awoke_at", "out_of_bed_at", "awake_periods", "naps")
# Fields holding a list of spells. The user can say there are none: an empty list, unlike null, is an answer.
_LIST_FIELDS: Final = frozenset({"awake_periods", "naps"})

# A shorter awake spell at either end of the night is not counted as lying in bed awake.
_MIN_AWAKE_IN_BED: Final = dt.timedelta(minutes=1)


@dataclass(frozen=True, slots=True)
class FieldUpdate:
    values: dict[str, Any]
    field_sources: dict[str, str]


def _is_empty(value: Any) -> bool:
    return value is None or value == []


def _parse_dt(value: Any) -> dt.datetime | None:
    if value is None:
        return None
    if isinstance(value, dt.datetime):
        parsed = value
    else:
        parsed = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    # Times are entered and shown to the minute; seconds must not make an untouched value look edited.
    return parsed.astimezone(dt.timezone.utc).replace(second=0, microsecond=0)


def _normalise(field: str, value: Any) -> Any:
    if _is_empty(value):
        return None
    if field == "naps":
        return tuple(
            (_parse_dt(nap.get("asleep_at")), _parse_dt(nap.get("awoke_at")), nap.get("quality"))
            for nap in value
        )
    if field == "awake_periods":
        return tuple((_parse_dt(spell.get("awake_from")), _parse_dt(spell.get("awake_to"))) for spell in value)
    return _parse_dt(value)


def same_value(field: str, left: Any, right: Any) -> bool:
    """Say whether two values of a fillable field are the same as the user sees them (to the minute)."""
    return _normalise(field, left) == _normalise(field, right)


def _asleep_spans(day: HealthDay) -> list[Span]:
    spans = [Span(start=stage.start, end=stage.end) for stage in day.stages if stage.asleep]

    def has_stages(start: dt.datetime, end: dt.datetime) -> bool:
        return any(start <= span.start < end for span in spans)

    def is_long_enough(nap: HealthNap) -> bool:
        return nap.minutes_asleep is None or dt.timedelta(minutes=nap.minutes_asleep) >= MIN_SLEEP

    unstaged = [
        Span(start=nap.asleep_at, end=nap.awoke_at)
        for nap in day.naps
        if is_long_enough(nap=nap) and not has_stages(start=nap.asleep_at, end=nap.awoke_at)
    ]
    if day.sleep_onset is not None and day.sleep_end is not None:
        if not has_stages(start=day.sleep_onset, end=day.sleep_end):
            unstaged.append(Span(start=day.sleep_onset, end=day.sleep_last_asleep_end or day.sleep_end))
    return spans + unstaged


def night_and_naps(day: HealthDay, zone: ZoneInfo) -> tuple[Sleep | None, list[Sleep]]:
    """Return a day's main sleep (None if only naps were recorded) and its naps, by the user's rules."""
    sleeps = split_sleeps(asleep=_asleep_spans(day=day), wake_date=day.date, zone=zone)
    if day.sleep_end is None or not sleeps:
        return None, sleeps
    night = max(sleeps, key=lambda sleep: sleep.asleep_for)
    return night, [sleep for sleep in sleeps if sleep is not night]


def _went_to_bed(day: HealthDay, night: Sleep, naps: list[Sleep]) -> dt.datetime | None:
    """Return when the record holding the night's first sleep began, or None if that says nothing about lying awake."""
    records = [(day.sleep_start, day.sleep_end), *((nap.asleep_at, nap.awoke_at) for nap in day.naps)]
    start = min((start for start, end in records if start and end and start <= night.start < end), default=None)
    if start is None or night.start - start < _MIN_AWAKE_IN_BED:
        return None
    # A nap in between: the user was not trying to sleep the whole time.
    return None if any(start <= nap.start < night.start for nap in naps) else start


def google_values(day: HealthDay, zone: ZoneInfo) -> dict[str, Any]:
    """Return the fillable values Google has for a day, in the journal's storage shape; absent fields are left out.

    An empty `awake_periods` or `naps` means Google has the night and there were none.
    """
    values: dict[str, Any] = {}
    night, naps = night_and_naps(day=day, zone=zone)
    if night is not None:
        values["asleep_by"] = night.start
        went_to_bed = _went_to_bed(day=day, night=night, naps=naps)
        if went_to_bed is not None:
            values["went_to_bed_at"] = went_to_bed
        records = [(day.sleep_onset, day.sleep_end), *((nap.asleep_at, nap.awoke_at) for nap in day.naps)]
        got_up = max((end for start, end in records if start and end and start < night.end <= end), default=night.end)
        # A night that ends awake in bed: woke when the last stretch ended, got up when the record ends.
        if got_up - night.end >= _MIN_AWAKE_IN_BED:
            values["awoke_at"] = night.end
            values["out_of_bed_at"] = got_up
        else:
            values["awoke_at"] = got_up
        values["awake_periods"] = [
            {"awake_from": spell.start.isoformat(), "awake_to": spell.end.isoformat()} for spell in night.awake
        ]
    if naps or night is not None:
        values["naps"] = [
            {"asleep_at": nap.start.isoformat(), "awoke_at": nap.end.isoformat(), "quality": None} for nap in naps
        ]
    return values


def _fitting(field: str, spells: list[dict[str, Any]], asleep_by: Any, awoke_at: Any) -> list[dict[str, Any]]:
    """Keep the awake periods inside the night as stored and the naps outside it: the user may have typed its times."""
    asleep, awoke = _parse_dt(asleep_by), _parse_dt(awoke_at)
    if field == "awake_periods":
        return [
            spell
            for spell in spells
            if asleep is not None
            and awoke is not None
            and asleep < _parse_dt(spell["awake_from"])
            and _parse_dt(spell["awake_to"]) < awoke
        ]
    return [
        nap
        for nap in spells
        if awoke is None
        or _parse_dt(nap["asleep_at"]) >= awoke
        or (asleep is not None and _parse_dt(nap["awoke_at"]) <= asleep)
    ]


def _drop_misplaced(values: dict[str, Any], stored: dict[str, Any], sources: dict[str, str]) -> None:
    """Clear an imported bedtime after falling asleep, or out-of-bed time before waking, once other times have moved."""

    def effective(field: str) -> dt.datetime | None:
        return _parse_dt(values.get(field, stored.get(field)))

    for earlier, later, imported in (
        ("went_to_bed_at", "asleep_by", "went_to_bed_at"),
        ("awoke_at", "out_of_bed_at", "out_of_bed_at"),
    ):
        first, second = effective(earlier), effective(later)
        if sources.get(imported) in IMPORTED and first is not None and second is not None and second < first:
            values[imported] = None
            sources.pop(imported)


def plan_fill(
    stored: dict[str, Any], sources: dict[str, str] | None, google: dict[str, Any], source: str = GOOGLE
) -> FieldUpdate | None:
    """Return what a fill from Google changes on a metrics row, or None if nothing.

    `source` is who recorded the night. Fills a field that is empty and not the user's, and refreshes an imported
    one. Never touches a field the user owns, and never clears a value because Google no longer has one, except
    awake periods and naps once it has the night without them. Skips an out-of-bed time that would come before the
    day's wake time (e.g. one the user typed later than Fitbit's), or a bedtime after falling asleep, and clears a
    stored imported one that now does (left from a night first synced half-finished).
    """
    current_sources = dict(sources or {})
    values: dict[str, Any] = {}

    def effective(field: str) -> Any:
        return values.get(field, stored.get(field))

    for field in FILLABLE_FIELDS:
        if field not in google:
            continue
        owner = current_sources.get(field)
        if owner == MANUAL:
            continue
        if owner is None and not _is_empty(stored.get(field)):
            continue
        # The night's times come earlier in FILLABLE_FIELDS, so their values after this fill are known here.
        new = google[field]
        if field in _LIST_FIELDS:
            new = _fitting(field=field, spells=new, asleep_by=effective("asleep_by"), awoke_at=effective("awoke_at"))
        if field == "out_of_bed_at":
            awoke = _parse_dt(effective("awoke_at"))
            if awoke is not None and _parse_dt(new) < awoke:
                continue
        if field == "went_to_bed_at":
            asleep = _parse_dt(effective("asleep_by"))
            if asleep is not None and _parse_dt(new) > asleep:
                continue
        if not same_value(field, stored.get(field), new):
            values[field] = None if _is_empty(new) else new
        if _is_empty(new):
            current_sources.pop(field, None)
        else:
            current_sources[field] = source
    _drop_misplaced(values=values, stored=stored, sources=current_sources)
    if not values and current_sources == (sources or {}):
        return None
    return FieldUpdate(values=values, field_sources=current_sources)


def apply_user_save(stored: dict[str, Any] | None, sources: dict[str, str] | None, incoming: dict[str, Any]) -> FieldUpdate:
    """Return the values and field sources to write when the user saves fillable fields.

    `incoming` holds only the fields the save sets. A value resent unchanged keeps its source. A changed value
    becomes the user's. A null sent over an imported value keeps the imported one: whole-day saves from a page
    loaded before a fill would otherwise wipe it (to replace an imported time, type another). An empty list of awake
    periods or naps is the user saying there were none, and is kept as theirs. An imported out-of-bed time before a wake
    time the user types, or bedtime after a time they fell asleep, is cleared, even when the save does not send it.
    """
    current_sources = dict(sources or {})
    values: dict[str, Any] = {}
    for field in FILLABLE_FIELDS:
        if field not in incoming:
            continue
        new = incoming[field]
        old = None if stored is None else stored.get(field)
        source = current_sources.get(field)
        if stored is not None and same_value(field, old, new):
            values[field] = old if source in IMPORTED else new
            continue
        if source in IMPORTED and new is None:
            values[field] = old
            continue
        values[field] = new
        if new is None:
            current_sources.pop(field, None)
        else:
            current_sources[field] = MANUAL
    _drop_misplaced(values=values, stored=stored or {}, sources=current_sources)
    return FieldUpdate(values=values, field_sources=current_sources)
