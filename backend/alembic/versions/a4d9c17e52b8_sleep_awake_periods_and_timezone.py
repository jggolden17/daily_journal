"""metrics went_to_bed_at, awake_periods and timezone; every sleep value without a source is the user's own

Revision ID: a4d9c17e52b8
Revises: 7b2e4c91a0d3
Create Date: 2026-12-26

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a4d9c17e52b8"
down_revision: Union[str, Sequence[str], None] = "7b2e4c91a0d3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_HAS_VALUE = {
    "asleep_by": "asleep_by is not null",
    "awoke_at": "awoke_at is not null",
    "out_of_bed_at": "out_of_bed_at is not null",
    "naps": "case when jsonb_typeof(naps) = 'array' then jsonb_array_length(naps) > 0 else false end",
}


def upgrade() -> None:
    op.add_column("metrics", sa.Column("went_to_bed_at", sa.DateTime(timezone=True), nullable=True), schema="journal")
    op.add_column(
        "metrics",
        sa.Column("awake_periods", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        schema="journal",
    )
    op.add_column("metrics", sa.Column("timezone", sa.String(length=64), nullable=True), schema="journal")
    # The import from Google always marks what it writes, so an unmarked value was typed by the user.
    for field, has_value in _HAS_VALUE.items():
        op.execute(
            f"""
            update journal.metrics
            set field_sources = (case when jsonb_typeof(field_sources) = 'object' then field_sources else '{{}}'::jsonb end)
                || jsonb_build_object('{field}', 'manual')
            where {has_value}
              and (case when jsonb_typeof(field_sources) = 'object' then field_sources ->> '{field}' end) is null
            """
        )


def downgrade() -> None:
    # The markers stay: they were already how the user's own values are read.
    op.drop_column("metrics", "timezone", schema="journal")
    op.drop_column("metrics", "awake_periods", schema="journal")
    op.drop_column("metrics", "went_to_bed_at", schema="journal")
