from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.models import ServiceOrder, WorkflowCheckpoint, WorkflowRun
from app.db.session import get_db

router = APIRouter(prefix="/workflows", tags=["Workflows"])


@router.get("", summary="List workflow runs and checkpoints")
def list_workflows(
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict:
    runs = db.query(WorkflowRun).order_by(WorkflowRun.id.desc()).limit(limit).all()
    so_map = {so.id: so.so_number for so in db.query(ServiceOrder).all()}

    items = []
    for run in runs:
        cps = (
            db.query(WorkflowCheckpoint)
            .filter(WorkflowCheckpoint.workflow_run_id == run.id)
            .order_by(WorkflowCheckpoint.id.asc())
            .all()
        )
        items.append(
            {
                "id": run.id,
                "so_number": so_map.get(run.service_order_id, "N/A"),
                "trace_id": run.trace_id,
                "idempotency_key": run.idempotency_key,
                "run_number": run.run_number,
                "status": run.status,
                "current_stage": run.current_stage,
                "is_rerun": run.is_rerun,
                "total_duration_ms": run.total_duration_ms,
                "total_tokens": run.total_tokens,
                "total_cost_usd": run.total_cost_usd,
                "started_at": run.started_at.isoformat(),
                "completed_at": run.completed_at.isoformat() if run.completed_at else None,
                "checkpoints": [
                    {
                        "stage": cp.stage,
                        "agent_name": cp.agent_name,
                        "status": cp.status,
                        "duration_ms": cp.duration_ms,
                        "attempt": cp.attempt,
                    }
                    for cp in cps
                ],
            }
        )
    return {"items": items, "total": len(items)}
