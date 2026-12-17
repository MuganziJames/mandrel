"""Check the quantities shown when comparing designs with different stock lengths."""
from collections import Counter

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.presets import PRESETS


@pytest.mark.parametrize("preset_id", ["edge-6m-stock", "edge-single-span", "edge-18m-stock"])
def test_comparison_totals(preset_id):
    payload = next(p["payload"] for p in PRESETS if p["id"] == preset_id)
    params = dict(payload["params"], currency="KES", fabrication_cost_per_tonne=9500, vat_rate_pct=16)
    with TestClient(app) as client:
        response = client.post("/api/v1/optimize", json={
            **payload, "params": params, "use_offcut_inventory": False,
        })
    assert response.status_code == 200, response.text
    run = response.json()
    demand, supply = Counter(), Counter()
    for bar in run["bars"]:
        count = bar["count_per_member"] * bar["member_quantity"]
        assert count == bar["total_count"]
        demand[bar["diameter_mm"], bar["cutting_length_mm"]] += count
    for pattern in run["cutting_patterns"]:
        assert pattern["waste_mm"] >= 0
        assert sum(pattern["cuts_mm"]) + pattern["waste_mm"] == params["stock_length_mm"]
        for cut in pattern["cuts_mm"]:
            supply[pattern["diameter_mm"], cut] += pattern["repeat_count"]
    assert supply == demand and demand
    m = run["waste_metrics"]
    assert m["total_stock_bars_optimized"] == sum(p["repeat_count"] for p in run["cutting_patterns"])
    # Weights are independently rounded to 0.1 kg and prices to cents.
    assert m["optimized_waste_kg"] == pytest.approx(m["true_scrap_kg"] + m["reusable_offcuts_kg"], abs=0.11)
    assert m["currency"] == "KES"
    subtotal = m["material_cost_total"] + m["fabrication_cost_total"]
    assert m["vat_amount"] == pytest.approx(subtotal * 0.16, abs=0.01)
    assert m["grand_total_cost"] == pytest.approx(subtotal * 1.16, abs=0.02)
    assert run["summary_passed"] == all(r["status"] != "FAIL" for r in run["eurocode_audit"])
