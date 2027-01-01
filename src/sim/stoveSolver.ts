import {
  clampStoveParams,
  HistorySample,
  ProbeReading,
  StoveParams,
  TelemetrySnapshot,
} from './types';

// Cell types stored in Uint8Array
export const CELL_AIR = 0; // Interior or exterior fluid
export const CELL_WALL = 1; // Stove steel shell (conduction + exterior radiation)
export const CELL_BAFFLE = 2; // Adjustable rear baffle plate (solid + radiant heat)
export const CELL_DAMPER = 3; // Hinged lower intake door flap
export const CELL_GRATE = 4; // Porous steel grate bar layer (Darcy-Forchheimer drag)
export const CELL_CHIMNEY_WALL = 5; // Vertical chimney collar walls
export const CELL_AMBIENT_IN = 6; // Open front ambient boundary
export const CELL_CHIMNEY_OUT = 7; // Top chimney exit boundary
export const CELL_LOAD_DOOR = 8; // Upper side-hinged wood-loading door (solid when closed)

// Fixed high-speed grid resolution; physical DX adapts dynamically to stove dimensions!
export const NX = 96;
export const NY = 56;
const SIZE = NX * NY;

const R_AIR = 287.05; // J/(kg*K)
const P_ATM = 101325; // Pa
const GRAVITY = 9.81; // m/s^2
const CP_GAS = 1060; // J/(kg*K) flue gas approx
const SIGMA_SB = 5.670374e-8; // Stefan-Boltzmann
const EPS_STEEL = 0.82; // Oxidized stove steel emissivity
const RHO_STEEL = 7850; // kg/m^3
const CP_STEEL = 490; // J/(kg*K)
const K_STEEL = 42; // W/(m*K)
const O2_AMBIENT = 0.233; // mass fraction
const LHV_FUEL_GAS = 14.2e6; // J/kg effective pyrolysis volatile LHV
const LHV_CO = 10.1e6; // J/kg CO -> CO2 heat release
const STOICH_O2_FUEL = 1.6;
const STOICH_O2_CO = 0.571;
const LHV_DRY_WOOD = 18.8e6; // J/kg dry birch/pine wood

export interface FlowParticle {
  x: number;
  y: number;
  age: number;
  life: number;
  temp: number;
  isSmoke: boolean;
}

export interface BaffleSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tipGapM: number;
  choked: boolean;
}

export class StoveSolver {
  // Dynamic square cell metric (meters) & domain origin
  dx = 0.0085;
  domX0 = -0.105;
  domY0 = -0.025;

  // Dynamic stove interior index bounds
  iStoveX0 = 13;
  iStoveX1 = 83;
  jStoveY0 = 3;
  jStoveY1 = 36;

  // Dynamic exterior stove dimensions (meters)
  stoveL = 0.6;
  stoveH = 0.28;
  stoveW = 0.28;

  // Dynamic damper & loading door cell spans (j indices along front wall)
  jDamperTop = 8;
  jLoadDoor0 = 12;
  jLoadDoor1 = 32;
  jLoadAir0 = 26;
  jLoadAir1 = 29;

  // Dynamic grate indices
  grateI0 = 18;
  grateI1 = 78;
  jGrateBar = 8;
  jBedTop = 12;

  // Dynamic chimney opening indices
  chimneyI0 = 66;
  chimneyI1 = 72;
  chimneyCenterX = 0.48;
  chimneyDiaM = 0.053;

  // Primary Eulerian fields
  u = new Float32Array(SIZE);
  v = new Float32Array(SIZE);
  uTmp = new Float32Array(SIZE);
  vTmp = new Float32Array(SIZE);
  p = new Float32Array(SIZE);
  div = new Float32Array(SIZE);
  curl = new Float32Array(SIZE);

  // Scalar fields
  T = new Float32Array(SIZE);
  TTmp = new Float32Array(SIZE);
  fuel = new Float32Array(SIZE);
  fuelTmp = new Float32Array(SIZE);
  o2 = new Float32Array(SIZE);
  o2Tmp = new Float32Array(SIZE);
  co = new Float32Array(SIZE);
  coTmp = new Float32Array(SIZE);
  co2 = new Float32Array(SIZE);
  co2Tmp = new Float32Array(SIZE);
  smoke = new Float32Array(SIZE);
  smokeTmp = new Float32Array(SIZE);
  heatRate = new Float32Array(SIZE);
  wallTemp = new Float32Array(SIZE);
  grateDrag = new Float32Array(SIZE);
  cellType = new Uint8Array(SIZE);

  baffleSeg: BaffleSegment = {
    x1: 0.6,
    y1: 0.15,
    x2: 0.29,
    y2: 0.23,
    tipGapM: 0.05,
    choked: false,
  };

  particles: FlowParticle[] = [];

  simTime = 0;
  emberHeat = 0.85;
  draftPa = 6.0;
  smoothedChimneyVel = 1.4;
  smoothedHeatOut = 0;
  smoothedCombPower = 0;
  smoothedFlueLoss = 0;
  smoothedFlueTempC = 220;
  smoothedIntakeVel = 0.35;
  smoothedLoadDoorVel = 0;
  smoothedLoadDoorAirVel = 0;
  smoothedBurnRateKgH = 1.2;

  telemetry: TelemetrySnapshot;
  history: HistorySample[] = [];
  private lastHistoryT = -10;
  private lastStatusT = -10;
  private lastStatusLabel = 'Tasainen palaminen';
  private lastStatusLevel: TelemetrySnapshot['statusLevel'] = 'optimal';

  topProfileC: Float32Array = new Float32Array(75);

  constructor(initialParams: StoveParams) {
    this.telemetry = this.makeEmptyTelemetry();
    this.rebuildGeometry(initialParams);
    this.reset(initialParams, true);
  }

  private makeEmptyTelemetry(): TelemetrySnapshot {
    return {
      simTimeS: 0,
      heatOutputKw: 0,
      combustionPowerKw: 0,
      flueLossKw: 0,
      efficiencyPct: 0,
      flueTempC: 20,
      peakGasTempC: 20,
      peakWallTempC: 20,
      avgWallTempC: 20,
      draftPa: 0,
      chimneyVelMs: 0,
      intakeVelMs: 0,
      loadDoorVelMs: 0,
      airFlowKgH: 0,
      flueFlowKgH: 0,
      burnRateKgH: 0,
      excessAirLambda: 1.0,
      o2FluePct: 20.9,
      coFluePpm: 0,
      smokeIndexPct: 0,
      residenceTimeS: 0,
      damperOpenAreaCm2: 0,
      loadDoorOpenAreaCm2: 0,
      loadDoorAirAreaCm2: 0,
      loadDoorAirVelMs: 0,
      backdraftWarning: false,
      baffleTipGapCm: 0,
      baffleChoked: false,
      statusLabel: 'Sytytetään',
      statusLevel: 'optimal',
    };
  }

  idx(i: number, j: number): number {
    return j * NX + i;
  }

  cellCenterX(i: number): number {
    return this.domX0 + (i + 0.5) * this.dx;
  }

  cellCenterY(j: number): number {
    return this.domY0 + (j + 0.5) * this.dx;
  }

  isSolid(c: number): boolean {
    return (
      c === CELL_WALL ||
      c === CELL_BAFFLE ||
      c === CELL_DAMPER ||
      c === CELL_CHIMNEY_WALL ||
      c === CELL_LOAD_DOOR
    );
  }

  private pointToSegmentDist(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-8) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /** Computes geometric opening area of hinged bottom front damper (m^2) */
  getDamperOpenAreaM2(params: StoveParams): number {
    const thetaDeg = Math.max(0, Math.min(90, params.damperAngleDeg));
    if (thetaDeg <= 1.2) return 0;
    const theta = (thetaDeg * Math.PI) / 180;
    const h = params.damperHeightCm / 100;
    const w = params.damperWidthCm / 100;
    const topGap = Math.min(h, 2 * h * Math.sin(theta * 0.5));
    const sideTriArea = h * h * Math.sin(theta) * 0.5 * 2 * 0.35;
    return Math.min(w * h, w * topGap + sideTriArea);
  }

  /** Computes effective opening area of side-hinged upper loading door (m^2) */
  getLoadDoorOpenAreaM2(params: StoveParams): number {
    const thetaDeg = Math.max(0, Math.min(110, params.loadDoorOpenDeg));
    if (thetaDeg <= 1.5) return 0;
    const theta = (thetaDeg * Math.PI) / 180;
    const h = params.loadDoorHeightCm / 100;
    const w = params.loadDoorWidthCm / 100;
    // Swinging outward side-hinged door: effective gap rises cleanly with sin(theta), full area past ~70 deg
    const openFrac = Math.min(1.0, Math.sin(theta) * 1.08 + (theta > Math.PI * 0.45 ? 0.15 : 0));
    return w * h * Math.min(1.0, openFrac);
  }

  /** Computes open area of the built-in secondary air vent on the closed loading door (m^2) */
  getLoadDoorAirAreaM2(params: StoveParams): number {
    if (params.loadDoorOpenDeg > 1.5 || params.loadDoorAirPct <= 0.5) return 0;
    return (params.loadDoorAirMaxCm2 / 10000) * (params.loadDoorAirPct / 100);
  }

  /** Helper returning vent center Y in meters along front wall */
  getLoadDoorAirYRangeM(params: StoveParams): [number, number] {
    const ldBot = params.loadDoorBottomYCm / 100;
    const ldH = params.loadDoorHeightCm / 100;
    const ventH = Math.min(0.032, Math.max(0.016, ldH * 0.16));
    const frac =
      params.loadDoorAirPos === 'bottom'
        ? 0.2
        : params.loadDoorAirPos === 'middle'
        ? 0.5
        : 0.8;
    const yc = ldBot + ldH * frac;
    return [yc - ventH * 0.5, yc + ventH * 0.5];
  }

  rebuildGeometry(rawParams: StoveParams): void {
    const params = clampStoveParams(rawParams);
    const L = params.stoveLengthCm / 100;
    const H = params.stoveHeightCm / 100;
    const W = params.stoveWidthCm / 100;

    // Detect if outer shell dimensions changed significantly so we can preserve interior fields gently
    const sizeChanged =
      Math.abs(L - this.stoveL) > 0.002 ||
      Math.abs(H - this.stoveH) > 0.002;

    this.stoveL = L;
    this.stoveH = H;
    this.stoveW = W;
    this.chimneyDiaM = params.chimneyDiaMm / 1000;

    // Adapt square cell size DX so stove + front vestibule + rising chimney stub fit inside 96 x 56
    const frontMargin = Math.max(0.105, params.damperHeightCm / 100 + 0.055);
    const backMargin = 0.055;
    const botMargin = 0.024;
    const topChimneyStub = 0.135;

    const dxNeededX = (L + frontMargin + backMargin) / NX;
    const dxNeededY = (H + botMargin + topChimneyStub) / NY;
    this.dx = Math.max(0.006, dxNeededX, dxNeededY);

    this.iStoveX0 = Math.max(8, Math.round(frontMargin / this.dx));
    this.domX0 = -this.iStoveX0 * this.dx;
    this.iStoveX1 = Math.min(NX - 4, this.iStoveX0 + Math.round(L / this.dx) - 1);

    this.jStoveY0 = 3;
    this.domY0 = -this.jStoveY0 * this.dx;
    this.jStoveY1 = Math.min(NY - 10, this.jStoveY0 + Math.round(H / this.dx) - 1);

    // Resize top-plate profile array to match roof cells
    const roofCells = Math.max(2, this.iStoveX1 - this.iStoveX0 + 1);
    if (this.topProfileC.length !== roofCells) {
      this.topProfileC = new Float32Array(roofCells);
    }

    this.cellType.fill(CELL_AIR);
    this.grateDrag.fill(0);

    // Chimney opening bounds
    const halfD = this.chimneyDiaM * 0.5;
    const chX = Math.max(halfD + 0.015, Math.min(L - halfD - 0.015, params.chimneyXCm / 100));
    this.chimneyCenterX = chX;

    let i0 = Math.floor((chX - halfD - this.domX0) / this.dx);
    let i1 = Math.ceil((chX + halfD - this.domX0) / this.dx) - 1;
    i0 = Math.max(this.iStoveX0 + 1, Math.min(this.iStoveX1 - 3, i0));
    i1 = Math.max(i0 + 2, Math.min(this.iStoveX1 - 1, i1));
    this.chimneyI0 = i0;
    this.chimneyI1 = i1;

    // 1. Exterior steel shell
    for (let i = this.iStoveX0 - 1; i <= this.iStoveX1 + 1; i++) {
      this.cellType[this.idx(i, this.jStoveY0 - 1)] = CELL_WALL;
      if (i < this.chimneyI0 || i > this.chimneyI1) {
        this.cellType[this.idx(i, this.jStoveY1 + 1)] = CELL_WALL;
      }
    }

    // Back wall
    for (let j = this.jStoveY0 - 1; j <= this.jStoveY1 + 1; j++) {
      this.cellType[this.idx(this.iStoveX1 + 1, j)] = CELL_WALL;
    }

    // Compute front wall openings (lower air damper + upper side-hinged loading door)
    const damperH = params.damperHeightCm / 100;
    this.jDamperTop = Math.max(
      this.jStoveY0 + 1,
      Math.min(this.jStoveY1 - 6, this.jStoveY0 + Math.round(damperH / this.dx) - 1)
    );

    const ldBot = params.loadDoorBottomYCm / 100;
    const ldTop = ldBot + params.loadDoorHeightCm / 100;
    this.jLoadDoor0 = Math.max(
      this.jDamperTop + 1,
      Math.min(this.jStoveY1 - 2, this.jStoveY0 + Math.floor(ldBot / this.dx))
    );
    this.jLoadDoor1 = Math.max(
      this.jLoadDoor0 + 2,
      Math.min(this.jStoveY1 - 1, this.jStoveY0 + Math.ceil(ldTop / this.dx) - 1)
    );

    // Front wall solid segments (around the two openings)
    for (let j = this.jStoveY0 - 1; j <= this.jStoveY1 + 1; j++) {
      const inDamper = j >= this.jStoveY0 && j <= this.jDamperTop;
      const inLoadDoor = j >= this.jLoadDoor0 && j <= this.jLoadDoor1;
      if (!inDamper && !inLoadDoor) {
        this.cellType[this.idx(this.iStoveX0 - 1, j)] = CELL_WALL;
      }
    }

    // Compute secondary air vent cell span inside the closed loading door
    const [ventY0, ventY1] = this.getLoadDoorAirYRangeM(params);
    this.jLoadAir0 = Math.max(
      this.jLoadDoor0,
      Math.min(this.jLoadDoor1 - 1, this.jStoveY0 + Math.floor(ventY0 / this.dx))
    );
    this.jLoadAir1 = Math.max(
      this.jLoadAir0 + 1,
      Math.min(this.jLoadDoor1, this.jStoveY0 + Math.ceil(ventY1 / this.dx) - 1)
    );

    // Loading door solid/open state along front wall
    if (params.loadDoorOpenDeg <= 1.5) {
      for (let j = this.jLoadDoor0; j <= this.jLoadDoor1; j++) {
        const isVentOpen =
          params.loadDoorAirPct > 0.5 && j >= this.jLoadAir0 && j <= this.jLoadAir1;
        this.cellType[this.idx(this.iStoveX0 - 1, j)] = isVentOpen
          ? CELL_AIR
          : CELL_LOAD_DOOR;
      }
    }

    // Chimney stub vertical walls above roof
    for (let j = this.jStoveY1 + 1; j < NY; j++) {
      this.cellType[this.idx(this.chimneyI0 - 1, j)] = CELL_CHIMNEY_WALL;
      this.cellType[this.idx(this.chimneyI1 + 1, j)] = CELL_CHIMNEY_WALL;
    }

    // 2. Bottom-hinged lower intake flap door
    const thetaRad = (Math.max(0, Math.min(90, params.damperAngleDeg)) * Math.PI) / 180;
    const fx1 = -0.002;
    const fy1 = 0.0;
    const fx2 = fx1 - damperH * Math.sin(thetaRad);
    const fy2 = fy1 + damperH * Math.cos(thetaRad);

    if (params.damperAngleDeg <= 1.2) {
      for (let j = this.jStoveY0; j <= this.jDamperTop; j++) {
        this.cellType[this.idx(this.iStoveX0 - 1, j)] = CELL_DAMPER;
      }
    } else {
      for (let j = 0; j <= Math.min(NY - 2, this.jDamperTop + 6); j++) {
        for (let i = 0; i <= this.iStoveX0 + 1; i++) {
          const px = this.cellCenterX(i);
          const py = this.cellCenterY(j);
          if (this.pointToSegmentDist(px, py, fx1, fy1, fx2, fy2) < this.dx * 0.56) {
            if (this.cellType[this.idx(i, j)] === CELL_AIR) {
              this.cellType[this.idx(i, j)] = CELL_DAMPER;
            }
          }
        }
      }
    }

    // 3. Solid exterior floor & region past back wall
    for (let i = 0; i < this.iStoveX0; i++) {
      for (let j = 0; j < this.jStoveY0; j++) {
        this.cellType[this.idx(i, j)] = CELL_WALL;
      }
    }
    for (let i = this.iStoveX1 + 2; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        this.cellType[this.idx(i, j)] = CELL_WALL;
      }
    }

    // 4. Open front ambient boundary & top chimney exit
    for (let j = this.jStoveY0; j <= this.jStoveY1; j++) {
      this.cellType[this.idx(0, j)] = CELL_AMBIENT_IN;
    }
    for (let i = this.chimneyI0; i <= this.chimneyI1; i++) {
      this.cellType[this.idx(i, NY - 1)] = CELL_CHIMNEY_OUT;
    }

    // 5. Editable slotted grate (length x width x height at grateOffsetXCm)
    const grateX0 = params.grateOffsetXCm / 100;
    const grateX1 = grateX0 + params.grateLengthCm / 100;
    const grateH = params.grateHeightCm / 100;
    this.jGrateBar = Math.max(
      this.jStoveY0 + 1,
      Math.min(this.jStoveY1 - 6, this.jStoveY0 + Math.round(grateH / this.dx) - 1)
    );
    this.jBedTop = Math.min(this.jStoveY1 - 2, this.jGrateBar + 3);
    this.grateI0 = Math.max(this.iStoveX0, this.iStoveX0 + Math.floor(grateX0 / this.dx));
    this.grateI1 = Math.min(this.iStoveX1, this.iStoveX0 + Math.ceil(grateX1 / this.dx) - 1);

    const openFrac = Math.max(0.2, Math.min(0.75, params.grateOpenPct / 100));
    // Narrower grate than stove width reduces effective resistance slightly (side bypass)
    const widthRatio = Math.min(1.0, params.grateWidthCm / params.stoveWidthCm);
    const barDrag = 14.0 * Math.pow(0.45 / openFrac, 1.5) * (0.4 + 0.6 * widthRatio);
    for (let i = this.grateI0; i <= this.grateI1; i++) {
      const gIdx = this.idx(i, this.jGrateBar);
      if (this.cellType[gIdx] === CELL_AIR) {
        this.cellType[gIdx] = CELL_GRATE;
        this.grateDrag[gIdx] = barDrag;
        for (let bj = this.jGrateBar + 1; bj <= this.jBedTop; bj++) {
          const bk = this.idx(i, bj);
          this.grateDrag[bk] = 3.2 * (1 - (bj - this.jGrateBar) * 0.22);
        }
      }
    }

    // 6. Adjustable rear baffle plate (vinolevy)
    const bx1 = Math.max(0.12, Math.min(L, params.baffleAnchorXCm / 100));
    const by1 = Math.max(grateH + 0.02, Math.min(H - 0.025, params.baffleAnchorYCm / 100));
    const bLen = Math.max(0.04, Math.min(L - 0.06, params.baffleLengthCm / 100));
    const bAngRad = (params.baffleAngleDeg * Math.PI) / 180;
    const bx2 = Math.max(0.03, Math.min(L - 0.015, bx1 - bLen * Math.cos(bAngRad)));
    const by2 = Math.max(grateH + 0.02, Math.min(H - 0.012, by1 + bLen * Math.sin(bAngRad)));

    const distRoof = Math.max(0, H - by2);
    const distFront = Math.max(0, bx2);
    const distGrate = Math.max(0, by2 - grateH);
    const tipGapM = params.baffleEnabled
      ? Math.min(distRoof, distFront, by2 < by1 ? distGrate : distRoof)
      : H - by1;

    this.baffleSeg = {
      x1: bx1,
      y1: by1,
      x2: bx2,
      y2: by2,
      tipGapM,
      choked: params.baffleEnabled && tipGapM < 0.022,
    };

    if (params.baffleEnabled) {
      for (let j = this.jStoveY0 + 1; j <= this.jStoveY1; j++) {
        for (let i = this.iStoveX0 + 1; i <= this.iStoveX1; i++) {
          const px = this.cellCenterX(i);
          const py = this.cellCenterY(j);
          if (this.pointToSegmentDist(px, py, bx1, by1, bx2, by2) < this.dx * 0.58) {
            const k = this.idx(i, j);
            if (this.cellType[k] === CELL_AIR) {
              this.cellType[k] = CELL_BAFFLE;
            }
          }
        }
      }
    }

    // Reset wall temperatures gently if stove box size changed
    if (sizeChanged) {
      const tAmb = params.ambientTempC + 273.15;
      for (let k = 0; k < SIZE; k++) {
        if (this.isSolid(this.cellType[k]) && this.wallTemp[k] < tAmb + 40) {
          this.wallTemp[k] = tAmb + 150;
        }
      }
    }

    for (let k = 0; k < SIZE; k++) {
      if (this.isSolid(this.cellType[k])) {
        this.u[k] = 0;
        this.v[k] = 0;
      }
    }
  }

  reset(rawParams: StoveParams, warmStart = true): void {
    const params = clampStoveParams(rawParams);
    const tAmb = params.ambientTempC + 273.15;
    this.simTime = 0;
    this.history = [];
    this.lastHistoryT = -10;
    this.u.fill(0);
    this.v.fill(0);
    this.p.fill(0);
    this.div.fill(0);
    this.fuel.fill(0);
    this.co.fill(0);
    this.co2.fill(0);
    this.smoke.fill(0);
    this.heatRate.fill(0);
    this.o2.fill(O2_AMBIENT);
    this.o2Tmp.fill(O2_AMBIENT);
    this.T.fill(tAmb);
    this.TTmp.fill(tAmb);
    this.wallTemp.fill(warmStart ? tAmb + 140 : tAmb);
    this.emberHeat = warmStart ? 0.92 : 0.35;
    this.draftPa = warmStart ? 8.0 : 0.8;
    this.smoothedChimneyVel = warmStart ? 1.6 : 0.2;
    this.smoothedHeatOut = warmStart ? 2.4 : 0;
    this.smoothedCombPower = warmStart ? params.woodPowerKw * 0.7 : 0;
    this.smoothedFlueLoss = warmStart ? 1.2 : 0;
    this.smoothedFlueTempC = warmStart ? 235 : params.ambientTempC;
    this.smoothedLoadDoorVel = 0;
    this.smoothedLoadDoorAirVel = 0;

    this.rebuildGeometry(params);

    if (warmStart) {
      for (let j = this.jStoveY0; j < NY; j++) {
        const y = this.cellCenterY(j);
        for (let i = this.iStoveX0; i <= this.iStoveX1; i++) {
          const k = this.idx(i, j);
          if (this.isSolid(this.cellType[k])) {
            this.wallTemp[k] = this.cellType[k] === CELL_BAFFLE ? tAmb + 360 : tAmb + 190;
            continue;
          }
          const x = this.cellCenterX(i);
          if (y < this.stoveH) {
            const cx = this.stoveL * 0.5;
            const cy = this.stoveH * 0.32;
            const distBed = Math.hypot((x - cx) / Math.max(0.2, this.stoveL * 0.45), (y - cy) / Math.max(0.12, this.stoveH * 0.45));
            const tSeed = tAmb + 210 + Math.max(0, 1 - distBed) * 540;
            this.T[k] = tSeed;
            if (j >= this.jGrateBar + 1 && j <= this.jBedTop + 1 && i >= this.grateI0 && i <= this.grateI1) {
              this.fuel[k] = 0.04;
              this.co[k] = 0.015;
              this.o2[k] = 0.11;
              this.smoke[k] = 0.18;
            } else {
              this.o2[k] = 0.135;
              this.co2[k] = 0.07;
            }
            this.v[k] = 0.25 + (1 - y / this.stoveH) * 0.2;
          } else if (i >= this.chimneyI0 && i <= this.chimneyI1) {
            this.T[k] = tAmb + 225;
            this.v[k] = 1.65;
            this.o2[k] = 0.125;
            this.co2[k] = 0.08;
            this.smoke[k] = 0.12;
          }
        }
      }
    }

    this.particles = [];
    for (let m = 0; m < 230; m++) {
      this.particles.push(this.spawnParticle(params, true));
    }

    this.computeTelemetry(params);
  }

  private spawnParticle(params: StoveParams, randomInside = false): FlowParticle {
    if (randomInside && Math.random() < 0.68) {
      return {
        x: 0.02 + Math.random() * Math.max(0.1, this.stoveL - 0.04),
        y: 0.015 + Math.random() * Math.max(0.08, this.stoveH - 0.03),
        age: Math.random() * 2.0,
        life: 1.5 + Math.random() * 2.5,
        temp: params.ambientTempC + 200,
        isSmoke: Math.random() < 0.5,
      };
    }
    const loadDoorOpen = params.loadDoorOpenDeg > 3;
    if (loadDoorOpen && Math.random() < 0.42) {
      const ldY0 = params.loadDoorBottomYCm / 100;
      const ldH = params.loadDoorHeightCm / 100;
      return {
        x: -0.045 + Math.random() * 0.04,
        y: ldY0 + Math.random() * ldH,
        age: 0,
        life: 1.9 + Math.random() * 1.8,
        temp: params.ambientTempC,
        isSmoke: false,
      };
    }
    if (!loadDoorOpen && params.loadDoorAirPct > 5 && Math.random() < 0.28) {
      const [vy0, vy1] = this.getLoadDoorAirYRangeM(params);
      return {
        x: -0.045 + Math.random() * 0.04,
        y: vy0 + Math.random() * Math.max(0.01, vy1 - vy0),
        age: 0,
        life: 2.0 + Math.random() * 2.0,
        temp: params.ambientTempC,
        isSmoke: false,
      };
    }
    if (Math.random() < 0.48) {
      return {
        x: -0.055 + Math.random() * 0.05,
        y: 0.008 + Math.random() * Math.max(0.02, params.damperHeightCm / 100 - 0.01),
        age: 0,
        life: 2.2 + Math.random() * 2.2,
        temp: params.ambientTempC,
        isSmoke: false,
      };
    }
    const gx0 = params.grateOffsetXCm / 100;
    const gL = params.grateLengthCm / 100;
    return {
      x: gx0 + 0.03 + Math.random() * Math.max(0.06, gL - 0.06),
      y: params.grateHeightCm / 100 + 0.008 + Math.random() * 0.03,
      age: 0,
      life: 1.8 + Math.random() * 2.0,
      temp: params.ambientTempC + 550,
      isSmoke: true,
    };
  }

  /** Advance CFD + heat transfer + dual-intake draft + combustion */
  step(dt: number, rawParams: StoveParams): void {
    const params = clampStoveParams(rawParams);
    const tAmb = params.ambientTempC + 273.15;
    const rhoAmb = P_ATM / (R_AIR * tAmb);

    // 1. Hydrostatic chimney draft pressure
    let flueTSum = 0;
    let flueCount = 0;
    for (let i = this.chimneyI0; i <= this.chimneyI1; i++) {
      const k = this.idx(i, this.jStoveY1 + 2);
      flueTSum += this.T[k];
      flueCount++;
    }
    const avgFlueT = flueCount > 0 ? Math.max(tAmb, flueTSum / flueCount) : tAmb;
    const rhoFlue = P_ATM / (R_AIR * avgFlueT);
    const theoreticalDraft = Math.max(0, (rhoAmb - rhoFlue) * GRAVITY * params.chimneyHeightM);
    this.draftPa = this.draftPa * 0.92 + theoreticalDraft * 0.08;

    const chArea = Math.PI * Math.pow(this.chimneyDiaM * 0.5, 2);
    const damperArea = this.getDamperOpenAreaM2(params);
    const loadDoorArea = this.getLoadDoorOpenAreaM2(params);
    const loadAirArea = this.getLoadDoorAirAreaM2(params);
    const totalInArea = damperArea + loadDoorArea + loadAirArea;
    const maxDamperArea = (params.damperWidthCm / 100) * (params.damperHeightCm / 100);
    const damperRatio = damperArea / Math.max(1e-5, maxDamperArea);

    // Total hydraulic resistance (chimney friction + combined parallel intake orifices + baffle)
    const fDarcy = 0.035;
    const kChimney = fDarcy * (params.chimneyHeightM / Math.max(0.025, this.chimneyDiaM)) + 1.4;
    const cd = 0.65;
    const kIntake =
      totalInArea > 1e-5
        ? Math.pow(chArea / (cd * totalInArea), 2) * 1.15
        : 1e6;
    const baffleGapRatio = params.baffleEnabled
      ? Math.max(0.06, Math.min(1.0, this.baffleSeg.tipGapM / Math.max(0.08, this.stoveH * 0.5)))
      : 1.0;
    const kBaffle = params.baffleEnabled ? 0.9 / Math.pow(baffleGapRatio, 1.8) : 0.0;
    const kTotal = kChimney + kIntake + kBaffle + 0.8;

    const targetVCh =
      totalInArea <= 1e-5
        ? 0.02
        : Math.sqrt((2 * this.draftPa) / (Math.max(0.25, rhoFlue) * kTotal));
    this.smoothedChimneyVel = this.smoothedChimneyVel * 0.9 + Math.min(5.8, targetVCh) * 0.1;

    // 2. Front boundary conditions (lower damper + upper loading door OR its secondary air vent)
    const flueMassFlow = this.smoothedChimneyVel * chArea * rhoFlue;
    const damperShare = totalInArea > 1e-5 ? damperArea / totalInArea : 0;
    const loadShare = totalInArea > 1e-5 ? loadDoorArea / totalInArea : 0;
    const airVentShare = totalInArea > 1e-5 ? loadAirArea / totalInArea : 0;

    // Note: in a 2D slice, distribute velocity across opening height
    const lowerInVel =
      damperArea > 1e-5
        ? Math.min(3.5, (flueMassFlow * damperShare) / (Math.max(0.002, (params.damperWidthCm / 100) * (params.damperHeightCm / 100)) * rhoAmb))
        : 0;

    // Secondary air vent jet velocity through closed loading door
    const airVentVel =
      loadAirArea > 1e-5
        ? Math.min(4.2, (flueMassFlow * airVentShare) / (Math.max(0.0005, loadAirArea) * rhoAmb))
        : 0;
    this.smoothedLoadDoorAirVel = this.smoothedLoadDoorAirVel * 0.88 + airVentVel * 0.12;

    // Upper loading door sees both draft suction IN and mild hot upper buoyancy pushing OUT if draft is weak!
    const ldH = params.loadDoorHeightCm / 100;
    const ldW = params.loadDoorWidthCm / 100;
    const upperSuctionVel =
      loadDoorArea > 1e-5
        ? Math.min(2.8, (flueMassFlow * loadShare) / (Math.max(0.004, ldW * ldH) * rhoAmb))
        : 0;

    // Compute internal upper-front temperature for backdraft check
    let ufTSum = 0;
    let ufN = 0;
    for (let j = this.jLoadDoor0; j <= this.jLoadDoor1; j++) {
      for (let i = this.iStoveX0; i <= Math.min(this.iStoveX1, this.iStoveX0 + 4); i++) {
        ufTSum += this.T[this.idx(i, j)];
        ufN++;
      }
    }
    const ufT = ufN > 0 ? ufTSum / ufN : tAmb;
    const doorBuoyancyPa =
      params.loadDoorOpenDeg > 2
        ? Math.max(0, (rhoAmb - P_ATM / (R_AIR * Math.max(250, ufT))) * GRAVITY * ldH * 0.85)
        : 0;
    // If upper door buoyancy rivals or beats stack draft, upper edge experiences backdraft spillage!
    const backdraftExcess = Math.max(0, doorBuoyancyPa - this.draftPa * 0.72);
    const ldNetVel =
      params.loadDoorOpenDeg > 2
        ? upperSuctionVel - Math.min(0.95, Math.sqrt((2 * backdraftExcess) / Math.max(0.4, rhoAmb)) * 0.35)
        : 0;
    this.smoothedLoadDoorVel = this.smoothedLoadDoorVel * 0.88 + ldNetVel * 0.12;

    for (let j = this.jStoveY0; j <= this.jStoveY1; j++) {
      const k = this.idx(0, j);
      this.T[k] = tAmb;
      this.o2[k] = O2_AMBIENT;
      this.fuel[k] = 0;
      this.co[k] = 0;
      this.co2[k] = 0;
      this.smoke[k] = 0;
      this.v[k] = 0;

      if (j <= this.jDamperTop && params.damperAngleDeg > 1.2) {
        this.u[k] = this.u[k] * 0.65 + lowerInVel * 0.35;
      } else if (j >= this.jLoadDoor0 && j <= this.jLoadDoor1 && params.loadDoorOpenDeg > 1.5) {
        // Cool air rushes in lower half of open loading door; slight backdraft possible near very top edge if weak draft
        const fracY = (j - this.jLoadDoor0) / Math.max(1, this.jLoadDoor1 - this.jLoadDoor0);
        const edgeVel = backdraftExcess > 0.25 && fracY > 0.72 ? -0.35 : upperSuctionVel;
        this.u[k] = this.u[k] * 0.6 + edgeVel * 0.4;
      } else if (
        params.loadDoorOpenDeg <= 1.5 &&
        params.loadDoorAirPct > 0.5 &&
        j >= this.jLoadAir0 &&
        j <= this.jLoadAir1
      ) {
        // Focused secondary air jet entering through loading door vent
        this.u[k] = this.u[k] * 0.55 + Math.min(3.2, airVentVel * 0.9) * 0.45;
      } else {
        this.u[k] *= 0.82;
      }
    }

    // Keep open vestibule ambient
    for (let i = 1; i < this.iStoveX0 - 1; i++) {
      for (let j = this.jStoveY0; j <= this.jStoveY1; j++) {
        const k = this.idx(i, j);
        if (this.cellType[k] === CELL_AIR) {
          this.T[k] = this.T[k] * 0.91 + tAmb * 0.09;
          this.o2[k] = this.o2[k] * 0.91 + O2_AMBIENT * 0.09;
          this.smoke[k] *= 0.88;
        }
      }
    }

    // Chimney top exit
    const chWidthCells = Math.max(1, this.chimneyI1 - this.chimneyI0 + 1);
    for (let i = this.chimneyI0; i <= this.chimneyI1; i++) {
      const norm = (i - this.chimneyI0 + 0.5) / chWidthCells;
      const profile = 0.78 + 0.44 * Math.sin(norm * Math.PI);
      const kTop = this.idx(i, NY - 1);
      const kBelow = this.idx(i, NY - 2);
      this.u[kTop] = 0;
      this.v[kTop] = Math.max(0.0, this.smoothedChimneyVel * profile);
      this.T[kTop] = this.T[kBelow];
      this.o2[kTop] = this.o2[kBelow];
      this.fuel[kTop] = this.fuel[kBelow];
      this.co[kTop] = this.co[kBelow];
      this.co2[kTop] = this.co2[kBelow];
      this.smoke[kTop] = this.smoke[kBelow];
    }

    // 3. Boussinesq buoyancy & porous grate drag
    for (let j = this.jStoveY0; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) continue;
        const dT = Math.max(-10, this.T[k] - tAmb);
        const buoy = GRAVITY * Math.min(2.6, dT / Math.max(250, tAmb * 1.15));
        this.v[k] += buoy * dt;

        const drag = this.grateDrag[k];
        if (drag > 0) {
          const factor = 1 / (1 + drag * dt);
          this.u[k] *= Math.pow(factor, 1.8);
          this.v[k] *= factor;
        } else {
          const damp = 1 / (1 + 0.18 * dt);
          this.u[k] *= damp;
          this.v[k] *= damp;
        }
        this.u[k] = Math.max(-6.4, Math.min(6.4, this.u[k]));
        this.v[k] = Math.max(-6.4, Math.min(6.4, this.v[k]));
      }
    }

    this.computeVorticityAndConfine(dt, 0.45);
    this.projectVelocity(28);

    this.advectField(this.u, this.uTmp, dt, 0.0, true);
    this.advectField(this.v, this.vTmp, dt, 0.0, true);
    this.u.set(this.uTmp);
    this.v.set(this.vTmp);

    this.enforceWallVelocity();
    this.projectVelocity(16);

    // Advect + diffuse scalars
    this.advectField(this.T, this.TTmp, dt, tAmb, false);
    this.advectField(this.fuel, this.fuelTmp, dt, 0, false);
    this.advectField(this.o2, this.o2Tmp, dt, O2_AMBIENT, false);
    this.advectField(this.co, this.coTmp, dt, 0, false);
    this.advectField(this.co2, this.co2Tmp, dt, 0, false);
    this.advectField(this.smoke, this.smokeTmp, dt, 0, false);

    this.T.set(this.TTmp);
    this.fuel.set(this.fuelTmp);
    this.o2.set(this.o2Tmp);
    this.co.set(this.coTmp);
    this.co2.set(this.co2Tmp);
    this.smoke.set(this.smokeTmp);

    this.diffuseScalar(this.T, this.TTmp, 0.00018, dt, tAmb);
    this.diffuseScalar(this.fuel, this.fuelTmp, 0.00016, dt, 0);
    this.diffuseScalar(this.o2, this.o2Tmp, 0.00016, dt, O2_AMBIENT);
    this.diffuseScalar(this.co, this.coTmp, 0.00015, dt, 0);
    this.diffuseScalar(this.co2, this.co2Tmp, 0.00015, dt, 0);
    this.diffuseScalar(this.smoke, this.smokeTmp, 0.00012, dt, 0);

    // Ensure every fluid cell respects ambient floor (never falls below ambient / absolute zero)
    for (let k = 0; k < SIZE; k++) {
      const ct = this.cellType[k];
      if (!this.isSolid(ct)) {
        if (!Number.isFinite(this.T[k]) || this.T[k] < tAmb) {
          this.T[k] = tAmb;
        }
        if (!Number.isFinite(this.o2[k]) || this.o2[k] < 0) {
          this.o2[k] = 0;
        } else if (this.o2[k] > O2_AMBIENT) {
          this.o2[k] = O2_AMBIENT;
        }
      }
    }

    // Also seed cool secondary air just inside the vent opening so O2 enters cleanly
    if (params.loadDoorOpenDeg <= 1.5 && params.loadDoorAirPct > 0.5) {
      const ventPush = Math.min(3.0, airVentVel * 0.85);
      for (let j = this.jLoadAir0; j <= this.jLoadAir1; j++) {
        const kDoor = this.idx(this.iStoveX0 - 1, j);
        const kIn = this.idx(this.iStoveX0, j);
        this.T[kDoor] = tAmb;
        this.o2[kDoor] = O2_AMBIENT;
        this.u[kDoor] = this.u[kDoor] * 0.5 + ventPush * 0.5;
        this.u[kIn] = this.u[kIn] * 0.65 + ventPush * 0.35;
        this.o2[kIn] = Math.min(O2_AMBIENT, this.o2[kIn] * 0.7 + O2_AMBIENT * 0.3);
      }
    }

    // Combustion & wall heat exchange
    const secBoost =
      params.loadDoorOpenDeg > 2
        ? 0.5
        : (params.loadDoorAirPct / 100) * 0.35;
    this.stepCombustion(dt, params, tAmb, damperRatio, secBoost);
    this.stepWallHeatTransfer(dt, params, tAmb);
    this.stepParticles(dt, params);

    this.simTime += dt;
  }

  private computeVorticityAndConfine(dt: number, eps: number): void {
    this.curl.fill(0);
    for (let j = this.jStoveY0 + 1; j < this.jStoveY1; j++) {
      for (let i = this.iStoveX0 + 1; i < this.iStoveX1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) continue;
        const dvdx = (this.v[k + 1] - this.v[k - 1]) / (2 * this.dx);
        const dudy = (this.u[k + NX] - this.u[k - NX]) / (2 * this.dx);
        this.curl[k] = dvdx - dudy;
      }
    }
    for (let j = this.jStoveY0 + 2; j < this.jStoveY1 - 1; j++) {
      for (let i = this.iStoveX0 + 2; i < this.iStoveX1 - 1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) continue;
        const dwx = Math.abs(this.curl[k + 1]) - Math.abs(this.curl[k - 1]);
        const dwy = Math.abs(this.curl[k + NX]) - Math.abs(this.curl[k - NX]);
        const mag = Math.hypot(dwx, dwy) + 1e-5;
        const nx = dwx / mag;
        const ny = dwy / mag;
        const w = this.curl[k];
        this.u[k] += Math.max(-1.5, Math.min(1.5, eps * this.dx * ny * w)) * dt;
        this.v[k] -= Math.max(-1.5, Math.min(1.5, eps * this.dx * nx * w)) * dt;
      }
    }
  }

  private enforceWallVelocity(): void {
    for (let k = 0; k < SIZE; k++) {
      if (this.isSolid(this.cellType[k])) {
        this.u[k] = 0;
        this.v[k] = 0;
      }
    }
  }

  private projectVelocity(iters: number): void {
    const h = this.dx;
    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) {
          this.div[k] = 0;
          this.p[k] = 0;
          continue;
        }
        const ur = this.isSolid(this.cellType[k + 1]) ? 0 : this.u[k + 1];
        const ul = this.isSolid(this.cellType[k - 1]) ? 0 : this.u[k - 1];
        const vt = this.isSolid(this.cellType[k + NX]) ? 0 : this.v[k + NX];
        const vb = this.isSolid(this.cellType[k - NX]) ? 0 : this.v[k - NX];
        this.div[k] = -0.5 * h * (ur - ul + vt - vb);
      }
    }

    const omega = 1.6;
    for (let it = 0; it < iters; it++) {
      for (let j = 1; j < NY - 1; j++) {
        for (let i = 1; i < NX - 1; i++) {
          const k = this.idx(i, j);
          const ct = this.cellType[k];
          if (this.isSolid(ct) || ct === CELL_AMBIENT_IN) continue;
          if (ct === CELL_CHIMNEY_OUT) {
            this.p[k] = 0;
            continue;
          }
          let sum = 0;
          let count = 0;
          if (!this.isSolid(this.cellType[k - 1])) {
            sum += this.p[k - 1];
            count++;
          }
          if (!this.isSolid(this.cellType[k + 1])) {
            sum += this.p[k + 1];
            count++;
          }
          if (!this.isSolid(this.cellType[k - NX])) {
            sum += this.p[k - NX];
            count++;
          }
          if (!this.isSolid(this.cellType[k + NX])) {
            sum += this.p[k + NX];
            count++;
          }
          if (count > 0) {
            const target = (this.div[k] + sum) / count;
            this.p[k] += omega * (target - this.p[k]);
          }
        }
      }
    }

    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const k = this.idx(i, j);
        const ct = this.cellType[k];
        if (this.isSolid(ct) || ct === CELL_AMBIENT_IN || ct === CELL_CHIMNEY_OUT) continue;
        const pL = this.isSolid(this.cellType[k - 1]) ? this.p[k] : this.p[k - 1];
        const pR = this.isSolid(this.cellType[k + 1]) ? this.p[k] : this.p[k + 1];
        const pB = this.isSolid(this.cellType[k - NX]) ? this.p[k] : this.p[k - NX];
        const pT = this.isSolid(this.cellType[k + NX]) ? this.p[k] : this.p[k + NX];
        this.u[k] -= (0.5 * (pR - pL)) / h;
        this.v[k] -= (0.5 * (pT - pB)) / h;
      }
    }
  }

  private advectField(
    src: Float32Array,
    dst: Float32Array,
    dt: number,
    defaultVal: number,
    zeroAtSolid: boolean
  ): void {
    // Preserve boundary rows/cols so T and O2 never decay to 0 (absolute zero!)
    dst.set(src);
    const invDx = 1 / this.dx;
    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) {
          dst[k] = zeroAtSolid ? 0 : src[k];
          continue;
        }
        let x = i - this.u[k] * dt * invDx;
        let y = j - this.v[k] * dt * invDx;
        x = Math.max(0.5, Math.min(NX - 1.5, x));
        y = Math.max(0.5, Math.min(NY - 1.5, y));

        const i0 = Math.floor(x);
        const j0 = Math.floor(y);
        const sx = x - i0;
        const sy = y - j0;
        const k00 = this.idx(i0, j0);
        const k10 = k00 + 1;
        const k01 = k00 + NX;
        const k11 = k01 + 1;
        const fallback = src[k];

        const v00 = this.isSolid(this.cellType[k00]) ? (zeroAtSolid ? 0 : fallback) : src[k00];
        const v10 = this.isSolid(this.cellType[k10]) ? (zeroAtSolid ? 0 : fallback) : src[k10];
        const v01 = this.isSolid(this.cellType[k01]) ? (zeroAtSolid ? 0 : fallback) : src[k01];
        const v11 = this.isSolid(this.cellType[k11]) ? (zeroAtSolid ? 0 : fallback) : src[k11];

        const top = v00 * (1 - sx) + v10 * sx;
        const bot = v01 * (1 - sx) + v11 * sx;
        const val = top * (1 - sy) + bot * sy;
        dst[k] = Number.isFinite(val) ? val : defaultVal;
      }
    }
  }

  private diffuseScalar(
    field: Float32Array,
    tmp: Float32Array,
    alpha: number,
    dt: number,
    ambientVal: number
  ): void {
    const c = Math.min(0.18, (alpha * dt) / (this.dx * this.dx));
    if (c <= 0) return;
    tmp.set(field);
    for (let j = this.jStoveY0; j < NY - 1; j++) {
      for (let i = this.iStoveX0; i <= this.iStoveX1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) continue;
        let sum = 0;
        let count = 0;
        const nbs = [k - 1, k + 1, k - NX, k + NX];
        for (let m = 0; m < 4; m++) {
          const nk = nbs[m];
          if (!this.isSolid(this.cellType[nk])) {
            sum += tmp[nk];
            count++;
          }
        }
        if (count > 0) {
          const val = tmp[k] + c * (sum - count * tmp[k]);
          field[k] = Number.isFinite(val) ? val : ambientVal;
        }
      }
    }
  }

  private stepCombustion(
    dt: number,
    params: StoveParams,
    tAmb: number,
    damperRatio: number,
    loadDoorBoost: number
  ): void {
    this.heatRate.fill(0);

    let bedO2Sum = 0;
    let bedTSum = 0;
    let bedCount = 0;
    const bedCells: number[] = [];
    for (let j = this.jGrateBar + 1; j <= this.jBedTop; j++) {
      for (let i = Math.min(this.grateI1, this.grateI0 + 2); i <= Math.max(this.grateI0, this.grateI1 - 2); i++) {
        const k = this.idx(i, j);
        if (!this.isSolid(this.cellType[k])) {
          bedCells.push(k);
          bedO2Sum += this.o2[k];
          bedTSum += this.T[k];
          bedCount++;
        }
      }
    }
    const avgBedO2 = bedCount > 0 ? bedO2Sum / bedCount : O2_AMBIENT;
    const avgBedT = bedCount > 0 ? bedTSum / bedCount : tAmb;

    const o2Factor = Math.max(0.05, Math.min(1.0, avgBedO2 / 0.08));
    const effOpen = Math.min(1.0, damperRatio * 2.2 + loadDoorBoost);
    const targetEmber = Math.min(1.0, 0.14 + 0.86 * o2Factor * (0.35 + 0.65 * effOpen));
    this.emberHeat += (targetEmber - this.emberHeat) * Math.min(1, dt * 0.65);

    const moistureFrac = Math.max(0.05, Math.min(0.4, params.moisturePct / 100));
    const targetWoodPowerW = params.woodPowerKw * 1000 * (0.45 + 0.55 * this.emberHeat);

    const cellVol = this.dx * this.dx * this.stoveW;
    const bedVolM3 = Math.max(1e-5, bedCells.length * cellVol);
    const dryFuelRateKgS =
      (targetWoodPowerW / (LHV_FUEL_GAS + STOICH_O2_FUEL * 0.4 * LHV_CO)) *
      (0.35 + 0.65 * Math.min(1.3, avgBedO2 / 0.12 + 0.15));
    const waterEvapLossW = (dryFuelRateKgS * moistureFrac / (1 - moistureFrac)) * 2.4e6;
    const perCellFuelAdd = (dryFuelRateKgS / (bedVolM3 * 0.48)) * dt;
    const perCellCharHeatW = Math.max(
      0,
      targetWoodPowerW * 0.34 * (0.35 + 0.65 * o2Factor) - waterEvapLossW * 0.45
    );

    let stepCombHeatW = 0;
    const gStart = params.grateOffsetXCm / 100;
    const gSpan = Math.max(0.08, params.grateLengthCm / 100);

    for (let idxB = 0; idxB < bedCells.length; idxB++) {
      const k = bedCells[idxB];
      const i = k % NX;
      const x = this.cellCenterX(i);
      const frac = Math.max(0, Math.min(1, (x - gStart) / gSpan));
      const shape = 0.65 + 0.55 * Math.sin(frac * Math.PI);
      this.fuel[k] = Math.min(0.45, this.fuel[k] + perCellFuelAdd * Math.max(0.25, shape));

      const rhoLocal = P_ATM / (R_AIR * Math.max(250, this.T[k]));
      const dTEmber =
        ((perCellCharHeatW / Math.max(1, bedCells.length)) * dt) /
        (rhoLocal * cellVol * CP_GAS);
      this.T[k] = Math.max(tAmb, Math.min(1480, this.T[k] + dTEmber * Math.max(0.3, shape)));

      const charO2 = Math.max(0, perCellFuelAdd * 0.25 * Math.min(1, this.o2[k] / 0.04));
      this.o2[k] = Math.max(0, this.o2[k] - charO2);
      this.co2[k] = Math.min(0.35, this.co2[k] + charO2 * 0.85);
      if (avgBedT < 700 || avgBedO2 < 0.09) {
        this.smoke[k] = Math.min(1.0, this.smoke[k] + dt * (0.35 + moistureFrac * 0.8));
      }
    }

    for (let j = this.jStoveY0; j <= this.jStoveY1; j++) {
      for (let i = this.iStoveX0; i <= this.iStoveX1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) continue;

        const T = this.T[k];
        const rho = P_ATM / (R_AIR * Math.max(260, T));
        let f = this.fuel[k];
        let o2 = this.o2[k];
        let co = this.co[k];
        let co2 = this.co2[k];
        let smk = this.smoke[k];
        let qVol = 0;

        if (f > 1e-5 && o2 > 0.008 && T > 450) {
          const arrh1 = 780.0 * Math.exp(-2150 / Math.max(380, T));
          const maxByO2 = o2 / (STOICH_O2_FUEL * 0.55);
          const rate1 = Math.min(f * 0.78, maxByO2 * 0.68, arrh1 * f * o2 * dt);
          if (rate1 > 0) {
            f -= rate1;
            o2 -= rate1 * STOICH_O2_FUEL * 0.55;
            co += rate1 * 0.92;
            const q1 = rate1 * LHV_FUEL_GAS * 0.72 * rho;
            qVol += q1 / dt;
            smk = Math.max(0, smk - rate1 * 5.2);
          }
        }

        if (co > 1e-5 && o2 > 0.012 && T > 580) {
          const arrh2 = 950.0 * Math.exp(-3450 / Math.max(450, T));
          const maxByO2 = o2 / STOICH_O2_CO;
          const rate2 = Math.min(co * 0.78, maxByO2 * 0.72, arrh2 * co * o2 * dt);
          if (rate2 > 0) {
            co -= rate2;
            o2 -= rate2 * STOICH_O2_CO;
            co2 += rate2 * (1 + STOICH_O2_CO);
            const q2 = rate2 * LHV_CO * rho;
            qVol += q2 / dt;
            smk = Math.max(0, smk - rate2 * 4.0);
          }
        }

        if (f > 0.006 && T < 680) {
          smk = Math.min(1.0, smk + f * dt * 2.2);
        }

        if (qVol > 0) {
          const dT = (qVol * dt) / (rho * CP_GAS);
          this.T[k] = Math.min(1480, T + dT);
          this.heatRate[k] = qVol;
          stepCombHeatW += qVol * cellVol;
        }

        this.fuel[k] = Math.max(0, Math.min(0.6, f));
        this.o2[k] = Math.max(0, Math.min(O2_AMBIENT, o2));
        this.co[k] = Math.max(0, Math.min(0.4, co));
        this.co2[k] = Math.max(0, Math.min(0.35, co2));
        this.smoke[k] = Math.max(0, Math.min(1.0, smk));
      }
    }

    const rawCombKw = stepCombHeatW / 1000 + Math.max(0, perCellCharHeatW) / 1000;
    this.smoothedCombPower = this.smoothedCombPower * 0.94 + rawCombKw * 0.06;
    this.smoothedBurnRateKgH =
      this.smoothedBurnRateKgH * 0.96 + ((rawCombKw * 1000) / LHV_DRY_WOOD) * 3600 * 0.04;
  }

  private stepWallHeatTransfer(dt: number, params: StoveParams, tAmb: number): void {
    const tWallM = Math.max(0.0015, Math.min(0.01, params.wallThicknessMm / 1000));
    const faceArea = this.dx * this.stoveW;
    const wallHeatCap = RHO_STEEL * CP_STEEL * tWallM * faceArea;
    const effThermalCap = wallHeatCap * 0.22;
    const hGasIn = 26;
    const hExtConv = 11.5;
    const cellVol = this.dx * this.dx * this.stoveW;

    let totalOutW = 0;

    for (let j = this.jStoveY0 - 1; j <= this.jStoveY1 + 1; j++) {
      for (let i = this.iStoveX0 - 1; i <= this.iStoveX1 + 1; i++) {
        const k = this.idx(i, j);
        const ct = this.cellType[k];
        if (ct !== CELL_WALL && ct !== CELL_BAFFLE) continue;

        let tw = this.wallTemp[k];
        if (tw < tAmb - 5 || !Number.isFinite(tw)) tw = tAmb;

        let qIn = 0;
        let qCond = 0;
        const nbs = [k - 1, k + 1, k - NX, k + NX];
        for (let m = 0; m < 4; m++) {
          const nk = nbs[m];
          const nct = this.cellType[nk];
          if (nct === CELL_AIR || nct === CELL_GRATE) {
            const ni = nk % NX;
            const nj = Math.floor(nk / NX);
            const insideStove =
              ni >= this.iStoveX0 &&
              ni <= this.iStoveX1 &&
              nj >= this.jStoveY0 &&
              nj <= this.jStoveY1;
            if (insideStove) {
              const tg = this.T[nk];
              const qConv = hGasIn * faceArea * (tg - tw);
              const qRadIn =
                0.32 * SIGMA_SB * faceArea * (Math.pow(tg, 4) - Math.pow(tw, 4));
              const qNet = Math.max(-100, Math.min(260, qConv + qRadIn));
              qIn += qNet;
              const rho = P_ATM / (R_AIR * Math.max(260, tg));
              const gasCap = rho * cellVol * CP_GAS;
              this.T[nk] = Math.max(tAmb, tg - (qNet * dt) / Math.max(0.05, gasCap));
            }
          } else if (nct === CELL_WALL || nct === CELL_BAFFLE) {
            qCond += (K_STEEL * tWallM * this.stoveW * (this.wallTemp[nk] - tw)) / this.dx;
          }
        }

        let qOut = 0;
        if (ct === CELL_WALL) {
          const qRadOut =
            EPS_STEEL * SIGMA_SB * faceArea * (Math.pow(tw, 4) - Math.pow(tAmb, 4));
          const qConvOut = hExtConv * faceArea * (tw - tAmb);
          qOut = Math.max(0, qRadOut + qConvOut);
          totalOutW += qOut;
        }

        tw += ((qIn + qCond - qOut) * dt) / Math.max(0.5, effThermalCap);
        tw = Math.max(tAmb, Math.min(1080, tw));
        this.wallTemp[k] = tw;
        this.T[k] = tw;
      }
    }

    // Add both Z-side walls (length x height each)
    const sideWallArea = 2 * this.stoveL * this.stoveH;
    let avgWallT = 0;
    let wallN = 0;
    for (let i = this.iStoveX0; i <= this.iStoveX1; i++) {
      if (i >= this.chimneyI0 && i <= this.chimneyI1) continue;
      avgWallT += this.wallTemp[this.idx(i, this.jStoveY1 + 1)];
      wallN++;
    }
    avgWallT = wallN > 0 ? avgWallT / wallN : tAmb;
    const sideT = tAmb + Math.max(0, avgWallT - tAmb) * 0.88;
    const zSidesW =
      sideWallArea *
      (EPS_STEEL * SIGMA_SB * (Math.pow(sideT, 4) - Math.pow(tAmb, 4)) +
        hExtConv * (sideT - tAmb));

    const totalOutKw = Math.max(0, (totalOutW + zSidesW * 0.65) / 1000);
    this.smoothedHeatOut = this.smoothedHeatOut * 0.95 + totalOutKw * 0.05;
  }

  private stepParticles(dt: number, params: StoveParams): void {
    const invDx = 1 / this.dx;
    for (let m = 0; m < this.particles.length; m++) {
      const p = this.particles[m];
      p.age += dt;
      if (
        p.age > p.life ||
        p.x < this.domX0 + 0.01 ||
        p.x > this.stoveL + 0.02 ||
        p.y < -0.01 ||
        p.y > this.stoveH + 0.125
      ) {
        this.particles[m] = this.spawnParticle(params, false);
        continue;
      }
      const gi = Math.floor((p.x - this.domX0) * invDx);
      const gj = Math.floor((p.y - this.domY0) * invDx);
      if (gi <= 0 || gi >= NX - 1 || gj <= 0 || gj >= NY - 1) {
        this.particles[m] = this.spawnParticle(params, false);
        continue;
      }
      const k = this.idx(gi, gj);
      if (this.isSolid(this.cellType[k])) {
        p.x -= this.u[k] * dt;
        p.y += 0.004;
        p.age += 0.4;
        continue;
      }
      p.x += this.u[k] * dt;
      p.y += this.v[k] * dt;
      p.temp = this.T[k] - 273.15;
    }
  }

  computeTelemetry(rawParams: StoveParams): TelemetrySnapshot {
    const params = clampStoveParams(rawParams);
    const tAmb = params.ambientTempC + 273.15;

    let flueTSum = 0;
    let flueVSum = 0;
    let flueO2Sum = 0;
    let flueCOSum = 0;
    let flueSmkSum = 0;
    let flueN = 0;
    for (let i = this.chimneyI0; i <= this.chimneyI1; i++) {
      const k = this.idx(i, this.jStoveY1 + 2);
      flueTSum += this.T[k];
      flueVSum += Math.max(0, this.v[k]);
      flueO2Sum += this.o2[k];
      flueCOSum += this.co[k];
      flueSmkSum += this.smoke[k];
      flueN++;
    }
    const flueTK = flueN > 0 ? flueTSum / flueN : tAmb;
    const flueTempC = flueTK - 273.15;
    const rawGridChVel = flueN > 0 ? flueVSum / flueN : 0;
    const chVel = Math.max(rawGridChVel, this.smoothedChimneyVel);
    const o2Mass = flueN > 0 ? flueO2Sum / flueN : O2_AMBIENT;
    const coMass = flueN > 0 ? flueCOSum / flueN : 0;
    const smokeIdx = flueN > 0 ? flueSmkSum / flueN : 0;

    this.smoothedFlueTempC = this.smoothedFlueTempC * 0.92 + flueTempC * 0.08;

    const o2Pct = Math.max(0, Math.min(20.9, (o2Mass / O2_AMBIENT) * 20.9));
    const coPpm = Math.max(0, Math.round(coMass * 125000 + smokeIdx * 1200));
    const lambda =
      o2Pct >= 20.2 ? 12.0 : Math.max(0.65, Math.min(12.0, 20.9 / (20.9 - o2Pct)));

    const rhoFlue = P_ATM / (R_AIR * Math.max(250, flueTK));
    const chArea = Math.PI * Math.pow(this.chimneyDiaM * 0.5, 2);
    const flueFlowKgS = chVel * chArea * rhoFlue;
    const flueFlowKgH = flueFlowKgS * 3600;

    const damperAreaM2 = this.getDamperOpenAreaM2(params);
    const loadDoorAreaM2 = this.getLoadDoorOpenAreaM2(params);
    const loadDoorAirAreaM2 = this.getLoadDoorAirAreaM2(params);
    const totalInArea = damperAreaM2 + loadDoorAreaM2 + loadDoorAirAreaM2;
    const rhoAmb = P_ATM / (R_AIR * tAmb);
    const intakeVel =
      damperAreaM2 > 1e-5
        ? Math.min(4.8, (flueFlowKgS * (damperAreaM2 / totalInArea)) / (damperAreaM2 * rhoAmb))
        : 0;
    this.smoothedIntakeVel = this.smoothedIntakeVel * 0.9 + intakeVel * 0.1;

    // Backdraft warning when large loading door is open and stack draft is too weak
    const backdraftWarning =
      params.loadDoorOpenDeg >= 20 &&
      (this.smoothedLoadDoorVel < 0.05 || (this.draftPa < 5.5 && params.loadDoorOpenDeg >= 40) || this.baffleSeg.choked);

    let peakGasK = tAmb;
    let speedSum = 0;
    let airN = 0;
    for (let j = this.jStoveY0; j <= this.jStoveY1; j++) {
      for (let i = this.iStoveX0; i <= this.iStoveX1; i++) {
        const k = this.idx(i, j);
        if (this.isSolid(this.cellType[k])) continue;
        if (this.T[k] > peakGasK) peakGasK = this.T[k];
        speedSum += Math.hypot(this.u[k], this.v[k]);
        airN++;
      }
    }
    const meanSpeed = airN > 0 ? Math.max(0.08, speedSum / airN) : 0.1;
    const pathLenM = params.baffleEnabled
      ? this.stoveL + (params.baffleLengthCm / 100) * 1.45
      : Math.hypot(this.chimneyCenterX - this.stoveL * 0.5, this.stoveH * 0.9) + 0.18;
    const residenceTimeS = Math.min(8.0, pathLenM / meanSpeed);

    // Top-plate temperature profile across entire editable stoveLengthCm
    let peakWallK = tAmb;
    let wallSum = 0;
    let wallN = 0;
    const chLeftWallK = this.wallTemp[this.idx(Math.max(this.iStoveX0, this.chimneyI0 - 1), this.jStoveY1 + 1)];
    const chRightWallK = this.wallTemp[this.idx(Math.min(this.iStoveX1, this.chimneyI1 + 1), this.jStoveY1 + 1)];
    for (let i = this.iStoveX0; i <= this.iStoveX1; i++) {
      let tw: number;
      if (i >= this.chimneyI0 && i <= this.chimneyI1) {
        const frac = (i - this.chimneyI0 + 0.5) / Math.max(1, this.chimneyI1 - this.chimneyI0 + 1);
        tw = chLeftWallK * (1 - frac) + chRightWallK * frac;
      } else {
        tw = this.wallTemp[this.idx(i, this.jStoveY1 + 1)];
        if (tw > peakWallK) peakWallK = tw;
        wallSum += tw;
        wallN++;
      }
      this.topProfileC[i - this.iStoveX0] = tw - 273.15;
    }
    const avgWallC = wallN > 0 ? wallSum / wallN - 273.15 : params.ambientTempC;

    const rawFlueLossKw =
      (flueFlowKgS * CP_GAS * Math.max(0, flueTK - tAmb)) / 1000 +
      (coMass * flueFlowKgS * LHV_CO) / 1000;
    this.smoothedFlueLoss = this.smoothedFlueLoss * 0.92 + rawFlueLossKw * 0.08;

    const heatOutKw = this.smoothedHeatOut;
    const combKw = this.smoothedCombPower;
    const totalEnergyDenom = Math.max(0.25, heatOutKw + this.smoothedFlueLoss);
    const efficiencyPct = Math.max(0, Math.min(92, (heatOutKw / totalEnergyDenom) * 100));

    let rawLabel = 'Tasainen palaminen';
    let rawLevel: TelemetrySnapshot['statusLevel'] = 'optimal';
    if (backdraftWarning) {
      rawLabel = 'Savutusvaara (luukku auki)';
      rawLevel = 'smolder';
    } else if (totalInArea <= 1e-5 || (o2Pct < 2.2 && combKw < 1.2)) {
      rawLabel = 'Tukehtumassa / sammuu';
      rawLevel = 'extinguished';
    } else if (smokeIdx > 0.35 || coPpm > 4500 || flueTempC < 140) {
      rawLabel = 'Kyteminen (runsaasti savua)';
      rawLevel = 'smolder';
    } else if (flueTempC > 390 || peakGasK - 273.15 > 980) {
      rawLabel = 'Korkea veto / yliteho';
      rawLevel = 'high';
    } else if (params.loadDoorOpenDeg > 10) {
      rawLabel = 'Latausluukku auki';
      rawLevel = 'high';
    } else if (efficiencyPct >= 60 && coPpm < 2500) {
      rawLabel = 'Puhdas jälkipoltto';
      rawLevel = 'optimal';
    }

    // Hold status briefly to avoid rapid flickering at threshold boundaries
    const isUrgent = rawLevel === 'extinguished' || backdraftWarning;
    if (isUrgent || this.simTime - this.lastStatusT >= 1.1 || this.simTime < 1.0) {
      if (rawLabel !== this.lastStatusLabel || rawLevel !== this.lastStatusLevel) {
        this.lastStatusLabel = rawLabel;
        this.lastStatusLevel = rawLevel;
        this.lastStatusT = this.simTime;
      }
    }
    const statusLabel = this.lastStatusLabel;
    const statusLevel = this.lastStatusLevel;

    const snap: TelemetrySnapshot = {
      simTimeS: this.simTime,
      heatOutputKw: heatOutKw,
      combustionPowerKw: combKw,
      flueLossKw: this.smoothedFlueLoss,
      efficiencyPct,
      flueTempC: this.smoothedFlueTempC,
      peakGasTempC: peakGasK - 273.15,
      peakWallTempC: peakWallK - 273.15,
      avgWallTempC: avgWallC,
      draftPa: this.draftPa,
      chimneyVelMs: chVel,
      intakeVelMs: this.smoothedIntakeVel,
      loadDoorVelMs: this.smoothedLoadDoorVel,
      airFlowKgH: Math.max(0, flueFlowKgH),
      flueFlowKgH: Math.max(0, flueFlowKgH),
      burnRateKgH: Math.max(0, this.smoothedBurnRateKgH),
      excessAirLambda: lambda,
      o2FluePct: o2Pct,
      coFluePpm: coPpm,
      smokeIndexPct: Math.min(100, Math.round(smokeIdx * 100)),
      residenceTimeS,
      damperOpenAreaCm2: damperAreaM2 * 10000,
      loadDoorOpenAreaCm2: loadDoorAreaM2 * 10000,
      loadDoorAirAreaCm2: loadDoorAirAreaM2 * 10000,
      loadDoorAirVelMs: this.smoothedLoadDoorAirVel,
      backdraftWarning,
      baffleTipGapCm: this.baffleSeg.tipGapM * 100,
      baffleChoked: this.baffleSeg.choked,
      statusLabel,
      statusLevel,
    };

    this.telemetry = snap;

    if (this.simTime - this.lastHistoryT >= 0.45) {
      this.lastHistoryT = this.simTime;
      this.history.push({
        t: this.simTime,
        heatOutputKw: snap.heatOutputKw,
        flueTempC: snap.flueTempC,
        peakWallTempC: snap.peakWallTempC,
        efficiencyPct: snap.efficiencyPct,
        coPpm: snap.coFluePpm,
        draftPa: snap.draftPa,
      });
      if (this.history.length > 220) {
        this.history.shift();
      }
    }

    return snap;
  }

  probeAt(worldX: number, worldY: number): ProbeReading | null {
    const i = Math.floor((worldX - this.domX0) / this.dx);
    const j = Math.floor((worldY - this.domY0) / this.dx);
    if (i < 0 || i >= NX || j < 0 || j >= NY) return null;
    const k = this.idx(i, j);
    const ct = this.cellType[k];
    const uMs = this.u[k];
    const vMs = this.v[k];
    const isSolid = this.isSolid(ct);

    // Exterior room padding (outside stove box and outside chimney flue)
    const inStoveOrShell =
      i >= this.iStoveX0 - 1 &&
      i <= this.iStoveX1 + 1 &&
      j >= this.jStoveY0 - 1 &&
      j <= this.jStoveY1 + 1;
    const inChimneyArea =
      j > this.jStoveY1 + 1 &&
      i >= this.chimneyI0 - 1 &&
      i <= this.chimneyI1 + 1;
    const inVestibule =
      i >= 0 &&
      i < this.iStoveX0 - 1 &&
      j >= this.jStoveY0 &&
      j <= this.jStoveY1;

    if (!inStoveOrShell && !inChimneyArea && !inVestibule) {
      return {
        xCm: worldX * 100,
        yCm: worldY * 100,
        tempC: this.T[this.idx(0, this.jStoveY0)] - 273.15,
        speedMs: 0,
        uMs: 0,
        vMs: 0,
        o2Pct: 20.9,
        coPpm: 0,
        smokePct: 0,
        pressurePa: 0,
        isSolid: false,
        label: 'Huoneilma',
      };
    }

    let label = inVestibule ? 'Tuloilma' : 'Ilma / savukaasu';
    if (ct === CELL_WALL) label = 'Teräskuori';
    else if (ct === CELL_BAFFLE) label = 'Vinolevy';
    else if (ct === CELL_DAMPER) label = 'Ilmaluukku';
    else if (ct === CELL_LOAD_DOOR) label = 'Latausluukku';
    else if (ct === CELL_GRATE) label = 'Ritiläarina';
    else if (ct === CELL_CHIMNEY_WALL) label = 'Piipun seinämä';
    else if (worldY > this.stoveH && i >= this.chimneyI0 && i <= this.chimneyI1) {
      label = `Savupiippu Ø${Math.round(this.chimneyDiaM * 1000)} mm`;
    }

    return {
      xCm: worldX * 100,
      yCm: worldY * 100,
      tempC: this.T[k] - 273.15,
      speedMs: Math.hypot(uMs, vMs),
      uMs,
      vMs,
      o2Pct: Math.max(0, Math.min(20.9, (this.o2[k] / O2_AMBIENT) * 20.9)),
      coPpm: Math.round(Math.max(0, this.co[k] * 125000)),
      smokePct: Math.min(100, Math.round(this.smoke[k] * 100)),
      pressurePa: this.p[k] * 12.0,
      isSolid,
      label,
    };
  }
}
