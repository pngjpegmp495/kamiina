import React from 'react';
import { TelemetrySnapshot } from '../sim/types';

interface TelemetryStripProps {
  telemetry: TelemetrySnapshot;
}

export const TelemetryStrip: React.FC<TelemetryStripProps> = ({ telemetry }) => {
  const statusColor =
    telemetry.statusLevel === 'optimal'
      ? 'text-emerald-400'
      : telemetry.statusLevel === 'high'
      ? 'text-amber-400'
      : telemetry.statusLevel === 'smolder'
      ? 'text-orange-400'
      : 'text-rose-400';

  const statusGlyph =
    telemetry.statusLevel === 'optimal'
      ? '●'
      : telemetry.statusLevel === 'high'
      ? '▲'
      : telemetry.statusLevel === 'smolder'
      ? '▲'
      : '■';

  const items: { label: string; value: string; unit: string; minW: string; accent?: string }[] = [
    {
      label: 'Lämpöteho',
      value: telemetry.heatOutputKw.toFixed(2),
      unit: 'kW',
      minW: 'min-w-[66px]',
      accent: 'text-amber-300',
    },
    {
      label: 'Hyötysuhde',
      value: telemetry.efficiencyPct.toFixed(0),
      unit: '%',
      minW: 'min-w-[58px]',
      accent: telemetry.efficiencyPct >= 60 ? 'text-emerald-300' : 'text-slate-100',
    },
    {
      label: 'Savukaasu',
      value: telemetry.flueTempC.toFixed(0),
      unit: '°C',
      minW: 'min-w-[58px]',
    },
    {
      label: 'Kannen max',
      value: telemetry.peakWallTempC.toFixed(0),
      unit: '°C',
      minW: 'min-w-[62px]',
    },
    {
      label: 'Hormiveto',
      value: telemetry.draftPa.toFixed(1),
      unit: 'Pa',
      minW: 'min-w-[58px]',
      accent: 'text-cyan-300',
    },
    {
      label: 'Piippunopeus',
      value: telemetry.chimneyVelMs.toFixed(2),
      unit: 'm/s',
      minW: 'min-w-[70px]',
    },
    {
      label: 'Ilmavirta',
      value: telemetry.airFlowKgH.toFixed(1),
      unit: 'kg/h',
      minW: 'min-w-[64px]',
    },
    {
      label: 'O₂ / λ',
      value: `${telemetry.o2FluePct.toFixed(1)}% / ${telemetry.excessAirLambda.toFixed(1)}`,
      unit: '',
      minW: 'min-w-[82px]',
    },
    {
      label: 'Häkä CO',
      value: `${telemetry.coFluePpm}`,
      unit: 'ppm',
      minW: 'min-w-[72px]',
      accent: telemetry.coFluePpm > 4000 ? 'text-orange-300' : 'text-slate-100',
    },
    {
      label: 'Viipymä',
      value: telemetry.residenceTimeS.toFixed(2),
      unit: 's',
      minW: 'min-w-[54px]',
    },
  ];

  return (
    <div className="h-[46px] shrink-0 flex items-center justify-between gap-4 px-4 border-t border-b border-slate-800/90 bg-[#0B111B] overflow-hidden">
      {/* Horizontally scrollable metrics row — never wraps to a second line */}
      <div className="flex items-center gap-4 min-w-0 flex-1 overflow-x-auto no-scrollbar">
        {items.map((item) => (
          <div key={item.label} className={`flex flex-col leading-tight shrink-0 ${item.minW}`}>
            <span className="text-[10px] text-slate-400 whitespace-nowrap">
              {item.label}
            </span>
            <span
              className={`text-[13px] font-mono font-medium tabular-nums whitespace-nowrap ${
                item.accent ?? 'text-slate-100'
              }`}
            >
              {item.value}
              {item.unit && (
                <span className="text-[10px] text-slate-400 ml-0.5">{item.unit}</span>
              )}
            </span>
          </div>
        ))}
      </div>

      {/* Fixed-width status slot — never pushes canvas height or shifts layout */}
      <div className="flex items-center justify-end gap-2.5 text-xs font-mono whitespace-nowrap shrink-0 w-[265px] border-l border-slate-800/80 pl-3">
        <span className={`${statusColor} truncate text-right`} title={telemetry.statusLabel}>
          {statusGlyph} {telemetry.statusLabel}
        </span>
        <span className="text-slate-600 shrink-0">·</span>
        <span className="text-slate-400 tabular-nums shrink-0 w-[56px] text-right">
          {telemetry.simTimeS.toFixed(1)} s
        </span>
      </div>
    </div>
  );
};
