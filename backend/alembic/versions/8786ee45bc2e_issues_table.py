"""issues table

Revision ID: 8786ee45bc2e
Revises: add_mood_volatility
Create Date: 2026-12-20 11:42:24.450849

A1: per-user issue tracker; title and body are Fernet-encrypted (ADR-003).

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8786ee45bc2e'
down_revision: Union[str, Sequence[str], None] = 'add_mood_volatility'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # autogenerate does not create the schema itself
    op.execute("CREATE SCHEMA IF NOT EXISTS issues")
    op.create_table('issues',
    sa.Column('user_id', sa.UUID(), nullable=False),
    sa.Column('encrypted_title', sa.String(), nullable=False),
    sa.Column('encrypted_body', sa.String(), nullable=False),
    sa.Column('is_open', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('closed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['core.users.id'], name='core_user_fk', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    schema='issues'
    )
    op.create_index('ix_issues_user_id_is_open', 'issues', ['user_id', 'is_open'], unique=False, schema='issues')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_issues_user_id_is_open', table_name='issues', schema='issues')
    op.drop_table('issues', schema='issues')
    op.execute("DROP SCHEMA IF EXISTS issues")
