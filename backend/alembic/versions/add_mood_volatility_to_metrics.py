"""add mood_volatility to journal metrics

Revision ID: add_mood_volatility
Revises: add_naps_metrics
Create Date: 2026-09-08

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "add_mood_volatility"
down_revision: Union[str, Sequence[str], None] = "add_naps_metrics"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "metrics",
        sa.Column("mood_volatility", sa.Float(), nullable=True),
        schema="journal",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("metrics", "mood_volatility", schema="journal")
