"""add hands-on lab images table

Revision ID: m9n0o1p2q3r4
Revises: g5h6i7j8k9l0
Create Date: 2026-12-08 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "m9n0o1p2q3r4"
down_revision = "g5h6i7j8k9l0"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "hands_on_lab_images",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("lab_id", sa.Integer(), nullable=False),
        sa.Column("url", sa.String(length=500), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("mime_type", sa.String(length=100), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["lab_id"],
            ["hands_on_labs.id"],
            name=op.f("fk_hands_on_lab_images_lab_id_hands_on_labs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hands_on_lab_images")),
    )
    op.create_index(
        op.f("ix_hands_on_lab_images_display_order"),
        "hands_on_lab_images",
        ["display_order"],
        unique=False,
    )
    op.create_index(
        op.f("ix_hands_on_lab_images_is_primary"),
        "hands_on_lab_images",
        ["is_primary"],
        unique=False,
    )
    op.create_index(
        op.f("ix_hands_on_lab_images_lab_id"),
        "hands_on_lab_images",
        ["lab_id"],
        unique=False,
    )


def downgrade():
    op.drop_index(op.f("ix_hands_on_lab_images_lab_id"), table_name="hands_on_lab_images")
    op.drop_index(op.f("ix_hands_on_lab_images_is_primary"), table_name="hands_on_lab_images")
    op.drop_index(op.f("ix_hands_on_lab_images_display_order"), table_name="hands_on_lab_images")
    op.drop_table("hands_on_lab_images")
