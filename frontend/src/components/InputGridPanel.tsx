import React, { useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Plus, Trash2, Upload, Layers, Settings2, Copy } from 'lucide-react';
import type { BeamMemberInput, BeamSpanInput, OptimizationRequest } from '../types';
import { makeMember, type Issue } from '../validation';
import { NumField } from './NumField';

interface Props {
  request: OptimizationRequest;
  onChange: (next: OptimizationRequest) => void;
  activeMemberIdx: number;
  onSelectMember: (idx: number) => void;
  issues: Issue[];
}

const ALL_MAIN_DIAS = [10, 12, 16, 20, 25, 32];

export const InputGridPanel: React.FC<Props> = ({ request, onChange, activeMemberIdx, onSelectMember, issues }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const safeIdx = Math.min(activeMemberIdx, Math.max(0, request.members.length - 1));
  const activeMember: BeamMemberInput | undefined = request.members[safeIdx];
  const bad = useMemo(() => new Set(issues.map((i) => i.key)), [issues]);
  const memberIssueCount = (i: number) => issues.filter((x) => x.member === i).length;

  const updateParams = (patch: Partial<OptimizationRequest['params']>) =>
    onChange({ ...request, params: { ...request.params, ...patch } });

  const switchCurrency = (nextCurr: 'KES' | 'USD' | 'EUR') => {
    const curCurr = request.params.currency || 'USD';
    if (curCurr === nextCurr) return;
    const toUsd = curCurr === 'KES' ? 1 / 129 : curCurr === 'EUR' ? 1 / 0.92 : 1;
    const fromUsd = nextCurr === 'KES' ? 129 : nextCurr === 'EUR' ? 0.92 : 1;
    const usdPrice = (request.params.steel_price_per_tonne || 950) * toUsd;
    const nextPrice = nextCurr === 'KES' ? Math.round((usdPrice * fromUsd) / 1000) * 1000 : Math.round(usdPrice * fromUsd);
    updateParams({
      currency: nextCurr,
      steel_price_per_tonne: nextPrice,
      vat_rate_pct: nextCurr === 'KES' ? 16 : request.params.vat_rate_pct ?? 0,
    });
  };

  const toggleMainDia = (dia: number) => {
    const cur = request.params.preferred_main_diameters;
    const next = cur.includes(dia) ? cur.filter((d) => d !== dia) : [...cur, dia].sort((a, b) => a - b);
    if (next.length === 0) return;
    updateParams({ preferred_main_diameters: next });
  };

  const updateMember = (idx: number, patch: Partial<BeamMemberInput>) =>
    onChange({ ...request, members: request.members.map((m, i) => (i === idx ? { ...m, ...patch } : m)) });

  const setSpanNum = (spanIdx: number, field: keyof BeamSpanInput, n: number) => {
    if (!activeMember) return;
    updateMember(safeIdx, {
      spans: activeMember.spans.map((sp, i) => (i === spanIdx ? { ...sp, [field]: n } : sp)),
    });
  };

  const addSpan = () => {
    if (!activeMember) return;
    const last = activeMember.spans[activeMember.spans.length - 1];
    updateMember(safeIdx, {
      spans: [...activeMember.spans, { ...last, span_id: `S${activeMember.spans.length + 1}` }],
    });
  };

  const removeSpan = (spanIdx: number) => {
    if (!activeMember || activeMember.spans.length <= 1) return;
    updateMember(safeIdx, { spans: activeMember.spans.filter((_, i) => i !== spanIdx) });
  };

  const addMember = () => {
    const used = new Set(request.members.map((m) => m.member_name));
    let n = request.members.length + 1;
    while (used.has(`B${n}`)) n++;
    onChange({ ...request, members: [...request.members, { ...makeMember(n), placement: request.members[0]?.placement }] });
    onSelectMember(request.members.length);
  };

  const duplicateMember = (idx: number) => {
    const src = request.members[idx];
    const used = new Set(request.members.map((m) => m.member_name));
    let n = request.members.length + 1;
    while (used.has(`B${n}`)) n++;
    const copy: BeamMemberInput = JSON.parse(JSON.stringify(src));
    copy.member_name = `B${n}`;
    onChange({ ...request, members: [...request.members, copy] });
    onSelectMember(request.members.length);
  };

  const removeMember = (idx: number) => {
    const next = request.members.filter((_, i) => i !== idx);
    onChange({ ...request, members: next });
    onSelectMember(Math.max(0, Math.min(idx, next.length - 1)));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target?.result as ArrayBuffer), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]]);
        if (!rows.length) return;
        const grouped = new Map<string, { qty: number; spans: BeamSpanInput[] }>();
        rows.forEach((r, idx) => {
          const mName = String(r.member_name ?? r.Member ?? r.Beam ?? 'B1').trim();
          const qty = Number(r.quantity ?? r.Qty ?? 1) || 1;
          const span: BeamSpanInput = {
            span_id: String(r.span_id ?? r.Span ?? `S${idx + 1}`),
            clear_span_mm: Number(r.clear_span_mm ?? r.Span_mm ?? r.L_mm ?? 5000),
            left_support_width_mm: Number(r.left_support_width_mm ?? r.SupL_mm ?? 400),
            right_support_width_mm: Number(r.right_support_width_mm ?? r.SupR_mm ?? 400),
            width_mm: Number(r.width_mm ?? r.b_mm ?? 300),
            depth_mm: Number(r.depth_mm ?? r.h_mm ?? 550),
            m_sagging_knm: Number(r.m_sagging_knm ?? r.M_sag ?? 150),
            m_hogging_left_knm: Number(r.m_hogging_left_knm ?? r.M_hog_L ?? 60),
            m_hogging_right_knm: Number(r.m_hogging_right_knm ?? r.M_hog_R ?? 180),
            v_ed_left_kn: Number(r.v_ed_left_kn ?? r.V_L ?? 140),
            v_ed_right_kn: Number(r.v_ed_right_kn ?? r.V_R ?? 160),
          };
          if (!grouped.has(mName)) grouped.set(mName, { qty, spans: [] });
          grouped.get(mName)!.spans.push(span);
        });
        const imported = Array.from(grouped.entries()).map(([member_name, v]) => ({
          member_name,
          quantity: v.qty,
          spans: v.spans,
        }));
        if (imported.length) {
          onChange({ ...request, members: imported });
          onSelectMember(0);
        }
      } catch (err) {
        console.error('Import parse error:', err);
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const lbl = 'block text-[10px] font-medium text-slate-500';

  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 overflow-y-auto">
      <div className="p-4 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <Settings2 className="w-3.5 h-3.5 text-orange-500" />
            Design Parameters (EN 1992-1-1)
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 text-xs font-medium text-orange-700 hover:text-orange-900 bg-orange-50 hover:bg-orange-100 px-2 py-1 rounded border border-orange-200 transition"
            title="Import beam forces from ETABS/Prokon CSV or Excel"
          >
            <Upload className="w-3 h-3" />
            Import CSV/XLSX
          </button>
          <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleFileUpload} className="hidden" />
        </div>

        <div className="mb-3">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Project Name</label>
          <input
            type="text"
            value={request.project_name}
            onChange={(e) => onChange({ ...request, project_name: e.target.value })}
            className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          <div>
            <label className={lbl}>f_ck (MPa)</label>
            <NumField value={request.params.fck_mpa} error={bad.has('p.fck_mpa')} onValue={(n) => updateParams({ fck_mpa: n })} />
          </div>
          <div>
            <label className={lbl}>f_yk (MPa)</label>
            <NumField value={request.params.fyk_mpa} error={bad.has('p.fyk_mpa')} onValue={(n) => updateParams({ fyk_mpa: n })} />
          </div>
          <div>
            <label className={lbl}>Cover (mm)</label>
            <NumField value={request.params.cover_mm} error={bad.has('p.cover_mm')} onValue={(n) => updateParams({ cover_mm: n })} />
          </div>
          <div>
            <label className={lbl}>Stock Len (mm)</label>
            <NumField value={request.params.stock_length_mm} step={1000} error={bad.has('p.stock_length_mm')} onValue={(n) => updateParams({ stock_length_mm: n })} />
          </div>
          <div>
            <label className={lbl}>Links Dia (mm)</label>
            <select
              value={request.params.link_diameter_mm}
              onChange={(e) => updateParams({ link_diameter_mm: Number(e.target.value) })}
              className="w-full mt-0.5 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
            >
              <option value={8}>H8</option>
              <option value={10}>H10</option>
              <option value={12}>H12</option>
            </select>
          </div>
          <div>
            <label className={lbl}>Currency</label>
            <select
              value={request.params.currency || 'USD'}
              onChange={(e) => switchCurrency(e.target.value as 'KES' | 'USD' | 'EUR')}
              className="w-full mt-0.5 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded font-semibold"
            >
              <option value="KES">KES (KSh)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>
          <div>
            <label className={lbl}>Steel ({request.params.currency || 'USD'}/t)</label>
            <NumField value={request.params.steel_price_per_tonne} error={bad.has('p.steel_price_per_tonne')} onValue={(n) => updateParams({ steel_price_per_tonne: n })} />
          </div>
          <div>
            <label className={lbl}>VAT (%)</label>
            <NumField value={request.params.vat_rate_pct ?? 0} onValue={(n) => updateParams({ vat_rate_pct: Number.isFinite(n) ? n : 0 })} />
          </div>
          <div>
            <label className={lbl}>Storey Ht (mm)</label>
            <NumField value={request.params.storey_height_mm ?? 3200} step={100} onValue={(n) => updateParams({ storey_height_mm: Number.isFinite(n) ? n : 3200 })} />
          </div>
          <div className="col-span-2 flex items-end pb-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={request.params.include_columns !== false}
                onChange={(e) => updateParams({ include_columns: e.target.checked })}
                className="rounded text-orange-500"
              />
              Detail supporting columns (pillars)
            </label>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-medium text-slate-500 mb-1">Allowed Main Bar Diameters (Whole-Floor Pool)</label>
          <div className="flex flex-wrap gap-1.5">
            {ALL_MAIN_DIAS.map((dia) => {
              const active = request.params.preferred_main_diameters.includes(dia);
              return (
                <button
                  key={dia}
                  type="button"
                  onClick={() => toggleMainDia(dia)}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded border transition ${
                    active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-300 hover:border-slate-400'
                  }`}
                >
                  H{dia}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="px-4 pt-3 pb-2 border-b border-slate-200 bg-white">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <Layers className="w-3.5 h-3.5 text-orange-500" />
            Floor Beams ({request.members.reduce((s, m) => s + (Number.isFinite(m.quantity) ? m.quantity : 0), 0)} total)
          </div>
          <button
            type="button"
            onClick={addMember}
            className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 rounded shadow-sm"
          >
            <Plus className="w-3 h-3" /> Add Beam
          </button>
        </div>

        {request.members.length === 0 ? (
          <div className="text-xs text-slate-400 py-1">No beams. Click “Add Beam” to start.</div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {request.members.map((m, idx) => {
              const n = memberIssueCount(idx);
              const sel = idx === safeIdx;
              return (
                <div
                  key={idx}
                  onClick={() => onSelectMember(idx)}
                  className={`cursor-pointer inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md text-xs font-medium border transition ${
                    sel ? 'bg-slate-900 text-white border-slate-900 shadow-sm' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  } ${n > 0 && !sel ? 'border-rose-300 bg-rose-50' : ''}`}
                >
                  <span className="font-mono font-semibold">{m.member_name || '—'}</span>
                  <span className={`text-[10px] ${sel ? 'text-slate-300' : 'text-slate-400'}`}>×{Number.isFinite(m.quantity) ? m.quantity : '?'}</span>
                  {n > 0 && <span className="px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold">{n}</span>}
                  <button
                    type="button"
                    title={`Delete ${m.member_name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeMember(idx);
                    }}
                    className={`p-0.5 rounded ${sel ? 'hover:bg-rose-500/80' : 'text-slate-400 hover:text-rose-600 hover:bg-rose-100'}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeMember && (
        <div className="p-4 flex-1">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 mb-3 items-end">
            <div>
              <label className={lbl}>Beam Mark</label>
              <input
                type="text"
                value={activeMember.member_name}
                onChange={(e) => updateMember(safeIdx, { member_name: e.target.value })}
                className={`w-full mt-0.5 px-2 py-1 text-xs font-mono font-semibold border rounded focus:outline-none focus:ring-2 ${
                  bad.has(`m${safeIdx}.name`) ? 'border-rose-500 bg-rose-50 focus:ring-rose-400' : 'border-slate-300 focus:ring-orange-400'
                }`}
              />
            </div>
            <div>
              <label className={lbl}>Identical Beams (Qty)</label>
              <NumField value={activeMember.quantity} error={bad.has(`m${safeIdx}.qty`)} onValue={(n) => updateMember(safeIdx, { quantity: n })} />
            </div>
            <button
              type="button"
              onClick={() => duplicateMember(safeIdx)}
              title="Duplicate this beam"
              className="p-1.5 mb-0.5 rounded border border-slate-300 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded border border-sky-200 bg-sky-50 p-2 space-y-2 text-xs">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={!!activeMember.placement} onChange={e =>
                onChange({ ...request, members: request.members.map(m => ({
                  ...m, placement: e.target.checked ? { x_mm: 0, y_mm: 0, z_mm: 0, axis: 'X' } : null
                })) })} />
              Coordinate grid for all beams
            </label>
            {activeMember.placement && <>
              <p>Place each beam once (Qty 1). All start at zero. Enter the first column centre in mm. Y is soffit elevation.</p>
              <div className="grid grid-cols-4 gap-1">
                {(['x_mm','y_mm','z_mm'] as const).map(key => <label key={key}>{key[0].toUpperCase()}
                  <NumField value={activeMember.placement![key]} onValue={v =>
                    updateMember(safeIdx, {placement: {...activeMember.placement!, [key]: v}})} />
                </label>)}
                <label>Axis
                  <select className="block w-full border rounded p-1" value={activeMember.placement.axis}
                    onChange={e => updateMember(safeIdx, {placement: {...activeMember.placement!, axis: e.target.value as 'X'|'Z'}})}>
                    <option value="X">+X</option><option value="Z">+Z</option>
                  </select>
                </label>
              </div>
              <select aria-label="Snap to column" value="" className="w-full border rounded p-1" onChange={e => {
                const [x_mm,y_mm,z_mm] = e.target.value.split(',').map(Number);
                updateMember(safeIdx, {placement: {...activeMember.placement!, x_mm,y_mm,z_mm}});
              }}>
                <option value="" disabled>Snap start to another column...</option>
                {request.members.flatMap((m,i) => {
                  const p = m.placement;
                  if (i === safeIdx || !p) return [];
                  let cursor = -m.spans[0].left_support_width_mm / 2;
                  return [m.spans[0].left_support_width_mm, ...m.spans.map((s,j) =>
                    Math.max(s.right_support_width_mm, m.spans[j+1]?.left_support_width_mm ?? 0))].map((w,j) => {
                    const offset = cursor + w / 2;
                    cursor += w + (m.spans[j]?.clear_span_mm ?? 0);
                    const xyz = [p.x_mm + (p.axis === 'X' ? offset : 0), p.y_mm, p.z_mm + (p.axis === 'Z' ? offset : 0)];
                    return <option key={i+'-'+j} disabled={!xyz.every(Number.isInteger)} value={xyz.join(',')}>
                      {m.member_name} / C{j+1} ({xyz.join(', ')})
                    </option>;
                  });
                })}
              </select>
              <p>Coincident centres share one column. Snapping copies coordinates. Recheck joints after span edits. Turning off clears placements.</p>
            </>}
          </div>
          <div className="space-y-3">
            {activeMember.spans.map((sp, sIdx) => {
              const k = (f: string) => `m${safeIdx}.s${sIdx}.${f}`;
              const F = (f: keyof BeamSpanInput, label: string, tone = 'border-slate-300', labelCls = '') => (
                <div>
                  <label className={`text-[10px] ${labelCls || 'text-slate-500'}`}>{label}</label>
                  <NumField
                    value={sp[f] as number}
                    tone={tone}
                    error={bad.has(k(f))}
                    onValue={(n) => setSpanNum(sIdx, f, n)}
                  />
                </div>
              );
              const spanBad = issues.some((i) => i.key.startsWith(`m${safeIdx}.s${sIdx}.`));
              return (
                <div
                  key={sIdx}
                  className={`p-3 rounded-lg border ${spanBad ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-slate-50/70'}`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold bg-slate-800 text-white rounded">{sp.span_id}</span>
                      <span className="text-[11px] text-slate-500">
                        {sp.width_mm}×{sp.depth_mm} mm | L={sp.clear_span_mm} mm
                      </span>
                    </div>
                    {activeMember.spans.length > 1 && (
                      <button type="button" onClick={() => removeSpan(sIdx)} className="text-slate-400 hover:text-red-600 p-0.5" title="Delete span">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {F('clear_span_mm', 'Clear Span (mm)')}
                    {F('width_mm', 'Width b (mm)')}
                    {F('depth_mm', 'Depth h (mm)')}
                    {F('m_sagging_knm', 'M_sag (kNm)', 'border-blue-200', 'text-blue-700 font-medium')}
                    {F('m_hogging_left_knm', 'M_hog L (kNm)', 'border-rose-200', 'text-rose-700 font-medium')}
                    {F('m_hogging_right_knm', 'M_hog R (kNm)', 'border-rose-200', 'text-rose-700 font-medium')}
                    {F('v_ed_left_kn', 'V_Ed L (kN)', 'border-emerald-200', 'text-emerald-700 font-medium')}
                    {F('v_ed_right_kn', 'V_Ed R (kN)', 'border-emerald-200', 'text-emerald-700 font-medium')}
                    <div />
                    {F('left_support_width_mm', 'Support L (mm)')}
                    {F('right_support_width_mm', 'Support R (mm)')}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addSpan}
            className="mt-3 w-full py-2 border border-dashed border-slate-300 hover:border-orange-400 hover:bg-orange-50/40 rounded-lg text-xs font-medium text-slate-600 hover:text-orange-700 flex items-center justify-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" /> Add Continuous Span to {activeMember.member_name}
          </button>
        </div>
      )}
    </div>
  );
};
