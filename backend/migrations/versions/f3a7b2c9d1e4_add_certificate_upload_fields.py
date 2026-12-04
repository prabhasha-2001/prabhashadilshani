"""add certificate image and pdf upload fields

Revision ID: f3a7b2c9d1e4
Revises: e4b7c2d91a33
Create Date: 2026-12-04 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f3a7b2c9d1e4"
down_revision = "e4b7c2d91a33"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("certificates", sa.Column("image_filename", sa.String(length=255), nullable=True))
    op.add_column("certificates", sa.Column("image_size_bytes", sa.Integer(), nullable=True))
    op.add_column("certificates", sa.Column("file_filename", sa.String(length=255), nullable=True))
    op.add_column("certificates", sa.Column("file_size_bytes", sa.Integer(), nullable=True))


def downgrade():
    op.drop_column("certificates", "file_size_bytes")
    op.drop_column("certificates", "file_filename")
    op.drop_column("certificates", "image_size_bytes")
    op.drop_column("certificates", "image_filename")
