from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from app.adapters.models import UnifiedCaseContext
from app.agents.supervisor import PIPELINE_STAGES, STAGE_LABELS
from app.clients.llm_gateway_client import (
    LLM_GATEWAY_URL,
    current_so_number,
    current_trace_id,
)
from app.clients.mcp_client import MCP_SERVER_URL, fetch_case_context

_AGENTS_BY_STAGE = {stage: agent for stage, agent in PIPELINE_STAGES}


class OrchestrateStageRequest(BaseModel):
    so_number: str
    stage: str
    case_context: dict[str, Any] | None = None
    external_spec: dict[str, Any] | None = None
    prior_outputs: dict[str, dict[str, Any]] = Field(default_factory=dict)
    resolved_decisions: dict[str, str] = Field(default_factory=dict)
    trace_id: str | None = None


def create_app() -> FastAPI:
    app = FastAPI(title="TriNet Agents Orchestration Service", version="1.0.0")

    @app.get("/health", tags=["Health"])
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "agent-service",
            "version": "1.0.0",
            "mcp_server_url": MCP_SERVER_URL,
            "llm_gateway_url": LLM_GATEWAY_URL,
        }

    @app.get("/v1/agents", tags=["Agents"])
    def list_agents() -> dict[str, Any]:
        return {
            "supervisor": "Supervisor Agent",
            "stages": [
                {
                    "stage": stage,
                    "label": STAGE_LABELS.get(stage, stage),
                    "agent_name": agent.agent_name,
                }
                for stage, agent in PIPELINE_STAGES
            ],
        }

    @app.post("/v1/orchestrate/stage", tags=["Orchestration"])
    def orchestrate_stage(req: OrchestrateStageRequest) -> dict[str, Any]:
        agent = _AGENTS_BY_STAGE.get(req.stage)
        if not agent:
            raise HTTPException(status_code=400, detail=f"Unknown stage: {req.stage}")

        if req.case_context:
            ctx = UnifiedCaseContext.model_validate(req.case_context)
        else:
            ctx = fetch_case_context(req.so_number, req.external_spec)

        t_tok = current_trace_id.set(req.trace_id)
        s_tok = current_so_number.set(req.so_number)
        try:
            output = agent.run(
                ctx,
                prior_outputs=req.prior_outputs,
                resolved_decisions=req.resolved_decisions,
            )
        finally:
            current_trace_id.reset(t_tok)
            current_so_number.reset(s_tok)

        llm_payload = None
        if output.llm_result:
            r = output.llm_result
            llm_payload = {
                "text": r.text,
                "provider": r.provider,
                "model_name": r.model_name,
                "prompt_summary": r.prompt_summary,
                "prompt_tokens": r.prompt_tokens,
                "completion_tokens": r.completion_tokens,
                "total_tokens": r.total_tokens,
                "cost_usd": r.cost_usd,
                "latency_ms": r.latency_ms,
            }

        return {
            "agent_name": output.agent_name,
            "stage": output.stage,
            "summary": output.summary,
            "status": output.status,
            "data": output.data,
            "flags": output.flags,
            "steps": [
                {
                    "title": s.title,
                    "source_system": s.source_system,
                    "status": s.status,
                    "details": s.details,
                }
                for s in output.steps
            ],
            "llm_result": llm_payload,
        }

    return app


app = create_app()
