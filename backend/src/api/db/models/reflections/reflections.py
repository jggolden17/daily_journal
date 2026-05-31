import datetime as dt
import uuid
from sqlalchemy import Date, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from api.db.models.base import Base, TimestampMixin


class WeeklyReflectionsModel(Base, TimestampMixin):
    __tablename__ = "weekly_reflections"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "start_date",
            "end_date",
            name="uq_weekly_reflections_user_period",
        ),
        {"schema": "reflections"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk"),
        nullable=False,
    )
    encrypted_markdown: Mapped[str | None] = mapped_column(String, nullable=True)
    written_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=func.now(),
    )
    start_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    end_date: Mapped[dt.date] = mapped_column(Date, nullable=False)


class MonthlyReflectionsModel(Base, TimestampMixin):
    __tablename__ = "monthly_reflections"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "start_date",
            "end_date",
            name="uq_monthly_reflections_user_period",
        ),
        {"schema": "reflections"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk"),
        nullable=False,
    )
    encrypted_markdown: Mapped[str | None] = mapped_column(String, nullable=True)
    written_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=func.now(),
    )
    start_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
    end_date: Mapped[dt.date] = mapped_column(Date, nullable=False)
