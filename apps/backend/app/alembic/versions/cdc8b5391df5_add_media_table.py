"""add media table

Revision ID: cdc8b5391df5
Revises: fe56fa70289e
Create Date: 2026-12-01 09:50:53.366540

"""
from alembic import op
import sqlalchemy as sa
import sqlmodel.sql.sqltypes


# revision identifiers, used by Alembic.
revision = 'cdc8b5391df5'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'media',
        sa.Column('filename', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
        sa.Column('original_filename', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
        sa.Column('content_type', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('storage_backend', sqlmodel.sql.sqltypes.AutoString(length=50), nullable=False),
        sa.Column('storage_key', sqlmodel.sql.sqltypes.AutoString(length=512), nullable=False),
        sa.Column('width', sa.Integer(), nullable=True),
        sa.Column('height', sa.Integer(), nullable=True),
        sa.Column('alt_text', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('owner_id', sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(['owner_id'], ['user.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_media_storage_key'), 'media', ['storage_key'], unique=True)


def downgrade():
    op.drop_index(op.f('ix_media_storage_key'), table_name='media')
    op.drop_table('media')
