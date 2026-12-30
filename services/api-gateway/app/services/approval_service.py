from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.events import fleet_event_bus
from app.core.exceptions import AppException
from app.db.models import ExceptionFlag, ServiceOrder, WorkflowRun
from app.services.audit_service import log_audit_event


def approve_service_order(
    db: Session,
    so: ServiceOrder,
    *,
    analyst_name: str | None = None,
    notes: str | None = None,
) -> ServiceOrder:
    """
    HITL #2: Explicit human 'Mark as Reviewed' approval (FR6, NFR2).
    Never runs autonomously and rejects cases not in 'Approval Pending'.
    """
    if so.status != "Approval Pending":
        raise AppException(
            message=(
                f"{so.so_number} cannot be marked as reviewed while status is '{so.status}'. "
                "Only cases in 'Approval Pending' can be approved."
            ),
            status_code=400,
            code="invalid_approval_state",
        )

    open_flags = (
        db.query(ExceptionFlag)
        .filter(ExceptionFlag.service_order_id == so.id, ExceptionFlag.status == "open")
        .count()
    )
    if open_flags > 0:
        raise AppException(
            message=f"{so.so_number} still has {open_flags} unresolved exception flag(s).",
            status_code=400,
            code="open_flags_remain",
        )

    actor = analyst_name or get_settings().default_analyst_name
    now = datetime.now(timezone.utc)
    so.status = "Review Completed"
    so.current_stage = "review_completed"
    so.reviewed_by = actor
    so.reviewed_at = now

    latest_run = (
        db.query(WorkflowRun)
        .filter(WorkflowRun.service_order_id == so.id)
        .order_by(WorkflowRun.id.desc())
        .first()
    )
    if latest_run:
        latest_run.status = "Review Completed"
        latest_run.completed_at = latest_run.completed_at or now

    log_audit_event(
        db,
        event_key=f"so:{so.id}:approved:{now.date().isoformat()}:{actor}",
        event_type="final_approval_completed",
        actor_type="human",
        actor_name=actor,
        source_system="Analyst Console",
        stage="review_completed",
        service_order_id=so.id,
        so_number=so.so_number,
        workflow_run_id=latest_run.id if latest_run else None,
        trace_id=latest_run.trace_id if latest_run else None,
        summary=(
            f"{actor} marked {so.so_number} as Reviewed (final net pay ${so.final_net_pay}). "
            "Read-only package ready for manual PeopleSoft posting."
        ),
        details={"notes": notes or "", "posting_allowed": False},
    )
    db.commit()
    db.refresh(so)

    fleet_event_bus.publish(
        "approval_completed",
        {
            "so_number": so.so_number,
            "reviewed_by": actor,
            "final_net_pay": str(so.final_net_pay),
        },
    )
    return so


def bulk_approve_service_orders(
    db: Session,
    so_ids: list[int],
    *,
    analyst_name: str | None = None,
    notes: str | None = None,
) -> dict:
    approved: list[str] = []
    skipped: list[dict[str, str]] = []

    for so_id in so_ids:
        so = db.query(ServiceOrder).filter(ServiceOrder.id == so_id).first()
        if not so:
            skipped.append({"id": str(so_id), "reason": "Not found"})
            continue
        try:
            approve_service_order(db, so, analyst_name=analyst_name, notes=notes)
            approved.append(so.so_number)
        except AppException as exc:
            skipped.append({"id": so.so_number, "reason": exc.message})

    return {"approved": approved, "skipped": skipped, "approved_count": len(approved)}
