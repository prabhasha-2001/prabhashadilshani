def _create_project(client, auth, title, featured=False, display_order=0):
    response = client.post(
        "/api/v1/admin/projects",
        headers=auth,
        json={
            "title": title,
            "short_description": f"Reorder test project for {title}.",
            "status": "published",
            "featured": featured,
            "display_order": display_order,
        },
    )
    assert response.status_code == 201, response.get_json()
    return response.get_json()["data"]


def _admin_projects(client, auth):
    response = client.get("/api/v1/admin/projects?per_page=100", headers=auth)
    assert response.status_code == 200, response.get_json()
    return response.get_json()["data"]


def test_reorder_projects_persists_global_display_order(client, auth):
    first = _create_project(client, auth, "Reorder Alpha", display_order=101)
    second = _create_project(client, auth, "Reorder Beta", display_order=102)
    third = _create_project(client, auth, "Reorder Gamma", display_order=103)
    ordered_ids = [third["id"], first["id"], second["id"]]

    response = client.put(
        "/api/v1/admin/projects/order",
        headers=auth,
        json={"ordered_ids": ordered_ids},
    )
    assert response.status_code == 200, response.get_json()
    data = response.get_json()["data"]
    assert data["ordered_ids"] == ordered_ids
    assert [item["display_order"] for item in data["items"]] == list(range(1, len(data["items"]) + 1))

    listing = _admin_projects(client, auth)
    assert [item["id"] for item in listing if not item["featured"]][-3:] == ordered_ids

    public = client.get("/api/v1/projects?per_page=100&featured=false").get_json()["data"]
    assert [item["id"] for item in public][-3:] == ordered_ids


def test_reorder_rejects_duplicates_missing_and_mixed_featured_projects(client, auth):
    projects = _admin_projects(client, auth)
    featured_id = next(item["id"] for item in projects if item["featured"])
    plain_id = next(item["id"] for item in projects if not item["featured"])

    duplicate = client.put(
        "/api/v1/admin/projects/order",
        headers=auth,
        json={"ordered_ids": [plain_id, plain_id]},
    )
    assert duplicate.status_code == 400

    missing = client.put(
        "/api/v1/admin/projects/order",
        headers=auth,
        json={"ordered_ids": [999999]},
    )
    assert missing.status_code == 404

    mixed = client.put(
        "/api/v1/admin/projects/order",
        headers=auth,
        json={"ordered_ids": [featured_id, plain_id]},
    )
    assert mixed.status_code == 400
    assert "separately" in mixed.get_json()["error"]["message"]


def test_viewer_cannot_reorder_projects(client, role_headers):
    viewer = role_headers("viewer")
    project_id = _admin_projects(client, viewer)[0]["id"]
    response = client.put(
        "/api/v1/admin/projects/order",
        headers=viewer,
        json={"ordered_ids": [project_id]},
    )
    assert response.status_code == 403
