import datetime as dt
import uuid
from typing import Optional
from pydantic import BaseModel, Field, field_serializer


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
    field_sources: dict[str, str] | None = None
    created_at: dt.datetime
    updated_at: dt.datetime

    class Config:

        from_attributes = True


class MetricCreateSchema(BaseModel):
    """Schema for creating a new metric"""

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
    naps: Optional[list[NapSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)


class MetricUpdateSchema(BaseModel):
    """Schema for full metric update"""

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
    naps: Optional[list[NapSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)


class MetricPatchSchema(BaseModel):
    """Schema for partial metric update"""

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
    naps: Optional[list[NapSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)


class MetricUpsertSchema(BaseModel):
    """Schema for upsert operations - checks for existing record by thread_id"""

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
    naps: Optional[list[NapSchema]] = None

    @field_serializer("naps")
    def _serialize_naps(self, naps: Optional[list[NapSchema]]) -> list[dict] | None:
        return _serialize_naps_for_db(naps)
