import datetime as dt
import uuid

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, true
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from api.db.models.base import Base, TimestampMixin


class IssuesModel(Base, TimestampMixin):
    __tablename__ = "issues"
    __table_args__ = (
        Index("ix_issues_user_id_is_open", "user_id", "is_open"),
        {"schema": "issues"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk", ondelete="CASCADE"),
        nullable=False,
    )
    # title and body are encrypted at rest like entry markdown (ADR-003)
    encrypted_title: Mapped[str] = mapped_column(String, nullable=False)
    encrypted_body: Mapped[str] = mapped_column(String, nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=true())
    closed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
