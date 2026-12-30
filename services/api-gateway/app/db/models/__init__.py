from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ServiceOrder(Base):
    __tablename__ = "service_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    so_number: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    employee_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    employee_name: Mapped[str] = mapped_column(String(120), nullable=False)
    client_entity: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    state: Mapped[str] = mapped_column(String(2), index=True, nullable=False)
    termination_type: Mapped[str] = mapped_column(String(32), nullable=False)  # Voluntary | Involuntary | Death
    termination_date: Mapped[date] = mapped_column(Date, nullable=False)
    sla_due_date: Mapped[date] = mapped_column(Date, nullable=False)

    processing_mode: Mapped[str] = mapped_column(String(16), default="AI", nullable=False)  # AI | Manual
    priority: Mapped[str] = mapped_column(String(16), default="Medium", index=True, nullable=False)  # High | Medium | Low
    status: Mapped[str] = mapped_column(
        String(32), default="Pending", index=True, nullable=False
    )  # Pending | In Progress | Action Required | Approval Pending | Review Completed | Failed
    current_stage: Mapped[str] = mapped_column(String(64), default="intake", nullable=False)
    ai_confidence: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    special_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    waiting_on_team: Mapped[str | None] = mapped_column(String(64), nullable=True)
    assigned_analyst: Mapped[str] = mapped_column(String(120), default="Alicia Gomez", nullable=False)
    final_net_pay: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)

    reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    workflow_runs: Mapped[list["WorkflowRun"]] = relationship(
        back_populates="service_order", cascade="all, delete-orphan"
    )
    exception_flags: Mapped[list["ExceptionFlag"]] = relationship(
        back_populates="service_order", cascade="all, delete-orphan"
    )
    payroll_calculations: Mapped[list["PayrollCalculation"]] = relationship(
        back_populates="service_order", cascade="all, delete-orphan"
    )


class WorkflowRun(Base):
    __tablename__ = "workflow_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    trace_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    run_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="Running", index=True, nullable=False
    )  # Running | Action Required | Approval Pending | Review Completed | Failed
    current_stage: Mapped[str] = mapped_column(String(64), default="so_validation", nullable=False)
    attempt_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    max_retries: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    is_rerun: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    total_duration_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_cost_usd: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    service_order: Mapped["ServiceOrder"] = relationship(back_populates="workflow_runs")
    checkpoints: Mapped[list["WorkflowCheckpoint"]] = relationship(
        back_populates="workflow_run", cascade="all, delete-orphan"
    )
    steps: Mapped[list["WorkflowStep"]] = relationship(
        back_populates="workflow_run", cascade="all, delete-orphan"
    )


class WorkflowCheckpoint(Base):
    __tablename__ = "workflow_checkpoints"
    __table_args__ = (
        UniqueConstraint("workflow_run_id", "stage", name="uq_checkpoint_run_stage"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    stage: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="completed", nullable=False
    )  # completed | action_required | failed | skipped
    agent_name: Mapped[str] = mapped_column(String(80), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    output_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    attempt: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    workflow_run: Mapped["WorkflowRun"] = relationship(back_populates="checkpoints")


class WorkflowStep(Base):
    __tablename__ = "workflow_steps"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    stage: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    source_system: Mapped[str] = mapped_column(String(100), nullable=False)
    agent_name: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="passed", nullable=False
    )  # passed | flagged | info | failed
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    workflow_run: Mapped["WorkflowRun"] = relationship(back_populates="steps")


class ExceptionFlag(Base):
    __tablename__ = "exception_flags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    stage: Mapped[str] = mapped_column(String(64), nullable=False)
    agent_name: Mapped[str] = mapped_column(String(80), nullable=False)
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="high", nullable=False)  # high | medium | low
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    recommendation: Mapped[str] = mapped_column(Text, nullable=False)
    recommended_values_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    source_refs_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    status: Mapped[str] = mapped_column(
        String(24), default="open", index=True, nullable=False
    )  # open | accepted | declined
    analyst_decision: Mapped[str | None] = mapped_column(String(24), nullable=True)
    analyst_rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    service_order: Mapped["ServiceOrder"] = relationship(back_populates="exception_flags")


class PayrollCalculation(Base):
    __tablename__ = "payroll_calculations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )

    regular_earnings: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    pto_payout_hours: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=0, nullable=False)
    pto_payout_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    other_earnings: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    gross_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)

    pre_tax_deductions: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    federal_tax: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    state_tax: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    fica_tax: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    post_tax_deductions: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    total_deductions: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)

    system_net_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    calculated_net_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    variance: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, nullable=False)

    payment_method: Mapped[str] = mapped_column(String(64), nullable=False)
    check_date: Mapped[date] = mapped_column(Date, nullable=False)
    statutory_deadline: Mapped[date] = mapped_column(Date, nullable=False)
    pto_mandated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    cobra_eligible: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    benefits_status: Mapped[str] = mapped_column(String(64), default="Included", nullable=False)
    reconciled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    breakdown_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    service_order: Mapped["ServiceOrder"] = relationship(back_populates="payroll_calculations")


class AgentTrace(Base):
    __tablename__ = "agent_traces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    trace_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    workflow_run_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    agent_name: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    stage: Mapped[str] = mapped_column(String(64), nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    provider: Mapped[str] = mapped_column(String(40), default="mock", nullable=False)
    prompt_summary: Mapped[str] = mapped_column(Text, nullable=False)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="success", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditEvent(Base):
    """Append-only audit trail with unique event_key for deduplication."""

    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    event_key: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    service_order_id: Mapped[int | None] = mapped_column(
        ForeignKey("service_orders.id", ondelete="SET NULL"), index=True, nullable=True
    )
    so_number: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    workflow_run_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    trace_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)

    event_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_type: Mapped[str] = mapped_column(String(24), index=True, nullable=False)  # agent | human | system | rule_engine
    actor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    source_system: Mapped[str] = mapped_column(String(80), default="Platform", nullable=False)
    stage: Mapped[str | None] = mapped_column(String(64), nullable=True)
    summary: Mapped[str] = mapped_column(String(500), nullable=False)
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)


class ExportRecord(Base):
    __tablename__ = "export_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_order_id: Mapped[int] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    format: Mapped[str] = mapped_column(String(16), nullable=False)  # json | doc | pdf
    file_name: Mapped[str] = mapped_column(String(160), nullable=False)
    exported_by: Mapped[str] = mapped_column(String(120), nullable=False)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ExternalCaseRecord(Base):
    """Persisted mock external-system payload for user-created Service Orders (read via DataFacade)."""

    __tablename__ = "external_case_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    so_number: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    payload_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
