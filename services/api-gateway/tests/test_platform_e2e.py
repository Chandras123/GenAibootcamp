from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.models import ServiceOrder
from app.db.seed import seed_demo_data
from app.db.session import get_db
from app.main import create_app


@pytest.fixture
def e2e_client() -> Generator[tuple[TestClient, sessionmaker], None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    # Seed realistic dataset once per test
    db: Session = TestingSession()
    seed_demo_data(db)
    db.close()

    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    Base.metadata.drop_all(bind=engine)


def test_scenario_1_standard_termination_end_to_end(e2e_client) -> None:
    client, _ = e2e_client

    # Starts Pending
    detail = client.get("/api/v1/service-orders/SO-34771230")
    assert detail.status_code == 200
    assert detail.json()["service_order"]["status"] == "Pending"

    # Run full pipeline synchronously
    proc = client.post(
        "/api/v1/service-orders/SO-34771230/process",
        json={"run_sync": True, "idempotency_key": "test-s1-key"},
    )
    assert proc.status_code == 202
    assert proc.json()["service_order_status"] == "Approval Pending"
    assert proc.json()["created_new"] is True

    # Re-sending identical idempotency key does NOT create duplicate run
    dup = client.post(
        "/api/v1/service-orders/SO-34771230/process",
        json={"run_sync": True, "idempotency_key": "test-s1-key"},
    )
    assert dup.status_code == 202
    assert dup.json()["created_new"] is False

    # Mark as Reviewed (HITL #2)
    approve = client.post("/api/v1/service-orders/SO-34771230/approve", json={})
    assert approve.status_code == 200
    assert approve.json()["service_order"]["status"] == "Review Completed"

    # Export JSON, DOC, and PDF with non-posting disclaimer
    for fmt, expected_header in [
        ("json", "application/json"),
        ("doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("pdf", "application/pdf"),
    ]:
        exp = client.get(f"/api/v1/service-orders/SO-34771230/export?format={fmt}")
        assert exp.status_code == 200
        assert exp.headers["x-trinet-posting-mode"] == "READ_ONLY_NON_POSTING"
        assert expected_header in exp.headers["content-type"]
        if fmt == "json":
            assert "NON-POSTING" in exp.json()["disclaimer"]


def test_scenario_2_exception_termination_hitl_rerun_end_to_end(e2e_client) -> None:
    client, _ = e2e_client

    # Run pipeline on CA involuntary order with omitted PTO -> pauses at Action Required
    proc = client.post(
        "/api/v1/service-orders/SO-34771231/process",
        json={"run_sync": True},
    )
    assert proc.status_code == 202
    assert proc.json()["service_order_status"] == "Action Required"

    # Cannot approve while Action Required
    blocked = client.post("/api/v1/service-orders/SO-34771231/approve", json={})
    assert blocked.status_code == 400

    # Inspect open flag
    detail = client.get("/api/v1/service-orders/SO-34771231").json()
    open_flags = [
        f
        for stage in detail["stages"]
        for f in stage["flags"]
        if f["status"] == "open"
    ]
    assert len(open_flags) == 1
    flag_id = open_flags[0]["id"]

    # Rationale is mandatory
    bad_resolve = client.post(
        f"/api/v1/exceptions/{flag_id}/resolve",
        json={"decision": "accept", "rationale": "ok"},
    )
    assert bad_resolve.status_code in {400, 422}

    # Accept with mandatory rationale -> triggers automatic rerun of affected agents -> Approval Pending
    resolved = client.post(
        f"/api/v1/exceptions/{flag_id}/resolve",
        json={
            "decision": "accept",
            "rationale": "Verified 15.0 unused vacation hours in HR Passport; include payout per CA law.",
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["flag"]["status"] == "accepted"
    assert resolved.json()["rerun"]["status"] == "Approval Pending"

    # Final human approval
    approve = client.post("/api/v1/service-orders/SO-34771231/approve", json={})
    assert approve.status_code == 200
    assert approve.json()["service_order"]["status"] == "Review Completed"

    # Audit log contains both human decisions
    audit = client.get("/api/v1/audit?so_number=SO-34771231").json()
    event_types = {e["event_type"] for e in audit["items"]}
    assert "exception_accepted" in event_types
    assert "final_approval_completed" in event_types


def test_dashboard_fleet_analytics_audit_and_bulk_approve(e2e_client) -> None:
    client, SessionCls = e2e_client

    dash = client.get("/api/v1/dashboard")
    assert dash.status_code == 200
    assert dash.json()["kpis"]["total_service_orders"] == 16

    fleet = client.get("/api/v1/fleet")
    assert fleet.status_code == 200
    assert len(fleet.json()["agents"]) >= 5
    assert len(fleet.json()["traces"]) > 0

    analytics = client.get("/api/v1/analytics")
    assert analytics.status_code == 200
    assert analytics.json()["metrics"]["total_service_orders"] == 16

    # Bulk approve Approval Pending orders
    db = SessionCls()
    pending_ids = [
        o.id for o in db.query(ServiceOrder).filter(ServiceOrder.status == "Approval Pending").all()
    ]
    db.close()
    assert len(pending_ids) >= 2

    bulk = client.post(
        "/api/v1/service-orders/bulk-approve",
        json={"service_order_ids": pending_ids[:2]},
    )
    assert bulk.status_code == 200
    assert bulk.json()["approved_count"] == 2


def test_create_new_service_order_and_run_full_exception_lifecycle(e2e_client) -> None:
    client, _ = e2e_client

    created = client.post(
        "/api/v1/service-orders",
        json={
            "so_number": "SO-34779001",
            "employee_name": "Maya Lin",
            "client_entity": "Meridian Logistics",
            "state": "CA",
            "termination_type": "Involuntary",
            "hourly_rate": 45.0,
            "regular_hours_owed": 80.0,
            "pto_balance_hours": 10.0,
            "simulate_omitted_pto": True,
            "special_instructions": "Created dynamically for full E2E verification.",
        },
    )
    assert created.status_code == 201
    assert created.json()["service_order"]["so_number"] == "SO-34779001"

    proc = client.post(
        "/api/v1/service-orders/SO-34779001/process",
        json={"run_sync": True},
    )
    assert proc.status_code == 202
    assert proc.json()["service_order_status"] == "Action Required"

    detail = client.get("/api/v1/service-orders/SO-34779001").json()
    flag_id = [
        f["id"] for s in detail["stages"] for f in s["flags"] if f["status"] == "open"
    ][0]

    res = client.post(
        f"/api/v1/exceptions/{flag_id}/resolve",
        json={
            "decision": "accept",
            "rationale": "Confirmed 10.0 vacation hours owed per CA Labor Code 227.3.",
        },
    )
    assert res.status_code == 200
    assert res.json()["rerun"]["status"] == "Approval Pending"

    app_res = client.post("/api/v1/service-orders/SO-34779001/approve", json={})
    assert app_res.status_code == 200
    assert app_res.json()["service_order"]["status"] == "Review Completed"

    pdf = client.get("/api/v1/service-orders/SO-34779001/export?format=pdf")
    assert pdf.status_code == 200
    assert pdf.headers["x-trinet-posting-mode"] == "READ_ONLY_NON_POSTING"


def test_revert_exception_decision_before_approval_and_block_after(e2e_client) -> None:
    client, _ = e2e_client

    # SO-34771155 starts Action Required with Active Wage Garnishment flag
    detail = client.get("/api/v1/service-orders/SO-34771155").json()
    flag_id = [
        f["id"] for s in detail["stages"] for f in s["flags"] if f["status"] == "open"
    ][0]

    # Mistakenly decline garnishment -> moves to Approval Pending with higher net pay
    declined = client.post(
        f"/api/v1/exceptions/{flag_id}/resolve",
        json={"decision": "decline", "rationale": "Accidentally declined garnishment."},
    )
    assert declined.status_code == 200
    assert declined.json()["rerun"]["status"] == "Approval Pending"
    pay_without_garnish = client.get("/api/v1/service-orders/SO-34771155").json()["service_order"]["final_net_pay"]

    # Revert decision with mandatory rationale -> reopens flag & recalculates back to Action Required
    reopened = client.post(
        f"/api/v1/exceptions/{flag_id}/reopen",
        json={"rationale": "Reverting accidental decline to apply active garnishment order."},
    )
    assert reopened.status_code == 200
    assert reopened.json()["flag"]["status"] == "open"
    assert reopened.json()["rerun"]["status"] == "Action Required"
    pay_with_garnish = client.get("/api/v1/service-orders/SO-34771155").json()["service_order"]["final_net_pay"]
    assert pay_with_garnish < pay_without_garnish

    # Accept properly -> approve -> confirm revert is blocked once Review Completed
    accepted = client.post(
        f"/api/v1/exceptions/{flag_id}/resolve",
        json={"decision": "accept", "rationale": "Confirmed active GRN-CA-88412 withholding."},
    )
    assert accepted.status_code == 200
    assert client.post("/api/v1/service-orders/SO-34771155/approve", json={}).status_code == 200

    blocked = client.post(
        f"/api/v1/exceptions/{flag_id}/reopen",
        json={"rationale": "Should be blocked after final review."},
    )
    assert blocked.status_code == 400
    assert blocked.json()["error"]["code"] == "cannot_revert_completed_order"

    # Append-only audit log preserves the full history
    audit_types = {
        e["event_type"]
        for e in client.get("/api/v1/audit?so_number=SO-34771155").json()["items"]
    }
    assert "exception_declined" in audit_types
    assert "exception_reopened" in audit_types
    assert "exception_accepted" in audit_types
    assert "final_approval_completed" in audit_types
