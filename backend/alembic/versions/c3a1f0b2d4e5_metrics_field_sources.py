"""metrics field_sources: where each health-fillable value came from

Revision ID: c3a1f0b2d4e5
Revises: 8786ee45bc2e
Create Date: 2026-12-20

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c3a1f0b2d4e5"
down_revision: Union[str, Sequence[str], None] = "8786ee45bc2e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "metrics",
        sa.Column("field_sources", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        schema="journal",
    )


def downgrade() -> None:
    op.drop_column("metrics", "field_sources", schema="journal")
