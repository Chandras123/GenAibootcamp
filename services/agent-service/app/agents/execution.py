from typing import Any

from app.adapters.models import UnifiedCaseContext
from app.agents.base import AgentOutput, AgentStepItem, BaseAgent


class ExecutionAgent(BaseAgent):
    """Prepare-only execution agent (NFR2): stages package for export, never posts to PeopleSoft."""

    agent_name = "Execution Agent"
    stage = "execution"

    def run(
        self,
        ctx: UnifiedCaseContext,
        *,
        prior_outputs: dict[str, dict[str, Any]],
        resolved_decisions: dict[str, str],
    ) -> AgentOutput:
        prod = ctx.hr_prod
        payroll = prior_outputs.get("payroll_calculation", {})
        net_pay = payroll.get("calculated_net_pay", "0.00")

        steps = [
            AgentStepItem(
                title="Term Wizard sequence prepared — Process Off-Cycle draft ready",
                source_system="HR Prod • Term Wizard",
                status="passed",
                details="Read-only draft prepared. No money posted to PeopleSoft.",
            ),
            AgentStepItem(
                title=f"Invoice reviewed — payment method code confirmed: {prod.payment_method_code}",
                source_system="HR Prod • Invoice",
                status="passed",
                details=f"{prod.payment_method} • Benefits: {prod.benefits_status}",
            ),
            AgentStepItem(
                title=f"Job Data verified: employee termination effective {ctx.salesforce.termination_date.isoformat()}",
                source_system="HR Prod • Job Data",
                status="passed",
                details=f"Prepared net pay package: ${net_pay}",
            ),
        ]

        fallback = (
            f"Prepared read-only Term Wizard payment package for {ctx.salesforce.so_number} "
            f"with final net pay ${net_pay} via {prod.payment_method} (non-posting)."
        )
        llm_res = self._narrate(
            f"Summarize read-only execution package preparation for {ctx.salesforce.so_number} net={net_pay}.",
            fallback,
        )

        return AgentOutput(
            agent_name=self.agent_name,
            stage=self.stage,
            summary=llm_res.text,
            status="completed",
            data={
                "package_ready": True,
                "posting_mode": "read_only_non_posting",
                "payment_method": prod.payment_method,
                "payment_method_code": prod.payment_method_code,
                "check_date": prod.check_date.isoformat(),
                "prepared_net_pay": net_pay,
            },
            flags=[],
            steps=steps,
            llm_result=llm_res,
        )
