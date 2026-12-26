"""Rules for health-fillable metrics: what a fill from Fitbit may change, and what a save by the user does.

`field_sources` on a metrics row maps a field to "google" (filled from Fitbit) or "manual" (the user's own).
A field with no entry predates tracking and counts as the user's own when it has a value.
"""

import datetime as dt
from dataclasses import dataclass
from typing import Any, Final

from api.services.health.reader import HealthDay

GOOGLE: Final = "google"
MANUAL: Final = "manual"

FILLABLE_FIELDS: Final = ("asleep_by", "awoke_at", "out_of_bed_at", "naps")

# A shorter awake spell at the end of the night is not counted as lying in bed after waking.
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
    return _parse_dt(value)


def same_value(field: str, left: Any, right: Any) -> bool:
    """Say whether two values of a fillable field are the same as the user sees them (to the minute)."""
    return _normalise(field, left) == _normalise(field, right)


def google_values(day: HealthDay) -> dict[str, Any]:
    """Return the fillable values Fitbit has for a day, in the journal's storage shape; absent fields are left out."""
    values: dict[str, Any] = {}
    if day.sleep_onset is not None:
        values["asleep_by"] = day.sleep_onset
    if day.sleep_end is not None:
        last_asleep = day.sleep_last_asleep_end
        # A night that ends awake in bed: woke at the last asleep stage's end, got up when the sleep log ends.
        if last_asleep is not None and day.sleep_end - last_asleep >= _MIN_AWAKE_IN_BED:
            values["awoke_at"] = last_asleep
            values["out_of_bed_at"] = day.sleep_end
        else:
            values["awoke_at"] = day.sleep_end
    if day.naps:
        values["naps"] = [
            {"asleep_at": nap.asleep_at.isoformat(), "awoke_at": nap.awoke_at.isoformat(), "quality": None}
            for nap in day.naps
        ]
    return values


def plan_fill(stored: dict[str, Any], sources: dict[str, str] | None, google: dict[str, Any]) -> FieldUpdate | None:
    """Return what a fill from Fitbit changes on a metrics row, or None if nothing.

    Fills a field that is empty and not the user's, and refreshes one still marked as from Fitbit.
    Never touches a field the user owns, and never clears a value because Fitbit no longer has one. Skips an
    out-of-bed time that would come before the day's wake time (e.g. one the user typed later than Fitbit's), and
    clears a stored one from Fitbit that now does (left from a night first synced half-finished).
    """
    current_sources = dict(sources or {})
    values: dict[str, Any] = {}
    for field in FILLABLE_FIELDS:
        if field not in google:
            continue
        source = current_sources.get(field)
        if source == MANUAL:
            continue
        if source is None and not _is_empty(stored.get(field)):
            continue
        if source == GOOGLE and same_value(field, stored.get(field), google[field]):
            continue
        if field == "out_of_bed_at":
            # awoke_at comes earlier in FILLABLE_FIELDS, so its value after this fill is known here.
            awoke = _parse_dt(values.get("awoke_at", stored.get("awoke_at")))
            if awoke is not None and _parse_dt(google[field]) < awoke:
                continue
        values[field] = google[field]
        current_sources[field] = GOOGLE
    if current_sources.get("out_of_bed_at") == GOOGLE and "out_of_bed_at" not in values:
        awoke = _parse_dt(values.get("awoke_at", stored.get("awoke_at")))
        out_of_bed = _parse_dt(stored.get("out_of_bed_at"))
        if awoke is not None and out_of_bed is not None and out_of_bed < awoke:
            values["out_of_bed_at"] = None
            current_sources.pop("out_of_bed_at")
    if not values:
        return None
    return FieldUpdate(values=values, field_sources=current_sources)


def apply_user_save(stored: dict[str, Any] | None, sources: dict[str, str] | None, incoming: dict[str, Any]) -> FieldUpdate:
    """Return the values and field sources to write when the user saves fillable fields.

    `incoming` holds only the fields the save sets. A value resent unchanged keeps its source. A changed value
    becomes the user's. An empty value sent over one from Fitbit keeps Fitbit's value: whole-day saves from a page
    loaded before a fill would otherwise wipe it (to replace a Fitbit value, type another). A Fitbit out-of-bed time
    that comes before a wake time the user types is cleared, even when the save does not send it.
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
            values[field] = old if source == GOOGLE else new
            continue
        if source == GOOGLE and _is_empty(new):
            values[field] = old
            continue
        values[field] = new
        if _is_empty(new):
            current_sources.pop(field, None)
        else:
            current_sources[field] = MANUAL
    if current_sources.get("awoke_at") == MANUAL and current_sources.get("out_of_bed_at") == GOOGLE:
        stored_values = stored or {}
        awoke = _parse_dt(values.get("awoke_at", stored_values.get("awoke_at")))
        out_of_bed = _parse_dt(values.get("out_of_bed_at", stored_values.get("out_of_bed_at")))
        if awoke is not None and out_of_bed is not None and out_of_bed < awoke:
            values["out_of_bed_at"] = None
            current_sources.pop("out_of_bed_at")
    return FieldUpdate(values=values, field_sources=current_sources)
