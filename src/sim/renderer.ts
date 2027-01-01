import { NX, NY, StoveSolver } from './stoveSolver';
import { StoveOverlays, StoveParams, VisualizationLayer } from './types';

export interface ViewportTransform {
  width: number;
  height: number;
  scale: number; // px per meter
  offsetX: number; // px position of world x = 0
  offsetY: number; // px position of world y = 0 (bottom of stove interior)
}

export interface MiniViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  doorW: number;
  doorH: number;
}

export type DragTarget =
  | 'none'
  | 'damper'
  | 'chimney'
  | 'baffle_tip'
  | 'baffle_anchor'
  | 'load_door';

export function computeViewport(
  width: number,
  height: number,
  params: StoveParams
): ViewportTransform {
  const L = params.stoveLengthCm / 100;
  const H = params.stoveHeightCm / 100;
  const frontExtra = Math.max(0.14, params.damperHeightCm / 100 + 0.08, (params.loadDoorWidthCm / 100) * 0.65);
  const backExtra = 0.09;
  const chimneyExtra = 0.175;
  const bottomExtra = 0.065;

  const worldW = L + frontExtra + backExtra;
  const worldH = H + chimneyExtra + bottomExtra;

  // Reserve subtle room on right side if wide desktop viewport so mini front view sits cleanly without overlapping chimney
  const padLeft = Math.max(36, width * 0.05);
  const padRight = Math.max(44, width * 0.06);
  const padTop = Math.max(34, height * 0.06);
  const padBottom = Math.max(42, height * 0.085);

  const availW = Math.max(120, width - padLeft - padRight);
  const availH = Math.max(120, height - padTop - padBottom);
  const scale = Math.min(availW / worldW, availH / worldH);

  // Position stove slightly left of center when viewport is wide so mini front-elevation stays crisp
  const shiftLeft = width > 720 ? 34 : 0;
  const midX = (L - frontExtra + backExtra) * 0.5;
  const offsetX = width * 0.5 - shiftLeft - midX * scale;
  const offsetY = padTop + (availH + (H + chimneyExtra - bottomExtra) * scale) * 0.5;

  return { width, height, scale, offsetX, offsetY };
}

export function worldToScreen(
  vp: ViewportTransform,
  wx: number,
  wy: number
): [number, number] {
  return [vp.offsetX + wx * vp.scale, vp.offsetY - wy * vp.scale];
}

export function screenToWorld(
  vp: ViewportTransform,
  sx: number,
  sy: number
): [number, number] {
  return [(sx - vp.offsetX) / vp.scale, (vp.offsetY - sy) / vp.scale];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function colorThermal(tNorm: number): [number, number, number] {
  const t = clamp01(tNorm);
  if (t < 0.22) {
    const k = t / 0.22;
    return [10 + k * 28, 18 + k * 32, 34 + k * 62];
  }
  if (t < 0.45) {
    const k = (t - 0.22) / 0.23;
    return [38 + k * 138, 50 - k * 16, 96 - k * 28];
  }
  if (t < 0.72) {
    const k = (t - 0.45) / 0.27;
    return [176 + k * 68, 34 + k * 102, 68 - k * 58];
  }
  const k = (t - 0.72) / 0.28;
  return [244 + k * 11, 136 + k * 108, 10 + k * 165];
}

function steelGlowColor(tempC: number): string {
  if (tempC < 260) {
    const k = clamp01((tempC - 20) / 240);
    return `rgb(${Math.round(74 + k * 42)},${Math.round(86 + k * 22)},${Math.round(104 - k * 18)})`;
  }
  if (tempC < 520) {
    const k = clamp01((tempC - 260) / 260);
    return `rgb(${Math.round(116 + k * 115)},${Math.round(108 - k * 40)},${Math.round(86 - k * 54)})`;
  }
  const k = clamp01((tempC - 520) / 300);
  return `rgb(${Math.round(231 + k * 24)},${Math.round(68 + k * 110)},${Math.round(32 + k * 32)})`;
}

function colorVelocity(vNorm: number): [number, number, number] {
  const t = clamp01(vNorm);
  if (t < 0.35) {
    const k = t / 0.35;
    return [12 + k * 14, 24 + k * 76, 52 + k * 90];
  }
  if (t < 0.7) {
    const k = (t - 0.35) / 0.35;
    return [26 + k * 12, 100 + k * 96, 142 - k * 18];
  }
  const k = (t - 0.7) / 0.3;
  return [38 + k * 212, 196 + k * 44, 124 - k * 90];
}

function colorOxygen(o2Norm: number): [number, number, number] {
  const t = clamp01(o2Norm);
  if (t < 0.3) {
    const k = t / 0.3;
    return [110 + k * 80, 26 + k * 22, 24 + k * 16];
  }
  if (t < 0.65) {
    const k = (t - 0.3) / 0.35;
    return [190 - k * 130, 48 + k * 100, 40 + k * 130];
  }
  const k = (t - 0.65) / 0.35;
  return [60 - k * 44, 148 + k * 54, 170 + k * 75];
}

function colorCO(norm: number): [number, number, number] {
  const t = clamp01(norm);
  if (t < 0.35) {
    const k = t / 0.35;
    return [14 + k * 48, 20 + k * 34, 34 + k * 50];
  }
  if (t < 0.7) {
    const k = (t - 0.35) / 0.35;
    return [62 + k * 165, 54 + k * 85, 84 - k * 55];
  }
  const k = (t - 0.7) / 0.3;
  return [227 + k * 28, 139 + k * 90, 29 - k * 15];
}

function colorSmoke(norm: number): [number, number, number] {
  const t = clamp01(norm);
  return [
    14 + Math.pow(t, 0.7) * 165,
    18 + Math.pow(t, 0.75) * 152,
    26 + Math.pow(t, 0.8) * 138,
  ];
}

function colorPressure(pSigned: number): [number, number, number] {
  const t = Math.max(-1, Math.min(1, pSigned));
  if (t < 0) {
    const k = -t;
    return [18 + (1 - k) * 14, 30 + k * 150, 48 + k * 195];
  }
  const k = t;
  return [32 + k * 212, 30 + k * 66, 48 - k * 18];
}

export class StoveRenderer {
  private fieldCanvas: HTMLCanvasElement;
  private fieldCtx: CanvasRenderingContext2D;
  private imgData: ImageData;
  miniRect: MiniViewRect = {
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    doorX: 0,
    doorY: 0,
    doorW: 0,
    doorH: 0,
  };

  constructor() {
    this.fieldCanvas = document.createElement('canvas');
    this.fieldCanvas.width = NX;
    this.fieldCanvas.height = NY;
    const ctx = this.fieldCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.fieldCtx = ctx;
    this.imgData = ctx.createImageData(NX, NY);
  }

  /** Checks if cursor is over the loading door inside the mini front-elevation inset */
  hitTestMiniFrontDoor(sx: number, sy: number): boolean {
    const m = this.miniRect;
    return sx >= m.x && sx <= m.x + m.w && sy >= m.y && sy <= m.y + m.h;
  }

  hitTestHandle(
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams,
    sx: number,
    sy: number
  ): DragTarget {
    const hitR = 16;

    // 1. Chimney collar handle
    const [chSx, chSy] = worldToScreen(vp, solver.chimneyCenterX, solver.stoveH + 0.032);
    if (Math.hypot(sx - chSx, sy - chSy) < 28) return 'chimney';

    // 2. Baffle handles
    if (params.baffleEnabled) {
      const [bx2, by2] = worldToScreen(vp, solver.baffleSeg.x2, solver.baffleSeg.y2);
      if (Math.hypot(sx - bx2, sy - by2) < hitR + 4) return 'baffle_tip';

      const [bx1, by1] = worldToScreen(vp, solver.baffleSeg.x1, solver.baffleSeg.y1);
      if (Math.hypot(sx - bx1, sy - by1) < hitR + 4) return 'baffle_anchor';
    }

    // 3. Lower hinged intake damper handle
    const theta = (params.damperAngleDeg * Math.PI) / 180;
    const dH = params.damperHeightCm / 100;
    const hx = -dH * Math.sin(theta);
    const hy = dH * Math.cos(theta);
    const [dSx, dSy] = worldToScreen(vp, hx, hy);
    const [dMidSx, dMidSy] = worldToScreen(vp, hx * 0.5, hy * 0.5);
    if (Math.hypot(sx - dSx, sy - dSy) < 22 || Math.hypot(sx - dMidSx, sy - dMidSy) < 18) {
      return 'damper';
    }

    // 4. Upper loading door edge (click to toggle)
    const ldBot = params.loadDoorBottomYCm / 100;
    const ldTop = ldBot + params.loadDoorHeightCm / 100;
    const [ldX, ldYTop] = worldToScreen(vp, -0.002, ldTop);
    const [, ldYBot] = worldToScreen(vp, -0.002, ldBot);
    if (Math.abs(sx - ldX) < 16 && sy >= ldYTop - 6 && sy <= ldYBot + 6) {
      return 'load_door';
    }

    return 'none';
  }

  render(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams,
    layer: VisualizationLayer,
    overlays: StoveOverlays,
    hoverHandle: DragTarget,
    activeDrag: DragTarget
  ): void {
    const { width, height, scale } = vp;

    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, width, height);

    this.drawBackgroundGrid(ctx, vp, solver);

    // Offscreen smooth CFD field
    this.renderFieldBitmap(solver, params, layer);
    const [domX0S, domY1S] = worldToScreen(vp, solver.domX0, solver.domY0 + NY * solver.dx);
    const domWS = NX * solver.dx * scale;
    const domHS = NY * solver.dx * scale;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.fieldCanvas, domX0S, domY1S, domWS, domHS);
    ctx.restore();

    this.drawIntakeStreamHints(ctx, vp, solver, params);

    if (overlays.isotherms) {
      this.drawIsotherms(ctx, vp, solver);
    }
    if (overlays.particles) {
      this.drawParticles(ctx, vp, solver, layer);
    }
    if (overlays.vectors) {
      this.drawVectors(ctx, vp, solver);
    }

    this.drawGrateAndWood(ctx, vp, solver, params);
    this.drawStoveShell(ctx, vp, solver, params);
    this.drawLoadDoorSide(ctx, vp, solver, params, hoverHandle);
    this.drawBaffle(ctx, vp, solver, params, hoverHandle, activeDrag);
    this.drawHingedDamper(ctx, vp, params, hoverHandle, activeDrag);
    this.drawChimneyHandle(ctx, vp, solver, hoverHandle, activeDrag);

    if (overlays.dimensions) {
      this.drawDimensions(ctx, vp, solver, params);
    }

    // Mini Front Elevation view (shows widthwise layout of 28x5 damper & centered 18x18 loading door!)
    this.drawMiniFrontElevation(ctx, vp, solver, params, hoverHandle === 'load_door');

    this.drawLegend(ctx, vp, layer);
  }

  private drawBackgroundGrid(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver
  ): void {
    const xMaxCm = Math.ceil(solver.stoveL * 100) + 12;
    const yMaxCm = Math.ceil(solver.stoveH * 100) + 18;
    const [x0, yTop] = worldToScreen(vp, -0.18, yMaxCm / 100);
    const [x1, yBot] = worldToScreen(vp, xMaxCm / 100, -0.06);

    ctx.save();
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let xCm = -16; xCm <= xMaxCm; xCm += 2) {
      const [sx] = worldToScreen(vp, xCm / 100, 0);
      ctx.moveTo(Math.round(sx) + 0.5, yTop);
      ctx.lineTo(Math.round(sx) + 0.5, yBot);
    }
    for (let yCm = -4; yCm <= yMaxCm; yCm += 2) {
      const [, sy] = worldToScreen(vp, 0, yCm / 100);
      ctx.moveTo(x0, Math.round(sy) + 0.5);
      ctx.lineTo(x1, Math.round(sy) + 0.5);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.52)';
    ctx.beginPath();
    for (let xCm = -10; xCm <= xMaxCm; xCm += 10) {
      const [sx] = worldToScreen(vp, xCm / 100, 0);
      ctx.moveTo(Math.round(sx) + 0.5, yTop);
      ctx.lineTo(Math.round(sx) + 0.5, yBot);
    }
    for (let yCm = 0; yCm <= yMaxCm; yCm += 10) {
      const [, sy] = worldToScreen(vp, 0, yCm / 100);
      ctx.moveTo(x0, Math.round(sy) + 0.5);
      ctx.lineTo(x1, Math.round(sy) + 0.5);
    }
    ctx.stroke();

    const [, floorY] = worldToScreen(vp, 0, 0);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, floorY + 6);
    ctx.lineTo(x1, floorY + 6);
    ctx.stroke();
    ctx.restore();
  }

  private renderFieldBitmap(
    solver: StoveSolver,
    params: StoveParams,
    layer: VisualizationLayer
  ): void {
    const data = this.imgData.data;
    const tAmbC = params.ambientTempC;

    for (let j = 0; j < NY; j++) {
      const rowOffset = (NY - 1 - j) * NX * 4;
      const wy = solver.cellCenterY(j);

      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const px = rowOffset + i * 4;
        const wx = solver.cellCenterX(i);

        const insideStove =
          wx >= -0.002 &&
          wx <= solver.stoveL + 0.002 &&
          wy >= -0.002 &&
          wy <= solver.stoveH + 0.002;
        const insideVestibule = wx < 0 && wx > solver.domX0 + 0.005 && wy >= 0 && wy <= solver.stoveH;
        const insideChimney =
          wy > solver.stoveH && i >= solver.chimneyI0 && i <= solver.chimneyI1;

        if (!insideStove && !insideVestibule && !insideChimney) {
          data[px + 3] = 0;
          continue;
        }

        if (solver.isSolid(solver.cellType[k])) {
          data[px + 3] = 0;
          continue;
        }

        let r = 0;
        let g = 0;
        let b = 0;
        let a = insideVestibule ? 115 : 235;

        if (layer === 'thermal_flame') {
          const tempC = solver.T[k] - 273.15;
          const normT = (tempC - tAmbC) / 960;
          [r, g, b] = colorThermal(normT);
          const q = solver.heatRate[k];
          if (q > 40000) {
            const flame = clamp01(Math.log10(q / 40000) / 2.2);
            r = Math.min(255, r + flame * 115);
            g = Math.min(255, g + flame * 135);
            b = Math.min(255, b + flame * 55);
          }
          const smk = solver.smoke[k];
          if (smk > 0.12 && normT < 0.58) {
            const sBlend = clamp01((smk - 0.12) * 0.65);
            r = r * (1 - sBlend) + 128 * sBlend;
            g = g * (1 - sBlend) + 128 * sBlend;
            b = b * (1 - sBlend) + 132 * sBlend;
          }
          if (insideVestibule) {
            const spd = Math.hypot(solver.u[k], solver.v[k]);
            a = Math.round(clamp01(spd * 0.45) * 95);
            // Warm smoke color if backdraft spills out upper door!
            if (solver.u[k] < -0.05 && smk > 0.08) {
              r = 217;
              g = 119;
              b = 6;
              a = Math.max(a, 110);
            } else {
              r = 56;
              g = 189;
              b = 248;
            }
          }
        } else if (layer === 'velocity') {
          [r, g, b] = colorVelocity(Math.hypot(solver.u[k], solver.v[k]) / 2.6);
          if (insideVestibule) a = 140;
        } else if (layer === 'oxygen') {
          const o2Pct = (solver.o2[k] / 0.233) * 20.9;
          [r, g, b] = colorOxygen(o2Pct / 20.9);
          if (insideVestibule) a = 110;
        } else if (layer === 'co') {
          [r, g, b] = colorCO((solver.co[k] * 125000) / 6500);
          if (insideVestibule) a = 60;
        } else if (layer === 'smoke') {
          [r, g, b] = colorSmoke(solver.smoke[k]);
          if (insideVestibule) a = 80;
        } else if (layer === 'pressure') {
          [r, g, b] = colorPressure(solver.p[k] * 1.15);
          if (insideVestibule) a = 100;
        }

        data[px] = r;
        data[px + 1] = g;
        data[px + 2] = b;
        data[px + 3] = a;
      }
    }

    this.fieldCtx.putImageData(this.imgData, 0, 0);
  }

  private drawIntakeStreamHints(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams
  ): void {
    ctx.save();
    // 1. Lower intake damper arrows
    if (params.damperAngleDeg > 2 && solver.telemetry.intakeVelMs > 0.04) {
      const [xEnd, yMid] = worldToScreen(vp, -0.006, (params.damperHeightCm / 100) * 0.5);
      const [xStart] = worldToScreen(vp, -0.082, 0);
      const alpha = clamp01(solver.telemetry.intakeVelMs / 1.4) * 0.58;
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.5;
      for (const dy of [-7, 0, 7]) {
        const y = yMid + dy;
        ctx.beginPath();
        ctx.moveTo(xStart, y);
        ctx.lineTo(xEnd - 6, y);
        ctx.moveTo(xEnd - 11, y - 3);
        ctx.lineTo(xEnd - 5, y);
        ctx.lineTo(xEnd - 11, y + 3);
        ctx.stroke();
      }
    }

    // 2. Upper loading door arrows (cool blue in / orange backdraft out at top!)
    if (params.loadDoorOpenDeg > 3) {
      const ldBot = params.loadDoorBottomYCm / 100;
      const ldH = params.loadDoorHeightCm / 100;
      const [xEnd] = worldToScreen(vp, -0.006, ldBot + ldH * 0.5);
      const [xStart] = worldToScreen(vp, -0.085, ldBot + ldH * 0.5);
      const nArrows = 3;
      for (let m = 0; m < nArrows; m++) {
        const frac = (m + 0.5) / nArrows;
        const [, y] = worldToScreen(vp, 0, ldBot + frac * ldH);
        const isSpill = solver.telemetry.backdraftWarning && m === nArrows - 1;
        ctx.strokeStyle = isSpill ? 'rgba(251, 146, 60, 0.85)' : 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        if (isSpill) {
          ctx.moveTo(xEnd - 2, y);
          ctx.lineTo(xStart + 4, y);
          ctx.moveTo(xStart + 10, y - 3.5);
          ctx.lineTo(xStart + 3, y);
          ctx.lineTo(xStart + 10, y + 3.5);
        } else {
          ctx.moveTo(xStart, y);
          ctx.lineTo(xEnd - 6, y);
          ctx.moveTo(xEnd - 11, y - 3.5);
          ctx.lineTo(xEnd - 5, y);
          ctx.lineTo(xEnd - 11, y + 3.5);
        }
        ctx.stroke();
      }
    }

    // 3. Built-in secondary air vent arrow when loading door is closed
    if (
      params.loadDoorOpenDeg <= 1.5 &&
      params.loadDoorAirPct > 1 &&
      solver.telemetry.loadDoorAirVelMs > 0.04
    ) {
      const [vy0, vy1] = solver.getLoadDoorAirYRangeM(params);
      const [, yMid] = worldToScreen(vp, 0, (vy0 + vy1) * 0.5);
      const [xEnd] = worldToScreen(vp, -0.004, 0);
      const [xStart] = worldToScreen(vp, -0.072, 0);
      const alpha = clamp01(0.35 + (params.loadDoorAirPct / 100) * 0.55);
      ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(xStart, yMid);
      ctx.lineTo(xEnd - 4, yMid);
      ctx.moveTo(xEnd - 9, yMid - 3.5);
      ctx.lineTo(xEnd - 3, yMid);
      ctx.lineTo(xEnd - 9, yMid + 3.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawIsotherms(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver
  ): void {
    const levels = [200, 350, 500, 700, 900];
    ctx.save();
    ctx.lineWidth = 1;
    for (const targetC of levels) {
      const targetK = targetC + 273.15;
      ctx.strokeStyle =
        targetC >= 700
          ? 'rgba(254, 243, 199, 0.45)'
          : targetC >= 500
          ? 'rgba(251, 191, 36, 0.35)'
          : 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      for (let j = solver.jStoveY0; j < solver.jStoveY1; j++) {
        for (let i = solver.iStoveX0; i < solver.iStoveX1; i++) {
          const k00 = j * NX + i;
          const k10 = k00 + 1;
          const k01 = k00 + NX;
          const k11 = k01 + 1;
          if (
            solver.isSolid(solver.cellType[k00]) ||
            solver.isSolid(solver.cellType[k10]) ||
            solver.isSolid(solver.cellType[k01]) ||
            solver.isSolid(solver.cellType[k11])
          ) {
            continue;
          }
          const v00 = solver.T[k00] - targetK;
          const v10 = solver.T[k10] - targetK;
          const v01 = solver.T[k01] - targetK;
          const v11 = solver.T[k11] - targetK;
          const pts: [number, number][] = [];
          const x0 = solver.cellCenterX(i);
          const y0 = solver.cellCenterY(j);
          if ((v00 > 0) !== (v10 > 0)) pts.push(worldToScreen(vp, x0 + (v00 / (v00 - v10)) * solver.dx, y0));
          if ((v10 > 0) !== (v11 > 0)) pts.push(worldToScreen(vp, x0 + solver.dx, y0 + (v10 / (v10 - v11)) * solver.dx));
          if ((v01 > 0) !== (v11 > 0)) pts.push(worldToScreen(vp, x0 + (v01 / (v01 - v11)) * solver.dx, y0 + solver.dx));
          if ((v00 > 0) !== (v01 > 0)) pts.push(worldToScreen(vp, x0, y0 + (v00 / (v00 - v01)) * solver.dx));
          if (pts.length >= 2) {
            ctx.moveTo(pts[0][0], pts[0][1]);
            ctx.lineTo(pts[1][0], pts[1][1]);
          }
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    layer: VisualizationLayer
  ): void {
    ctx.save();
    for (let m = 0; m < solver.particles.length; m++) {
      const p = solver.particles[m];
      const [sx, sy] = worldToScreen(vp, p.x, p.y);
      const lifeRatio = 1 - p.age / p.life;
      if (lifeRatio <= 0) continue;

      if (layer === 'thermal_flame') {
        if (p.temp > 520) ctx.fillStyle = `rgba(255, 237, 179, ${(lifeRatio * 0.72).toFixed(2)})`;
        else if (p.temp > 260) ctx.fillStyle = `rgba(251, 146, 60, ${(lifeRatio * 0.55).toFixed(2)})`;
        else ctx.fillStyle = `rgba(125, 211, 252, ${(lifeRatio * 0.55).toFixed(2)})`;
      } else {
        ctx.fillStyle = `rgba(241, 245, 249, ${(lifeRatio * 0.65).toFixed(2)})`;
      }

      ctx.beginPath();
      ctx.arc(sx, sy, p.temp > 600 ? 2.1 : 1.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawVectors(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.lineWidth = 1.1;

    const stride = 3;
    for (let j = solver.jStoveY0; j < NY - 1; j += stride) {
      for (let i = 3; i <= solver.iStoveX1; i += stride) {
        const k = j * NX + i;
        if (solver.isSolid(solver.cellType[k])) continue;
        const wx = solver.cellCenterX(i);
        const wy = solver.cellCenterY(j);
        const inStove = wx >= 0 && wx <= solver.stoveL && wy >= 0 && wy <= solver.stoveH;
        const inChimney = wy > solver.stoveH && i >= solver.chimneyI0 && i <= solver.chimneyI1;
        if (!inStove && !inChimney) continue;

        const u = solver.u[k];
        const v = solver.v[k];
        const spd = Math.hypot(u, v);
        if (spd < 0.05) continue;

        const [sx, sy] = worldToScreen(vp, wx, wy);
        const len = Math.min(20, 4 + spd * 8.5);
        const ang = Math.atan2(-v, u);
        const ex = sx + Math.cos(ang) * len;
        const ey = sy + Math.sin(ang) * len;

        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - Math.cos(ang - 0.55) * 4, ey - Math.sin(ang - 0.55) * 4);
        ctx.lineTo(ex - Math.cos(ang + 0.55) * 4, ey - Math.sin(ang + 0.55) * 4);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawGrateAndWood(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams
  ): void {
    const gX0M = params.grateOffsetXCm / 100;
    const gX1M = gX0M + params.grateLengthCm / 100;
    const gHM = params.grateHeightCm / 100;
    const [gx0, gTop] = worldToScreen(vp, gX0M, gHM);
    const [gx1, gBot] = worldToScreen(vp, gX1M, 0);
    const gw = gx1 - gx0;
    const gh = gBot - gTop;

    ctx.save();
    const ember = solver.emberHeat;
    const woodLoadFrac = clamp01((params.woodPowerKw - 1.5) / 12.5);
    const logH = (0.02 + woodLoadFrac * 0.022) * vp.scale;

    const grad = ctx.createRadialGradient(
      (gx0 + gx1) * 0.5,
      gTop - logH * 0.35,
      gw * 0.06,
      (gx0 + gx1) * 0.5,
      gTop - logH * 0.2,
      gw * 0.48
    );
    grad.addColorStop(0, `rgba(255, 145, 30, ${(0.22 + ember * 0.5).toFixed(2)})`);
    grad.addColorStop(0.55, `rgba(234, 88, 12, ${(0.1 + ember * 0.25).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx0 - 10, gTop - logH * 2.2, gw + 20, logH * 2.4);

    // Wood logs scaled to grate length
    const gMid = (gX0M + gX1M) * 0.5;
    const gSpan = gX1M - gX0M;
    const logs = [
      { cx: gMid - gSpan * 0.22, rx: gSpan * 0.2, ry: 0.013, ang: -0.04 },
      { cx: gMid + gSpan * 0.2, rx: gSpan * 0.21, ry: 0.014, ang: 0.05 },
      { cx: gMid, rx: gSpan * 0.19, ry: 0.013, ang: -0.02, lift: 0.016 },
    ];
    for (const lg of logs) {
      const [lx, ly] = worldToScreen(vp, lg.cx, gHM + 0.012 + (lg.lift ?? 0));
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(lg.ang);
      ctx.fillStyle = '#1E1612';
      ctx.strokeStyle = `rgba(249, 115, 22, ${(0.25 + ember * 0.65).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(
        -lg.rx * vp.scale,
        -lg.ry * vp.scale * (0.85 + woodLoadFrac * 0.35),
        lg.rx * 2 * vp.scale,
        lg.ry * 2 * vp.scale * (0.85 + woodLoadFrac * 0.35),
        4
      );
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = `rgba(253, 224, 71, ${(ember * 0.7).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-lg.rx * 0.65 * vp.scale, lg.ry * 0.45 * vp.scale);
      ctx.lineTo(lg.rx * 0.55 * vp.scale, lg.ry * 0.45 * vp.scale);
      ctx.stroke();
      ctx.restore();
    }

    // Steel grate frame
    ctx.fillStyle = '#334155';
    ctx.fillRect(gx0, gTop, 5, gh);
    ctx.fillRect(gx1 - 5, gTop, 5, gh);
    ctx.fillRect(gx0, gTop - 2, gw, 5);
    const nBars = Math.round(12 + (1 - params.grateOpenPct / 100) * 14);
    for (let b = 1; b < nBars; b++) {
      const bx = gx0 + (b / nBars) * gw;
      ctx.fillStyle = ember > 0.5 ? '#9A3412' : '#475569';
      ctx.fillRect(bx - 1.5, gTop - 2, 3, 5.5);
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(gx0, gTop, gw, gh);
    ctx.restore();
  }

  private drawStoveShell(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams
  ): void {
    const wallPx = Math.max(4, (params.wallThicknessMm / 1000) * vp.scale * 1.4);
    const [x0, yTop] = worldToScreen(vp, 0, solver.stoveH);
    const [x1, yBot] = worldToScreen(vp, solver.stoveL, 0);
    const [, yDamperTop] = worldToScreen(vp, 0, params.damperHeightCm / 100);
    const [, yLdBot] = worldToScreen(vp, 0, params.loadDoorBottomYCm / 100);
    const [, yLdTop] = worldToScreen(vp, 0, (params.loadDoorBottomYCm + params.loadDoorHeightCm) / 100);

    const [chX0] = worldToScreen(vp, solver.chimneyCenterX - solver.chimneyDiaM * 0.5, solver.stoveH);
    const [chX1] = worldToScreen(vp, solver.chimneyCenterX + solver.chimneyDiaM * 0.5, solver.stoveH);
    const [, chTopY] = worldToScreen(vp, solver.chimneyCenterX, solver.stoveH + 0.125);

    ctx.save();
    const drawHeatSeg = (ax: number, ay: number, bx: number, by: number, tempC: number) => {
      ctx.strokeStyle = steelGlowColor(tempC);
      ctx.lineWidth = wallPx;
      ctx.lineCap = 'square';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    };

    const topC = solver.telemetry.avgWallTempC;
    const peakTopC = solver.telemetry.peakWallTempC;

    // Floor & Back wall
    drawHeatSeg(x0 - wallPx * 0.3, yBot + wallPx * 0.5, x1 + wallPx * 0.5, yBot + wallPx * 0.5, topC * 0.55);
    drawHeatSeg(x1 + wallPx * 0.5, yBot + wallPx * 0.5, x1 + wallPx * 0.5, yTop - wallPx * 0.5, topC * 0.9);

    // Front wall mullions around lower intake & upper loading door
    if (yDamperTop > yLdBot) {
      drawHeatSeg(x0 - wallPx * 0.5, yDamperTop, x0 - wallPx * 0.5, yLdBot, topC * 0.8);
    }
    if (yLdTop > yTop) {
      drawHeatSeg(x0 - wallPx * 0.5, yLdTop, x0 - wallPx * 0.5, yTop - wallPx * 0.5, topC * 0.85);
    }

    // Roof segments
    drawHeatSeg(x0 - wallPx * 0.5, yTop - wallPx * 0.5, chX0, yTop - wallPx * 0.5, (topC + peakTopC) * 0.5);
    drawHeatSeg(chX1, yTop - wallPx * 0.5, x1 + wallPx * 0.5, yTop - wallPx * 0.5, topC * 0.95);

    // Chimney stub walls
    const flueTempC = solver.telemetry.flueTempC;
    drawHeatSeg(chX0 - wallPx * 0.35, yTop - wallPx * 0.5, chX0 - wallPx * 0.35, chTopY, flueTempC * 0.72);
    drawHeatSeg(chX1 + wallPx * 0.35, yTop - wallPx * 0.5, chX1 + wallPx * 0.35, chTopY, flueTempC * 0.72);

    ctx.fillStyle = '#475569';
    ctx.fillRect(chX0 - wallPx * 0.9, yTop - wallPx - 4, chX1 - chX0 + wallPx * 1.8, 5);

    if (peakTopC > 220) {
      const glowA = clamp01((peakTopC - 220) / 420) * 0.45;
      const g = ctx.createLinearGradient(0, yTop - wallPx - 18, 0, yTop - wallPx);
      g.addColorStop(0, 'rgba(249, 115, 22, 0)');
      g.addColorStop(1, `rgba(249, 115, 22, ${glowA.toFixed(2)})`);
      ctx.fillStyle = g;
      ctx.fillRect(x0, yTop - wallPx - 18, chX0 - x0, 18);
      ctx.fillRect(chX1, yTop - wallPx - 18, x1 - chX1, 18);
    }
    ctx.restore();
  }

  /** Renders side-view cross section of the upper side-hinged 18x18 cm loading door */
  private drawLoadDoorSide(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams,
    hoverHandle: DragTarget
  ): void {
    const ldBot = params.loadDoorBottomYCm / 100;
    const ldH = params.loadDoorHeightCm / 100;
    const ldW = params.loadDoorWidthCm / 100;
    const [x, yBot] = worldToScreen(vp, -0.002, ldBot);
    const [, yTop] = worldToScreen(vp, -0.002, ldBot + ldH);
    const isHot = hoverHandle === 'load_door';
    const isOpen = params.loadDoorOpenDeg > 1.5;

    ctx.save();
    if (!isOpen) {
      const [vy0, vy1] = solver.getLoadDoorAirYRangeM(params);
      const [, vyTopPx] = worldToScreen(vp, -0.002, vy1);
      const [, vyBotPx] = worldToScreen(vp, -0.002, vy0);
      const ventOpen = params.loadDoorAirPct > 0.5;

      // Closed steel door leaf in cross-section (split around vent opening if open)
      ctx.strokeStyle = isHot ? '#FBBF24' : '#E2E8F0';
      ctx.lineWidth = isHot ? 6 : 4.5;
      if (ventOpen) {
        ctx.beginPath();
        ctx.moveTo(x - 1, yTop + 1);
        ctx.lineTo(x - 1, vyTopPx);
        ctx.moveTo(x - 1, vyBotPx);
        ctx.lineTo(x - 1, yBot - 1);
        ctx.stroke();
        // Highlighted cyan vent channel
        ctx.fillStyle = 'rgba(34, 211, 238, 0.25)';
        ctx.fillRect(x - 4, vyTopPx, 7, Math.max(4, vyBotPx - vyTopPx));
      } else {
        ctx.beginPath();
        ctx.moveTo(x - 1, yTop + 1);
        ctx.lineTo(x - 1, yBot - 1);
        ctx.stroke();
      }

      // Tiny handle knob on side view
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(x - 8, (yTop + yBot) * 0.5 - 5, 4, 10);
    } else {
      // Side projection of open outward-swung door leaf (width * sin(angle))
      const projM = Math.sin((Math.min(90, params.loadDoorOpenDeg) * Math.PI) / 180) * ldW;
      const projPx = projM * vp.scale;
      ctx.fillStyle = solver.telemetry.backdraftWarning
        ? 'rgba(249, 115, 22, 0.20)'
        : 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = isHot
        ? '#FDE68A'
        : solver.telemetry.backdraftWarning
        ? '#FB923C'
        : '#38BDF8';
      ctx.lineWidth = 1.6;
      ctx.fillRect(x - projPx, yTop, projPx, yBot - yTop);
      ctx.strokeRect(x - projPx, yTop, projPx, yBot - yTop);
    }

    // Top & bottom door frame ticks
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(x - 4, yTop - 2, 7, 3);
    ctx.fillRect(x - 4, yBot - 1, 7, 3);

    if (isHot) {
      ctx.font = '500 10.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#FEF3C7';
      ctx.textAlign = 'right';
      ctx.fillText(
        isOpen ? 'Klikkaa: sulje luukku' : 'Klikkaa: avaa luukku',
        x - 14,
        yTop + 12
      );
    }
    ctx.restore();
  }

  /** Renders compact CAD Front Elevation inset in top-right corner */
  private drawMiniFrontElevation(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams,
    highlightLoadDoor: boolean
  ): void {
    const panelW = 166;
    const panelH = 148;
    const px = vp.width - panelW - 16;
    const py = 16;

    // Fit front width x height cleanly inside panel
    const innerPadX = 24;
    const innerTop = 28;
    const innerBot = 24;
    const W = params.stoveWidthCm / 100;
    const H = params.stoveHeightCm / 100;
    const mScale = Math.min(
      (panelW - innerPadX * 2) / W,
      (panelH - innerTop - innerBot) / H
    );
    const boxW = W * mScale;
    const boxH = H * mScale;
    const bx = px + (panelW - boxW) * 0.5;
    const by = py + innerTop + (panelH - innerTop - innerBot - boxH) * 0.5;

    ctx.save();
    // Panel frame
    ctx.fillStyle = 'rgba(11, 17, 27, 0.92)';
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.85)';
    ctx.lineWidth = 1;
    ctx.fillRect(px, py, panelW, panelH);
    ctx.strokeRect(px, py, panelW, panelH);

    // Header text
    ctx.font = '500 10px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'left';
    ctx.fillText('Etukuva', px + 9, py + 14);
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${params.stoveWidthCm.toFixed(0)} × ${params.stoveHeightCm.toFixed(0)} cm`,
      px + panelW - 9,
      py + 14
    );

    // Stove front shell
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = steelGlowColor(solver.telemetry.avgWallTempC * 0.82);
    ctx.lineWidth = 2;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    // 1. Lower bottom-hinged air intake door (centered widthwise)
    const dW = (params.damperWidthCm / 100) * mScale;
    const dH = (params.damperHeightCm / 100) * mScale;
    const dx = bx + (boxW - dW) * 0.5;
    const dy = by + boxH - dH;
    const damperOpen = params.damperAngleDeg > 2;
    ctx.fillStyle = damperOpen ? '#082F49' : '#0F172A';
    ctx.strokeStyle = damperOpen ? '#38BDF8' : '#94A3B8';
    ctx.lineWidth = 1.2;
    ctx.fillRect(dx, dy, dW, dH);
    ctx.strokeRect(dx, dy, dW, dH);

    // 2. Upper centered side-hinged wood-loading door (default 18 x 18 cm)
    const lW = (params.loadDoorWidthCm / 100) * mScale;
    const lH = (params.loadDoorHeightCm / 100) * mScale;
    const lBot = (params.loadDoorBottomYCm / 100) * mScale;
    const lx = bx + (boxW - lW) * 0.5;
    const ly = by + boxH - lBot - lH;

    // Save hitbox for click-to-toggle on front inset
    this.miniRect = {
      x: px,
      y: py,
      w: panelW,
      h: panelH,
      doorX: lx,
      doorY: ly,
      doorW: lW,
      doorH: lH,
    };

    const isOpen = params.loadDoorOpenDeg > 1.5;
    // Opening interior glow
    if (isOpen) {
      const g = ctx.createRadialGradient(
        lx + lW * 0.5,
        ly + lH * 0.72,
        2,
        lx + lW * 0.5,
        ly + lH * 0.5,
        lW * 0.7
      );
      g.addColorStop(0, `rgba(251, 146, 60, ${(0.35 + solver.emberHeat * 0.5).toFixed(2)})`);
      g.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = '#0F172A';
    }
    ctx.fillRect(lx, ly, lW, lH);
    ctx.strokeStyle = highlightLoadDoor || isOpen ? '#F59E0B' : '#CBD5E1';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(lx, ly, lW, lH);

    // Swung door leaf perspective when open
    const hingeLeft = params.loadDoorHingeSide === 'left';
    const hx = hingeLeft ? lx : lx + lW;
    if (isOpen) {
      const cosA = Math.cos((Math.min(110, params.loadDoorOpenDeg) * Math.PI) / 180);
      const leafX = hingeLeft ? hx + lW * cosA : hx - lW * cosA;
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(hx, ly);
      ctx.lineTo(leafX, ly - 3);
      ctx.lineTo(leafX, ly + lH + 3);
      ctx.lineTo(hx, ly + lH);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Handle on opposite edge from hinge
      const handleX = hingeLeft ? lx + lW - 4 : lx + 2;
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(handleX, ly + lH * 0.5 - 4, 2.2, 8);

      // Built-in secondary air vent grille on loading door front face
      const vFrac =
        params.loadDoorAirPos === 'bottom'
          ? 0.8
          : params.loadDoorAirPos === 'middle'
          ? 0.5
          : 0.2;
      const vW = lW * 0.58;
      const vH = Math.max(4, lH * 0.14);
      const vx = lx + (lW - vW) * 0.5;
      const vy = ly + lH * vFrac - vH * 0.5;
      const ventOpen = params.loadDoorAirPct > 0.5;

      ctx.fillStyle = ventOpen ? '#083344' : '#1E293B';
      ctx.strokeStyle = ventOpen ? '#22D3EE' : '#64748B';
      ctx.lineWidth = 0.9;
      ctx.fillRect(vx, vy, vW, vH);
      ctx.strokeRect(vx, vy, vW, vH);

      // Slotted openings showing active % visually
      if (ventOpen) {
        const openW = vW * (params.loadDoorAirPct / 100);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.fillRect(vx + (vW - openW) * 0.5, vy + 1, openW, Math.max(2, vH - 2));
      }
    }

    // Hinge pins on chosen side
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(hx - 1.5, ly + lH * 0.2 - 2, 3, 4);
    ctx.fillRect(hx - 1.5, ly + lH * 0.8 - 2, 3, 4);

    // Footer caption showing door size & click affordance
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = isOpen ? '#FCD34D' : '#94A3B8';
    ctx.textAlign = 'center';
    ctx.fillText(
      `Luukku ${params.loadDoorWidthCm.toFixed(0)}×${params.loadDoorHeightCm.toFixed(0)} cm · ${
        isOpen ? `${params.loadDoorOpenDeg.toFixed(0)}°` : 'kiinni'
      }`,
      px + panelW * 0.5,
      py + panelH - 8
    );

    ctx.restore();
  }

  private drawBaffle(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams,
    hoverHandle: DragTarget,
    activeDrag: DragTarget
  ): void {
    if (!params.baffleEnabled) return;
    const { x1, y1, x2, y2, choked } = solver.baffleSeg;
    const [sx1, sy1] = worldToScreen(vp, x1, y1);
    const [sx2, sy2] = worldToScreen(vp, x2, y2);
    const bMidC = solver.telemetry.peakGasTempC * 0.68;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = choked ? '#DC2626' : steelGlowColor(bMidC);
    ctx.lineWidth = Math.max(5.5, 0.006 * vp.scale);
    ctx.beginPath();
    ctx.moveTo(sx1, sy1);
    ctx.lineTo(sx2, sy2);
    ctx.stroke();

    ctx.strokeStyle = choked ? 'rgba(254, 202, 202, 0.8)' : 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx1, sy1);
    ctx.lineTo(sx2, sy2);
    ctx.stroke();

    const ancHot = hoverHandle === 'baffle_anchor' || activeDrag === 'baffle_anchor';
    ctx.fillStyle = ancHot ? '#F59E0B' : '#1E293B';
    ctx.strokeStyle = ancHot ? '#FEF3C7' : '#CBD5E1';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(sx1, sy1, ancHot ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const tipHot = hoverHandle === 'baffle_tip' || activeDrag === 'baffle_tip';
    ctx.fillStyle = tipHot ? '#F59E0B' : '#0F172A';
    ctx.strokeStyle = tipHot ? '#FEF3C7' : '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx2, sy2, tipHot ? 7.5 : 5.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (tipHot || ancHot) {
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#FEF3C7';
      ctx.fillText(
        tipHot
          ? `Vinolevy ${params.baffleLengthCm.toFixed(0)} cm · ${params.baffleAngleDeg.toFixed(0)}°`
          : `Kiinnitys y=${params.baffleAnchorYCm.toFixed(1)} cm`,
        (tipHot ? sx2 : sx1) - 48,
        (tipHot ? sy2 : sy1) - 14
      );
    }
    ctx.restore();
  }

  private drawHingedDamper(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    params: StoveParams,
    hoverHandle: DragTarget,
    activeDrag: DragTarget
  ): void {
    const thetaRad = (params.damperAngleDeg * Math.PI) / 180;
    const h = params.damperHeightCm / 100;
    const [hx, hy] = worldToScreen(vp, -0.002, 0);
    const [tx, ty] = worldToScreen(vp, -0.002 - h * Math.sin(thetaRad), h * Math.cos(thetaRad));
    const [, topSillY] = worldToScreen(vp, 0, h);

    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(hx, hy, h * vp.scale, -Math.PI, -Math.PI * 0.5, false);
    ctx.stroke();
    ctx.setLineDash([]);

    if (params.damperAngleDeg > 2) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hx, topSillY);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    const hot = hoverHandle === 'damper' || activeDrag === 'damper';
    ctx.strokeStyle = hot ? '#38BDF8' : '#CBD5E1';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hot ? '#06B6D4' : '#0F172A';
    ctx.strokeStyle = hot ? '#ECFEFF' : '#06B6D4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, hot ? 7 : 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (hot) {
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#CFFAFE';
      ctx.fillText(`Luukku ${params.damperAngleDeg.toFixed(0)}°`, tx - 68, ty - 12);
    }
    ctx.restore();
  }

  private drawChimneyHandle(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    hoverHandle: DragTarget,
    activeDrag: DragTarget
  ): void {
    const [cx, cy] = worldToScreen(vp, solver.chimneyCenterX, solver.stoveH + 0.032);
    const hot = hoverHandle === 'chimney' || activeDrag === 'chimney';
    ctx.save();
    ctx.strokeStyle = hot ? '#FBBF24' : 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = hot ? 2 : 1.2;
    const w = 13;
    ctx.beginPath();
    ctx.moveTo(cx - w, cy);
    ctx.lineTo(cx + w, cy);
    ctx.moveTo(cx - w + 4, cy - 3.5);
    ctx.lineTo(cx - w, cy);
    ctx.lineTo(cx - w + 4, cy + 3.5);
    ctx.moveTo(cx + w - 4, cy - 3.5);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx + w - 4, cy + 3.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawDimensions(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    solver: StoveSolver,
    params: StoveParams
  ): void {
    const [x0, yTop] = worldToScreen(vp, 0, solver.stoveH);
    const [x1, yBot] = worldToScreen(vp, solver.stoveL, 0);
    const [chX0] = worldToScreen(vp, solver.chimneyCenterX - solver.chimneyDiaM * 0.5, solver.stoveH);
    const [chX1] = worldToScreen(vp, solver.chimneyCenterX + solver.chimneyDiaM * 0.5, solver.stoveH);
    const [, chTopY] = worldToScreen(vp, solver.chimneyCenterX, solver.stoveH + 0.125);

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.lineWidth = 1;
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';

    const drawDimH = (ax: number, bx: number, y: number, label: string) => {
      ctx.beginPath();
      ctx.moveTo(ax, y);
      ctx.lineTo(bx, y);
      ctx.moveTo(ax, y - 4);
      ctx.lineTo(ax, y + 4);
      ctx.moveTo(bx, y - 4);
      ctx.lineTo(bx, y + 4);
      ctx.stroke();
      ctx.fillStyle = '#070B12';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillRect((ax + bx) * 0.5 - tw * 0.5, y - 7, tw, 13);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(label, (ax + bx) * 0.5, y + 3.5);
    };

    const drawDimV = (x: number, ay: number, by: number, label: string) => {
      ctx.beginPath();
      ctx.moveTo(x, ay);
      ctx.lineTo(x, by);
      ctx.moveTo(x - 4, ay);
      ctx.lineTo(x + 4, ay);
      ctx.moveTo(x - 4, by);
      ctx.lineTo(x + 4, by);
      ctx.stroke();
      ctx.save();
      ctx.translate(x + 12, (ay + by) * 0.5);
      ctx.rotate(-Math.PI * 0.5);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(label, 0, 3);
      ctx.restore();
    };

    drawDimH(
      x0,
      x1,
      yBot + 28,
      `${params.stoveLengthCm.toFixed(0)} cm (leveys ${params.stoveWidthCm.toFixed(0)} cm)`
    );
    drawDimV(x1 + 22, yBot, yTop, `${params.stoveHeightCm.toFixed(0)} cm`);

    drawDimH(chX0, chX1, chTopY - 12, `Ø${params.chimneyDiaMm.toFixed(0)} mm`);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      `x=${params.chimneyXCm.toFixed(1)} cm · H=${params.chimneyHeightM.toFixed(1)} m`,
      (chX0 + chX1) * 0.5,
      chTopY - 26
    );

    // Grate label
    const [gx0, gTop] = worldToScreen(vp, params.grateOffsetXCm / 100, params.grateHeightCm / 100);
    const [gx1] = worldToScreen(vp, (params.grateOffsetXCm + params.grateLengthCm) / 100, 0);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.fillText(
      `Arina ${params.grateLengthCm.toFixed(0)}×${params.grateWidthCm.toFixed(0)}×${params.grateHeightCm.toFixed(0)} cm (${params.grateOpenPct}%)`,
      (gx0 + gx1) * 0.5,
      (gTop + yBot) * 0.5 + 3.5
    );

    // Baffle gap
    if (params.baffleEnabled) {
      const [bx2, by2] = worldToScreen(vp, solver.baffleSeg.x2, solver.baffleSeg.y2);
      ctx.textAlign = 'left';
      ctx.fillStyle = solver.baffleSeg.choked ? '#FCA5A5' : '#FCD34D';
      ctx.fillText(`Rako ${solver.telemetry.baffleTipGapCm.toFixed(1)} cm`, bx2 - 64, by2 - 11);
    }
    ctx.restore();
  }

  private drawLegend(
    ctx: CanvasRenderingContext2D,
    vp: ViewportTransform,
    layer: VisualizationLayer
  ): void {
    const barW = 160;
    const barH = 8;
    const lx = vp.width - barW - 20;
    const ly = vp.height - 26;

    const grad = ctx.createLinearGradient(lx, 0, lx + barW, 0);
    let minLabel = '';
    let midLabel = '';
    let maxLabel = '';
    let title = '';

    if (layer === 'thermal_flame') {
      title = 'Lämpötila (°C)';
      minLabel = '20';
      midLabel = '500';
      maxLabel = '980+';
      for (const s of [0, 0.25, 0.5, 0.75, 1]) {
        const [r, g, b] = colorThermal(s);
        grad.addColorStop(s, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`);
      }
    } else if (layer === 'velocity') {
      title = 'Virtausnopeus (m/s)';
      minLabel = '0.0';
      midLabel = '1.3';
      maxLabel = '2.6+';
      for (const s of [0, 0.35, 0.7, 1]) {
        const [r, g, b] = colorVelocity(s);
        grad.addColorStop(s, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`);
      }
    } else if (layer === 'oxygen') {
      title = 'Happipitoisuus O₂ (%)';
      minLabel = '0%';
      midLabel = '10%';
      maxLabel = '21%';
      for (const s of [0, 0.3, 0.65, 1]) {
        const [r, g, b] = colorOxygen(s);
        grad.addColorStop(s, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`);
      }
    } else if (layer === 'co') {
      title = 'Häkä / CO (ppm)';
      minLabel = '0';
      midLabel = '3200';
      maxLabel = '6500+';
      for (const s of [0, 0.35, 0.7, 1]) {
        const [r, g, b] = colorCO(s);
        grad.addColorStop(s, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`);
      }
    } else if (layer === 'smoke') {
      title = 'Savutiheys (%)';
      minLabel = '0%';
      midLabel = '50%';
      maxLabel = '100%';
      for (const s of [0, 0.5, 1]) {
        const [r, g, b] = colorSmoke(s);
        grad.addColorStop(s, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`);
      }
    } else {
      title = 'Suhteellinen paine (Pa)';
      minLabel = 'Alip.';
      midLabel = '0';
      maxLabel = 'Ylip.';
      for (const s of [0, 0.5, 1]) {
        const [r, g, b] = colorPressure(s * 2 - 1);
        grad.addColorStop(s, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`);
      }
    }

    ctx.save();
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'left';
    ctx.fillText(title, lx, ly - 6);
    ctx.fillStyle = grad;
    ctx.fillRect(lx, ly, barW, barH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(lx, ly, barW, barH);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(minLabel, lx, ly + 19);
    ctx.textAlign = 'center';
    ctx.fillText(midLabel, lx + barW * 0.5, ly + 19);
    ctx.textAlign = 'right';
    ctx.fillText(maxLabel, lx + barW, ly + 19);
    ctx.restore();
  }
}
