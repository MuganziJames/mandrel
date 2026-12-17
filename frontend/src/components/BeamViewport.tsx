import React, { useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Eye, Info } from 'lucide-react';
import type { DetailedBar, OptimizationResponse } from '../types';

interface Props {
  result: OptimizationResponse;
  selectedMemberName: string;
  onSelectMemberName: (name: string) => void;
}

export const BeamViewport: React.FC<Props> = ({
  result,
  selectedMemberName,
  onSelectMemberName,
}) => {
  const [zoom, setZoom] = useState(1.0);
  const [showStirrups, setShowStirrups] = useState(true);
  const [selectedBar, setSelectedBar] = useState<DetailedBar | null>(null);

  const geom =
    result.members_geometry.find((m) => m.member_name === selectedMemberName) ??
    result.members_geometry[0];

  if (!geom) return null;

  const memberBars = result.bars.filter(
    (b) =>
      b.member_name === geom.member_name &&
      (b.role === 'bottom_main' ||
        b.role === 'bottom_curtailed' ||
        b.role === 'top_support' ||
        b.role === 'top_hanger')
  );
  const memberLinks = result.bars.filter(
    (b) => b.member_name === geom.member_name && b.role === 'link'
  );
  const memberZones = result.stirrup_zones.filter((z) => z.member_name === geom.member_name);

  // SVG coordinate scaling: fit total beam length nicely
  const padX = 70;
  const padTop = 95;
  const padBottom = 115;
  const scaleX = 960 / Math.max(geom.total_length_mm, 4000);
  // Exaggerate vertical scale slightly for crisp readability of layers
  const beamPxH = Math.max(130, Math.min(200, geom.max_depth_mm * 0.28));
  const scaleY = beamPxH / geom.max_depth_mm;

  const svgWidth = Math.round(geom.total_length_mm * scaleX + padX * 2 + 230);
  const svgHeight = Math.round(beamPxH + padTop + padBottom);

  const tx = (xMm: number) => padX + xMm * scaleX;
  const beamTopY = padTop;
  const beamBotY = padTop + beamPxH;

  const barY = (bar: DetailedBar): number => {
    const coverPx = 14;
    if (bar.role === 'top_support') return beamTopY + coverPx + bar.y_layer * 12;
    if (bar.role === 'top_hanger') return beamTopY + coverPx + 10;
    if (bar.role === 'bottom_curtailed') return beamBotY - coverPx - 12 - bar.y_layer * 10;
    return beamBotY - coverPx - bar.y_layer * 12;
  };

  const barColor = (bar: DetailedBar, isSelected: boolean): string => {
    if (isSelected) return '#F59E0B';
    if (bar.role === 'top_support') return '#E11D48';
    if (bar.role === 'top_hanger') return '#FB7185';
    if (bar.role === 'bottom_curtailed') return '#0284C7';
    return '#2563EB';
  };

  // Cross-section box on right side of SVG
  const secX = padX + geom.total_length_mm * scaleX + 65;
  const secW = Math.max(85, Math.min(130, geom.width_mm * scaleY * 1.15));
  const secH = beamPxH;

  return (
    <div className="drawing-view flex flex-col h-full">
      {/* Viewport Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Elevation:
          </span>
          {result.members_geometry.map((m) => (
            <button
              key={m.member_name}
              type="button"
              onClick={() => {
                onSelectMemberName(m.member_name);
                setSelectedBar(null);
              }}
              className={`px-2.5 py-1 rounded text-xs font-mono font-semibold border transition ${
                m.member_name === geom.member_name
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {m.member_name} (×{m.quantity})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowStirrups((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border ${
              showStirrups
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-500 border-slate-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" /> Stirrups
          </button>
          <div className="inline-flex items-center border border-slate-200 rounded bg-white">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.65, +(z - 0.15).toFixed(2)))}
              className="p-1.5 hover:bg-slate-100"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] text-slate-600">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
              className="p-1.5 hover:bg-slate-100"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              className="p-1.5 border-l border-slate-200 hover:bg-slate-100"
              title="Reset zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Legend Strip */}
      <div className="flex flex-wrap items-center gap-4 px-4 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 bg-blue-600 rounded-full" /> Bottom Main
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 bg-sky-600 rounded-full" /> Bottom Curtailed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 bg-rose-600 rounded-full" /> Top Hogging
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 bg-rose-400 rounded-full" /> Top Hangers
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 border border-emerald-600 rounded-sm" /> Shear Links
        </span>
        <span className="ml-auto text-slate-400 italic">Click any bar to inspect BS 8666 & EC2 details</span>
      </div>

      {/* Interactive SVG Canvas */}
      <div className="flex-1 overflow-auto blueprint-grid p-4">
        <div
          style={{
            width: `${svgWidth * zoom}px`,
            height: `${svgHeight * zoom}px`,
          }}
        >
          <svg
            width={svgWidth * zoom}
            height={svgHeight * zoom}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="bg-white/90 rounded-xl shadow-sm border border-slate-200"
          >
            {/* Title */}
            <text x={padX} y={26} fontSize={13} fontWeight={700} fill="#0F172A">
              BEAM {geom.member_name} — CONTINUOUS ELEVATION & SECTION ({geom.width_mm}×{geom.max_depth_mm} mm)
            </text>
            <text x={padX} y={42} fontSize={10} fill="#64748B" fontFamily="monospace">
              Total Length: {(geom.total_length_mm / 1000).toFixed(2)} m | Spans: {geom.spans.length} | Qty on Floor: {geom.quantity}
            </text>

            {/* Support Columns */}
            {geom.supports.map((sup) => (
              <g key={sup.label}>
                <rect
                  x={tx(sup.x_start_mm)}
                  y={beamBotY}
                  width={Math.max(8, sup.width_mm * scaleX)}
                  height={58}
                  fill="#E2E8F0"
                  stroke="#64748B"
                  strokeWidth={1.2}
                />
                <text
                  x={tx(sup.x_start_mm + sup.width_mm / 2)}
                  y={beamBotY + 34}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill="#334155"
                  fontFamily="monospace"
                >
                  {sup.label}
                </text>
              </g>
            ))}

            {/* Concrete Beam Outline */}
            <rect
              x={tx(0)}
              y={beamTopY}
              width={geom.total_length_mm * scaleX}
              height={beamPxH}
              fill="#F8FAFC"
              stroke="#0F172A"
              strokeWidth={1.8}
            />

            {/* Stirrup Zones */}
            {showStirrups &&
              memberZones.map((z, idx) => {
                const ticks: number[] = [];
                for (let x = z.x_start_mm + z.spacing_mm / 2; x < z.x_end_mm; x += z.spacing_mm) {
                  ticks.push(x);
                }
                const midX = tx((z.x_start_mm + z.x_end_mm) / 2);
                return (
                  <g key={`${z.span_id}-${z.zone_name}-${idx}`}>
                    {ticks.map((x, tIdx) => (
                      <line
                        key={tIdx}
                        x1={tx(x)}
                        y1={beamTopY + 10}
                        x2={tx(x)}
                        y2={beamBotY - 10}
                        stroke="#10B981"
                        strokeWidth={0.9}
                        strokeOpacity={0.55}
                      />
                    ))}
                    <rect
                      x={midX - 28}
                      y={beamTopY + beamPxH / 2 - 9}
                      width={56}
                      height={16}
                      rx={3}
                      fill="#ECFDF5"
                      stroke="#A7F3D0"
                      strokeWidth={0.8}
                    />
                    <text
                      x={midX}
                      y={beamTopY + beamPxH / 2 + 2}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontWeight={600}
                      fill="#065F46"
                      fontFamily="monospace"
                    >
                      H{z.diameter_mm}@{z.spacing_mm}
                    </text>
                  </g>
                );
              })}

            {/* Longitudinal Rebars (Clickable) */}
            {memberBars.map((bar) => {
              const isSel = selectedBar?.bar_mark === bar.bar_mark;
              const y = barY(bar);
              const x1 = tx(bar.x_start_mm);
              const x2 = tx(bar.x_end_mm);
              const isTop = bar.role === 'top_support' || bar.role === 'top_hanger';
              const bobDir = isTop ? 1 : -1;
              const bobPx = 22;

              let pathD = `M ${x1} ${y} L ${x2} ${y}`;
              if (bar.shape_code === '11') {
                if (bar.x_start_mm < 500) {
                  pathD = `M ${x1} ${y + bobDir * bobPx} L ${x1} ${y} L ${x2} ${y}`;
                } else {
                  pathD = `M ${x1} ${y} L ${x2} ${y} L ${x2} ${y + bobDir * bobPx}`;
                }
              } else if (bar.shape_code === '21') {
                pathD = `M ${x1} ${y + bobDir * bobPx} L ${x1} ${y} L ${x2} ${y} L ${x2} ${y + bobDir * bobPx}`;
              }

              const labelY = isTop
                ? beamTopY - 14 - (bar.role === 'top_hanger' ? 16 : bar.y_layer * 14)
                : beamBotY + 74 + (bar.role === 'bottom_curtailed' ? 15 : bar.y_layer * 14);

              return (
                <g
                  key={bar.bar_mark}
                  onClick={() => setSelectedBar(bar)}
                  className="cursor-pointer group"
                >
                  {/* Wider invisible hit target */}
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth={12} />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={barColor(bar, isSel)}
                    strokeWidth={isSel ? 4.2 : 2.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <text
                    x={(x1 + x2) / 2}
                    y={labelY}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={isSel ? 800 : 600}
                    fill={barColor(bar, isSel)}
                    fontFamily="monospace"
                  >
                    {bar.count_per_member}
                    {bar.type_size}-{bar.bar_mark} (L={bar.cutting_length_mm})
                  </text>
                </g>
              );
            })}

            {/* Span Dimension Lines */}
            {geom.spans.map((sp) => {
              const sx1 = tx(sp.x_start_mm);
              const sx2 = tx(sp.x_end_mm);
              const dimY = beamBotY + 52;
              return (
                <g key={sp.span_id}>
                  <line x1={sx1} y1={dimY} x2={sx2} y2={dimY} stroke="#475569" strokeWidth={1} />
                  <line x1={sx1} y1={dimY - 4} x2={sx1} y2={dimY + 4} stroke="#475569" strokeWidth={1} />
                  <line x1={sx2} y1={dimY - 4} x2={sx2} y2={dimY + 4} stroke="#475569" strokeWidth={1} />
                  <text
                    x={(sx1 + sx2) / 2}
                    y={dimY - 4}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#334155"
                    fontFamily="monospace"
                  >
                    {sp.span_id}: {sp.clear_span_mm} mm
                  </text>
                </g>
              );
            })}

            {/* Typical Cross-Section */}
            <g>
              <text
                x={secX + secW / 2}
                y={beamTopY - 12}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#0F172A"
              >
                SECTION A-A
              </text>
              <rect
                x={secX}
                y={beamTopY}
                width={secW}
                height={secH}
                fill="#F8FAFC"
                stroke="#0F172A"
                strokeWidth={1.8}
              />
              {/* Closed link */}
              <rect
                x={secX + 12}
                y={beamTopY + 12}
                width={secW - 24}
                height={secH - 24}
                rx={4}
                fill="none"
                stroke="#10B981"
                strokeWidth={2}
              />
              {/* Top bars dots */}
              {[0.22, 0.5, 0.78].map((frac, i) => (
                <circle
                  key={`t-${i}`}
                  cx={secX + 12 + (secW - 24) * frac}
                  cy={beamTopY + 20}
                  r={4.2}
                  fill="#E11D48"
                />
              ))}
              {/* Bottom bars dots */}
              {[0.22, 0.5, 0.78].map((frac, i) => (
                <circle
                  key={`b-${i}`}
                  cx={secX + 12 + (secW - 24) * frac}
                  cy={beamBotY - 20}
                  r={4.5}
                  fill="#2563EB"
                />
              ))}
              <text
                x={secX + secW / 2}
                y={beamBotY + 18}
                textAnchor="middle"
                fontSize={9.5}
                fontFamily="monospace"
                fill="#334155"
              >
                {geom.width_mm} × {geom.max_depth_mm} mm
              </text>
              {memberLinks[0] && (
                <text
                  x={secX + secW / 2}
                  y={beamBotY + 32}
                  textAnchor="middle"
                  fontSize={8.5}
                  fontFamily="monospace"
                  fill="#059669"
                >
                  Link {memberLinks[0].type_size} (Sh 51)
                </text>
              )}
            </g>
          </svg>
        </div>

        {/* Selected Bar Inspector Drawer */}
        {selectedBar && (
          <div className="mt-4 p-4 rounded-xl bg-slate-900 text-white shadow-lg flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center font-mono font-bold text-amber-300">
                {selectedBar.bar_mark}
              </div>
              <div>
                <div className="text-sm font-semibold">
                  {selectedBar.member_name} — {selectedBar.location}
                </div>
                <div className="text-xs text-slate-300 font-mono">
                  {selectedBar.count_per_member}
                  {selectedBar.type_size} per beam × {selectedBar.member_quantity} beams ={' '}
                  <span className="text-amber-300 font-bold">{selectedBar.total_count} bars</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs font-mono">
              <div>
                <div className="text-slate-400 text-[10px] uppercase">BS 8666 Shape</div>
                <div className="font-bold text-white">
                  Code {selectedBar.shape_code} (
                  {Object.entries(selectedBar.dimensions_mm)
                    .map(([k, v]) => `${k}=${v}`)
                    .join(', ')}
                  )
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase">Cutting Length</div>
                <div className="font-bold text-emerald-400">{selectedBar.cutting_length_mm} mm</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase">Anchorage l_bd</div>
                <div className="font-bold text-sky-300">{selectedBar.anchorage_length_mm} mm</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase">Total Weight</div>
                <div className="font-bold text-white">{selectedBar.weight_kg.toFixed(1)} kg</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedBar(null)}
              className="text-xs text-slate-400 hover:text-white underline"
            >
              Close
            </button>
          </div>
        )}

        {/* Span Flexural Steel Summary Cards */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {geom.spans.map((sp) => (
            <div
              key={sp.span_id}
              className="p-3 bg-white rounded-lg border border-slate-200 shadow-sm text-xs"
            >
              <div className="flex items-center justify-between font-semibold text-slate-800 mb-1.5">
                <span className="font-mono">
                  {geom.member_name} / {sp.span_id} ({sp.clear_span_mm} mm)
                </span>
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Bottom A_s (req / prov):</span>
                  <span className="text-blue-700 font-semibold">
                    {sp.as_req_bot_mm2} / {sp.as_prov_bot_mm2} mm²
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Top Left A_s:</span>
                  <span className="text-rose-700 font-semibold">
                    {sp.as_req_top_left_mm2} / {sp.as_prov_top_left_mm2} mm²
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Top Right A_s:</span>
                  <span className="text-rose-700 font-semibold">
                    {sp.as_req_top_right_mm2} / {sp.as_prov_top_right_mm2} mm²
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
