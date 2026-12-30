from dataclasses import dataclass, field
from typing import Any

from app.adapters.models import UnifiedCaseContext
from app.agents.llm_gateway import LLMResult, llm_gateway


@dataclass
class AgentStepItem:
    title: str
    source_system: str
    status: str = "passed"  # passed | flagged | info | failed
    details: str | None = None


@dataclass
class AgentOutput:
    agent_name: str
    stage: str
    summary: str
    status: str  # completed | action_required
    data: dict[str, Any] = field(default_factory=dict)
    flags: list[dict[str, Any]] = field(default_factory=list)
    steps: list[AgentStepItem] = field(default_factory=list)
    llm_result: LLMResult | None = None


class BaseAgent:
    agent_name: str = "Base Agent"
    stage: str = "base"

    def _narrate(self, prompt: str, fallback_text: str) -> LLMResult:
        return llm_gateway.generate_narrative(self.agent_name, prompt, fallback_text)

    def run(
        self,
        ctx: UnifiedCaseContext,
        *,
        prior_outputs: dict[str, dict[str, Any]],
        resolved_decisions: dict[str, str],
    ) -> AgentOutput:
        raise NotImplementedError
