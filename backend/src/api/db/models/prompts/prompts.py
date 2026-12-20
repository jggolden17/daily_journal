import datetime as dt
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from api.db.models.base import Base, TimestampMixin

PROMPT_CATEGORIES = ("daily", "essay", "evening")


class PromptsModel(Base, TimestampMixin):
    __tablename__ = "prompts"
    __table_args__ = (
        # NULL builtin_keys (the user's own prompts) never collide
        UniqueConstraint("user_id", "builtin_key", name="uq_prompts_user_id_builtin_key"),
        CheckConstraint(
            "category IN ('daily', 'essay', 'evening')",
            name="ck_prompts_category",
        ),
        Index("ix_prompts_user_id_category", "user_id", "category"),
        {"schema": "prompts"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk", ondelete="CASCADE"),
        nullable=False,
    )
    # encrypted at rest like entry markdown (ADR-003): own prompts and end-of-day questions can be personal
    encrypted_text: Mapped[str] = mapped_column(String, nullable=False)
    category: Mapped[str] = mapped_column(String, nullable=False)
    builtin_key: Mapped[str | None] = mapped_column(String, nullable=True)
    starred: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    use_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    last_used_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
