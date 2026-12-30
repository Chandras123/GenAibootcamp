from sqlalchemy.orm import Session

from app.adapters.facade import data_facade
from app.db.models import ServiceOrder
from app.services.approval_service import approve_service_order
from app.services.audit_service import log_audit_event
from app.services.workflow_service import create_workflow_run, execute_workflow_sync

# Pre-seeded completed/approval-pending/action-required cases so Dashboard, Analytics,
# Fleet Monitoring, and Audit Log show real DB-backed pipeline outputs immediately.
# SO-34771230 (Scenario 1 Standard) and SO-34771231 (Scenario 2 Exception) are kept Pending
# so users can trigger both acceptance scenarios live from scratch!
_COMPLETED_SOS = {"SO-34771182", "SO-34771175", "SO-34771160", "SO-34771140"}
_FRESH_PENDING_SOS = {"SO-34771230", "SO-34771231"}


def seed_demo_data(db: Session) -> None:
    if db.query(ServiceOrder).count() > 0:
        return

    specs = data_facade.list_mock_specs()
    created_orders: dict[str, ServiceOrder] = {}

    for spec in specs:
        so = ServiceOrder(
            so_number=spec["so_number"],
            employee_id=spec["employee_id"],
            employee_name=spec["employee_name"],
            client_entity=spec["client_entity"],
            state=spec["state"],
            termination_type=spec["termination_type"],
            termination_date=spec["termination_date"],
            sla_due_date=spec["sla_due_date"],
            processing_mode=spec.get("processing_mode", "AI"),
            priority="High"
            if (spec["termination_type"] == "Involuntary" and spec["state"] in {"CA", "MA", "CO"})
            else "Medium"
            if spec["termination_type"] in {"Involuntary", "Death"}
            else "Low",
            status="Pending",
            current_stage="intake",
            ai_confidence=0,
            special_instructions=spec.get("special_instructions"),
            waiting_on_team=spec.get("waiting_on_team"),
        )
        db.add(so)
        db.flush()
        created_orders[so.so_number] = so

        log_audit_event(
            db,
            event_key=f"seed:intake:{so.so_number}",
            event_type="service_order_ingested",
            actor_type="system",
            actor_name="Data Facade (Salesforce)",
            source_system="Salesforce",
            stage="intake",
            service_order_id=so.id,
            so_number=so.so_number,
            summary=(
                f"Ingested {so.so_number} for {so.employee_name} "
                f"({so.client_entity}, {so.state}, {so.termination_type})."
            ),
            broadcast=False,
        )

    db.commit()

    # Run real deterministic multi-agent pipeline for AI cases except the 2 fresh demo orders
    for so_number, so in created_orders.items():
        if so.processing_mode != "AI" or so_number in _FRESH_PENDING_SOS:
            continue
        run, _ = create_workflow_run(
            db,
            so,
            is_rerun=False,
            idempotency_key=f"seed:{so_number}:initial",
        )
        execute_workflow_sync(
            db,
            so.id,
            workflow_run_id=run.id,
            apply_delay=False,
        )
        db.refresh(so)

        if so_number in _COMPLETED_SOS and so.status == "Approval Pending":
            approve_service_order(
                db,
                so,
                analyst_name="Alicia Gomez",
                notes="Seeded historical review completed.",
            )
