import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Search } from 'lucide-react';
import type { OptimizationResponse } from '../types';

interface Props {
  result: OptimizationResponse;
}

export const EurocodeAuditPanel: React.FC<Props> = ({ result }) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PASS' | 'WARN' | 'FAIL'>('ALL');

  const records = result.eurocode_audit.filter((rec) => {
    if (statusFilter !== 'ALL' && rec.status !== statusFilter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      rec.clause.toLowerCase().includes(q) ||
      rec.title.toLowerCase().includes(q) ||
      rec.member.toLowerCase().includes(q) ||
      rec.location.toLowerCase().includes(q) ||
      rec.result.toLowerCase().includes(q)
    );
  });

  const passCount = result.eurocode_audit.filter((r) => r.status === 'PASS').length;
  const warnCount = result.eurocode_audit.filter((r) => r.status === 'WARN').length;
  const failCount = result.eurocode_audit.filter((r) => r.status === 'FAIL').length;

  return (
    <div className="p-5 overflow-y-auto h-full bg-slate-50 space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Deterministic Eurocode 2 (EN 1992-1-1:2004) Audit Trace
          </h3>
          <p className="text-xs text-slate-500">
            Every calculation step, clause reference, and limit check is logged for licensed engineer review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Filter clause, beam, check..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-52 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-2.5 py-1 text-xs font-mono rounded border ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            All ({result.eurocode_audit.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('PASS')}
            className={`px-2.5 py-1 text-xs font-mono rounded border ${
              statusFilter === 'PASS'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            PASS ({passCount})
          </button>
          {warnCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('WARN')}
              className={`px-2.5 py-1 text-xs font-mono rounded border ${
                statusFilter === 'WARN'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              WARN ({warnCount})
            </button>
          )}
          {failCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('FAIL')}
              className={`px-2.5 py-1 text-xs font-mono rounded border ${
                statusFilter === 'FAIL'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              FAIL ({failCount})
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {records.map((rec, idx) => (
          <div
            key={idx}
            className="bg-white rounded-lg border border-slate-200 p-3.5 shadow-sm flex flex-col gap-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                  {rec.clause}
                </span>
                <span className="text-xs font-bold text-slate-900">{rec.title}</span>
                <span className="text-xs text-slate-500 font-mono">
                  — {rec.member} / {rec.location}
                </span>
              </div>

              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  rec.status === 'PASS'
                    ? 'bg-emerald-100 text-emerald-800'
                    : rec.status === 'WARN'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {rec.status === 'PASS' && <CheckCircle2 className="w-3.5 h-3.5" />}
                {rec.status === 'WARN' && <AlertTriangle className="w-3.5 h-3.5" />}
                {rec.status === 'FAIL' && <XCircle className="w-3.5 h-3.5" />}
                {rec.status}
              </span>
            </div>

            <div className="font-mono text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
              {rec.formula}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono pt-0.5">
              <span className="text-slate-900 font-semibold">{rec.result}</span>
              <span className="text-slate-500">Limit: {rec.limit}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
