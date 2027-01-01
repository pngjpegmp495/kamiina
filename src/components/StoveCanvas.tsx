import React, { useEffect, useRef, useState } from 'react';
import {
  computeViewport,
  DragTarget,
  screenToWorld,
  StoveRenderer,
  ViewportTransform,
} from '../sim/renderer';
import { StoveSolver } from '../sim/stoveSolver';
import {
  ProbeReading,
  StoveOverlays,
  StoveParams,
  VisualizationLayer,
} from '../sim/types';

interface StoveCanvasProps {
  solverRef: React.MutableRefObject<StoveSolver>;
  params: StoveParams;
  onParamsChange: (patch: Partial<StoveParams>) => void;
  layer: VisualizationLayer;
  onLayerChange: (layer: VisualizationLayer) => void;
  overlays: StoveOverlays;
  onToggleOverlay: (key: keyof StoveOverlays) => void;
  running: boolean;
  canvasRefOut: React.MutableRefObject<HTMLCanvasElement | null>;
}

const LAYER_TABS: { id: VisualizationLayer; label: string }[] = [
  { id: 'thermal_flame', label: 'Lämpö + Liekki' },
  { id: 'velocity', label: 'Nopeus' },
  { id: 'oxygen', label: 'Happi (O₂)' },
  { id: 'co', label: 'CO / Palama' },
  { id: 'smoke', label: 'Savu' },
  { id: 'pressure', label: 'Paine' },
];

const OVERLAY_ITEMS: { key: keyof StoveOverlays; label: string }[] = [
  { key: 'particles', label: 'Hiukkaset' },
  { key: 'vectors', label: 'Vektorit' },
  { key: 'isotherms', label: 'Lämpökäyrät' },
  { key: 'dimensions', label: 'Mitat' },
];

export const StoveCanvas: React.FC<StoveCanvasProps> = ({
  solverRef,
  params,
  onParamsChange,
  layer,
  onLayerChange,
  overlays,
  onToggleOverlay,
  running,
  canvasRefOut,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<StoveRenderer | null>(null);
  const vpRef = useRef<ViewportTransform>({ width: 800, height: 480, scale: 900, offsetX: 160, offsetY: 360 });
  const sizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 480 });
  const dragRef = useRef<DragTarget>('none');
  const hoverHandleRef = useRef<DragTarget>('none');
  const paramsRef = useRef<StoveParams>(params);
  const layerRef = useRef<VisualizationLayer>(layer);
  const overlaysRef = useRef<StoveOverlays>(overlays);
  const runningRef = useRef<boolean>(running);

  const [probe, setProbe] = useState<ProbeReading | null>(null);
  const [probePos, setProbePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cursorMode, setCursorMode] = useState<string>('crosshair');

  paramsRef.current = params;
  layerRef.current = layer;
  overlaysRef.current = overlays;
  runningRef.current = running;

  useEffect(() => {
    canvasRefOut.current = canvasRef.current;
  }, [canvasRefOut]);

  useEffect(() => {
    if (!rendererRef.current) {
      rendererRef.current = new StoveRenderer();
    }

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      sizeRef.current = { w, h };
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      vpRef.current = computeViewport(w, h, paramsRef.current);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    const loop = () => {
      const solver = solverRef.current;
      const renderer = rendererRef.current;
      const ctx = canvas.getContext('2d');

      if (solver && renderer && ctx) {
        vpRef.current = computeViewport(sizeRef.current.w, sizeRef.current.h, paramsRef.current);

        if (runningRef.current) {
          const steps = Math.max(1, Math.min(6, Math.round(paramsRef.current.simSpeed * 2)));
          const dt = 0.0085;
          for (let s = 0; s < steps; s++) {
            solver.step(dt, paramsRef.current);
          }
          solver.computeTelemetry(paramsRef.current);
        }

        renderer.render(
          ctx,
          vpRef.current,
          solver,
          paramsRef.current,
          layerRef.current,
          overlaysRef.current,
          hoverHandleRef.current,
          dragRef.current
        );
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [solverRef]);

  const getPointerXY = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top] as const;
  };

  const toggleLoadDoor = () => {
    const open = paramsRef.current.loadDoorOpenDeg > 1.5;
    onParamsChange({ loadDoorOpenDeg: open ? 0 : 85 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const [sx, sy] = getPointerXY(e);

    // Click inside mini front-elevation inset toggles the 18x18 loading door
    if (renderer.hitTestMiniFrontDoor(sx, sy)) {
      toggleLoadDoor();
      return;
    }

    const hit = renderer.hitTestHandle(vpRef.current, solverRef.current, paramsRef.current, sx, sy);
    if (hit === 'load_door') {
      toggleLoadDoor();
      return;
    }
    if (hit !== 'none') {
      dragRef.current = hit;
      e.currentTarget.setPointerCapture(e.pointerId);
      setCursorMode('grabbing');
      setProbe(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const [sx, sy] = getPointerXY(e);
    const [wx, wy] = screenToWorld(vpRef.current, sx, sy);

    const active = dragRef.current;
    const pNow = paramsRef.current;
    if (active !== 'none') {
      if (active === 'chimney') {
        const halfChCm = pNow.chimneyDiaMm * 0.05;
        const nextCm =
          Math.round(
            Math.max(halfChCm + 2, Math.min(pNow.stoveLengthCm - halfChCm - 2, wx * 100)) * 2
          ) / 2;
        onParamsChange({ chimneyXCm: nextCm });
      } else if (active === 'damper') {
        const dx = -wx;
        const dy = wy;
        let deg = (Math.atan2(dx, Math.max(0.0005, dy)) * 180) / Math.PI;
        if (dy < 0) deg = 90;
        deg = Math.max(0, Math.min(90, Math.round(deg)));
        onParamsChange({ damperAngleDeg: deg });
      } else if (active === 'baffle_anchor') {
        const minX = Math.min(20, pNow.stoveLengthCm * 0.35);
        const axCm = Math.round(Math.max(minX, Math.min(pNow.stoveLengthCm, wx * 100)) * 2) / 2;
        const ayCm =
          Math.round(Math.max(pNow.grateHeightCm + 2, Math.min(pNow.stoveHeightCm - 3, wy * 100)) * 2) / 2;
        onParamsChange({ baffleAnchorXCm: axCm, baffleAnchorYCm: ayCm });
      } else if (active === 'baffle_tip') {
        const ax = pNow.baffleAnchorXCm / 100;
        const ay = pNow.baffleAnchorYCm / 100;
        const dx = ax - wx;
        const dy = wy - ay;
        const lenCm =
          Math.round(Math.max(6, Math.min(pNow.stoveLengthCm - 8, Math.hypot(dx, dy) * 100)) * 2) / 2;
        const angleDeg = Math.round(
          Math.max(-35, Math.min(60, (Math.atan2(dy, Math.max(0.01, dx)) * 180) / Math.PI))
        );
        onParamsChange({ baffleLengthCm: lenCm, baffleAngleDeg: angleDeg });
      }
      return;
    }

    if (renderer.hitTestMiniFrontDoor(sx, sy)) {
      hoverHandleRef.current = 'load_door';
      setCursorMode('pointer');
      setProbe(null);
      return;
    }

    const hit = renderer.hitTestHandle(vpRef.current, solverRef.current, pNow, sx, sy);
    hoverHandleRef.current = hit;
    if (hit === 'chimney') setCursorMode('ew-resize');
    else if (hit === 'load_door') setCursorMode('pointer');
    else if (hit !== 'none') setCursorMode('grab');
    else setCursorMode('crosshair');

    if (hit === 'none') {
      const p = solverRef.current.probeAt(wx, wy);
      if (p && p.xCm >= -10 && p.xCm <= pNow.stoveLengthCm + 2 && p.yCm >= -1 && p.yCm <= pNow.stoveHeightCm + 14) {
        setProbe(p);
        setProbePos({ x: sx, y: sy });
      } else {
        setProbe(null);
      }
    } else {
      setProbe(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current !== 'none') {
      dragRef.current = 'none';
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setCursorMode('crosshair');
    }
  };

  const handlePointerLeave = () => {
    if (dragRef.current === 'none') {
      hoverHandleRef.current = 'none';
      setProbe(null);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-w-0 min-h-0 bg-[#070B12]">
      {/* Canvas Layer & Overlay Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-800/90 bg-[#0B111B]">
        <div className="flex items-center gap-1 p-0.5 bg-[#070B12] border border-slate-800 rounded">
          {LAYER_TABS.map((tab) => {
            const active = layer === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onLayerChange(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs">
          {OVERLAY_ITEMS.map((item) => {
            const on = overlays[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onToggleOverlay(item.key)}
                className={`flex items-center gap-1.5 py-1 px-2 rounded-sm border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  on
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                    : 'border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className={on ? 'text-cyan-400' : 'text-slate-600'}>
                  {on ? '●' : '○'}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Interactive Cross-Section Stage */}
      <div ref={containerRef} className="relative flex-1 min-h-[300px] overflow-hidden select-none">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          style={{ cursor: cursorMode }}
          className="block w-full h-full touch-none"
        />

        {/* Quiet top-left geometry summary */}
        <div className="pointer-events-none absolute left-4 top-3 flex items-center gap-2 text-[11px] font-mono text-slate-400">
          <span>Läpinäkyvä sivukuva</span>
          <span aria-hidden="true">·</span>
          <span>
            {params.stoveLengthCm.toFixed(0)} × {params.stoveHeightCm.toFixed(0)} × {params.stoveWidthCm.toFixed(0)} cm
          </span>
          <span aria-hidden="true">·</span>
          <span>Klikkaa etukuvaa: latausluukku</span>
        </div>

        {/* Live Crosshair Point Probe HUD */}
        {probe && (
          <div
            className="pointer-events-none absolute z-10 w-48 border border-slate-700/90 bg-[#0B111B]/95 px-2.5 py-2 text-[11px] font-mono text-slate-200 shadow-lg"
            style={{
              left: Math.min(vpRef.current.width - 208, probePos.x + 14),
              top: Math.max(10, Math.min(vpRef.current.height - 132, probePos.y + 14)),
            }}
          >
            <div className="flex items-center justify-between text-[10px] text-amber-300 border-b border-slate-800 pb-1 mb-1">
              <span>{probe.label}</span>
              <span className="tabular-nums text-slate-400">
                {probe.xCm.toFixed(1)}, {probe.yCm.toFixed(1)} cm
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums">
              <span className="text-slate-400">Lämpö</span>
              <span className="text-right text-slate-100">{probe.tempC.toFixed(0)} °C</span>
              {!probe.isSolid && (
                <>
                  <span className="text-slate-400">Nopeus</span>
                  <span className="text-right text-cyan-300">{probe.speedMs.toFixed(2)} m/s</span>
                  <span className="text-slate-400">Happi O₂</span>
                  <span className="text-right">{probe.o2Pct.toFixed(1)} %</span>
                  <span className="text-slate-400">CO</span>
                  <span className="text-right">{probe.coPpm} ppm</span>
                  <span className="text-slate-400">Paine</span>
                  <span className="text-right">
                    {probe.pressurePa >= 0 ? '+' : ''}
                    {probe.pressurePa.toFixed(1)} Pa
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
