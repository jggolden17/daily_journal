"""notifications: settings, push subscriptions and send log

Revision ID: 7b2e4c91a0d3
Revises: 39ce34949974
Create Date: 2026-12-20 22:30:00.000000

N1/N2: per-user notification rules (JSONB), Web Push subscriptions, and a log of sends that also
stops a rule firing twice for the same slot on the same channel.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "7b2e4c91a0d3"
down_revision: Union[str, Sequence[str], None] = "39ce34949974"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _common_columns() -> list[sa.Column]:
    return [
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    ]


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("CREATE SCHEMA IF NOT EXISTS notifications")
    op.create_table(
        "settings",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("rules", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("telegram_chat_id", sa.String(), nullable=True),
        *_common_columns(),
        sa.ForeignKeyConstraint(["user_id"], ["core.users.id"], name="core_user_fk", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
        schema="notifications",
    )
    op.create_table(
        "push_subscriptions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("endpoint", sa.String(), nullable=False),
        sa.Column("p256dh", sa.String(), nullable=False),
        sa.Column("auth", sa.String(), nullable=False),
        sa.Column("user_agent", sa.String(), nullable=True),
        sa.Column("last_success_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_failure_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(), nullable=True),
        *_common_columns(),
        sa.ForeignKeyConstraint(["user_id"], ["core.users.id"], name="core_user_fk", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("endpoint"),
        schema="notifications",
    )
    op.create_index(
        op.f("ix_notifications_push_subscriptions_user_id"),
        "push_subscriptions",
        ["user_id"],
        unique=False,
        schema="notifications",
    )
    op.create_table(
        "log",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("rule", sa.String(), nullable=False),
        sa.Column("slot", sa.String(), nullable=False),
        sa.Column("channel", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("detail", sa.String(), nullable=True),
        *_common_columns(),
        sa.ForeignKeyConstraint(["user_id"], ["core.users.id"], name="core_user_fk", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        schema="notifications",
    )
    op.create_index(
        "ix_notifications_log_user_rule_slot", "log", ["user_id", "rule", "slot"], unique=False, schema="notifications"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_notifications_log_user_rule_slot", table_name="log", schema="notifications")
    op.drop_table("log", schema="notifications")
    op.drop_index(
        op.f("ix_notifications_push_subscriptions_user_id"), table_name="push_subscriptions", schema="notifications"
    )
    op.drop_table("push_subscriptions", schema="notifications")
    op.drop_table("settings", schema="notifications")
    op.execute("DROP SCHEMA IF EXISTS notifications")
