export type VisualizationLayer =
  | 'thermal_flame'
  | 'velocity'
  | 'oxygen'
  | 'co'
  | 'smoke'
  | 'pressure';

export interface StoveOverlays {
  vectors: boolean;
  particles: boolean;
  isotherms: boolean;
  dimensions: boolean;
}

export interface StoveParams {
  // Editable stove exterior/interior box dimensions (cm)
  stoveLengthCm: number; // X depth/length (30 .. 100 cm, default 60)
  stoveHeightCm: number; // Y height (18 .. 50 cm, default 28)
  stoveWidthCm: number; // Z width (18 .. 50 cm, default 28)

  // Hinged front intake door (bottom hinge at x=0, y=0)
  damperWidthCm: number; // 6 .. stoveWidthCm (default 28)
  damperHeightCm: number; // 2 .. 12 (default 5)
  damperAngleDeg: number; // 0 (closed) .. 90 (fully open)

  // Side-hinged front wood-loading door centered above air intake
  loadDoorWidthCm: number; // 8 .. stoveWidthCm - 2 (default 18)
  loadDoorHeightCm: number; // 8 .. stoveHeightCm - damperHeightCm - 1 (default 18)
  loadDoorBottomYCm: number; // offset from floor (>= damperHeightCm + 0.5, default centered = 7.5)
  loadDoorOpenDeg: number; // 0 (closed) .. 110 (fully swung open)
  loadDoorHingeSide: 'left' | 'right'; // left or right vertical hinge seen from front
  loadDoorAirPct: number; // secondary air vent on closed loading door (0 .. 100 %)
  loadDoorAirMaxCm2: number; // maximum vent open area (5 .. 60 cm^2)
  loadDoorAirPos: 'bottom' | 'middle' | 'top'; // vertical vent location on loading door

  // Movable chimney (editable diameter in mm)
  chimneyDiaMm: number; // 35 .. 150 mm (default 53)
  chimneyXCm: number; // center X from front wall
  chimneyHeightM: number; // effective vertical flue height for stack draft (0.5 .. 6.0 m)

  // Adjustable rear baffle plate (vinolevy)
  baffleEnabled: boolean;
  baffleAnchorXCm: number; // clamped inside stoveLengthCm
  baffleAnchorYCm: number; // clamped inside stoveHeightCm
  baffleLengthCm: number; // 6 .. stoveLengthCm - 8
  baffleAngleDeg: number; // -35 .. +60 deg (positive tilts upward toward front)

  // Editable grate dimensions & position
  grateLengthCm: number; // 15 .. stoveLengthCm - 4 (default 50)
  grateWidthCm: number; // 10 .. stoveWidthCm (default 20)
  grateHeightCm: number; // 2 .. 12 (default 5)
  grateOffsetXCm: number; // front edge offset (default 5 = centered)
  grateOpenPct: number; // 20 .. 75 % open slot area

  // Fuel & combustion
  woodPowerKw: number; // nominal fuel load power 1.5 .. 14 kW
  moisturePct: number; // wood moisture 5 .. 40 %

  // Environment & steel shell
  ambientTempC: number; // -20 .. 35 C
  wallThicknessMm: number; // 1.5 .. 10 mm
  simSpeed: number; // 0.5 .. 3.0 x
}

export interface StovePreset {
  id: string;
  name: string;
  description: string;
  params: Partial<StoveParams>;
}

export interface TelemetrySnapshot {
  simTimeS: number;
  heatOutputKw: number;
  combustionPowerKw: number;
  flueLossKw: number;
  efficiencyPct: number;
  flueTempC: number;
  peakGasTempC: number;
  peakWallTempC: number;
  avgWallTempC: number;
  draftPa: number;
  chimneyVelMs: number;
  intakeVelMs: number; // lower damper intake velocity
  loadDoorVelMs: number; // upper loading door intake velocity (positive = in, negative = spillage)
  airFlowKgH: number;
  flueFlowKgH: number;
  burnRateKgH: number;
  excessAirLambda: number;
  o2FluePct: number;
  coFluePpm: number;
  smokeIndexPct: number;
  residenceTimeS: number;
  damperOpenAreaCm2: number;
  loadDoorOpenAreaCm2: number;
  loadDoorAirAreaCm2: number;
  loadDoorAirVelMs: number;
  backdraftWarning: boolean;
  baffleTipGapCm: number;
  baffleChoked: boolean;
  statusLabel: string;
  statusLevel: 'optimal' | 'high' | 'smolder' | 'extinguished';
}

export interface HistorySample {
  t: number;
  heatOutputKw: number;
  flueTempC: number;
  peakWallTempC: number;
  efficiencyPct: number;
  coPpm: number;
  draftPa: number;
}

export interface ProbeReading {
  xCm: number;
  yCm: number;
  tempC: number;
  speedMs: number;
  uMs: number;
  vMs: number;
  o2Pct: number;
  coPpm: number;
  smokePct: number;
  pressurePa: number;
  isSolid: boolean;
  label: string;
}

export const DEFAULT_PARAMS: StoveParams = {
  stoveLengthCm: 60,
  stoveHeightCm: 28,
  stoveWidthCm: 28,

  damperWidthCm: 28,
  damperHeightCm: 5,
  damperAngleDeg: 32,

  loadDoorWidthCm: 18,
  loadDoorHeightCm: 18,
  loadDoorBottomYCm: 7.5, // centered inside 5..28 cm gap (23 cm tall -> 2.5 cm margins)
  loadDoorOpenDeg: 0,
  loadDoorHingeSide: 'left',
  loadDoorAirPct: 0,
  loadDoorAirMaxCm2: 20,
  loadDoorAirPos: 'top',

  chimneyDiaMm: 53,
  chimneyXCm: 48,
  chimneyHeightM: 2.2,

  baffleEnabled: true,
  baffleAnchorXCm: 60,
  baffleAnchorYCm: 15,
  baffleLengthCm: 32,
  baffleAngleDeg: 14,

  grateLengthCm: 50,
  grateWidthCm: 20,
  grateHeightCm: 5,
  grateOffsetXCm: 5,
  grateOpenPct: 45,

  woodPowerKw: 6.5,
  moisturePct: 16,
  ambientTempC: 20,
  wallThicknessMm: 3.0,
  simSpeed: 1.5,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Keeps all component dimensions & positions safely inside the stove shell */
export function clampStoveParams(raw: StoveParams): StoveParams {
  const L = clamp(raw.stoveLengthCm, 30, 100);
  const H = clamp(raw.stoveHeightCm, 18, 50);
  const W = clamp(raw.stoveWidthCm, 18, 50);

  const damperH = clamp(raw.damperHeightCm, 2, Math.min(12, H - 10));
  const damperW = clamp(raw.damperWidthCm, 6, W);
  const damperAngleDeg = clamp(raw.damperAngleDeg, 0, 90);

  // Upper front wood-loading door stays above lower intake door and below ceiling
  const availH = Math.max(8, H - damperH - 1);
  const loadDoorH = clamp(raw.loadDoorHeightCm, 8, Math.min(36, availH));
  const loadDoorW = clamp(raw.loadDoorWidthCm, 8, Math.max(8, W - 2));
  const minDoorY = damperH + 0.5;
  const maxDoorY = Math.max(minDoorY, H - loadDoorH - 0.5);
  const loadDoorBottomY = clamp(raw.loadDoorBottomYCm, minDoorY, maxDoorY);
  const loadDoorOpenDeg = clamp(raw.loadDoorOpenDeg, 0, 110);

  // Chimney
  const chimneyDiaMm = clamp(raw.chimneyDiaMm, 35, Math.min(150, W * 10 - 40));
  const halfChCm = chimneyDiaMm * 0.05;
  const chimneyXCm = clamp(raw.chimneyXCm, halfChCm + 2, L - halfChCm - 2);
  const chimneyHeightM = clamp(raw.chimneyHeightM, 0.5, 6.0);

  // Grate
  const grateH = clamp(raw.grateHeightCm, 2, Math.min(12, H - 10));
  const grateW = clamp(raw.grateWidthCm, 10, W);
  const grateL = clamp(raw.grateLengthCm, 15, L - 4);
  const grateOffsetX = clamp(raw.grateOffsetXCm, 1, Math.max(1, L - grateL - 1));

  // Baffle
  const baffleAnchorX = clamp(raw.baffleAnchorXCm, Math.min(20, L * 0.35), L);
  const baffleAnchorY = clamp(raw.baffleAnchorYCm, grateH + 2, H - 3);
  const baffleLen = clamp(raw.baffleLengthCm, 6, Math.max(6, L - 8));
  const baffleAngleDeg = clamp(raw.baffleAngleDeg, -35, 60);

  return {
    ...raw,
    stoveLengthCm: L,
    stoveHeightCm: H,
    stoveWidthCm: W,
    damperWidthCm: damperW,
    damperHeightCm: damperH,
    damperAngleDeg,
    loadDoorWidthCm: loadDoorW,
    loadDoorHeightCm: loadDoorH,
    loadDoorBottomYCm: loadDoorBottomY,
    loadDoorOpenDeg,
    loadDoorAirPct: clamp(raw.loadDoorAirPct, 0, 100),
    loadDoorAirMaxCm2: clamp(raw.loadDoorAirMaxCm2, 5, 60),
    chimneyDiaMm,
    chimneyXCm,
    chimneyHeightM,
    grateLengthCm: grateL,
    grateWidthCm: grateW,
    grateHeightCm: grateH,
    grateOffsetXCm: grateOffsetX,
    baffleAnchorXCm: baffleAnchorX,
    baffleAnchorYCm: baffleAnchorY,
    baffleLengthCm: baffleLen,
    baffleAngleDeg,
    grateOpenPct: clamp(raw.grateOpenPct, 20, 75),
    woodPowerKw: clamp(raw.woodPowerKw, 1.5, 14),
    moisturePct: clamp(raw.moisturePct, 5, 40),
    ambientTempC: clamp(raw.ambientTempC, -20, 35),
    wallThicknessMm: clamp(raw.wallThicknessMm, 1.5, 10),
    simSpeed: clamp(raw.simSpeed, 0.5, 3.0),
  };
}

export const STOVE_PRESETS: StovePreset[] = [
  {
    id: 'balanced',
    name: 'Tasapainoinen poltto',
    description: 'Normaali lämmitys, hyvä hyötysuhde ja selkeä jälkipoltto vinolevyn alla.',
    params: {
      damperAngleDeg: 32,
      loadDoorOpenDeg: 0,
      chimneyXCm: 48,
      chimneyHeightM: 2.2,
      baffleEnabled: true,
      baffleAnchorXCm: 60,
      baffleAnchorYCm: 15,
      baffleLengthCm: 32,
      baffleAngleDeg: 14,
      grateOpenPct: 45,
      woodPowerKw: 6.5,
      moisturePct: 16,
    },
  },
  {
    id: 'door_secondary_air',
    name: 'Toisioilma luukun venttiilistä',
    description: 'Latausluukku kiinni, yläosan toisioilmaventtiili auki 65 % puhtaampaan jälkipolttoon.',
    params: {
      damperAngleDeg: 18,
      loadDoorOpenDeg: 0,
      loadDoorAirPct: 65,
      loadDoorAirMaxCm2: 22,
      loadDoorAirPos: 'top',
      chimneyXCm: 48,
      chimneyHeightM: 2.4,
      baffleEnabled: true,
      baffleAnchorXCm: 60,
      baffleAnchorYCm: 15,
      baffleLengthCm: 34,
      baffleAngleDeg: 14,
      woodPowerKw: 6.5,
      moisturePct: 15,
    },
  },
  {
    id: 'refuel_open',
    name: 'Puunlataus (luukku auki)',
    description: 'Ylempi 18 × 18 cm latausluukku auki — runsas kylmä ilma ja savutusvaaran tarkastelu.',
    params: {
      damperAngleDeg: 25,
      loadDoorOpenDeg: 85,
      chimneyXCm: 48,
      chimneyHeightM: 2.2,
      baffleEnabled: true,
      baffleAnchorXCm: 60,
      baffleAnchorYCm: 15,
      baffleLengthCm: 32,
      baffleAngleDeg: 14,
      woodPowerKw: 6.5,
      moisturePct: 16,
    },
  },
  {
    id: 'ignition',
    name: 'Maksimiveto (sytytys)',
    description: 'Ilmaluukku täysin auki, voimakas hormiveto ja korkea virtausnopeus.',
    params: {
      damperAngleDeg: 90,
      loadDoorOpenDeg: 0,
      chimneyXCm: 48,
      chimneyHeightM: 2.5,
      baffleEnabled: true,
      baffleAnchorXCm: 60,
      baffleAnchorYCm: 15,
      baffleLengthCm: 28,
      baffleAngleDeg: 12,
      grateOpenPct: 50,
      woodPowerKw: 9.5,
      moisturePct: 14,
    },
  },
  {
    id: 'secondary_burn',
    name: 'Jälkipoltto (optimoitu)',
    description: 'Pitkä loiva vinolevy takaseinältä pakottaa savukaasut kiertämään katon kautta.',
    params: {
      damperAngleDeg: 24,
      loadDoorOpenDeg: 0,
      chimneyXCm: 50,
      chimneyHeightM: 2.8,
      baffleEnabled: true,
      baffleAnchorXCm: 60,
      baffleAnchorYCm: 13.5,
      baffleLengthCm: 39,
      baffleAngleDeg: 13,
      grateOpenPct: 45,
      woodPowerKw: 6.0,
      moisturePct: 12,
    },
  },
  {
    id: 'slow_burn',
    name: 'Hidas kyteminen',
    description: 'Pieni ilmarako — alhainen happitaso, viileä hormi ja kohonnut CO/savu.',
    params: {
      damperAngleDeg: 7,
      loadDoorOpenDeg: 0,
      chimneyXCm: 48,
      chimneyHeightM: 2.0,
      baffleEnabled: true,
      baffleAnchorXCm: 60,
      baffleAnchorYCm: 15,
      baffleLengthCm: 32,
      baffleAngleDeg: 14,
      grateOpenPct: 40,
      woodPowerKw: 5.5,
      moisturePct: 22,
    },
  },
  {
    id: 'no_baffle',
    name: 'Ilman vinolevyä',
    description: 'Vertailutilanne ilman ohjauslevyä — lämpö pakenee nopeammin piippuun.',
    params: {
      damperAngleDeg: 35,
      loadDoorOpenDeg: 0,
      chimneyXCm: 48,
      chimneyHeightM: 2.2,
      baffleEnabled: false,
      woodPowerKw: 6.5,
      moisturePct: 16,
    },
  },
];
