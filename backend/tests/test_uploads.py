import io
from pathlib import Path

PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"0" * 128
PDF_BYTES = b"%PDF-1.4\n" + b"0" * 128
MP4_BYTES = b"\x00\x00\x00\x18ftypisom" + b"0" * 128
WEBM_BYTES = (
    b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\xf7\x81\x01\x42\xf2\x81\x04"
    b"\x42\xf3\x81\x08\x42\x82\x84webm" + b"0" * 128
)


def test_media_upload_and_delete(client, auth):
    response = client.post(
        "/api/v1/admin/media",
        headers=auth,
        data={"file": (io.BytesIO(PNG_BYTES), "photo.png")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 201, response.get_json()
    media = response.get_json()["data"]
    assert media["mime_type"] == "image/png"
    assert media["url"].startswith("/uploads/media/")

    listing = client.get("/api/v1/admin/media", headers=auth).get_json()["data"]
    assert len(listing) == 1

    assert client.delete(f"/api/v1/admin/media/{media['id']}", headers=auth).status_code == 200
    assert client.get("/api/v1/admin/media", headers=auth).get_json()["data"] == []


def test_avatar_upload_is_persisted_and_published(client, auth, app):
    original = client.get("/api/v1/admin/profile", headers=auth).get_json()["data"]
    response = client.post(
        "/api/v1/admin/media",
        headers=auth,
        data={"file": (io.BytesIO(PNG_BYTES), "avatar.png"), "kind": "image"},
        content_type="multipart/form-data",
    )
    assert response.status_code == 201, response.get_json()
    url = response.get_json()["data"]["url"]

    saved_file = Path(app.config["UPLOAD_DIR"]) / url.removeprefix("/uploads/")
    assert saved_file.is_file()
    assert saved_file.read_bytes().startswith(PNG_BYTES[:8])

    saved_profile = client.put(
        "/api/v1/admin/profile", headers=auth, json={"avatar_url": url}
    )
    assert saved_profile.status_code == 200, saved_profile.get_json()
    assert saved_profile.get_json()["data"]["avatar_url"] == url

    public_profile = client.get("/api/v1/profile").get_json()["data"]
    assert public_profile["avatar_url"] == url
    assert public_profile["full_name"] == original["full_name"]

    image = client.get(url)
    assert image.status_code == 200
    assert image.mimetype == "image/png"
    assert image.data.startswith(PNG_BYTES[:8])


def test_upload_rejects_disallowed_extension(client, auth):
    response = client.post(
        "/api/v1/admin/media",
        headers=auth,
        data={"file": (io.BytesIO(b"hello"), "script.exe")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 415
    assert response.get_json()["error"]["code"] == "unsupported_media_type"


def test_upload_rejects_mismatched_content(client, auth):
    response = client.post(
        "/api/v1/admin/media",
        headers=auth,
        data={"file": (io.BytesIO(b"not really a png"), "fake.png")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 415


def test_resume_upload_default_and_download(client, auth):
    first = client.post(
        "/api/v1/admin/resumes",
        headers=auth,
        data={"label": "Data CV", "is_default": "true", "file": (io.BytesIO(PDF_BYTES), "cv.pdf")},
        content_type="multipart/form-data",
    )
    assert first.status_code == 201, first.get_json()
    resume = first.get_json()["data"]
    assert resume["is_default"] is True

    second = client.post(
        "/api/v1/admin/resumes",
        headers=auth,
        data={"label": "ML CV", "is_default": "true", "file": (io.BytesIO(PDF_BYTES), "cv2.pdf")},
        content_type="multipart/form-data",
    )
    assert second.status_code == 201

    resumes = client.get("/api/v1/admin/resumes", headers=auth).get_json()["data"]
    defaults = [item for item in resumes if item["is_default"]]
    assert len(defaults) == 1
    assert defaults[0]["label"] == "ML CV"

    download = client.get(f"/api/v1/resumes/{resume['id']}/download")
    assert download.status_code == 200
    url = download.get_json()["data"]["download_url"]
    file_response = client.get(url)
    assert file_response.status_code == 200
    assert file_response.mimetype == "application/pdf"


def test_resume_requires_pdf(client, auth):
    response = client.post(
        "/api/v1/admin/resumes",
        headers=auth,
        data={"label": "Fake CV", "file": (io.BytesIO(PNG_BYTES), "cv.png")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 415


def test_profile_resume_upload_publishes_to_public_profile(client, auth, app):
    original = client.get("/api/v1/admin/profile", headers=auth).get_json()["data"]
    response = client.post(
        "/api/v1/admin/profile/resume",
        headers=auth,
        data={"file": (io.BytesIO(PDF_BYTES), "resume.pdf", "application/pdf")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 201, response.get_json()
    payload = response.get_json()["data"]
    url = payload["url"]
    assert url.startswith("/uploads/resumes/")
    assert payload["filename"] == "resume.pdf"
    assert payload["previous_url"] == original.get("resume_url")

    saved_file = Path(app.config["UPLOAD_DIR"]) / url.removeprefix("/uploads/")
    assert saved_file.is_file()
    assert saved_file.read_bytes().startswith(b"%PDF-")
    assert saved_file.name != "resume.pdf"

    admin_profile = client.get("/api/v1/admin/profile", headers=auth).get_json()["data"]
    assert admin_profile["resume_url"] == url
    assert admin_profile["full_name"] == original["full_name"]
    assert admin_profile["avatar_url"] == original.get("avatar_url")

    public_profile = client.get("/api/v1/profile").get_json()["data"]
    assert public_profile["resume_url"] == url
    assert public_profile["full_name"] == original["full_name"]

    pdf = client.get(url)
    assert pdf.status_code == 200
    assert pdf.mimetype == "application/pdf"
    assert pdf.data.startswith(b"%PDF-")


def test_profile_resume_rejects_unsafe_files(client, auth):
    oversized = b"%PDF-1.4\n" + b"0" * (5 * 1024 * 1024)
    cases = [
        ("photo.jpg", PNG_BYTES, "image/jpeg", 415),
        ("photo.png", PNG_BYTES, "image/png", 415),
        ("malware.exe", b"MZ\x90\x00", "application/octet-stream", 415),
        ("fake.pdf", b"not really a pdf", "application/pdf", 415),
        ("mismatch.pdf", PDF_BYTES, "image/png", 415),
        ("large.pdf", oversized, "application/pdf", 413),
    ]
    for filename, content, mimetype, expected_status in cases:
        response = client.post(
            "/api/v1/admin/profile/resume",
            headers=auth,
            data={"file": (io.BytesIO(content), filename, mimetype)},
            content_type="multipart/form-data",
        )
        assert response.status_code == expected_status, (filename, response.get_json())


def test_profile_resume_sanitizes_filename_and_keeps_previous_file(client, auth, app):
    first = client.post(
        "/api/v1/admin/profile/resume",
        headers=auth,
        data={"file": (io.BytesIO(PDF_BYTES), "first.pdf", "application/pdf")},
        content_type="multipart/form-data",
    )
    assert first.status_code == 201, first.get_json()
    first_url = first.get_json()["data"]["url"]

    second = client.post(
        "/api/v1/admin/profile/resume",
        headers=auth,
        data={"file": (io.BytesIO(PDF_BYTES), "../../unsafe resume.pdf", "application/pdf")},
        content_type="multipart/form-data",
    )
    assert second.status_code == 201, second.get_json()
    second_url = second.get_json()["data"]["url"]
    assert second_url.startswith("/uploads/resumes/")
    stored_name = second_url.rsplit("/", 1)[-1]
    assert "/" not in stored_name and "\\" not in stored_name and ".." not in stored_name
    assert stored_name.endswith(".pdf")
    assert first_url != second_url

    upload_dir = Path(app.config["UPLOAD_DIR"])
    assert (upload_dir / first_url.removeprefix("/uploads/")).is_file()
    assert (upload_dir / second_url.removeprefix("/uploads/")).is_file()


def _projects(client, auth, per_page=2):
    projects = client.get(
        f"/api/v1/admin/projects?per_page={per_page}", headers=auth
    ).get_json()["data"]
    assert len(projects) >= per_page
    return projects[:per_page]


def _admin_project(client, auth, project_id):
    return client.get(f"/api/v1/admin/projects/{project_id}", headers=auth).get_json()["data"]


def _public_project(client, slug):
    return client.get(f"/api/v1/projects/{slug}").get_json()["data"]


def test_project_image_gallery_is_scoped_and_primary_is_selectable(client, auth, app):
    project_a, project_b = _projects(client, auth)
    response = client.post(
        f"/api/v1/admin/projects/{project_a['id']}/media/images",
        headers=auth,
        data={
            "files": [
                (io.BytesIO(PNG_BYTES), "a-first.png", "image/png"),
                (io.BytesIO(PNG_BYTES), "a-second.png", "image/png"),
            ]
        },
        content_type="multipart/form-data",
    )
    assert response.status_code == 201, response.get_json()
    items = response.get_json()["data"]["items"]
    assert len(items) == 2
    assert [item["media_type"] for item in items] == ["image", "image"]
    assert items[0]["is_primary"] is True
    assert items[1]["is_primary"] is False
    first_url = items[0]["url"]
    second_url = items[1]["url"]

    other = client.post(
        f"/api/v1/admin/projects/{project_b['id']}/media/images",
        headers=auth,
        data={"files": [(io.BytesIO(PNG_BYTES), "b-first.png", "image/png")]},
        content_type="multipart/form-data",
    )
    assert other.status_code == 201, other.get_json()
    other_url = other.get_json()["data"]["items"][0]["url"]
    assert other_url != first_url

    admin_a = _admin_project(client, auth, project_a["id"])
    admin_b = _admin_project(client, auth, project_b["id"])
    assert [item["url"] for item in admin_a["media_items"]] == [first_url, second_url]
    assert [item["url"] for item in admin_b["media_items"]] == [other_url]
    assert admin_a["media_url"] == first_url
    assert admin_b["media_url"] == other_url

    primary = client.put(
        f"/api/v1/admin/projects/{project_a['id']}/media/{items[1]['id']}/primary",
        headers=auth,
    )
    assert primary.status_code == 200, primary.get_json()
    assert _admin_project(client, auth, project_a["id"])["media_url"] == second_url
    assert _admin_project(client, auth, project_b["id"])["media_url"] == other_url

    removed = client.delete(
        f"/api/v1/admin/projects/{project_a['id']}/media/{items[1]['id']}",
        headers=auth,
    )
    assert removed.status_code == 200, removed.get_json()
    remaining = _admin_project(client, auth, project_a["id"])
    assert [item["url"] for item in remaining["media_items"]] == [first_url]
    assert remaining["media_url"] == first_url
    assert _admin_project(client, auth, project_b["id"])["media_url"] == other_url

    public_a = _public_project(client, project_a["slug"])
    public_b = _public_project(client, project_b["slug"])
    assert [item["url"] for item in public_a["media_items"]] == [first_url]
    assert [item["url"] for item in public_b["media_items"]] == [other_url]

    upload_dir = Path(app.config["UPLOAD_DIR"])
    assert (upload_dir / second_url.removeprefix("/uploads/")).exists() is False


def test_project_video_is_separate_and_replaced_only_for_its_project(client, auth, app):
    project_a, project_b = _projects(client, auth)
    image = client.post(
        f"/api/v1/admin/projects/{project_a['id']}/media/images",
        headers=auth,
        data={"files": [(io.BytesIO(PNG_BYTES), "cover.png", "image/png")]},
        content_type="multipart/form-data",
    )
    assert image.status_code == 201, image.get_json()
    cover_url = image.get_json()["data"]["items"][0]["url"]

    video = client.post(
        f"/api/v1/admin/projects/{project_a['id']}/media/video",
        headers=auth,
        data={"file": (io.BytesIO(MP4_BYTES), "demo.mp4", "video/mp4")},
        content_type="multipart/form-data",
    )
    assert video.status_code == 201, video.get_json()
    first_video_url = video.get_json()["data"]["item"]["url"]
    assert video.get_json()["data"]["item"]["media_type"] == "video"
    assert _admin_project(client, auth, project_a["id"])["media_url"] == cover_url

    other_video = client.post(
        f"/api/v1/admin/projects/{project_b['id']}/media/video",
        headers=auth,
        data={"file": (io.BytesIO(WEBM_BYTES), "other.webm", "video/webm")},
        content_type="multipart/form-data",
    )
    assert other_video.status_code == 201, other_video.get_json()
    other_video_url = other_video.get_json()["data"]["item"]["url"]

    replacement = client.post(
        f"/api/v1/admin/projects/{project_a['id']}/media/video",
        headers=auth,
        data={"file": (io.BytesIO(MP4_BYTES), "demo-two.mp4", "video/mp4")},
        content_type="multipart/form-data",
    )
    assert replacement.status_code == 201, replacement.get_json()
    second_video_url = replacement.get_json()["data"]["item"]["url"]

    upload_dir = Path(app.config["UPLOAD_DIR"])
    assert not (upload_dir / first_video_url.removeprefix("/uploads/")).exists()
    assert (upload_dir / second_video_url.removeprefix("/uploads/")).is_file()
    assert (upload_dir / other_video_url.removeprefix("/uploads/")).is_file()

    admin_a = _admin_project(client, auth, project_a["id"])
    admin_b = _admin_project(client, auth, project_b["id"])
    assert [item["url"] for item in admin_a["media_items"] if item["media_type"] == "video"] == [second_video_url]
    assert [item["url"] for item in admin_b["media_items"] if item["media_type"] == "video"] == [other_video_url]

    removed = client.delete(
        f"/api/v1/admin/projects/{project_a['id']}/media/{replacement.get_json()['data']['item']['id']}",
        headers=auth,
    )
    assert removed.status_code == 200, removed.get_json()
    assert _admin_project(client, auth, project_a["id"])["media_url"] == cover_url
    assert [
        item["url"]
        for item in _admin_project(client, auth, project_b["id"])["media_items"]
        if item["media_type"] == "video"
    ] == [other_video_url]


def test_project_media_rejects_unsafe_files(client, auth):
    project = _projects(client, auth, 1)[0]
    oversized = PNG_BYTES[:8] + b"0" * (5 * 1024 * 1024)
    image_cases = [
        ("fake.mp4", PNG_BYTES, "video/mp4", 415),
        ("mismatch.png", PNG_BYTES, "video/mp4", 415),
        ("malware.exe", b"MZ\x90\x00", "application/octet-stream", 415),
        ("large.png", oversized, "image/png", 413),
    ]
    for filename, content, mimetype, expected_status in image_cases:
        response = client.post(
            f"/api/v1/admin/projects/{project['id']}/media/images",
            headers=auth,
            data={"files": [(io.BytesIO(content), filename, mimetype)]},
            content_type="multipart/form-data",
        )
        assert response.status_code == expected_status, (filename, response.get_json())

    video_cases = [
        ("fake.mp4", PNG_BYTES, "video/mp4", 415),
        ("fake.webm", b"not a webm", "video/webm", 415),
    ]
    for filename, content, mimetype, expected_status in video_cases:
        response = client.post(
            f"/api/v1/admin/projects/{project['id']}/media/video",
            headers=auth,
            data={"file": (io.BytesIO(content), filename, mimetype)},
            content_type="multipart/form-data",
        )
        assert response.status_code == expected_status, (filename, response.get_json())


def test_existing_project_without_uploaded_media_still_loads(client):
    project = client.get("/api/v1/projects?per_page=1").get_json()["data"][0]
    detail = _public_project(client, project["slug"])
    assert detail["media_items"] == []
    assert "media_url" in detail
    assert "media_type" in detail
