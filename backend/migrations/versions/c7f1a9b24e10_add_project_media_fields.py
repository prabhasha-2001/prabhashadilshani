"""add project media fields

Revision ID: c7f1a9b24e10
Revises: a6b19ea02633
Create Date: 2026-11-19 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c7f1a9b24e10'
down_revision = 'a6b19ea02633'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('projects', sa.Column('media_url', sa.String(length=500), nullable=True))
    op.add_column('projects', sa.Column('media_type', sa.String(length=20), nullable=True))


def downgrade():
    op.drop_column('projects', 'media_type')
    op.drop_column('projects', 'media_url')
