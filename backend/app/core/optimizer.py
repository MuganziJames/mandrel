"""Whole-floor 1D Cutting-Stock MILP Optimizer powered by SciPy HiGHS.

Groups all detailed rebar lengths across every beam on the floor by diameter and solves
for the exact integer combination of 12,000 mm (configurable) stock cutting patterns that
minimizes total stock bars purchased and scrap percentage.
"""

from __future__ import annotations

import math
from functools import lru_cache
from collections import defaultdict

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

from app.core.bs8666 import unit_weight_kg_per_m
from app.models.schemas import (
    CuttingPattern,
    DetailedBar,
    DiameterSummary,
    OffcutUsage,
    ReusableOffcutCandidate,
    WasteMetrics,
)


def _generate_patterns(lengths: list[int], stock_length: int, max_patterns: int = 400) -> list[list[int]]:
    """Generate feasible maximal cutting patterns for sorted descending unique `lengths`."""
    n = len(lengths)
    min_len = lengths[-1]
    base_patterns: list[list[int]] = []

    # Always include pure single-item patterns as guaranteed feasible basis
    for i in range(n):
        pat = [0] * n
        pat[i] = max(1, stock_length // lengths[i])
        base_patterns.append(pat)

    # Bounded DFS for maximal combinations (remaining space < min_len)
    candidates: list[tuple[int, list[int]]] = []
    current = [0] * n
    nodes_visited = 0
    max_nodes = 15000

    def dfs(idx: int, remaining: int) -> None:
        nonlocal nodes_visited
        nodes_visited += 1
        if nodes_visited > max_nodes or len(candidates) >= max_patterns * 3:
            return
        if idx == n:
            if remaining < min_len and any(current):
                candidates.append((remaining, current.copy()))
            return

        item_len = lengths[idx]
        max_cnt = remaining // item_len
        for cnt in range(max_cnt, -1, -1):
            current[idx] = cnt
            dfs(idx + 1, remaining - cnt * item_len)
            if nodes_visited > max_nodes or len(candidates) >= max_patterns * 3:
                break
        current[idx] = 0

    if n <= 14:
        dfs(0, stock_length)
    else:
        # For large distinct-length sets, generate greedy + pairwise fill patterns
        for i in range(n):
            for j in range(i, n):
                pat = [0] * n
                rem = stock_length
                if lengths[i] <= rem:
                    pat[i] += 1
                    rem -= lengths[i]
                while lengths[j] <= rem:
                    pat[j] += 1
                    rem -= lengths[j]
                for k in range(n):
                    if lengths[k] <= rem:
                        c = rem // lengths[k]
                        pat[k] += c
                        rem -= c * lengths[k]
                candidates.append((rem, pat))

    # Keep the tightest (lowest-waste) patterns plus guaranteed single-item basis
    candidates.sort(key=lambda x: x[0])
    combined = base_patterns + [p for _, p in candidates[:max_patterns]]

    # Deduplicate patterns while preserving order
    seen: set[tuple[int, ...]] = set()
    unique: list[list[int]] = []
    for p in combined:
        key = tuple(p)
        if key not in seen:
            seen.add(key)
            unique.append(p)
    return unique


def _solve_diameter_milp(
    lengths: list[int],
    demands: list[int],
    stock_length: int,
) -> list[tuple[list[int], int]]:
    try:
        plan = _cached_plan(tuple(lengths), tuple(demands), stock_length)
        return [(list(pattern), repeats) for pattern, repeats in plan]
    except _SolverUnavailable:
        n_items = len(lengths)
        # Safe fallback: pure single-length patterns
        fallback: list[tuple[list[int], int]] = []
        for i in range(n_items):
            per_bar = max(1, stock_length // lengths[i])
            reps = int(math.ceil(demands[i] / per_bar))
            pat = [0] * n_items
            pat[i] = per_bar
            fallback.append((pat, reps))
        return fallback


class _SolverUnavailable(Exception):
    """Do not retain a timeout fallback for subsequent requests."""


@lru_cache(maxsize=64)
def _cached_plan(lengths: tuple[int, ...], demands: tuple[int, ...], stock_length: int):
    """Cache only anonymous post-inventory cutting inputs and immutable patterns."""
    patterns = _generate_patterns(list(lengths), stock_length)
    n_items = len(lengths)
    n_pats = len(patterns)

    # Matrix A[i, p] = count of item i in pattern p
    A = np.array(patterns, dtype=float).T  # shape (n_items, n_pats)

    # Objective: minimize sum(x_p) + tiny tie-breaker preferring tighter patterns
    used_lengths = A.T @ np.array(lengths, dtype=float)
    waste_ratios = (stock_length - used_lengths) / float(stock_length)
    c = 1.0 + 1e-4 * waste_ratios

    constraints = LinearConstraint(A, lb=np.array(demands, dtype=float), ub=np.full(n_items, np.inf))
    integrality = np.ones(n_pats, dtype=int)
    bounds = Bounds(lb=np.zeros(n_pats), ub=np.full(n_pats, np.inf))

    res = milp(
        c=c,
        constraints=constraints,
        integrality=integrality,
        bounds=bounds,
        options={"time_limit": 1.0, "mip_rel_gap": 1e-3},
    )

    if not res.success or res.x is None:
        raise _SolverUnavailable

    chosen: list[tuple[list[int], int]] = []
    for p_idx, val in enumerate(res.x):
        reps = int(round(val))
        if reps > 0:
            chosen.append((patterns[p_idx], reps))
    return tuple((tuple(pattern), repeats) for pattern, repeats in chosen)


def _trim_excess(solved: list[tuple[list[int], int]], demands: list[int]) -> list[tuple[list[int], int]]:
    """Remove pieces the MILP over-produced so each length is supplied exactly.
    Removed pieces become offcut in their stock bar; a bar left empty is not bought."""
    out = [(list(p), r) for p, r in solved]
    for i, need in enumerate(demands):
        excess = sum(p[i] * r for p, r in out) - need
        while excess > 0:
            k = next(j for j, (p, _) in enumerate(out) if p[i] > 0)
            p, r = out[k]
            newp = list(p)
            newp[i] -= 1
            if r > 1:
                out[k] = (p, r - 1)
            else:
                out.pop(k)
            if any(newp):
                out.append((newp, 1))
            excess -= 1
    return out


def _single_length_plan(lengths: list[int], demands: list[int], stock: int) -> list[tuple[list[int], int]]:
    plan: list[tuple[list[int], int]] = []
    for i, (l, d) in enumerate(zip(lengths, demands)):
        per = max(1, stock // l)
        full, rest = divmod(d, per)
        pat = [0] * len(lengths)
        if full:
            pat[i] = per
            plan.append((pat, full))
        if rest:
            pat2 = [0] * len(lengths)
            pat2[i] = rest
            plan.append((pat2, 1))
    return plan


def optimize_cutting_stock(
    bars: list[DetailedBar],
    stock_length_mm: int,
    steel_price_per_tonne: float = 950.0,
    currency: str = "USD",
    fabrication_cost_per_tonne: float = 0.0,
    vat_rate_pct: float = 0.0,
    available_offcuts: list[dict] | None = None,
) -> tuple[list[CuttingPattern], WasteMetrics, list[OffcutUsage], list[ReusableOffcutCandidate]]:
    """Run whole-floor 1D cutting-stock optimization across all detailed bars grouped by diameter.

    When `available_offcuts` is provided, best-fit site offcuts are matched before buying new stock bars.
    Any residual offcut >= 1000 mm is returned as a `ReusableOffcutCandidate` for the next floor.
    """
    by_dia: dict[int, list[DetailedBar]] = defaultdict(list)
    for bar in bars:
        by_dia[bar.diameter_mm].append(bar)

    # Expand available offcuts by diameter into mutable individual piece records for best-fit matching
    offcut_pool: dict[int, list[dict]] = defaultdict(list)
    if available_offcuts:
        for item in available_offcuts:
            qty = int(item.get("quantity", 1))
            for _ in range(qty):
                offcut_pool[int(item["diameter_mm"])].append(
                    {"id": str(item["id"]), "length_mm": int(item["length_mm"])}
                )
        for d in offcut_pool:
            offcut_pool[d].sort(key=lambda x: x["length_mm"])

    all_patterns: list[CuttingPattern] = []
    offcuts_used: list[OffcutUsage] = []
    pieces_reused = 0
    reusable_offcuts: list[ReusableOffcutCandidate] = []
    dia_summaries: list[DiameterSummary] = []
    pattern_counter = 1

    total_req_kg = 0.0
    total_opt_kg = 0.0
    total_naive_kg = 0.0
    total_opt_bars = 0
    total_naive_bars = 0
    total_reused_kg = 0.0

    for dia in sorted(by_dia.keys()):
        dia_bars = by_dia[dia]
        unit_wt = unit_weight_kg_per_m(dia)
        stock_bar_wt = unit_wt * (stock_length_mm / 1000.0)

        # Demand aggregation by cutting_length_mm + label tracking
        length_demand: dict[int, int] = defaultdict(int)
        length_labels: dict[int, list[str]] = defaultdict(list)

        naive_stocks = 0
        total_req_len_mm = 0

        for b in dia_bars:
            if b.cutting_length_mm > stock_length_mm:
                raise ValueError(
                    f"Bar {b.member_name}-{b.bar_mark} (H{dia}) needs {b.cutting_length_mm} mm, "
                    f"longer than the {stock_length_mm} mm stock bar. Add a splice or use longer stock."
                )
            clen = b.cutting_length_mm
            length_demand[clen] += b.total_count
            label = f"{b.member_name}-{b.bar_mark}"
            if label not in length_labels[clen]:
                length_labels[clen].append(label)

            total_req_len_mm += clen * b.total_count
            # Naive member-by-member cutting: each bar mark cut independently from fresh stock
            fits = max(1, stock_length_mm // clen)
            naive_stocks += int(math.ceil(b.total_count / fits))

        # Step 1: Best-fit match available site offcuts (longest required pieces first)
        pool = offcut_pool.get(dia, [])
        if pool:
            for clen in sorted(length_demand.keys(), reverse=True):
                while length_demand[clen] > 0:
                    # Find smallest offcut >= clen
                    match_idx = next((i for i, o in enumerate(pool) if o["length_mm"] >= clen), None)
                    if match_idx is None:
                        break
                    piece = pool.pop(match_idx)
                    if not piece.get("remainder"):
                        pieces_reused += 1
                    rem = piece["length_mm"] - clen
                    lbl = "/".join(length_labels[clen][:2])
                    offcuts_used.append(
                        OffcutUsage(
                            offcut_id=piece["id"],
                            diameter_mm=dia,
                            offcut_length_mm=piece["length_mm"],
                            cut_length_mm=clen,
                            bar_label=lbl,
                            remaining_mm=rem,
                        )
                    )
                    total_reused_kg += unit_wt * (clen / 1000.0)
                    length_demand[clen] -= 1
                    # If leftover from offcut is still useful (>= 500 mm), put remainder back in pool
                    if rem >= 500:
                        pool.append({"id": piece["id"], "length_mm": rem, "remainder": True})
                        pool.sort(key=lambda x: x["length_mm"])

        # Step 2: Solve MILP for remaining demand needing fresh stock bars
        sorted_lengths = [l for l in sorted(length_demand.keys(), reverse=True) if length_demand[l] > 0]
        demands = [length_demand[l] for l in sorted_lengths]

        opt_stocks = 0
        if sorted_lengths:
            solved = _trim_excess(_solve_diameter_milp(sorted_lengths, demands, stock_length_mm), demands)
            # Never return a plan worse than simple per-length cutting (e.g. solver time limit hit)
            baseline = _single_length_plan(sorted_lengths, demands, stock_length_mm)
            if sum(r for _, r in baseline) < sum(r for _, r in solved):
                solved = baseline

            remaining_demand = {l: length_demand[l] for l in sorted_lengths}

            for pat_counts, reps in solved:
                opt_stocks += reps
                cuts_mm: list[int] = []
                cut_labels: list[str] = []
                for idx, cnt in enumerate(pat_counts):
                    l_mm = sorted_lengths[idx]
                    lbl = "/".join(length_labels[l_mm][:2])
                    if len(length_labels[l_mm]) > 2:
                        lbl += "+"
                    for _ in range(cnt):
                        cuts_mm.append(l_mm)
                        cut_labels.append(lbl)
                    remaining_demand[l_mm] -= cnt * reps

                used_mm = sum(cuts_mm)
                waste_mm = max(0, stock_length_mm - used_mm)
                waste_pct = round((waste_mm / float(stock_length_mm)) * 100.0, 2)

                all_patterns.append(
                    CuttingPattern(
                        pattern_id=pattern_counter,
                        diameter_mm=dia,
                        stock_length_mm=stock_length_mm,
                        cuts_mm=cuts_mm,
                        cut_labels=cut_labels,
                        repeat_count=reps,
                        used_mm=used_mm,
                        waste_mm=waste_mm,
                        waste_pct=waste_pct,
                    )
                )
                if waste_mm >= 1000:
                    reusable_offcuts.append(
                        ReusableOffcutCandidate(
                            diameter_mm=dia,
                            length_mm=waste_mm,
                            quantity=reps,
                            source_pattern_id=pattern_counter,
                        )
                    )
                pattern_counter += 1

            # Plans must supply exactly what was demanded: no phantom pieces
            assert all(v == 0 for v in remaining_demand.values()), "cutting plan does not match demand"

        req_wt = unit_wt * (total_req_len_mm / 1000.0)
        opt_wt = opt_stocks * stock_bar_wt
        naive_wt = naive_stocks * stock_bar_wt

        opt_waste_pct = ((opt_wt - max(0.0, req_wt - total_reused_kg)) / opt_wt * 100.0) if opt_wt > 0 else 0.0
        # Compute clean per-diameter waste strictly against fresh stock bought
        fresh_used_mm = sum(p.used_mm * p.repeat_count for p in all_patterns if p.diameter_mm == dia)
        fresh_bought_mm = opt_stocks * stock_length_mm
        opt_waste_pct = ((fresh_bought_mm - fresh_used_mm) / fresh_bought_mm * 100.0) if fresh_bought_mm > 0 else 0.0
        naive_waste_pct = ((naive_wt - req_wt) / naive_wt * 100.0) if naive_wt > 0 else 0.0

        dia_summaries.append(
            DiameterSummary(
                diameter_mm=dia,
                total_required_length_mm=total_req_len_mm,
                stock_bars_optimized=opt_stocks,
                stock_bars_naive=naive_stocks,
                optimized_weight_kg=round(opt_wt, 1),
                naive_weight_kg=round(naive_wt, 1),
                required_weight_kg=round(req_wt, 1),
                optimized_waste_pct=round(max(0.0, opt_waste_pct), 2),
                naive_waste_pct=round(max(0.0, naive_waste_pct), 2),
            )
        )

        total_req_kg += req_wt
        total_opt_kg += opt_wt
        total_naive_kg += naive_wt
        total_opt_bars += opt_stocks
        total_naive_bars += naive_stocks

    # Waste across newly bought stock bars — separated into reusable offcuts (>=1000mm) vs true scrap (<1000mm)
    total_fresh_used_kg = sum(
        unit_weight_kg_per_m(p.diameter_mm) * (p.used_mm * p.repeat_count / 1000.0) for p in all_patterns
    )
    reusable_offcuts_kg = sum(
        unit_weight_kg_per_m(p.diameter_mm) * (p.waste_mm * p.repeat_count / 1000.0)
        for p in all_patterns
        if p.waste_mm >= 1000
    )
    true_scrap_kg = sum(
        unit_weight_kg_per_m(p.diameter_mm) * (p.waste_mm * p.repeat_count / 1000.0)
        for p in all_patterns
        if 0 < p.waste_mm < 1000
    )
    opt_waste_kg = max(0.0, total_opt_kg - total_fresh_used_kg)
    naive_waste_kg = max(0.0, total_naive_kg - total_req_kg)
    opt_waste_pct = (opt_waste_kg / total_opt_kg * 100.0) if total_opt_kg > 0 else 0.0
    naive_waste_pct = (naive_waste_kg / total_naive_kg * 100.0) if total_naive_kg > 0 else 0.0
    material_utilization_pct = (total_fresh_used_kg / total_opt_kg * 100.0) if total_opt_kg > 0 else 100.0
    reusable_offcuts_pct = (reusable_offcuts_kg / total_opt_kg * 100.0) if total_opt_kg > 0 else 0.0
    true_scrap_pct = (true_scrap_kg / total_opt_kg * 100.0) if total_opt_kg > 0 else 0.0
    steel_saved_kg = max(0.0, total_naive_kg - total_opt_kg)

    purchased_tonnes = total_opt_kg / 1000.0
    material_cost = purchased_tonnes * steel_price_per_tonne
    fabrication_cost = purchased_tonnes * fabrication_cost_per_tonne
    subtotal = material_cost + fabrication_cost
    vat_amount = subtotal * (vat_rate_pct / 100.0)
    grand_total = subtotal + vat_amount
    cost_saved = (steel_saved_kg / 1000.0) * (steel_price_per_tonne + fabrication_cost_per_tonne) * (1.0 + vat_rate_pct / 100.0)

    # Approximate USD equivalent for backwards-compatible field
    usd_div = 129.0 if currency == "KES" else (0.92 if currency == "EUR" else 1.0)
    cost_saved_usd = cost_saved / usd_div

    metrics = WasteMetrics(
        total_required_weight_kg=round(total_req_kg, 1),
        total_optimized_purchased_kg=round(total_opt_kg, 1),
        total_naive_purchased_kg=round(total_naive_kg, 1),
        optimized_waste_kg=round(opt_waste_kg, 1),
        naive_waste_kg=round(naive_waste_kg, 1),
        optimized_waste_pct=round(opt_waste_pct, 2),
        naive_waste_pct=round(naive_waste_pct, 2),
        material_utilization_pct=round(material_utilization_pct, 2),
        reusable_offcuts_kg=round(reusable_offcuts_kg, 1),
        reusable_offcuts_pct=round(reusable_offcuts_pct, 2),
        true_scrap_kg=round(true_scrap_kg, 1),
        true_scrap_pct=round(true_scrap_pct, 2),
        steel_saved_kg=round(steel_saved_kg, 1),
        cost_saved_usd=round(cost_saved_usd, 2),
        currency=currency,
        cost_saved=round(cost_saved, 2),
        material_cost_total=round(material_cost, 2),
        fabrication_cost_total=round(fabrication_cost, 2),
        vat_amount=round(vat_amount, 2),
        grand_total_cost=round(grand_total, 2),
        offcuts_reused_count=pieces_reused,
        offcuts_reused_kg=round(total_reused_kg, 1),
        total_stock_bars_optimized=total_opt_bars,
        total_stock_bars_naive=total_naive_bars,
        by_diameter=dia_summaries,
    )
    return all_patterns, metrics, offcuts_used, reusable_offcuts
