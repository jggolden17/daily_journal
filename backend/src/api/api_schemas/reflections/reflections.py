import datetime as dt
import uuid
from typing import Optional

from pydantic import BaseModel


class WeeklyReflectionSchema(BaseModel):
    """Response schema for weekly reflection data"""

    id: uuid.UUID
    user_id: uuid.UUID
    raw_markdown: str | None
    written_at: dt.datetime
    start_date: dt.date
    end_date: dt.date
    created_at: dt.datetime
    updated_at: dt.datetime

    class Config:
        from_attributes = True


class WeeklyReflectionCreateSchema(BaseModel):
    """Schema for creating a new weekly reflection"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class WeeklyReflectionUpdateSchema(BaseModel):
    """Schema for full weekly reflection update"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class WeeklyReflectionPatchSchema(BaseModel):
    """Schema for partial weekly reflection update"""

    id: uuid.UUID
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class WeeklyReflectionEncryptedPatchSchema(WeeklyReflectionPatchSchema):
    """Schema for patching weekly reflections with encrypted markdown"""

    encrypted_markdown: Optional[str] = None


class WeeklyReflectionUpsertSchema(BaseModel):
    """Schema for upsert operations - checks for existing record by user_id and dates"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class MonthlyReflectionSchema(BaseModel):
    """Response schema for monthly reflection data"""

    id: uuid.UUID
    user_id: uuid.UUID
    raw_markdown: str | None
    written_at: dt.datetime
    start_date: dt.date
    end_date: dt.date
    created_at: dt.datetime
    updated_at: dt.datetime

    class Config:
        from_attributes = True


class MonthlyReflectionCreateSchema(BaseModel):
    """Schema for creating a new monthly reflection"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class MonthlyReflectionUpdateSchema(BaseModel):
    """Schema for full monthly reflection update"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class MonthlyReflectionPatchSchema(BaseModel):
    """Schema for partial monthly reflection update"""

    id: uuid.UUID
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class MonthlyReflectionEncryptedPatchSchema(MonthlyReflectionPatchSchema):
    """Schema for patching monthly reflections with encrypted markdown"""

    encrypted_markdown: Optional[str] = None


class MonthlyReflectionUpsertSchema(BaseModel):
    """Schema for upsert operations - checks for existing record by user_id and dates"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    raw_markdown: Optional[str] = None
    written_at: Optional[dt.datetime] = None


class ReflectionAvailabilityPeriodSchema(BaseModel):
    """Availability data for a reflection period"""

    id: uuid.UUID
    start_date: dt.date
    end_date: dt.date


class ReflectionAvailabilitySchema(BaseModel):
    """Availability response for reflection periods in a range"""

    reflection_type: str
    start_date: dt.date
    end_date: dt.date
    periods: list[ReflectionAvailabilityPeriodSchema]


class ReflectionNavItemSchema(BaseModel):
    id: uuid.UUID
    start_date: dt.date
    end_date: dt.date


class ReflectionNavigationSchema(BaseModel):
    previous: ReflectionNavItemSchema | None
    next: ReflectionNavItemSchema | None
