"""Grouped demo scenarios. Member forces are generated from simple continuous-beam
coefficients (UDL, ULS w in kN/m) so every preset is physically plausible."""

from __future__ import annotations


def _member(name: str, qty: int, spans_mm: list[int], b: int, h: int, w: float, sup: int):
    n = len(spans_mm)
    spans = []
    for i, L in enumerate(spans_mm):
        l = L / 1000.0
        wl2 = w * l * l
        first, last = i == 0, i == n - 1
        hog_l = 0.04 * wl2 if first else 0.105 * wl2
        hog_r = 0.04 * wl2 if last else 0.105 * wl2
        if n == 1:
            hog_l = hog_r = 0.0
        sag = (0.09 if (first or last) else 0.065) * wl2 if n > 1 else 0.125 * wl2
        spans.append(
            {
                "span_id": f"S{i + 1}",
                "clear_span_mm": L,
                "left_support_width_mm": sup,
                "right_support_width_mm": sup,
                "width_mm": b,
                "depth_mm": h,
                "m_sagging_knm": round(sag),
                "m_hogging_left_knm": round(hog_l),
                "m_hogging_right_knm": round(hog_r),
                "v_ed_left_kn": round((0.4 if first else 0.55) * w * l),
                "v_ed_right_kn": round((0.4 if last else 0.6) * w * l),
            }
        )
    return {"member_name": name, "quantity": qty, "spans": spans}


def _preset(group, pid, label, desc, project, loc, members, fck=30, cover=30, dias=None,
            link=10, price=950, stock=12000, exposure="XC3"):
    return {
        "id": pid,
        "group": group,
        "label": label,
        "description": desc,
        "payload": {
            "project_name": project,
            "location": loc,
            "design_code": "EN 1992-1-1:2004",
            "params": {
                "fck_mpa": fck,
                "fyk_mpa": 500,
                "cover_mm": cover,
                "max_aggregate_mm": 20,
                "exposure_class": exposure,
                "stock_length_mm": stock,
                "preferred_main_diameters": dias or [12, 16, 20, 25],
                "link_diameter_mm": link,
                "steel_price_per_tonne": price,
            },
            "members": members,
        },
    }


R, C, I, P, S = "Residential", "Commercial & Office", "Industrial & Heavy", "Parking & Infrastructure", "Stress Tests & Edge Cases"
M = _member

PRESETS = [
    # ---------------- Residential ----------------
    _preset(R, "res-4span-block", "Apartment Block: 4-span floor beams", "High repetition, 4 continuous spans.",
            "Kilimani Residences: Typical Floor", "Nairobi West",
            [M("FB1", 6, [4200, 3800, 4600, 4100], 250, 450, 48, 300), M("FB2", 4, [3600, 3900], 225, 450, 42, 300)],
            fck=25, cover=25, dias=[12, 16, 20], link=8, price=950, exposure="XC1"),
    _preset(R, "res-villa", "Detached Villa: ground floor beams", "Small spans, few beams, T12-T16.",
            "Runda Villa", "Nairobi",
            [M("GB1", 2, [3600, 3200], 230, 400, 38, 230), M("GB2", 3, [4000], 230, 450, 40, 230)],
            fck=25, cover=25, dias=[12, 16], link=8, exposure="XC1"),
    _preset(R, "res-townhouse", "Townhouse Terrace (12 units)", "Same beam repeated 12 times: biggest offcut gain.",
            "Ngong Road Townhouses", "Nairobi",
            [M("TB1", 12, [4500, 4500, 4500], 250, 500, 45, 300)],
            fck=25, cover=25, dias=[12, 16, 20], link=8, exposure="XC1"),
    _preset(R, "res-lowrise-5", "5-Storey Walk-up (typical level)", "Mixed 2- and 3-span beams.",
            "Thika Road Walk-up", "Thika",
            [M("B1", 5, [4200, 4800, 4200], 250, 500, 52, 300), M("B2", 4, [3900, 4500], 250, 500, 50, 300),
             M("B3", 2, [5200], 250, 550, 55, 300)],
            fck=25, cover=30, dias=[12, 16, 20], link=8),
    _preset(R, "res-highrise", "High-Rise Residential Tower (typical floor)", "Deeper beams, higher loads, C35.",
            "Upper Hill Tower", "Nairobi",
            [M("B1", 8, [6000, 7200, 6000], 300, 650, 70, 400), M("B2", 6, [5400, 5400, 5400, 5400], 300, 600, 62, 400)],
            fck=35, cover=30, dias=[16, 20, 25]),
    # ---------------- Commercial ----------------
    _preset(C, "com-office-level3", "5-Storey Office: Level 3 beams", "3-span main girders plus 2-span secondary beams.",
            "Westlands Commercial Office: Level 3", "Nairobi",
            [M("B1", 4, [5400, 6200, 4800], 300, 550, 62, 400), M("B2", 3, [4500, 5100], 250, 500, 55, 350)],
            fck=30, cover=30, dias=[12, 16, 20, 25], price=980),
    _preset(C, "com-open-plan", "Open-Plan Office: long 8 m spans", "Long spans force bar laps.",
            "Capital Hub Offices", "Nairobi",
            [M("G1", 6, [8000, 8000, 8000], 350, 700, 75, 450)],
            fck=35, cover=30, dias=[16, 20, 25], price=990),
    _preset(C, "com-retail-mall", "Retail Mall: transfer girders", "Deep girders, heavy loads, T25.",
            "Gateway Retail Mall: Transfer Level", "Industrial Area",
            [M("TB1", 3, [7200, 6800], 400, 750, 135, 500), M("TB2", 2, [6000, 6000], 400, 700, 110, 500)],
            fck=35, cover=35, dias=[16, 20, 25], price=1020),
    _preset(C, "com-hotel", "Hotel: guest-room floor", "Many identical short-span beams.",
            "Coastline Boutique Hotel", "Mombasa",
            [M("RB1", 10, [3800, 3800, 3800, 3800], 250, 500, 50, 300), M("CB1", 2, [6500, 6500], 300, 600, 70, 350)],
            fck=30, cover=40, dias=[12, 16, 20], exposure="XS1"),
    _preset(C, "com-school", "School Block: classroom wing", "Regular 6 m bays, 3 spans.",
            "Riverside Secondary School", "Nakuru",
            [M("B1", 6, [6000, 6000, 6000], 250, 550, 48, 300), M("B2", 2, [3000], 230, 400, 30, 230)],
            fck=25, cover=30, dias=[12, 16, 20], link=8),
    _preset(C, "com-hospital", "Hospital Ward: heavy services", "Higher loads, C35, tighter cover tolerance.",
            "County Referral Hospital", "Kisumu",
            [M("B1", 5, [6600, 6600, 6600], 350, 650, 80, 400), M("B2", 3, [5000, 5000], 300, 600, 70, 350)],
            fck=35, cover=35, dias=[16, 20, 25], price=1000),
    # ---------------- Industrial ----------------
    _preset(I, "ind-warehouse", "Warehouse: crane-free portal beams", "Long single/double spans.",
            "Athi River Warehouse", "Athi River",
            [M("PB1", 6, [9000, 9000], 400, 800, 95, 500)],
            fck=35, cover=35, dias=[20, 25, 32], price=1000),
    _preset(I, "ind-factory", "Factory Floor: mezzanine beams", "Heavy equipment loading.",
            "Ruiru Light Industrial", "Ruiru",
            [M("MB1", 4, [6000, 6000, 6000], 350, 700, 110, 450), M("MB2", 4, [4500, 4500], 300, 600, 85, 400)],
            fck=35, cover=35, dias=[16, 20, 25, 32]),
    _preset(I, "ind-silo", "Silo Support Ring Beams", "Very deep, very heavily loaded.",
            "Grain Terminal Silos", "Mombasa",
            [M("RB1", 2, [7000, 7000, 7000], 500, 1000, 210, 600)],
            fck=40, cover=40, dias=[20, 25, 32], price=1050, exposure="XS1"),
    # ---------------- Parking ----------------
    _preset(P, "park-deck", "Multi-Storey Car Park: deck beams", "Repetitive 7.5 m grid.",
            "CBD Car Park", "Nairobi",
            [M("PB1", 10, [7500, 7500, 7500], 350, 650, 65, 450), M("PB2", 4, [7500, 7500], 300, 600, 55, 400)],
            fck=40, cover=40, dias=[16, 20, 25], exposure="XD1"),
    _preset(P, "park-basement", "Basement Parking: transfer beams", "C40 with large cover.",
            "Karen Basement", "Nairobi",
            [M("TB1", 4, [8400, 8400], 450, 900, 150, 500)],
            fck=40, cover=45, dias=[20, 25, 32], price=1030, exposure="XC4"),
    _preset(P, "park-footbridge", "Footbridge Approach Beams", "Moderate spans, exposed.",
            "Thika Superhighway Footbridge", "Nairobi",
            [M("FB1", 4, [6000, 6000], 350, 700, 60, 400)],
            fck=40, cover=45, dias=[16, 20, 25], exposure="XD3"),
    # ---------------- Stress tests ----------------
    _preset(S, "edge-single-span", "Single simply-supported span", "One span, no hogging.",
            "Single Span Test", "Test",
            [M("SS1", 8, [5500], 300, 550, 60, 300)]),
    _preset(S, "edge-8-span", "8-span continuous beam", "Long continuous run (>34 m) split with laps.",
            "Viaduct-style Continuous Beam", "Test",
            [M("CB8", 2, [5000] * 8, 300, 600, 60, 350)], fck=35),
    _preset(S, "edge-many-sizes", "Many distinct bar lengths", "10 different beams: stresses the MILP packer.",
            "Mixed-Bag Floor", "Test",
            [M(f"M{i + 1}", 2 + i % 3, [3200 + 450 * i, 3800 + 380 * i], 250 + 25 * (i % 3), 480 + 20 * i, 48 + 3 * i, 300) for i in range(10)],
            dias=[12, 16, 20, 25]),
    _preset(S, "edge-shallow-heavy", "Shallow, heavily loaded (compression steel)", "Triggers doubly-reinforced warnings.",
            "Shallow Beam Stress", "Test",
            [M("SH1", 3, [6500, 6500], 250, 400, 85, 300)], dias=[16, 20, 25, 32]),
    _preset(S, "edge-6m-stock", "6 m stock bars", "Same floor with short stock: laps and offcuts.",
            "6 m Stock Variant", "Test",
            [M("B1", 4, [5400, 6200, 4800], 300, 550, 62, 400)], stock=6000),
    _preset(S, "edge-18m-stock", "18 m stock bars", "Long mill length cuts waste further.",
            "18 m Stock Variant", "Test",
            [M("B1", 4, [5400, 6200, 4800], 300, 550, 62, 400), M("B2", 3, [4500, 5100], 250, 500, 55, 350)],
            stock=18000),
]

PRESETS.append(_preset(
    "Structural grids", "grid-cross", "Four beams sharing a centre column",
    "Four individual beams, five columns. Open 3D Cage and choose Floor grid.",
    "Shared joint example", "Test",
    [
        {**M(name, 1, [4600], 300, 550, 60, 400),
         "placement": {"x_mm": x, "y_mm": 0, "z_mm": z, "axis": axis}}
        for name, x, z, axis in [
            ("West", -5000, 0, "X"), ("East", 0, 0, "X"),
            ("North", 0, -5000, "Z"), ("South", 0, 0, "Z"),
        ]
    ],
))
