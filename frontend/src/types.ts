export interface BeamSpanInput {
  span_id: string;
  clear_span_mm: number;
  left_support_width_mm: number;
  right_support_width_mm: number;
  width_mm: number;
  depth_mm: number;
  m_sagging_knm: number;
  m_hogging_left_knm: number;
  m_hogging_right_knm: number;
  v_ed_left_kn: number;
  v_ed_right_kn: number;
  as_req_sagging_mm2?: number | null;
  as_req_hogging_left_mm2?: number | null;
  as_req_hogging_right_mm2?: number | null;
}

export interface Placement {
  x_mm: number;
  y_mm: number;
  z_mm: number;
  axis: 'X' | 'Z';
}

export interface BeamMemberInput {
  placement?: Placement | null;
  member_name: string;
  quantity: number;
  spans: BeamSpanInput[];
}

export interface DesignParameters {
  fck_mpa: number;
  fyk_mpa: number;
  cover_mm: number;
  max_aggregate_mm: number;
  exposure_class: string;
  stock_length_mm: number;
  preferred_main_diameters: number[];
  link_diameter_mm: number;
  storey_height_mm?: number;
  include_columns?: boolean;
  currency: 'USD' | 'KES' | 'EUR';
  steel_price_per_tonne: number;
  fabrication_cost_per_tonne: number;
  vat_rate_pct: number;
}

export interface OptimizationRequest {
  project_name: string;
  location: string;
  design_code: string;
  use_offcut_inventory?: boolean;
  site_name?: string;
  params: DesignParameters;
  members: BeamMemberInput[];
}

export interface PresetItem {
  id: string;
  group: string;
  label: string;
  description: string;
  payload: OptimizationRequest;
}

export interface AuditRecord {
  clause: string;
  title: string;
  member: string;
  location: string;
  formula: string;
  inputs: Record<string, unknown>;
  result: string;
  limit: string;
  status: 'PASS' | 'WARN' | 'FAIL';
}

export interface DetailedBar {
  bar_mark: string;
  member_name: string;
  location: string;
  role:
    | 'bottom_main'
    | 'bottom_curtailed'
    | 'top_support'
    | 'top_hanger'
    | 'link'
    | 'column_vertical'
    | 'column_link';
  type_size: string;
  diameter_mm: number;
  shape_code: string;
  dimensions_mm: Record<string, number>;
  cutting_length_mm: number;
  count_per_member: number;
  member_quantity: number;
  total_count: number;
  weight_kg: number;
  x_start_mm: number;
  x_end_mm: number;
  y_layer: number;
  lap_length_mm: number;
  anchorage_length_mm: number;
  span_index: number;
}

export interface StirrupZone {
  member_name: string;
  span_id: string;
  zone_name: string;
  x_start_mm: number;
  x_end_mm: number;
  diameter_mm: number;
  legs: number;
  spacing_mm: number;
  count: number;
  v_ed_kn: number;
  v_rd_s_kn: number;
}

export interface CuttingPattern {
  pattern_id: number;
  diameter_mm: number;
  stock_length_mm: number;
  cuts_mm: number[];
  cut_labels: string[];
  repeat_count: number;
  used_mm: number;
  waste_mm: number;
  waste_pct: number;
}

export interface DiameterSummary {
  diameter_mm: number;
  total_required_length_mm: number;
  stock_bars_optimized: number;
  stock_bars_naive: number;
  optimized_weight_kg: number;
  naive_weight_kg: number;
  required_weight_kg: number;
  optimized_waste_pct: number;
  naive_waste_pct: number;
}

export interface OffcutUsage {
  offcut_id: string;
  diameter_mm: number;
  offcut_length_mm: number;
  cut_length_mm: number;
  bar_label: string;
  remaining_mm: number;
}

export interface ReusableOffcutCandidate {
  diameter_mm: number;
  length_mm: number;
  quantity: number;
  source_pattern_id: number;
}

export interface WasteMetrics {
  total_required_weight_kg: number;
  total_optimized_purchased_kg: number;
  total_naive_purchased_kg: number;
  optimized_waste_kg: number;
  naive_waste_kg: number;
  optimized_waste_pct: number;
  naive_waste_pct: number;
  material_utilization_pct: number;
  reusable_offcuts_kg: number;
  reusable_offcuts_pct: number;
  true_scrap_kg: number;
  true_scrap_pct: number;
  steel_saved_kg: number;
  cost_saved_usd: number;
  currency: string;
  cost_saved: number;
  material_cost_total: number;
  fabrication_cost_total: number;
  vat_amount: number;
  grand_total_cost: number;
  offcuts_reused_count: number;
  offcuts_reused_kg: number;
  total_stock_bars_optimized: number;
  total_stock_bars_naive: number;
  by_diameter: DiameterSummary[];
}

export interface MemberSupportGeom {
  node_id?: string | null;
  owner?: string | null;
  label: string;
  x_start_mm: number;
  x_end_mm: number;
  width_mm: number;
  depth_mm: number;
  height_mm: number;
  main_dia_mm: number;
  main_count: number;
  link_dia_mm: number;
  link_spacing_mm: number;
  confinement_spacing_mm: number;
  starter_lap_mm: number;
}

export interface ClashWarning {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'REVIEW';
  member: string;
  location: string;
  x_mm: number;
  y_mm: number;
  z_mm: number;
  issue: string;
  recommendation: string;
}

export interface MemberSpanGeom {
  span_id: string;
  x_start_mm: number;
  x_end_mm: number;
  clear_span_mm: number;
  width_mm: number;
  depth_mm: number;
  as_req_bot_mm2: number;
  as_prov_bot_mm2: number;
  as_req_top_left_mm2: number;
  as_prov_top_left_mm2: number;
  as_req_top_right_mm2: number;
  as_prov_top_right_mm2: number;
}

export interface MemberGeometry {
  placement?: Placement | null;
  member_name: string;
  quantity: number;
  total_length_mm: number;
  max_depth_mm: number;
  width_mm: number;
  supports: MemberSupportGeom[];
  spans: MemberSpanGeom[];
}

export interface OptimizationResponse {
  run_id: string;
  project_name: string;
  design_code: string;
  stock_length_mm: number;
  members_geometry: MemberGeometry[];
  bars: DetailedBar[];
  stirrup_zones: StirrupZone[];
  cutting_patterns: CuttingPattern[];
  offcuts_used: OffcutUsage[];
  reusable_offcuts: ReusableOffcutCandidate[];
  waste_metrics: WasteMetrics;
  eurocode_audit: AuditRecord[];
  clashes: ClashWarning[];
  summary_passed: boolean;
}

export interface RFQCreateRequest {
  supplier_consent: true;
  run_id: string;
  contact_name: string;
  company_name: string;
  contact_email: string;
  contact_phone: string;
  site_location: string;
  target_delivery_date: string;
  require_cut_and_bend: boolean;
  require_bvbs_cnc: boolean;
  notes: string;
}

export interface SupplierQuotePreview {
  supplier_id: string;
  company_name: string;
  region: string;
  supports_bvbs: boolean;
  estimated_lead_days: number;
  status: string;
}

export interface RFQResponse {
  rfq_id: string;
  run_id: string;
  total_tonnage_tonnes: number;
  tonnage_by_diameter_kg: Record<string, number>;
  routed_suppliers: SupplierQuotePreview[];
  status: string;
  created_at: string;
}


export interface OffcutItemOut {
  id: string;
  site_name: string;
  diameter_mm: number;
  length_mm: number;
  quantity: number;
  source_run_id: string | null;
  status: string;
  created_at: string;
}

export interface ProjectRunSummary {
  run_id: string;
  project_name: string;
  location: string;
  design_code: string;
  stock_length_mm: number;
  currency: string;
  required_tonnes: number;
  purchased_tonnes: number;
  naive_waste_pct: number;
  optimized_waste_pct: number;
  steel_saved_kg: number;
  cost_saved: number;
  grand_total_cost: number;
  total_stock_bars_optimized: number;
  created_at: string;
}
