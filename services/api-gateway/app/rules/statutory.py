from datetime import date, timedelta
from typing import Any

from app.adapters.models import LegalStateRule, UnifiedCaseContext


def evaluate_statutory_compliance(ctx: UnifiedCaseContext) -> dict[str, Any]:
    """
    Deterministic statutory deadline, PTO payout, payment method, and COBRA evaluation.
    Zero LLM involvement (NFR1).
    """
    sf = ctx.salesforce
    hp = ctx.hr_passport
    rule: LegalStateRule = ctx.legal_rule

    term_type = sf.termination_type.lower()
    if term_type == "involuntary":
        offset_days = rule.involuntary_deadline_days
        deadline_rule = rule.involuntary_deadline_rule
    elif term_type == "death":
        offset_days = rule.death_deadline_days
        deadline_rule = "Estate/beneficiary settlement within 14 days"
    else:
        offset_days = rule.voluntary_deadline_days
        deadline_rule = rule.voluntary_deadline_rule

    statutory_deadline: date = sf.termination_date + timedelta(days=offset_days)
    sla_compliant = sf.sla_due_date >= statutory_deadline or offset_days == 0

    flags: list[dict[str, Any]] = []

    if ctx.hr_prod.tax_setup_error:
        flags.append(
            {
                "category": "Tax Setup Error",
                "severity": "high",
                "title": "Tax Setup Error — Missing Withholding Jurisdiction",
                "description": ctx.hr_prod.tax_setup_error,
                "evidence": [
                    {
                        "label": "Tax Jurisdiction Status",
                        "value": "Missing Local Code",
                        "tag": "Error",
                    },
                    {"label": "Work State", "value": sf.state, "tag": "Verified"},
                    {"label": "Statutory Citation", "value": rule.citation, "tag": "Reference"},
                ],
                "recommendation": (
                    "Accept to apply the verified state baseline withholding code for package preparation "
                    "and route jurisdiction update to Finance, or decline to hold for manual tax correction."
                ),
                "recommended_values": {"apply_baseline_tax_override": True},
                "source_refs": ["HR Prod Tax Setup", f"Legal Rules ({rule.state})"],
            }
        )

    return {
        "state": rule.state,
        "state_name": rule.state_name,
        "termination_type": sf.termination_type,
        "statutory_deadline": statutory_deadline.isoformat(),
        "deadline_rule": deadline_rule,
        "sla_compliant": sla_compliant,
        "pto_payout_mandated": rule.pto_payout_mandated,
        "pto_payout_note": rule.pto_payout_note,
        "required_payment_method": rule.required_payment_method,
        "cobra_eligible": hp.cobra_eligible,
        "cobra_notice_days": rule.cobra_notice_days,
        "citation": rule.citation,
        "flags": flags,
    }
