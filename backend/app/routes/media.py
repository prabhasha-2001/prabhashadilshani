"""Media library and resume management routes."""
from __future__ import annotations

from pathlib import Path

from flask import Blueprint, current_app, g, request

from app.extensions import db
from app.middleware.audit import log_activity
from app.middleware.auth import auth_required
from app.models import MediaFile, Profile, Project, ProjectMedia, ResumeVersion
from app.schemas import ResumeSchema
from app.utils.errors import ApiError, NotFoundError
from app.utils.pagination import apply_sort, paginate_query, parse_pagination
from app.utils.responses import paginated_response, success_response
from app.utils.security import save_upload, validate_upload

bp = Blueprint("media", __name__, url_prefix="/admin")

IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}
DOCUMENT_EXTENSIONS = {"pdf"}
RESUME_MAX_BYTES = 5 * 1024 * 1024
RESUME_MIME_TYPES = {"application/pdf", "application/x-pdf", "application/octet-stream", ""}
PROJECT_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
PROJECT_VIDEO_EXTENSIONS = {"mp4", "webm"}
PROJECT_IMAGE_MIME_TYPES = {"image/png", "image/jpeg", "image/jpg", "image/webp"}
PROJECT_VIDEO_MIME_TYPES = {"video/mp4", "video/webm"}
PROJECT_IMAGE_MAX_BYTES = 5 * 1024 * 1024
PROJECT_VIDEO_MAX_BYTES = 50 * 1024 * 1024


def _max_bytes() -> int:
    return current_app.config["MAX_CONTENT_LENGTH"]


def _save_resume_upload(file) -> dict:
    return save_upload(
        file,
        base_dir=current_app.config["UPLOAD_DIR"],
        subdir="resumes",
        allowed_extensions=DOCUMENT_EXTENSIONS,
        max_bytes=RESUME_MAX_BYTES,
        allowed_mime_types=RESUME_MIME_TYPES,
    )


def _project_or_404(project_id: int) -> Project:
    project = Project.query.filter_by(id=project_id, is_deleted=False).first()
    if project is None:
        raise NotFoundError("Project not found")
    return project


def _project_media_item_or_404(project: Project, media_id: int) -> ProjectMedia:
    item = ProjectMedia.query.filter_by(id=media_id, project_id=project.id).first()
    if item is None:
        raise NotFoundError("Project media not found")
    return item


def _image_upload_settings() -> dict:
    return {
        "allowed_extensions": PROJECT_IMAGE_EXTENSIONS,
        "allowed_mime_types": PROJECT_IMAGE_MIME_TYPES,
        "max_bytes": PROJECT_IMAGE_MAX_BYTES,
    }


def _video_upload_settings() -> dict:
    return {
        "allowed_extensions": PROJECT_VIDEO_EXTENSIONS,
        "allowed_mime_types": PROJECT_VIDEO_MIME_TYPES,
        "max_bytes": PROJECT_VIDEO_MAX_BYTES,
    }


def _save_project_upload(file, media_type: str) -> dict:
    settings = _image_upload_settings() if media_type == "image" else _video_upload_settings()
    return save_upload(
        file,
        base_dir=current_app.config["UPLOAD_DIR"],
        subdir="project-media",
        allowed_extensions=settings["allowed_extensions"],
        max_bytes=settings["max_bytes"],
        allowed_mime_types=settings["allowed_mime_types"],
    )


def _refresh_project_primary(project: Project) -> None:
    images = sorted(
        (item for item in project.media_items if item.media_type == "image"),
        key=lambda item: (item.display_order, item.id),
    )
    primary = next((item for item in images if item.is_primary), None)
    if primary is None and images:
        primary = images[0]
        primary.is_primary = True
    for item in images:
        if item is not primary:
            item.is_primary = False
    for item in project.media_items:
        if item.media_type != "image":
            item.is_primary = False
    project.media_url = primary.url if primary else None
    project.media_type = (
        "image" if primary else ("video" if any(item.media_type == "video" for item in project.media_items) else None)
    )


def _new_project_media(project: Project, saved: dict, media_type: str, display_order: int, is_primary: bool) -> ProjectMedia:
    return ProjectMedia(
        project=project,
        media_type=media_type,
        url=saved["url"],
        filename=saved["filename"],
        mime_type=_mime_for(saved["extension"]),
        size_bytes=saved["size_bytes"],
        checksum_sha256=saved["checksum_sha256"],
        display_order=display_order,
        is_primary=is_primary,
    )


@bp.post("/projects/<int:project_id>/media/images")
@auth_required("editor")
def upload_project_images(project_id):
    project = _project_or_404(project_id)
    files = request.files.getlist("files") or request.files.getlist("file")
    files = [file for file in files if file and file.filename]
    if not files:
        raise ApiError("At least one image is required", status_code=400, code="validation_error")

    settings = _image_upload_settings()
    for file in files:
        validate_upload(file, **settings)

    has_primary = any(item.media_type == "image" and item.is_primary for item in project.media_items)
    next_order = max(
        (item.display_order for item in project.media_items if item.media_type == "image"),
        default=0,
    ) + 1
    created = []
    for offset, file in enumerate(files):
        saved = _save_project_upload(file, "image")
        item = _new_project_media(
            project, saved, "image", next_order + offset, not has_primary and offset == 0
        )
        db.session.add(item)
        created.append(item)
        if offset == 0 and not has_primary:
            has_primary = True

    db.session.flush()
    _refresh_project_primary(project)
    db.session.commit()
    log_activity(g.current_user.id, "project.media.images_upload", entity_type="project", entity_id=project.id)
    return success_response(
        {"project": project.to_dict(detail=True), "items": [item.to_dict() for item in created]},
        status=201,
    )


@bp.post("/projects/<int:project_id>/media/video")
@auth_required("editor")
def upload_project_video(project_id):
    project = _project_or_404(project_id)
    file = request.files.get("file")
    if file is None or not file.filename:
        raise ApiError("A video file is required", status_code=400, code="validation_error")

    validate_upload(file, **_video_upload_settings())
    saved = _save_project_upload(file, "video")
    previous = [item for item in project.media_items if item.media_type == "video"]
    previous_urls = [item.url for item in previous]
    for item in previous:
        project.media_items.remove(item)
        db.session.delete(item)
    item = _new_project_media(project, saved, "video", 0, False)
    db.session.add(item)
    db.session.flush()
    _refresh_project_primary(project)
    db.session.commit()
    for url in previous_urls:
        _delete_local_file(url)
    log_activity(g.current_user.id, "project.media.video_upload", entity_type="project", entity_id=project.id)
    return success_response(
        {"project": project.to_dict(detail=True), "item": item.to_dict()},
        status=201,
    )


@bp.put("/projects/<int:project_id>/media/<int:media_id>/primary")
@auth_required("editor")
def set_project_primary_image(project_id, media_id):
    project = _project_or_404(project_id)
    item = _project_media_item_or_404(project, media_id)
    if item.media_type != "image":
        raise ApiError("Only images can be the primary media", status_code=400, code="validation_error")
    for candidate in project.media_items:
        if candidate.media_type == "image":
            candidate.is_primary = candidate.id == item.id
    _refresh_project_primary(project)
    db.session.commit()
    log_activity(g.current_user.id, "project.media.primary", entity_type="project", entity_id=project.id)
    return success_response({"project": project.to_dict(detail=True), "item": item.to_dict()})


@bp.delete("/projects/<int:project_id>/media/<int:media_id>")
@auth_required("editor")
def delete_project_media_item(project_id, media_id):
    project = _project_or_404(project_id)
    item = _project_media_item_or_404(project, media_id)
    url = item.url
    project.media_items.remove(item)
    db.session.delete(item)
    db.session.flush()
    _refresh_project_primary(project)
    db.session.commit()
    _delete_local_file(url)
    log_activity(g.current_user.id, "project.media.delete", entity_type="project", entity_id=project.id)
    return success_response({"project": project.to_dict(detail=True)})


@bp.delete("/projects/<int:project_id>/media")
@auth_required("editor")
def clear_project_media(project_id):
    project = _project_or_404(project_id)
    urls = [item.url for item in project.media_items]
    for item in list(project.media_items):
        project.media_items.remove(item)
        db.session.delete(item)
    project.media_url = None
    project.media_type = None
    db.session.commit()
    for url in urls:
        _delete_local_file(url)
    log_activity(g.current_user.id, "project.media.clear", entity_type="project", entity_id=project.id)
    return success_response({"project": project.to_dict(detail=True)})


@bp.post("/media")
@auth_required("editor")
def upload_media():
    file = request.files.get("file")
    kind = request.form.get("kind", "image").lower()
    allowed = DOCUMENT_EXTENSIONS if kind in {"document", "pdf", "resume"} else IMAGE_EXTENSIONS

    saved = save_upload(
        file, base_dir=current_app.config["UPLOAD_DIR"], subdir="media",
        allowed_extensions=allowed, max_bytes=_max_bytes(),
    )
    media = MediaFile(
        filename=saved["filename"],
        original_filename=saved["original_filename"],
        mime_type=_mime_for(saved["extension"]),
        size_bytes=saved["size_bytes"],
        url=saved["url"],
        storage_backend=current_app.config.get("MEDIA_STORAGE_BACKEND", "local"),
        checksum_sha256=saved["checksum_sha256"],
        kind="document" if kind in {"document", "pdf", "resume"} else "image",
        uploaded_by=g.current_user.id,
    )
    db.session.add(media)
    db.session.commit()
    log_activity(g.current_user.id, "media.upload", entity_type="media", entity_id=media.id)
    return success_response(media.to_dict(), status=201)


@bp.post("/profile/resume")
@auth_required("editor")
def upload_profile_resume():
    profile = Profile.query.first()
    if profile is None:
        raise NotFoundError("Profile not found")
    file = request.files.get("file")
    if file is None:
        raise ApiError("A PDF file is required", status_code=400, code="validation_error")

    previous_url = profile.resume_url
    saved = _save_resume_upload(file)
    profile.resume_url = saved["url"]
    db.session.commit()
    log_activity(g.current_user.id, "resume.profile_upload", entity_type="profile", entity_id=profile.id)
    return success_response(
        {
            "url": saved["url"],
            "filename": saved["original_filename"],
            "stored_filename": saved["filename"],
            "size_bytes": saved["size_bytes"],
            "previous_url": previous_url,
            "profile": profile.to_dict(),
        },
        status=201,
    )


@bp.get("/media")
@auth_required()
def list_media():
    query = MediaFile.query
    search = request.args.get("q", "").strip()
    if search:
        query = query.filter(MediaFile.original_filename.ilike(f"%{search}%"))
    if request.args.get("kind"):
        query = query.filter(MediaFile.kind == request.args["kind"])
    query = apply_sort(query, MediaFile, default="-created_at")
    page, per_page = parse_pagination(default_per_page=24)
    items, pagination = paginate_query(query, page, per_page)
    return paginated_response([item.to_dict() for item in items], pagination)


@bp.delete("/media/<int:media_id>")
@auth_required("editor")
def delete_media(media_id):
    media = db.session.get(MediaFile, media_id)
    if media is None:
        raise NotFoundError("Media file not found")
    _delete_local_file(media.url)
    db.session.delete(media)
    db.session.commit()
    log_activity(g.current_user.id, "media.delete", entity_type="media", entity_id=media_id)
    return success_response({"message": "Media deleted"})


@bp.get("/resumes")
@auth_required()
def list_resumes():
    items = ResumeVersion.query.order_by(
        ResumeVersion.is_default.desc(), ResumeVersion.created_at.desc()
    ).all()
    return success_response([item.to_dict() for item in items])


@bp.post("/resumes")
@auth_required("editor")
def create_resume():
    raw = request.form.to_dict()
    payload = ResumeSchema().load(_coerce_bools(raw))
    file = request.files.get("file")
    if file is None:
        raise ApiError("A PDF file is required", status_code=400, code="validation_error")

    saved = _save_resume_upload(file)
    resume = ResumeVersion(
        label=payload["label"],
        role_family=payload.get("role_family"),
        file_url=saved["url"],
        mime_type="application/pdf",
        size_bytes=saved["size_bytes"],
        is_default=payload.get("is_default", False),
        is_active=payload.get("is_active", True),
        notes=payload.get("notes"),
    )
    db.session.add(resume)
    db.session.flush()
    if resume.is_default:
        ResumeVersion.query.filter(ResumeVersion.id != resume.id).update({"is_default": False})
    db.session.commit()
    log_activity(g.current_user.id, "resume.create", entity_type="resume", entity_id=resume.id)
    return success_response(resume.to_dict(), status=201)


@bp.put("/resumes/<int:resume_id>")
@auth_required("editor")
def update_resume(resume_id):
    resume = db.session.get(ResumeVersion, resume_id)
    if resume is None:
        raise NotFoundError("Resume not found")
    raw = request.get_json(silent=True) or {}
    payload = ResumeSchema().load(raw, partial=True)
    for key, value in payload.items():
        if key in raw:
            setattr(resume, key, value)
    if resume.is_default:
        ResumeVersion.query.filter(ResumeVersion.id != resume.id).update({"is_default": False})
    db.session.commit()
    log_activity(g.current_user.id, "resume.update", entity_type="resume", entity_id=resume.id)
    return success_response(resume.to_dict())


@bp.delete("/resumes/<int:resume_id>")
@auth_required("editor")
def delete_resume(resume_id):
    resume = db.session.get(ResumeVersion, resume_id)
    if resume is None:
        raise NotFoundError("Resume not found")
    _delete_local_file(resume.file_url)
    db.session.delete(resume)
    db.session.commit()
    log_activity(g.current_user.id, "resume.delete", entity_type="resume", entity_id=resume_id)
    return success_response({"message": "Resume deleted"})


def _coerce_bools(data: dict) -> dict:
    result = dict(data)
    for key in ("is_default", "is_active"):
        if key in result:
            result[key] = str(result[key]).lower() in {"1", "true", "yes", "on"}
    return result


def _mime_for(extension: str) -> str:
    return {
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "webp": "image/webp",
        "gif": "image/gif",
        "pdf": "application/pdf",
        "mp4": "video/mp4",
        "webm": "video/webm",
    }.get(extension, "application/octet-stream")


def _delete_local_file(url: str) -> None:
    if not url or not url.startswith("/uploads/"):
        return
    upload_dir = Path(current_app.config["UPLOAD_DIR"]).resolve()
    relative = url.replace("/uploads/", "", 1)
    target = (upload_dir / relative).resolve()
    if upload_dir in target.parents and target.exists():
        target.unlink()
