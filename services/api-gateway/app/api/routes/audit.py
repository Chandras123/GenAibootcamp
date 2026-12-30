from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.db.models import AuditEvent
from app.db.session import get_db

router = APIRouter(prefix="/audit", tags=["Audit Log"])


@router.get("", summary="Search and filter persistent append-only audit events")
def list_audit_events(
    search: str | None = None,
    event_type: str | None = None,
    actor_type: str | None = None,
    so_number: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = db.query(AuditEvent)

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                AuditEvent.summary.ilike(term),
                AuditEvent.actor_name.ilike(term),
                AuditEvent.so_number.ilike(term),
                AuditEvent.trace_id.ilike(term),
            )
        )
    if event_type and event_type != "All":
        query = query.filter(AuditEvent.event_type == event_type)
    if actor_type and actor_type != "All":
        query = query.filter(AuditEvent.actor_type == actor_type)
    if so_number:
        query = query.filter(AuditEvent.so_number == so_number)

    total = query.count()
    events = (
        query.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    event_types = sorted({r[0] for r in db.query(AuditEvent.event_type).distinct().all()})

    return {
        "items": [
            {
                "id": ev.id,
                "event_key": ev.event_key,
                "so_number": ev.so_number,
                "workflow_run_id": ev.workflow_run_id,
                "trace_id": ev.trace_id,
                "event_type": ev.event_type,
                "actor_type": ev.actor_type,
                "actor_name": ev.actor_name,
                "source_system": ev.source_system,
                "stage": ev.stage,
                "summary": ev.summary,
                "details": ev.details_json,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in events
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "available_event_types": event_types,
    }
