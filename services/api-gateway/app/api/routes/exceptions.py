from pydantic import BaseModel, Field
from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.services.exception_service import reopen_exception_flag, resolve_exception_flag
from app.services.workflow_service import run_workflow_in_background

router = APIRouter(prefix="/exceptions", tags=["Exceptions"])


class ResolveExceptionRequest(BaseModel):
    decision: str = Field(description="accept or decline")
    rationale: str = Field(min_length=5, max_length=1000)
    analyst_name: str | None = None
    rerun_async: bool = False


@router.post("/{flag_id}/resolve", summary="HITL #1: Accept or decline a flag with mandatory rationale and rerun affected agents")
def resolve_exception(
    flag_id: int,
    payload: ResolveExceptionRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> dict:
    flag, rerun = resolve_exception_flag(
        db,
        flag_id,
        decision=payload.decision,
        rationale=payload.rationale,
        analyst_name=payload.analyst_name,
        rerun_sync=not payload.rerun_async,
    )

    if rerun and payload.rerun_async:
        background_tasks.add_task(
            run_workflow_in_background,
            flag.service_order_id,
            rerun.id,
            flag.stage,
        )

    return {
        "flag": {
            "id": flag.id,
            "status": flag.status,
            "decision": flag.analyst_decision,
            "rationale": flag.analyst_rationale,
            "decided_by": flag.decided_by,
            "decided_at": flag.decided_at.isoformat() if flag.decided_at else None,
        },
        "rerun": (
            {
                "workflow_run_id": rerun.id,
                "trace_id": rerun.trace_id,
                "status": rerun.status,
                "start_stage": flag.stage,
            }
            if rerun
            else None
        ),
    }


class ReopenExceptionRequest(BaseModel):
    rationale: str = Field(min_length=5, max_length=1000)
    analyst_name: str | None = None
    rerun_async: bool = False


@router.post("/{flag_id}/reopen", summary="Revert/reopen a resolved flag before final approval (append-only audit)")
def reopen_exception(
    flag_id: int,
    payload: ReopenExceptionRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> dict:
    flag, rerun = reopen_exception_flag(
        db,
        flag_id,
        rationale=payload.rationale,
        analyst_name=payload.analyst_name,
        rerun_sync=not payload.rerun_async,
    )

    if payload.rerun_async:
        background_tasks.add_task(
            run_workflow_in_background,
            flag.service_order_id,
            rerun.id,
            flag.stage,
        )

    return {
        "flag": {
            "id": flag.id,
            "status": flag.status,
            "decision": flag.analyst_decision,
        },
        "rerun": {
            "workflow_run_id": rerun.id,
            "trace_id": rerun.trace_id,
            "status": rerun.status,
            "start_stage": flag.stage,
        },
    }
