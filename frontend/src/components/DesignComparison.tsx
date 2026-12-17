import { useState } from 'react';
import type { OptimizationRequest, OptimizationResponse } from '../types';

export function summarize(request: OptimizationRequest, result: OptimizationResponse, name: string) {
  const m = result.waste_metrics;
  const patterns = new Set(result.cutting_patterns.map(p =>
    JSON.stringify([p.diameter_mm, p.stock_length_mm, [...p.cuts_mm].sort((a,b) => a-b)])
  ));
  return {
    name, request, id: result.run_id, m,
    marks: new Set(result.bars.map(b => b.bar_mark)).size,
    shapes: new Set(result.bars.map(b => b.shape_code)).size,
    patterns: patterns.size,
    failures: result.eurocode_audit.filter(r => r.status === 'FAIL').length,
    warnings: result.eurocode_audit.filter(r => r.status === 'WARN').length,
    clashes: result.clashes.length,
  };
}

export type Design = ReturnType<typeof summarize>;
type Props = {
  current: Design | null;
  saved: Design[];
  onChange: (designs: Design[]) => void;
  onRestore: (request: OptimizationRequest) => void;
};

const format = (value: number) => value.toLocaleString('en-KE', { maximumFractionDigits: 2 });
const money = (d: Design) => d.m.currency + ' ' + format(d.m.grand_total_cost);
const rows: [string, (d: Design) => string | number][] = [
  ['Project', d => d.request.project_name],
  ['Members incl. repeats', d => d.request.members.reduce((n, b) => n + b.quantity, 0)],
  ['Stock length (m)', d => d.request.params.stock_length_mm / 1000],
  ['Steel required (kg)', d => format(d.m.total_required_weight_kg)],
  ['Steel purchased (kg)', d => format(d.m.total_optimized_purchased_kg)],
  ['Stock bars', d => format(d.m.total_stock_bars_optimized)],
  ['Waste incl. reusable', d => d.m.optimized_waste_pct.toFixed(2) + '%'],
  ['Scrap (kg)', d => format(d.m.true_scrap_kg)],
  ['Reusable ends (kg)', d => format(d.m.reusable_offcuts_kg)],
  ['Inventory reused (kg)', d => format(d.m.offcuts_reused_kg)],
  ['Bar marks', d => d.marks],
  ['Shape codes', d => d.shapes],
  ['Distinct cutting patterns', d => d.patterns],
  ['Steel / tonne', d => d.m.currency + ' ' + format(d.request.params.steel_price_per_tonne)],
  ['Fabrication / tonne', d => d.m.currency + ' ' + format(d.request.params.fabrication_cost_per_tonne ?? 0)],
  ['VAT', d => (d.request.params.vat_rate_pct ?? 0) + '%'],
  ['Total incl. VAT', money],
  ['Audit failures', d => d.failures],
  ['Audit warnings', d => d.warnings],
  ['Clash reports', d => d.clashes],
];

export function DesignComparison({ current, saved, onChange, onRestore }: Props) {
  const [name, setName] = useState('');
  const designs = current ? [...saved, current] : saved;
  const baseline = saved[0];
  const duplicate = saved.some(d => d.id === current?.id);
  const label = name.trim() || 'Option ' + current?.id.slice(0, 4);
  const nameTaken = [...saved.map(d => d.name), 'Current'].some(n => n.toLowerCase() === label.toLowerCase());
  const full = saved.length >= 3;
  return (
    <section className="h-full overflow-auto bg-slate-50 p-4 text-xs text-slate-700">
      <h2 className="text-base font-bold text-slate-900">Compare designs</h2>
      <p className="mt-1">Pin up to three results in this tab, then edit inputs to compare. Refreshing clears pins.</p>
      <form className="flex flex-wrap items-center gap-2 my-3" onSubmit={e => {
        e.preventDefault();
        if (!current || duplicate || full || nameTaken) return;
        onChange([...saved, { ...current, name: label }]);
        setName('');
      }}>
        <input aria-label="Design name" maxLength={40} value={name} onChange={e => setName(e.target.value)}
          placeholder="Design name (optional)" className="border rounded px-3 py-2" />
        <button disabled={!current || duplicate || full || nameTaken}
          className="bg-blue-700 text-white font-semibold rounded px-3 py-2 disabled:opacity-50">Pin current</button>
        <span role="status">{!current ? 'Waiting for valid, up-to-date results.' : full ? 'Remove a pin to add another.' :
          duplicate ? 'Pinned. Change inputs to try another design.' : nameTaken ? 'Choose a different name.' : ''}</span>
      </form>
      <p className="text-amber-900 mb-3">Engineering review required. Check project scope, rates and inventory before comparing totals.</p>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-right tabular-nums">
          <thead className="bg-slate-900 text-white"><tr>
            <th className="text-left p-3">Measure</th>
            {designs.map((d,i) => <th key={i} className="p-3 min-w-[155px] break-words">
              {d.name}{d === baseline && ' (baseline)'}
              {d !== current && <div className="mt-1 flex gap-3 justify-end font-normal">
                <button className="text-blue-200 underline" title="Replace inputs and recalculate using current inventory"
                  onClick={() => onRestore(structuredClone(d.request))}>Load copy</button>
                <button className="text-slate-300 underline" onClick={() => onChange(saved.filter(s => s !== d))}>Remove</button>
              </div>}
            </th>)}
          </tr></thead>
          <tbody>{rows.map(([title, value]) => <tr key={title} className="border-t even:bg-slate-50">
            <th scope="row" className="px-3 py-2 text-left font-medium">{title}</th>
            {designs.map((d,i) => <td key={i} className={'px-3 py-2 ' +
              (title === 'Total incl. VAT' ? 'font-bold bg-blue-50 ' : '') +
              (['Audit failures','Audit warnings','Clash reports'].includes(title) && value(d) ? 'text-rose-700 font-bold' : '')}>
              {value(d)}
              {title === 'Total incl. VAT' && baseline && d !== baseline && <div className="font-normal text-slate-600">
                {d.m.currency !== baseline.m.currency ? 'Different currencies' :
                  format(d.m.grand_total_cost - baseline.m.grand_total_cost) + ' vs baseline'}
              </div>}
            </td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="mt-2">Load copy replaces your inputs and recalculates with current inventory. Pin any changes you want to keep first.</p>
    </section>
  );
}
