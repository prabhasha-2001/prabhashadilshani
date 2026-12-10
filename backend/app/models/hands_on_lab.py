"""Hands-on lab platform and lab models."""
from __future__ import annotations

from app.extensions import db
from app.models.base import SoftDeleteMixin, TimestampMixin, iso, iso_date


DIFFICULTY_CHOICES = ("beginner", "easy", "medium", "hard")
STATUS_CHOICES = ("draft", "published")


class HandsOnLabImage(TimestampMixin, db.Model):
    """An image uploaded for a hands-on lab."""

    __tablename__ = "hands_on_lab_images"

    id = db.Column(db.Integer, primary_key=True)
    lab_id = db.Column(
        db.Integer,
        db.ForeignKey("hands_on_labs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    url = db.Column(db.String(500), nullable=False)
    filename = db.Column(db.String(255), nullable=False)
    size_bytes = db.Column(db.Integer, nullable=False)
    mime_type = db.Column(db.String(100), nullable=False)
    display_order = db.Column(db.Integer, nullable=False, default=0, index=True)
    is_primary = db.Column(db.Boolean, nullable=False, default=False, index=True)

    lab = db.relationship("HandsOnLab", back_populates="images", lazy="joined")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "lab_id": self.lab_id,
            "url": self.url,
            "filename": self.filename,
            "size_bytes": self.size_bytes,
            "mime_type": self.mime_type,
            "display_order": self.display_order,
            "is_primary": self.is_primary,
            "created_at": iso(self.created_at),
            "updated_at": iso(self.updated_at),
        }


DIFFICULTY_CHOICES = ("beginner", "easy", "medium", "hard")
STATUS_CHOICES = ("draft", "published")


class HandsOnLabPlatform(TimestampMixin, SoftDeleteMixin, db.Model):
    """A learning/training platform (e.g. TryHackMe, AWS Skill Builder, Coursera)."""

    __tablename__ = "hands_on_lab_platforms"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), unique=True, nullable=False, index=True)
    slug = db.Column(db.String(170), unique=True, nullable=False, index=True)
    website_url = db.Column(db.String(500), nullable=True)
    logo_url = db.Column(db.String(500), nullable=True)
    logo_filename = db.Column(db.String(255), nullable=True)
    logo_size_bytes = db.Column(db.Integer, nullable=True)
    description = db.Column(db.Text, nullable=True)
    is_active = db.Column(db.Boolean, nullable=False, default=True, index=True)
    display_order = db.Column(db.Integer, nullable=False, default=0, index=True)

    labs = db.relationship(
        "HandsOnLab",
        back_populates="platform",
        lazy="dynamic",
        cascade="all, delete-orphan",
    )

    def to_dict(self, detail: bool = False) -> dict:
        data = {
            "id": self.id,
            "name": self.name,
            "slug": self.slug,
            "website_url": self.website_url,
            "logo_url": self.logo_url,
            "logo_filename": self.logo_filename,
            "logo_size_bytes": self.logo_size_bytes,
            "description": self.description,
            "is_active": self.is_active,
            "display_order": self.display_order,
            "lab_count": self.labs.filter_by(is_deleted=False).count(),
            "created_at": iso(self.created_at),
            "updated_at": iso(self.updated_at),
        }
        return data


class HandsOnLab(TimestampMixin, SoftDeleteMixin, db.Model):
    """A completed hands-on lab on a managed platform."""

    __tablename__ = "hands_on_labs"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(255), nullable=False, index=True)
    platform_id = db.Column(
        db.Integer,
        db.ForeignKey("hands_on_lab_platforms.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    category = db.Column(db.String(150), nullable=True, index=True)
    difficulty = db.Column(
        db.String(20), nullable=False, default="beginner", index=True
    )
    short_description = db.Column(db.String(500), nullable=True)
    detailed_description = db.Column(db.Text, nullable=True)
    skills_practised = db.Column(db.JSON, nullable=True)
    completion_date = db.Column(db.Date, nullable=True, index=True)
    lab_url = db.Column(db.String(500), nullable=True)
    proof_url = db.Column(db.String(500), nullable=True)
    screenshot_url = db.Column(db.String(500), nullable=True)
    screenshot_filename = db.Column(db.String(255), nullable=True)
    screenshot_size_bytes = db.Column(db.Integer, nullable=True)
    featured = db.Column(db.Boolean, nullable=False, default=False, index=True)
    status = db.Column(
        db.String(20), nullable=False, default="draft", index=True
    )
    display_order = db.Column(db.Integer, nullable=False, default=0, index=True)

    platform = db.relationship(
        "HandsOnLabPlatform", back_populates="labs", lazy="joined"
    )
    images = db.relationship(
        "HandsOnLabImage",
        back_populates="lab",
        lazy="dynamic",
        cascade="all, delete-orphan",
        order_by="HandsOnLabImage.display_order, HandsOnLabImage.id",
    )

    def to_dict(self, detail: bool = False) -> dict:
        primary_image = (
            self.images.filter_by(is_primary=True).first()
            or self.images.order_by(HandsOnLabImage.display_order.asc(), HandsOnLabImage.id.asc()).first()
        )
        data = {
            "id": self.id,
            "name": self.name,
            "platform": self.platform.to_dict() if self.platform else None,
            "platform_id": self.platform_id,
            "category": self.category,
            "difficulty": self.difficulty,
            "short_description": self.short_description,
            "detailed_description": self.detailed_description,
            "skills_practised": self.skills_practised or [],
            "completion_date": iso_date(self.completion_date),
            "lab_url": self.lab_url,
            "proof_url": self.proof_url,
            "screenshot_url": self.screenshot_url,
            "screenshot_filename": self.screenshot_filename,
            "screenshot_size_bytes": self.screenshot_size_bytes,
            "primary_image_url": primary_image.url if primary_image else self.screenshot_url,
            "featured": self.featured,
            "status": self.status,
            "display_order": self.display_order,
            "created_at": iso(self.created_at),
            "updated_at": iso(self.updated_at),
        }
        if detail:
            data["images"] = [img.to_dict() for img in self.images.all()]
        return data
