import io
from pathlib import Path

PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"0" * 128
PDF_BYTES = b"%PDF-1.4\n" + b"0" * 128


def _create_certificate(client, auth, status="published", title="Cloud Fundamentals"):
    return client.post(
        "/api/v1/admin/certificates",
        headers=auth,
        json={
            "title": title,
            "issuer": "Test Issuer",
            "status": status,
            "description": "A test certificate.",
        },
    )


def _upload_file(client, auth, certificate_id, kind, filename, content, mimetype):
    return client.post(
        f"/api/v1/admin/certificates/{certificate_id}/{kind}",
        headers=auth,
        data={"file": (io.BytesIO(content), filename, mimetype)},
        content_type="multipart/form-data",
    )


def test_certificate_create_then_upload_image_and_pdf(client, auth, app):
    created = _create_certificate(client, auth)
    assert created.status_code == 201, created.get_json()
    certificate = created.get_json()["data"]
    certificate_id = certificate["id"]
    assert certificate["image_url"] is None
    assert certificate["file_url"] is None

    image = _upload_file(client, auth, certificate_id, "image", "cert.png", PNG_BYTES, "image/png")
    assert image.status_code == 201, image.get_json()
    image_data = image.get_json()["data"]
    assert image_data["image_url"].startswith("/uploads/certificates/images/")
    assert image_data["image_filename"] == "cert.png"
    assert image_data["size_bytes"] == len(PNG_BYTES)

    pdf = _upload_file(client, auth, certificate_id, "pdf", "cert.pdf", PDF_BYTES, "application/pdf")
    assert pdf.status_code == 201, pdf.get_json()
    pdf_data = pdf.get_json()["data"]
    assert pdf_data["file_url"].startswith("/uploads/certificates/pdfs/")
    assert pdf_data["file_filename"] == "cert.pdf"
    assert pdf_data["size_bytes"] == len(PDF_BYTES)

    detail = client.get(f"/api/v1/admin/certificates/{certificate_id}", headers=auth).get_json()["data"]
    assert detail["image_url"] == image_data["image_url"]
    assert detail["image_filename"] == "cert.png"
    assert detail["file_url"] == pdf_data["file_url"]
    assert detail["file_filename"] == "cert.pdf"

    upload_dir = Path(app.config["UPLOAD_DIR"])
    assert (upload_dir / image_data["image_url"].removeprefix("/uploads/")).is_file()
    assert (upload_dir / pdf_data["file_url"].removeprefix("/uploads/")).is_file()


def test_certificate_replace_image(client, auth, app):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]

    first = _upload_file(client, auth, certificate_id, "image", "first.png", PNG_BYTES, "image/png")
    assert first.status_code == 201
    first_url = first.get_json()["data"]["image_url"]

    second = _upload_file(client, auth, certificate_id, "image", "second.png", PNG_BYTES, "image/png")
    assert second.status_code == 201
    second_url = second.get_json()["data"]["image_url"]
    assert second_url != first_url

    detail = client.get(f"/api/v1/admin/certificates/{certificate_id}", headers=auth).get_json()["data"]
    assert detail["image_url"] == second_url
    assert detail["image_filename"] == "second.png"

    upload_dir = Path(app.config["UPLOAD_DIR"])
    assert not (upload_dir / first_url.removeprefix("/uploads/")).exists()
    assert (upload_dir / second_url.removeprefix("/uploads/")).is_file()


def test_certificate_replace_pdf(client, auth, app):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]

    first = _upload_file(client, auth, certificate_id, "pdf", "first.pdf", PDF_BYTES, "application/pdf")
    assert first.status_code == 201
    first_url = first.get_json()["data"]["file_url"]

    second = _upload_file(client, auth, certificate_id, "pdf", "second.pdf", PDF_BYTES, "application/pdf")
    assert second.status_code == 201
    second_url = second.get_json()["data"]["file_url"]
    assert second_url != first_url

    detail = client.get(f"/api/v1/admin/certificates/{certificate_id}", headers=auth).get_json()["data"]
    assert detail["file_url"] == second_url
    assert detail["file_filename"] == "second.pdf"

    upload_dir = Path(app.config["UPLOAD_DIR"])
    assert not (upload_dir / first_url.removeprefix("/uploads/")).exists()
    assert (upload_dir / second_url.removeprefix("/uploads/")).is_file()


def test_certificate_remove_image(client, auth, app):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]
    _upload_file(client, auth, certificate_id, "image", "cert.png", PNG_BYTES, "image/png")

    removed = client.delete(f"/api/v1/admin/certificates/{certificate_id}/image", headers=auth)
    assert removed.status_code == 200, removed.get_json()
    detail = client.get(f"/api/v1/admin/certificates/{certificate_id}", headers=auth).get_json()["data"]
    assert detail["image_url"] is None
    assert detail["image_filename"] is None
    assert detail["image_size_bytes"] is None


def test_certificate_remove_pdf(client, auth, app):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]
    _upload_file(client, auth, certificate_id, "pdf", "cert.pdf", PDF_BYTES, "application/pdf")

    removed = client.delete(f"/api/v1/admin/certificates/{certificate_id}/pdf", headers=auth)
    assert removed.status_code == 200, removed.get_json()
    detail = client.get(f"/api/v1/admin/certificates/{certificate_id}", headers=auth).get_json()["data"]
    assert detail["file_url"] is None
    assert detail["file_filename"] is None
    assert detail["file_size_bytes"] is None


def test_public_certificate_image_gated_by_status(client, auth, app):
    published = _create_certificate(client, auth, status="published", title="Published Cert")
    published_id = published.get_json()["data"]["id"]
    image_resp = _upload_file(client, auth, published_id, "image", "pub.png", PNG_BYTES, "image/png")
    assert image_resp.status_code == 201
    published_url = image_resp.get_json()["data"]["image_url"]
    draft = _create_certificate(client, auth, status="draft", title="Draft Cert")
    draft_id = draft.get_json()["data"]["id"]
    draft_resp = _upload_file(client, auth, draft_id, "image", "draft.png", PNG_BYTES, "image/png")
    assert draft_resp.status_code == 201
    draft_url = draft_resp.get_json()["data"]["image_url"]

    archived = _create_certificate(client, auth, status="archived", title="Archived Cert")
    archived_id = archived.get_json()["data"]["id"]
    archived_resp = _upload_file(client, auth, archived_id, "image", "arch.png", PNG_BYTES, "image/png")
    assert archived_resp.status_code == 201
    archived_url = archived_resp.get_json()["data"]["image_url"]

    assert client.get(f"/api/v1/certificates/{published_id}/image").status_code == 200
    assert client.get(f"/api/v1/certificates/{draft_id}/image").status_code == 404
    assert client.get(f"/api/v1/certificates/{archived_id}/image").status_code == 404

    # Direct /uploads access is also gated for certificate paths.
    assert client.get(published_url).status_code == 200
    assert client.get(draft_url).status_code == 404
    assert client.get(archived_url).status_code == 404


def test_public_certificate_pdf_view_and_download(client, auth, app):
    published = _create_certificate(client, auth, status="published", title="PDF Cert")
    published_id = published.get_json()["data"]["id"]
    _upload_file(client, auth, published_id, "pdf", "report.pdf", PDF_BYTES, "application/pdf")

    view = client.get(f"/api/v1/certificates/{published_id}/pdf")
    assert view.status_code == 200
    assert view.mimetype == "application/pdf"
    assert view.data.startswith(b"%PDF-")

    download = client.get(f"/api/v1/certificates/{published_id}/pdf/download")
    assert download.status_code == 200
    assert download.mimetype == "application/pdf"
    disposition = download.headers.get("Content-Disposition", "")
    assert "attachment" in disposition
    assert disposition.endswith(".pdf")

    draft = _create_certificate(client, auth, status="draft", title="Draft PDF Cert")
    draft_id = draft.get_json()["data"]["id"]
    _upload_file(client, auth, draft_id, "pdf", "draft.pdf", PDF_BYTES, "application/pdf")
    assert client.get(f"/api/v1/certificates/{draft_id}/pdf").status_code == 404
    assert client.get(f"/api/v1/certificates/{draft_id}/pdf/download").status_code == 404


def test_certificate_rejects_invalid_image(client, auth):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]

    cases = [
        ("cert.exe", b"MZ\x90\x00", "application/octet-stream", 415),
        ("fake.png", b"not really a png", "image/png", 415),
        ("mismatch.png", PDF_BYTES, "image/png", 415),
        ("cert.webp", b"RIFF....XXXX", "image/webp", 415),
    ]
    for filename, content, mimetype, expected in cases:
        response = _upload_file(client, auth, certificate_id, "image", filename, content, mimetype)
        assert response.status_code == expected, (filename, response.get_json())


def test_certificate_rejects_invalid_pdf(client, auth):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]

    cases = [
        ("cert.png", PNG_BYTES, "image/png", 415),
        ("fake.pdf", b"not really a pdf", "application/pdf", 415),
        ("mismatch.pdf", PNG_BYTES, "application/pdf", 415),
    ]
    for filename, content, mimetype, expected in cases:
        response = _upload_file(client, auth, certificate_id, "pdf", filename, content, mimetype)
        assert response.status_code == expected, (filename, response.get_json())


def test_certificate_rejects_oversized_files(client, auth):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]

    oversized_image = PNG_BYTES[:8] + b"0" * (5 * 1024 * 1024)
    response = _upload_file(
        client, auth, certificate_id, "image", "large.png", oversized_image, "image/png"
    )
    assert response.status_code == 413, response.get_json()

    oversized_pdf = PDF_BYTES[:5] + b"0" * (10 * 1024 * 1024)
    response = _upload_file(
        client, auth, certificate_id, "pdf", "large.pdf", oversized_pdf, "application/pdf"
    )
    assert response.status_code == 413, response.get_json()


def test_certificate_upload_requires_authentication(client, auth):
    created = _create_certificate(client, auth)
    certificate_id = created.get_json()["data"]["id"]

    response = client.post(
        f"/api/v1/admin/certificates/{certificate_id}/image",
        data={"file": (io.BytesIO(PNG_BYTES), "cert.png")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 401

    response = client.post(
        f"/api/v1/admin/certificates/{certificate_id}/pdf",
        data={"file": (io.BytesIO(PDF_BYTES), "cert.pdf")},
        content_type="multipart/form-data",
    )
    assert response.status_code == 401

    response = client.delete(f"/api/v1/admin/certificates/{certificate_id}/image")
    assert response.status_code == 401

    response = client.delete(f"/api/v1/admin/certificates/{certificate_id}/pdf")
    assert response.status_code == 401
