import React, { useEffect, useState } from 'react';
import { Recycle, Plus, Trash2, Sparkles, CheckCircle2 } from 'lucide-react';
import { createOffcut, deleteOffcut, fetchOffcuts, changeInventory, reservations, type Reservation } from '../api';
import type { OffcutItemOut, OptimizationRequest, OptimizationResponse } from '../types';

interface Props {
  stale: boolean;
  request: OptimizationRequest;
  result: OptimizationResponse;
  onChangeRequest: (next: OptimizationRequest) => void;
}

export const OffcutInventoryPanel: React.FC<Props> = ({
  stale,
  request,
  result,
  onChangeRequest,
}) => {
  const [items, setItems] = useState<OffcutItemOut[]>([]);
  const [siteName, setSiteName] = useState(request.site_name || 'Site A');
  const [dia, setDia] = useState(16);
  const [lengthMm, setLengthMm] = useState(3200);
  const [qty, setQty] = useState(4);
  const [savingRun, setSavingRun] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [held, setHeld] = useState<Reservation[]>([]);
  const reserved = held.some(r => r.run_id === result.run_id);
  const reload = () => {
    reservations().then(setHeld).catch(err => setToast(err.message));
    fetchOffcuts()
      .then(setItems)
      .catch((err) => console.error(err));
  };

  useEffect(() => {
    reload();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await createOffcut({ site_name: siteName, diameter_mm: dia, length_mm: lengthMm, quantity: qty });
    reload();
    setToast(`Added ${qty} × H${dia} (${lengthMm} mm) to ${siteName}`);
  };

  const transact = async (run: string, action: 'reserve'|'release'|'consume') => {
    if (action === 'consume' && !window.confirm(
      'Confirm cutting is complete for ' + run + '. This permanently consumes reserved stock and records reusable ends at ' + siteName + '.'
    )) return;
    setSavingRun(true);
    try {
      const added = await changeInventory(run, action, siteName);
      setToast(action === 'consume' ? 'Cutting recorded. Reusable batches added: ' + added.length :
        action === 'reserve' ? 'Stock reserved for ' + run : 'Reservation released.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Inventory update failed');
    } finally {
      reload();
      setSavingRun(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteOffcut(id);
    reload();
  };

  const toggleUseOffcuts = (enabled: boolean) => {
    onChangeRequest({
      ...request,
      use_offcut_inventory: enabled,
      site_name: siteName,
    });
  };

  return (
    <div className="p-5 overflow-y-auto h-full bg-slate-50 space-y-4">
      {/* Cross-Floor Reuse Control Banner */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Recycle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Intelligent Cross-Floor Offcut Inventory
            </h3>
            <p className="text-xs text-slate-500 max-w-xl">
              Match leftover bars from previous floors against the current floor before ordering new
              stock. Save reusable offcuts (≥1,000 mm) at the end of every pour.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={!!request.use_offcut_inventory}
              onChange={(e) => toggleUseOffcuts(e.target.checked)}
              className="rounded text-emerald-600"
            />
            Reuse site offcuts in optimizer
          </label>

          <button
            type="button"
            disabled={stale || savingRun || (!result.offcuts_used.length && !result.reusable_offcuts.length) ||
              !siteName.trim() || siteName === 'ALL'}
            onClick={() => transact(result.run_id, result.offcuts_used.length && !reserved ? 'reserve' : 'consume')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-40"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {result.offcuts_used.length && !reserved ? 'Reserve matched pieces' : 'Confirm cutting & save ends'}
          </button>
        </div>
      </div>

      <div className="rounded border bg-white p-3 text-xs space-y-2">
        <p>Current run {result.run_id}. Matches are estimates until reserved. Reservations stay active until released or consumed.</p>
        {held.map(r => <div key={r.run_id} className="flex items-center gap-3">
          <strong>{r.project} / {r.run_id}</strong> {r.pieces} reserved
          <button disabled={savingRun} className="underline text-blue-700" onClick={() => transact(r.run_id,'release')}>Release</button>
          {r.run_id !== result.run_id && <button disabled={savingRun || !siteName.trim() || siteName === 'ALL'}
            className="underline text-blue-700" onClick={() => transact(r.run_id,'consume')}>Confirm cutting & save ends</button>}
        </div>)}
      </div>
      {toast && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" /> {toast}
          </span>
          <button type="button" onClick={() => setToast(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Offcuts Reused in Current Run */}
      {result.offcuts_used.length > 0 && (
        <div className="bg-emerald-950 text-white rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Matched cuts in current plan ({result.offcuts_used.length} cuts ·{' '}
              {result.waste_metrics.offcuts_reused_kg.toFixed(1)} kg saved from new purchase)
            </h4>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs font-mono">
            {result.offcuts_used.slice(0, 12).map((u, idx) => (
              <div
                key={idx}
                className="p-2 rounded bg-emerald-900/60 border border-emerald-800 flex items-center justify-between"
              >
                <span>
                  <strong className="text-amber-300">{u.offcut_id}</strong> H{u.diameter_mm} (
                  {u.offcut_length_mm}mm)
                </span>
                <span className="text-emerald-200">
                  → {u.cut_length_mm}mm [{u.bar_label}]
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Manual Site Offcut Form */}
      <form
        onSubmit={handleAdd}
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-end gap-3 text-xs"
      >
        <div>
          <label className="block text-[10px] font-medium text-slate-500">Site / Yard</label>
          <input
            type="text"
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
            className="mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded w-36 font-medium"
          />
        </div>
        <div>
          <label className="block text-[10px] font-medium text-slate-500">Diameter</label>
          <select
            value={dia}
            onChange={(e) => setDia(Number(e.target.value))}
            className="mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded font-mono"
          >
            {[8, 10, 12, 16, 20, 25, 32].map((d) => (
              <option key={d} value={d}>
                H{d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-medium text-slate-500">Remaining Len (mm)</label>
          <input
            type="number"
            min={500}
            max={12000}
            step={50}
            value={lengthMm}
            onChange={(e) => setLengthMm(Number(e.target.value) || 1000)}
            className="mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded w-32 font-mono"
          />
        </div>
        <div>
          <label className="block text-[10px] font-medium text-slate-500">Quantity</label>
          <input
            type="number"
            min={1}
            max={500}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value) || 1)}
            className="mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded w-20 font-mono"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
        >
          <Plus className="w-3.5 h-3.5" /> Add Offcut
        </button>
      </form>

      {/* Inventory Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">
            Available Site Offcut Stock ({items.length} batches)
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900 text-white font-mono text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Offcut ID</th>
                <th className="px-4 py-2.5">Diameter</th>
                <th className="px-4 py-2.5 text-right">Length (mm)</th>
                <th className="px-4 py-2.5 text-right">Qty</th>
                <th className="px-4 py-2.5">Location</th>
                <th className="px-4 py-2.5">Source Run</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {items.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-bold text-blue-700">{o.id}</td>
                  <td className="px-4 py-2 font-bold">H{o.diameter_mm}</td>
                  <td className="px-4 py-2 text-right">{o.length_mm.toLocaleString()} mm</td>
                  <td className="px-4 py-2 text-right font-bold">{o.quantity}</td>
                  <td className="px-4 py-2 font-sans text-slate-700">{o.site_name}</td>
                  <td className="px-4 py-2 text-slate-400">{o.source_run_id || 'Manual'}</td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(o.id)}
                      className="text-slate-400 hover:text-rose-600 p-1"
                      title="Remove from inventory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-400 font-sans">
                    No offcuts recorded yet. Save reusable offcuts from any floor run or add them above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
