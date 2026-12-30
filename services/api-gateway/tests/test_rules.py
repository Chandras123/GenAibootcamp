from decimal import Decimal

from app.adapters.facade import data_facade
from app.agents.llm_gateway import redact_pii
from app.rules.payroll import calculate_final_pay
from app.rules.statutory import evaluate_statutory_compliance
from app.rules.validation import validate_termination_order


def test_ca_involuntary_deadline_and_pto_mandate() -> None:
    ctx = data_facade.get_case_context("SO-34771205")
    result = evaluate_statutory_compliance(ctx)
    assert result["state"] == "CA"
    assert result["statutory_deadline"] == "2026-09-09"  # Immediate on termination
    assert result["pto_payout_mandated"] is True


def test_tx_voluntary_deadline_and_no_pto_mandate() -> None:
    ctx = data_facade.get_case_context("SO-34771198")
    result = evaluate_statutory_compliance(ctx)
    assert result["state"] == "TX"
    assert result["pto_payout_mandated"] is False
    assert result["statutory_deadline"] == "2026-09-23"  # +14 days


def test_deterministic_payroll_detects_net_pay_mismatch() -> None:
    ctx = data_facade.get_case_context("SO-34771205")
    result = calculate_final_pay(ctx)
    assert Decimal(result["pto_payout_amount"]) == Decimal("312.50")
    assert Decimal(result["variance"]) > Decimal("0.00")
    assert len(result["flags"]) == 1
    assert result["flags"][0]["category"] == "Net Pay Mismatch"


def test_deterministic_payroll_respects_declined_pto_decision() -> None:
    ctx = data_facade.get_case_context("SO-34771205")
    result = calculate_final_pay(ctx, resolved_decisions={"Net Pay Mismatch": "declined"})
    assert Decimal(result["pto_payout_amount"]) == Decimal("0.00")
    assert len(result["flags"]) == 0


def test_validation_detects_active_loa() -> None:
    ctx = data_facade.get_case_context("SO-34771169")
    result = validate_termination_order(ctx)
    assert result["active_loa"] is True
    assert any(f["category"] == "Active LOA" for f in result["flags"])


def test_validation_detects_duplicate_so() -> None:
    ctx = data_facade.get_case_context("SO-34771210")
    result = validate_termination_order(ctx)
    assert "SO-34771199" in result["duplicate_so_numbers"]
    assert any(f["category"] == "Duplicate SO" for f in result["flags"])


def test_pii_redaction_strips_ssn_email_and_phone() -> None:
    sample = "SSN 123-45-6789 email alice@trinet.com phone 555-234-5678"
    redacted = redact_pii(sample)
    assert "123-45-6789" not in redacted
    assert "alice@trinet.com" not in redacted
    assert "555-234-5678" not in redacted
    assert "[REDACTED-SSN]" in redacted
    assert "[REDACTED-EMAIL]" in redacted
    assert "[REDACTED-PHONE]" in redacted
