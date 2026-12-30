from fastapi.testclient import TestClient

from app.main import create_app


def test_llmgateway_redacts_pii_and_records_langwatch_trace() -> None:
    client = TestClient(create_app())
    assert client.get("/health").status_code == 200
    resp = client.post(
        "/v1/generate",
        json={
            "agent_name": "SO Validation Agent",
            "prompt": "Check SSN 123-45-6789 email alice@trinet.com phone 555-234-5678",
            "fallback_text": "Validation completed.",
            "trace_id": "trc-test-01",
            "so_number": "SO-34771205",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "[REDACTED-SSN]" in data["prompt_summary"]
    assert "[REDACTED-EMAIL]" in data["prompt_summary"]
    assert "[REDACTED-PHONE]" in data["prompt_summary"]
    lw = client.get("/v1/langwatch/traces").json()
    assert lw["enabled"] is True
    assert lw["count"] >= 1
    assert lw["traces"][0]["trace_id"] == "trc-test-01"
