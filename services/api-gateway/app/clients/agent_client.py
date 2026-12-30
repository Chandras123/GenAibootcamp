from typing import Any

import httpx

from app.agents.base import AgentOutput, AgentStepItem
from app.agents.llm_gateway import LLMResult


def orchestrate_stage(
    agent_service_url: str,
    *,
    so_number: str,
    stage: str,
    external_spec: dict[str, Any] | None,
    prior_outputs: dict[str, dict[str, Any]],
    resolved_decisions: dict[str, str],
    trace_id: str,
    timeout: float = 15.0,
) -> AgentOutput:
    """Call the standalone agent-service over HTTP for a single pipeline stage."""
    with httpx.Client(timeout=timeout) as client:
        resp = client.post(
            f"{agent_service_url.rstrip('/')}/v1/orchestrate/stage",
            json={
                "so_number": so_number,
                "stage": stage,
                "external_spec": external_spec,
                "prior_outputs": prior_outputs,
                "resolved_decisions": resolved_decisions,
                "trace_id": trace_id,
            },
        )
        resp.raise_for_status()
        d = resp.json()
        llm_d = d.get("llm_result")
        return AgentOutput(
            agent_name=d["agent_name"],
            stage=d["stage"],
            summary=d["summary"],
            status=d["status"],
            data=d.get("data", {}),
            flags=d.get("flags", []),
            steps=[AgentStepItem(**s) for s in d.get("steps", [])],
            llm_result=LLMResult(**llm_d) if llm_d else None,
        )
