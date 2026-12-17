"""FastAPI v1 routes for optimization, presets, CAD/PDF/BVBS exports, and supplier RFQ dispatch."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.generators.bvbs_builder import build_bvbs_bytes
from app.generators.dxf_builder import build_dxf_bytes
from app.generators.pdf_builder import build_bbs_excel, build_bbs_pdf, build_calc_sheet_pdf
from app.models.db import Supplier, get_db
from app.presets import PRESETS
from app.models.schemas import (
    OptimizationRequest,
    OptimizationResponse,
    RFQCreateRequest,
    RFQResponse,
)
from app.services.engine_service import create_rfq, load_optimization_run, run_optimization

router = APIRouter(prefix="/api/v1", tags=["mandrel"])


@router.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "mandrel-api", "solver": "scipy-highs-milp"}


@router.get("/presets")
def get_presets() -> list[dict]:
    return PRESETS


@router.post("/optimize", response_model=OptimizationResponse)
def optimize_beams(req: OptimizationRequest, db: Session = Depends(get_db)) -> OptimizationResponse:
    try:
        return run_optimization(req, db)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/runs/{run_id}", response_model=OptimizationResponse)
def get_run(run_id: str, db: Session = Depends(get_db)) -> OptimizationResponse:
    res = load_optimization_run(run_id, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    return res


@router.get("/export/{run_id}/dxf")
def export_dxf(run_id: str, db: Session = Depends(get_db)) -> Response:
    res = load_optimization_run(run_id, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    data = build_dxf_bytes(res)
    return Response(
        content=data,
        media_type="application/dxf",
        headers={"Content-Disposition": f'attachment; filename="mandrel_{run_id}.dxf"'},
    )


@router.get("/export/{run_id}/bbs-pdf")
def export_bbs_pdf(run_id: str, db: Session = Depends(get_db)) -> Response:
    res = load_optimization_run(run_id, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    data = build_bbs_pdf(res)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="mandrel_bbs_{run_id}.pdf"'},
    )


@router.get("/export/{run_id}/calc-pdf")
def export_calc_pdf(run_id: str, db: Session = Depends(get_db)) -> Response:
    res = load_optimization_run(run_id, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    data = build_calc_sheet_pdf(res)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="mandrel_ec2_calcs_{run_id}.pdf"'},
    )


@router.get("/export/{run_id}/bbs-xlsx")
def export_bbs_xlsx(run_id: str, db: Session = Depends(get_db)) -> Response:
    res = load_optimization_run(run_id, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    data = build_bbs_excel(res)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="mandrel_bbs_{run_id}.xlsx"'},
    )


@router.get("/export/{run_id}/bvbs")
def export_bvbs(run_id: str, db: Session = Depends(get_db)) -> Response:
    res = load_optimization_run(run_id, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    data = build_bvbs_bytes(res)
    return Response(
        content=data,
        media_type="text/plain; charset=ascii",
        headers={"Content-Disposition": f'attachment; filename="mandrel_cnc_{run_id}.abs"'},
    )


@router.post("/rfq", response_model=RFQResponse)
def submit_rfq(payload: RFQCreateRequest, db: Session = Depends(get_db)) -> RFQResponse:
    res = create_rfq(payload, db)
    if not res:
        raise HTTPException(status_code=404, detail="Optimization run not found")
    return res


@router.get("/suppliers")
def list_suppliers(db: Session = Depends(get_db)) -> list[dict]:
    rows = db.query(Supplier).all()
    return [
        {
            "id": s.id,
            "company_name": s.company_name,
            "regions_served": s.regions_served,
            "supports_bvbs": s.supports_bvbs,
            "estimated_lead_days": s.estimated_lead_days,
        }
        for s in rows
    ]
