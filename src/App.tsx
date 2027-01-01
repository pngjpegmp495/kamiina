/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChartsTray } from './components/ChartsTray';
import { ControlSidebar } from './components/ControlSidebar';
import { StoveCanvas } from './components/StoveCanvas';
import { TelemetryStrip } from './components/TelemetryStrip';
import { StoveSolver } from './sim/stoveSolver';
import {
  clampStoveParams,
  DEFAULT_PARAMS,
  HistorySample,
  STOVE_PRESETS,
  StoveOverlays,
  StoveParams,
  TelemetrySnapshot,
  VisualizationLayer,
} from './sim/types';

export default function App() {
  const [params, setParams] = useState<StoveParams>(DEFAULT_PARAMS);
  const [activePresetId, setActivePresetId] = useState<string>('balanced');
  const [layer, setLayer] = useState<VisualizationLayer>('thermal_flame');
  const [overlays, setOverlays] = useState<StoveOverlays>({
    particles: true,
    vectors: false,
    isotherms: false,
    dimensions: true,
  });
  const [running, setRunning] = useState<boolean>(true);

  const solverRef = useRef<StoveSolver>(new StoveSolver(DEFAULT_PARAMS));
  const canvasOutRef = useRef<HTMLCanvasElement | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(
    solverRef.current.telemetry
  );
  const [history, setHistory] = useState<HistorySample[]>([]);
  const [topProfile, setTopProfile] = useState<Float32Array>(
    new Float32Array(solverRef.current.topProfileC)
  );

  const handleParamsChange = useCallback((patch: Partial<StoveParams>) => {
    setParams((prev) => {
      const next = clampStoveParams({ ...prev, ...patch });
      solverRef.current.rebuildGeometry(next);
      return next;
    });
    setActivePresetId('custom');
  }, []);

  const handleApplyPreset = useCallback((presetId: string) => {
    const preset = STOVE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setParams((prev) => {
      const next = clampStoveParams({ ...prev, ...preset.params });
      solverRef.current.rebuildGeometry(next);
      return next;
    });
    setActivePresetId(presetId);
  }, []);

  const handleResetDimensions = useCallback(() => {
    const next = clampStoveParams({ ...DEFAULT_PARAMS });
    setParams(next);
    solverRef.current.rebuildGeometry(next);
    setActivePresetId('balanced');
  }, []);

  const handleToggleOverlay = useCallback((key: keyof StoveOverlays) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleStepOnce = useCallback(() => {
    solverRef.current.step(0.01, params);
    const snap = solverRef.current.computeTelemetry(params);
    setTelemetry(snap);
    setHistory([...solverRef.current.history]);
    setTopProfile(new Float32Array(solverRef.current.topProfileC));
  }, [params]);

  const handleReset = useCallback(
    (warmStart: boolean) => {
      solverRef.current.reset(params, warmStart);
      const snap = solverRef.current.computeTelemetry(params);
      setTelemetry(snap);
      setHistory([...solverRef.current.history]);
      setTopProfile(new Float32Array(solverRef.current.topProfileC));
    },
    [params]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const s = solverRef.current;
      setTelemetry({ ...s.telemetry });
      setHistory([...s.history]);
      setTopProfile(new Float32Array(s.topProfileC));
    }, 125);
    return () => window.clearInterval(timer);
  }, []);

  const handleExportCsv = useCallback(() => {
    const rows = [
      'aika_s;lampoteho_kW;savukaasu_C;kansi_max_C;hyotysuhde_pct;CO_ppm;veto_Pa',
      ...solverRef.current.history.map((s) =>
        [
          s.t.toFixed(2),
          s.heatOutputKw.toFixed(3),
          s.flueTempC.toFixed(1),
          s.peakWallTempC.toFixed(1),
          s.efficiencyPct.toFixed(1),
          s.coPpm.toFixed(0),
          s.draftPa.toFixed(2),
        ].join(';')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kamiina_2d_data_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleExportPng = useCallback(() => {
    const canvas = canvasOutRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `kamiina_2d_kuva_${Date.now()}.png`;
    a.click();
  }, []);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#070B12] text-slate-100">
      <header className="flex items-center justify-between gap-8 px-5 py-2.5 border-b border-slate-800/90 bg-[#0B111B] shrink-0">
        <div className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Kamiina 2D
        </div>

        <nav className="flex items-center gap-4 text-xs font-medium text-slate-300">
          <button
            type="button"
            onClick={handleStepOnce}
            disabled={running}
            className="hover:text-white disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Yksi askel
          </button>
          <button
            type="button"
            onClick={() => handleReset(true)}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Uudelleen (kuuma)
          </button>
          <button
            type="button"
            onClick={() => handleReset(false)}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Kylmä käynnistys
          </button>
        </nav>

        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          className={`px-4 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            running
              ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
          }`}
        >
          {running ? 'Pysäytä laskenta' : 'Jatka laskentaa'}
        </button>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <ControlSidebar
          params={params}
          telemetry={telemetry}
          onParamsChange={handleParamsChange}
          onApplyPreset={handleApplyPreset}
          onResetDimensions={handleResetDimensions}
          activePresetId={activePresetId}
        />

        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <StoveCanvas
            solverRef={solverRef}
            params={params}
            onParamsChange={handleParamsChange}
            layer={layer}
            onLayerChange={setLayer}
            overlays={overlays}
            onToggleOverlay={handleToggleOverlay}
            running={running}
            canvasRefOut={canvasOutRef}
          />
          <TelemetryStrip telemetry={telemetry} />
          <ChartsTray
            history={history}
            topProfileC={topProfile}
            stoveLengthCm={params.stoveLengthCm}
            chimneyXCm={params.chimneyXCm}
            chimneyDiaMm={params.chimneyDiaMm}
            ambientTempC={params.ambientTempC}
            onExportCsv={handleExportCsv}
            onExportPng={handleExportPng}
          />
        </main>
      </div>
    </div>
  );
}
