"""add project media table

Revision ID: d8e2b7c31f21
Revises: c7f1a9b24e10
Create Date: 2026-11-19 00:10:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd8e2b7c31f21'
down_revision = 'c7f1a9b24e10'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'project_media',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('media_type', sa.String(length=20), nullable=False),
        sa.Column('url', sa.String(length=500), nullable=False),
        sa.Column('filename', sa.String(length=255), nullable=False),
        sa.Column('mime_type', sa.String(length=100), nullable=True),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('checksum_sha256', sa.String(length=64), nullable=True),
        sa.Column('display_order', sa.Integer(), nullable=False),
        sa.Column('is_primary', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_project_media_project_id'), 'project_media', ['project_id'], unique=False)
    op.create_index(op.f('ix_project_media_media_type'), 'project_media', ['media_type'], unique=False)
    op.create_index(op.f('ix_project_media_is_primary'), 'project_media', ['is_primary'], unique=False)
    op.create_index(op.f('ix_project_media_created_at'), 'project_media', ['created_at'], unique=False)


def downgrade():
    op.drop_index(op.f('ix_project_media_created_at'), table_name='project_media')
    op.drop_index(op.f('ix_project_media_is_primary'), table_name='project_media')
    op.drop_index(op.f('ix_project_media_media_type'), table_name='project_media')
    op.drop_index(op.f('ix_project_media_project_id'), table_name='project_media')
    op.drop_table('project_media')
