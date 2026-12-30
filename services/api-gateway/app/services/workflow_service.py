import asyncio
from datetime import date, datetime, timezone
from decimal import Decimal
import logging
import uuid
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.adapters.facade import data_facade
from app.agents.supervisor import STAGE_LABELS, supervisor_agent
from app.clients.agent_client import orchestrate_stage
from app.core.config import get_settings
from app.core.events import fleet_event_bus
from app.core.exceptions import AppException
from app.db.models import (
    AgentTrace,
    ExceptionFlag,
    ExternalCaseRecord,
    PayrollCalculation,
    ServiceOrder,
    WorkflowCheckpoint,
    WorkflowRun,
    WorkflowStep,
)
from app.db.session import SessionLocal
from app.services.audit_service import log_audit_event

logger = logging.getLogger(__name__)


def _compute_priority(termination_type: str, state: str, has_flags: bool) -> str:
    if has_flags or (termination_type == "Involuntary" and state in {"CA", "MA", "CO"}):
        return "High"
    if termination_type in {"Involuntary", "Death"}:
        return "Medium"
    return "Low"


def _get_resolved_decisions(db: Session, service_order_id: int) -> dict[str, str]:
    flags = (
        db.query(ExceptionFlag)
        .filter(
            ExceptionFlag.service_order_id == service_order_id,
            ExceptionFlag.status.in_(["accepted", "declined"]),
        )
        .all()
    )
    return {flag.category: flag.status for flag in flags}


def execute_workflow_sync(
    db: Session,
    service_order_id: int,
    *,
    workflow_run_id: int,
    start_stage: str | None = None,
    apply_delay: bool = True,
) -> WorkflowRun:
    """
    Execute (or resume/rerun) the multi-agent pipeline synchronously inside a DB session.
    Used both by the async background runner and deterministically in automated tests.
    """
    settings = get_settings()
    so = db.query(ServiceOrder).filter(ServiceOrder.id == service_order_id).first()
    run = db.query(WorkflowRun).filter(WorkflowRun.id == workflow_run_id).first()
    if not so or not run:
        raise AppException("Service order or workflow run not found.", status_code=404)

    ext_record = (
        db.query(ExternalCaseRecord)
        .filter(ExternalCaseRecord.so_number == so.so_number)
        .first()
    )
    ctx = data_facade.get_case_context(
        so.so_number,
        external_spec=ext_record.payload_json if ext_record else None,
    )
    resolved_decisions = _get_resolved_decisions(db, so.id)

    # Load prior completed checkpoints on the same SO so reruns don't lose upstream context
    prior_outputs: dict[str, dict[str, Any]] = {}
    existing_cps = (
        db.query(WorkflowCheckpoint)
        .filter(WorkflowCheckpoint.service_order_id == so.id)
        .order_by(WorkflowCheckpoint.id.asc())
        .all()
    )
    for cp in existing_cps:
        if cp.status == "completed":
            prior_outputs[cp.stage] = cp.output_json or {}

    pipeline = supervisor_agent.get_pipeline(start_stage)
    so.status = "In Progress"
    run.status = "Running"
    db.commit()

    fleet_event_bus.publish(
        "workflow_status",
        {
            "so_number": so.so_number,
            "run_id": run.id,
            "trace_id": run.trace_id,
            "status": "Running",
            "stage": start_stage or "so_validation",
            "is_rerun": run.is_rerun,
        },
    )

    log_audit_event(
        db,
        event_key=f"run:{run.id}:started:{start_stage or 'full'}:a{run.attempt_count}",
        event_type="workflow_rerun_started" if run.is_rerun else "workflow_started",
        actor_type="agent",
        actor_name=supervisor_agent.agent_name,
        source_system="Orchestrator",
        stage=start_stage or "so_validation",
        service_order_id=so.id,
        so_number=so.so_number,
        workflow_run_id=run.id,
        trace_id=run.trace_id,
        summary=(
            f"{'Rerunning' if run.is_rerun else 'Started'} multi-agent pipeline for {so.so_number} "
            f"from stage {STAGE_LABELS.get(start_stage or 'so_validation', start_stage or 'so_validation')}."
        ),
    )
    db.commit()

    total_duration = run.total_duration_ms
    total_tokens = run.total_tokens
    total_cost = run.total_cost_usd
    paused_for_exception = False
    seq_counter = (
        db.query(WorkflowStep).filter(WorkflowStep.workflow_run_id == run.id).count()
    )

    for stage_name, agent in pipeline:
        so.current_stage = stage_name
        run.current_stage = stage_name
        db.commit()

        fleet_event_bus.publish(
            "agent_started",
            {
                "so_number": so.so_number,
                "agent_name": agent.agent_name,
                "stage": stage_name,
                "trace_id": run.trace_id,
            },
        )

        # Call standalone agent-service over HTTP (agent-service -> mcp-server -> graphql-service & llm-gateway),
        # with optional local fallback when running isolated unit tests without live ports.
        last_error: Exception | None = None
        output = None
        for attempt in range(1, run.max_retries + 1):
            try:
                try:
                    output = orchestrate_stage(
                        settings.agent_service_url,
                        so_number=so.so_number,
                        stage=stage_name,
                        external_spec=ext_record.payload_json if ext_record else None,
                        prior_outputs=prior_outputs,
                        resolved_decisions=resolved_decisions,
                        trace_id=run.trace_id,
                    )
                except httpx.HTTPError as http_exc:
                    if not settings.agents_fallback_local:
                        raise
                    logger.debug(
                        "Agents service unreachable (%s); using local fallback for %s",
                        http_exc,
                        stage_name,
                    )
                    output = agent.run(
                        ctx,
                        prior_outputs=prior_outputs,
                        resolved_decisions=resolved_decisions,
                    )
                break
            except Exception as exc:
                last_error = exc
                logger.warning("Agent %s failed attempt %d: %s", agent.agent_name, attempt, exc)

        if output is None:
            run.status = "Failed"
            run.error_message = str(last_error)
            so.status = "Failed"
            log_audit_event(
                db,
                event_key=f"run:{run.id}:stage:{stage_name}:failed",
                event_type="stage_failed",
                actor_type="agent",
                actor_name=agent.agent_name,
                service_order_id=so.id,
                so_number=so.so_number,
                workflow_run_id=run.id,
                trace_id=run.trace_id,
                stage=stage_name,
                summary=f"{agent.agent_name} failed after {run.max_retries} attempts: {last_error}",
            )
            db.commit()
            return run

        llm_res = output.llm_result
        stage_ms = llm_res.latency_ms if llm_res else 100
        stage_tokens = llm_res.total_tokens if llm_res else 0
        stage_cost = llm_res.cost_usd if llm_res else 0.0
        total_duration += stage_ms
        total_tokens += stage_tokens
        total_cost = round(total_cost + stage_cost, 6)

        # Persist trace (NFR5)
        if llm_res:
            trace = AgentTrace(
                trace_id=run.trace_id,
                service_order_id=so.id,
                workflow_run_id=run.id,
                agent_name=agent.agent_name,
                stage=stage_name,
                model_name=llm_res.model_name,
                provider=llm_res.provider,
                prompt_summary=llm_res.prompt_summary,
                prompt_tokens=llm_res.prompt_tokens,
                completion_tokens=llm_res.completion_tokens,
                total_tokens=llm_res.total_tokens,
                cost_usd=llm_res.cost_usd,
                latency_ms=llm_res.latency_ms,
                status="flagged" if output.flags else "success",
            )
            db.add(trace)

        # Upsert checkpoint (unique per run + stage)
        checkpoint = (
            db.query(WorkflowCheckpoint)
            .filter(
                WorkflowCheckpoint.workflow_run_id == run.id,
                WorkflowCheckpoint.stage == stage_name,
            )
            .first()
        )
        if checkpoint:
            checkpoint.status = output.status
            checkpoint.summary = output.summary
            checkpoint.output_json = output.data
            checkpoint.duration_ms = stage_ms
            checkpoint.attempt += 1
        else:
            checkpoint = WorkflowCheckpoint(
                workflow_run_id=run.id,
                service_order_id=so.id,
                stage=stage_name,
                status=output.status,
                agent_name=agent.agent_name,
                summary=output.summary,
                output_json=output.data,
                duration_ms=stage_ms,
                attempt=1,
            )
            db.add(checkpoint)

        # Record granular timeline steps
        for item in output.steps:
            seq_counter += 1
            db.add(
                WorkflowStep(
                    workflow_run_id=run.id,
                    service_order_id=so.id,
                    stage=stage_name,
                    sequence=seq_counter,
                    title=item.title,
                    source_system=item.source_system,
                    agent_name=agent.agent_name,
                    status=item.status,
                    details=item.details,
                )
            )

        # Persist deterministic payroll calculation snapshot when payroll stage executes
        if stage_name == "payroll_calculation":
            calc = output.data
            comp_data = prior_outputs.get("compliance", {})
            deadline_str = comp_data.get("statutory_deadline") or calc["check_date"]
            db.add(
                PayrollCalculation(
                    service_order_id=so.id,
                    workflow_run_id=run.id,
                    regular_earnings=Decimal(calc["regular_earnings"]),
                    pto_payout_hours=Decimal(calc["pto_payout_hours"]),
                    pto_payout_amount=Decimal(calc["pto_payout_amount"]),
                    other_earnings=Decimal(calc["other_earnings"]),
                    gross_pay=Decimal(calc["gross_pay"]),
                    pre_tax_deductions=Decimal(calc["pre_tax_deductions"]),
                    federal_tax=Decimal(calc["federal_tax"]),
                    state_tax=Decimal(calc["state_tax"]),
                    fica_tax=Decimal(calc["fica_tax"]),
                    post_tax_deductions=Decimal(calc["post_tax_deductions"]),
                    total_deductions=Decimal(calc["total_deductions"]),
                    system_net_pay=Decimal(calc["system_net_pay"]),
                    calculated_net_pay=Decimal(calc["calculated_net_pay"]),
                    variance=Decimal(calc["variance"]),
                    payment_method=calc["payment_method"],
                    check_date=date.fromisoformat(calc["check_date"]),
                    statutory_deadline=date.fromisoformat(deadline_str),
                    pto_mandated=bool(comp_data.get("pto_payout_mandated", False)),
                    cobra_eligible=bool(comp_data.get("cobra_eligible", True)),
                    benefits_status=calc["benefits_status"],
                    reconciled=bool(calc["reconciled"]),
                    breakdown_json=calc,
                )
            )
            so.final_net_pay = Decimal(calc["calculated_net_pay"])

        prior_outputs[stage_name] = output.data

        # Append audit event for stage completion / rule evaluation
        log_audit_event(
            db,
            event_key=f"run:{run.id}:stage:{stage_name}:completed:c{checkpoint.attempt}",
            event_type="exception_detected" if output.flags else "stage_completed",
            actor_type="rule_engine" if stage_name in {"compliance", "payroll_calculation"} else "agent",
            actor_name=agent.agent_name,
            source_system=STAGE_LABELS.get(stage_name, stage_name),
            stage=stage_name,
            service_order_id=so.id,
            so_number=so.so_number,
            workflow_run_id=run.id,
            trace_id=run.trace_id,
            summary=output.summary,
            details={"status": output.status, "flag_count": len(output.flags)},
        )

        # If agent raised any unresolved exception flags, pause for HITL #1 (Action Required)
        if output.flags:
            for flag_data in output.flags:
                existing_open = (
                    db.query(ExceptionFlag)
                    .filter(
                        ExceptionFlag.service_order_id == so.id,
                        ExceptionFlag.category == flag_data["category"],
                        ExceptionFlag.status == "open",
                    )
                    .first()
                )
                if not existing_open:
                    db.add(
                        ExceptionFlag(
                            service_order_id=so.id,
                            workflow_run_id=run.id,
                            stage=stage_name,
                            agent_name=agent.agent_name,
                            category=flag_data["category"],
                            severity=flag_data.get("severity", "high"),
                            title=flag_data["title"],
                            description=flag_data["description"],
                            evidence_json=flag_data.get("evidence", []),
                            recommendation=flag_data.get("recommendation", ""),
                            recommended_values_json=flag_data.get("recommended_values", {}),
                            source_refs_json=flag_data.get("source_refs", []),
                            status="open",
                        )
                    )

            paused_for_exception = True
            run.status = "Action Required"
            so.status = "Action Required"
            so.priority = "High"
            so.ai_confidence = 41 if stage_name == "payroll_calculation" else 34
            run.total_duration_ms = total_duration
            run.total_tokens = total_tokens
            run.total_cost_usd = total_cost
            db.commit()

            fleet_event_bus.publish(
                "exception_flagged",
                {
                    "so_number": so.so_number,
                    "agent_name": agent.agent_name,
                    "stage": stage_name,
                    "trace_id": run.trace_id,
                    "flags": [f["title"] for f in output.flags],
                },
            )
            break

        run.total_duration_ms = total_duration
        run.total_tokens = total_tokens
        run.total_cost_usd = total_cost
        db.commit()

        if apply_delay and settings.workflow_step_delay_ms > 0:
            # Tiny cooperative pause so SSE live console shows stage progression smoothly
            import time

            time.sleep(settings.workflow_step_delay_ms / 1000.0)

    if not paused_for_exception:
        run.status = "Approval Pending"
        run.completed_at = datetime.now(timezone.utc)
        so.status = "Approval Pending"
        so.current_stage = "approval_pending"
        # Confidence reflects whether clean straight-through or post-HITL resolution
        so.ai_confidence = 96 if run.is_rerun else 100
        so.priority = _compute_priority(so.termination_type, so.state, has_flags=False)
        log_audit_event(
            db,
            event_key=f"run:{run.id}:approval_pending",
            event_type="awaiting_final_approval",
            actor_type="agent",
            actor_name=supervisor_agent.agent_name,
            source_system="Orchestrator",
            stage="output_validation",
            service_order_id=so.id,
            so_number=so.so_number,
            workflow_run_id=run.id,
            trace_id=run.trace_id,
            summary=(
                f"{so.so_number} passed all automated checks and is paused at Approval Pending "
                f"(final net pay ${so.final_net_pay}). Explicit analyst review required."
            ),
        )
        db.commit()

        fleet_event_bus.publish(
            "workflow_status",
            {
                "so_number": so.so_number,
                "run_id": run.id,
                "trace_id": run.trace_id,
                "status": "Approval Pending",
                "stage": "approval_pending",
                "final_net_pay": str(so.final_net_pay),
            },
        )

    return run


def create_workflow_run(
    db: Session,
    so: ServiceOrder,
    *,
    is_rerun: bool = False,
    start_stage: str | None = None,
    idempotency_key: str | None = None,
) -> tuple[WorkflowRun, bool]:
    """
    Create a new workflow run with duplicate-run protection and idempotency (FR2, NFR7).
    Returns (run, created_new).
    """
    if idempotency_key:
        existing_by_key = (
            db.query(WorkflowRun)
            .filter(WorkflowRun.idempotency_key == idempotency_key)
            .first()
        )
        if existing_by_key:
            return existing_by_key, False

    active = (
        db.query(WorkflowRun)
        .filter(
            WorkflowRun.service_order_id == so.id,
            WorkflowRun.status == "Running",
        )
        .first()
    )
    if active:
        raise AppException(
            message=f"Workflow run #{active.id} is already running for {so.so_number}.",
            status_code=409,
            code="workflow_already_running",
        )

    prev_count = (
        db.query(WorkflowRun).filter(WorkflowRun.service_order_id == so.id).count()
    )
    key = idempotency_key or f"{so.so_number}:run:{prev_count + 1}:{uuid.uuid4().hex[:8]}"
    run = WorkflowRun(
        service_order_id=so.id,
        trace_id=f"trc-{uuid.uuid4().hex[:12]}",
        idempotency_key=key,
        run_number=prev_count + 1,
        status="Running",
        current_stage=start_stage or "so_validation",
        is_rerun=is_rerun,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run, True


async def run_workflow_in_background(
    service_order_id: int,
    workflow_run_id: int,
    start_stage: str | None = None,
) -> None:
    """Async background task runner that keeps the FastAPI event loop non-blocking (FR2)."""

    def _job() -> None:
        db = SessionLocal()
        try:
            execute_workflow_sync(
                db,
                service_order_id,
                workflow_run_id=workflow_run_id,
                start_stage=start_stage,
                apply_delay=True,
            )
        except Exception as exc:
            logger.exception("Background workflow failed: %s", exc)
        finally:
            db.close()

    await asyncio.to_thread(_job)
