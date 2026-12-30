from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.events import fleet_event_bus
from app.db.models import AuditEvent


def log_audit_event(
    db: Session,
    *,
    event_key: str,
    event_type: str,
    actor_type: str,
    actor_name: str,
    summary: str,
    service_order_id: int | None = None,
    so_number: str | None = None,
    workflow_run_id: int | None = None,
    trace_id: str | None = None,
    source_system: str = "Platform",
    stage: str | None = None,
    details: dict[str, Any] | None = None,
    broadcast: bool = True,
) -> AuditEvent | None:
    """
    Append-only audit event writer with idempotent deduplication via unique event_key.
    Events are never updated or deleted (NFR4, NFR7).
    """
    existing = db.query(AuditEvent).filter(AuditEvent.event_key == event_key).first()
    if existing:
        return existing

    event = AuditEvent(
        event_key=event_key,
        service_order_id=service_order_id,
        so_number=so_number,
        workflow_run_id=workflow_run_id,
        trace_id=trace_id,
        event_type=event_type,
        actor_type=actor_type,
        actor_name=actor_name,
        source_system=source_system,
        stage=stage,
        summary=summary[:500],
        details_json=details or {},
    )
    try:
        db.add(event)
        db.flush()
    except IntegrityError:
        db.rollback()
        return db.query(AuditEvent).filter(AuditEvent.event_key == event_key).first()

    if broadcast:
        fleet_event_bus.publish(
            "activity",
            {
                "event_type": event_type,
                "actor_type": actor_type,
                "actor_name": actor_name,
                "so_number": so_number,
                "stage": stage,
                "summary": summary,
                "trace_id": trace_id,
            },
        )
    return event
