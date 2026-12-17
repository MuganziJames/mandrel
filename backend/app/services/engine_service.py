"""Service layer orchestrating detailing, MILP optimization, persistence, and RFQ routing."""

from __future__ import annotations

from collections import Counter
import json
from sqlalchemy.exc import IntegrityError
from app.models.db import InventoryRun
import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.clash_detector import detect_clashes
from app.core.detailing import detail_beam_member
from app.core.optimizer import optimize_cutting_stock
from app.models.db import BeamRun, OffcutInventory, OptimizationRun, Project, RFQ, Supplier
from app.models.schemas import (
    AuditRecord,
    DetailedBar,
    MemberGeometry,
    OffcutCreateRequest,
    OffcutItemOut,
    OptimizationRequest,
    OptimizationResponse,
    ProjectRunSummary,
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

    nodes = {}
    lines = {}
    if any(m.placement for m in req.members):
        if not all(m.placement for m in req.members):
            raise ValueError("Place every beam on the grid or use schematic mode.")
        if len({m.member_name for m in req.members}) != len(req.members):
            raise ValueError("Grid beam names must be unique.")
    mark_counter = 1
    for member in req.members:
        geom, bars, zones, mark_counter = detail_beam_member(member, req.params, audit, mark_counter, nodes)
        p = member.placement
        if p:
            start, across = (p.x_mm, p.z_mm) if p.axis == "X" else (p.z_mm, p.x_mm)
            end = start + geom.supports[-1].x_start_mm + (
                geom.supports[-1].width_mm - geom.supports[0].width_mm
            ) / 2
            runs = lines.setdefault((p.axis, p.y_mm, across), [])
            for lo, hi, name in runs:
                if max(start, lo) < min(end, hi) - 1e-6:
                    raise ValueError(f"Grid beams {name} and {member.member_name} overlap.")
            runs.append((start, end, member.member_name))
        all_geom.append(geom)
        all_bars.extend(bars)
        all_zones.extend(zones)

    available_offcuts: list[dict] | None = None
    if req.use_offcut_inventory:
        q = db.query(OffcutInventory).filter(OffcutInventory.status == "AVAILABLE")
        if req.site_name and req.site_name != "ALL":
            q = q.filter(OffcutInventory.site_name == req.site_name)
        available_offcuts = [
            {
                "id": o.id,
                "diameter_mm": o.diameter_mm,
                "length_mm": o.length_mm,
                "quantity": o.quantity,
            }
            for o in q.all()
        ]

    patterns, metrics, offcuts_used, reusable_offcuts = optimize_cutting_stock(
        all_bars,
        stock_length_mm=req.params.stock_length_mm,
        steel_price_per_tonne=req.params.steel_price_per_tonne,
        currency=req.params.currency,
        fabrication_cost_per_tonne=req.params.fabrication_cost_per_tonne,
        vat_rate_pct=req.params.vat_rate_pct,
        available_offcuts=available_offcuts,
    )

    clashes = detect_clashes(all_geom, all_bars, req.params)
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
        offcuts_used=offcuts_used,
        reusable_offcuts=reusable_offcuts,
        waste_metrics=metrics,
        eurocode_audit=audit,
        clashes=clashes,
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
        status="SAVED",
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
            status="Preview only",
        )
        for s in suppliers
    ]

    return RFQResponse(
        rfq_id=rfq_id,
        run_id=payload.run_id,
        total_tonnage_tonnes=total_tonnes,
        tonnage_by_diameter_kg=tonnage_by_dia,
        routed_suppliers=previews,
        status="SAVED",
        created_at=datetime.now(timezone.utc).isoformat(),
    )


def load_run_input(run_id: str, db: Session) -> OptimizationRequest | None:
    """Load the original OptimizationRequest for a saved run_id."""
    opt_row = db.query(OptimizationRun).filter(OptimizationRun.id == run_id).first()
    if not opt_row:
        return None
    beam_row = db.query(BeamRun).filter(BeamRun.id == opt_row.beam_run_id).first()
    if not beam_row:
        return None
    return OptimizationRequest.model_validate_json(beam_row.input_payload_json)


def list_project_runs(db: Session, limit: int = 40) -> list[ProjectRunSummary]:
    """List recent saved optimization runs for the Projects Dashboard & Revision Comparison."""
    rows = (
        db.query(OptimizationRun, BeamRun, Project)
        .join(BeamRun, OptimizationRun.beam_run_id == BeamRun.id)
        .join(Project, BeamRun.project_id == Project.id)
        .order_by(OptimizationRun.created_at.desc())
        .limit(limit)
        .all()
    )
    summaries: list[ProjectRunSummary] = []
    for opt_row, _beam_row, proj in rows:
        try:
            res = OptimizationResponse.model_validate_json(opt_row.result_payload_json)
            wm = res.waste_metrics
            summaries.append(
                ProjectRunSummary(
                    run_id=opt_row.id,
                    project_name=proj.name,
                    location=proj.location,
                    design_code=proj.design_code,
                    stock_length_mm=proj.stock_length_mm,
                    currency=wm.currency,
                    required_tonnes=round(wm.total_required_weight_kg / 1000.0, 2),
                    purchased_tonnes=round(wm.total_optimized_purchased_kg / 1000.0, 2),
                    naive_waste_pct=wm.naive_waste_pct,
                    optimized_waste_pct=wm.optimized_waste_pct,
                    steel_saved_kg=wm.steel_saved_kg,
                    cost_saved=wm.cost_saved,
                    grand_total_cost=wm.grand_total_cost,
                    total_stock_bars_optimized=wm.total_stock_bars_optimized,
                    created_at=opt_row.created_at.isoformat(),
                )
            )
        except Exception:
            continue
    return summaries


def list_offcuts(db: Session) -> list[OffcutItemOut]:
    rows = db.query(OffcutInventory).filter(OffcutInventory.quantity > 0, OffcutInventory.status == "AVAILABLE").order_by(OffcutInventory.created_at.desc()).all()
    return [
        OffcutItemOut(
            id=r.id,
            site_name=r.site_name,
            diameter_mm=r.diameter_mm,
            length_mm=r.length_mm,
            quantity=r.quantity,
            source_run_id=r.source_run_id,
            status=r.status,
            created_at=r.created_at.isoformat(),
        )
        for r in rows
    ]


def add_offcut(payload: OffcutCreateRequest, db: Session) -> OffcutItemOut:
    oid = "OFF-" + uuid.uuid4().hex
    row = OffcutInventory(
        id=oid,
        site_name=payload.site_name,
        diameter_mm=payload.diameter_mm,
        length_mm=payload.length_mm,
        quantity=payload.quantity,
        status="AVAILABLE",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return OffcutItemOut(
        id=row.id,
        site_name=row.site_name,
        diameter_mm=row.diameter_mm,
        length_mm=row.length_mm,
        quantity=row.quantity,
        source_run_id=row.source_run_id,
        status=row.status,
        created_at=row.created_at.isoformat(),
    )


def inventory_action(run_id: str, action: str, site_name: str, db: Session) -> list[OffcutItemOut]:
    """Claim physical pieces atomically. A cut on a remainder is not another piece."""
    res = load_optimization_run(run_id, db)
    if not res:
        raise ValueError("Run not found")
    if action == "consume" and (not site_name.strip() or site_name == "ALL" or len(site_name) > 80):
        raise ValueError("Choose a specific site for the remaining stock")
    if action != "consume" and not res.offcuts_used:
        raise ValueError("No inventory pieces in this plan")
    if db.query(OffcutInventory).filter_by(source_run_id=run_id).first():
        raise ValueError("This run has already been harvested")

    # Net out intermediate lengths generated and then cut again within this run.
    balance = Counter()
    for cut in res.offcuts_used:
        balance[cut.offcut_id, cut.offcut_length_mm] += 1
        balance[cut.offcut_id, cut.remaining_mm] -= 1
    pieces = sum(n for n in balance.values() if n > 0)
    if action == "reserve" or not res.offcuts_used:
        try:
            db.add(InventoryRun(run_id=run_id, project=res.project_name, pieces=pieces,
                                status="RESERVED" if action == "reserve" else "CONSUMED"))
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise ValueError("This run is already reserved or consumed") from exc
    else:
        claim = db.query(InventoryRun).filter_by(run_id=run_id, status="RESERVED")
        changed = (claim.delete() if action == "release" else claim.update({"status": "CONSUMED"}))
        if changed != 1:
            raise ValueError("Reserve this plan first or check whether it was already consumed")

    pending = []
    for (oid, length), count in sorted(balance.items()):
        batch = db.query(OffcutInventory).filter_by(id=oid)
        if count > 0 and action == "reserve":
            updated = batch.filter(OffcutInventory.status == "AVAILABLE",
                                   OffcutInventory.length_mm == length,
                                   OffcutInventory.quantity >= count).update({
                                       "quantity": OffcutInventory.quantity - count})
            if updated != 1:
                raise ValueError("Stock changed. Recalculate before reserving.")
        elif count > 0 and action == "release":
            batch.update({"quantity": OffcutInventory.quantity + count, "status": "AVAILABLE"})
        elif count < 0 and length >= 1000 and action == "consume":
            source = batch.one()
            pending.append((source.site_name, source.diameter_mm, length, -count))
    if action == "consume":
        pending.extend((site_name, c.diameter_mm, c.length_mm, c.quantity) for c in res.reusable_offcuts)
    created = []
    for site, dia, length, qty in pending:
        row = OffcutInventory(id="OFF-" + uuid.uuid4().hex, site_name=site, diameter_mm=dia,
                              length_mm=length, quantity=qty, source_run_id=run_id, status="AVAILABLE")
        db.add(row)
        db.flush()
        created.append(OffcutItemOut(id=row.id, site_name=site, diameter_mm=dia, length_mm=length,
                                    quantity=qty, source_run_id=run_id, status=row.status,
                                    created_at=row.created_at.isoformat()))
    db.commit()
    return created


def delete_offcut(offcut_id: str, db: Session) -> bool:
    # Retain the row for any outstanding reservations and prior harvest receipts.
    removed = db.query(OffcutInventory).filter_by(id=offcut_id, status="AVAILABLE").filter(
        OffcutInventory.quantity > 0).update({"quantity": 0, "status": "REMOVED"})
    db.commit()
    return bool(removed)
