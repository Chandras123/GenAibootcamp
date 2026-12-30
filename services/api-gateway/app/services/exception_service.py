from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.db.models import ExceptionFlag, ServiceOrder, WorkflowRun
from app.services.audit_service import log_audit_event
from app.services.workflow_service import create_workflow_run, execute_workflow_sync


def resolve_exception_flag(
    db: Session,
    flag_id: int,
    *,
    decision: str,
    rationale: str,
    analyst_name: str | None = None,
    rerun_sync: bool = True,
) -> tuple[ExceptionFlag, WorkflowRun | None]:
    """
    HITL #1: Resolve an exception flag (accept or decline) with mandatory rationale,
    persist append-only audit event, and rerun the raising/affected agent(s) (FR5).
    """
    normalized_decision = decision.lower().strip()
    if normalized_decision not in {"accept", "decline", "accepted", "declined"}:
        raise AppException(
            message="Decision must be 'accept' or 'decline'.",
            status_code=400,
            code="invalid_decision",
        )
    final_status = "accepted" if normalized_decision.startswith("accept") else "declined"

    clean_rationale = rationale.strip()
    if len(clean_rationale) < 5:
        raise AppException(
            message="Analyst rationale is mandatory (minimum 5 characters).",
            status_code=400,
            code="rationale_required",
        )

    flag = db.query(ExceptionFlag).filter(ExceptionFlag.id == flag_id).first()
    if not flag:
        raise AppException(message="Exception flag not found.", status_code=404, code="flag_not_found")
    if flag.status != "open":
        raise AppException(
            message=f"Exception flag is already resolved ({flag.status}).",
            status_code=409,
            code="flag_already_resolved",
        )

    so = db.query(ServiceOrder).filter(ServiceOrder.id == flag.service_order_id).first()
    if not so:
        raise AppException(message="Service order not found.", status_code=404)

    actor = analyst_name or get_settings().default_analyst_name
    flag.status = final_status
    flag.analyst_decision = final_status
    flag.analyst_rationale = clean_rationale
    flag.decided_by = actor
    flag.decided_at = datetime.now(timezone.utc)

    # Clear waiting_on_team if resolved
    if so.waiting_on_team:
        so.waiting_on_team = None

    log_audit_event(
        db,
        event_key=f"flag:{flag.id}:resolved:{final_status}",
        event_type=f"exception_{final_status}",
        actor_type="human",
        actor_name=actor,
        source_system="Analyst Console",
        stage=flag.stage,
        service_order_id=so.id,
        so_number=so.so_number,
        workflow_run_id=flag.workflow_run_id,
        summary=(
            f"{actor} {final_status} '{flag.title}' on {so.so_number}. Rationale: {clean_rationale}"
        ),
        details={
            "flag_id": flag.id,
            "category": flag.category,
            "decision": final_status,
            "rationale": clean_rationale,
        },
    )
    db.commit()

    # Check if any other open flags remain on this service order
    remaining_open = (
        db.query(ExceptionFlag)
        .filter(
            ExceptionFlag.service_order_id == so.id,
            ExceptionFlag.status == "open",
        )
        .count()
    )
    if remaining_open > 0:
        return flag, None

    # All flags resolved -> create rerun starting from the affected stage!
    rerun, _ = create_workflow_run(
        db,
        so,
        is_rerun=True,
        start_stage=flag.stage,
    )
    if rerun_sync:
        execute_workflow_sync(
            db,
            so.id,
            workflow_run_id=rerun.id,
            start_stage=flag.stage,
            apply_delay=False,
        )
        db.refresh(rerun)
    return flag, rerun


def reopen_exception_flag(
    db: Session,
    flag_id: int,
    *,
    rationale: str,
    analyst_name: str | None = None,
    rerun_sync: bool = True,
) -> tuple[ExceptionFlag, WorkflowRun]:
    """
    Revert/reopen a previously resolved exception flag before final approval.
    Never deletes or edits prior audit events — appends a new 'exception_reopened'
    record preserving the previous decision and mandatory rationale (NFR4).
    """
    clean_rationale = rationale.strip()
    if len(clean_rationale) < 5:
        raise AppException(
            message="Rationale for reverting this decision is mandatory (minimum 5 characters).",
            status_code=400,
            code="rationale_required",
        )

    flag = db.query(ExceptionFlag).filter(ExceptionFlag.id == flag_id).first()
    if not flag:
        raise AppException(message="Exception flag not found.", status_code=404, code="flag_not_found")
    if flag.status == "open":
        raise AppException(
            message="Exception flag is already open.",
            status_code=409,
            code="flag_already_open",
        )

    so = db.query(ServiceOrder).filter(ServiceOrder.id == flag.service_order_id).first()
    if not so:
        raise AppException(message="Service order not found.", status_code=404)
    if so.status == "Review Completed":
        raise AppException(
            message=f"{so.so_number} is already finalized ('Review Completed'). Reopening flags is blocked after final approval.",
            status_code=400,
            code="cannot_revert_completed_order",
        )

    actor = analyst_name or get_settings().default_analyst_name
    previous_decision = flag.analyst_decision or flag.status
    previous_rationale = flag.analyst_rationale or ""
    now = datetime.now(timezone.utc)

    # Reopen the flag so it surfaces again for HITL #1 review
    flag.status = "open"
    flag.analyst_decision = None
    flag.analyst_rationale = None
    flag.decided_by = None
    flag.decided_at = None

    so.status = "Action Required"
    so.priority = "High"
    so.current_stage = flag.stage

    log_audit_event(
        db,
        event_key=f"flag:{flag.id}:reopened:{now.isoformat()}",
        event_type="exception_reopened",
        actor_type="human",
        actor_name=actor,
        source_system="Analyst Console",
        stage=flag.stage,
        service_order_id=so.id,
        so_number=so.so_number,
        workflow_run_id=flag.workflow_run_id,
        summary=(
            f"{actor} reverted '{flag.title}' (was '{previous_decision}') on {so.so_number}. "
            f"Rationale: {clean_rationale}"
        ),
        details={
            "flag_id": flag.id,
            "category": flag.category,
            "previous_decision": previous_decision,
            "previous_rationale": previous_rationale,
            "revert_rationale": clean_rationale,
        },
    )
    db.commit()

    rerun, _ = create_workflow_run(
        db,
        so,
        is_rerun=True,
        start_stage=flag.stage,
    )
    if rerun_sync:
        execute_workflow_sync(
            db,
            so.id,
            workflow_run_id=rerun.id,
            start_stage=flag.stage,
            apply_delay=False,
        )
        db.refresh(rerun)
    return flag, rerun
