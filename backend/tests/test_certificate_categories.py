def test_category_creation_trims_name_and_persists(client, auth):
    response = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": "   Artificial Intelligence   "},
    )
    assert response.status_code == 201
    category = response.get_json()["data"]
    assert category["name"] == "Artificial Intelligence"
    assert category["slug"] == "artificial-intelligence"

    listing = client.get("/api/v1/admin/certificate-categories", headers=auth)
    assert listing.status_code == 200
    assert any(item["id"] == category["id"] for item in listing.get_json()["data"])

    detail = client.get(
        f"/api/v1/admin/certificate-categories/{category['id']}", headers=auth
    )
    assert detail.get_json()["data"]["name"] == "Artificial Intelligence"


def test_category_duplicates_are_case_insensitive(client, auth):
    first = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": "Cloud Computing"},
    )
    assert first.status_code == 201

    duplicate = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": "  cloud computing  "},
    )
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"]["code"] == "conflict"
    assert "already exists" in duplicate.get_json()["error"]["message"]


def test_category_creation_rejects_empty_and_short_names(client, auth):
    empty = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": ""},
    )
    assert empty.status_code == 422

    whitespace = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": "     "},
    )
    assert whitespace.status_code == 400
    assert whitespace.get_json()["error"]["code"] == "validation_error"

    short = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": " A "},
    )
    assert short.status_code == 400


def test_category_endpoints_require_authentication_and_writer_role(client, role_headers):
    assert client.get("/api/v1/admin/certificate-categories").status_code == 401
    viewer = role_headers("viewer")
    assert client.get("/api/v1/admin/certificate-categories", headers=viewer).status_code == 200
    assert (
        client.post(
            "/api/v1/admin/certificate-categories",
            headers=viewer,
            json={"name": "Viewer Category"},
        ).status_code
        == 403
    )


def test_certificate_can_use_new_category_and_change_it(client, auth):
    first = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": "Cybersecurity"},
    ).get_json()["data"]
    second = client.post(
        "/api/v1/admin/certificate-categories",
        headers=auth,
        json={"name": "Data Science"},
    ).get_json()["data"]

    certificate = client.post(
        "/api/v1/admin/certificates",
        headers=auth,
        json={
            "title": "Security Credential",
            "issuer": "Example Issuer",
            "category_id": first["id"],
            "status": "published",
        },
    )
    assert certificate.status_code == 201
    certificate_id = certificate.get_json()["data"]["id"]
    assert certificate.get_json()["data"]["category"]["name"] == "Cybersecurity"

    updated = client.put(
        f"/api/v1/admin/certificates/{certificate_id}",
        headers=auth,
        json={"category_id": second["id"]},
    )
    assert updated.status_code == 200
    assert updated.get_json()["data"]["category"]["name"] == "Data Science"

    detail = client.get(f"/api/v1/admin/certificates/{certificate_id}", headers=auth)
    assert detail.get_json()["data"]["category"]["id"] == second["id"]
