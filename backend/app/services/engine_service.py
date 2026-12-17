"""Service layer orchestrating detailing, MILP optimization, persistence, and RFQ routing."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.detailing import detail_beam_member
from app.core.optimizer import optimize_cutting_stock
from app.models.db import BeamRun, OptimizationRun, Project, RFQ, Supplier
from app.models.schemas import (
    AuditRecord,
    DetailedBar,
    MemberGeometry,
    OptimizationRequest,
    OptimizationResponse,
    RFQCreateRequest,
    RFQResponse,
    StirrupZone,
    SupplierQuotePreview,
)


def run_optimization(req: OptimizationRequest, db: Session) -> OptimizationResponse:
    """Execute deterministic Eurocode 2 detailing + whole-floor HiGHS MILP cutting optimization."""
    audit: list[AuditRecord] = []
    all_geom: list[MemberGeometry] = []
    all_bars: list[DetailedBar] = []
    all_zones: list[StirrupZone] = []

    mark_counter = 1
    for member in req.members:
        geom, bars, zones, mark_counter = detail_beam_member(member, req.params, audit, mark_counter)
        all_geom.append(geom)
        all_bars.extend(bars)
        all_zones.extend(zones)

    patterns, metrics = optimize_cutting_stock(
        all_bars,
        stock_length_mm=req.params.stock_length_mm,
        steel_price_per_tonne=req.params.steel_price_per_tonne,
    )

    summary_passed = all(rec.status != "FAIL" for rec in audit)
    run_id = str(uuid.uuid4())[:12]

    response = OptimizationResponse(
        run_id=run_id,
        project_name=req.project_name,
        design_code=req.design_code,
        stock_length_mm=req.params.stock_length_mm,
        members_geometry=all_geom,
        bars=all_bars,
        stirrup_zones=all_zones,
        cutting_patterns=patterns,
        waste_metrics=metrics,
        eurocode_audit=audit,
        summary_passed=summary_passed,
    )

    # Persist run to DB
    proj = Project(
        name=req.project_name,
        location=req.location,
        design_code=req.design_code,
        stock_length_mm=req.params.stock_length_mm,
    )
    db.add(proj)
    db.flush()

    beam_run = BeamRun(project_id=proj.id, input_payload_json=req.model_dump_json())
    db.add(beam_run)
    db.flush()

    opt_run = OptimizationRun(
        id=run_id,
        beam_run_id=beam_run.id,
        result_payload_json=response.model_dump_json(),
        waste_pct=metrics.optimized_waste_pct,
        naive_waste_pct=metrics.naive_waste_pct,
        steel_saved_kg=metrics.steel_saved_kg,
    )
    db.add(opt_run)
    db.commit()

    return response


def load_optimization_run(run_id: str, db: Session) -> OptimizationResponse | None:
    """Load a persisted OptimizationResponse by run_id."""
    row = db.query(OptimizationRun).filter(OptimizationRun.id == run_id).first()
    if not row:
        return None
    return OptimizationResponse.model_validate_json(row.result_payload_json)


def create_rfq(payload: RFQCreateRequest, db: Session) -> RFQResponse | None:
    """Create and route a Cut-and-Bend steel quote request to partnered suppliers."""
    opt = load_optimization_run(payload.run_id, db)
    if opt is None:
        return None

    tonnage_by_dia: dict[str, float] = {}
    for d in opt.waste_metrics.by_diameter:
        tonnage_by_dia[f"H{d.diameter_mm}"] = round(d.optimized_weight_kg, 1)

    total_tonnes = round(opt.waste_metrics.total_optimized_purchased_kg / 1000.0, 3)

    suppliers_q = db.query(Supplier)
    if payload.require_bvbs_cnc:
        suppliers_q = suppliers_q.filter(Supplier.supports_bvbs.is_(True))
    suppliers = suppliers_q.all()

    rfq_id = f"RFQ-{str(uuid.uuid4())[:8].upper()}"
    rfq_row = RFQ(
        id=rfq_id,
        optimization_run_id=payload.run_id,
        contact_name=payload.contact_name,
        company_name=payload.company_name,
        contact_email=payload.contact_email,
        contact_phone=payload.contact_phone,
        site_location=payload.site_location,
        target_delivery_date=payload.target_delivery_date,
        require_cut_and_bend=payload.require_cut_and_bend,
        require_bvbs_cnc=payload.require_bvbs_cnc,
        total_tonnage_tonnes=total_tonnes,
        tonnage_by_dia_json=json.dumps(tonnage_by_dia),
        status="ROUTED",
        notes=payload.notes,
    )
    db.add(rfq_row)
    db.commit()

    previews = [
        SupplierQuotePreview(
            supplier_id=s.id,
            company_name=s.company_name,
            region=s.regions_served,
            supports_bvbs=s.supports_bvbs,
            estimated_lead_days=s.estimated_lead_days,
            status="QUEUED: supplier notification not yet connected",
        )
        for s in suppliers
    ]

    return RFQResponse(
        rfq_id=rfq_id,
        run_id=payload.run_id,
        total_tonnage_tonnes=total_tonnes,
        tonnage_by_diameter_kg=tonnage_by_dia,
        routed_suppliers=previews,
        status="ROUTED",
        created_at=datetime.now(timezone.utc).isoformat(),
    )
