from typing import Any

from app.adapters.models import UnifiedCaseContext
from app.agents.base import AgentOutput, AgentStepItem, BaseAgent
from app.rules.validation import validate_termination_order


class SOValidationAgent(BaseAgent):
    agent_name = "SO Validation Agent"
    stage = "so_validation"

    def run(
        self,
        ctx: UnifiedCaseContext,
        *,
        prior_outputs: dict[str, dict[str, Any]],
        resolved_decisions: dict[str, str],
    ) -> AgentOutput:
        sf = ctx.salesforce
        hp = ctx.hr_passport
        result = validate_termination_order(ctx)

        # Suppress flags already explicitly resolved by a human analyst
        active_flags = [
            f for f in result["flags"] if f["category"] not in resolved_decisions
        ]

        steps = [
            AgentStepItem(
                title="Case pulled from Open EE Term Cases queue",
                source_system="Salesforce",
                status="passed",
                details=f"{sf.so_number} • {sf.termination_type} • SLA due {sf.sla_due_date.isoformat()}",
            ),
            AgentStepItem(
                title=f"Employee identity cross-checked across Salesforce and HR Passport",
                source_system="HR Passport",
                status="passed" if result["identity_verified"] else "flagged",
                details=f"{hp.full_name} ({hp.employee_id}) • {hp.department}",
            ),
            AgentStepItem(
                title=f"Pay attributes gathered: {hp.compensation_type}, {hp.pay_frequency}, {sf.termination_type}",
                source_system="HR Prod + Salesforce",
                status="passed",
                details=f"Work state: {hp.work_state} • Pay group: {hp.pay_group}",
            ),
            AgentStepItem(
                title="Leave of Absence and duplicate service order check completed",
                source_system="HR Passport + Salesforce",
                status="flagged" if active_flags else "passed",
                details=(
                    f"{len(active_flags)} validation issue(s) flagged."
                    if active_flags
                    else "No active LOA or duplicate orders detected."
                ),
            ),
        ]

        summary_fallback = (
            f"Validated {sf.so_number} for {hp.full_name} ({sf.state}, {sf.termination_type}). "
            + (
                f"Flagged {len(active_flags)} issue(s) requiring analyst review."
                if active_flags
                else "All identity, date, LOA, and duplicate checks passed."
            )
        )
        llm_res = self._narrate(
            f"Summarize SO validation for {sf.so_number} ({sf.state}, {sf.termination_type}), "
            f"flags={len(active_flags)}.",
            summary_fallback,
        )

        return AgentOutput(
            agent_name=self.agent_name,
            stage=self.stage,
            summary=llm_res.text,
            status="action_required" if active_flags else "completed",
            data=result,
            flags=active_flags,
            steps=steps,
            llm_result=llm_res,
        )
