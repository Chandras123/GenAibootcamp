from fastapi.testclient import TestClient

from app.main import create_app


def test_mcp_health_and_tools_listing() -> None:
    client = TestClient(create_app())
    assert client.get("/health").status_code == 200
    tools = client.get("/tools").json()
    assert tools["read_only"] is True
    names = {t["name"] for t in tools["tools"]}
    assert {"get_case_context", "get_legal_rule", "list_service_orders"} <= names
