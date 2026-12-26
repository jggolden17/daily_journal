import datetime as dt
import uuid
from typing import Optional
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator, model_validator


# Write schemas reject unknown fields: a frontend sending a field this backend doesn't know (e.g. a newer field
# deployed against an older image) must fail loudly, not be dropped silently.
_FORBID_EXTRA = ConfigDict(extra="forbid")


def _serialize_naps_for_db(naps: list | None) -> list[dict] | None:
    """Convert naps to JSONB-serializable list of dicts (ISO datetimes, quality int or None)."""
    if naps is None:
        return None
    result = []
    for n in naps:
        if hasattr(n, "model_dump"):
            d = n.model_dump()
        else:
            d = dict(n) if isinstance(n, dict) else {}
        asleep_at = d.get("asleep_at")
        awoke_at = d.get("awoke_at")
        if hasattr(asleep_at, "isoformat"):
            asleep_at = asleep_at.isoformat()
        if hasattr(awoke_at, "isoformat"):
            awoke_at = awoke_at.isoformat()
        result.append({"asleep_at": asleep_at, "awoke_at": awoke_at, "quality": d.get("quality")})
    return result


class NapSchema(BaseModel):
    """Schema for a single nap entry (asleep_at, awoke_at, quality)."""

    asleep_at: dt.datetime
    awoke_at: dt.datetime
    quality: int | None = Field(None, ge=1, le=7)


class NapInputSchema(NapSchema):
    """A nap as sent by a client: unknown fields are rejected."""

    model_config = _FORBID_EXTRA


class AwakePeriodSchema(BaseModel):
    """A spell awake within the night's sleep."""

    awake_from: dt.datetime
    awake_to: dt.datetime


class AwakePeriodInputSchema(AwakePeriodSchema):
    """An awake period as sent by a client: unknown fields and an end before its start are rejected."""

    model_config = _FORBID_EXTRA

    @model_validator(mode="after")
    def _check_order(self) -> "AwakePeriodInputSchema":
        if self.awake_to <= self.awake_from:
            raise ValueError("awake_to must be after awake_from")
        return self


class _SleepInput(BaseModel):
    """Sleep fields every write schema takes."""

    went_to_bed_at: Optional[dt.datetime] = Field(None, description="When the user started trying to sleep")
    awake_periods: Optional[list[AwakePeriodInputSchema]] = None
    timezone: Optional[str] = Field(None, description="IANA name, e.g. Europe/Madrid; null for Europe/London")

    @field_serializer("awake_periods")
    def _serialize_awake_periods(self, awake_periods: Optional[list[AwakePeriodInputSchema]]) -> list[dict] | None:
        if awake_periods is None:
            return None
        return [
            {"awake_from": spell.awake_from.isoformat(), "awake_to": spell.awake_to.isoformat()} for spell in awake_periods
        ]

    @field_validator("timezone")
    @classmethod
    def _check_timezone(cls, value: str | None) -> str | None:
        if value is not None and value not in available_timezones():
            raise ValueError(f"unknown time zone {value!r}")
        return value


class MetricSchema(BaseModel):
    """Response schema for metric data"""

    id: uuid.UUID
    thread_id: uuid.UUID
    date: Optional[dt.date] = None
    asleep_by: dt.datetime | None
    awoke_at: dt.datetime | None
    out_of_bed_at: dt.datetime | None
    sleep_quality: int | None
    physical_activity: int | None
    overall_mood: int | None
    mood_volatility: int | None
    paid_productivity: float | None
    personal_productivity: float | None
    additional_metrics: dict | None
    naps: list[NapSchema] | None = None
    went_to_bed_at: dt.datetime | None = None
    awake_periods: list[AwakePeriodSchema] | None = None
    timezone: str | None = None
    field_sources: dict[str, str] | None = None
    created_at: dt.datetime
    updated_at: dt.datetime

    class Config:

        from_attributes = True


class MetricCreateSchema(_SleepInput):
    """Schema for creating a new metric"""

    model_config = _FORBID_EXTRA

    thread_id: uuid.UUID
    asleep_by: Optional[dt.datetime] = None
    awoke_at: Optional[dt.datetime] = None
    out_of_bed_at: Optional[dt.datetime] = None
    sleep_quality: Optional[int] = Field(None, ge=1, le=7)
    physical_activity: Optional[int] = Field(None, ge=1, le=7)
    overall_mood: Optional[int] = Field(None, ge=1, le=7)
    mood_volatility: Optional[int] = Field(None, ge=1, le=7)
    paid_productivity: Optional[float] = Field(None, ge=1, le=7)
    personal_productivity: Optional[float] = Field(None, ge=1, le=7)
    additional_metrics: Optional[dict] = None
    naps: Optional[list[NapInputSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapInputSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)


class MetricUpdateSchema(_SleepInput):
    """Schema for full metric update"""

    model_config = _FORBID_EXTRA

    thread_id: uuid.UUID
    asleep_by: Optional[dt.datetime] = None
    awoke_at: Optional[dt.datetime] = None
    out_of_bed_at: Optional[dt.datetime] = None
    sleep_quality: Optional[int] = Field(None, ge=1, le=7)
    physical_activity: Optional[int] = Field(None, ge=1, le=7)
    overall_mood: Optional[int] = Field(None, ge=1, le=7)
    mood_volatility: Optional[int] = Field(None, ge=1, le=7)
    paid_productivity: Optional[float] = Field(None, ge=1, le=7)
    personal_productivity: Optional[float] = Field(None, ge=1, le=7)
    additional_metrics: Optional[dict] = None
    naps: Optional[list[NapInputSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapInputSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)


class MetricPatchSchema(_SleepInput):
    """Schema for partial metric update"""

    model_config = _FORBID_EXTRA

    id: uuid.UUID
    thread_id: Optional[uuid.UUID] = None
    asleep_by: Optional[dt.datetime] = None
    awoke_at: Optional[dt.datetime] = None
    out_of_bed_at: Optional[dt.datetime] = None
    sleep_quality: Optional[int] = Field(None, ge=1, le=7)
    physical_activity: Optional[int] = Field(None, ge=1, le=7)
    overall_mood: Optional[int] = Field(None, ge=1, le=7)
    mood_volatility: Optional[int] = Field(None, ge=1, le=7)
    paid_productivity: Optional[float] = Field(None, ge=1, le=7)
    personal_productivity: Optional[float] = Field(None, ge=1, le=7)
    additional_metrics: Optional[dict] = None
    naps: Optional[list[NapInputSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapInputSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)


class MetricUpsertSchema(_SleepInput):
    """Schema for upsert operations - checks for existing record by thread_id"""

    model_config = _FORBID_EXTRA

    thread_id: uuid.UUID
    asleep_by: Optional[dt.datetime] = None
    awoke_at: Optional[dt.datetime] = None
    out_of_bed_at: Optional[dt.datetime] = None
    sleep_quality: Optional[int] = Field(None, ge=1, le=7)
    physical_activity: Optional[int] = Field(None, ge=1, le=7)
    overall_mood: Optional[int] = Field(None, ge=1, le=7)
    mood_volatility: Optional[int] = Field(None, ge=1, le=7)
    paid_productivity: Optional[float] = Field(None, ge=1, le=7)
    personal_productivity: Optional[float] = Field(None, ge=1, le=7)
    additional_metrics: Optional[dict] = None
    naps: Optional[list[NapInputSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapInputSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)
