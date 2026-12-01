"""Validation helpers for certificate categories."""
from __future__ import annotations

from app.extensions import db
from app.models import CertificateCategory
from app.utils.errors import ApiError, ConflictError


def prepare_certificate_category_payload(payload: dict, *, current_id: int | None = None) -> dict:
    prepared = dict(payload)
    if "name" in prepared:
        name = " ".join(str(prepared["name"] or "").split())
        if not name:
            raise ApiError(
                "Category name is required", status_code=400, code="validation_error"
            )
        if len(name) < 2:
            raise ApiError(
                "Category name must be at least 2 characters",
                status_code=400,
                code="validation_error",
            )
        if len(name) > 150:
            raise ApiError(
                "Category name must be 150 characters or fewer",
                status_code=400,
                code="validation_error",
            )
        query = CertificateCategory.query.filter(
            db.func.lower(CertificateCategory.name) == name.lower()
        )
        if current_id is not None:
            query = query.filter(CertificateCategory.id != current_id)
        if query.first() is not None:
            raise ConflictError("A category with that name already exists")
        prepared["name"] = name
    if "description" in prepared and isinstance(prepared["description"], str):
        prepared["description"] = prepared["description"].strip() or None
    return prepared
