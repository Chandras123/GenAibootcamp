from typing import Any

from app.adapters.models import UnifiedCaseContext
from app.agents.base import AgentOutput, AgentStepItem, BaseAgent
from app.rules.payroll import calculate_final_pay


class PayrollCalculationAgent(BaseAgent):
    agent_name = "Payroll Calculation Agent"
    stage = "payroll_calculation"

    def run(
        self,
        ctx: UnifiedCaseContext,
        *,
        prior_outputs: dict[str, dict[str, Any]],
        resolved_decisions: dict[str, str],
    ) -> AgentOutput:
        result = calculate_final_pay(ctx, resolved_decisions=resolved_decisions)
        active_flags = result["flags"]

        steps = [
            AgentStepItem(
                title=f"Regular earnings & PTO payout calculated (${result['gross_pay']} gross)",
                source_system="HR Prod + Deterministic Engine",
                status="passed",
                details=(
                    f"Regular: ${result['regular_earnings']} • PTO ({result['pto_payout_hours']}h): "
                    f"${result['pto_payout_amount']}"
                ),
            ),
            AgentStepItem(
                title=f"Taxes and deductions computed (${result['total_deductions']} total)",
                source_system="Deterministic Rules Engine",
                status="passed",
                details=(
                    f"Fed: ${result['federal_tax']} • State: ${result['state_tax']} • "
                    f"FICA: ${result['fica_tax']} • Pre-tax: ${result['pre_tax_deductions']} • "
                    f"Post-tax: ${result['post_tax_deductions']}"
                ),
            ),
            AgentStepItem(
                title="Payment method and check date verified",
                source_system="HR Prod • Invoice",
                status="passed",
                details=f"{result['payment_method']} • Check date {result['check_date']}",
            ),
            AgentStepItem(
                title=(
                    "Net Pay Mismatch detected — analyst confirmation required"
                    if any(f["category"] == "Net Pay Mismatch" for f in active_flags)
                    else (
                        f"Payroll exception flagged: {active_flags[0]['category']}"
                        if active_flags
                        else f"Final net pay reconciled: ${result['calculated_net_pay']}"
                    )
                ),
                source_system="HR Prod • Term Wizard",
                status="flagged" if active_flags else "passed",
                details=(
                    f"System: ${result['system_net_pay']} vs Calculated: ${result['calculated_net_pay']} "
                    f"(variance: ${result['variance']})"
                ),
            ),
        ]

        fallback = (
            f"Computed final net pay deterministically: ${result['calculated_net_pay']} "
            f"(gross ${result['gross_pay']}, deductions ${result['total_deductions']}). "
            + (
                f"Flagged {len(active_flags)} payroll issue(s) for human confirmation."
                if active_flags
                else "Reconciled cleanly with HR Prod preview."
            )
        )
        llm_res = self._narrate(
            f"Explain payroll calculation for {ctx.salesforce.so_number}: "
            f"gross={result['gross_pay']}, net={result['calculated_net_pay']}, flags={len(active_flags)}.",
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
