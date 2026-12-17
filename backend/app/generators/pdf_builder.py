"""ReportLab PDF generators (BS 8666 Bar Bending Schedule + EC2 Calc Sheet) and Excel BBS exporter."""

from __future__ import annotations

import io
from datetime import datetime, timezone

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.schemas import OptimizationResponse

SLATE_DARK = colors.HexColor("#0F172A")
SLATE_MID = colors.HexColor("#334155")
SLATE_LIGHT = colors.HexColor("#F1F5F9")
AMBER = colors.HexColor("#D97706")
EMERALD = colors.HexColor("#059669")
RED = colors.HexColor("#DC2626")


def build_bbs_pdf(result: OptimizationResponse) -> bytes:
    """Generate BS 8666:2020 Bar Bending Schedule + 12m Site Cutting Plan PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"Mandrel BS 8666 Schedule - {result.project_name}",
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("MandrelTitle", parent=styles["Heading1"], fontSize=16, textColor=SLATE_DARK, spaceAfter=4)
    sub_style = ParagraphStyle("MandrelSub", parent=styles["Normal"], fontSize=9, textColor=SLATE_MID, spaceAfter=10)
    sec_style = ParagraphStyle("MandrelSec", parent=styles["Heading2"], fontSize=11, textColor=SLATE_DARK, spaceBefore=10, spaceAfter=4)

    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    wm = result.waste_metrics

    elements = [
        Paragraph(f"MANDREL — BS 8666:2020 Bar Bending Schedule & Site Cutting Plan", title_style),
        Paragraph(
            f"<b>Project:</b> {result.project_name} &nbsp;|&nbsp; <b>Code:</b> {result.design_code} &nbsp;|&nbsp; "
            f"<b>Stock Length:</b> {result.stock_length_mm} mm &nbsp;|&nbsp; <b>Run ID:</b> {result.run_id} &nbsp;|&nbsp; {now_str}",
            sub_style,
        ),
    ]

    # Executive optimization summary strip
    summary_data = [
        [
            "Net Required Steel",
            "Optimized Purchase",
            "Standard Waste (Naive)",
            "Mandrel MILP Waste",
            "Steel Saved",
            "Est. Cost Saved",
        ],
        [
            f"{wm.total_required_weight_kg:,.1f} kg",
            f"{wm.total_optimized_purchased_kg:,.1f} kg ({wm.total_stock_bars_optimized} bars)",
            f"{wm.naive_waste_pct:.2f}% ({wm.naive_waste_kg:,.1f} kg)",
            f"{wm.optimized_waste_pct:.2f}% ({wm.optimized_waste_kg:,.1f} kg)",
            f"{wm.steel_saved_kg:,.1f} kg",
            f"${wm.cost_saved_usd:,.2f}",
        ],
    ]
    sum_tbl = Table(summary_data, colWidths=[40 * mm, 52 * mm, 48 * mm, 48 * mm, 38 * mm, 40 * mm])
    sum_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), SLATE_DARK),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("BACKGROUND", (0, 1), (-1, 1), SLATE_LIGHT),
                ("TEXTCOLOR", (3, 1), (5, 1), EMERALD),
                ("FONTNAME", (3, 1), (5, 1), "Helvetica-Bold"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("BOX", (0, 0), (-1, -1), 0.75, SLATE_DARK),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(sum_tbl)
    elements.append(Spacer(1, 6))

    # BS 8666 Bar Bending Schedule Table
    elements.append(Paragraph("1. Bar Bending Schedule (BS 8666:2020)", sec_style))
    bbs_rows = [
        ["Member", "Mark", "Location", "Type & Size", "Mbrs", "No./Mbr", "Total No.", "Cut Len (mm)", "Shape", "Dims (mm)", "Weight (kg)"]
    ]
    for b in result.bars:
        dims_str = ", ".join(f"{k}={v}" for k, v in b.dimensions_mm.items())
        bbs_rows.append(
            [
                b.member_name,
                b.bar_mark,
                b.location,
                b.type_size,
                str(b.member_quantity),
                str(b.count_per_member),
                str(b.total_count),
                f"{b.cutting_length_mm:,}",
                b.shape_code,
                dims_str,
                f"{b.weight_kg:,.1f}",
            ]
        )

    bbs_tbl = Table(
        bbs_rows,
        colWidths=[18 * mm, 13 * mm, 50 * mm, 20 * mm, 13 * mm, 16 * mm, 18 * mm, 24 * mm, 14 * mm, 56 * mm, 24 * mm],
        repeatRows=1,
    )
    bbs_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), SLATE_DARK),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SLATE_LIGHT]),
                ("ALIGN", (4, 1), (-1, -1), "RIGHT"),
                ("ALIGN", (8, 1), (8, -1), "CENTER"),
                ("BOX", (0, 0), (-1, -1), 0.6, SLATE_MID),
                ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CBD5E1")),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
            ]
        )
    )
    elements.append(bbs_tbl)
    elements.append(Spacer(1, 8))

    # 12m Site Cutting Plan
    elements.append(Paragraph(f"2. Whole-Floor {result.stock_length_mm // 1000}m Site Cutting Plan (MILP Optimal)", sec_style))
    cut_rows = [["Pattern", "Dia", "Stock Qty", "Cut Sequence (mm [Mark])", "Used (mm)", "Scrap (mm)", "Scrap %"]]
    for p in result.cutting_patterns:
        seq = " + ".join(f"{c} [{lbl}]" for c, lbl in zip(p.cuts_mm, p.cut_labels))
        cut_rows.append(
            [
                f"P{p.pattern_id:02d}",
                f"H{p.diameter_mm}",
                str(p.repeat_count),
                Paragraph(seq, ParagraphStyle("CutSeq", fontSize=7.5, leading=9.5)),
                f"{p.used_mm:,}",
                f"{p.waste_mm:,}",
                f"{p.waste_pct:.1f}%",
            ]
        )

    cut_tbl = Table(
        cut_rows,
        colWidths=[18 * mm, 16 * mm, 20 * mm, 150 * mm, 22 * mm, 22 * mm, 18 * mm],
        repeatRows=1,
    )
    cut_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), SLATE_DARK),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SLATE_LIGHT]),
                ("ALIGN", (0, 0), (2, -1), "CENTER"),
                ("ALIGN", (4, 1), (-1, -1), "RIGHT"),
                ("BOX", (0, 0), (-1, -1), 0.6, SLATE_MID),
                ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CBD5E1")),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
            ]
        )
    )
    elements.append(cut_tbl)

    doc.build(elements)
    return buf.getvalue()


def build_calc_sheet_pdf(result: OptimizationResponse) -> bytes:
    """Generate clause-by-clause Eurocode 2 (EN 1992-1-1) Engineering Calculation Sheet PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"Mandrel Eurocode 2 Calculation Sheet - {result.project_name}",
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("CalcTitle", parent=styles["Heading1"], fontSize=15, textColor=SLATE_DARK, spaceAfter=4)
    sub_style = ParagraphStyle("CalcSub", parent=styles["Normal"], fontSize=9, textColor=SLATE_MID, spaceAfter=10)
    cell_style = ParagraphStyle("Cell", fontSize=7.4, leading=9.2)

    elements = [
        Paragraph("MANDREL — Eurocode 2 (EN 1992-1-1:2004) Deterministic Calculation Audit Sheet", title_style),
        Paragraph(
            f"<b>Project:</b> {result.project_name} &nbsp;|&nbsp; <b>Run ID:</b> {result.run_id} &nbsp;|&nbsp; "
            f"<b>Overall Status:</b> {'ALL CHECKS PASSED' if result.summary_passed else 'REVIEW WARNINGS/FAILURES'}",
            sub_style,
        ),
    ]

    rows = [["Clause", "Check", "Member / Loc", "Formula", "Result", "Limit", "Status"]]
    for rec in result.eurocode_audit:
        rows.append(
            [
                Paragraph(rec.clause, cell_style),
                Paragraph(rec.title, cell_style),
                Paragraph(f"{rec.member} / {rec.location}", cell_style),
                Paragraph(rec.formula, cell_style),
                Paragraph(rec.result, cell_style),
                Paragraph(rec.limit, cell_style),
                rec.status,
            ]
        )

    tbl = Table(
        rows,
        colWidths=[32 * mm, 34 * mm, 36 * mm, 64 * mm, 44 * mm, 40 * mm, 16 * mm],
        repeatRows=1,
    )
    style_cmds = [
        ("BACKGROUND", (0, 0), (-1, 0), SLATE_DARK),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SLATE_LIGHT]),
        ("ALIGN", (6, 1), (6, -1), "CENTER"),
        ("FONTNAME", (6, 1), (6, -1), "Helvetica-Bold"),
        ("BOX", (0, 0), (-1, -1), 0.6, SLATE_MID),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CBD5E1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
    ]
    for i, rec in enumerate(result.eurocode_audit, start=1):
        c = EMERALD if rec.status == "PASS" else (AMBER if rec.status == "WARN" else RED)
        style_cmds.append(("TEXTCOLOR", (6, i), (6, i), c))

    tbl.setStyle(TableStyle(style_cmds))
    elements.append(tbl)
    doc.build(elements)
    return buf.getvalue()


def build_bbs_excel(result: OptimizationResponse) -> bytes:
    """Generate BS 8666 Bar Bending Schedule & Cutting Plan Excel (.xlsx) workbook."""
    wb = Workbook()
    ws = wb.active
    ws.title = "BS 8666 Schedule"

    header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)

    headers = [
        "Member",
        "Bar Mark",
        "Location",
        "Type & Size",
        "Dia (mm)",
        "No. Mbrs",
        "No. Each",
        "Total No.",
        "Cutting Len (mm)",
        "Shape Code",
        "A (mm)",
        "B (mm)",
        "C (mm)",
        "Weight (kg)",
    ]
    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    for b in result.bars:
        ws.append(
            [
                b.member_name,
                b.bar_mark,
                b.location,
                b.type_size,
                b.diameter_mm,
                b.member_quantity,
                b.count_per_member,
                b.total_count,
                b.cutting_length_mm,
                b.shape_code,
                b.dimensions_mm.get("A", ""),
                b.dimensions_mm.get("B", ""),
                b.dimensions_mm.get("C", ""),
                b.weight_kg,
            ]
        )

    # Sheet 2: Cutting Plan
    ws2 = wb.create_sheet("12m Cutting Plan")
    cut_headers = ["Pattern ID", "Diameter (mm)", "Stock Length (mm)", "Stock Qty", "Cuts (mm)", "Used (mm)", "Scrap (mm)", "Scrap %"]
    ws2.append(cut_headers)
    for col_idx in range(1, len(cut_headers) + 1):
        cell = ws2.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font

    for p in result.cutting_patterns:
        ws2.append(
            [
                f"P{p.pattern_id:02d}",
                p.diameter_mm,
                p.stock_length_mm,
                p.repeat_count,
                " + ".join(str(c) for c in p.cuts_mm),
                p.used_mm,
                p.waste_mm,
                p.waste_pct,
            ]
        )

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
