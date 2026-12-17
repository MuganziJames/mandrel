import React, { useEffect, useState } from 'react';
import { X, FolderKanban, ArrowRightLeft, ExternalLink, Loader2 } from 'lucide-react';
import { fetchProjects, fetchRunInput, formatMoney } from '../api';
import type { OptimizationRequest, ProjectRunSummary } from '../types';

interface Props {
  onLoadProject: (req: OptimizationRequest) => void;
  onClose: () => void;
}

export const ProjectsDashboardModal: React.FC<Props> = ({ onLoadProject, onClose }) => {
  const [runs, setRuns] = useState<ProjectRunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  useEffect(() => {
    fetchProjects()
      .then(setRuns)
      .finally(() => setLoading(false));
  }, []);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleOpen = async (runId: string) => {
    setOpeningId(runId);
    try {
      const req = await fetchRunInput(runId);
      onLoadProject(req);
      onClose();
    } finally {
      setOpeningId(null);
    }
  };

  const revA = compareIds[0] ? runs.find((r) => r.run_id === compareIds[0]) : null;
  const revB = compareIds[1] ? runs.find((r) => r.run_id === compareIds[1]) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
      <div className="projects-dialog bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[86vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FolderKanban className="w-5 h-5 text-orange-400" />
            <div>
              <h2 className="text-base font-bold">Projects & Revision Intelligence</h2>
              <p className="text-xs text-slate-400">
                Reopen saved floor runs or select any 2 revisions to compare steel tonnage, waste, and cost impact.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Revision Comparison Card */}
        {revA && revB && (
          <div className="px-6 py-3.5 bg-amber-50 border-b border-amber-200">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                <ArrowRightLeft className="w-4 h-4 text-amber-600" />
                Revision Diff: <span className="font-mono">{revA.run_id}</span> ({revA.project_name}) vs{' '}
                <span className="font-mono">{revB.run_id}</span> ({revB.project_name})
              </div>
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-xs text-amber-800 underline"
              >
                Clear comparison
              </button>
            </div>
            <div className="grid grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-2.5 rounded-lg bg-white border border-amber-200">
                <div className="text-[10px] text-slate-500 font-sans">Purchased Steel</div>
                <div className="font-bold text-slate-900">
                  {revA.purchased_tonnes.toFixed(2)} t → {revB.purchased_tonnes.toFixed(2)} t
                </div>
                <div
                  className={
                    revB.purchased_tonnes <= revA.purchased_tonnes ? 'text-emerald-700 font-bold' : 'text-rose-600 font-bold'
                  }
                >
                  Δ {(revB.purchased_tonnes - revA.purchased_tonnes).toFixed(2)} t
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-amber-200">
                <div className="text-[10px] text-slate-500 font-sans">Stock Bars</div>
                <div className="font-bold text-slate-900">
                  {revA.total_stock_bars_optimized} → {revB.total_stock_bars_optimized}
                </div>
                <div
                  className={
                    revB.total_stock_bars_optimized <= revA.total_stock_bars_optimized
                      ? 'text-emerald-700 font-bold'
                      : 'text-rose-600 font-bold'
                  }
                >
                  Δ {revB.total_stock_bars_optimized - revA.total_stock_bars_optimized} bars
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-amber-200">
                <div className="text-[10px] text-slate-500 font-sans">Optimized Waste</div>
                <div className="font-bold text-slate-900">
                  {revA.optimized_waste_pct.toFixed(2)}% → {revB.optimized_waste_pct.toFixed(2)}%
                </div>
                <div
                  className={
                    revB.optimized_waste_pct <= revA.optimized_waste_pct ? 'text-emerald-700 font-bold' : 'text-rose-600 font-bold'
                  }
                >
                  Δ {(revB.optimized_waste_pct - revA.optimized_waste_pct).toFixed(2)} pp
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-amber-200">
                <div className="text-[10px] text-slate-500 font-sans">Estimated Savings</div>
                <div className="font-bold text-slate-900">
                  {formatMoney(revB.cost_saved, revB.currency)}
                </div>
                <div className="text-emerald-700 font-bold">
                  {revB.steel_saved_kg.toLocaleString()} kg saved
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading project history...
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 font-mono text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Compare</th>
                  <th className="px-3 py-2">Project / Run</th>
                  <th className="px-3 py-2 text-right">Steel Req.</th>
                  <th className="px-3 py-2 text-right">Waste %</th>
                  <th className="px-3 py-2 text-right">Est. Savings</th>
                  <th className="px-3 py-2 text-right">Stock Bars</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {runs.map((r) => {
                  const checked = compareIds.includes(r.run_id);
                  return (
                    <tr key={r.run_id} className={checked ? 'bg-amber-50/70' : 'hover:bg-slate-50'}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCompare(r.run_id)}
                          className="rounded text-orange-500"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{r.project_name}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {r.run_id} · {r.location} · {new Date(r.created_at).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold">
                        {r.required_tonnes.toFixed(2)} t
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        <span className="text-emerald-700 font-bold">{r.optimized_waste_pct.toFixed(1)}%</span>
                        <span className="text-slate-400 ml-1">(std {r.naive_waste_pct.toFixed(1)}%)</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-700">
                        {formatMoney(r.cost_saved, r.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{r.total_stock_bars_optimized}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={openingId === r.run_id}
                          onClick={() => handleOpen(r.run_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                        >
                          {openingId === r.run_id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ExternalLink className="w-3 h-3" />
                          )}
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
