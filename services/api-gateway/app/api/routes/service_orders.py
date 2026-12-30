from datetime import date
from typing import Literal

from pydantic import BaseModel, Field
from fastapi import APIRouter, BackgroundTasks, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.models import ServiceOrder
from app.db.session import get_db
from app.services.approval_service import (
    approve_service_order,
    bulk_approve_service_orders,
)
from app.services.export_service import export_package
from app.services.service_order_service import (
    answer_ask_ai,
    create_service_order,
    get_service_order_detail,
    list_service_orders,
    serialize_so,
)
from app.services.workflow_service import (
    create_workflow_run,
    execute_workflow_sync,
    run_workflow_in_background,
)

router = APIRouter(prefix="/service-orders", tags=["Service Orders"])


class CreateServiceOrderRequest(BaseModel):
    so_number: str | None = Field(default=None, max_length=32)
    employee_name: str = Field(min_length=2, max_length=120)
    employee_id: str | None = Field(default=None, max_length=32)
    client_entity: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=2)
    termination_type: Literal["Voluntary", "Involuntary", "Death"] = "Voluntary"
    termination_date: date | None = None
    sla_due_date: date | None = None
    processing_mode: Literal["AI", "Manual"] = "AI"
    hourly_rate: float = Field(default=40.0, gt=0)
    regular_hours_owed: float = Field(default=80.0, ge=0)
    pto_balance_hours: float = Field(default=10.0, ge=0)
    pre_tax_deductions: float = Field(default=150.0, ge=0)
    post_tax_deductions: float = Field(default=0.0, ge=0)
    simulate_omitted_pto: bool = False
    simulate_active_loa: bool = False
    simulate_garnishment: bool = False
    special_instructions: str | None = None


class ProcessRequest(BaseModel):
    is_rerun: bool = False
    start_stage: str | None = None
    idempotency_key: str | None = None
    run_sync: bool = False


class ApproveRequest(BaseModel):
    analyst_name: str | None = None
    notes: str | None = None


class BulkApproveRequest(BaseModel):
    service_order_ids: list[int] = Field(min_length=1)
    analyst_name: str | None = None
    notes: str | None = None


class AskAIRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)


def _find_so(db: Session, so_identifier: str) -> ServiceOrder:
    so = None
    if so_identifier.isdigit():
        so = db.query(ServiceOrder).filter(ServiceOrder.id == int(so_identifier)).first()
    if not so:
        so = db.query(ServiceOrder).filter(ServiceOrder.so_number == so_identifier).first()
    if not so:
        raise AppException(message=f"Service order '{so_identifier}' not found.", status_code=404)
    return so


@router.post("", status_code=201, summary="Create a new WSE Termination Service Order")
def create_order(payload: CreateServiceOrderRequest, db: Session = Depends(get_db)) -> dict:
    so = create_service_order(db, payload.model_dump())
    return {"service_order": serialize_so(so)}


@router.get("", summary="List, search, filter, sort, and paginate service orders")
def get_service_orders(
    search: str | None = None,
    status: str | None = None,
    priority: str | None = None,
    state: str | None = None,
    client_entity: str | None = None,
    pay_type: str | None = None,
    min_confidence: int | None = Query(default=None, ge=0, le=100),
    confidence_range: str | None = None,
    processing_mode: str | None = None,
    waiting_only: bool = False,
    sort_by: str = "created_at",
    sort_dir: str = "asc",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict:
    return list_service_orders(
        db,
        search=search,
        status=status,
        priority=priority,
        state=state,
        client_entity=client_entity,
        pay_type=pay_type,
        min_confidence=min_confidence,
        confidence_range=confidence_range,
        processing_mode=processing_mode,
        waiting_only=waiting_only,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.post("/bulk-approve", summary="Mark multiple Approval Pending orders as reviewed")
def bulk_approve(payload: BulkApproveRequest, db: Session = Depends(get_db)) -> dict:
    return bulk_approve_service_orders(
        db,
        payload.service_order_ids,
        analyst_name=payload.analyst_name,
        notes=payload.notes,
    )


@router.post("/ask-ai", summary="Ask read-only AI summary questions backed by DB facts")
def ask_ai(payload: AskAIRequest, db: Session = Depends(get_db)) -> dict:
    return answer_ask_ai(db, payload.question)


@router.get("/{so_identifier}", summary="Get detailed service order view")
def get_service_order(so_identifier: str, db: Session = Depends(get_db)) -> dict:
    detail = get_service_order_detail(db, so_identifier)
    if not detail:
        raise AppException(message=f"Service order '{so_identifier}' not found.", status_code=404)
    return detail


@router.post("/{so_identifier}/process", status_code=202, summary="Trigger async multi-agent processing")
def process_service_order(
    so_identifier: str,
    background_tasks: BackgroundTasks,
    payload: ProcessRequest | None = None,
    db: Session = Depends(get_db),
) -> dict:
    req = payload or ProcessRequest()
    so = _find_so(db, so_identifier)
    run, created = create_workflow_run(
        db,
        so,
        is_rerun=req.is_rerun,
        start_stage=req.start_stage,
        idempotency_key=req.idempotency_key,
    )

    if created:
        if req.run_sync:
            execute_workflow_sync(
                db,
                so.id,
                workflow_run_id=run.id,
                start_stage=req.start_stage,
                apply_delay=False,
            )
            db.refresh(run)
            db.refresh(so)
        else:
            background_tasks.add_task(
                run_workflow_in_background,
                so.id,
                run.id,
                req.start_stage,
            )

    return {
        "workflow_run_id": run.id,
        "trace_id": run.trace_id,
        "idempotency_key": run.idempotency_key,
        "status": run.status,
        "service_order_status": so.status,
        "created_new": created,
    }


@router.post("/{so_identifier}/approve", summary="HITL #2: Mark an Approval Pending order as reviewed")
def approve_order(
    so_identifier: str,
    payload: ApproveRequest | None = None,
    db: Session = Depends(get_db),
) -> dict:
    req = payload or ApproveRequest()
    so = _find_so(db, so_identifier)
    updated = approve_service_order(
        db,
        so,
        analyst_name=req.analyst_name,
        notes=req.notes,
    )
    return {"service_order": serialize_so(updated)}


@router.get("/{so_identifier}/export", summary="Export read-only payment package (JSON, DOC, PDF)")
def export_order_package(
    so_identifier: str,
    format: str = Query("json", pattern="^(json|doc|docx|pdf)$"),
    exported_by: str | None = None,
    db: Session = Depends(get_db),
) -> Response:
    so = _find_so(db, so_identifier)
    content, media_type, file_name = export_package(
        db,
        so,
        format,
        exported_by=exported_by,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{file_name}"',
            "X-TriNet-Posting-Mode": "READ_ONLY_NON_POSTING",
        },
    )
