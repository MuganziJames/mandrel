"""3D Beam-Column Joint Reinforcement Clash & Constructability Detector."""

from __future__ import annotations

from app.core.bs8666 import bar_area_mm2
from app.core.eurocode2 import min_clear_bar_spacing_mm
from app.models.schemas import ClashWarning, DesignParameters, DetailedBar, MemberGeometry


def detect_clashes(
    members_geom: list[MemberGeometry],
    bars: list[DetailedBar],
    params: DesignParameters,
) -> list[ClashWarning]:
    """Inspect beam-column joints and bar layouts in 3D space for intersections, congestion, and cover issues."""
    warnings: list[ClashWarning] = []
    counter = 1

    for geom in members_geom:
        m_bars = [b for b in bars if b.member_name == geom.member_name]
        b_beam = geom.width_mm
        h_beam = geom.max_depth_mm

        for sup in geom.supports:
            cx = (sup.x_start_mm + sup.x_end_mm) / 2.0
            col_d = sup.depth_mm
            col_w = sup.width_mm

            # Bars passing through or anchoring in this column joint
            joint_beam_bars = [
                b
                for b in m_bars
                if b.role in ("bottom_main", "top_support")
                and b.x_start_mm <= sup.x_end_mm
                and b.x_end_mm >= sup.x_start_mm
            ]

            # 1. Check Z-alignment intersection between outer beam bars and column corner vertical bars
            # Column corner bars sit at z = +/- (col_d/2 - cover - col_link_dia - col_main_dia/2)
            col_z = col_d / 2.0 - params.cover_mm - sup.link_dia_mm - sup.main_dia_mm / 2.0
            # Beam outer bars sit at z = +/- (b_beam/2 - cover - beam_link_dia - beam_dia/2)
            for jb in joint_beam_bars:
                beam_z = b_beam / 2.0 - params.cover_mm - params.link_diameter_mm - jb.diameter_mm / 2.0
                clearance_z = abs(col_z - beam_z) - (sup.main_dia_mm + jb.diameter_mm) / 2.0
                if clearance_z < 0:
                    y_pos = h_beam - params.cover_mm if jb.role == "top_support" else params.cover_mm
                    warnings.append(
                        ClashWarning(
                            id=f"CL-{counter:02d}",
                            severity="CRITICAL",
                            member=geom.member_name,
                            location=f"{geom.member_name}–{sup.label} ({'Top' if jb.role == 'top_support' else 'Bottom'})",
                            x_mm=round(cx, 1),
                            y_mm=round(y_pos, 1),
                            z_mm=round(beam_z, 1),
                            issue=f"Beam {jb.type_size}-{jb.bar_mark} outer bars align with {sup.label} H{sup.main_dia_mm} corner verticals (overlap {abs(clearance_z):.0f} mm).",
                            recommendation="Crank beam outer bars inward by 1 bar diameter inside the column cage or widen column depth by >= 50 mm.",
                        )
                    )
                    counter += 1
                    break  # One joint-alignment alert per support is clear and actionable

            # 2. Check beam-column joint congestion (total longitudinal steel ratio in joint cross-section)
            top_bars = [b for b in joint_beam_bars if b.role == "top_support"]
            total_top_bars = sum(b.count_per_member for b in top_bars)
            max_top_dia = max((b.diameter_mm for b in top_bars), default=16)
            s_min = min_clear_bar_spacing_mm(max_top_dia, params.max_aggregate_mm)
            usable_w = b_beam - 2.0 * params.cover_mm - 2.0 * params.link_diameter_mm
            if total_top_bars >= 2:
                clear_sp = (usable_w - total_top_bars * max_top_dia) / (total_top_bars - 1)
                if clear_sp < s_min and all(b.y_layer == 0 for b in top_bars):
                    warnings.append(
                        ClashWarning(
                            id=f"CL-{counter:02d}",
                            severity="WARNING",
                            member=geom.member_name,
                            location=f"{geom.member_name}–{sup.label} Joint Core",
                            x_mm=round(cx, 1),
                            y_mm=round(h_beam - params.cover_mm, 1),
                            z_mm=0.0,
                            issue=f"Congested top layer at {sup.label}: {total_top_bars} bars leave {clear_sp:.0f} mm clear (< s_min = {s_min:.0f} mm).",
                            recommendation="Split top hogging reinforcement into 2 layers with 25 mm spacer bars or step up to larger bar diameter.",
                        )
                    )
                    counter += 1

            # 3. Check end-support anchorage hook fit inside column width
            for jb in joint_beam_bars:
                if jb.shape_code in ("11", "21") and col_w < 250:
                    warnings.append(
                        ClashWarning(
                            id=f"CL-{counter:02d}",
                            severity="REVIEW",
                            member=geom.member_name,
                            location=f"{geom.member_name}–{sup.label} Anchorage",
                            x_mm=round(cx, 1),
                            y_mm=round(h_beam / 2.0, 1),
                            z_mm=0.0,
                            issue=f"Narrow support {sup.label} ({col_w:.0f} mm) for bent anchorage of {jb.type_size}-{jb.bar_mark} (l_bd = {jb.anchorage_length_mm} mm).",
                            recommendation="Verify mandrel bend radius inside column ties or add U-bar / headed anchor.",
                        )
                    )
                    counter += 1
                    break

            # 4. Check column vertical steel ratio sanity (>= 0.4% per EC2 §9.5.2)
            col_as = sup.main_count * bar_area_mm2(sup.main_dia_mm)
            col_ac = col_w * col_d
            if col_ac > 0 and (col_as / col_ac) < 0.004:
                warnings.append(
                    ClashWarning(
                        id=f"CL-{counter:02d}",
                        severity="REVIEW",
                        member=geom.member_name,
                        location=f"Column {sup.label}",
                        x_mm=round(cx, 1),
                        y_mm=-sup.height_mm / 2.0,
                        z_mm=0.0,
                        issue=f"Column {sup.label} vertical ratio {(col_as / col_ac) * 100:.2f}% is below 0.4% nominal minimum.",
                        recommendation="Increase column verticals to 8 bars or step up bar diameter.",
                    )
                )
                counter += 1

    return warnings
