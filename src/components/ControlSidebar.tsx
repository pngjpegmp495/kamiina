import React, { useState } from 'react';
import { STOVE_PRESETS, StoveParams, TelemetrySnapshot } from '../sim/types';

interface ControlSidebarProps {
  params: StoveParams;
  telemetry: TelemetrySnapshot;
  onParamsChange: (patch: Partial<StoveParams>) => void;
  onApplyPreset: (presetId: string) => void;
  onResetDimensions: () => void;
  activePresetId: string;
}

interface SliderRowProps {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  accent?: 'amber' | 'cyan';
  hint?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  unit,
  min,
  max,
  step,
  decimals = 0,
  accent = 'amber',
  hint,
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-baseline justify-between gap-2 text-xs">
      <label className="text-slate-300 truncate">{label}</label>
      <span className="font-mono tabular-nums text-slate-100 whitespace-nowrap shrink-0">
        {value.toFixed(decimals)}
        <span className="text-slate-400 ml-0.5">{unit}</span>
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className={`cfd-slider ${accent === 'cyan' ? 'cyan' : ''}`}
    />
    {hint && (
      <div className="text-[10.5px] font-mono text-slate-500 tabular-nums">
        {hint}
      </div>
    )}
  </div>
);

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  params,
  telemetry,
  onParamsChange,
  onApplyPreset,
  onResetDimensions,
  activePresetId,
}) => {
  const [tab, setTab] = useState<'dimensions' | 'combustion'>('dimensions');

  const halfChCm = params.chimneyDiaMm * 0.05;
  const maxChimneyX = Math.max(halfChCm + 2, params.stoveLengthCm - halfChCm - 2);
  const minLoadY = params.damperHeightCm + 0.5;
  const maxLoadY = Math.max(minLoadY, params.stoveHeightCm - params.loadDoorHeightCm - 0.5);
  const centerLoadDoorY = () => {
    const mid = params.damperHeightCm + (params.stoveHeightCm - params.damperHeightCm - params.loadDoorHeightCm) * 0.5;
    onParamsChange({ loadDoorBottomYCm: Math.round(mid * 2) / 2 });
  };
  const centerGrateX = () => {
    const off = (params.stoveLengthCm - params.grateLengthCm) * 0.5;
    onParamsChange({ grateOffsetXCm: Math.round(off * 2) / 2 });
  };

  return (
    <aside className="w-full lg:w-[310px] shrink-0 border-r border-slate-800/90 bg-[#0B111B] flex flex-col min-h-0">
      {/* Sidebar Tabs: Mitat | Poltto & asetukset */}
      <div className="grid grid-cols-2 gap-1 p-2 border-b border-slate-800/90 bg-[#090F18] shrink-0">
        <button
          type="button"
          onClick={() => setTab('dimensions')}
          className={`py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'dimensions'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          Mitat
        </button>
        <button
          type="button"
          onClick={() => setTab('combustion')}
          className={`py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'combustion'
              ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          Poltto & asetukset
        </button>
      </div>

      {/* Scrollable tab content */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
        {tab === 'dimensions' ? (
          <>
            {/* 1. Outer stove box dimensions */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Kamiinan runko
                </h2>
                <button
                  type="button"
                  onClick={onResetDimensions}
                  className="text-[10.5px] font-mono text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Oletusmitat
                </button>
              </div>

              <SliderRow
                label="Pituus (x)"
                value={params.stoveLengthCm}
                unit="cm"
                min={30}
                max={100}
                step={1}
                onChange={(v) => onParamsChange({ stoveLengthCm: v })}
              />
              <SliderRow
                label="Korkeus (y)"
                value={params.stoveHeightCm}
                unit="cm"
                min={18}
                max={50}
                step={1}
                onChange={(v) => onParamsChange({ stoveHeightCm: v })}
              />
              <SliderRow
                label="Leveys (z)"
                value={params.stoveWidthCm}
                unit="cm"
                min={18}
                max={50}
                step={1}
                onChange={(v) => onParamsChange({ stoveWidthCm: v })}
              />
              <SliderRow
                label="Teräskuoren paksuus"
                value={params.wallThicknessMm}
                unit="mm"
                min={1.5}
                max={10}
                step={0.5}
                decimals={1}
                onChange={(v) => onParamsChange({ wallThicknessMm: v })}
              />
            </section>

            {/* 2. Side-hinged 18 x 18 cm front wood-loading door */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Puunlatausluukku
                </h2>
                <span className="text-[10.5px] font-mono text-amber-300">
                  {params.loadDoorWidthCm.toFixed(0)} × {params.loadDoorHeightCm.toFixed(0)} cm
                </span>
              </div>

              <SliderRow
                label="Avauskulma"
                value={params.loadDoorOpenDeg}
                unit="°"
                min={0}
                max={110}
                step={1}
                hint={`Aukkoala: ${telemetry.loadDoorOpenAreaCm2.toFixed(0)} cm²${
                  telemetry.backdraftWarning ? ' · Savutusvaara!' : ''
                }`}
                onChange={(v) => onParamsChange({ loadDoorOpenDeg: v })}
              />

              <div className="grid grid-cols-3 gap-1">
                {[
                  { label: 'Kiinni', deg: 0 },
                  { label: 'Raollaan', deg: 25 },
                  { label: 'Auki', deg: 85 },
                ].map((btn) => {
                  const isAct = Math.abs(params.loadDoorOpenDeg - btn.deg) <= 2;
                  return (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => onParamsChange({ loadDoorOpenDeg: btn.deg })}
                      className={`py-1 text-[11px] font-mono rounded-sm border transition-colors cursor-pointer whitespace-nowrap ${
                        isAct
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                          : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-300">Saranapuoli</span>
                <div className="grid grid-cols-2 gap-1">
                  {(['left', 'right'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => onParamsChange({ loadDoorHingeSide: side })}
                      className={`px-2.5 py-0.5 text-[11px] font-mono rounded-sm border transition-colors cursor-pointer ${
                        params.loadDoorHingeSide === side
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                          : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {side === 'left' ? 'Vasen' : 'Oikea'}
                    </button>
                  ))}
                </div>
              </div>

              <SliderRow
                label="Luukun leveys"
                value={params.loadDoorWidthCm}
                unit="cm"
                min={8}
                max={Math.max(8, params.stoveWidthCm - 2)}
                step={0.5}
                decimals={1}
                onChange={(v) => onParamsChange({ loadDoorWidthCm: v })}
              />
              <SliderRow
                label="Luukun korkeus"
                value={params.loadDoorHeightCm}
                unit="cm"
                min={8}
                max={Math.max(8, Math.min(36, params.stoveHeightCm - params.damperHeightCm - 1))}
                step={0.5}
                decimals={1}
                onChange={(v) => onParamsChange({ loadDoorHeightCm: v })}
              />
              <div className="space-y-1">
                <SliderRow
                  label="Alareuna pohjasta (y)"
                  value={params.loadDoorBottomYCm}
                  unit="cm"
                  min={minLoadY}
                  max={maxLoadY}
                  step={0.5}
                  decimals={1}
                  onChange={(v) => onParamsChange({ loadDoorBottomYCm: v })}
                />
                <button
                  type="button"
                  onClick={centerLoadDoorY}
                  className="text-[10.5px] font-mono text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  Keskitä pystysuunnassa
                </button>
              </div>

              {/* Built-in secondary air vent on the loading door */}
              <div className="pt-2.5 mt-1 border-t border-slate-800/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-cyan-200">
                    Luukun tuloilma (toisioilma)
                  </span>
                  <span className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                    {telemetry.loadDoorAirAreaCm2.toFixed(1)} cm²
                  </span>
                </div>

                <SliderRow
                  label="Venttiilin avaus"
                  value={params.loadDoorAirPct}
                  unit="%"
                  min={0}
                  max={100}
                  step={1}
                  accent="cyan"
                  hint={
                    params.loadDoorOpenDeg > 1.5
                      ? 'Latausluukku on auki (käytössä kun luukku kiinni)'
                      : `Virtausnopeus: ${telemetry.loadDoorAirVelMs.toFixed(2)} m/s`
                  }
                  onChange={(v) => onParamsChange({ loadDoorAirPct: v })}
                />

                <div className="grid grid-cols-4 gap-1">
                  {[
                    { label: 'Kiinni', pct: 0 },
                    { label: '25%', pct: 25 },
                    { label: '50%', pct: 50 },
                    { label: '100%', pct: 100 },
                  ].map((btn) => {
                    const isAct = Math.abs(params.loadDoorAirPct - btn.pct) <= 1;
                    return (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => onParamsChange({ loadDoorAirPct: btn.pct })}
                        className={`py-1 text-[11px] font-mono rounded-sm border transition-colors cursor-pointer whitespace-nowrap ${
                          isAct
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                            : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>

                <SliderRow
                  label="Suurin aukkoala"
                  value={params.loadDoorAirMaxCm2}
                  unit="cm²"
                  min={5}
                  max={60}
                  step={1}
                  accent="cyan"
                  onChange={(v) => onParamsChange({ loadDoorAirMaxCm2: v })}
                />

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300">Korkeus luukussa</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'bottom', label: 'Ala' },
                        { id: 'middle', label: 'Keski' },
                        { id: 'top', label: 'Ylä' },
                      ] as const
                    ).map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() => onParamsChange({ loadDoorAirPos: pos.id })}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded-sm border transition-colors cursor-pointer ${
                          params.loadDoorAirPos === pos.id
                            ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                            : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 3. Lower bottom-hinged air intake door */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Etuosan ilmaluukku
                </h2>
                <span className="text-[10.5px] font-mono text-slate-400">
                  {params.damperWidthCm.toFixed(0)} × {params.damperHeightCm.toFixed(0)} cm
                </span>
              </div>

              <SliderRow
                label="Avauskulma"
                value={params.damperAngleDeg}
                unit="°"
                min={0}
                max={90}
                step={1}
                accent="cyan"
                hint={`Aukkoala: ${telemetry.damperOpenAreaCm2.toFixed(0)} cm² · Virtaus ${telemetry.intakeVelMs.toFixed(2)} m/s`}
                onChange={(v) => onParamsChange({ damperAngleDeg: v })}
              />
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: 'Kiinni', deg: 0 },
                  { label: '15°', deg: 15 },
                  { label: '45°', deg: 45 },
                  { label: 'Auki', deg: 90 },
                ].map((btn) => {
                  const isAct = Math.abs(params.damperAngleDeg - btn.deg) <= 1;
                  return (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => onParamsChange({ damperAngleDeg: btn.deg })}
                      className={`py-1 text-[11px] font-mono rounded-sm border transition-colors cursor-pointer whitespace-nowrap ${
                        isAct
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                          : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>

              <SliderRow
                label="Leveys"
                value={params.damperWidthCm}
                unit="cm"
                min={6}
                max={params.stoveWidthCm}
                step={0.5}
                decimals={1}
                accent="cyan"
                onChange={(v) => onParamsChange({ damperWidthCm: v })}
              />
              <SliderRow
                label="Korkeus"
                value={params.damperHeightCm}
                unit="cm"
                min={2}
                max={Math.min(12, params.stoveHeightCm - 10)}
                step={0.5}
                decimals={1}
                accent="cyan"
                onChange={(v) => onParamsChange({ damperHeightCm: v })}
              />
            </section>

            {/* 4. Chimney */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Savupiippu
                </h2>
                <span className="text-[10.5px] font-mono text-slate-400">
                  Ø {params.chimneyDiaMm.toFixed(0)} mm
                </span>
              </div>

              <SliderRow
                label="Halkaisija"
                value={params.chimneyDiaMm}
                unit="mm"
                min={35}
                max={Math.min(150, params.stoveWidthCm * 10 - 40)}
                step={1}
                onChange={(v) => onParamsChange({ chimneyDiaMm: v })}
              />
              <SliderRow
                label="Sijainti edestä (x)"
                value={params.chimneyXCm}
                unit="cm"
                min={halfChCm + 2}
                max={maxChimneyX}
                step={0.5}
                decimals={1}
                hint={`Takareunasta ${(params.stoveLengthCm - params.chimneyXCm).toFixed(1)} cm`}
                onChange={(v) => onParamsChange({ chimneyXCm: v })}
              />
              <SliderRow
                label="Hormin korkeus (veto)"
                value={params.chimneyHeightM}
                unit="m"
                min={0.5}
                max={6.0}
                step={0.1}
                decimals={1}
                hint={`Hormiveto: ${telemetry.draftPa.toFixed(1)} Pa`}
                onChange={(v) => onParamsChange({ chimneyHeightM: v })}
              />
            </section>

            {/* 5. Grate */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Ritiläarina
                </h2>
                <button
                  type="button"
                  onClick={centerGrateX}
                  className="text-[10.5px] font-mono text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  Keskitä
                </button>
              </div>

              <SliderRow
                label="Pituus"
                value={params.grateLengthCm}
                unit="cm"
                min={15}
                max={Math.max(15, params.stoveLengthCm - 4)}
                step={1}
                onChange={(v) => onParamsChange({ grateLengthCm: v })}
              />
              <SliderRow
                label="Leveys"
                value={params.grateWidthCm}
                unit="cm"
                min={10}
                max={params.stoveWidthCm}
                step={1}
                onChange={(v) => onParamsChange({ grateWidthCm: v })}
              />
              <SliderRow
                label="Korkeus"
                value={params.grateHeightCm}
                unit="cm"
                min={2}
                max={Math.min(12, params.stoveHeightCm - 10)}
                step={0.5}
                decimals={1}
                onChange={(v) => onParamsChange({ grateHeightCm: v })}
              />
              <SliderRow
                label="Etäisyys etureunasta"
                value={params.grateOffsetXCm}
                unit="cm"
                min={1}
                max={Math.max(1, params.stoveLengthCm - params.grateLengthCm - 1)}
                step={0.5}
                decimals={1}
                onChange={(v) => onParamsChange({ grateOffsetXCm: v })}
              />
              <SliderRow
                label="Vapaa-aukko"
                value={params.grateOpenPct}
                unit="%"
                min={20}
                max={75}
                step={1}
                onChange={(v) => onParamsChange({ grateOpenPct: v })}
              />
            </section>

            {/* 6. Adjustable rear baffle plate */}
            <section className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  Vinolevy (takaosa)
                </h2>
                <button
                  type="button"
                  onClick={() => onParamsChange({ baffleEnabled: !params.baffleEnabled })}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded-sm border transition-colors cursor-pointer ${
                    params.baffleEnabled
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {params.baffleEnabled ? 'Käytössä' : 'Pois'}
                </button>
              </div>

              {params.baffleEnabled && (
                <div className="space-y-3">
                  <SliderRow
                    label="Pituus"
                    value={params.baffleLengthCm}
                    unit="cm"
                    min={6}
                    max={Math.max(6, params.stoveLengthCm - 8)}
                    step={0.5}
                    decimals={1}
                    onChange={(v) => onParamsChange({ baffleLengthCm: v })}
                  />
                  <SliderRow
                    label="Kallistuskulma"
                    value={params.baffleAngleDeg}
                    unit="°"
                    min={-35}
                    max={60}
                    step={1}
                    hint={`Kärjen rako: ${telemetry.baffleTipGapCm.toFixed(1)} cm${telemetry.baffleChoked ? ' (kuristaa!)' : ''}`}
                    onChange={(v) => onParamsChange({ baffleAngleDeg: v })}
                  />
                  <SliderRow
                    label="Kiinnityskorkeus (y)"
                    value={params.baffleAnchorYCm}
                    unit="cm"
                    min={params.grateHeightCm + 2}
                    max={params.stoveHeightCm - 3}
                    step={0.5}
                    decimals={1}
                    onChange={(v) => onParamsChange({ baffleAnchorYCm: v })}
                  />
                  <SliderRow
                    label="Kiinnityskohta (x)"
                    value={params.baffleAnchorXCm}
                    unit="cm"
                    min={Math.min(20, params.stoveLengthCm * 0.35)}
                    max={params.stoveLengthCm}
                    step={0.5}
                    decimals={1}
                    hint={
                      params.baffleAnchorXCm >= params.stoveLengthCm - 0.5
                        ? `Kiinni takaseinässä (${params.stoveLengthCm.toFixed(0)} cm)`
                        : `${(params.stoveLengthCm - params.baffleAnchorXCm).toFixed(1)} cm takaseinästä`
                    }
                    onChange={(v) => onParamsChange({ baffleAnchorXCm: v })}
                  />
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Presets */}
            <section className="p-4 space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                Valmiit tilanteet
              </h2>
              <select
                aria-label="Valitse esiasetus"
                value={activePresetId}
                onChange={(e) => onApplyPreset(e.target.value)}
                className="w-full bg-[#070B12] border border-slate-700/80 text-slate-200 text-xs px-2.5 py-2 rounded-sm focus:outline-none focus:border-amber-500"
              >
                {STOVE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                {activePresetId === 'custom' && (
                  <option value="custom">Oma säätö</option>
                )}
              </select>
            </section>

            {/* Fuel & combustion */}
            <section className="p-4 space-y-3">
              <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                Polttoaine ja palaminen
              </h2>
              <SliderRow
                label="Puukuorman teho"
                value={params.woodPowerKw}
                unit="kW"
                min={1.5}
                max={14}
                step={0.5}
                decimals={1}
                hint={`Kulutus: ~${telemetry.burnRateKgH.toFixed(2)} kg/h`}
                onChange={(v) => onParamsChange({ woodPowerKw: v })}
              />
              <SliderRow
                label="Puun kosteus"
                value={params.moisturePct}
                unit="%"
                min={5}
                max={40}
                step={1}
                onChange={(v) => onParamsChange({ moisturePct: v })}
              />
            </section>

            {/* Environment & solver */}
            <section className="p-4 space-y-3">
              <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                Ympäristö ja laskenta
              </h2>
              <SliderRow
                label="Ulko- / huonelämpö"
                value={params.ambientTempC}
                unit="°C"
                min={-20}
                max={35}
                step={1}
                accent="cyan"
                onChange={(v) => onParamsChange({ ambientTempC: v })}
              />
              <SliderRow
                label="Simulaationopeus"
                value={params.simSpeed}
                unit="×"
                min={0.5}
                max={3.0}
                step={0.5}
                decimals={1}
                accent="cyan"
                onChange={(v) => onParamsChange({ simSpeed: v })}
              />
            </section>

            {/* Reset button */}
            <section className="p-4">
              <button
                type="button"
                onClick={onResetDimensions}
                className="w-full py-2 text-xs font-medium text-slate-200 bg-[#070B12] border border-slate-700/80 hover:border-amber-500/60 hover:text-amber-200 rounded-sm transition-colors cursor-pointer"
              >
                Palauta oletusmitat (60 × 28 × 28 cm)
              </button>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
