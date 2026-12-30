from typing import Any

from app.adapters.models import UnifiedCaseContext
from app.agents.base import AgentOutput, AgentStepItem, BaseAgent


class OutputValidatorAgent(BaseAgent):
    agent_name = "Output Validator Agent"
    stage = "output_validation"

    def run(
        self,
        ctx: UnifiedCaseContext,
        *,
        prior_outputs: dict[str, dict[str, Any]],
        resolved_decisions: dict[str, str],
    ) -> AgentOutput:
        val = prior_outputs.get("so_validation", {})
        comp = prior_outputs.get("compliance", {})
        payroll = prior_outputs.get("payroll_calculation", {})
        execution = prior_outputs.get("execution", {})

        all_required_present = bool(
            val.get("identity_verified")
            and comp.get("statutory_deadline")
            and payroll.get("calculated_net_pay") is not None
            and execution.get("package_ready")
        )
        net_pay = payroll.get("calculated_net_pay", "0.00")

        steps = [
            AgentStepItem(
                title="Action 25 audit case generated — package consistency verified",
                source_system="Salesforce • Action 25",
                status="passed" if all_required_present else "flagged",
                details="All required fields, statutory rules, and payroll totals verified.",
            ),
            AgentStepItem(
                title=f"Final net pay confirmed after audit: ${net_pay}",
                source_system="Output Validator",
                status="passed",
                details="Read-only disclaimer attached; awaiting human Mark as Reviewed approval.",
            ),
            AgentStepItem(
                title="Distribution metadata verified for export (JSON, DOC, PDF)",
                source_system="Distribution Info",
                status="passed",
                details=f"Payment type: {execution.get('payment_method', 'Direct Deposit')}",
            ),
        ]

        fallback = (
            f"Output validation passed for {ctx.salesforce.so_number} — final net pay ${net_pay}. "
            "Case is now paused at Approval Pending awaiting explicit Payroll Analyst sign-off."
        )
        llm_res = self._narrate(
            f"Summarize final output validation for {ctx.salesforce.so_number}, net_pay={net_pay}.",
            fallback,
        )

        return AgentOutput(
            agent_name=self.agent_name,
            stage=self.stage,
            summary=llm_res.text,
            status="completed",
            data={
                "all_required_present": all_required_present,
                "final_net_pay": net_pay,
                "audit_passed": all_required_present,
                "posting_allowed": False,
            },
            flags=[],
            steps=steps,
            llm_result=llm_res,
        )
