"""Deterministic Eurocode 2 (EN 1992-1-1:2004) beam design and detailing rules with audit trace.

Every engineering check returns both numerical results and structured AuditRecord entries
citing the exact EN 1992-1-1 clause, formula, inputs, result, and PASS/WARN/FAIL status.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from app.core.bs8666 import bar_area_mm2
from app.models.schemas import AuditRecord, DesignParameters

# Partial factors and coefficients (EN 1992-1-1:2004 + UK NA aligned with BS 8666)
GAMMA_C = 1.5
GAMMA_S = 1.15
ALPHA_CC = 0.85
ALPHA_CT = 1.0
K_BAL = 0.167  # Singly reinforced limit for x/d <= 0.45 (fck <= 50 MPa)


@dataclass(frozen=True)
class ConcreteProperties:
    fck_mpa: float
    fcd_mpa: float
    fctm_mpa: float
    fctk_005_mpa: float
    fctd_mpa: float
    fyd_mpa: float


def compute_material_properties(fck_mpa: float, fyk_mpa: float) -> ConcreteProperties:
    """EN 1992-1-1 Table 3.1 & §3.1.6 / §3.2.7 material design strengths."""
    fcd = ALPHA_CC * fck_mpa / GAMMA_C
    if fck_mpa <= 50.0:
        fctm = 0.30 * (fck_mpa ** (2.0 / 3.0))
    else:
        fctm = 2.12 * math.log(1.0 + (fck_mpa + 8.0) / 10.0)
    fctk_005 = 0.7 * fctm
    fctd = ALPHA_CT * fctk_005 / GAMMA_C
    fyd = fyk_mpa / GAMMA_S
    return ConcreteProperties(
        fck_mpa=fck_mpa,
        fcd_mpa=fcd,
        fctm_mpa=fctm,
        fctk_005_mpa=fctk_005,
        fctd_mpa=fctd,
        fyd_mpa=fyd,
    )


def effective_depth_mm(
    depth_mm: float,
    cover_mm: float,
    link_dia_mm: int,
    main_dia_mm: int,
    layer_offset_mm: float = 0.0,
) -> float:
    """Effective depth d = h - c_nom - phi_link - phi_main/2 - layer_offset."""
    return depth_mm - cover_mm - link_dia_mm - 0.5 * main_dia_mm - layer_offset_mm


def flexural_as_required(
    m_ed_knm: float,
    b_mm: float,
    d_mm: float,
    props: ConcreteProperties,
    member: str,
    location: str,
    audit: list[AuditRecord],
) -> tuple[float, float, float]:
    """Compute required tension reinforcement A_s,req (mm^2), lever arm z (mm), and K factor.

    Per EN 1992-1-1 §3.1.7 & §6.1 (rectangular stress block, alpha_cc = 0.85).
    Returns (as_req_mm2, z_mm, k_val).
    """
    if m_ed_knm <= 0.0:
        z_default = 0.95 * d_mm
        return 0.0, z_default, 0.0

    m_nmm = m_ed_knm * 1e6
    k_val = m_nmm / (b_mm * (d_mm ** 2) * props.fck_mpa)

    if k_val <= K_BAL:
        z_ratio = min(0.95, 0.5 + math.sqrt(max(0.0, 0.25 - k_val / 1.134)))
        z_mm = z_ratio * d_mm
        as_req = m_nmm / (props.fyd_mpa * z_mm)
        status = "PASS"
        limit_str = f"K <= K_bal ({K_BAL:.3f}) [Singly reinforced]"
    else:
        # Doubly reinforced fallback
        z_mm = 0.82 * d_mm
        d2 = max(40.0, 0.1 * d_mm)
        m_bal = K_BAL * props.fck_mpa * b_mm * (d_mm ** 2)
        as2 = (m_nmm - m_bal) / (props.fyd_mpa * (d_mm - d2))
        as_req = (m_bal / (props.fyd_mpa * z_mm)) + as2
        status = "WARN"
        limit_str = f"K > K_bal ({K_BAL:.3f}) [Compression steel required: {as2:.0f} mm2]"

    audit.append(
        AuditRecord(
            clause="EN 1992-1-1 §6.1 / §3.1.7",
            title="Flexural Reinforcement Design",
            member=member,
            location=location,
            formula="K = M_Ed / (b*d^2*f_ck); z = d*(0.5 + sqrt(0.25 - K/1.134)); A_s = M_Ed / (f_yd*z)",
            inputs={
                "M_Ed_kNm": round(m_ed_knm, 2),
                "b_mm": b_mm,
                "d_mm": round(d_mm, 1),
                "f_ck_MPa": props.fck_mpa,
                "f_yd_MPa": round(props.fyd_mpa, 2),
            },
            result=f"K = {k_val:.4f}, z = {z_mm:.1f} mm, A_s,req = {as_req:.1f} mm²",
            limit=limit_str,
            status=status,
        )
    )
    return as_req, z_mm, k_val


def min_max_steel_area(
    b_mm: float,
    h_mm: float,
    d_mm: float,
    props: ConcreteProperties,
    fyk_mpa: float,
    member: str,
    location: str,
    audit: list[AuditRecord],
) -> tuple[float, float]:
    """EN 1992-1-1 §9.2.1.1(1) & (3): A_s,min and A_s,max."""
    as_min = max(0.26 * (props.fctm_mpa / fyk_mpa) * b_mm * d_mm, 0.0013 * b_mm * d_mm)
    as_max = 0.04 * b_mm * h_mm

    audit.append(
        AuditRecord(
            clause="EN 1992-1-1 §9.2.1.1",
            title="Minimum & Maximum Longitudinal Steel Area",
            member=member,
            location=location,
            formula="A_s,min = max(0.26*(f_ctm/f_yk)*b*d, 0.0013*b*d); A_s,max = 0.04*b*h",
            inputs={
                "b_mm": b_mm,
                "h_mm": h_mm,
                "d_mm": round(d_mm, 1),
                "f_ctm_MPa": round(props.fctm_mpa, 2),
                "f_yk_MPa": fyk_mpa,
            },
            result=f"A_s,min = {as_min:.1f} mm², A_s,max = {as_max:.1f} mm²",
            limit="A_s,min <= A_s,prov <= A_s,max",
            status="PASS",
        )
    )
    return as_min, as_max


def min_clear_bar_spacing_mm(diameter_mm: int, max_aggregate_mm: float) -> float:
    """EN 1992-1-1 §8.2(2): s_min = max(k1*phi, d_g + k2, 20 mm) with k1=1, k2=5mm."""
    return max(float(diameter_mm), max_aggregate_mm + 5.0, 20.0)


def max_bars_per_layer(
    b_mm: float,
    cover_mm: float,
    link_dia_mm: int,
    main_dia_mm: int,
    max_aggregate_mm: float,
) -> tuple[int, float]:
    """Compute maximum number of bars that fit in a single horizontal layer per EN 1992-1-1 §8.2(2).
    Returns (max_bars, s_min_mm).
    """
    s_min = min_clear_bar_spacing_mm(main_dia_mm, max_aggregate_mm)
    usable_width = b_mm - 2.0 * cover_mm - 2.0 * link_dia_mm
    if usable_width < main_dia_mm:
        return 0, s_min
    n_max = int(math.floor((usable_width + s_min) / (main_dia_mm + s_min)))
    return max(n_max, 0), s_min


def bond_and_anchorage(
    diameter_mm: int,
    props: ConcreteProperties,
    is_top_bar: bool,
    beam_depth_mm: float,
    as_req_mm2: float,
    as_prov_mm2: float,
    member: str,
    location: str,
    audit: list[AuditRecord],
    alpha_1: float = 1.0,
    alpha_6: float = 1.5,
) -> tuple[int, int, float]:
    """EN 1992-1-1 §8.4.2–§8.4.4 & §8.7.3: Design bond stress f_bd, anchorage l_bd, and lap length l_0.

    Returns (l_bd_mm, l_0_mm, f_bd_mpa).
    """
    # §8.4.2(2): Top bars in beams deeper than 250 mm are in 'poor' bond zone (eta_1 = 0.7)
    eta_1 = 0.7 if (is_top_bar and beam_depth_mm > 250.0) else 1.0
    eta_2 = 1.0 if diameter_mm <= 32 else (132.0 - diameter_mm) / 100.0
    f_bd = 2.25 * eta_1 * eta_2 * props.fctd_mpa

    # Steel stress ratio (capped at 1.0, floored at 0.5 for conservative detailing)
    ratio = min(1.0, max(0.5, as_req_mm2 / as_prov_mm2)) if as_prov_mm2 > 0 else 1.0
    sigma_sd = props.fyd_mpa * ratio

    # §8.4.3(2): Basic required anchorage length
    l_b_rqd = (diameter_mm / 4.0) * (sigma_sd / f_bd)

    # §8.4.4(1): Design anchorage length (alpha_2..5 = 1.0 conservatively)
    l_b_min = max(0.3 * l_b_rqd, 10.0 * diameter_mm, 100.0)
    l_bd = max(alpha_1 * l_b_rqd, l_b_min)

    # §8.7.3(1): Design lap length (full-strength l_b_rqd with alpha_6)
    l_b_rqd_full = (diameter_mm / 4.0) * (props.fyd_mpa / f_bd)
    l_0_min = max(0.3 * alpha_6 * l_b_rqd_full, 15.0 * diameter_mm, 200.0)
    l_0 = max(alpha_1 * alpha_6 * l_b_rqd_full, l_0_min)

    l_bd_rounded = int(math.ceil(l_bd / 25.0) * 25)
    l_0_rounded = int(math.ceil(l_0 / 25.0) * 25)

    audit.append(
        AuditRecord(
            clause="EN 1992-1-1 §8.4.4 & §8.7.3",
            title="Anchorage & Lap Lengths",
            member=member,
            location=location,
            formula="f_bd = 2.25*eta1*eta2*f_ctd; l_b,rqd = (phi/4)*(sigma_sd/f_bd); l_0 = alpha6*l_b,rqd",
            inputs={
                "phi_mm": diameter_mm,
                "eta_1": eta_1,
                "f_ctd_MPa": round(props.fctd_mpa, 3),
                "f_bd_MPa": round(f_bd, 3),
                "alpha_6": alpha_6,
            },
            result=f"l_bd = {l_bd_rounded} mm, l_0 = {l_0_rounded} mm",
            limit=f"l_b,min = {l_b_min:.0f} mm, l_0,min = {l_0_min:.0f} mm",
            status="PASS",
        )
    )
    return l_bd_rounded, l_0_rounded, f_bd


def tension_shift_mm(z_mm: float, cot_theta: float = 2.5) -> float:
    """EN 1992-1-1 §9.2.1.3(2): Tension shift a_l = 0.5 * z * cot(theta) for vertical links."""
    return 0.5 * z_mm * cot_theta


def design_shear_links(
    v_ed_kn: float,
    b_w_mm: float,
    d_mm: float,
    link_dia_mm: int,
    props: ConcreteProperties,
    fyk_mpa: float,
    member: str,
    location: str,
    audit: list[AuditRecord],
    legs: int = 2,
) -> tuple[int, float, float]:
    """EN 1992-1-1 §6.2.3 & §9.2.2: Shear link spacing design (variable strut inclination).

    Returns (spacing_mm, v_rd_s_kn, cot_theta).
    """
    z_mm = 0.9 * d_mm
    v_ed_n = v_ed_kn * 1000.0
    nu_1 = 0.6 * (1.0 - props.fck_mpa / 250.0)
    alpha_cw = 1.0

    # Check concrete strut crushing V_Rd,max at cot(theta) = 2.5 first, then steepen strut if needed
    cot_theta = 2.5
    v_rd_max_25 = alpha_cw * b_w_mm * z_mm * nu_1 * props.fcd_mpa / (cot_theta + 1.0 / cot_theta)
    v_rd_max_10 = alpha_cw * b_w_mm * z_mm * nu_1 * props.fcd_mpa / 2.0  # theta = 45 deg

    status = "PASS"
    if v_ed_n > v_rd_max_10:
        cot_theta = 1.0
        status = "FAIL"
    elif v_ed_n > v_rd_max_25:
        # Solve sin(2*theta) = 2*V_Ed / (alpha_cw * b_w * z * nu_1 * f_cd)
        ratio = min(1.0, (2.0 * v_ed_n) / (alpha_cw * b_w_mm * z_mm * nu_1 * props.fcd_mpa))
        theta_rad = 0.5 * math.asin(ratio)
        cot_theta = max(1.0, min(2.5, 1.0 / math.tan(theta_rad)))

    # Required A_sw / s (mm^2/mm)
    asw_per_s_req = v_ed_n / (z_mm * props.fyd_mpa * cot_theta) if v_ed_n > 0 else 0.0

    # §9.2.2(5): Minimum shear reinforcement ratio
    rho_w_min = (0.08 * math.sqrt(props.fck_mpa)) / fyk_mpa
    asw_per_s_min = rho_w_min * b_w_mm
    asw_per_s = max(asw_per_s_req, asw_per_s_min)

    asw = legs * bar_area_mm2(link_dia_mm)
    s_calc = asw / asw_per_s

    # §9.2.2(6): Maximum longitudinal spacing s_l,max = 0.75*d (capped at 300 mm practical)
    s_max = min(0.75 * d_mm, 300.0)
    s_target = min(s_calc, s_max)

    # Round down to practical site spacing (75, 100, 125, 150, 175, 200, 225, 250, 300 mm)
    standard_spacings = [75, 100, 125, 150, 175, 200, 225, 250, 300]
    spacing_mm = 75
    for sp in standard_spacings:
        if sp <= s_target:
            spacing_mm = sp
        else:
            break

    v_rd_s_kn = (asw / spacing_mm) * z_mm * props.fyd_mpa * cot_theta / 1000.0
    if v_rd_s_kn + 1e-6 < v_ed_kn:
        status = "FAIL"

    audit.append(
        AuditRecord(
            clause="EN 1992-1-1 §6.2.3 & §9.2.2",
            title="Shear Link Design",
            member=member,
            location=location,
            formula="V_Rd,s = (A_sw/s)*z*f_ywd*cot(theta); s_max = min(0.75*d, 300mm)",
            inputs={
                "V_Ed_kN": round(v_ed_kn, 1),
                "b_w_mm": b_w_mm,
                "z_mm": round(z_mm, 1),
                "cot_theta": round(cot_theta, 2),
                "link_dia_mm": link_dia_mm,
                "legs": legs,
            },
            result=f"H{link_dia_mm}@{spacing_mm}c/c ({legs}L) -> V_Rd,s = {v_rd_s_kn:.1f} kN",
            limit=f"V_Ed = {v_ed_kn:.1f} kN <= V_Rd,s; V_Rd,max(45°) = {v_rd_max_10/1000:.1f} kN",
            status=status,
        )
    )
    return spacing_mm, round(v_rd_s_kn, 1), cot_theta


def select_bar_combination(
    as_req_mm2: float,
    as_min_mm2: float,
    as_max_mm2: float,
    b_mm: float,
    params: DesignParameters,
    member: str,
    location: str,
    audit: list[AuditRecord],
    min_bars: int = 2,
) -> tuple[int, int, float, int]:
    """Select optimal (diameter_mm, count, as_provided_mm2, layers) that satisfies:
      - A_s,prov >= max(A_s,req, A_s,min)
      - A_s,prov <= A_s,max
      - EN 1992-1-1 §8.2(2) minimum clear bar spacing (up to 2 layers if needed)
      - Minimizes excess steel area while preferring single-layer arrangements.
    """
    target_as = max(as_req_mm2, as_min_mm2)
    best: tuple[float, int, int, float, int] | None = None  # (score, dia, count, as_prov, layers)

    for dia in params.preferred_main_diameters:
        area_1 = bar_area_mm2(dia)
        n_bars = max(min_bars, int(math.ceil(target_as / area_1)))
        as_prov = n_bars * area_1
        if as_prov > as_max_mm2:
            continue

        n_max_layer, _ = max_bars_per_layer(
            b_mm, params.cover_mm, params.link_diameter_mm, dia, params.max_aggregate_mm
        )
        if n_max_layer < 2:
            continue

        if n_bars <= n_max_layer:
            layers = 1
        elif n_bars <= 2 * n_max_layer:
            layers = 2
        else:
            continue

        # Score: minimize excess area, slight penalty for 2nd layer so single-layer wins when close
        excess = as_prov - target_as
        layer_penalty = 0.0 if layers == 1 else 150.0
        score = excess + layer_penalty
        if best is None or score < best[0]:
            best = (score, dia, n_bars, as_prov, layers)

    if best is None:
        # Fallback to largest allowed diameter
        dia = max(params.preferred_main_diameters)
        area_1 = bar_area_mm2(dia)
        n_bars = max(min_bars, int(math.ceil(target_as / area_1)))
        as_prov = n_bars * area_1
        n_max_layer, s_min = max_bars_per_layer(
            b_mm, params.cover_mm, params.link_diameter_mm, dia, params.max_aggregate_mm
        )
        layers = 1 if n_bars <= max(1, n_max_layer) else 2
        status = "FAIL" if as_prov > as_max_mm2 else "WARN"
    else:
        _, dia, n_bars, as_prov, layers = best
        n_max_layer, s_min = max_bars_per_layer(
            b_mm, params.cover_mm, params.link_diameter_mm, dia, params.max_aggregate_mm
        )
        status = "PASS"

    audit.append(
        AuditRecord(
            clause="EN 1992-1-1 §8.2(2) & §9.2.1.1",
            title="Bar Selection & Clear Spacing Check",
            member=member,
            location=location,
            formula="s_min = max(phi, d_g + 5mm, 20mm); A_s,prov = n * pi * phi^2 / 4",
            inputs={
                "target_As_mm2": round(target_as, 1),
                "b_mm": b_mm,
                "s_min_mm": s_min,
                "max_bars_per_layer": n_max_layer,
            },
            result=f"{n_bars}H{dia} ({layers} layer{'s' if layers > 1 else ''}) -> A_s,prov = {as_prov:.1f} mm²",
            limit=f"{target_as:.1f} <= A_s,prov <= {as_max_mm2:.1f} mm²",
            status=status,
        )
    )
    return dia, n_bars, round(as_prov, 1), layers
