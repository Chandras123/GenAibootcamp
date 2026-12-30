from datetime import date
from decimal import Decimal
from typing import Any

from app.adapters.legal_rules import LegalRulesAdapter
from app.adapters.mock_data import (
    HRPassportAdapter,
    HRProdAdapter,
    SalesforceAdapter,
    list_mock_case_specs,
)
from app.adapters.models import (
    HRPassportEmployeeRecord,
    HRProdPayrollRecord,
    LegalStateRule,
    SalesforceOrderRecord,
    UnifiedCaseContext,
)


class DataFacade:
    """
    Unified read-only Data Access Facade (NFR3).
    All agents and API services read Salesforce, HR Passport, HR Prod/PeopleSoft,
    and Legal Reference data exclusively through this facade so mock adapters can be
    swapped for live GraphQL/MCP/REST APIs without changing business logic or UI.
    """

    def __init__(self) -> None:
        self.salesforce = SalesforceAdapter()
        self.hr_passport = HRPassportAdapter()
        self.hr_prod = HRProdAdapter()
        self.legal = LegalRulesAdapter()

    def build_context_from_spec(self, spec: dict[str, Any]) -> UnifiedCaseContext:
        term_date = (
            date.fromisoformat(spec["termination_date"])
            if isinstance(spec["termination_date"], str)
            else spec["termination_date"]
        )
        sla_date = (
            date.fromisoformat(spec["sla_due_date"])
            if isinstance(spec["sla_due_date"], str)
            else spec["sla_due_date"]
        )
        hourly_rate = Decimal(str(spec.get("hourly_rate", "40.00")))
        regular_hours = Decimal(str(spec.get("regular_hours_owed", "80.00")))
        default_earnings = Decimal(
            str(spec.get("default_regular_earnings", hourly_rate * regular_hours))
        )

        sf = SalesforceOrderRecord(
            so_number=spec["so_number"],
            employee_id=spec["employee_id"],
            employee_name=spec["employee_name"],
            client_entity=spec["client_entity"],
            state=spec["state"],
            termination_type=spec["termination_type"],
            termination_date=term_date,
            sla_due_date=sla_date,
            processing_mode=spec.get("processing_mode", "AI"),
            special_instructions=spec.get("special_instructions"),
            duplicate_so_numbers=spec.get("duplicate_so_numbers", []),
            client_emails=[
                f"HR Contact submitted termination order {spec['so_number']} for {spec['employee_name']}."
            ],
        )
        hp = HRPassportEmployeeRecord(
            employee_id=spec["employee_id"],
            full_name=spec["employee_name"],
            work_state=spec["state"],
            employment_status="On Leave" if spec.get("active_loa") else "Active",
            department=spec.get("department", "Operations"),
            job_title=spec.get("job_title", "Specialist"),
            manager_name=spec.get("manager_name", "Hiring Manager"),
            pay_group=f"{spec['client_entity']} - {spec['state']}",
            pay_frequency=spec.get("pay_frequency", "Semi-Monthly"),
            compensation_type=spec.get("compensation_type", "Salaried"),
            hourly_rate=hourly_rate,
            regular_hours_owed=regular_hours,
            pto_balance_hours=Decimal(str(spec.get("pto_balance_hours", "0.00"))),
            sick_balance_hours=Decimal(str(spec.get("sick_balance_hours", "0.00"))),
            active_loa=bool(spec.get("active_loa", False)),
            loa_reason=spec.get("loa_reason"),
            cobra_eligible=spec["termination_type"] != "Death",
        )
        prod = HRProdPayrollRecord(
            employee_id=spec["employee_id"],
            so_number=spec["so_number"],
            prior_paycheck_verified=True,
            term_wizard_ready=not bool(spec.get("fincal_error")),
            default_regular_earnings=default_earnings,
            other_earnings=Decimal(str(spec.get("other_earnings", "0.00"))),
            pre_tax_deductions=Decimal(str(spec.get("pre_tax_deductions", "150.00"))),
            post_tax_deductions=Decimal(str(spec.get("post_tax_deductions", "0.00"))),
            has_active_garnishment=bool(spec.get("has_active_garnishment", False)),
            garnishment_amount=Decimal(str(spec.get("garnishment_amount", "0.00"))),
            garnishment_order_id=spec.get("garnishment_order_id"),
            tax_setup_error=spec.get("tax_setup_error"),
            fincal_error=spec.get("fincal_error"),
            system_omitted_pto=bool(spec.get("system_omitted_pto", False)),
            payment_method="Direct Deposit",
            payment_method_code="A",
            benefits_status="Included",
            check_date=term_date,
        )
        legal = self.legal.get_state_rule(sf.state, sf.termination_date)
        return UnifiedCaseContext(
            salesforce=sf,
            hr_passport=hp,
            hr_prod=prod,
            legal_rule=legal,
        )

    def get_case_context(
        self,
        so_number: str,
        *,
        external_spec: dict[str, Any] | None = None,
    ) -> UnifiedCaseContext:
        sf = self.salesforce.get_service_order(so_number)
        if not sf:
            if external_spec:
                return self.build_context_from_spec(external_spec)
            raise KeyError(f"Service order {so_number} not found in Salesforce adapter.")
        hp = self.hr_passport.get_employee(so_number)
        prod = self.hr_prod.get_payroll_record(so_number)
        assert hp is not None and prod is not None
        legal = self.legal.get_state_rule(sf.state, sf.termination_date)
        return UnifiedCaseContext(
            salesforce=sf,
            hr_passport=hp,
            hr_prod=prod,
            legal_rule=legal,
        )

    def get_salesforce_order(self, so_number: str) -> SalesforceOrderRecord | None:
        return self.salesforce.get_service_order(so_number)

    def get_hr_passport_employee(self, so_number: str) -> HRPassportEmployeeRecord | None:
        return self.hr_passport.get_employee(so_number)

    def get_hr_prod_payroll(self, so_number: str) -> HRProdPayrollRecord | None:
        return self.hr_prod.get_payroll_record(so_number)

    def get_legal_rule(self, state: str) -> LegalStateRule:
        return self.legal.get_state_rule(state)

    def list_mock_specs(self) -> list[dict]:
        return list_mock_case_specs()


data_facade = DataFacade()
