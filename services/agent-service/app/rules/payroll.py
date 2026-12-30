from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from app.adapters.models import UnifiedCaseContext

TWO_PLACES = Decimal("0.01")
FEDERAL_TAX_RATE = Decimal("0.120")
FICA_TAX_RATE = Decimal("0.0765")


def money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def calculate_final_pay(
    ctx: UnifiedCaseContext,
    *,
    resolved_decisions: dict[str, str] | None = None,
) -> dict[str, Any]:
    """
    Deterministic payroll math using exact Decimal arithmetic (ROUND_HALF_UP).
    Never uses LLMs for dollar amounts, taxes, deductions, or net-pay reconciliation (NFR1).
    """
    resolved = resolved_decisions or {}
    hp = ctx.hr_passport
    prod = ctx.hr_prod
    rule = ctx.legal_rule

    regular_earnings = money(prod.default_regular_earnings)
    other_earnings = money(prod.other_earnings)

    pto_hours = hp.pto_balance_hours if rule.pto_payout_mandated else Decimal("0.00")
    full_pto_amount = money(pto_hours * hp.hourly_rate)

    # Check if analyst declined the PTO payout adjustment
    pto_decision = resolved.get("Net Pay Mismatch")
    include_pto_in_final = pto_decision != "declined"

    applied_pto_amount = full_pto_amount if include_pto_in_final else Decimal("0.00")
    applied_pto_hours = pto_hours if include_pto_in_final else Decimal("0.00")

    gross_pay = money(regular_earnings + applied_pto_amount + other_earnings)
    pre_tax_deductions = money(prod.pre_tax_deductions)
    taxable_wages = max(Decimal("0.00"), money(gross_pay - pre_tax_deductions))

    federal_tax = money(taxable_wages * FEDERAL_TAX_RATE)
    state_tax = money(taxable_wages * rule.state_income_tax_rate)
    fica_tax = money(gross_pay * FICA_TAX_RATE)

    garnishment_decision = resolved.get("Wage Garnishment")
    garnishment_amount = (
        money(prod.garnishment_amount)
        if prod.has_active_garnishment and garnishment_decision != "declined"
        else Decimal("0.00")
    )
    post_tax_deductions = money(prod.post_tax_deductions + garnishment_amount)

    total_deductions = money(
        pre_tax_deductions + federal_tax + state_tax + fica_tax + post_tax_deductions
    )
    calculated_net_pay = money(gross_pay - total_deductions)

    # Compute what HR Prod's initial run showed when it omitted mandatory PTO
    if prod.system_calculated_net_pay is not None:
        system_net_pay = money(prod.system_calculated_net_pay)
    elif prod.system_omitted_pto and full_pto_amount > Decimal("0.00"):
        sys_gross = money(regular_earnings + other_earnings)
        sys_taxable = max(Decimal("0.00"), money(sys_gross - pre_tax_deductions))
        sys_fed = money(sys_taxable * FEDERAL_TAX_RATE)
        sys_state = money(sys_taxable * rule.state_income_tax_rate)
        sys_fica = money(sys_gross * FICA_TAX_RATE)
        sys_ded = money(pre_tax_deductions + sys_fed + sys_state + sys_fica + prod.post_tax_deductions)
        system_net_pay = money(sys_gross - sys_ded)
    else:
        system_net_pay = calculated_net_pay

    variance = money(calculated_net_pay - system_net_pay)
    flags: list[dict[str, Any]] = []

    if (
        prod.system_omitted_pto
        and full_pto_amount > Decimal("0.00")
        and variance != Decimal("0.00")
        and "Net Pay Mismatch" not in resolved
    ):
        flags.append(
            {
                "category": "Net Pay Mismatch",
                "severity": "high",
                "title": "Net Pay Mismatch — AI Suggests a Fix",
                "description": (
                    f"The payroll system's initial run omitted ${full_pto_amount:.2f} in accrued "
                    f"vacation payout for {pto_hours:.1f} unused hours owed to {hp.full_name} "
                    f"under {rule.state} law ({rule.citation}). Confirming applies the reconciled final net pay."
                ),
                "evidence": [
                    {
                        "label": "Net Pay — System Calculated",
                        "value": f"${system_net_pay:,.2f}",
                        "tag": "Mismatch",
                    },
                    {
                        "label": "Updated Net Pay (Recommended)",
                        "value": f"${calculated_net_pay:,.2f}",
                        "tag": "Recommended",
                    },
                    {
                        "label": "Omitted Vacation Payout",
                        "value": f"${full_pto_amount:,.2f} ({pto_hours:.1f} hrs @ ${hp.hourly_rate:.2f}/hr)",
                        "tag": "Verified",
                    },
                    {
                        "label": "Payment Method",
                        "value": prod.payment_method,
                        "tag": "Verified",
                    },
                    {
                        "label": "Check Date",
                        "value": prod.check_date.strftime("%b %d, %Y"),
                        "tag": "On Schedule",
                    },
                    {
                        "label": "Benefits",
                        "value": prod.benefits_status,
                        "tag": "Confirmed",
                    },
                ],
                "recommendation": (
                    f"Confirm updated net pay of ${calculated_net_pay:,.2f} (includes ${full_pto_amount:,.2f} "
                    f"mandatory PTO payout under {rule.state} rules)."
                ),
                "recommended_values": {
                    "system_net_pay": str(system_net_pay),
                    "updated_net_pay": str(calculated_net_pay),
                    "pto_payout_amount": str(full_pto_amount),
                    "pto_payout_hours": str(pto_hours),
                },
                "source_refs": ["HR Prod Leave Ledger", "Payroll System Calculation Log"],
            }
        )

    if prod.has_active_garnishment and "Wage Garnishment" not in resolved:
        flags.append(
            {
                "category": "Wage Garnishment",
                "severity": "high",
                "title": "Active Wage Garnishment Detected",
                "description": (
                    f"Order {prod.garnishment_order_id} requires withholding ${prod.garnishment_amount:,.2f} "
                    f"from {hp.full_name}'s final paycheck."
                ),
                "evidence": [
                    {
                        "label": "Garnishment Order",
                        "value": prod.garnishment_order_id or "Unknown",
                        "tag": "Active",
                    },
                    {
                        "label": "Withholding Amount",
                        "value": f"${prod.garnishment_amount:,.2f}",
                        "tag": "Recommended",
                    },
                    {
                        "label": "Net Pay After Garnishment",
                        "value": f"${calculated_net_pay:,.2f}",
                        "tag": "Verified",
                    },
                ],
                "recommendation": (
                    f"Accept to include ${prod.garnishment_amount:,.2f} garnishment withholding in the "
                    "final payment package, or decline to escalate to the Garnishment team."
                ),
                "recommended_values": {
                    "garnishment_order_id": prod.garnishment_order_id,
                    "garnishment_amount": str(prod.garnishment_amount),
                },
                "source_refs": ["HR Prod Garnishment Ledger", "Term Wizard Preview"],
            }
        )

    if prod.fincal_error and "FINCAL Error" not in resolved:
        flags.append(
            {
                "category": "FINCAL Error",
                "severity": "high",
                "title": "FINCAL Off-Cycle Calculation Error",
                "description": prod.fincal_error,
                "evidence": [
                    {"label": "FINCAL Status", "value": "Error", "tag": "Mismatch"},
                    {"label": "Term Wizard Ready", "value": "Blocked", "tag": "Error"},
                ],
                "recommendation": (
                    "Accept manual override for package preparation only, or decline to hold for "
                    "Payroll Engineering resolution."
                ),
                "recommended_values": {"manual_override": True},
                "source_refs": ["HR Prod FINCAL Log"],
            }
        )

    return {
        "regular_earnings": str(regular_earnings),
        "pto_payout_hours": str(applied_pto_hours),
        "pto_payout_amount": str(applied_pto_amount),
        "other_earnings": str(other_earnings),
        "gross_pay": str(gross_pay),
        "pre_tax_deductions": str(pre_tax_deductions),
        "federal_tax": str(federal_tax),
        "state_tax": str(state_tax),
        "fica_tax": str(fica_tax),
        "post_tax_deductions": str(post_tax_deductions),
        "total_deductions": str(total_deductions),
        "system_net_pay": str(system_net_pay),
        "calculated_net_pay": str(calculated_net_pay),
        "variance": str(variance),
        "payment_method": prod.payment_method,
        "check_date": prod.check_date.isoformat(),
        "benefits_status": prod.benefits_status,
        "reconciled": variance == Decimal("0.00") or "Net Pay Mismatch" in resolved,
        "rates": {
            "federal_tax_rate": str(FEDERAL_TAX_RATE),
            "state_tax_rate": str(rule.state_income_tax_rate),
            "fica_tax_rate": str(FICA_TAX_RATE),
        },
        "flags": flags,
    }
