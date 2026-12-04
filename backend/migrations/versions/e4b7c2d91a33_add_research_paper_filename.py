"""add research paper filename

Revision ID: e4b7c2d91a33
Revises: d8e2b7c31f21
Create Date: 2026-12-01 11:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "e4b7c2d91a33"
down_revision = "d8e2b7c31f21"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("research_projects", sa.Column("paper_filename", sa.String(length=255), nullable=True))


def downgrade():
    op.drop_column("research_projects", "paper_filename")
