from datetime import datetime, timezone
import io
import json
from typing import Any

from docx import Document
from docx.shared import Pt, RGBColor
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppException
from app.db.models import (
    ExceptionFlag,
    ExportRecord,
    PayrollCalculation,
    ServiceOrder,
    WorkflowCheckpoint,
    WorkflowRun,
)
from app.services.audit_service import log_audit_event

DISCLAIMER_TEXT = (
    "READ-ONLY / NON-POSTING COMPLIANCE PACKAGE: This export is prepared solely for manual "
    "review and entry into PeopleSoft / Term Wizard by an authorized Payroll Analyst. "
    "No payroll funds have been posted, disbursed, or mutated autonomously."
)


def _build_package_dict(db: Session, so: ServiceOrder) -> dict[str, Any]:
    if so.status not in {"Approval Pending", "Review Completed"}:
        raise AppException(
            message=(
                f"Cannot export {so.so_number} while status is '{so.status}'. "
                "Complete validation and exception resolution first."
            ),
            status_code=400,
            code="export_not_ready",
        )

    latest_run = (
        db.query(WorkflowRun)
        .filter(WorkflowRun.service_order_id == so.id)
        .order_by(WorkflowRun.id.desc())
        .first()
    )
    checkpoints = (
        db.query(WorkflowCheckpoint)
        .filter(WorkflowCheckpoint.service_order_id == so.id)
        .order_by(WorkflowCheckpoint.id.asc())
        .all()
    )
    latest_calc = (
        db.query(PayrollCalculation)
        .filter(PayrollCalculation.service_order_id == so.id)
        .order_by(PayrollCalculation.id.desc())
        .first()
    )
    flags = (
        db.query(ExceptionFlag)
        .filter(ExceptionFlag.service_order_id == so.id)
        .order_by(ExceptionFlag.id.asc())
        .all()
    )

    return {
        "disclaimer": DISCLAIMER_TEXT,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "posting_status": "NON_POSTING_READ_ONLY",
        "service_order": {
            "so_number": so.so_number,
            "employee_id": so.employee_id,
            "employee_name": so.employee_name,
            "client_entity": so.client_entity,
            "state": so.state,
            "termination_type": so.termination_type,
            "termination_date": so.termination_date.isoformat(),
            "sla_due_date": so.sla_due_date.isoformat(),
            "status": so.status,
            "ai_confidence": so.ai_confidence,
            "reviewed_by": so.reviewed_by,
            "reviewed_at": so.reviewed_at.isoformat() if so.reviewed_at else None,
            "special_instructions": so.special_instructions,
        },
        "trace_id": latest_run.trace_id if latest_run else None,
        "payroll_breakdown": {
            "regular_earnings": str(latest_calc.regular_earnings) if latest_calc else "0.00",
            "pto_payout_hours": str(latest_calc.pto_payout_hours) if latest_calc else "0.00",
            "pto_payout_amount": str(latest_calc.pto_payout_amount) if latest_calc else "0.00",
            "other_earnings": str(latest_calc.other_earnings) if latest_calc else "0.00",
            "gross_pay": str(latest_calc.gross_pay) if latest_calc else "0.00",
            "pre_tax_deductions": str(latest_calc.pre_tax_deductions) if latest_calc else "0.00",
            "federal_tax": str(latest_calc.federal_tax) if latest_calc else "0.00",
            "state_tax": str(latest_calc.state_tax) if latest_calc else "0.00",
            "fica_tax": str(latest_calc.fica_tax) if latest_calc else "0.00",
            "post_tax_deductions": str(latest_calc.post_tax_deductions) if latest_calc else "0.00",
            "total_deductions": str(latest_calc.total_deductions) if latest_calc else "0.00",
            "system_net_pay": str(latest_calc.system_net_pay) if latest_calc else "0.00",
            "calculated_net_pay": str(latest_calc.calculated_net_pay) if latest_calc else "0.00",
            "variance": str(latest_calc.variance) if latest_calc else "0.00",
            "payment_method": latest_calc.payment_method if latest_calc else "Direct Deposit",
            "check_date": latest_calc.check_date.isoformat() if latest_calc else "",
            "statutory_deadline": latest_calc.statutory_deadline.isoformat() if latest_calc else "",
            "pto_mandated": latest_calc.pto_mandated if latest_calc else False,
            "cobra_eligible": latest_calc.cobra_eligible if latest_calc else True,
        },
        "stage_outcomes": [
            {
                "stage": cp.stage,
                "agent": cp.agent_name,
                "status": cp.status,
                "summary": cp.summary,
                "duration_ms": cp.duration_ms,
            }
            for cp in checkpoints
        ],
        "exception_flags": [
            {
                "category": f.category,
                "title": f.title,
                "severity": f.severity,
                "status": f.status,
                "decision": f.analyst_decision,
                "rationale": f.analyst_rationale,
                "decided_by": f.decided_by,
                "decided_at": f.decided_at.isoformat() if f.decided_at else None,
            }
            for f in flags
        ],
    }


def _record_export(db: Session, so: ServiceOrder, fmt: str, file_name: str, actor: str) -> None:
    db.add(
        ExportRecord(
            service_order_id=so.id,
            format=fmt,
            file_name=file_name,
            exported_by=actor,
            disclaimer=DISCLAIMER_TEXT,
        )
    )
    log_audit_event(
        db,
        event_key=f"export:{so.id}:{fmt}:{datetime.now(timezone.utc).isoformat()}",
        event_type="package_exported",
        actor_type="human",
        actor_name=actor,
        source_system="Export Service",
        stage="export",
        service_order_id=so.id,
        so_number=so.so_number,
        summary=f"Exported {fmt.upper()} payment package ({file_name}) for {so.so_number} [read-only / non-posting].",
        details={"format": fmt, "file_name": file_name, "non_posting": True},
    )
    db.commit()


def export_package(
    db: Session,
    so: ServiceOrder,
    fmt: str,
    *,
    exported_by: str | None = None,
) -> tuple[bytes, str, str]:
    normalized = fmt.lower().strip()
    if normalized not in {"json", "doc", "docx", "pdf"}:
        raise AppException(
            message="Export format must be 'json', 'doc', or 'pdf'.",
            status_code=400,
            code="invalid_export_format",
        )

    pkg = _build_package_dict(db, so)
    actor = exported_by or get_settings().default_analyst_name

    if normalized == "json":
        file_name = f"{so.so_number}_payment_package.json"
        content = json.dumps(pkg, indent=2).encode("utf-8")
        _record_export(db, so, "json", file_name, actor)
        return content, "application/json", file_name

    if normalized in {"doc", "docx"}:
        file_name = f"{so.so_number}_payment_package.docx"
        doc = Document()
        title = doc.add_heading(f"TriNet Final Pay Package — {so.so_number}", level=0)
        for run in title.runs:
            run.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

        warn = doc.add_paragraph()
        warn_run = warn.add_run(DISCLAIMER_TEXT)
        warn_run.bold = True
        warn_run.font.color.rgb = RGBColor(0xB4, 0x53, 0x09)
        warn_run.font.size = Pt(9.5)

        doc.add_heading("Service Order Summary", level=1)
        so_info = pkg["service_order"]
        table = doc.add_table(rows=0, cols=2)
        for label, value in [
            ("Service Order", so_info["so_number"]),
            ("Employee", f"{so_info['employee_name']} ({so_info['employee_id']})"),
            ("Client Entity", so_info["client_entity"]),
            ("State / Type", f"{so_info['state']} / {so_info['termination_type']}"),
            ("Termination Date", so_info["termination_date"]),
            ("Status", so_info["status"]),
            ("Reviewed By", so_info["reviewed_by"] or "Pending"),
            ("Trace ID", pkg["trace_id"] or "N/A"),
        ]:
            row = table.add_row().cells
            row[0].text = label
            row[1].text = str(value)

        doc.add_heading("Final Pay Breakdown (Deterministic)", level=1)
        pay_table = doc.add_table(rows=0, cols=2)
        pay = pkg["payroll_breakdown"]
        for label, value in [
            ("Regular Earnings", f"${pay['regular_earnings']}"),
            ("PTO Payout", f"${pay['pto_payout_amount']} ({pay['pto_payout_hours']} hrs)"),
            ("Gross Pay", f"${pay['gross_pay']}"),
            ("Pre-Tax Deductions", f"${pay['pre_tax_deductions']}"),
            ("Federal Tax", f"${pay['federal_tax']}"),
            ("State Tax", f"${pay['state_tax']}"),
            ("FICA Tax", f"${pay['fica_tax']}"),
            ("Post-Tax Deductions", f"${pay['post_tax_deductions']}"),
            ("Total Deductions", f"${pay['total_deductions']}"),
            ("System Net Pay", f"${pay['system_net_pay']}"),
            ("Final Reconciled Net Pay", f"${pay['calculated_net_pay']}"),
            ("Payment Method", pay["payment_method"]),
            ("Statutory Deadline", pay["statutory_deadline"]),
        ]:
            row = pay_table.add_row().cells
            row[0].text = label
            row[1].text = str(value)

        doc.add_heading("Stage Outcomes", level=1)
        for st in pkg["stage_outcomes"]:
            doc.add_paragraph(
                f"{st['stage']} ({st['agent']}) — [{st['status'].upper()}] {st['summary']}",
                style="List Bullet",
            )

        if pkg["exception_flags"]:
            doc.add_heading("Exception Flags & Analyst Decisions", level=1)
            for fl in pkg["exception_flags"]:
                doc.add_paragraph(
                    f"{fl['title']} [{fl['status'].upper()}] — Decision: {fl['decision'] or 'open'} | "
                    f"By: {fl['decided_by'] or 'N/A'} | Rationale: {fl['rationale'] or 'N/A'}",
                    style="List Bullet",
                )

        buf = io.BytesIO()
        doc.save(buf)
        _record_export(db, so, "doc", file_name, actor)
        return (
            buf.getvalue(),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            file_name,
        )

    # PDF generation via ReportLab
    file_name = f"{so.so_number}_payment_package.pdf"
    buf = io.BytesIO()
    pdf = SimpleDocTemplate(buf, pagesize=letter, title=f"{so.so_number} Payment Package")
    styles = getSampleStyleSheet()
    disclaimer_style = ParagraphStyle(
        "Disclaimer",
        parent=styles["Normal"],
        textColor=colors.HexColor("#92400E"),
        backColor=colors.HexColor("#FEF3C7"),
        borderPadding=8,
        fontSize=8.5,
        leading=12,
    )

    story: list[Any] = [
        Paragraph(f"<b>TriNet Final Pay Package — {so.so_number}</b>", styles["Title"]),
        Spacer(1, 8),
        Paragraph(DISCLAIMER_TEXT, disclaimer_style),
        Spacer(1, 14),
        Paragraph("<b>Service Order Summary</b>", styles["Heading2"]),
    ]

    so_info = pkg["service_order"]
    summary_rows = [
        ["Field", "Value"],
        ["Service Order", so_info["so_number"]],
        ["Employee", f"{so_info['employee_name']} ({so_info['employee_id']})"],
        ["Client Entity", so_info["client_entity"]],
        ["State / Type", f"{so_info['state']} / {so_info['termination_type']}"],
        ["Termination Date", so_info["termination_date"]],
        ["Status", so_info["status"]],
        ["Reviewed By", so_info["reviewed_by"] or "Pending"],
    ]
    t1 = Table(summary_rows, colWidths=[180, 320])
    t1.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.extend([t1, Spacer(1, 14), Paragraph("<b>Final Pay Breakdown (Deterministic)</b>", styles["Heading2"])])

    pay = pkg["payroll_breakdown"]
    pay_rows = [
        ["Component", "Amount / Value"],
        ["Regular Earnings", f"${pay['regular_earnings']}"],
        ["PTO Payout", f"${pay['pto_payout_amount']} ({pay['pto_payout_hours']} hrs)"],
        ["Gross Pay", f"${pay['gross_pay']}"],
        ["Pre-Tax Deductions", f"${pay['pre_tax_deductions']}"],
        ["Federal Tax", f"${pay['federal_tax']}"],
        ["State Tax", f"${pay['state_tax']}"],
        ["FICA Tax", f"${pay['fica_tax']}"],
        ["Post-Tax Deductions", f"${pay['post_tax_deductions']}"],
        ["Total Deductions", f"${pay['total_deductions']}"],
        ["System Net Pay", f"${pay['system_net_pay']}"],
        ["Final Reconciled Net Pay", f"${pay['calculated_net_pay']}"],
        ["Payment Method", pay["payment_method"]],
        ["Statutory Deadline", pay["statutory_deadline"]],
    ]
    t2 = Table(pay_rows, colWidths=[220, 280])
    t2.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E85A2C")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("BACKGROUND", (0, 11), (-1, 11), colors.HexColor("#ECFDF5")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.extend([t2, Spacer(1, 14), Paragraph("<b>Stage Outcomes</b>", styles["Heading2"])])
    for st in pkg["stage_outcomes"]:
        story.append(
            Paragraph(
                f"<b>{st['stage']}</b> ({st['agent']}) [{st['status'].upper()}]: {st['summary']}",
                styles["Normal"],
            )
        )
        story.append(Spacer(1, 4))

    if pkg["exception_flags"]:
        story.extend([Spacer(1, 10), Paragraph("<b>Exception Flags &amp; Decisions</b>", styles["Heading2"])])
        for fl in pkg["exception_flags"]:
            story.append(
                Paragraph(
                    f"<b>{fl['title']}</b> [{fl['status'].upper()}] — Rationale: {fl['rationale'] or 'N/A'} "
                    f"(By: {fl['decided_by'] or 'N/A'})",
                    styles["Normal"],
                )
            )
            story.append(Spacer(1, 4))

    pdf.build(story)
    _record_export(db, so, "pdf", file_name, actor)
    return buf.getvalue(), "application/pdf", file_name
