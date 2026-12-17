"""Golden-file unit tests verifying Eurocode 2 hand calculations, BS 8666, detailing, and MILP optimization."""

from __future__ import annotations

import math

import pytest

from app.core.bs8666 import bar_area_mm2, bar_weight_kg, compute_cutting_length, unit_weight_kg_per_m
from app.core.detailing import detail_beam_member
from app.core.eurocode2 import (
    bond_and_anchorage,
    compute_material_properties,
    design_shear_links,
    effective_depth_mm,
    flexural_as_required,
    max_bars_per_layer,
    min_clear_bar_spacing_mm,
    min_max_steel_area,
)
from app.core.optimizer import optimize_cutting_stock
from app.models.schemas import BeamMemberInput, BeamSpanInput, DesignParameters


def test_ec2_flexural_hand_calc_c30_b500() -> None:
    """Verify EN 1992-1-1 §6.1 flexural hand calculation:
    b=300, h=550, d=500, f_ck=30 MPa, f_yk=500 MPa, M_Ed=220 kNm.
    Hand calc:
      K = 220e6 / (300 * 500^2 * 30) = 0.09778
      z/d = 0.5 + sqrt(0.25 - 0.09778/1.134) = 0.9047 -> z = 452.35 mm
      f_yd = 500 / 1.15 = 434.78 MPa
      A_s,req = 220e6 / (434.78 * 452.35) = 1118.6 mm^2
    """
    props = compute_material_properties(30.0, 500.0)
    d = effective_depth_mm(depth_mm=550.0, cover_mm=30.0, link_dia_mm=10, main_dia_mm=20)
    assert math.isclose(d, 500.0, abs_tol=1e-6)

    audit = []
    as_req, z_mm, k_val = flexural_as_required(220.0, 300.0, d, props, "B1", "S1 Bot", audit)
    assert math.isclose(k_val, 0.09778, rel_tol=1e-3)
    assert math.isclose(z_mm, 452.35, rel_tol=1e-3)
    assert math.isclose(as_req, 1118.6, rel_tol=1e-2)
    assert audit[0].status == "PASS"


def test_ec2_min_max_steel_and_spacing() -> None:
    """Verify EN 1992-1-1 §9.2.1.1 & §8.2(2)."""
    props = compute_material_properties(30.0, 500.0)
    # f_ctm = 0.30 * 30^(2/3) = 2.896 MPa
    assert math.isclose(props.fctm_mpa, 2.896, rel_tol=1e-2)

    audit = []
    as_min, as_max = min_max_steel_area(300.0, 550.0, 500.0, props, 500.0, "B1", "S1", audit)
    # 0.26 * (2.896 / 500) * 300 * 500 = 225.9 mm^2 > 0.0013 * 300 * 500 = 195 mm^2
    assert math.isclose(as_min, 225.9, rel_tol=1e-2)
    assert math.isclose(as_max, 0.04 * 300 * 550, abs_tol=1e-6)

    # Clear spacing: max(20, 20+5, 20) = 25 mm
    assert min_clear_bar_spacing_mm(20, 20.0) == 25.0
    n_max, s_min = max_bars_per_layer(300.0, 30.0, 10, 20, 20.0)
    # usable = 300 - 60 - 20 = 220 mm; floor((220+25)/(20+25)) = floor(245/45) = 5 bars
    assert s_min == 25.0
    assert n_max == 5


def test_ec2_bond_anchorage_good_vs_poor() -> None:
    """Verify top bars in h > 250 mm beam get poor bond (eta_1 = 0.7 -> ~43% longer l_bd)."""
    props = compute_material_properties(30.0, 500.0)
    audit = []
    l_bd_bot, l_0_bot, f_bd_bot = bond_and_anchorage(16, props, False, 550.0, 800.0, 804.0, "B1", "Bot", audit)
    l_bd_top, l_0_top, f_bd_top = bond_and_anchorage(16, props, True, 550.0, 800.0, 804.0, "B1", "Top", audit)

    assert math.isclose(f_bd_top / f_bd_bot, 0.7, rel_tol=1e-6)
    assert l_bd_top > l_bd_bot
    assert l_0_top > l_0_bot
    # For C30/37, f_bd_good ~ 3.04 MPa -> l_b,rqd ~ (16/4)*(434.78/3.04) ~ 572 mm -> l_bd ~ 575 mm
    assert 525 <= l_bd_bot <= 625
    assert 800 <= l_bd_top <= 900


def test_ec2_shear_links() -> None:
    """Verify EN 1992-1-1 §6.2.3 shear link spacing."""
    props = compute_material_properties(30.0, 500.0)
    audit = []
    spacing, v_rd_s, cot_theta = design_shear_links(
        v_ed_kn=180.0,
        b_w_mm=300.0,
        d_mm=500.0,
        link_dia_mm=10,
        props=props,
        fyk_mpa=500.0,
        member="B1",
        location="Left Support",
        audit=audit,
    )
    assert v_rd_s >= 180.0
    assert spacing <= 300
    assert 1.0 <= cot_theta <= 2.5
    assert audit[0].status == "PASS"


def test_bs8666_shapes_and_weights() -> None:
    """Verify BS 8666:2020 shape codes and steel unit weights."""
    assert math.isclose(unit_weight_kg_per_m(16), 1.578, rel_tol=1e-2)
    assert compute_cutting_length("00", {"A": 4210}, 16) == 4225
    # Shape 51 link: A=230, B=480, phi=10 -> 2*(230+480) + 12*10 = 1540 -> 1550 mm
    assert compute_cutting_length("51", {"A": 230, "B": 480}, 10) == 1550
    assert bar_weight_kg(16, 6000, 1) > 9.4


def test_continuous_beam_detailing_and_milp_savings() -> None:
    """End-to-end test on a 2-beam continuous floor showing MILP satisfies all demands and cuts waste."""
    params = DesignParameters(
        fck_mpa=30.0,
        fyk_mpa=500.0,
        cover_mm=30.0,
        max_aggregate_mm=20.0,
        stock_length_mm=12000,
        preferred_main_diameters=[12, 16, 20, 25],
        link_diameter_mm=10,
    )
    members = [
        BeamMemberInput(
            member_name="B1",
            quantity=4,
            spans=[
                BeamSpanInput(
                    span_id="S1",
                    clear_span_mm=5400,
                    left_support_width_mm=400,
                    right_support_width_mm=400,
                    width_mm=300,
                    depth_mm=550,
                    m_sagging_knm=165,
                    m_hogging_left_knm=70,
                    m_hogging_right_knm=215,
                    v_ed_left_kn=145,
                    v_ed_right_kn=185,
                ),
                BeamSpanInput(
                    span_id="S2",
                    clear_span_mm=6200,
                    left_support_width_mm=400,
                    right_support_width_mm=400,
                    width_mm=300,
                    depth_mm=550,
                    m_sagging_knm=180,
                    m_hogging_left_knm=215,
                    m_hogging_right_knm=195,
                    v_ed_left_kn=190,
                    v_ed_right_kn=175,
                ),
                BeamSpanInput(
                    span_id="S3",
                    clear_span_mm=4800,
                    left_support_width_mm=400,
                    right_support_width_mm=400,
                    width_mm=300,
                    depth_mm=550,
                    m_sagging_knm=130,
                    m_hogging_left_knm=195,
                    m_hogging_right_knm=65,
                    v_ed_left_kn=160,
                    v_ed_right_kn=125,
                ),
            ],
        ),
        BeamMemberInput(
            member_name="B2",
            quantity=3,
            spans=[
                BeamSpanInput(
                    span_id="S1",
                    clear_span_mm=4500,
                    left_support_width_mm=350,
                    right_support_width_mm=350,
                    width_mm=250,
                    depth_mm=500,
                    m_sagging_knm=115,
                    m_hogging_left_knm=50,
                    m_hogging_right_knm=150,
                    v_ed_left_kn=110,
                    v_ed_right_kn=140,
                ),
                BeamSpanInput(
                    span_id="S2",
                    clear_span_mm=5100,
                    left_support_width_mm=350,
                    right_support_width_mm=350,
                    width_mm=250,
                    depth_mm=500,
                    m_sagging_knm=125,
                    m_hogging_left_knm=150,
                    m_hogging_right_knm=55,
                    v_ed_left_kn=140,
                    v_ed_right_kn=115,
                ),
            ],
        ),
    ]

    audit = []
    all_bars = []
    mark = 1
    for m in members:
        geom, bars, zones, mark = detail_beam_member(m, params, audit, mark)
        all_bars.extend(bars)
        assert geom.total_length_mm > 0
        assert len(zones) == len(m.spans) * 3

    # Every bar cutting length must fit inside 12,000 mm stock
    for b in all_bars:
        assert 100 <= b.cutting_length_mm <= 12000

    patterns, metrics, offcuts_used, reusable = optimize_cutting_stock(
        all_bars, params.stock_length_mm, params.steel_price_per_tonne
    )
    assert offcuts_used == []

    # Verify every bar demand is fully covered by the MILP solution
    supplied: dict[tuple[int, int], int] = {}
    for p in patterns:
        assert p.used_mm <= p.stock_length_mm
        for c in p.cuts_mm:
            supplied[(p.diameter_mm, c)] = supplied.get((p.diameter_mm, c), 0) + p.repeat_count

    demanded: dict[tuple[int, int], int] = {}
    for b in all_bars:
        key = (b.diameter_mm, b.cutting_length_mm)
        demanded[key] = demanded.get(key, 0) + b.total_count

    # Exact: no unmet demand and no phantom over-production
    assert set(supplied) == set(demanded)
    for key, req in demanded.items():
        assert supplied[key] == req, f"Plan for {key} supplies {supplied[key]} pieces, demand is {req}"

    # Reported stock count must equal the sum of pattern repeats
    for dia_row in metrics.by_diameter:
        reps = sum(p.repeat_count for p in patterns if p.diameter_mm == dia_row.diameter_mm)
        assert reps == dia_row.stock_bars_optimized
        assert dia_row.stock_bars_optimized <= dia_row.stock_bars_naive

    # Verify MILP beats naive member-by-member cutting
    assert metrics.optimized_waste_pct < metrics.naive_waste_pct
    assert metrics.steel_saved_kg > 0
    assert metrics.total_stock_bars_optimized < metrics.total_stock_bars_naive


def test_oversized_bar_is_rejected() -> None:
    from app.models.schemas import DetailedBar

    bar = DetailedBar(
        bar_mark="01", member_name="B1", location="x", role="bottom_main", type_size="H16",
        diameter_mm=16, shape_code="00", dimensions_mm={"A": 13500}, cutting_length_mm=13500,
        count_per_member=2, member_quantity=1, total_count=2, weight_kg=1.0,
        x_start_mm=0, x_end_mm=1, span_index=0,
    )
    with pytest.raises(ValueError):
        optimize_cutting_stock([bar], 12000)


def test_offcut_reuse_and_kes_costing() -> None:
    """Verify site offcut reuse lowers fresh stock bars bought and computes KES + VAT correctly."""
    from app.models.schemas import DetailedBar

    bars = [
        DetailedBar(
            bar_mark="01", member_name="B1", location="Top", role="top_support", type_size="H16",
            diameter_mm=16, shape_code="00", dimensions_mm={"A": 2500}, cutting_length_mm=2500,
            count_per_member=4, member_quantity=1, total_count=4, weight_kg=15.8,
            x_start_mm=0, x_end_mm=2500, span_index=0,
        )
    ]
    # Without offcuts: 4 x 2500 = 10000mm -> 1 fresh 12m bar
    _, m_fresh, used0, _ = optimize_cutting_stock(
        bars, 12000, steel_price_per_tonne=135000.0, currency="KES", fabrication_cost_per_tonne=12000.0, vat_rate_pct=16.0
    )
    assert m_fresh.total_stock_bars_optimized == 1
    assert len(used0) == 0
    assert m_fresh.currency == "KES"
    assert m_fresh.vat_amount > 0
    assert m_fresh.grand_total_cost > m_fresh.material_cost_total

    # With 4 site offcuts of 2600mm -> 0 fresh bars needed!
    offcuts = [{"id": "OFF-1", "diameter_mm": 16, "length_mm": 2600, "quantity": 4}]
    _, m_reused, used1, _ = optimize_cutting_stock(
        bars, 12000, steel_price_per_tonne=135000.0, currency="KES", available_offcuts=offcuts
    )
    assert m_reused.total_stock_bars_optimized == 0
    assert m_reused.offcuts_reused_count == 4
    assert len(used1) == 4



def test_cutting_cache_isolated_by_demand_stock_and_lengths():
    from app.core.optimizer import _cached_plan, _solve_diameter_milp

    _cached_plan.cache_clear()
    original = _solve_diameter_milp([3000], [4], 12000)
    original[0][0][0] = 99
    assert _solve_diameter_milp([3000], [4], 12000) == [([4], 1)]
    _solve_diameter_milp([3000], [8], 12000)
    _solve_diameter_milp([3000], [4], 6000)
    _solve_diameter_milp([4000], [4], 12000)
    assert _cached_plan.cache_info().hits == 1
    assert _cached_plan.cache_info().misses == 4
