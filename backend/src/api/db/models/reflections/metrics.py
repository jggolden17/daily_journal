import datetime as dt
import uuid
from sqlalchemy import Date, Float, ForeignKey, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from api.db.models.base import Base, TimestampMixin


class WeeklyReflectionMetricsModel(Base, TimestampMixin):
    __tablename__ = "weekly_metrics"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "start_date",
            "end_date",
            name="uq_weekly_reflection_metrics_user_period",
        ),
        {"schema": "reflections"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk"),
        nullable=False,
    )
    start_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    end_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    satisfaction: Mapped[float | None] = mapped_column(Float, nullable=True)


class MonthlyReflectionMetricsModel(Base, TimestampMixin):
    __tablename__ = "monthly_metrics"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "start_date",
            "end_date",
            name="uq_monthly_reflection_metrics_user_period",
        ),
        {"schema": "reflections"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk"),
        nullable=False,
    )
    start_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    end_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    satisfaction: Mapped[float | None] = mapped_column(Float, nullable=True)
