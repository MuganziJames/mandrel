"""Deterministic multi-span continuous RC beam detailing engine (EN 1992-1-1 & BS 8666)."""

from __future__ import annotations

import math

from app.core.bs8666 import (
    bar_weight_kg,
    compute_cutting_length,
    format_type_size,
    round_up_25mm,
)
from app.core.eurocode2 import (
    bond_and_anchorage,
    compute_material_properties,
    design_shear_links,
    effective_depth_mm,
    flexural_as_required,
    min_max_steel_area,
    select_bar_combination,
    tension_shift_mm,
)
from app.models.schemas import (
    AuditRecord,
    BeamMemberInput,
    DesignParameters,
    DetailedBar,
    MemberGeometry,
    MemberSpanGeom,
    MemberSupportGeom,
    StirrupZone,
)


def _split_long_bar(
    x_start: float,
    x_end: float,
    stock_length_mm: int,
    lap_length_mm: int,
    bob_allowance_mm: int = 0,
) -> list[tuple[float, float]]:
    """Split a straight bar run [x_start, x_end] into lapped segments <= stock_length_mm."""
    # Reserve 50 mm rounding margin so round_up_25mm never exceeds stock_length_mm
    safe_limit = stock_length_mm - 50
    total_len = (x_end - x_start) + bob_allowance_mm
    if total_len <= safe_limit:
        return [(x_start, x_end)]

    max_seg = safe_limit - bob_allowance_mm
    if max_seg <= lap_length_mm + 500:
        max_seg = max(safe_limit - 500, 2000)

    segments: list[tuple[float, float]] = []
    cur = x_start
    while cur < x_end:
        seg_end = min(x_end, cur + max_seg)
        segments.append((cur, seg_end))
        if seg_end >= x_end:
            break
        cur = seg_end - lap_length_mm
    return segments


def detail_beam_member(
    member: BeamMemberInput,
    params: DesignParameters,
    audit: list[AuditRecord],
    mark_counter_start: int = 1,
    nodes: dict[str, tuple[MemberSupportGeom, float, str]] | None = None,
) -> tuple[MemberGeometry, list[DetailedBar], list[StirrupZone], int]:
    """Detail a single multi-span continuous beam member per EN 1992-1-1 & BS 8666."""
    props = compute_material_properties(params.fck_mpa, params.fyk_mpa)
    spans = member.spans
    n_spans = len(spans)

    # 1. Build global X coordinates along the continuous beam
    supports_geom: list[MemberSupportGeom] = []
    span_x_ranges: list[tuple[float, float]] = []

    cursor_x = 0.0
    for idx, sp in enumerate(spans):
        if idx == 0:
            sup_w = sp.left_support_width_mm
            supports_geom.append(
                MemberSupportGeom(
                    label=f"C{idx + 1}",
                    x_start_mm=cursor_x,
                    x_end_mm=cursor_x + sup_w,
                    width_mm=sup_w,
                    depth_mm=max(sup_w, sp.width_mm + 50.0),
                    height_mm=params.storey_height_mm,
                )
            )
            cursor_x += sup_w

        sp_start = cursor_x
        sp_end = sp_start + sp.clear_span_mm
        span_x_ranges.append((sp_start, sp_end))
        cursor_x = sp_end

        # Right support of this span (shared with next span's left support if internal)
        right_w = sp.right_support_width_mm
        if idx + 1 < n_spans:
            right_w = max(right_w, spans[idx + 1].left_support_width_mm)
        supports_geom.append(
            MemberSupportGeom(
                label=f"C{idx + 2}",
                x_start_mm=cursor_x,
                x_end_mm=cursor_x + right_w,
                width_mm=right_w,
                depth_mm=max(right_w, sp.width_mm + 50.0),
                height_mm=params.storey_height_mm,
            )
        )
        cursor_x += right_w

    total_length_mm = cursor_x
    max_depth_mm = max(s.depth_mm for s in spans)
    nominal_width_mm = spans[0].width_mm

    bars: list[DetailedBar] = []
    stirrup_zones: list[StirrupZone] = []
    mark_num = mark_counter_start

    def next_mark() -> str:
        nonlocal mark_num
        m = f"{mark_num:02d}"
        mark_num += 1
        return m

    span_as_prov_bot: list[tuple[float, float]] = []  # (as_req, as_prov)
    support_as_req_top: list[float] = [0.0] * (n_spans + 1)
    support_as_prov_top: list[float] = [0.0] * (n_spans + 1)

    # 2. Detail bottom sagging reinforcement and shear links for each span
    top_bar_x_extents: list[tuple[float, float]] = []  # track top support coverage for hangers

    for idx, sp in enumerate(spans):
        sp_start, sp_end = span_x_ranges[idx]
        left_sup = supports_geom[idx]
        right_sup = supports_geom[idx + 1]

        # Estimate effective depth with median preferred diameter first
        est_dia = params.preferred_main_diameters[len(params.preferred_main_diameters) // 2]
        d_est = effective_depth_mm(sp.depth_mm, params.cover_mm, params.link_diameter_mm, est_dia)

        if sp.as_req_sagging_mm2 is not None and sp.as_req_sagging_mm2 > 0:
            as_req_bot = sp.as_req_sagging_mm2
            z_bot = 0.9 * d_est
        else:
            as_req_bot, z_bot, _ = flexural_as_required(
                sp.m_sagging_knm, sp.width_mm, d_est, props, member.member_name, f"Span {sp.span_id} Bottom", audit
            )

        as_min, as_max = min_max_steel_area(
            sp.width_mm, sp.depth_mm, d_est, props, params.fyk_mpa, member.member_name, f"Span {sp.span_id}", audit
        )

        dia_bot, n_bot, as_prov_bot, layers_bot = select_bar_combination(
            as_req_bot,
            as_min,
            as_max,
            sp.width_mm,
            params,
            member.member_name,
            f"Span {sp.span_id} Bottom",
            audit,
            min_bars=2,
        )
        span_as_prov_bot.append((round(as_req_bot, 1), as_prov_bot))

        l_bd_bot, l_0_bot, _ = bond_and_anchorage(
            dia_bot,
            props,
            is_top_bar=False,
            beam_depth_mm=sp.depth_mm,
            as_req_mm2=as_req_bot,
            as_prov_mm2=as_prov_bot,
            member=member.member_name,
            location=f"Span {sp.span_id} Bottom",
            audit=audit,
        )

        # Continuous bottom bars (at least 2 bars run into both supports)
        n_cont = min(2, n_bot) if n_bot >= 4 else n_bot
        n_curt = n_bot - n_cont

        # Extend continuous bottom bars into supports (stop cover_mm from outer face at end supports)
        x_b_start = (
            left_sup.x_start_mm + params.cover_mm
            if idx == 0
            else left_sup.x_start_mm + max(0.25 * left_sup.width_mm, 100.0)
        )
        x_b_end = (
            right_sup.x_end_mm - params.cover_mm
            if idx == n_spans - 1
            else right_sup.x_end_mm - max(0.25 * right_sup.width_mm, 100.0)
        )

        # Check if end support needs an L-bob (Shape 11) for anchorage
        needs_left_bob = idx == 0 and (left_sup.width_mm - params.cover_mm) < l_bd_bot
        needs_right_bob = idx == n_spans - 1 and (right_sup.width_mm - params.cover_mm) < l_bd_bot
        bob_leg = int(min(sp.depth_mm - 2 * params.cover_mm - 2 * params.link_diameter_mm, max(12 * dia_bot, 200)))

        segments = _split_long_bar(
            x_b_start,
            x_b_end,
            params.stock_length_mm,
            l_0_bot,
            bob_allowance_mm=(bob_leg if needs_left_bob else 0) + (bob_leg if needs_right_bob else 0),
        )
        for seg_idx, (sx, ex) in enumerate(segments):
            seg_len_a = int(round(ex - sx))
            use_left = needs_left_bob and seg_idx == 0
            use_right = needs_right_bob and seg_idx == len(segments) - 1

            if use_left and use_right:
                shape_code = "21"
                dims = {"A": bob_leg, "B": seg_len_a, "C": bob_leg}
            elif use_left or use_right:
                shape_code = "11"
                dims = {"A": seg_len_a, "B": bob_leg}
            else:
                shape_code = "00"
                dims = {"A": round_up_25mm(seg_len_a)}

            cut_len = compute_cutting_length(shape_code, dims, dia_bot)

            total_cnt = n_cont * member.quantity
            bars.append(
                DetailedBar(
                    bar_mark=next_mark(),
                    member_name=member.member_name,
                    location=f"Span {sp.span_id} Bottom Main" + (f" (Seg {seg_idx + 1})" if len(segments) > 1 else ""),
                    role="bottom_main",
                    type_size=format_type_size(dia_bot),
                    diameter_mm=dia_bot,
                    shape_code=shape_code,
                    dimensions_mm=dims,
                    cutting_length_mm=cut_len,
                    count_per_member=n_cont,
                    member_quantity=member.quantity,
                    total_count=total_cnt,
                    weight_kg=bar_weight_kg(dia_bot, cut_len, total_cnt),
                    x_start_mm=round(sx, 1),
                    x_end_mm=round(ex, 1),
                    y_layer=0,
                    lap_length_mm=l_0_bot if len(segments) > 1 else 0,
                    anchorage_length_mm=l_bd_bot,
                    span_index=idx,
                )
            )

        # Curtailed extra bottom bars (EN 1992-1-1 §9.2.1.3 shifted by a_l)
        if n_curt > 0:
            a_l = tension_shift_mm(z_bot, cot_theta=2.5)
            # Curtail at max(0.1 * clear_span - a_l, 0) from support face (conservatively extend by a_l)
            inset = max(0.0, 0.12 * sp.clear_span_mm - 0.5 * a_l)
            cx_start = sp_start + inset
            cx_end = sp_end - inset
            curt_segs = _split_long_bar(cx_start, cx_end, params.stock_length_mm, l_0_bot)
            for seg_idx, (sx, ex) in enumerate(curt_segs):
                seg_a = round_up_25mm(ex - sx)
                cut_len = compute_cutting_length("00", {"A": seg_a}, dia_bot)
                total_cnt = n_curt * member.quantity
                bars.append(
                    DetailedBar(
                        bar_mark=next_mark(),
                        member_name=member.member_name,
                        location=f"Span {sp.span_id} Bottom Curtailed",
                        role="bottom_curtailed",
                        type_size=format_type_size(dia_bot),
                        diameter_mm=dia_bot,
                        shape_code="00",
                        dimensions_mm={"A": cut_len},
                        cutting_length_mm=cut_len,
                        count_per_member=n_curt,
                        member_quantity=member.quantity,
                        total_count=total_cnt,
                        weight_kg=bar_weight_kg(dia_bot, cut_len, total_cnt),
                        x_start_mm=round(sx, 1),
                        x_end_mm=round(ex, 1),
                        y_layer=1 if layers_bot > 1 else 0,
                        lap_length_mm=l_0_bot if len(curt_segs) > 1 else 0,
                        anchorage_length_mm=l_bd_bot,
                        span_index=idx,
                    )
                )

        # 3. Shear links (3 zones: Left Support 25%, Mid-Span 50%, Right Support 25%)
        d_shear = effective_depth_mm(sp.depth_mm, params.cover_mm, params.link_diameter_mm, dia_bot)
        v_left = sp.v_ed_left_kn
        v_right = sp.v_ed_right_kn
        v_mid = 0.45 * max(v_left, v_right)

        z1_len = 0.25 * sp.clear_span_mm
        z2_len = 0.50 * sp.clear_span_mm
        z3_len = 0.25 * sp.clear_span_mm

        zone_specs = [
            ("Left Support", sp_start, sp_start + z1_len, v_left),
            ("Mid-Span", sp_start + z1_len, sp_start + z1_len + z2_len, v_mid),
            ("Right Support", sp_start + z1_len + z2_len, sp_end, v_right),
        ]

        total_span_links = 0
        for z_name, zx1, zx2, v_zone in zone_specs:
            spacing_mm, v_rd_s, _ = design_shear_links(
                v_zone,
                sp.width_mm,
                d_shear,
                params.link_diameter_mm,
                props,
                params.fyk_mpa,
                member.member_name,
                f"Span {sp.span_id} {z_name}",
                audit,
                legs=2,
            )
            z_count = max(1, int(math.ceil((zx2 - zx1) / spacing_mm)))
            total_span_links += z_count
            stirrup_zones.append(
                StirrupZone(
                    member_name=member.member_name,
                    span_id=sp.span_id,
                    zone_name=z_name,
                    x_start_mm=round(zx1, 1),
                    x_end_mm=round(zx2, 1),
                    diameter_mm=params.link_diameter_mm,
                    legs=2,
                    spacing_mm=spacing_mm,
                    count=z_count,
                    v_ed_kn=round(v_zone, 1),
                    v_rd_s_kn=v_rd_s,
                )
            )

        # BS 8666 Shape 51 closed link
        link_a = int(round(sp.width_mm - 2 * params.cover_mm - params.link_diameter_mm))
        link_b = int(round(sp.depth_mm - 2 * params.cover_mm - params.link_diameter_mm))
        link_dims = {"A": max(100, link_a), "B": max(100, link_b)}
        link_cut = compute_cutting_length("51", link_dims, params.link_diameter_mm)
        total_link_cnt = total_span_links * member.quantity
        bars.append(
            DetailedBar(
                bar_mark=next_mark(),
                member_name=member.member_name,
                location=f"Span {sp.span_id} Shear Links",
                role="link",
                type_size=format_type_size(params.link_diameter_mm),
                diameter_mm=params.link_diameter_mm,
                shape_code="51",
                dimensions_mm=link_dims,
                cutting_length_mm=link_cut,
                count_per_member=total_span_links,
                member_quantity=member.quantity,
                total_count=total_link_cnt,
                weight_kg=bar_weight_kg(params.link_diameter_mm, link_cut, total_link_cnt),
                x_start_mm=round(sp_start, 1),
                x_end_mm=round(sp_end, 1),
                y_layer=0,
                span_index=idx,
            )
        )

    # 4. Detail top hogging reinforcement over each support (0 .. n_spans)
    for sup_idx in range(n_spans + 1):
        sup = supports_geom[sup_idx]
        left_sp = spans[sup_idx - 1] if sup_idx > 0 else None
        right_sp = spans[sup_idx] if sup_idx < n_spans else None

        # Governing beam cross-section & hogging moment at this support
        gov_sp = left_sp if (left_sp and (not right_sp or left_sp.m_hogging_right_knm >= right_sp.m_hogging_left_knm)) else right_sp
        assert gov_sp is not None

        m_hog_left = left_sp.m_hogging_right_knm if left_sp else 0.0
        m_hog_right = right_sp.m_hogging_left_knm if right_sp else 0.0
        m_hog = max(m_hog_left, m_hog_right)

        direct_as_l = left_sp.as_req_hogging_right_mm2 if (left_sp and left_sp.as_req_hogging_right_mm2) else 0.0
        direct_as_r = right_sp.as_req_hogging_left_mm2 if (right_sp and right_sp.as_req_hogging_left_mm2) else 0.0
        direct_as = max(direct_as_l, direct_as_r)

        est_dia = params.preferred_main_diameters[len(params.preferred_main_diameters) // 2]
        d_top = effective_depth_mm(gov_sp.depth_mm, params.cover_mm, params.link_diameter_mm, est_dia)

        if direct_as > 0:
            as_req_top = direct_as
            z_top = 0.9 * d_top
        else:
            as_req_top, z_top, _ = flexural_as_required(
                m_hog, gov_sp.width_mm, d_top, props, member.member_name, f"Support {sup.label} Top", audit
            )

        as_min_top, as_max_top = min_max_steel_area(
            gov_sp.width_mm, gov_sp.depth_mm, d_top, props, params.fyk_mpa, member.member_name, f"Support {sup.label} Top", audit
        )

        # Even at nominal end supports with M_hog = 0, provide at least 2 top bars (A_s,min) per EC2 §9.2.1.2
        dia_top, n_top, as_prov_top, layers_top = select_bar_combination(
            as_req_top,
            as_min_top,
            as_max_top,
            gov_sp.width_mm,
            params,
            member.member_name,
            f"Support {sup.label} Top",
            audit,
            min_bars=2,
        )
        support_as_req_top[sup_idx] = round(as_req_top, 1)
        support_as_prov_top[sup_idx] = as_prov_top

        l_bd_top, l_0_top, _ = bond_and_anchorage(
            dia_top,
            props,
            is_top_bar=True,
            beam_depth_mm=gov_sp.depth_mm,
            as_req_mm2=as_req_top,
            as_prov_mm2=as_prov_top,
            member=member.member_name,
            location=f"Support {sup.label} Top",
            audit=audit,
        )
        a_l_top = tension_shift_mm(z_top, cot_theta=2.5)

        # Standard EC2 continuous beam top curtailment: extend 0.30*l_n into adjacent spans (min l_bd + a_l)
        if sup_idx == 0:
            tx_start = sup.x_start_mm + params.cover_mm
            ext_r = max(0.25 * right_sp.clear_span_mm, l_bd_top + 0.5 * a_l_top) if right_sp else 0.0
            tx_end = min(span_x_ranges[0][1] - 200.0, sup.x_end_mm + ext_r)
            shape_code = "11" if (sup.width_mm - params.cover_mm) < l_bd_top else "00"
        elif sup_idx == n_spans:
            ext_l = max(0.25 * left_sp.clear_span_mm, l_bd_top + 0.5 * a_l_top) if left_sp else 0.0
            tx_start = max(span_x_ranges[-1][0] + 200.0, sup.x_start_mm - ext_l)
            tx_end = sup.x_end_mm - params.cover_mm
            shape_code = "11" if (sup.width_mm - params.cover_mm) < l_bd_top else "00"
        else:
            assert left_sp is not None and right_sp is not None
            ext_l = max(0.30 * left_sp.clear_span_mm, l_bd_top)
            ext_r = max(0.30 * right_sp.clear_span_mm, l_bd_top)
            tx_start = max(span_x_ranges[sup_idx - 1][0] + 200.0, sup.x_start_mm - ext_l)
            tx_end = min(span_x_ranges[sup_idx][1] - 200.0, sup.x_end_mm + ext_r)
            shape_code = "00"

        top_bar_x_extents.append((tx_start, tx_end))

        bob_leg_top = int(min(gov_sp.depth_mm - 2 * params.cover_mm - 2 * params.link_diameter_mm, max(12 * dia_top, 250)))
        top_segs = _split_long_bar(
            tx_start,
            tx_end,
            params.stock_length_mm,
            l_0_top,
            bob_allowance_mm=(bob_leg_top if shape_code == "11" else 0),
        )
        for seg_idx, (sx, ex) in enumerate(top_segs):
            seg_a = int(round(ex - sx))
            if shape_code == "11" and ((sup_idx == 0 and seg_idx == 0) or (sup_idx == n_spans and seg_idx == len(top_segs) - 1)):
                dims = {"A": seg_a, "B": bob_leg_top}
                sc = "11"
            else:
                dims = {"A": round_up_25mm(seg_a)}
                sc = "00"
            cut_len = compute_cutting_length(sc, dims, dia_top)
            total_cnt = n_top * member.quantity
            bars.append(
                DetailedBar(
                    bar_mark=next_mark(),
                    member_name=member.member_name,
                    location=f"Support {sup.label} Top Hogging",
                    role="top_support",
                    type_size=format_type_size(dia_top),
                    diameter_mm=dia_top,
                    shape_code=sc,
                    dimensions_mm=dims,
                    cutting_length_mm=cut_len,
                    count_per_member=n_top,
                    member_quantity=member.quantity,
                    total_count=total_cnt,
                    weight_kg=bar_weight_kg(dia_top, cut_len, total_cnt),
                    x_start_mm=round(sx, 1),
                    x_end_mm=round(ex, 1),
                    y_layer=0 if layers_top == 1 else 1,
                    lap_length_mm=l_0_top if len(top_segs) > 1 else 0,
                    anchorage_length_mm=l_bd_top,
                    span_index=min(sup_idx, n_spans - 1),
                )
            )

    # 5. Top hanger bars in mid-span gaps between support hogging bars (to hold stirrups)
    hanger_dia = min(params.preferred_main_diameters)
    for idx in range(n_spans):
        left_top_end = top_bar_x_extents[idx][1]
        right_top_start = top_bar_x_extents[idx + 1][0]
        if right_top_start - left_top_end > 200.0:
            # Nominal 300 mm lap with top support bars (compression/hanger zone)
            hx_start = left_top_end - 300.0
            hx_end = right_top_start + 300.0
            h_segs = _split_long_bar(hx_start, hx_end, params.stock_length_mm, 300)
            for hsx, hex_ in h_segs:
                h_len = round_up_25mm(hex_ - hsx)
                cut_len = compute_cutting_length("00", {"A": h_len}, hanger_dia)
                total_cnt = 2 * member.quantity
                bars.append(
                    DetailedBar(
                        bar_mark=next_mark(),
                        member_name=member.member_name,
                        location=f"Span {spans[idx].span_id} Top Hangers",
                        role="top_hanger",
                        type_size=format_type_size(hanger_dia),
                        diameter_mm=hanger_dia,
                        shape_code="00",
                        dimensions_mm={"A": cut_len},
                        cutting_length_mm=cut_len,
                        count_per_member=2,
                        member_quantity=member.quantity,
                        total_count=total_cnt,
                        weight_kg=bar_weight_kg(hanger_dia, cut_len, total_cnt),
                        x_start_mm=round(hsx, 1),
                        x_end_mm=round(hex_, 1),
                        y_layer=0,
                        lap_length_mm=300,
                        span_index=idx,
                    )
                )

    # 6. Supporting RC Columns (Pillars) per EN 1992-1-1 §9.5.2 & §9.5.3
    # Use global column centres as stable keys independent of member ordering.
    place = member.placement
    if place:
        if member.quantity != 1:
            raise ValueError("Grid beams must have quantity 1. Place each repeat separately.")
        if nodes is None:
            nodes = {}
        for sup in supports_geom:
            offset = sup.x_start_mm + (sup.width_mm - supports_geom[0].width_mm) / 2
            x = place.x_mm + (offset if place.axis == "X" else 0)
            z = place.z_mm + (offset if place.axis == "Z" else 0)
            key = f"{round(x, 6):.12g},{place.y_mm},{round(z, 6):.12g}"
            sup.node_id = key
            sup.label = f"C({key})"
            if key in nodes:
                first, depth, axis = nodes[key]
                dims = (first.width_mm, first.depth_mm)
                if axis != place.axis:
                    dims = dims[::-1]
                if dims != (sup.width_mm, sup.depth_mm) or depth != max_depth_mm:
                    raise ValueError(f"{sup.label}: conflicting column sections or beam depths on "
                                     f"{first.owner} and {member.member_name}. Check the joint.")
                sup.owner = first.owner
            else:
                sup.owner = member.member_name
                nodes[key] = (sup, max_depth_mm, place.axis)

    if params.include_columns:
        col_link_dia = max(8, min(params.link_diameter_mm, 10))
        for sup in supports_geom:
            if sup.node_id and sup.owner != member.member_name:
                first = nodes[sup.node_id][0]
                for field in ("main_dia_mm", "main_count", "link_dia_mm", "link_spacing_mm",
                              "confinement_spacing_mm", "starter_lap_mm"):
                    setattr(sup, field, getattr(first, field))
                continue
            col_w = sup.width_mm
            col_d = sup.depth_mm
            col_h = params.storey_height_mm
            # Choose column main dia & bar count to satisfy EC2 §9.5.2 minimum reinforcement (>= 0.8% nominal)
            col_dia = 20 if max(col_w, col_d) >= 450 else 16
            col_count = 8 if max(col_w, col_d) >= 450 else 4
            _, l_0_col, _ = bond_and_anchorage(
                col_dia,
                props,
                is_top_bar=False,
                beam_depth_mm=col_h,
                as_req_mm2=1.0,
                as_prov_mm2=1.0,
                member=member.member_name,
                location=f"Column {sup.label} Starters",
                audit=audit,
            )
            # EC2 §9.5.3(3): s_cl,tmax = min(20*phi_min, min_dim, 400mm), tightened 0.6x in confinement zones
            s_max_col = min(20 * col_dia, min(col_w, col_d), 400.0)
            link_sp = int(max(100, (s_max_col // 25) * 25))
            conf_sp = int(max(75, ((0.6 * s_max_col) // 25) * 25))

            sup.main_dia_mm = col_dia
            sup.main_count = col_count
            sup.link_dia_mm = col_link_dia
            sup.link_spacing_mm = link_sp
            sup.confinement_spacing_mm = conf_sp
            sup.starter_lap_mm = l_0_col

            # Column vertical bars: full storey height + beam depth + starter lap into floor above
            vert_len = round_up_25mm(col_h + max_depth_mm + l_0_col)
            if place and vert_len > params.stock_length_mm:
                raise ValueError(f"{sup.label}: column vertical exceeds stock length.")
            if vert_len <= params.stock_length_mm:
                vert_cut = compute_cutting_length("00", {"A": vert_len}, col_dia)
                total_v = col_count * member.quantity
                bars.append(
                    DetailedBar(
                        bar_mark=next_mark(),
                        member_name=member.member_name,
                        location=f"Column {sup.label} Verticals + Starters",
                        role="column_vertical",
                        type_size=format_type_size(col_dia),
                        diameter_mm=col_dia,
                        shape_code="00",
                        dimensions_mm={"A": vert_cut},
                        cutting_length_mm=vert_cut,
                        count_per_member=col_count,
                        member_quantity=member.quantity,
                        total_count=total_v,
                        weight_kg=bar_weight_kg(col_dia, vert_cut, total_v),
                        x_start_mm=round(sup.x_start_mm, 1),
                        x_end_mm=round(sup.x_end_mm, 1),
                        y_layer=0,
                        lap_length_mm=l_0_col,
                        anchorage_length_mm=l_0_col,
                    )
                )

            # Column closed links (Shape 51): confinement zones (top & bottom 0.5m) + middle zone
            conf_zone = min(600.0, col_h * 0.2)
            mid_zone = max(0.0, col_h - 2.0 * conf_zone)
            n_col_links = int(math.ceil(2.0 * conf_zone / conf_sp) + math.ceil(mid_zone / link_sp)) + 2
            cl_a = int(max(100, round(col_w - 2 * params.cover_mm - col_link_dia)))
            cl_b = int(max(100, round(col_d - 2 * params.cover_mm - col_link_dia)))
            cl_dims = {"A": cl_a, "B": cl_b}
            cl_cut = compute_cutting_length("51", cl_dims, col_link_dia)
            total_cl = n_col_links * member.quantity
            bars.append(
                DetailedBar(
                    bar_mark=next_mark(),
                    member_name=member.member_name,
                    location=f"Column {sup.label} Links ({conf_sp}/{link_sp}c/c)",
                    role="column_link",
                    type_size=format_type_size(col_link_dia),
                    diameter_mm=col_link_dia,
                    shape_code="51",
                    dimensions_mm=cl_dims,
                    cutting_length_mm=cl_cut,
                    count_per_member=n_col_links,
                    member_quantity=member.quantity,
                    total_count=total_cl,
                    weight_kg=bar_weight_kg(col_link_dia, cl_cut, total_cl),
                    x_start_mm=round(sup.x_start_mm, 1),
                    x_end_mm=round(sup.x_end_mm, 1),
                    y_layer=0,
                )
            )

    # Assemble MemberGeometry for 2D CAD / SVG rendering
    spans_geom: list[MemberSpanGeom] = []
    for idx, sp in enumerate(spans):
        sx, ex = span_x_ranges[idx]
        spans_geom.append(
            MemberSpanGeom(
                span_id=sp.span_id,
                x_start_mm=round(sx, 1),
                x_end_mm=round(ex, 1),
                clear_span_mm=sp.clear_span_mm,
                width_mm=sp.width_mm,
                depth_mm=sp.depth_mm,
                as_req_bot_mm2=span_as_prov_bot[idx][0],
                as_prov_bot_mm2=span_as_prov_bot[idx][1],
                as_req_top_left_mm2=support_as_req_top[idx],
                as_prov_top_left_mm2=support_as_prov_top[idx],
                as_req_top_right_mm2=support_as_req_top[idx + 1],
                as_prov_top_right_mm2=support_as_prov_top[idx + 1],
            )
        )

    geom = MemberGeometry(
        placement=place,
        member_name=member.member_name,
        quantity=member.quantity,
        total_length_mm=round(total_length_mm, 1),
        max_depth_mm=max_depth_mm,
        width_mm=nominal_width_mm,
        supports=supports_geom,
        spans=spans_geom,
    )
    return geom, bars, stirrup_zones, mark_num
