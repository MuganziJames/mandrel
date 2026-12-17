"""Programmatic AutoCAD DXF drawing generator using ezdxf."""

from __future__ import annotations

import io
import ezdxf
from ezdxf.enums import TextEntityAlignment

from app.models.schemas import OptimizationResponse


def build_dxf_bytes(result: OptimizationResponse) -> bytes:
    """Generate a layered construction-ready DXF with multi-span elevations and cross-sections."""
    doc = ezdxf.new(dxfversion="R2010")
    msp = doc.modelspace()

    # Standard structural CAD layers
    layers = [
        ("CONCRETE", 7),      # White/Black
        ("SUPPORTS", 8),      # Gray
        ("REBAR_BOTTOM", 4),  # Cyan
        ("REBAR_TOP", 1),     # Red
        ("STIRRUPS", 3),      # Green
        ("DIMENSIONS", 2),    # Yellow
        ("TEXT", 7),          # White
    ]
    for name, color in layers:
        if name not in doc.layers:
            doc.layers.add(name, color=color)

    y_offset = 0.0
    cover = 35.0

    for geom in result.members_geometry:
        h = geom.max_depth_mm
        b = geom.width_mm
        total_len = geom.total_length_mm

        # Member title
        msp.add_text(
            f"BEAM {geom.member_name} (QTY: {geom.quantity}) - {result.design_code} | MANDREL",
            dxfattribs={"layer": "TEXT", "height": 140},
        ).set_placement((0, y_offset + h + 520), align=TextEntityAlignment.LEFT)

        # Concrete beam elevation outline
        msp.add_lwpolyline(
            [
                (0, y_offset),
                (total_len, y_offset),
                (total_len, y_offset + h),
                (0, y_offset + h),
                (0, y_offset),
            ],
            dxfattribs={"layer": "CONCRETE"},
        )

        # Support columns below soffit
        for sup in geom.supports:
            msp.add_lwpolyline(
                [
                    (sup.x_start_mm, y_offset - 500),
                    (sup.x_end_mm, y_offset - 500),
                    (sup.x_end_mm, y_offset),
                    (sup.x_start_mm, y_offset),
                    (sup.x_start_mm, y_offset - 500),
                ],
                dxfattribs={"layer": "SUPPORTS"},
            )
            msp.add_text(
                sup.label,
                dxfattribs={"layer": "TEXT", "height": 90},
            ).set_placement(((sup.x_start_mm + sup.x_end_mm) / 2.0, y_offset - 320), align=TextEntityAlignment.MIDDLE_CENTER)

        # Span labels & clear span dimensions
        for sp in geom.spans:
            mid_x = (sp.x_start_mm + sp.x_end_mm) / 2.0
            msp.add_line(
                (sp.x_start_mm, y_offset - 180),
                (sp.x_end_mm, y_offset - 180),
                dxfattribs={"layer": "DIMENSIONS"},
            )
            msp.add_text(
                f"{sp.span_id}: L={int(sp.clear_span_mm)}mm ({int(sp.width_mm)}x{int(sp.depth_mm)})",
                dxfattribs={"layer": "DIMENSIONS", "height": 85},
            ).set_placement((mid_x, y_offset - 130), align=TextEntityAlignment.BOTTOM_CENTER)

        # Stirrup zone ticks and callouts
        member_zones = [z for z in result.stirrup_zones if z.member_name == geom.member_name]
        for z in member_zones:
            x = z.x_start_mm + z.spacing_mm / 2.0
            while x < z.x_end_mm:
                msp.add_line(
                    (x, y_offset + cover),
                    (x, y_offset + h - cover),
                    dxfattribs={"layer": "STIRRUPS"},
                )
                x += z.spacing_mm
            z_mid = (z.x_start_mm + z.x_end_mm) / 2.0
            msp.add_text(
                f"H{z.diameter_mm}@{z.spacing_mm}",
                dxfattribs={"layer": "STIRRUPS", "height": 65},
            ).set_placement((z_mid, y_offset + h / 2.0), align=TextEntityAlignment.MIDDLE_CENTER)

        # Longitudinal beam bars
        member_bars = [
            bar
            for bar in result.bars
            if bar.member_name == geom.member_name
            and bar.role in ("bottom_main", "bottom_curtailed", "top_support", "top_hanger")
        ]
        for bar in member_bars:
            is_top = bar.role in ("top_support", "top_hanger")
            layer = "REBAR_TOP" if is_top else "REBAR_BOTTOM"
            if is_top:
                y_bar = y_offset + h - cover - (bar.y_layer * 45.0) - (15.0 if bar.role == "top_hanger" else 0.0)
                bob_dir = -1.0
            else:
                y_bar = y_offset + cover + (bar.y_layer * 45.0) + (20.0 if bar.role == "bottom_curtailed" else 0.0)
                bob_dir = 1.0

            pts = [(bar.x_start_mm, y_bar), (bar.x_end_mm, y_bar)]
            if bar.shape_code == "11":
                bob = min(bar.dimensions_mm.get("B", 200), h - 2 * cover)
                if bar.x_start_mm < 600:
                    pts.insert(0, (bar.x_start_mm, y_bar + bob_dir * bob))
                else:
                    pts.append((bar.x_end_mm, y_bar + bob_dir * bob))
            elif bar.shape_code == "21":
                bob = min(bar.dimensions_mm.get("A", 200), h - 2 * cover)
                pts.insert(0, (bar.x_start_mm, y_bar + bob_dir * bob))
                pts.append((bar.x_end_mm, y_bar + bob_dir * bob))

            msp.add_lwpolyline(pts, dxfattribs={"layer": layer})
            label_y = y_offset + h + 120 + (bar.y_layer * 90) if is_top else y_offset - 620 - (bar.y_layer * 90)
            msp.add_text(
                f"{bar.count_per_member}{bar.type_size}-{bar.bar_mark} (L={bar.cutting_length_mm})",
                dxfattribs={"layer": layer, "height": 70},
            ).set_placement(((bar.x_start_mm + bar.x_end_mm) / 2.0, label_y), align=TextEntityAlignment.MIDDLE_CENTER)

        # Typical cross-section to the right of the elevation
        sec_x = total_len + 900.0
        msp.add_lwpolyline(
            [
                (sec_x, y_offset),
                (sec_x + b, y_offset),
                (sec_x + b, y_offset + h),
                (sec_x, y_offset + h),
                (sec_x, y_offset),
            ],
            dxfattribs={"layer": "CONCRETE"},
        )
        # Closed link in cross-section
        msp.add_lwpolyline(
            [
                (sec_x + cover, y_offset + cover),
                (sec_x + b - cover, y_offset + cover),
                (sec_x + b - cover, y_offset + h - cover),
                (sec_x + cover, y_offset + h - cover),
                (sec_x + cover, y_offset + cover),
            ],
            dxfattribs={"layer": "STIRRUPS"},
        )
        msp.add_text(
            f"SEC {geom.member_name} ({int(b)}x{int(h)})",
            dxfattribs={"layer": "TEXT", "height": 75},
        ).set_placement((sec_x + b / 2.0, y_offset - 150), align=TextEntityAlignment.MIDDLE_CENTER)

        # Move down for next beam member
        y_offset -= (h + 1800.0)

    stream = io.StringIO()
    doc.write(stream)
    return stream.getvalue().encode("utf-8")
