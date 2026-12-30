from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field


class SalesforceOrderRecord(BaseModel):
    so_number: str
    employee_id: str
    employee_name: str
    client_entity: str
    state: str
    termination_type: str  # Voluntary | Involuntary | Death
    termination_date: date
    sla_due_date: date
    processing_mode: str = "AI"  # AI | Manual
    special_instructions: str | None = None
    duplicate_so_numbers: list[str] = Field(default_factory=list)
    client_emails: list[str] = Field(default_factory=list)


class HRPassportEmployeeRecord(BaseModel):
    employee_id: str
    full_name: str
    work_state: str
    employment_status: str  # Active | Terminated | On Leave
    department: str
    job_title: str
    manager_name: str
    pay_group: str
    pay_frequency: str  # Semi-Monthly | Bi-Weekly
    compensation_type: str  # Salaried | Hourly
    hourly_rate: Decimal
    regular_hours_owed: Decimal
    pto_balance_hours: Decimal
    sick_balance_hours: Decimal
    active_loa: bool = False
    loa_reason: str | None = None
    cobra_eligible: bool = True


class HRProdPayrollRecord(BaseModel):
    employee_id: str
    so_number: str
    prior_paycheck_verified: bool = True
    term_wizard_ready: bool = True
    default_regular_earnings: Decimal
    other_earnings: Decimal = Decimal("0.00")
    pre_tax_deductions: Decimal = Decimal("0.00")
    post_tax_deductions: Decimal = Decimal("0.00")
    has_active_garnishment: bool = False
    garnishment_amount: Decimal = Decimal("0.00")
    garnishment_order_id: str | None = None
    tax_setup_error: str | None = None
    fincal_error: str | None = None
    system_calculated_net_pay: Decimal | None = None
    system_omitted_pto: bool = False
    payment_method: str = "Direct Deposit"
    payment_method_code: str = "A"
    benefits_status: str = "Included"
    check_date: date


class LegalStateRule(BaseModel):
    state: str
    state_name: str
    involuntary_deadline_days: int
    involuntary_deadline_rule: str
    voluntary_deadline_days: int
    voluntary_deadline_rule: str
    death_deadline_days: int
    pto_payout_mandated: bool
    pto_payout_note: str
    required_payment_method: str
    cobra_notice_days: int
    state_income_tax_rate: Decimal
    citation: str


class UnifiedCaseContext(BaseModel):
    salesforce: SalesforceOrderRecord
    hr_passport: HRPassportEmployeeRecord
    hr_prod: HRProdPayrollRecord
    legal_rule: LegalStateRule
