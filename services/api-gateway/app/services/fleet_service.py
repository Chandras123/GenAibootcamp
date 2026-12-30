from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import AgentTrace, AuditEvent, ServiceOrder, WorkflowRun


def _cutoff_for_timeframe(timeframe: str) -> datetime | None:
    now = datetime.now(timezone.utc)
    tf = (timeframe or "today").lower()
    if tf == "today":
        return now - timedelta(days=1)
    if tf == "week":
        return now - timedelta(days=7)
    if tf == "month":
        return now - timedelta(days=30)
    return None


def get_fleet_overview(
    db: Session,
    *,
    timeframe: str = "today",
    agent_name: str | None = None,
    event_type: str | None = None,
) -> dict[str, Any]:
    cutoff = _cutoff_for_timeframe(timeframe)
    trace_query = db.query(AgentTrace).order_by(AgentTrace.id.desc())
    if cutoff is not None:
        trace_query = trace_query.filter(AgentTrace.created_at >= cutoff)
    all_traces = trace_query.all()
    if not all_traces and cutoff is not None:
        # If demo data was seeded earlier, keep full fleet visible instead of empty screen
        all_traces = db.query(AgentTrace).order_by(AgentTrace.id.desc()).all()

    active_runs = db.query(WorkflowRun).filter(WorkflowRun.status == "Running").count()
    so_map = {so.id: so.so_number for so in db.query(ServiceOrder).all()}

    by_agent: dict[str, list[AgentTrace]] = defaultdict(list)
    for t in all_traces:
        by_agent[t.agent_name].append(t)

    agent_metrics = []
    for name, items in sorted(by_agent.items()):
        total_calls = len(items)
        avg_latency = round(sum(i.latency_ms for i in items) / total_calls, 1)
        total_tokens = sum(i.total_tokens for i in items)
        total_cost = round(sum(i.cost_usd for i in items), 6)
        flagged_count = sum(1 for i in items if i.status == "flagged")
        success_rate_pct = round(((total_calls - flagged_count) / total_calls) * 100, 1)
        escalated_pct = round((flagged_count / total_calls) * 100, 1)
        agent_metrics.append(
            {
                "agent_name": name,
                "calls": total_calls,
                "avg_latency_ms": avg_latency,
                "total_tokens": total_tokens,
                "total_cost_usd": total_cost,
                "flagged_count": flagged_count,
                "success_rate_pct": success_rate_pct,
                "escalated_pct": escalated_pct,
                "last_status": items[0].status,
                "last_run_at": items[0].created_at.isoformat(),
            }
        )

    # Filter traces for summary KPIs when an agent node is selected
    selected_traces = (
        [t for t in all_traces if t.agent_name.lower() == agent_name.lower()]
        if agent_name
        else all_traces
    )
    sel_count = len(selected_traces)
    sel_flagged = sum(1 for t in selected_traces if t.status == "flagged")
    sel_success_pct = round(((sel_count - sel_flagged) / sel_count) * 100, 1) if sel_count else 100.0
    sel_escalated_pct = round((sel_flagged / sel_count) * 100, 1) if sel_count else 0.0
    sel_avg_latency = (
        round(sum(t.latency_ms for t in selected_traces) / sel_count, 1)
        if sel_count
        else 0.0
    )

    recent_traces = [
        {
            "id": t.id,
            "trace_id": t.trace_id,
            "so_number": so_map.get(t.service_order_id, "N/A"),
            "agent_name": t.agent_name,
            "stage": t.stage,
            "model_name": t.model_name,
            "provider": t.provider,
            "prompt_summary": t.prompt_summary,
            "prompt_tokens": t.prompt_tokens,
            "completion_tokens": t.completion_tokens,
            "total_tokens": t.total_tokens,
            "cost_usd": t.cost_usd,
            "latency_ms": t.latency_ms,
            "status": t.status,
            "created_at": t.created_at.isoformat(),
        }
        for t in selected_traces[:50]
    ]

    activity_query = db.query(AuditEvent).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
    if agent_name:
        activity_query = activity_query.filter(AuditEvent.actor_name.ilike(f"%{agent_name}%"))
    if event_type and event_type != "All":
        activity_query = activity_query.filter(AuditEvent.event_type == event_type)
    recent_activity = activity_query.limit(40).all()

    return {
        "summary": {
            "active_runs": active_runs,
            "registered_agents": 6,
            "total_invocations": sel_count,
            "total_tokens": sum(t.total_tokens for t in selected_traces),
            "total_cost_usd": round(sum(t.cost_usd for t in selected_traces), 6),
            "avg_latency_ms": sel_avg_latency,
            "success_rate_pct": sel_success_pct,
            "escalated_pct": sel_escalated_pct,
            "flagged_count": sel_flagged,
            "timeframe": timeframe,
        },
        "agents": agent_metrics,
        "traces": recent_traces,
        "recent_activity": [
            {
                "id": ev.id,
                "so_number": ev.so_number,
                "actor_name": ev.actor_name,
                "actor_type": ev.actor_type,
                "event_type": ev.event_type,
                "stage": ev.stage,
                "trace_id": ev.trace_id,
                "summary": ev.summary,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in recent_activity
        ],
    }
