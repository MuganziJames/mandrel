"""BVBS (.abs) CNC cut-and-bend rebar machine export generator."""

from __future__ import annotations

from app.core.bs8666 import min_mandrel_radius_mm
from app.models.schemas import DetailedBar, OptimizationResponse


def _bvbs_checksum(line: str) -> int:
    """Compute standard BVBS 2.0 line checksum: 96 - (sum(ord(ch)) % 32)."""
    return 96 - (sum(ord(ch) for ch in line) % 32)


def _geometry_block(bar: DetailedBar) -> str:
    """Build BVBS geometry segment block (@Gl...@w...) for BS 8666 shapes 00, 11, 21, 51."""
    dims = bar.dimensions_mm
    if bar.shape_code == "00":
        return f"Gl{bar.cutting_length_mm}@w0@"
    if bar.shape_code == "11":
        a = dims.get("A", bar.cutting_length_mm)
        b = dims.get("B", 200)
        return f"Gl{a}@w90@l{b}@w0@"
    if bar.shape_code == "21":
        a = dims.get("A", 200)
        b = dims.get("B", bar.cutting_length_mm - 400)
        c = dims.get("C", 200)
        return f"Gl{a}@w90@l{b}@w90@l{c}@w0@"
    if bar.shape_code == "51":
        a = dims.get("A", 250)
        b = dims.get("B", 450)
        hook = max(10 * bar.diameter_mm, 100)
        return f"Gl{hook}@w135@l{a}@w90@l{b}@w90@l{a}@w90@l{b}@w135@l{hook}@w0@"
    return f"Gl{bar.cutting_length_mm}@w0@"


def build_bvbs_bytes(result: OptimizationResponse) -> bytes:
    """Generate machine-ready BVBS ASCII (.abs) file for automated rebar shear/bend lines."""
    lines: list[str] = []
    project_clean = result.project_name.replace("@", "_").strip()[:30]

    for bar in result.bars:
        mandrel_dia = int(2 * min_mandrel_radius_mm(bar.diameter_mm))
        geom = _geometry_block(bar)
        # Standard BVBS 2D rebar record
        body = (
            f"BF2D@Hj{project_clean}@r{bar.member_name}@p{bar.bar_mark}"
            f"@l{bar.cutting_length_mm}@n{bar.total_count}@e{bar.weight_kg:.2f}"
            f"@d{bar.diameter_mm}@gB500B@s{mandrel_dia}@v0@{geom}C"
        )
        chk = _bvbs_checksum(body)
        lines.append(f"{body}{chk}@")

    return ("\r\n".join(lines) + "\r\n").encode("ascii", errors="replace")
