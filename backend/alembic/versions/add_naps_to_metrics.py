"""add naps to journal metrics

Revision ID: add_naps_metrics
Revises: 452ad0a9d70e
Create Date: 2026-03-11

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "add_naps_metrics"
down_revision: Union[str, Sequence[str], None] = "452ad0a9d70e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "metrics",
        sa.Column(
            "naps",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        schema="journal",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("metrics", "naps", schema="journal")
