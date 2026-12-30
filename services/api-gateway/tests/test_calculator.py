import pytest
from fastapi.testclient import TestClient


@pytest.mark.parametrize(
    ("a", "b", "operation", "expected"),
    [
        (10, 5, "add", 15),
        (10, 5, "subtract", 5),
        (10, 5, "multiply", 50),
        (10, 4, "divide", 2.5),
    ],
)
def test_calculate_operations(
    client: TestClient,
    a: float,
    b: float,
    operation: str,
    expected: float,
) -> None:
    response = client.post(
        "/api/v1/calculator/calculate",
        json={"a": a, "b": b, "operation": operation},
    )
    assert response.status_code == 200
    assert response.json() == {
        "a": a,
        "b": b,
        "operation": operation,
        "result": expected,
    }


def test_calculate_divide_by_zero(client: TestClient) -> None:
    response = client.post(
        "/api/v1/calculator/calculate",
        json={"a": 10, "b": 0, "operation": "divide"},
    )
    assert response.status_code == 400
    data = response.json()
    assert data["error"]["code"] == "division_by_zero"
    assert data["error"]["message"] == "Cannot divide by zero."


def test_calculate_invalid_operation(client: TestClient) -> None:
    response = client.post(
        "/api/v1/calculator/calculate",
        json={"a": 10, "b": 2, "operation": "modulo"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
