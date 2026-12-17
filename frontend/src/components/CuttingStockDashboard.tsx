import React, { useState } from 'react';
import { TrendingDown, Scissors, DollarSign, PackageCheck } from 'lucide-react';
import { formatMoney } from '../api';
import type { OptimizationResponse } from '../types';

interface Props {
  result: OptimizationResponse;
}

const PIECE_COLORS = [
  'bg-blue-600 text-white',
  'bg-indigo-600 text-white',
  'bg-teal-600 text-white',
  'bg-sky-600 text-white',
  'bg-violet-600 text-white',
  'bg-cyan-700 text-white',
];

export const CuttingStockDashboard: React.FC<Props> = ({ result }) => {
  const wm = result.waste_metrics;
  const diameters = Array.from(new Set(result.cutting_patterns.map((p) => p.diameter_mm))).sort(
    (a, b) => a - b
  );
  const [selectedDia, setSelectedDia] = useState<number | 'ALL'>('ALL');

  const filteredPatterns =
    selectedDia === 'ALL'
      ? result.cutting_patterns
      : result.cutting_patterns.filter((p) => p.diameter_mm === selectedDia);

  return (
    <div className="p-5 overflow-y-auto h-full space-y-5 bg-slate-50">
      {/* 4-Metric Honest Steel Accounting Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-emerald-950 text-white border border-emerald-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-emerald-300 font-medium">
            <span>Material Utilization</span>
            <PackageCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-emerald-400">
              {(wm.material_utilization_pct || 100 - wm.optimized_waste_pct).toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-emerald-200">installed</span>
          </div>
          <div className="mt-1 text-[11px] text-emerald-300/80 font-mono">
            {wm.total_required_weight_kg.toLocaleString()} kg net /{' '}
            {wm.total_optimized_purchased_kg.toLocaleString()} kg bought
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-sky-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-sky-700 font-medium">
            <span>Reusable Offcuts (≥1.0 m)</span>
            <TrendingDown className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-sky-700">
              {wm.reusable_offcuts_pct.toFixed(2)}%
            </span>
            <span className="text-xs font-mono text-slate-500">
              ({wm.reusable_offcuts_kg.toLocaleString()} kg)
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Save to Offcut Inventory for next floor
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-rose-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-rose-700 font-medium">
            <span>Irrecoverable Scrap (&lt;1.0 m)</span>
            <Scissors className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-rose-600">
              {wm.true_scrap_pct.toFixed(2)}%
            </span>
            <span className="text-xs font-mono text-slate-500">
              ({wm.true_scrap_kg.toLocaleString()} kg discarded)
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            vs. Standard naive waste {wm.naive_waste_pct.toFixed(1)}% ({wm.total_stock_bars_naive}→
            {wm.total_stock_bars_optimized} bars)
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Procurement Savings ({wm.currency})</span>
            <DollarSign className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-amber-600">
              {formatMoney(wm.cost_saved ?? wm.cost_saved_usd, wm.currency)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono">
            Order: <strong>{formatMoney(wm.grand_total_cost, wm.currency)}</strong> · Saves{' '}
            {wm.steel_saved_kg.toLocaleString()} kg
          </div>
          {wm.offcuts_reused_count > 0 && (
            <div className="mt-1 text-[11px] text-emerald-700 font-semibold">
              + {wm.offcuts_reused_count} site offcuts matched ({wm.offcuts_reused_kg.toFixed(0)} kg)
            </div>
          )}
        </div>
      </div>

      {/* Proportional Purchased Steel Balance Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5">
        <div className="flex flex-wrap items-center justify-between text-xs mb-2">
          <span className="font-bold text-slate-800">
            Purchased Steel Mass Balance ({wm.total_optimized_purchased_kg.toLocaleString()} kg = 100%)
          </span>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono">
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
              Installed {(wm.material_utilization_pct || 0).toFixed(1)}%
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-700">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
              Reusable Offcuts {wm.reusable_offcuts_pct.toFixed(1)}%
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-700">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
              True Scrap {wm.true_scrap_pct.toFixed(1)}%
            </span>
          </div>
        </div>
        <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-slate-200">
          <div
            style={{ width: `${wm.material_utilization_pct}%` }}
            className="bg-emerald-600 h-full"
            title={`Installed steel: ${wm.material_utilization_pct.toFixed(2)}%`}
          />
          <div
            style={{ width: `${wm.reusable_offcuts_pct}%` }}
            className="bg-sky-500 h-full"
            title={`Reusable offcuts (>= 1m): ${wm.reusable_offcuts_pct.toFixed(2)}%`}
          />
          <div
            style={{ width: `${wm.true_scrap_pct}%` }}
            className="bg-rose-500 h-full"
            title={`True scrap (< 1m): ${wm.true_scrap_pct.toFixed(2)}%`}
          />
        </div>
      </div>

      {/* Visual 12m Stock Bar Cutting Diagrams */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {result.stock_length_mm / 1000}-Meter Stock Cutting Plan (HiGHS MILP Optimal)
            </h3>
            <p className="text-xs text-slate-500">
              Offcuts from long spans are automatically matched with shorter top bars, hangers, and links across the floor.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDia('ALL')}
              className={`px-2.5 py-1 text-xs font-mono rounded border ${
                selectedDia === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              All ({result.cutting_patterns.length})
            </button>
            {diameters.map((dia) => (
              <button
                key={dia}
                type="button"
                onClick={() => setSelectedDia(dia)}
                className={`px-2.5 py-1 text-xs font-mono rounded border ${
                  selectedDia === dia
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                H{dia}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredPatterns.map((pat) => (
            <div
              key={pat.pattern_id}
              className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70"
            >
              <div className="flex items-center justify-between text-xs mb-1.5 font-mono">
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-bold text-[11px]">
                    P{String(pat.pattern_id).padStart(2, '0')}
                  </span>
                  <span className="font-bold text-slate-800">H{pat.diameter_mm}</span>
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold text-[11px]">
                    Cut ×{pat.repeat_count} stock bar{pat.repeat_count > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600">
                  Used: <strong>{pat.used_mm.toLocaleString()} mm</strong> | Scrap:{' '}
                  <strong className={pat.waste_pct > 8 ? 'text-rose-600' : 'text-emerald-700'}>
                    {pat.waste_mm.toLocaleString()} mm ({pat.waste_pct.toFixed(1)}%)
                  </strong>
                </div>
              </div>

              {/* Proportional 12m Bar Visual */}
              <div className="w-full h-7 rounded overflow-hidden flex border border-slate-300 bg-slate-200">
                {pat.cuts_mm.map((cutLen, idx) => {
                  const pct = (cutLen / pat.stock_length_mm) * 100;
                  const cls = PIECE_COLORS[idx % PIECE_COLORS.length];
                  return (
                    <div
                      key={idx}
                      style={{ width: `${pct}%` }}
                      title={`${pat.cut_labels[idx]}: ${cutLen} mm`}
                      className={`${cls} h-full flex items-center justify-center text-[10px] font-mono font-semibold border-r border-white/40 truncate px-1`}
                    >
                      {pct > 8 ? `${cutLen} [${pat.cut_labels[idx]}]` : pct > 4 ? cutLen : ''}
                    </div>
                  );
                })}
                {pat.waste_mm > 0 && (
                  <div
                    style={{ width: `${(pat.waste_mm / pat.stock_length_mm) * 100}%` }}
                    title={`Scrap offcut: ${pat.waste_mm} mm`}
                    className="h-full bg-rose-100 text-rose-700 flex items-center justify-center text-[10px] font-mono font-semibold truncate px-1"
                  >
                    {pat.waste_pct > 5 ? `${pat.waste_mm}` : ''}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Diameter Tonnage Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Steel Procurement Breakdown by Diameter</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900 text-white font-mono text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Diameter</th>
                <th className="px-4 py-2.5 text-right">Net Required (kg)</th>
                <th className="px-4 py-2.5 text-right">Naive Stock Bars</th>
                <th className="px-4 py-2.5 text-right">Optimized Stock Bars</th>
                <th className="px-4 py-2.5 text-right">Optimized Purchase (kg)</th>
                <th className="px-4 py-2.5 text-right">Naive Waste %</th>
                <th className="px-4 py-2.5 text-right">Mandrel Waste %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {wm.by_diameter.map((row) => (
                <tr key={row.diameter_mm} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-bold text-slate-900">H{row.diameter_mm}</td>
                  <td className="px-4 py-2.5 text-right">{row.required_weight_kg.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right text-slate-500">{row.stock_bars_naive}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-blue-700">
                    {row.stock_bars_optimized}
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold">
                    {row.optimized_weight_kg.toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-right text-rose-600">
                    {row.naive_waste_pct.toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                    {row.optimized_waste_pct.toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
