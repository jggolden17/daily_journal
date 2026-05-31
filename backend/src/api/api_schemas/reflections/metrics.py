import datetime as dt
import uuid
from typing import Optional

from pydantic import BaseModel, Field


class WeeklyReflectionMetricSchema(BaseModel):
    """Response schema for weekly reflection metrics"""

    id: uuid.UUID
    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: float | None
    created_at: dt.datetime
    updated_at: dt.datetime

    class Config:
        from_attributes = True


class WeeklyReflectionMetricCreateSchema(BaseModel):
    """Schema for creating weekly reflection metrics"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class WeeklyReflectionMetricUpdateSchema(BaseModel):
    """Schema for full weekly reflection metrics update"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class WeeklyReflectionMetricPatchSchema(BaseModel):
    """Schema for partial weekly reflection metrics update"""

    id: uuid.UUID
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class WeeklyReflectionMetricUpsertSchema(BaseModel):
    """Schema for upsert operations - checks by user_id and dates"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class MonthlyReflectionMetricSchema(BaseModel):
    """Response schema for monthly reflection metrics"""

    id: uuid.UUID
    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: float | None
    created_at: dt.datetime
    updated_at: dt.datetime

    class Config:
        from_attributes = True


class MonthlyReflectionMetricCreateSchema(BaseModel):
    """Schema for creating monthly reflection metrics"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class MonthlyReflectionMetricUpdateSchema(BaseModel):
    """Schema for full monthly reflection metrics update"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class MonthlyReflectionMetricPatchSchema(BaseModel):
    """Schema for partial monthly reflection metrics update"""

    id: uuid.UUID
    satisfaction: Optional[float] = Field(None, ge=1, le=7)


class MonthlyReflectionMetricUpsertSchema(BaseModel):
    """Schema for upsert operations - checks by user_id and dates"""

    user_id: uuid.UUID
    start_date: dt.date
    end_date: dt.date
    satisfaction: Optional[float] = Field(None, ge=1, le=7)
