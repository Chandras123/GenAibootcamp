from typing import Any

from app.adapters.models import UnifiedCaseContext


def validate_termination_order(ctx: UnifiedCaseContext) -> dict[str, Any]:
    """
    Deterministic Service Order & Eligibility Validation (NFR1).
    Checks employee identity, termination dates, pay period alignment,
    duplicate service orders, and active Leave of Absence (LOA).
    """
    sf = ctx.salesforce
    hp = ctx.hr_passport
    flags: list[dict[str, Any]] = []

    identity_match = sf.employee_id == hp.employee_id and sf.employee_name == hp.full_name
    state_match = sf.state == hp.work_state
    dates_valid = sf.sla_due_date >= sf.termination_date

    if hp.active_loa:
        flags.append(
            {
                "category": "Active LOA",
                "severity": "high",
                "title": "Active Leave of Absence Detected",
                "description": (
                    f"{hp.full_name} is currently on leave in HR Passport ({hp.loa_reason}). "
                    "Processing an involuntary termination during protected leave requires analyst verification."
                ),
                "evidence": [
                    {"label": "Employment Status", "value": hp.employment_status, "tag": "Flagged"},
                    {"label": "Leave Detail", "value": hp.loa_reason or "Active LOA", "tag": "Mismatch"},
                    {"label": "Work State", "value": hp.work_state, "tag": "Verified"},
                ],
                "recommendation": (
                    "Accept to document HR/Legal clearance and continue termination processing, "
                    "or decline to hold the order pending leave closure."
                ),
                "recommended_values": {"loa_cleared": True},
                "source_refs": ["HR Passport Leave Directory", "Salesforce Service Order"],
            }
        )

    if sf.duplicate_so_numbers:
        dup_list = ", ".join(sf.duplicate_so_numbers)
        flags.append(
            {
                "category": "Duplicate SO",
                "severity": "medium",
                "title": "Potential Duplicate Service Order",
                "description": (
                    f"Salesforce flagged existing termination order(s) for {hp.full_name}: {dup_list}."
                ),
                "evidence": [
                    {"label": "Current Order", "value": sf.so_number, "tag": "Active"},
                    {"label": "Related Order(s)", "value": dup_list, "tag": "Duplicate"},
                ],
                "recommendation": (
                    "Accept to proceed with this order as the primary termination record, "
                    "or decline to cancel/consolidate as a duplicate."
                ),
                "recommended_values": {"primary_so": sf.so_number},
                "source_refs": ["Salesforce Intake Queue"],
            }
        )

    return {
        "identity_verified": identity_match,
        "state_verified": state_match,
        "dates_valid": dates_valid,
        "pay_frequency": hp.pay_frequency,
        "compensation_type": hp.compensation_type,
        "active_loa": hp.active_loa,
        "duplicate_so_numbers": sf.duplicate_so_numbers,
        "flags": flags,
    }
