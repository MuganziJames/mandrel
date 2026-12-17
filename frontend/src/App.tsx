import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  Play,
  Download,
  Truck,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Cpu,
  Ruler,
  Scissors,
  Table2,
  ShieldCheck,
  Loader2,
  ChevronDown,
  AlertTriangle,
  X,
  Plus,
  Box,
  Recycle,
  FolderKanban,
  Columns3,
} from 'lucide-react';
import { formatApiError, makeMember, validateRequest } from './validation';
import { ServiceError, fetchPresets, getExportUrl, runOptimization } from './api';
import './responsive.css';
import { InputGridPanel } from './components/InputGridPanel';
import { BeamViewport } from './components/BeamViewport';
import { Beam3DViewport } from './components/Beam3DViewport';
import { CuttingStockDashboard } from './components/CuttingStockDashboard';
import { BBSScheduleTable } from './components/BBSScheduleTable';
import { EurocodeAuditPanel } from './components/EurocodeAuditPanel';
import { OffcutInventoryPanel } from './components/OffcutInventoryPanel';
import { ProjectsDashboardModal } from './components/ProjectsDashboardModal';
import { RFQModal } from './components/RFQModal';
import type { OptimizationRequest, OptimizationResponse, PresetItem } from './types';

import { DesignComparison, summarize, type Design } from './components/DesignComparison';

type TabKey = 'viewport' | 'view3d' | 'cutting' | 'offcuts' | 'bbs' | 'audit' | 'compare';

const views = [
  { key: 'viewport', label: '2D Drawing', icon: Ruler },
  { key: 'view3d', label: '3D Cage', icon: Box },
  { key: 'cutting', label: 'Cutting & Cost', icon: Scissors },
  { key: 'compare', label: 'Compare', icon: Columns3 },
  { key: 'offcuts', label: 'Offcut Inventory', icon: Recycle },
  { key: 'bbs', label: 'BS 8666', icon: Table2 },
  { key: 'audit', label: 'EC2 Audit', icon: ShieldCheck },
] as const;

export default function App() {
  const [saved, setSaved] = useState<Design[]>([]);
  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [request, setRequest] = useState<OptimizationRequest | null>(null);
  const [result, setResult] = useState<OptimizationResponse | null>(null);
  const [activeMemberIdx, setActiveMemberIdx] = useState(0);
  const [mobileInputs, setMobileInputs] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('viewport');
  const [loading, setLoading] = useState(false);
  const [presetId, setPresetId] = useState('');
  const [resultKey, setResultKey] = useState('');
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [apiErrors, setApiErrors] = useState<string[]>([]);
  const [errorsDismissed, setErrorsDismissed] = useState(false);
  const reqCounter = useRef(0);
  const pendingRun = useRef<number>();
  const issues = useMemo(() => (request ? validateRequest(request) : []), [request]);
  const [showDownloads, setShowDownloads] = useState(false);
  const [showRFQ, setShowRFQ] = useState(false);
  const [showProjects, setShowProjects] = useState(false);

  const executeOptimize = async (payload: OptimizationRequest) => {
    const id = ++reqCounter.current;
    setLoading(true);
    setApiErrors([]);
    setServiceUnavailable(false);
    try {
      const res = await runOptimization(payload);
      if (id !== reqCounter.current) return;
      setResult(res);
      setResultKey(JSON.stringify(payload));
    } catch (err) {
      if (id !== reqCounter.current) return;
      setServiceUnavailable(err instanceof ServiceError);
      setApiErrors(formatApiError(err instanceof Error ? err.message : 'Optimization failed'));
      setErrorsDismissed(false);
    } finally {
      if (id === reqCounter.current) setLoading(false);
    }
  };

  // Auto re-run (debounced) whenever inputs change and are valid
  useEffect(() => {
    if (!request) return;
    if (request.members.length === 0) {
      reqCounter.current++;
      setResult(null);
      setLoading(false);
      return;
    }
    if (issues.length > 0) return;
    pendingRun.current = window.setTimeout(() => executeOptimize(request), 600);
    return () => window.clearTimeout(pendingRun.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  useEffect(() => {
    fetchPresets()
      .then((list) => {
        setPresets(list);
        if (list.length > 0) {
          setRequest(list[0].payload);
          setPresetId(list[0].id);
        }
      })
      .catch((err) => setApiErrors([`Cannot reach the Mandrel API: ${err.message}`]));
  }, []);

  const handlePresetChange = (presetId: string) => {
    setPresetId(presetId);
    const found = presets.find((p) => p.id === presetId);
    if (!found) return;
    setRequest(found.payload);
    setActiveMemberIdx(0);
  };

  const names = new Set(request?.members.map((m) => m.member_name) ?? []);
  const viewResult = result ? { ...result, members_geometry: result.members_geometry.filter((g) => names.has(g.member_name)) } : null;
  const outdated = !!result && JSON.stringify(request) !== resultKey;
  const stale = issues.length > 0 || loading || outdated || apiErrors.length > 0;

  const selectedMemberName =
    request?.members[Math.min(activeMemberIdx, Math.max(0, (request?.members.length ?? 1) - 1))]
      ?.member_name ?? 'B1';

  const drawer = useRef<HTMLDialogElement>(null);
  const closeMenu = () => drawer.current?.close();
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 960px)');
    const handleChange = () => {
      drawer.current?.close();
      setShowDownloads(false);
    };
    desktop.addEventListener('change', handleChange);
    return () => desktop.removeEventListener('change', handleChange);
  }, []);

  const presetPicker = presets.length > 0 && (
            <select
              onChange={(e) => { handlePresetChange(e.target.value); closeMenu(); }}
              aria-label="Project preset"
              value={presetId}
              title={presets.find((p) => p.id === presetId)?.description}
              className="hidden lg:block ml-3 max-w-[340px] bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              <option value="" disabled>Loaded design</option>
              {Array.from(new Set(presets.map((p) => p.group))).map((g) => (
                <optgroup key={g} label={g}>
                  {presets
                    .filter((p) => p.group === g)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          );
  const runDisabled = !request || loading || issues.length > 0 || request.members.length === 0;
  const runNow = () => {
    if (!request || runDisabled) return;
    // A manual run replaces the scheduled run for these same inputs.
    window.clearTimeout(pendingRun.current);
    closeMenu();
    setMobileInputs(false);
    executeOptimize(request);
  };

  const actions = (
    <>
      <button
        type="button"
        onClick={() => { closeMenu(); setShowProjects(true); }}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-medium transition"
        title="Saved Projects & Revision Comparison"
      >
        <FolderKanban className="w-3.5 h-3.5 text-orange-400" />
        Projects
      </button>

      {/* Run Optimize CTA */}
      <button
        type="button"
        disabled={runDisabled}
        onClick={runNow}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Play className="w-3.5 h-3.5 fill-current" />
        )}
        Optimize<span className="action-detail">&amp; Detail</span>
      </button>

      {/* Free Engineering Deliverables Dropdown */}
      {result && (
        <div className="relative">
          <button
            type="button"
            disabled={stale}
            onClick={() => setShowDownloads((v) => !v)}
            title={stale ? 'Results are out of date. Wait for the recalculation to finish.' : undefined}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-medium transition disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span className="action-detail">Free</span> Exports
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          </button>

          {showDownloads && (
            <div
              className="absolute right-0 mt-1.5 w-64 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs"
              onMouseLeave={() => { if (!drawer.current?.open) setShowDownloads(false); }}
            >
              <a
                href={getExportUrl(result.run_id, 'dxf')}
                className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50"
              >
                <FileCode2 className="w-4 h-4 text-blue-600" />
                <div>
                  <div className="font-semibold">AutoCAD Drawing (.dxf)</div>
                  <div className="text-[10px] text-slate-500">Layered elevation & sections</div>
                </div>
              </a>
              <a
                href={getExportUrl(result.run_id, 'bbs-pdf')}
                className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50"
              >
                <FileText className="w-4 h-4 text-rose-600" />
                <div>
                  <div className="font-semibold">BS 8666 Schedule & Cut Plan (.pdf)</div>
                  <div className="text-[10px] text-slate-500">Ready for site & fabrication</div>
                </div>
              </a>
              <a
                href={getExportUrl(result.run_id, 'calc-pdf')}
                className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="font-semibold">Eurocode 2 Calc Sheet (.pdf)</div>
                  <div className="text-[10px] text-slate-500">Clause-by-clause audit report</div>
                </div>
              </a>
              <a
                href={getExportUrl(result.run_id, 'bbs-xlsx')}
                className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-4 h-4 text-green-700" />
                <div>
                  <div className="font-semibold">Excel Bar Schedule (.xlsx)</div>
                  <div className="text-[10px] text-slate-500">Editable QS / procurement sheet</div>
                </div>
              </a>
              <div className="my-1 border-t border-slate-100" />
              <a
                href={getExportUrl(result.run_id, 'bvbs')}
                className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50"
              >
                <Cpu className="w-4 h-4 text-amber-600" />
                <div>
                  <div className="font-semibold">CNC Machine Feed (BVBS .abs)</div>
                  <div className="text-[10px] text-slate-500">Direct automated bend-line ASCII</div>
                </div>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Revenue Trigger CTA */}
      {result && (
        <button
          type="button"
          disabled={stale}
          onClick={() => { closeMenu(); setShowRFQ(true); }}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shadow-sm transition disabled:opacity-40"
        >
          <Truck className="w-3.5 h-3.5" />
          <span className="action-detail">Request a quote</span><span className="compact-quote hidden">Quote</span>
        </button>
      )}
    </>
  );

  return (
    <div data-inputs={mobileInputs} className="workspace h-screen flex flex-col overflow-hidden bg-slate-100">
      <div className="phone-bar">
        <button type="button" aria-label="Open workspace menu" aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}><Menu size={23}/></button>
        <a href="/" className="font-bold tracking-tight text-sm">MANDREL</a>
        <div className="phone-switch">
          <button aria-pressed={mobileInputs} onClick={() => setMobileInputs(true)}>Inputs</button>
          <button aria-pressed={!mobileInputs} onClick={() => setMobileInputs(false)}>Results</button>
        </div>
      </div>
      <dialog ref={drawer} aria-label="Workspace menu" className="phone-drawer"
        onClose={() => setShowDownloads(false)}
        onClick={e => { if (e.target === e.currentTarget) closeMenu(); }}>
        <div className="min-h-full p-4">
          <div className="flex items-center justify-between">
            <strong className="text-lg">Workspace</strong>
            <button aria-label="Close menu" onClick={closeMenu}><X size={20}/></button>
          </div>
          <div className="phone-label">Project preset</div>
          {presetPicker}
          <div className="phone-label">Workspace views</div>
          <nav>
            <button aria-pressed={mobileInputs} onClick={() => { setMobileInputs(true); closeMenu(); }}>
              <FileSpreadsheet size={18}/> Design inputs
            </button>
            {views.map(({key, label, icon: Icon}) => (
              <button key={key} aria-pressed={!mobileInputs && activeTab === key}
                onClick={() => { setMobileInputs(false); setActiveTab(key); closeMenu(); }}>
                <Icon size={18}/>{label}
              </button>
            ))}
          </nav>
          <div className="phone-label">Project actions</div>
          <div className="phone-actions">{actions}</div>
        </div>
      </dialog>
      <header className="workspace-header h-14 bg-slate-950 text-white px-4 flex items-center justify-between gap-3 shrink-0 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-lg bg-white overflow-hidden shadow ring-1 ring-orange-500/60 shrink-0">
              <img src="/logo.jpg" alt="Mandrel" className="max-w-none w-[88px] pointer-events-none select-none" style={{ marginLeft: -24, marginTop: -16 }} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <a href="/" className="font-bold tracking-tight text-sm" title="Mandrel home">MANDREL</a>
                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-800 text-orange-400 border border-slate-700">
                  EN 1992-1-1 · BS 8666
                </span>
              </div>
              <div className="text-[10px] text-slate-400 hidden sm:block">
                Free reinforcement detailing, optimization and steel procurement.
              </div>
            </div>
          </div>

          {presetPicker}
        </div>

        <div className="workspace-actions flex items-center gap-2">
          {actions}
        </div>
      </header>

      {apiErrors.length > 0 && !errorsDismissed && (
        <div className="mx-4 mt-3 rounded-xl border border-rose-300 bg-rose-50 shadow-sm shrink-0">
          <div className="flex items-start gap-3 p-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-rose-900">{!request ? 'Could not load the workspace' :
                serviceUnavailable ? 'Unable to calculate. Your inputs are still here.' : 'Check your design inputs'}</div>
              <ul className="mt-1 space-y-0.5 text-xs text-rose-800 list-disc pl-4">
                {apiErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              {serviceUnavailable && request && (
                <button type="button" disabled={runDisabled} onClick={runNow}
                  className="mt-2 rounded bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  Retry optimization
                </button>
              )}
            </div>
            <button type="button" aria-label="Dismiss error" onClick={() => setErrorsDismissed(true)} className="text-rose-500 hover:text-rose-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {issues.length > 0 && request && request.members.length > 0 && (
        <div className="mx-4 mt-3 rounded-xl border border-amber-300 bg-amber-50 shadow-sm shrink-0 max-h-40 overflow-y-auto">
          <div className="flex items-start gap-3 p-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-amber-900">
                {issues.length} input {issues.length === 1 ? 'issue' : 'issues'} to fix. Fields are highlighted in red; results update automatically once fixed.
              </div>
              <ul className="mt-1 space-y-0.5 text-xs text-amber-900">
                {issues.map((i) => (
                  <li key={i.key}>
                    <button
                      type="button"
                      onClick={() => i.member >= 0 && setActiveMemberIdx(i.member)}
                      className="text-left hover:underline"
                    >
                      • {i.message}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Left Input Grid */}
        <aside id="workspace-inputs" className="w-[380px] xl:w-[430px] shrink-0 h-full">
          {request ? (
            <InputGridPanel
              request={request}
              onChange={setRequest}
              activeMemberIdx={activeMemberIdx}
              onSelectMember={setActiveMemberIdx}
              issues={issues}
            />
          ) : (
            <div className="p-6 text-xs text-slate-500">Loading design workspace...</div>
          )}
          <footer className="phone-run">
            <button type="button" disabled={runDisabled} onClick={runNow}
              className="flex items-center justify-center gap-2 w-full rounded-lg bg-orange-400 text-slate-950 text-sm font-bold disabled:opacity-60">
              {loading ? <Loader2 size={18} className="animate-spin"/> : <Play size={17} fill="currentColor"/>}
              {loading ? 'Optimizing...' : 'Optimize & Detail'}
            </button>
          </footer>
        </aside>

        {/* Right Live Output Area */}
        <main className="flex-1 flex flex-col min-w-0 h-full">
          <button className="phone-view" onClick={() => drawer.current?.showModal()} aria-haspopup="dialog">
            {views.find(view => view.key === activeTab)?.label} <ChevronDown size={16}/>
            <span className="ml-auto truncate text-xs font-normal">
              {outdated ? 'Out of date' : loading ? 'Calculating...' : request?.project_name}
            </span>
          </button>
          <div className="workspace-tabs px-4 bg-white border-b border-slate-200 flex items-center flex-wrap justify-between gap-2 shrink-0 overflow-x-auto whitespace-nowrap">
            <div className="flex items-center gap-1">
              {views.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={activeTab === key}
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold border-b-2 transition ${
                    activeTab === key
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {result && (
              <div className="hidden md:flex items-center gap-2 text-[11px] font-mono">
                {outdated && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-semibold">
                    Out of date, recalculating…
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                  Std: {result.waste_metrics.naive_waste_pct.toFixed(1)}%
                </span>
                <span className="text-slate-400">→</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                  Mandrel: {result.waste_metrics.optimized_waste_pct.toFixed(1)}% (Save{' '}
                  {result.waste_metrics.steel_saved_kg.toLocaleString()} kg)
                </span>
              </div>
            )}
          </div>

          {/* Active Tab Content */}
          <div className="flex-1 min-h-0">
            {activeTab === 'compare' && (saved.length > 0 || !!request?.members.length) ? (
              <DesignComparison
                current={request && result && !stale && !apiErrors.length ? summarize(request, result, 'Current') : null}
                saved={saved}
                onChange={setSaved}
                onRestore={copy => {
                  setRequest(copy);
                  setPresetId('');
                  setActiveMemberIdx(0);
                  setResultKey('');
                }}
              />
            ) : request && request.members.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500">
                <img src="/logo.jpg" alt="" className="w-40 opacity-90" />
                <div className="text-sm">No beams on this floor yet.</div>
                <button
                  type="button"
                  onClick={() => {
                    setRequest({ ...request, members: [makeMember(1)] });
                    setActiveMemberIdx(0);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-semibold shadow"
                >
                  <Plus className="w-4 h-4" /> Add your first beam
                </button>
              </div>
            ) : !result || !viewResult ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 gap-2">
                {!request && apiErrors.length > 0 ? (
                  <button className="rounded bg-slate-900 px-4 py-2 text-white" onClick={() => window.location.reload()}>
                    Retry connection
                  </button>
                ) : apiErrors.length > 0 ? 'No new results available.' :
                  issues.length > 0 ? 'Fix the highlighted inputs to see results.' : (<><Loader2 className="w-4 h-4 animate-spin" /> Running Eurocode 2 & HiGHS MILP solver...</>)}
              </div>
            ) : (
              <>
                {activeTab === 'viewport' && (
                  <BeamViewport
                    result={viewResult}
                    selectedMemberName={selectedMemberName}
                    onSelectMemberName={(name) => {
                      const idx = request?.members.findIndex((m) => m.member_name === name) ?? 0;
                      if (idx >= 0) setActiveMemberIdx(idx);
                    }}
                  />
                )}
                {activeTab === 'view3d' && (
                  <Beam3DViewport
                    result={viewResult}
                    selectedMemberName={selectedMemberName}
                    onSelectMemberName={(name) => {
                      const idx = request?.members.findIndex((m) => m.member_name === name) ?? 0;
                      if (idx >= 0) setActiveMemberIdx(idx);
                    }}
                  />
                )}
                {activeTab === 'cutting' && <CuttingStockDashboard result={result} />}
                {activeTab === 'offcuts' && request && (
                  <OffcutInventoryPanel
                    stale={stale || !!apiErrors.length}
                    request={request}
                    result={result}
                    onChangeRequest={setRequest}
                  />
                )}
                {activeTab === 'bbs' && <BBSScheduleTable result={result} />}
                {activeTab === 'audit' && <EurocodeAuditPanel result={result} />}
              </>
            )}
          </div>
        </main>
      </div>

      {showRFQ && result && !stale && <RFQModal key={result.run_id} result={result} onClose={() => setShowRFQ(false)} />}
      {showProjects && (
        <ProjectsDashboardModal
          onLoadProject={(req) => {
            setRequest(req);
            setPresetId('');
            setActiveMemberIdx(0);
          }}
          onClose={() => setShowProjects(false)}
        />
      )}
    </div>
  );
}
