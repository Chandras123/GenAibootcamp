from typing import Any

from app.adapters.models import UnifiedCaseContext
from app.agents.base import AgentOutput, AgentStepItem, BaseAgent
from app.rules.statutory import evaluate_statutory_compliance


class ComplianceAgent(BaseAgent):
    agent_name = "Compliance Agent"
    stage = "compliance"

    def run(
        self,
        ctx: UnifiedCaseContext,
        *,
        prior_outputs: dict[str, dict[str, Any]],
        resolved_decisions: dict[str, str],
    ) -> AgentOutput:
        result = evaluate_statutory_compliance(ctx)
        active_flags = [
            f for f in result["flags"] if f["category"] not in resolved_decisions
        ]

        pto_text = (
            f"Mandatory PTO payout required ({result['citation']})"
            if result["pto_payout_mandated"]
            else "PTO payout follows written employer policy"
        )
        steps = [
            AgentStepItem(
                title=f"Pay rule and deadline determined — due {result['statutory_deadline']}",
                source_system="Legal Compliance Rules",
                status="passed",
                details=f"{result['state_name']}: {result['deadline_rule']}",
            ),
            AgentStepItem(
                title=f"PTO payout rule evaluated: {pto_text}",
                source_system="Legal Compliance Rules",
                status="passed",
                details=result["pto_payout_note"],
            ),
            AgentStepItem(
                title=(
                    "COBRA eligibility verified: Eligible"
                    if result["cobra_eligible"]
                    else "COBRA eligibility verified: Not applicable (Estate case)"
                ),
                source_system="HR Passport + Legal Rules",
                status="passed",
                details=f"Notice window: {result['cobra_notice_days']} days",
            ),
            AgentStepItem(
                title="Tax withholding jurisdiction setup verified",
                source_system="HR Prod Tax Setup",
                status="flagged" if active_flags else "passed",
                details=(
                    ctx.hr_prod.tax_setup_error
                    if active_flags
                    else f"State code {result['state']} active and verified."
                ),
            ),
        ]

        fallback = (
            f"Applied {result['state_name']} statutory rules ({result['citation']}). "
            f"Final pay due {result['statutory_deadline']}. "
            + (
                f"Flagged {len(active_flags)} compliance issue(s)."
                if active_flags
                else "No compliance exceptions detected."
            )
        )
        llm_res = self._narrate(
            f"Summarize compliance check for {ctx.salesforce.so_number} in {result['state']} "
            f"deadline {result['statutory_deadline']} flags={len(active_flags)}.",
            fallback,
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
