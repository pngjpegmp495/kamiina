import React from 'react';
import { HistorySample } from '../sim/types';

interface ChartsTrayProps {
  history: HistorySample[];
  topProfileC: Float32Array;
  stoveLengthCm: number;
  chimneyXCm: number;
  chimneyDiaMm: number;
  ambientTempC: number;
  onExportCsv: () => void;
  onExportPng: () => void;
}

export const ChartsTray: React.FC<ChartsTrayProps> = ({
  history,
  topProfileC,
  stoveLengthCm,
  chimneyXCm,
  chimneyDiaMm,
  ambientTempC,
  onExportCsv,
  onExportPng,
}) => {
  const w = 520;
  const h = 112;
  const padL = 36;
  const padR = 36;
  const padT = 10;
  const padB = 20;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const tMin = history.length > 0 ? history[0].t : 0;
  const tMax = history.length > 1 ? Math.max(tMin + 10, history[history.length - 1].t) : 10;

  const maxTemp = Math.max(450, ...history.map((s) => Math.max(s.flueTempC, s.peakWallTempC)));
  const maxKw = Math.max(6, ...history.map((s) => s.heatOutputKw * 1.25));

  const xOfT = (t: number) => padL + ((t - tMin) / Math.max(1e-4, tMax - tMin)) * pw;
  const yOfTemp = (deg: number) => padT + ph - Math.max(0, Math.min(1, deg / maxTemp)) * ph;
  const yOfKw = (kw: number) => padT + ph - Math.max(0, Math.min(1, kw / maxKw)) * ph;

  const buildPath = (fn: (s: HistorySample) => number) => {
    if (history.length < 2) return '';
    return history
      .map((s, idx) => `${idx === 0 ? 'M' : 'L'}${xOfT(s.t).toFixed(1)},${fn(s).toFixed(1)}`)
      .join(' ');
  };

  // Dynamic top-plate profile (0..stoveLengthCm)
  const pw2 = 340;
  const ph2 = 112;
  const p2L = 34;
  const p2R = 14;
  const p2T = 10;
  const p2B = 20;
  const innerW2 = pw2 - p2L - p2R;
  const innerH2 = ph2 - p2T - p2B;

  const profLen = topProfileC.length;
  let profMax = Math.max(350, ambientTempC + 100);
  for (let i = 0; i < profLen; i++) {
    if (topProfileC[i] > profMax) profMax = topProfileC[i] * 1.08;
  }

  const profPath = Array.from(topProfileC)
    .map((deg, idx) => {
      const x = p2L + (idx / Math.max(1, profLen - 1)) * innerW2;
      const y =
        p2T +
        innerH2 -
        Math.max(0, Math.min(1, (deg - ambientTempC) / Math.max(50, profMax - ambientTempC))) *
          innerH2;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const L = Math.max(20, stoveLengthCm);
  const chHalfCm = chimneyDiaMm * 0.05;
  const chLeftX = p2L + (Math.max(0, chimneyXCm - chHalfCm) / L) * innerW2;
  const chRightX = p2L + (Math.min(L, chimneyXCm + chHalfCm) / L) * innerW2;
  const tickMarks = [0, L / 3, (L * 2) / 3, L];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px_auto] gap-4 px-4 py-3 bg-[#090F18] items-stretch">
      <div className="min-w-0 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-medium text-slate-300">
            Aikasarja: lämpöteho ja lämpötilat
          </span>
          <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
            <span className="text-amber-400">— Teho (kW)</span>
            <span className="text-cyan-400">— Savukaasu (°C)</span>
            <span className="text-rose-400">-- Kannen max (°C)</span>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[112px] bg-[#070B12] border border-slate-800/80">
          {[0, 0.5, 1].map((frac) => {
            const y = padT + ph * (1 - frac);
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#1E293B" strokeWidth="1" />
                <text x={padL - 4} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
                  {(maxKw * frac).toFixed(1)}
                </text>
                <text x={w - padR + 4} y={y + 3} textAnchor="start" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
                  {(maxTemp * frac).toFixed(0)}°
                </text>
              </g>
            );
          })}
          <path d={buildPath((s) => yOfTemp(s.flueTempC))} fill="none" stroke="#22D3EE" strokeWidth="1.5" />
          <path d={buildPath((s) => yOfTemp(s.peakWallTempC))} fill="none" stroke="#FB7185" strokeWidth="1.3" strokeDasharray="3 2" />
          <path d={buildPath((s) => yOfKw(s.heatOutputKw))} fill="none" stroke="#F59E0B" strokeWidth="1.8" />
          <text x={padL} y={h - 5} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
            {tMin.toFixed(0)} s
          </text>
          <text x={w - padR} y={h - 5} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
            {tMax.toFixed(0)} s
          </text>
        </svg>
      </div>

      <div className="min-w-0 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-medium text-slate-300">
            Kannen lämpöprofiili (0–{L.toFixed(0)} cm)
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            Piippu Ø{chimneyDiaMm.toFixed(0)} mm · {chimneyXCm.toFixed(0)} cm
          </span>
        </div>
        <svg viewBox={`0 0 ${pw2} ${ph2}`} className="w-full h-[112px] bg-[#070B12] border border-slate-800/80">
          {[0, 0.5, 1].map((frac) => {
            const y = p2T + innerH2 * (1 - frac);
            const deg = ambientTempC + (profMax - ambientTempC) * frac;
            return (
              <g key={frac}>
                <line x1={p2L} y1={y} x2={pw2 - p2R} y2={y} stroke="#1E293B" strokeWidth="1" />
                <text x={p2L - 4} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
                  {deg.toFixed(0)}°
                </text>
              </g>
            );
          })}
          <rect
            x={chLeftX}
            y={p2T}
            width={Math.max(4, chRightX - chLeftX)}
            height={innerH2}
            fill="rgba(6, 182, 212, 0.14)"
            stroke="rgba(6, 182, 212, 0.4)"
            strokeWidth="0.8"
          />
          <path d={profPath} fill="none" stroke="#FB923C" strokeWidth="2" />
          {tickMarks.map((cm, idx) => (
            <text
              key={idx}
              x={p2L + (cm / L) * innerW2}
              y={ph2 - 5}
              textAnchor={idx === 0 ? 'start' : idx === tickMarks.length - 1 ? 'end' : 'middle'}
              fill="#64748B"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              {cm.toFixed(0)} cm
            </text>
          ))}
        </svg>
      </div>

      <div className="flex xl:flex-col justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onExportCsv}
          className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#0F172A] border border-slate-700/80 hover:border-amber-500/60 hover:text-amber-200 rounded-sm transition-colors cursor-pointer whitespace-nowrap"
        >
          Vie CSV-data
        </button>
        <button
          type="button"
          onClick={onExportPng}
          className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#0F172A] border border-slate-700/80 hover:border-cyan-500/60 hover:text-cyan-200 rounded-sm transition-colors cursor-pointer whitespace-nowrap"
        >
          Tallenna PNG
        </button>
      </div>
    </div>
  );
};
