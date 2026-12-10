"""add hands-on lab platforms and labs tables

Revision ID: g5h6i7j8k9l0
Revises: f3a7b2c9d1e4
Create Date: 2026-12-08 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "g5h6i7j8k9l0"
down_revision = "f3a7b2c9d1e4"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "hands_on_lab_platforms",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("slug", sa.String(length=170), nullable=False),
        sa.Column("website_url", sa.String(length=500), nullable=True),
        sa.Column("logo_url", sa.String(length=500), nullable=True),
        sa.Column("logo_filename", sa.String(length=255), nullable=True),
        sa.Column("logo_size_bytes", sa.Integer(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="1"),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("deleted_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hands_on_lab_platforms")),
        sa.UniqueConstraint("name", name=op.f("uq_hands_on_lab_platforms_name")),
        sa.UniqueConstraint("slug", name=op.f("uq_hands_on_lab_platforms_slug")),
    )
    op.create_index(
        op.f("ix_hands_on_lab_platforms_is_active"),
        "hands_on_lab_platforms",
        ["is_active"],
        unique=False,
    )
    op.create_index(
        op.f("ix_hands_on_lab_platforms_name"),
        "hands_on_lab_platforms",
        ["name"],
        unique=False,
    )
    op.create_index(
        op.f("ix_hands_on_lab_platforms_slug"),
        "hands_on_lab_platforms",
        ["slug"],
        unique=False,
    )

    op.create_table(
        "hands_on_labs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("platform_id", sa.Integer(), nullable=True),
        sa.Column("category", sa.String(length=150), nullable=True),
        sa.Column("difficulty", sa.String(length=20), nullable=False, server_default="beginner"),
        sa.Column("short_description", sa.String(length=500), nullable=True),
        sa.Column("detailed_description", sa.Text(), nullable=True),
        sa.Column("skills_practised", sa.JSON(), nullable=True),
        sa.Column("completion_date", sa.Date(), nullable=True),
        sa.Column("lab_url", sa.String(length=500), nullable=True),
        sa.Column("proof_url", sa.String(length=500), nullable=True),
        sa.Column("screenshot_url", sa.String(length=500), nullable=True),
        sa.Column("screenshot_filename", sa.String(length=255), nullable=True),
        sa.Column("screenshot_size_bytes", sa.Integer(), nullable=True),
        sa.Column("featured", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("deleted_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ["platform_id"],
            ["hands_on_lab_platforms.id"],
            name=op.f("fk_hands_on_labs_platform_id_hands_on_lab_platforms"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hands_on_labs")),
    )
    op.create_index(
        op.f("ix_hands_on_labs_category"), "hands_on_labs", ["category"], unique=False
    )
    op.create_index(
        op.f("ix_hands_on_labs_completion_date"),
        "hands_on_labs",
        ["completion_date"],
        unique=False,
    )
    op.create_index(
        op.f("ix_hands_on_labs_difficulty"), "hands_on_labs", ["difficulty"], unique=False
    )
    op.create_index(
        op.f("ix_hands_on_labs_featured"), "hands_on_labs", ["featured"], unique=False
    )
    op.create_index(
        op.f("ix_hands_on_labs_is_deleted"), "hands_on_labs", ["is_deleted"], unique=False
    )
    op.create_index(
        op.f("ix_hands_on_labs_name"), "hands_on_labs", ["name"], unique=False
    )
    op.create_index(
        op.f("ix_hands_on_labs_platform_id"), "hands_on_labs", ["platform_id"], unique=False
    )
    op.create_index(
        op.f("ix_hands_on_labs_status"), "hands_on_labs", ["status"], unique=False
    )


def downgrade():
    op.drop_index(op.f("ix_hands_on_labs_status"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_platform_id"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_name"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_is_deleted"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_featured"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_difficulty"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_completion_date"), table_name="hands_on_labs")
    op.drop_index(op.f("ix_hands_on_labs_category"), table_name="hands_on_labs")
    op.drop_table("hands_on_labs")
    op.drop_index(op.f("ix_hands_on_lab_platforms_slug"), table_name="hands_on_lab_platforms")
    op.drop_index(op.f("ix_hands_on_lab_platforms_name"), table_name="hands_on_lab_platforms")
    op.drop_index(op.f("ix_hands_on_lab_platforms_is_active"), table_name="hands_on_lab_platforms")
    op.drop_table("hands_on_lab_platforms")
