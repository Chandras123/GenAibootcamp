from collections import Counter
from typing import Any

from sqlalchemy.orm import Session

from app.agents.supervisor import STAGE_LABELS
from app.db.models import ExceptionFlag, ServiceOrder, WorkflowRun


def get_analytics_summary(db: Session) -> dict[str, Any]:
    orders = db.query(ServiceOrder).all()
    runs = db.query(WorkflowRun).all()
    flags = db.query(ExceptionFlag).all()

    total_orders = len(orders)
    ai_orders = [o for o in orders if o.processing_mode == "AI"]
    so_ids_with_flags = {f.service_order_id for f in flags}
    processed_ai = [o for o in ai_orders if o.status in {"Approval Pending", "Review Completed"}]
    straight_through = [o for o in processed_ai if o.id not in so_ids_with_flags]

    straight_through_rate = (
        round((len(straight_through) / len(processed_ai)) * 100, 1)
        if processed_ai
        else 0.0
    )

    completed_runs = [r for r in runs if r.total_duration_ms > 0]
    mean_handle_ms = (
        round(sum(r.total_duration_ms for r in completed_runs) / len(completed_runs), 1)
        if completed_runs
        else 0.0
    )
    total_tokens = sum(r.total_tokens for r in runs)
    total_cost_usd = round(sum(r.total_cost_usd for r in runs), 5)

    success_runs = [r for r in runs if r.status != "Failed"]
    agent_success_rate = (
        round((len(success_runs) / len(runs)) * 100, 1) if runs else 100.0
    )

    # Volume by client entity
    entity_counts = Counter(o.client_entity for o in orders)
    volume_by_entity = [
        {"entity": entity, "count": count}
        for entity, count in entity_counts.most_common()
    ]

    # Cases by status/stage
    status_counts = Counter(o.status for o in orders)
    cases_by_status = [
        {"status": st, "count": count}
        for st, count in status_counts.items()
    ]

    stage_counts = Counter(o.current_stage for o in orders)
    cases_by_stage = [
        {
            "stage": STAGE_LABELS.get(st, st.replace("_", " ").title()),
            "count": count,
        }
        for st, count in stage_counts.items()
    ]

    # Exception categories
    exc_counts = Counter(f.category for f in flags)
    exception_categories = [
        {"category": cat, "count": count}
        for cat, count in exc_counts.most_common()
    ]

    # Volume by state
    state_counts = Counter(o.state for o in orders)
    volume_by_state = [
        {"state": st, "count": count}
        for st, count in state_counts.most_common()
    ]

    return {
        "metrics": {
            "total_service_orders": total_orders,
            "straight_through_rate_pct": straight_through_rate,
            "mean_handle_time_ms": mean_handle_ms,
            "mean_handle_time_sec": round(mean_handle_ms / 1000.0, 2),
            "agent_success_rate_pct": agent_success_rate,
            "total_exceptions": len(flags),
            "open_exceptions": sum(1 for f in flags if f.status == "open"),
            "total_tokens": total_tokens,
            "total_cost_usd": total_cost_usd,
        },
        "volume_by_entity": volume_by_entity,
        "cases_by_status": cases_by_status,
        "cases_by_stage": cases_by_stage,
        "exception_categories": exception_categories,
        "volume_by_state": volume_by_state,
    }
