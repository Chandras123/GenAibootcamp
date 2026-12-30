from fastapi.testclient import TestClient

from app.main import create_app


def test_graphql_health_and_case_context() -> None:
    client = TestClient(create_app())
    assert client.get("/health").status_code == 200
    resp = client.post(
        "/graphql",
        json={
            "query": '{ caseContext(soNumber: "SO-34771205") { soNumber state employeeName } }'
        },
    )
    assert resp.status_code == 200
    data = resp.json()["data"]["caseContext"]
    assert data["soNumber"] == "SO-34771205"
    assert data["state"] == "CA"
