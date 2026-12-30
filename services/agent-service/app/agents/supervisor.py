from app.agents.base import BaseAgent
from app.agents.compliance import ComplianceAgent
from app.agents.execution import ExecutionAgent
from app.agents.output_validator import OutputValidatorAgent
from app.agents.payroll_calc import PayrollCalculationAgent
from app.agents.so_validation import SOValidationAgent

PIPELINE_STAGES: list[tuple[str, BaseAgent]] = [
    ("so_validation", SOValidationAgent()),
    ("compliance", ComplianceAgent()),
    ("payroll_calculation", PayrollCalculationAgent()),
    ("execution", ExecutionAgent()),
    ("output_validation", OutputValidatorAgent()),
]

STAGE_LABELS: dict[str, str] = {
    "so_validation": "SO Validation",
    "compliance": "Compliance",
    "payroll_calculation": "Payroll Calculation",
    "execution": "Execution",
    "output_validation": "Audit & Review",
}


class SupervisorAgent:
    """
    Supervisor orchestrator routing WSE termination orders through specialist agents
    in deterministic stage order, supporting checkpoint resume and targeted reruns
    after HITL exception resolution.
    """

    agent_name = "Supervisor Agent"

    def get_pipeline(self, start_stage: str | None = None) -> list[tuple[str, BaseAgent]]:
        if not start_stage:
            return list(PIPELINE_STAGES)
        names = [name for name, _ in PIPELINE_STAGES]
        if start_stage not in names:
            return list(PIPELINE_STAGES)
        idx = names.index(start_stage)
        return list(PIPELINE_STAGES[idx:])


supervisor_agent = SupervisorAgent()
