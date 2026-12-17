"""BS 8666:2020 Bar Bending Schedule shape codes, bend deductions, and steel mass."""

from __future__ import annotations

import math

STEEL_DENSITY_KG_PER_M3 = 7850.0


def bar_area_mm2(diameter_mm: int) -> float:
    """Cross-sectional area of a single circular bar in mm^2."""
    return math.pi * (diameter_mm ** 2) / 4.0


def unit_weight_kg_per_m(diameter_mm: int) -> float:
    """Standard nominal mass per meter (kg/m) per BS 4449 / BS 8666."""
    return (bar_area_mm2(diameter_mm) * 1e-6) * STEEL_DENSITY_KG_PER_M3


def bar_weight_kg(diameter_mm: int, cutting_length_mm: int, count: int = 1) -> float:
    """Total weight in kg for `count` bars of given diameter and cutting length."""
    return round(unit_weight_kg_per_m(diameter_mm) * (cutting_length_mm / 1000.0) * count, 2)


def min_mandrel_radius_mm(diameter_mm: int) -> float:
    """Minimum internal bend radius r per EN 1992-1-1 Table 8.1N / BS 8666.
    phi <= 16mm -> mandrel dia 4*phi (r = 2*phi)
    phi > 16mm  -> mandrel dia 7*phi (r = 3.5*phi)
    """
    return 2.0 * diameter_mm if diameter_mm <= 16 else 3.5 * diameter_mm


def round_up_25mm(length_mm: float) -> int:
    """Round cutting length up to nearest 25 mm per BS 8666 Table 3."""
    return int(math.ceil(length_mm / 25.0) * 25)


def compute_cutting_length(shape_code: str, dims: dict[str, int], diameter_mm: int) -> int:
    """Compute BS 8666:2020 cutting length in mm (rounded up to nearest 25 mm).

    Supported shape codes:
      - '00': Straight bar (A)
      - '11': L-bar with single 90-degree bend (A, B)
      - '21': U-bar with two 90-degree bends (A, B, C)
      - '51': Closed rectangular link/stirrup (A, B)
    """
    r = min_mandrel_radius_mm(diameter_mm)
    d = float(diameter_mm)

    if shape_code == "00":
        raw = float(dims["A"])
    elif shape_code == "11":
        raw = float(dims["A"]) + float(dims["B"]) - 0.5 * r - d
    elif shape_code == "21":
        raw = float(dims["A"]) + float(dims["B"]) + float(dims["C"]) - r - 2.0 * d
    elif shape_code == "51":
        # BS 8666:2020 Shape 51: 2*(A + B) + 12*d (minimum bob/hook allowance)
        raw = 2.0 * (float(dims["A"]) + float(dims["B"])) + 12.0 * d
    else:
        raise ValueError(f"Unsupported BS 8666 shape code: {shape_code}")

    return round_up_25mm(max(raw, 100.0))


def format_type_size(diameter_mm: int, grade: str = "H") -> str:
    """Format BS 8666 bar type and size string (e.g. 'H16' for B500B high-yield)."""
    return f"{grade}{diameter_mm}"
