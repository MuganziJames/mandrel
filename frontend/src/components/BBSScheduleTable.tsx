import React, { useState } from 'react';
import type { OptimizationResponse } from '../types';

interface Props {
  result: OptimizationResponse;
}

const ShapeDiagram: React.FC<{ code: string }> = ({ code }) => {
  if (code === '00') {
    return (
      <svg width={52} height={22} viewBox="0 0 52 22">
        <line x1={6} y1={11} x2={46} y2={11} stroke="#0F172A" strokeWidth={2.2} strokeLinecap="round" />
      </svg>
    );
  }
  if (code === '11') {
    return (
      <svg width={52} height={22} viewBox="0 0 52 22">
        <polyline
          points="8,18 8,6 46,6"
          fill="none"
          stroke="#0F172A"
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (code === '21') {
    return (
      <svg width={52} height={22} viewBox="0 0 52 22">
        <polyline
          points="8,18 8,6 44,6 44,18"
          fill="none"
          stroke="#0F172A"
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (code === '51') {
    return (
      <svg width={52} height={22} viewBox="0 0 52 22">
        <rect
          x={14}
          y={4}
          width={24}
          height={14}
          rx={2}
          fill="none"
          stroke="#059669"
          strokeWidth={2}
        />
        <line x1={14} y1={4} x2={19} y2={9} stroke="#059669" strokeWidth={1.8} />
      </svg>
    );
  }
  return <span className="font-mono text-[11px]">{code}</span>;
};

export const BBSScheduleTable: React.FC<Props> = ({ result }) => {
  const [memberFilter, setMemberFilter] = useState<string>('ALL');
  const members = Array.from(new Set(result.bars.map((b) => b.member_name)));

  const filtered =
    memberFilter === 'ALL'
      ? result.bars
      : result.bars.filter((b) => b.member_name === memberFilter);

  const totalWeight = filtered.reduce((s, b) => s + b.weight_kg, 0);

  return (
    <div className="p-5 overflow-y-auto h-full bg-slate-50">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              BS 8666:2020 Bar Bending Schedule
            </h3>
            <p className="text-xs text-slate-500">
              Showing {filtered.length} bar marks | Net Weight:{' '}
              <strong className="font-mono text-slate-800">{totalWeight.toFixed(1)} kg</strong>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMemberFilter('ALL')}
              className={`px-2.5 py-1 text-xs font-mono rounded border ${
                memberFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              All Beams
            </button>
            {members.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMemberFilter(m)}
                className={`px-2.5 py-1 text-xs font-mono rounded border ${
                  memberFilter === m
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-900 text-white font-mono text-[11px]">
              <tr>
                <th className="px-3 py-2.5">Member</th>
                <th className="px-3 py-2.5">Mark</th>
                <th className="px-3 py-2.5">Location</th>
                <th className="px-3 py-2.5">Type & Size</th>
                <th className="px-3 py-2.5 text-right">Mbrs</th>
                <th className="px-3 py-2.5 text-right">No./Mbr</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5 text-right">Cut Len (mm)</th>
                <th className="px-3 py-2.5 text-center">Shape</th>
                <th className="px-3 py-2.5">Dimensions (mm)</th>
                <th className="px-3 py-2.5 text-right">Weight (kg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((b) => (
                <tr key={`${b.member_name}-${b.bar_mark}`} className="hover:bg-blue-50/40">
                  <td className="px-3 py-2 font-mono font-bold text-slate-800">{b.member_name}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-blue-700">{b.bar_mark}</td>
                  <td className="px-3 py-2 text-slate-700">{b.location}</td>
                  <td className="px-3 py-2 font-mono font-bold">{b.type_size}</td>
                  <td className="px-3 py-2 font-mono text-right text-slate-500">
                    {b.member_quantity}
                  </td>
                  <td className="px-3 py-2 font-mono text-right text-slate-500">
                    {b.count_per_member}
                  </td>
                  <td className="px-3 py-2 font-mono text-right font-bold">{b.total_count}</td>
                  <td className="px-3 py-2 font-mono text-right font-semibold text-slate-900">
                    {b.cutting_length_mm.toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <div className="inline-flex flex-col items-center">
                      <ShapeDiagram code={b.shape_code} />
                      <span className="font-mono text-[10px] text-slate-500">{b.shape_code}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                    {Object.entries(b.dimensions_mm)
                      .map(([k, v]) => `${k}=${v}`)
                      .join(', ')}
                  </td>
                  <td className="px-3 py-2 font-mono text-right font-semibold">
                    {b.weight_kg.toFixed(1)}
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
