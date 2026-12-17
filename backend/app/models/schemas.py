"""Pydantic v2 request and response schemas for Mandrel."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field, model_validator


class BeamSpanInput(BaseModel):
    span_id: str = Field(..., min_length=1, max_length=32, description="Span identifier, e.g. S1")
    clear_span_mm: float = Field(..., gt=500, le=20000, description="Clear span between support faces (mm)")
    left_support_width_mm: float = Field(400.0, ge=150, le=2000, description="Left support width (mm)")
    right_support_width_mm: float = Field(400.0, ge=150, le=2000, description="Right support width (mm)")
    width_mm: float = Field(300.0, ge=150, le=2000, description="Beam web width b (mm)")
    depth_mm: float = Field(550.0, ge=200, le=2500, description="Beam overall depth h (mm)")
    m_sagging_knm: float = Field(0.0, ge=0, description="Design sagging moment M_Ed in span (kNm)")
    m_hogging_left_knm: float = Field(0.0, ge=0, description="Design hogging moment magnitude at left support (kNm)")
    m_hogging_right_knm: float = Field(0.0, ge=0, description="Design hogging moment magnitude at right support (kNm)")
    v_ed_left_kn: float = Field(0.0, ge=0, description="Design shear force V_Ed at left support (kN)")
    v_ed_right_kn: float = Field(0.0, ge=0, description="Design shear force V_Ed at right support (kN)")
    as_req_sagging_mm2: float | None = Field(
        None, ge=0, description="Optional direct required bottom steel area from ETABS/Prokon (mm^2)"
    )
    as_req_hogging_left_mm2: float | None = Field(
        None, ge=0, description="Optional direct required top steel area at left support (mm^2)"
    )
    as_req_hogging_right_mm2: float | None = Field(
        None, ge=0, description="Optional direct required top steel area at right support (mm^2)"
    )


class Placement(BaseModel):
    """Centre of the first column at beam soffit level, in millimetres."""
    x_mm: int = Field(ge=-1000000, le=1000000)
    y_mm: int = Field(ge=-1000000, le=1000000)
    z_mm: int = Field(ge=-1000000, le=1000000)
    axis: Literal["X", "Z"]


class BeamMemberInput(BaseModel):
    placement: Placement | None = None
    member_name: str = Field(..., min_length=1, max_length=48, description="Beam mark, e.g. B1")
    quantity: int = Field(1, ge=1, le=500, description="Number of identical beams on this floor")
    spans: list[BeamSpanInput] = Field(..., min_length=1, max_length=12)


class DesignParameters(BaseModel):
    fck_mpa: float = Field(30.0, ge=20.0, le=90.0, description="Concrete characteristic cylinder strength f_ck (MPa)")
    fyk_mpa: float = Field(500.0, ge=400.0, le=600.0, description="Steel characteristic yield strength f_yk (MPa)")
    cover_mm: float = Field(30.0, ge=15.0, le=75.0, description="Nominal concrete cover c_nom (mm)")
    max_aggregate_mm: float = Field(20.0, ge=10.0, le=40.0, description="Maximum aggregate size d_g (mm)")
    exposure_class: str = Field("XC3", description="Eurocode 2 exposure class")
    stock_length_mm: int = Field(12000, ge=6000, le=18000, description="Standard mill stock rebar length (mm)")
    preferred_main_diameters: list[int] = Field(
        default_factory=lambda: [12, 16, 20, 25],
        description="Allowed main bar diameters (mm)",
    )
    link_diameter_mm: int = Field(10, ge=8, le=16, description="Shear link diameter (mm)")
    storey_height_mm: float = Field(3200.0, ge=2200.0, le=7000.0, description="Floor-to-floor column height (mm)")
    include_columns: bool = Field(True, description="Detail supporting RC columns (pillars) with beams")
    currency: Literal["USD", "KES", "EUR"] = Field("USD", description="Display and costing currency")
    steel_price_per_tonne: float = Field(950.0, ge=50.0, le=500000.0, description="Reference rebar price per tonne in selected currency")
    fabrication_cost_per_tonne: float = Field(0.0, ge=0.0, le=200000.0, description="Optional cut-and-bend charge per tonne")
    vat_rate_pct: float = Field(0.0, ge=0.0, le=30.0, description="Optional VAT percentage (e.g. 16% in Kenya)")

    @model_validator(mode="after")
    def validate_diameters(self) -> "DesignParameters":
        valid = [d for d in sorted(set(self.preferred_main_diameters)) if d in (10, 12, 16, 20, 25, 32)]
        if not valid:
            raise ValueError("preferred_main_diameters must include at least one standard size (10,12,16,20,25,32)")
        self.preferred_main_diameters = valid
        return self


class OptimizationRequest(BaseModel):
    project_name: str = Field("Continuous Floor Beams", min_length=1, max_length=120)
    location: str = Field("Nairobi / Regional", max_length=120)
    design_code: str = Field("EN 1992-1-1:2004", max_length=64)
    use_offcut_inventory: bool = Field(False, description="Match available site offcuts before purchasing new stock bars")
    site_name: str = Field("Site A", max_length=80, description="Site filter for offcut inventory matching")
    params: DesignParameters = Field(default_factory=DesignParameters)
    members: list[BeamMemberInput] = Field(..., min_length=1, max_length=50)


class AuditRecord(BaseModel):
    clause: str
    title: str
    member: str
    location: str
    formula: str
    inputs: dict[str, Any]
    result: str
    limit: str
    status: Literal["PASS", "WARN", "FAIL"]


class DetailedBar(BaseModel):
    bar_mark: str
    member_name: str
    location: str
    role: Literal[
        "bottom_main",
        "bottom_curtailed",
        "top_support",
        "top_hanger",
        "link",
        "column_vertical",
        "column_link",
    ]
    type_size: str
    diameter_mm: int
    shape_code: str
    dimensions_mm: dict[str, int]
    cutting_length_mm: int
    count_per_member: int
    member_quantity: int
    total_count: int
    weight_kg: float
    x_start_mm: float
    x_end_mm: float
    y_layer: int = 0
    lap_length_mm: int = 0
    anchorage_length_mm: int = 0
    span_index: int = 0


class StirrupZone(BaseModel):
    member_name: str
    span_id: str
    zone_name: str
    x_start_mm: float
    x_end_mm: float
    diameter_mm: int
    legs: int
    spacing_mm: int
    count: int
    v_ed_kn: float
    v_rd_s_kn: float


class CuttingPattern(BaseModel):
    pattern_id: int
    diameter_mm: int
    stock_length_mm: int
    cuts_mm: list[int]
    cut_labels: list[str]
    repeat_count: int
    used_mm: int
    waste_mm: int
    waste_pct: float


class DiameterSummary(BaseModel):
    diameter_mm: int
    total_required_length_mm: int
    stock_bars_optimized: int
    stock_bars_naive: int
    optimized_weight_kg: float
    naive_weight_kg: float
    required_weight_kg: float
    optimized_waste_pct: float
    naive_waste_pct: float


class OffcutUsage(BaseModel):
    offcut_id: str
    diameter_mm: int
    offcut_length_mm: int
    cut_length_mm: int
    bar_label: str
    remaining_mm: int


class ReusableOffcutCandidate(BaseModel):
    diameter_mm: int
    length_mm: int
    quantity: int
    source_pattern_id: int


class WasteMetrics(BaseModel):
    total_required_weight_kg: float
    total_optimized_purchased_kg: float
    total_naive_purchased_kg: float
    optimized_waste_kg: float
    naive_waste_kg: float
    optimized_waste_pct: float
    naive_waste_pct: float
    # 4-metric honest steel accounting
    material_utilization_pct: float = 0.0
    reusable_offcuts_kg: float = 0.0
    reusable_offcuts_pct: float = 0.0
    true_scrap_kg: float = 0.0
    true_scrap_pct: float = 0.0
    steel_saved_kg: float
    cost_saved_usd: float
    currency: str = "USD"
    cost_saved: float = 0.0
    material_cost_total: float = 0.0
    fabrication_cost_total: float = 0.0
    vat_amount: float = 0.0
    grand_total_cost: float = 0.0
    offcuts_reused_count: int = 0
    offcuts_reused_kg: float = 0.0
    total_stock_bars_optimized: int
    total_stock_bars_naive: int
    by_diameter: list[DiameterSummary]


class MemberSupportGeom(BaseModel):
    node_id: str | None = None
    owner: str | None = None
    label: str
    x_start_mm: float
    x_end_mm: float
    width_mm: float
    depth_mm: float = 400.0
    height_mm: float = 3200.0
    main_dia_mm: int = 16
    main_count: int = 4
    link_dia_mm: int = 8
    link_spacing_mm: int = 200
    confinement_spacing_mm: int = 125
    starter_lap_mm: int = 700


class ClashWarning(BaseModel):
    id: str
    severity: Literal["CRITICAL", "WARNING", "REVIEW"]
    member: str
    location: str
    x_mm: float
    y_mm: float
    z_mm: float = 0.0
    issue: str
    recommendation: str


class MemberSpanGeom(BaseModel):
    span_id: str
    x_start_mm: float
    x_end_mm: float
    clear_span_mm: float
    width_mm: float
    depth_mm: float
    as_req_bot_mm2: float
    as_prov_bot_mm2: float
    as_req_top_left_mm2: float
    as_prov_top_left_mm2: float
    as_req_top_right_mm2: float
    as_prov_top_right_mm2: float


class MemberGeometry(BaseModel):
    placement: Placement | None = None
    member_name: str
    quantity: int
    total_length_mm: float
    max_depth_mm: float
    width_mm: float
    supports: list[MemberSupportGeom]
    spans: list[MemberSpanGeom]


class OptimizationResponse(BaseModel):
    run_id: str
    project_name: str
    design_code: str
    stock_length_mm: int
    members_geometry: list[MemberGeometry]
    bars: list[DetailedBar]
    stirrup_zones: list[StirrupZone]
    cutting_patterns: list[CuttingPattern]
    offcuts_used: list[OffcutUsage] = Field(default_factory=list)
    reusable_offcuts: list[ReusableOffcutCandidate] = Field(default_factory=list)
    waste_metrics: WasteMetrics
    eurocode_audit: list[AuditRecord]
    clashes: list[ClashWarning] = Field(default_factory=list)
    summary_passed: bool


class RFQCreateRequest(BaseModel):
    supplier_consent: bool = Field(strict=True)

    @model_validator(mode="after")
    def require_consent(self) -> "RFQCreateRequest":
        if not self.supplier_consent:
            raise ValueError("Explicit consent is required for this supplier request")
        return self

    run_id: str
    contact_name: str = Field(..., min_length=2, max_length=100)
    company_name: str = Field(..., min_length=2, max_length=120)
    contact_email: str = Field(..., min_length=5, max_length=120)
    contact_phone: str = Field("", max_length=40)
    site_location: str = Field(..., min_length=2, max_length=150)
    target_delivery_date: str = Field(..., min_length=4, max_length=32)
    require_cut_and_bend: bool = True
    require_bvbs_cnc: bool = False
    notes: str = Field("", max_length=500)


class SupplierQuotePreview(BaseModel):
    supplier_id: str
    company_name: str
    region: str
    supports_bvbs: bool
    estimated_lead_days: int
    status: str


class RFQResponse(BaseModel):
    rfq_id: str
    run_id: str
    total_tonnage_tonnes: float
    tonnage_by_diameter_kg: dict[str, float]
    routed_suppliers: list[SupplierQuotePreview]
    status: str
    created_at: str


class OffcutCreateRequest(BaseModel):
    site_name: str = Field("Site A", min_length=1, max_length=80)
    diameter_mm: int = Field(..., ge=8, le=32)
    length_mm: int = Field(..., ge=500, le=12000)
    quantity: int = Field(1, ge=1, le=1000)


class OffcutItemOut(BaseModel):
    id: str
    site_name: str
    diameter_mm: int
    length_mm: int
    quantity: int
    source_run_id: str | None = None
    status: str
    created_at: str


class ProjectRunSummary(BaseModel):
    run_id: str
    project_name: str
    location: str
    design_code: str
    stock_length_mm: int
    currency: str
    required_tonnes: float
    purchased_tonnes: float
    naive_waste_pct: float
    optimized_waste_pct: float
    steel_saved_kg: float
    cost_saved: float
    grand_total_cost: float
    total_stock_bars_optimized: int
    created_at: str
