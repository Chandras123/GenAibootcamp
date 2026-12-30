from fastapi.testclient import TestClient


def test_liveness_health_check(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "service" in data
    assert "version" in data


def test_api_v1_health_check_when_db_connected(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(
        "app.api.routes.health.check_database_connection",
        lambda: (True, None),
    )

    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"]["status"] == "connected"


def test_api_v1_health_check_when_db_disconnected(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(
        "app.api.routes.health.check_database_connection",
        lambda: (False, "Database connection failed"),
    )

    response = client.get("/api/v1/health")
    assert response.status_code == 503
    data = response.json()
    assert data["status"] == "degraded"
    assert data["database"]["status"] == "disconnected"
    assert data["database"]["message"] == "Database connection failed"


def test_not_found_returns_standard_error_payload(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    data = response.json()
    assert "error" in data
    assert data["error"]["code"] == "http_404"
    assert data["error"]["message"] == "Not Found"


def test_cors_headers_present_for_allowed_origin(client: TestClient) -> None:
    origin = "http://localhost:5173"
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin
