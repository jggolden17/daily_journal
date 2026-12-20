"""prompts table

Revision ID: 39ce34949974
Revises: c3a1f0b2d4e5
Create Date: 2026-12-20 17:54:49.196188

H3: per-user prompts and end-of-day questions; text is Fernet-encrypted (ADR-003).
Built-ins are seeded lazily per user by the service, not here.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '39ce34949974'
down_revision: Union[str, Sequence[str], None] = 'c3a1f0b2d4e5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # autogenerate does not create the schema itself
    op.execute("CREATE SCHEMA IF NOT EXISTS prompts")
    op.create_table('prompts',
    sa.Column('user_id', sa.UUID(), nullable=False),
    sa.Column('encrypted_text', sa.String(), nullable=False),
    sa.Column('category', sa.String(), nullable=False),
    sa.Column('builtin_key', sa.String(), nullable=True),
    sa.Column('starred', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('hidden', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('position', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('use_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("category IN ('daily', 'essay', 'evening')", name='ck_prompts_category'),
    sa.ForeignKeyConstraint(['user_id'], ['core.users.id'], name='core_user_fk', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'builtin_key', name='uq_prompts_user_id_builtin_key'),
    schema='prompts'
    )
    op.create_index('ix_prompts_user_id_category', 'prompts', ['user_id', 'category'], unique=False, schema='prompts')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_prompts_user_id_category', table_name='prompts', schema='prompts')
    op.drop_table('prompts', schema='prompts')
    op.execute("DROP SCHEMA IF EXISTS prompts")
