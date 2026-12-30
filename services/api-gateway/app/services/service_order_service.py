from datetime import date, timedelta
import uuid
from typing import Any

from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session

from app.adapters.facade import data_facade
from app.agents.supervisor import STAGE_LABELS
from app.core.exceptions import AppException
from app.db.models import (
    AgentTrace,
    AuditEvent,
    ExceptionFlag,
    ExportRecord,
    ExternalCaseRecord,
    PayrollCalculation,
    ServiceOrder,
    WorkflowCheckpoint,
    WorkflowRun,
    WorkflowStep,
)
from app.services.audit_service import log_audit_event


def create_service_order(db: Session, payload: dict[str, Any]) -> ServiceOrder:
    """Create a new Termination Service Order and persist its external-system mock payload."""
    so_number = (payload.get("so_number") or f"SO-3477{uuid.uuid4().int % 9000 + 1000}").upper()
    if db.query(ServiceOrder).filter(ServiceOrder.so_number == so_number).first():
        raise AppException(
            message=f"Service order {so_number} already exists.",
            status_code=409,
            code="duplicate_service_order",
        )

    employee_id = payload.get("employee_id") or f"EMP-{uuid.uuid4().int % 900000 + 100000}"
    term_date = payload.get("termination_date") or date.today()
    if isinstance(term_date, str):
        term_date = date.fromisoformat(term_date)
    sla_date = payload.get("sla_due_date") or (
        term_date
        if payload["termination_type"] == "Involuntary" and payload["state"].upper() in {"CA", "MA", "CO"}
        else term_date + timedelta(days=14)
    )
    if isinstance(sla_date, str):
        sla_date = date.fromisoformat(sla_date)

    state = payload["state"].upper()
    term_type = payload["termination_type"]
    has_sim_flag = bool(
        payload.get("simulate_omitted_pto")
        or payload.get("simulate_active_loa")
        or payload.get("simulate_garnishment")
    )
    priority = (
        "High"
        if has_sim_flag or (term_type == "Involuntary" and state in {"CA", "MA", "CO"})
        else "Medium"
        if term_type in {"Involuntary", "Death"}
        else "Low"
    )

    so = ServiceOrder(
        so_number=so_number,
        employee_id=employee_id,
        employee_name=payload["employee_name"],
        client_entity=payload["client_entity"],
        state=state,
        termination_type=term_type,
        termination_date=term_date,
        sla_due_date=sla_date,
        processing_mode=payload.get("processing_mode", "AI"),
        priority=priority,
        status="Pending",
        current_stage="intake",
        ai_confidence=0,
        special_instructions=payload.get("special_instructions"),
    )
    db.add(so)
    db.flush()

    hourly_rate = float(payload.get("hourly_rate", 40.0))
    regular_hours = float(payload.get("regular_hours_owed", 80.0))
    spec = {
        "so_number": so_number,
        "employee_id": employee_id,
        "employee_name": payload["employee_name"],
        "client_entity": payload["client_entity"],
        "state": state,
        "termination_type": term_type,
        "termination_date": term_date.isoformat(),
        "sla_due_date": sla_date.isoformat(),
        "processing_mode": payload.get("processing_mode", "AI"),
        "department": payload.get("department", "Operations"),
        "job_title": payload.get("job_title", "Specialist"),
        "hourly_rate": str(hourly_rate),
        "regular_hours_owed": str(regular_hours),
        "default_regular_earnings": str(round(hourly_rate * regular_hours, 2)),
        "pto_balance_hours": str(payload.get("pto_balance_hours", 0.0)),
        "pre_tax_deductions": str(payload.get("pre_tax_deductions", 150.0)),
        "post_tax_deductions": str(payload.get("post_tax_deductions", 0.0)),
        "system_omitted_pto": bool(payload.get("simulate_omitted_pto", False)),
        "active_loa": bool(payload.get("simulate_active_loa", False)),
        "loa_reason": (
            "Active FMLA Leave detected in HR Passport"
            if payload.get("simulate_active_loa")
            else None
        ),
        "has_active_garnishment": bool(payload.get("simulate_garnishment", False)),
        "garnishment_amount": "350.00" if payload.get("simulate_garnishment") else "0.00",
        "garnishment_order_id": f"GRN-{state}-{uuid.uuid4().int % 90000 + 10000}"
        if payload.get("simulate_garnishment")
        else None,
        "special_instructions": payload.get("special_instructions"),
    }
    db.add(ExternalCaseRecord(so_number=so_number, payload_json=spec))

    log_audit_event(
        db,
        event_key=f"intake:created:{so_number}",
        event_type="service_order_created",
        actor_type="human",
        actor_name="Alicia Gomez",
        source_system="Salesforce Intake",
        stage="intake",
        service_order_id=so.id,
        so_number=so_number,
        summary=(
            f"Created service order {so_number} for {so.employee_name} "
            f"({so.client_entity}, {so.state}, {so.termination_type})."
        ),
        details={"processing_mode": so.processing_mode, "has_simulated_exception": has_sim_flag},
    )
    db.commit()
    db.refresh(so)
    return so


def serialize_so(so: ServiceOrder) -> dict[str, Any]:
    return {
        "id": so.id,
        "so_number": so.so_number,
        "employee_id": so.employee_id,
        "employee_name": so.employee_name,
        "client_entity": so.client_entity,
        "state": so.state,
        "termination_type": so.termination_type,
        "termination_date": so.termination_date.isoformat(),
        "sla_due_date": so.sla_due_date.isoformat(),
        "processing_mode": so.processing_mode,
        "priority": so.priority,
        "status": so.status,
        "current_stage": so.current_stage,
        "current_stage_label": STAGE_LABELS.get(so.current_stage, so.current_stage.replace("_", " ").title()),
        "ai_confidence": so.ai_confidence,
        "special_instructions": so.special_instructions,
        "waiting_on_team": so.waiting_on_team,
        "assigned_analyst": so.assigned_analyst,
        "final_net_pay": float(so.final_net_pay) if so.final_net_pay is not None else None,
        "reviewed_by": so.reviewed_by,
        "reviewed_at": so.reviewed_at.isoformat() if so.reviewed_at else None,
        "created_at": so.created_at.isoformat(),
        "updated_at": so.updated_at.isoformat(),
    }


def get_dashboard_summary(db: Session) -> dict[str, Any]:
    orders = db.query(ServiceOrder).all()
    total = len(orders)
    ai_count = sum(1 for o in orders if o.processing_mode == "AI")
    manual_count = sum(1 for o in orders if o.processing_mode == "Manual")
    action_required = sum(1 for o in orders if o.status == "Action Required")
    action_required_high = sum(
        1 for o in orders if o.status == "Action Required" and o.priority == "High"
    )
    approval_pending = sum(1 for o in orders if o.status == "Approval Pending")
    approval_high_conf = sum(
        1 for o in orders if o.status == "Approval Pending" and o.ai_confidence >= 90
    )
    review_completed = sum(1 for o in orders if o.status == "Review Completed")
    waiting_other_team = sum(1 for o in orders if o.waiting_on_team)
    open_orders = total - review_completed
    available_clients = sorted({o.client_entity for o in orders})
    approval_high_conf = sum(
        1 for o in orders if o.status == "Approval Pending" and o.ai_confidence >= 80
    )

    recent_events = (
        db.query(AuditEvent).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(6).all()
    )

    return {
        "kpis": {
            "open_service_orders": open_orders,
            "total_service_orders": total,
            "ai_processing_count": ai_count,
            "manual_processing_count": manual_count,
            "action_required": action_required,
            "action_required_high_priority": action_required_high,
            "approval_pending": approval_pending,
            "approval_pending_high_confidence": approval_high_conf,
            "review_completed_today": review_completed,
        },
        "available_clients": available_clients,
        "insights": [
            {
                "id": "needs_action",
                "title": f"{action_required} cases need your action",
                "description": "AI has flagged these cases — you should review and take action.",
                "action_label": "Review cases",
                "filter_status": "Action Required",
                "tone": "warning",
            },
            {
                "id": "awaiting_approval",
                "title": f"{approval_pending} cases awaiting approval",
                "description": "AI is fully confident in these — select all and confirm in one click.",
                "action_label": "Review cases",
                "filter_status": "Approval Pending",
                "tone": "info",
            },
            {
                "id": "waiting_team",
                "title": f"{waiting_other_team} cases waiting on another team",
                "description": "Routed to Garnishment or Finance — follow up with them for status.",
                "action_label": "View cases",
                "filter_status": "waiting_team",
                "tone": "neutral",
            },
        ],
        "recent_activity": [
            {
                "id": ev.id,
                "so_number": ev.so_number,
                "event_type": ev.event_type,
                "actor_name": ev.actor_name,
                "stage": ev.stage,
                "summary": ev.summary,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in recent_events
        ],
    }


def list_service_orders(
    db: Session,
    *,
    search: str | None = None,
    status: str | None = None,
    priority: str | None = None,
    state: str | None = None,
    client_entity: str | None = None,
    pay_type: str | None = None,
    min_confidence: int | None = None,
    confidence_range: str | None = None,
    processing_mode: str | None = None,
    waiting_only: bool = False,
    sort_by: str = "created_at",
    sort_dir: str = "asc",
    page: int = 1,
    page_size: int = 10,
) -> dict[str, Any]:
    query = db.query(ServiceOrder)

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                ServiceOrder.so_number.ilike(term),
                ServiceOrder.employee_name.ilike(term),
                ServiceOrder.client_entity.ilike(term),
                ServiceOrder.employee_id.ilike(term),
            )
        )
    # Multi-value / single-value filters (comma-separated supported)
    if status and status != "All":
        vals = [v.strip() for v in status.split(",") if v.strip() and v.strip() != "All"]
        if vals:
            query = query.filter(ServiceOrder.status.in_(vals))
    if priority and priority != "All":
        vals = [v.strip() for v in priority.split(",") if v.strip() and v.strip() != "All"]
        if vals:
            query = query.filter(ServiceOrder.priority.in_(vals))
    if state and state != "All":
        vals = [v.strip().upper() for v in state.split(",") if v.strip() and v.strip() != "All"]
        if vals:
            query = query.filter(ServiceOrder.state.in_(vals))
    if client_entity and client_entity != "All":
        vals = [v.strip() for v in client_entity.split(",") if v.strip() and v.strip() != "All"]
        if vals:
            query = query.filter(ServiceOrder.client_entity.in_(vals))
    if pay_type and pay_type != "All":
        vals = [v.strip() for v in pay_type.split(",") if v.strip() and v.strip() != "All"]
        comp_vals = [v for v in vals if v in {"Salaried", "Hourly"}]
        term_vals = [v for v in vals if v in {"Voluntary", "Involuntary", "Death"}]
        if comp_vals:
            matching_sos = {
                spec["so_number"]
                for spec in data_facade.list_mock_specs()
                if spec.get("compensation_type", "Salaried") in comp_vals
            }
            # Include user-created orders stored in ExternalCaseRecord
            for rec in db.query(ExternalCaseRecord).all():
                comp = (rec.payload_json or {}).get("compensation_type", "Salaried")
                if comp in comp_vals:
                    matching_sos.add(rec.so_number)
            query = query.filter(ServiceOrder.so_number.in_(matching_sos))
        if term_vals:
            query = query.filter(ServiceOrder.termination_type.in_(term_vals))
    if confidence_range and confidence_range != "All":
        ranges = [r.strip() for r in confidence_range.split(",") if r.strip()]
        clauses = []
        for r in ranges:
            if r == "low":
                clauses.append(ServiceOrder.ai_confidence < 50)
            elif r == "mid":
                clauses.append(
                    (ServiceOrder.ai_confidence >= 50) & (ServiceOrder.ai_confidence < 80)
                )
            elif r == "high":
                clauses.append(ServiceOrder.ai_confidence >= 80)
        if clauses:
            query = query.filter(or_(*clauses))
    elif min_confidence is not None:
        query = query.filter(ServiceOrder.ai_confidence >= min_confidence)
    if processing_mode and processing_mode != "All":
        query = query.filter(ServiceOrder.processing_mode == processing_mode)
    if waiting_only:
        query = query.filter(ServiceOrder.waiting_on_team.isnot(None))

    sort_map = {
        "so_number": ServiceOrder.so_number,
        "employee_name": ServiceOrder.employee_name,
        "client_entity": ServiceOrder.client_entity,
        "state": ServiceOrder.state,
        "termination_date": ServiceOrder.termination_date,
        "ai_confidence": ServiceOrder.ai_confidence,
        "priority": ServiceOrder.priority,
        "status": ServiceOrder.status,
        "created_at": ServiceOrder.id,
    }
    col = sort_map.get(sort_by, ServiceOrder.id)
    order_fn = desc if sort_dir.lower() == "desc" else asc
    query = query.order_by(order_fn(col))

    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()

    return {
        "items": [serialize_so(item) for item in items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


def get_service_order_detail(db: Session, so_identifier: str) -> dict[str, Any] | None:
    so = None
    if so_identifier.isdigit():
        so = db.query(ServiceOrder).filter(ServiceOrder.id == int(so_identifier)).first()
    if not so:
        so = db.query(ServiceOrder).filter(ServiceOrder.so_number == so_identifier).first()
    if not so:
        return None

    # Fetch read-only external snapshot via DataFacade (NFR3)
    facade_context: dict[str, Any] | None = None
    ext_record = (
        db.query(ExternalCaseRecord)
        .filter(ExternalCaseRecord.so_number == so.so_number)
        .first()
    )
    try:
        ctx = data_facade.get_case_context(
            so.so_number,
            external_spec=ext_record.payload_json if ext_record else None,
        )
        facade_context = ctx.model_dump(mode="json")
    except KeyError:
        facade_context = None

    runs = (
        db.query(WorkflowRun)
        .filter(WorkflowRun.service_order_id == so.id)
        .order_by(WorkflowRun.id.desc())
        .all()
    )
    latest_run = runs[0] if runs else None

    checkpoints = (
        db.query(WorkflowCheckpoint)
        .filter(WorkflowCheckpoint.service_order_id == so.id)
        .order_by(WorkflowCheckpoint.id.asc())
        .all()
    )
    # Deduplicate to latest checkpoint per stage
    latest_cp_by_stage: dict[str, WorkflowCheckpoint] = {}
    for cp in checkpoints:
        latest_cp_by_stage[cp.stage] = cp

    steps_query = db.query(WorkflowStep).filter(WorkflowStep.service_order_id == so.id)
    if latest_run:
        # Include steps from all runs for complete history, grouped by stage
        steps_query = steps_query.order_by(WorkflowStep.id.asc())
    steps = steps_query.all()

    flags = (
        db.query(ExceptionFlag)
        .filter(ExceptionFlag.service_order_id == so.id)
        .order_by(ExceptionFlag.id.asc())
        .all()
    )

    latest_calc = (
        db.query(PayrollCalculation)
        .filter(PayrollCalculation.service_order_id == so.id)
        .order_by(PayrollCalculation.id.desc())
        .first()
    )

    traces = (
        db.query(AgentTrace)
        .filter(AgentTrace.service_order_id == so.id)
        .order_by(AgentTrace.id.asc())
        .all()
    )

    exports = (
        db.query(ExportRecord)
        .filter(ExportRecord.service_order_id == so.id)
        .order_by(ExportRecord.created_at.desc())
        .all()
    )

    stage_order = [
        "so_validation",
        "compliance",
        "payroll_calculation",
        "execution",
        "output_validation",
    ]
    stages_payload = []
    for stage_key in stage_order:
        cp = latest_cp_by_stage.get(stage_key)
        stage_steps = [
            {
                "id": st.id,
                "title": st.title,
                "source_system": st.source_system,
                "agent_name": st.agent_name,
                "status": st.status,
                "details": st.details,
                "created_at": st.created_at.isoformat(),
            }
            for st in steps
            if st.stage == stage_key and (not latest_run or st.workflow_run_id == latest_run.id or cp is None)
        ]
        # Fallback if a rerun started downstream so upstream stage shows its prior steps
        if not stage_steps:
            stage_steps = [
                {
                    "id": st.id,
                    "title": st.title,
                    "source_system": st.source_system,
                    "agent_name": st.agent_name,
                    "status": st.status,
                    "details": st.details,
                    "created_at": st.created_at.isoformat(),
                }
                for st in steps
                if st.stage == stage_key
            ][-5:]
        stage_flags = [
            {
                "id": fl.id,
                "stage": fl.stage,
                "agent_name": fl.agent_name,
                "category": fl.category,
                "severity": fl.severity,
                "title": fl.title,
                "description": fl.description,
                "evidence": fl.evidence_json,
                "recommendation": fl.recommendation,
                "recommended_values": fl.recommended_values_json,
                "source_refs": fl.source_refs_json,
                "status": fl.status,
                "analyst_decision": fl.analyst_decision,
                "analyst_rationale": fl.analyst_rationale,
                "decided_by": fl.decided_by,
                "decided_at": fl.decided_at.isoformat() if fl.decided_at else None,
            }
            for fl in flags
            if fl.stage == stage_key
        ]
        stages_payload.append(
            {
                "stage": stage_key,
                "label": STAGE_LABELS.get(stage_key, stage_key),
                "status": cp.status if cp else "pending",
                "agent_name": cp.agent_name if cp else "",
                "summary": cp.summary if cp else "Not yet executed.",
                "duration_ms": cp.duration_ms if cp else 0,
                "steps": stage_steps,
                "flags": stage_flags,
            }
        )

    return {
        "service_order": serialize_so(so),
        "external_context": facade_context,
        "latest_run": (
            {
                "id": latest_run.id,
                "trace_id": latest_run.trace_id,
                "run_number": latest_run.run_number,
                "status": latest_run.status,
                "current_stage": latest_run.current_stage,
                "is_rerun": latest_run.is_rerun,
                "total_duration_ms": latest_run.total_duration_ms,
                "total_tokens": latest_run.total_tokens,
                "total_cost_usd": latest_run.total_cost_usd,
                "started_at": latest_run.started_at.isoformat(),
                "completed_at": latest_run.completed_at.isoformat() if latest_run.completed_at else None,
            }
            if latest_run
            else None
        ),
        "runs_count": len(runs),
        "stages": stages_payload,
        "payroll_calculation": (
            {
                "regular_earnings": float(latest_calc.regular_earnings),
                "pto_payout_hours": float(latest_calc.pto_payout_hours),
                "pto_payout_amount": float(latest_calc.pto_payout_amount),
                "other_earnings": float(latest_calc.other_earnings),
                "gross_pay": float(latest_calc.gross_pay),
                "pre_tax_deductions": float(latest_calc.pre_tax_deductions),
                "federal_tax": float(latest_calc.federal_tax),
                "state_tax": float(latest_calc.state_tax),
                "fica_tax": float(latest_calc.fica_tax),
                "post_tax_deductions": float(latest_calc.post_tax_deductions),
                "total_deductions": float(latest_calc.total_deductions),
                "system_net_pay": float(latest_calc.system_net_pay),
                "calculated_net_pay": float(latest_calc.calculated_net_pay),
                "variance": float(latest_calc.variance),
                "payment_method": latest_calc.payment_method,
                "check_date": latest_calc.check_date.isoformat(),
                "statutory_deadline": latest_calc.statutory_deadline.isoformat(),
                "pto_mandated": latest_calc.pto_mandated,
                "cobra_eligible": latest_calc.cobra_eligible,
                "benefits_status": latest_calc.benefits_status,
                "reconciled": latest_calc.reconciled,
            }
            if latest_calc
            else None
        ),
        "traces": [
            {
                "id": t.id,
                "trace_id": t.trace_id,
                "agent_name": t.agent_name,
                "stage": t.stage,
                "model_name": t.model_name,
                "provider": t.provider,
                "prompt_summary": t.prompt_summary,
                "total_tokens": t.total_tokens,
                "cost_usd": t.cost_usd,
                "latency_ms": t.latency_ms,
                "status": t.status,
                "created_at": t.created_at.isoformat(),
            }
            for t in traces
        ],
        "exports": [
            {
                "id": e.id,
                "format": e.format,
                "file_name": e.file_name,
                "exported_by": e.exported_by,
                "created_at": e.created_at.isoformat(),
            }
            for e in exports
        ],
        "open_flags_count": sum(1 for f in flags if f.status == "open"),
    }


def answer_ask_ai(db: Session, question: str) -> dict[str, Any]:
    """Read-only assistant summary backed strictly by PostgreSQL data (no payroll math generation)."""
    orders = db.query(ServiceOrder).all()
    q = question.lower().strip()

    action_req = [o for o in orders if o.status == "Action Required"]
    approval_p = [o for o in orders if o.status == "Approval Pending"]
    completed = [o for o in orders if o.status == "Review Completed"]

    # Check if user asked about a specific SO
    for o in orders:
        if o.so_number.lower() in q or o.employee_name.lower() in q:
            flags = (
                db.query(ExceptionFlag)
                .filter(ExceptionFlag.service_order_id == o.id)
                .all()
            )
            open_titles = [f.title for f in flags if f.status == "open"]
            return {
                "answer": (
                    f"{o.so_number} ({o.employee_name}, {o.client_entity}, {o.state}) is currently "
                    f"'{o.status}' at stage '{STAGE_LABELS.get(o.current_stage, o.current_stage)}'. "
                    + (f"Final reconciled net pay: ${o.final_net_pay}. " if o.final_net_pay else "")
                    + (
                        f"Open exception(s): {', '.join(open_titles)}."
                        if open_titles
                        else "No open exception flags."
                    )
                ),
                "related_so_numbers": [o.so_number],
            }

    if "action" in q or "exception" in q or "flag" in q:
        names = ", ".join(f"{o.so_number} ({o.employee_name})" for o in action_req[:5])
        return {
            "answer": (
                f"There are {len(action_req)} service orders in Action Required status needing analyst "
                f"Accept/Decline decisions with rationale: {names or 'none'}."
            ),
            "related_so_numbers": [o.so_number for o in action_req[:5]],
        }

    if "approval" in q or "review" in q:
        names = ", ".join(f"{o.so_number} ({o.employee_name})" for o in approval_p[:5])
        return {
            "answer": (
                f"There are {len(approval_p)} orders awaiting final Mark as Reviewed approval: "
                f"{names or 'none'}. No order is ever posted or approved autonomously."
            ),
            "related_so_numbers": [o.so_number for o in approval_p[:5]],
        }

    return {
        "answer": (
            f"Pipeline summary ({date.today().isoformat()}): {len(orders)} total orders — "
            f"{len(action_req)} Action Required, {len(approval_p)} Approval Pending, "
            f"{len(completed)} Review Completed. Ask about a specific SO number, exceptions, or approvals."
        ),
        "related_so_numbers": [o.so_number for o in action_req[:3]],
    }
