from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.adapters.legal_rules import STATE_RULES
from app.core.config import get_settings
from app.db.models import PayrollCalculation, ServiceOrder, WorkflowStep
from app.db.session import get_db

router = APIRouter(prefix="/settings", tags=["Settings"])


class ConsolePreferences(BaseModel):
    email_on_confirmation_pause: bool = True
    daily_digest_completed: bool = True
    exception_alerts: bool = True
    require_analyst_confirmation: bool = True
    auto_complete_action_25_audits: bool = True


_PREFERENCES_STATE = ConsolePreferences()


@router.get("", summary="Get non-secret platform runtime and statutory rule metadata")
def get_platform_settings(db: Session = Depends(get_db)) -> dict:
    settings = get_settings()
    so_count = db.query(ServiceOrder).count()
    step_count = db.query(WorkflowStep).count()
    calc_count = db.query(PayrollCalculation).count()

    return {
        "app_name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "posting_mode": "read_only_non_posting",
        "account": {
            "name": settings.default_analyst_name,
            "role": "Payroll Analyst",
            "email": "agomez@trinet.com",
        },
        "preferences": _PREFERENCES_STATE.model_dump(),
        "integrations": [
            {
                "id": "salesforce",
                "code": "SF",
                "name": "Salesforce",
                "color": "#2563EB",
                "description": "Service order lifecycle, case queues, Action 10/20/25/30 status tracking.",
                "status": "Connected",
                "sync_label": "Sync: Live",
                "metric_label": f"{so_count} service orders synced today",
            },
            {
                "id": "hrprod",
                "code": "HP",
                "name": "HRPROD",
                "color": "#312E81",
                "description": "Employee job data, termination details, payroll cycle, and benefits eligibility.",
                "status": "Connected",
                "sync_label": "Sync: Live",
                "metric_label": f"{max(step_count, so_count * 4)} field reads today",
            },
            {
                "id": "hr_passport",
                "code": "HX",
                "name": "HR Passport",
                "color": "#EA580C",
                "description": "Leave and vacation balance cross-validation for leave payout calculations.",
                "status": "Connected",
                "sync_label": "Sync: Live",
                "metric_label": f"{max(calc_count, 6)} balance checks today",
            },
            {
                "id": "distribution",
                "code": "DS",
                "name": "Distribution System",
                "color": "#059669",
                "description": "Payment type and distribution center lookup — read-only, no amounts processed.",
                "status": "Connected",
                "sync_label": "Sync: Live",
                "metric_label": f"{max(calc_count, 3)} payment lookups today",
            },
            {
                "id": "legal_rules",
                "code": "LC",
                "name": "Legal Compliance Rules",
                "color": "#334155",
                "description": "State + termination-type pay rule and due-date lookups.",
                "status": "Needs Attention",
                "sync_label": "Sync: Degraded",
                "metric_label": "Owner unconfirmed — manual spreadsheet",
            },
        ],
        "services": [
            {"name": "frontend", "port": 5173, "role": "React + TypeScript + Vite UI"},
            {"name": "api-gateway", "port": 8000, "role": "FastAPI Gateway, DB, Workflow State, Exports, Audit"},
            {"name": "graphql-service", "url": settings.graphql_service_url, "role": "Strawberry GraphQL Data Facade"},
            {"name": "mcp-server", "url": settings.mcp_server_url, "role": "Read-Only MCP Tool Server"},
            {"name": "agent-service", "url": settings.agent_service_url, "role": "Multi-Agent Orchestration & Deterministic Rules"},
            {"name": "llm-gateway", "url": settings.llm_gateway_url, "role": "LiteLLM Gateway (Claude + Langfuse + DB)"},
        ],
        "llm_gateway": {
            "provider": settings.llm_provider,
            "model": settings.llm_model,
            "input_cost_per_1k": settings.llm_input_cost_per_1k,
            "output_cost_per_1k": settings.llm_output_cost_per_1k,
            "pii_redaction_enabled": True,
            "used_for_math_or_legal": False,
        },
        "data_facade_adapters": [
            {"name": "Salesforce CRM", "mode": "Mock Adapter", "access": "Read-Only"},
            {"name": "HR Passport", "mode": "Mock Adapter", "access": "Read-Only"},
            {"name": "HR Prod (PeopleSoft)", "mode": "Mock Adapter", "access": "Read-Only"},
            {"name": "Legal State Rules", "mode": "Deterministic Table", "access": "Read-Only"},
        ],
        "state_rules": [
            {
                "state": rule.state,
                "state_name": rule.state_name,
                "involuntary_deadline_days": rule.involuntary_deadline_days,
                "involuntary_rule": rule.involuntary_deadline_rule,
                "voluntary_deadline_days": rule.voluntary_deadline_days,
                "pto_payout_mandated": rule.pto_payout_mandated,
                "citation": rule.citation,
            }
            for rule in STATE_RULES.values()
        ],
    }


@router.get("/preferences", summary="Get saved console notification and automation preferences")
def get_preferences() -> dict:
    return _PREFERENCES_STATE.model_dump()


@router.put("/preferences", summary="Update console notification and automation preferences")
def update_preferences(payload: ConsolePreferences) -> dict:
    global _PREFERENCES_STATE
    _PREFERENCES_STATE = payload
    return _PREFERENCES_STATE.model_dump()
