from fastapi.testclient import TestClient

from app.main import create_app


def test_agents_health_and_stage_list() -> None:
    client = TestClient(create_app())
    assert client.get("/health").status_code == 200
    data = client.get("/v1/agents").json()
    assert data["supervisor"] == "Supervisor Agent"
    stages = [s["stage"] for s in data["stages"]]
    assert stages == [
        "so_validation",
        "compliance",
        "payroll_calculation",
        "execution",
        "output_validation",
    ]
