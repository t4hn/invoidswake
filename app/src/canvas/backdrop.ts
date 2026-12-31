import {
  SectorData,
  SectorEcologyState,
  SectorPhenomenaState,
  UniverseState,
} from '../types/universe';
import {
  getHexApothem,
  getHexVertices,
  isPointInHex,
} from '../simulation/hexMath';
import { hashStringToSeed, SeededRng } from '../simulation/prng';
import {
  GalacticBackdropSample,
  getPhenomenonPosition,
  getStarPosition,
} from '../simulation/worldGen';
import { positiveMod, setLruMapEntry, smoothstep } from './utils';

interface ParallaxStar {
  x: number;
  y: number;
  size: number;
  alpha: number;
  color: string;
  warmColor: string;
  voidColor: string;
  /** Deterministic spatial star-density threshold [0..1] governing smooth emergence/thinning. */
  densityThreshold: number;
  twinklePhase: number;
  hasHalo: boolean;
}

interface ParallaxLayerConfig {
  tileSize: number;
  factor: number;
  stars: ParallaxStar[];
}

interface MilkyWayCloudKnot {
  alongNorm: number; // [0..1] wrapped along band axis
  acrossOffset: number; // normalized perpendicular offset [-1..1]
  rxFrac: number; // fraction of viewport diagonal
  ryFrac: number;
  rotation: number;
  rgb: string;
  alpha: number;
}

interface MilkyWayDustRift {
  alongNorm: number;
  acrossOffset: number;
  rxFrac: number;
  ryFrac: number;
  rotation: number;
  alpha: number;
}

interface MilkyWayBandStar {
  along: number; // [0..BAND_STAR_TILE_LEN)
  acrossNorm: number; // Gaussian-concentrated perpendicular offset [-1..1]
  size: number;
  alpha: number;
  color: string;
  densityThreshold: number;
  twinklePhase: number;
  hasGlow: boolean;
}

interface RemnantWispRibbon {
  xNorm: number;
  yNorm: number;
  lengthFrac: number;
  curveAmp: number;
  rotation: number;
  width: number;
  rgb: string;
  alpha: number;
  phase: number;
}

interface MagnetarFluxArc {
  xNorm: number;
  yNorm: number;
  rxFrac: number;
  ryFrac: number;
  rotation: number;
  rgb: string;
  alpha: number;
  phase: number;
}

interface BlackHoleLensSource {
  sx: number;
  sy: number;
  screenR: number;
  einsteinR: number;
  einsteinRSq: number;
  lensRadius: number;
  lensRadiusSq: number;
}

interface MagnetarPulseScreenWave {
  ox: number;
  oy: number;
  screenRadius: number;
  screenBandWidth: number;
  intensity: number;
}

export interface PhenomenaBleedContext {
  blackHoles: BlackHoleLensSource[];
  hasBlackHole: boolean;
  blackHoleProximity: number;
  remnant: {
    seed: number;
    sx: number;
    sy: number;
    intensity: number;
  } | null;
  magnetar: {
    seed: number;
    sx: number;
    sy: number;
    intensity: number;
    spinAngle: number;
  } | null;
  magnetarPulses: MagnetarPulseScreenWave[];
}

interface BioSporeMote {
  x: number;
  y: number;
  driftVx: number;
  driftVy: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  pulseFreq: number;
  pulsePhase: number;
  coreRadius: number;
  haloRadius: number;
  baseAlpha: number;
  densityThreshold: number;
  paletteSlot: number;
}

export interface BioSporeDriftContext {
  seed: number;
  thicknessFactor: number;
  colors: readonly string[];
}

interface GraveyardDebrisShard {
  x: number;
  y: number;
  driftVx: number;
  driftVy: number;
  angle: number;
  spinSpeed: number;
  length: number;
  width: number;
  color: string;
  edgeColor: string;
  alpha: number;
  hasEmber: boolean;
  emberPhase: number;
}

export interface GraveyardDebrisContext {
  seed: number;
  intensity: number;
}

interface ForegroundDustMote {
  x: number;
  y: number;
  parallaxFactor: number;
  size: number;
  baseAlpha: number;
  streakWeight: number;
  color: string;
  cruiseColor: string;
  driftVx: number;
  driftVy: number;
  twinklePhase: number;
}

interface NebulaLobe {
  xNorm: number; // [-0.8..1.8] relative to screen span
  yNorm: number;
  radiusFrac: number;
  stretchX: number;
  stretchY: number;
  rotation: number;
  layer: 0 | 1 | 2;
  useSecondary: boolean;
  alphaScale: number;
}

const STAR_COLORS = [
  '#E2E8F0',
  '#F8FAFC',
  '#BAE6FD',
  '#FDE68A',
  '#FED7AA',
  '#C7D2FE',
] as const;

const ARM_WARM_STAR_COLORS = [
  '#FEF3C7',
  '#FDE68A',
  '#FCD34D',
  '#FFFBEB',
  '#F8FAFC',
  '#FED7AA',
  '#FDE68A',
] as const;

const VOID_COOL_STAR_COLORS = [
  '#CBD5E1',
  '#94A3B8',
  '#E2E8F0',
  '#BAE6FD',
  '#CBD5E1',
] as const;

const MILKY_WAY_CLOUD_RGBS = [
  '253, 230, 138', // warm starlight gold
  '254, 243, 199', // champagne cream
  '248, 250, 252', // unresolved white core
  '245, 195, 110', // amber dust haze
  '253, 224, 150', // soft pale gold
] as const;

const REMNANT_MID_STAR_COLORS = [
  '#7DD3FC',
  '#F0ABFC',
  '#FDE68A',
  '#BAE6FD',
  '#E879F9',
] as const;

const MAGNETAR_MID_STAR_COLORS = [
  '#DDD6FE',
  '#C084FC',
  '#7DD3FC',
  '#E0F2FE',
  '#A78BFA',
] as const;

const REMNANT_WISP_RGBS = [
  '56, 189, 248', // ionized cyan shock front
  '232, 121, 249', // supernova rose-magenta filament
  '245, 158, 11', // warm shock-heated gold
] as const;

const MAGNETAR_FLUX_RGBS = [
  '192, 132, 252', // hyper-magnetized violet
  '56, 189, 248', // pulsar cyan
  '167, 139, 250', // soft amethyst flux
] as const;

const BAND_STAR_TILE_LEN = 1800;
const FOREGROUND_DUST_TILE = 960;

const FOREGROUND_DUST_COLORS = [
  '#CBD5E1',
  '#E2E8F0',
  '#BAE6FD',
  '#94A3B8',
] as const;

const FOREGROUND_DUST_CRUISE_COLORS = [
  '#E0F2FE',
  '#BAE6FD',
  '#7DD3FC',
  '#F0F9FF',
] as const;

function buildForegroundDustMotes(): readonly ForegroundDustMote[] {
  const rng = new SeededRng(hashStringToSeed('FOREGROUND_MICRO_DUST_V1'));
  const motes: ForegroundDustMote[] = [];
  const count = 52;
  for (let i = 0; i < count; i++) {
    motes.push({
      x: rng.range(0, FOREGROUND_DUST_TILE),
      y: rng.range(0, FOREGROUND_DUST_TILE),
      // ~1.2x parallax with subtle depth stratification so foreground motes sweep past the ship
      parallaxFactor: rng.range(1.12, 1.3),
      size: rng.range(0.75, 1.5),
      baseAlpha: rng.range(0.09, 0.2),
      streakWeight: rng.range(0.76, 1.34),
      color: rng.pick(FOREGROUND_DUST_COLORS),
      cruiseColor: rng.pick(FOREGROUND_DUST_CRUISE_COLORS),
      driftVx: rng.range(-3.6, 3.6),
      driftVy: rng.range(-3.6, 3.6),
      twinklePhase: rng.range(0, Math.PI * 2),
    });
  }
  return motes;
}

const FOREGROUND_DUST_MOTES = buildForegroundDustMotes();

export interface SupercruiseStreakProfile {
  /** Normalized onset [0..1] for background star streaks (520 -> 1300 u/s). */
  starStreak: number;
  /** High-velocity supercruise escalation [0..1] as speed climbs past 1,000+ u/s. */
  hyperStreak: number;
  /** Foreground dust speed-line factor [0..1] (smooth onset from 620 u/s, dramatic past 1,000+ u/s). */
  dustStreak: number;
}

/**
 * Pure velocity-to-streak curve shared by parallax starfields and foreground micro-dust.
 * Keeps maneuver speed crisp and makes crossing 1,000+ u/s in Supercruise feel dramatic.
 */
export function computeSupercruiseSpeedLineProfile(
  speed: number,
  cruiseActive: boolean,
): SupercruiseStreakProfile {
  if (speed <= 520 || (!cruiseActive && speed <= 720)) {
    return { starStreak: 0, hyperStreak: 0, dustStreak: 0 };
  }

  // Smooth coast-down multiplier when cruise is disengaged while still moving fast
  const cruiseGate = cruiseActive ? 1 : smoothstep(720, 1080, speed);
  const starStreak = smoothstep(520, 1300, speed) * cruiseGate;
  const hyperStreak = smoothstep(980, 2250, speed) * cruiseGate;
  const dustOnset = smoothstep(620, 1040, speed) * 0.28;
  const dustSurge = smoothstep(980, 2100, speed) * 0.72;
  const dustStreak = Math.min(1, (dustOnset + dustSurge) * cruiseGate);

  return { starStreak, hyperStreak, dustStreak };
}

function buildParallaxLayer(
  seedLabel: string,
  tileSize: number,
  factor: number,
  count: number,
  minSize: number,
  maxSize: number,
  minAlpha: number,
  maxAlpha: number,
  haloChance: number = 0,
): ParallaxLayerConfig {
  const rng = new SeededRng(hashStringToSeed(seedLabel));
  const stars: ParallaxStar[] = [];
  for (let i = 0; i < count; i++) {
    // Stratified threshold with light jitter guarantees uniform spatial thinning at any density
    const densityThreshold = Math.min(
      0.995,
      Math.max(0, (i + rng.range(0.05, 0.95)) / count),
    );
    stars.push({
      x: rng.range(0, tileSize),
      y: rng.range(0, tileSize),
      size: rng.range(minSize, maxSize),
      alpha: rng.range(minAlpha, maxAlpha),
      color: rng.pick(STAR_COLORS),
      warmColor: rng.pick(ARM_WARM_STAR_COLORS),
      voidColor: rng.pick(VOID_COOL_STAR_COLORS),
      densityThreshold,
      twinklePhase: rng.range(0, Math.PI * 2),
      hasHalo: haloChance > 0 && rng.chance(haloChance),
    });
  }
  return { tileSize, factor, stars };
}

function buildMilkyWayClouds(): readonly MilkyWayCloudKnot[] {
  const rng = new SeededRng(hashStringToSeed('MILKY_WAY_CLOUD_KNOTS_V1'));
  const knots: MilkyWayCloudKnot[] = [];
  const count = 15;
  for (let i = 0; i < count; i++) {
    const alongNorm = (i + rng.range(0.1, 0.9)) / count;
    // Triangular distribution keeps clouds hugged near the central galactic plane
    const acrossOffset = (rng.next() - rng.next()) * 0.42;
    knots.push({
      alongNorm,
      acrossOffset,
      rxFrac: rng.range(0.17, 0.34),
      ryFrac: rng.range(0.048, 0.115),
      rotation: rng.range(-0.18, 0.18),
      rgb: rng.pick(MILKY_WAY_CLOUD_RGBS),
      alpha: rng.range(0.045, 0.095),
    });
  }
  return knots;
}

function buildMilkyWayDustRifts(): readonly MilkyWayDustRift[] {
  const rng = new SeededRng(hashStringToSeed('MILKY_WAY_DUST_RIFTS_V1'));
  const rifts: MilkyWayDustRift[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    rifts.push({
      alongNorm: (i + rng.range(0.15, 0.85)) / count,
      acrossOffset: rng.range(-0.14, 0.14),
      rxFrac: rng.range(0.16, 0.3),
      ryFrac: rng.range(0.02, 0.048),
      rotation: rng.range(-0.14, 0.14),
      alpha: rng.range(0.24, 0.42),
    });
  }
  return rifts;
}

function buildMilkyWayBandStars(): readonly MilkyWayBandStar[] {
  const rng = new SeededRng(hashStringToSeed('MILKY_WAY_BAND_STARS_V1'));
  const stars: MilkyWayBandStar[] = [];
  const count = 230;
  for (let i = 0; i < count; i++) {
    // 3-sample Irwin-Hall approximation of Gaussian spread centered tightly along the arm spine
    const gaussianSpread = (rng.next() + rng.next() + rng.next() - 1.5) / 1.5;
    const absSpread = Math.abs(gaussianSpread);
    // Core spine stars emerge earliest as you approach a spiral arm; outer halo stars fill in deeper inside
    const baseThreshold = Math.min(
      0.96,
      Math.max(0.02, absSpread * 0.58 + rng.range(0, 0.48)),
    );
    const isBrightGiant = absSpread < 0.48 && rng.chance(0.11);
    stars.push({
      along: rng.range(0, BAND_STAR_TILE_LEN),
      acrossNorm: gaussianSpread,
      size: isBrightGiant ? rng.range(1.35, 2.05) : rng.range(0.65, 1.35),
      alpha: isBrightGiant ? rng.range(0.58, 0.9) : rng.range(0.24, 0.64),
      color: rng.pick(ARM_WARM_STAR_COLORS),
      densityThreshold: baseThreshold,
      twinklePhase: rng.range(0, Math.PI * 2),
      hasGlow: isBrightGiant,
    });
  }
  return stars;
}

// 3 deterministic parallax starfield layers (zero Math.random())
// Deepest layer carries an expanded 240-star pool that scales dynamically from sparse void to dense arm/cluster.
const PARALLAX_LAYERS: readonly ParallaxLayerConfig[] = [
  buildParallaxLayer('STARFIELD_FAR', 1100, 0.075, 240, 0.65, 1.4, 0.28, 0.64, 0.09),
  buildParallaxLayer('STARFIELD_MID', 1300, 0.22, 76, 1.0, 1.85, 0.42, 0.76, 0),
  buildParallaxLayer('STARFIELD_NEAR', 1500, 0.46, 38, 1.3, 2.35, 0.55, 0.92, 0),
];

const MILKY_WAY_CLOUDS = buildMilkyWayClouds();
const MILKY_WAY_DUST_RIFTS = buildMilkyWayDustRifts();
const MILKY_WAY_BAND_STARS = buildMilkyWayBandStars();

const nebulaLobeCache = new Map<number, NebulaLobe[]>();

const remnantWispCache = new Map<number, RemnantWispRibbon[]>();
const magnetarFluxCache = new Map<number, MagnetarFluxArc[]>();

function getRemnantWisps(seed: number): RemnantWispRibbon[] {
  const existing = remnantWispCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed ^ 0x51a7c3d1);
  const wisps: RemnantWispRibbon[] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    wisps.push({
      xNorm: rng.range(0.05, 0.95),
      yNorm: rng.range(0.05, 0.95),
      lengthFrac: rng.range(0.24, 0.48),
      curveAmp: rng.range(0.06, 0.16) * (rng.chance(0.5) ? 1 : -1),
      rotation: rng.range(-Math.PI, Math.PI),
      width: rng.range(10, 22),
      rgb: REMNANT_WISP_RGBS[i % REMNANT_WISP_RGBS.length],
      alpha: rng.range(0.045, 0.085),
      phase: rng.range(0, Math.PI * 2),
    });
  }
  return setLruMapEntry(remnantWispCache, seed, wisps, 64);
}

function getMagnetarFluxArcs(seed: number): MagnetarFluxArc[] {
  const existing = magnetarFluxCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed ^ 0x7b29e4a3);
  const arcs: MagnetarFluxArc[] = [];
  const count = 6;
  for (let i = 0; i < count; i++) {
    arcs.push({
      xNorm: rng.range(0.08, 0.92),
      yNorm: rng.range(0.08, 0.92),
      rxFrac: rng.range(0.2, 0.42),
      ryFrac: rng.range(0.07, 0.18),
      rotation: rng.range(-Math.PI, Math.PI),
      rgb: MAGNETAR_FLUX_RGBS[i % MAGNETAR_FLUX_RGBS.length],
      alpha: rng.range(0.04, 0.075),
      phase: rng.range(0, Math.PI * 2),
    });
  }
  return setLruMapEntry(magnetarFluxCache, seed, arcs, 64);
}

export function buildPhenomenaBleedContext(
  sector: SectorData,
  phenomenaState: SectorPhenomenaState,
  worldTime: number,
  camX: number,
  camY: number,
  zoom: number,
  width: number,
  height: number,
): PhenomenaBleedContext | null {
  const blackHoles: BlackHoleLensSource[] = [];
  let hasBlackHole = false;
  let minBhDist = Infinity;

  for (let i = 0; i < sector.stars.length; i++) {
    const star = sector.stars[i];
    if (star.objectKind !== 'BLACK_HOLE') continue;
    hasBlackHole = true;

    const pos = getStarPosition(star, worldTime);
    const distWorld = Math.hypot(pos.x - camX, pos.y - camY);
    if (distWorld < minBhDist) minBhDist = distWorld;

    const sx = width * 0.5 + (pos.x - camX) * zoom;
    const sy = height * 0.5 + (pos.y - camY) * zoom;
    const screenR = star.radius * zoom;
    const lensRadius = Math.max(screenR * 5.4, 145);
    const margin = lensRadius + 90;

    if (
      sx >= -margin &&
      sx <= width + margin &&
      sy >= -margin &&
      sy <= height + margin
    ) {
      const einsteinR = screenR * 1.18;
      blackHoles.push({
        sx,
        sy,
        screenR,
        einsteinR,
        einsteinRSq: einsteinR * einsteinR,
        lensRadius,
        lensRadiusSq: lensRadius * lensRadius,
      });
    }
  }

  let remnant: PhenomenaBleedContext['remnant'] = null;
  let magnetar: PhenomenaBleedContext['magnetar'] = null;

  for (let i = 0; i < phenomenaState.activePhenomena.length; i++) {
    const phen = phenomenaState.activePhenomena[i];
    if (phen.kind === 'SUPERNOVA_REMNANT') {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      const distWorld = Math.hypot(pos.x - camX, pos.y - camY);
      const intensity = 0.46 + 0.54 * smoothstep(10500, 2200, distWorld);
      if (!remnant || intensity > remnant.intensity) {
        remnant = {
          seed: phen.seed,
          sx: width * 0.5 + (pos.x - camX) * zoom,
          sy: height * 0.5 + (pos.y - camY) * zoom,
          intensity,
        };
      }
    } else if (phen.kind === 'MAGNETAR') {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      const distWorld = Math.hypot(pos.x - camX, pos.y - camY);
      const intensity = 0.42 + 0.58 * smoothstep(10500, 2000, distWorld);
      if (!magnetar || intensity > magnetar.intensity) {
        magnetar = {
          seed: phen.seed,
          sx: width * 0.5 + (pos.x - camX) * zoom,
          sy: height * 0.5 + (pos.y - camY) * zoom,
          intensity,
          spinAngle: worldTime * 0.55 + (phen.seed % 1000) * 0.01,
        };
      }
    }
  }

  if (!hasBlackHole && !remnant && !magnetar) {
    return null;
  }

  const magnetarPulses: MagnetarPulseScreenWave[] = [];
  if (magnetar) {
    for (let i = 0; i < phenomenaState.emPulses.length; i++) {
      const pulse = phenomenaState.emPulses[i];
      if (pulse.sourceKind !== 'MAGNETAR') continue;
      magnetarPulses.push({
        ox: width * 0.5 + (pulse.originX - camX) * zoom,
        oy: height * 0.5 + (pulse.originY - camY) * zoom,
        screenRadius: pulse.radius * zoom,
        screenBandWidth: Math.max(28, pulse.bandWidth * zoom),
        intensity: pulse.intensity,
      });
    }
  }

  const blackHoleProximity = hasBlackHole
    ? 0.3 + 0.7 * smoothstep(9500, 1400, minBhDist)
    : 0;

  return {
    blackHoles,
    hasBlackHole,
    blackHoleProximity,
    remnant,
    magnetar,
    magnetarPulses,
  };
}

const BIO_SPORE_TILE_SIZE = 1400;
const DEFAULT_BIO_SPORE_COLORS: readonly string[] = [
  '#5EEAD4',
  '#67E8F9',
  '#34D399',
];
const bioSporeCache = new Map<number, BioSporeMote[]>();

function getBioSporeMotes(seed: number): BioSporeMote[] {
  const existing = bioSporeCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng((seed ^ 0x3b10f7c9) >>> 0);
  const motes: BioSporeMote[] = [];
  const count = 24;
  // Shared gentle sector-wide nebula current with slight per-mote variance
  const currentAngle = rng.range(0, Math.PI * 2);
  const baseCurrentSpeed = rng.range(3.5, 6.5);

  for (let i = 0; i < count; i++) {
    const angle = currentAngle + rng.range(-0.48, 0.48);
    const speed = baseCurrentSpeed * rng.range(0.65, 1.45);
    const densityThreshold = Math.min(
      0.99,
      Math.max(0, (i + rng.range(0.08, 0.92)) / count),
    );
    motes.push({
      x: rng.range(0, BIO_SPORE_TILE_SIZE),
      y: rng.range(0, BIO_SPORE_TILE_SIZE),
      driftVx: Math.cos(angle) * speed,
      driftVy: Math.sin(angle) * speed,
      swayAmp: rng.range(10, 24),
      swayFreq: rng.range(0.16, 0.34),
      swayPhase: rng.range(0, Math.PI * 2),
      pulseFreq: rng.range(0.55, 1.15),
      pulsePhase: rng.range(0, Math.PI * 2),
      coreRadius: rng.range(1.15, 2.05),
      haloRadius: rng.range(5.2, 10.6),
      baseAlpha: rng.range(0.28, 0.48),
      densityThreshold,
      paletteSlot: i % 3,
    });
  }
  return setLruMapEntry(bioSporeCache, seed, motes, 64);
}

export function buildBioSporeDriftContext(
  sector: SectorData,
  ecology: SectorEcologyState,
): BioSporeDriftContext | null {
  const isBioSanctuary = sector.archetype === 'BIO_SANCTUARY';

  if (!isBioSanctuary && (!sector.nebula.isNebula || sector.nebula.intensity < 0.35)) {
    return null;
  }

  let hasLeviathan = ecology.leviathans.length > 0;
  if (!hasLeviathan) {
    for (let i = 0; i < sector.bioSpawns.length; i++) {
      if (sector.bioSpawns[i].species === 'VOID_LEVIATHAN') {
        hasLeviathan = true;
        break;
      }
    }
  }
  if (!hasLeviathan && !isBioSanctuary) return null;

  // Match the resident Void Leviathan's exact bioluminescent spore hues when available
  let colors: readonly string[] = DEFAULT_BIO_SPORE_COLORS;
  if (ecology.leviathans.length > 0) {
    const primaryAccent = ecology.leviathans[0].accentColor;
    const secondaryAccent =
      ecology.leviathans.length > 1
        ? ecology.leviathans[1].accentColor
        : '#99F6E4';
    colors = [primaryAccent, secondaryAccent, '#CCFBF1'];
  }

  const baseThickness = smoothstep(0.35, 0.86, sector.nebula.intensity);
  const thicknessFactor = isBioSanctuary
    ? Math.max(0.85, baseThickness)
    : baseThickness;
  return {
    seed: sector.seed,
    thicknessFactor,
    colors,
  };
}

const GRAVEYARD_DEBRIS_TILE_SIZE = 1350;
const graveyardDebrisCache = new Map<number, GraveyardDebrisShard[]>();

function getGraveyardDebrisShards(seed: number): GraveyardDebrisShard[] {
  const existing = graveyardDebrisCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng((seed ^ 0x47524156) >>> 0);
  const shards: GraveyardDebrisShard[] = [];
  const count = 26;
  const fillColors = ['#475569', '#334155', '#57534E', '#3F3F46'];
  const edgeColors = ['#94A3B8', '#CBD5E1', '#A8A29E', '#D97706'];
  const driftDir = rng.range(0, Math.PI * 2);

  for (let i = 0; i < count; i++) {
    const a = driftDir + rng.range(-0.65, 0.65);
    const speed = rng.range(4.2, 11.5);
    shards.push({
      x: rng.range(0, GRAVEYARD_DEBRIS_TILE_SIZE),
      y: rng.range(0, GRAVEYARD_DEBRIS_TILE_SIZE),
      driftVx: Math.cos(a) * speed,
      driftVy: Math.sin(a) * speed,
      angle: rng.range(0, Math.PI * 2),
      spinSpeed: rng.range(-0.42, 0.42),
      length: rng.range(4.5, 11.5),
      width: rng.range(1.6, 4.2),
      color: rng.pick(fillColors),
      edgeColor: rng.pick(edgeColors),
      alpha: rng.range(0.32, 0.64),
      hasEmber: rng.chance(0.18),
      emberPhase: rng.range(0, Math.PI * 2),
    });
  }
  return setLruMapEntry(graveyardDebrisCache, seed, shards, 64);
}

export function buildGraveyardDebrisContext(
  sector: SectorData,
): GraveyardDebrisContext | null {
  if (sector.archetype !== 'SHIP_GRAVEYARD') return null;
  return {
    seed: sector.seed,
    intensity: 1,
  };
}

export function drawGraveyardDebrisDrift(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  worldTime: number,
  debris: GraveyardDebrisContext,
): void {
  const shards = getGraveyardDebrisShards(debris.seed);
  const tile = GRAVEYARD_DEBRIS_TILE_SIZE;
  const parallaxFactor = 0.28;

  ctx.save();
  for (let i = 0; i < shards.length; i++) {
    const shard = shards[i];
    const baseX = positiveMod(
      shard.x + worldTime * shard.driftVx - camX * parallaxFactor,
      tile,
    );
    const baseY = positiveMod(
      shard.y + worldTime * shard.driftVy - camY * parallaxFactor,
      tile,
    );
    const rot = shard.angle + worldTime * shard.spinSpeed;
    const startX = baseX > tile - 24 ? baseX - tile : baseX;
    const startY = baseY > tile - 24 ? baseY - tile : baseY;

    for (let sx = startX; sx < width + 24; sx += tile) {
      for (let sy = startY; sy < height + 24; sy += tile) {
        if (sx < -24 || sy < -24) continue;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        ctx.globalAlpha = shard.alpha * debris.intensity;
        ctx.fillStyle = shard.color;
        ctx.fillRect(-shard.length * 0.5, -shard.width * 0.5, shard.length, shard.width);

        // Faint metallic glint along sheared edge
        ctx.globalAlpha = shard.alpha * 0.55 * debris.intensity;
        ctx.fillStyle = shard.edgeColor;
        ctx.fillRect(-shard.length * 0.5, -shard.width * 0.5, shard.length, 0.9);

        // Occasional flickering orange/amber distress spark on larger hull plates
        if (shard.hasEmber) {
          const blink = Math.sin(worldTime * 2.2 + shard.emberPhase);
          if (blink > 0.65) {
            ctx.globalAlpha = (blink - 0.65) * 2.1 * debris.intensity;
            ctx.fillStyle = '#FB923C';
            ctx.beginPath();
            ctx.arc(shard.length * 0.25, 0, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function getNebulaLobes(cloudSeed: number): NebulaLobe[] {
  const existing = nebulaLobeCache.get(cloudSeed);
  if (existing) return existing;

  const rng = new SeededRng(cloudSeed);
  const lobes: NebulaLobe[] = [];

  // Layer 0: 3 broad background diffuse gas clouds
  for (let i = 0; i < 3; i++) {
    lobes.push({
      xNorm: rng.range(0.05, 0.95),
      yNorm: rng.range(0.05, 0.95),
      radiusFrac: rng.range(0.46, 0.72),
      stretchX: rng.range(1.0, 1.55),
      stretchY: rng.range(0.7, 1.15),
      rotation: rng.range(0, Math.PI),
      layer: 0,
      useSecondary: i % 2 === 1,
      alphaScale: rng.range(0.16, 0.24),
    });
  }

  // Layer 1: 5 mid-depth rich volumetric clouds
  for (let i = 0; i < 5; i++) {
    lobes.push({
      xNorm: rng.range(-0.1, 1.1),
      yNorm: rng.range(-0.1, 1.1),
      radiusFrac: rng.range(0.28, 0.5),
      stretchX: rng.range(1.1, 1.8),
      stretchY: rng.range(0.55, 0.95),
      rotation: rng.range(0, Math.PI),
      layer: 1,
      useSecondary: rng.chance(0.45),
      alphaScale: rng.range(0.14, 0.22),
    });
  }

  // Layer 2: 4 foreground translucent wisps
  for (let i = 0; i < 4; i++) {
    lobes.push({
      xNorm: rng.range(-0.15, 1.15),
      yNorm: rng.range(-0.15, 1.15),
      radiusFrac: rng.range(0.18, 0.34),
      stretchX: rng.range(1.4, 2.2),
      stretchY: rng.range(0.35, 0.65),
      rotation: rng.range(0, Math.PI),
      layer: 2,
      useSecondary: rng.chance(0.6),
      alphaScale: rng.range(0.08, 0.14),
    });
  }

  return setLruMapEntry(nebulaLobeCache, cloudSeed, lobes, 128);
}

function computeGalacticBandIntensity(backdrop: GalacticBackdropSample): number {
  const bandSignal = backdrop.density * 0.82 + backdrop.spiralRidge * 0.18;
  // Gate by raw density so genuine intergalactic voids (< 0.39) stay completely free of golden band haze
  const voidGate = smoothstep(0.39, 0.49, backdrop.density);
  return smoothstep(0.45, 0.7, bandSignal) * voidGate;
}

export function drawMilkyWayBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: GalacticBackdropSample,
  bandIntensity: number,
): void {
  if (bandIntensity <= 0.005) return;

  const diag = Math.hypot(width, height);
  const bandHalfHeight = diag * 0.29;
  const bandLength = diag * 1.4;
  const wrapLen = diag * 1.75;

  const cosA = Math.cos(backdrop.armAngle);
  const sinA = Math.sin(backdrop.armAngle);
  const camAlong = backdrop.globalCamX * cosA + backdrop.globalCamY * sinA;
  const camAcross = -backdrop.globalCamX * sinA + backdrop.globalCamY * cosA;

  // Subtle lateral cosmic sway keeps the ribbon gracefully framed while drifting naturally
  const acrossShift = Math.sin(camAcross * 0.000018) * diag * 0.062;
  const clusterBoost = smoothstep(0.58, 0.82, backdrop.density);

  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate(backdrop.armAngle);
  ctx.translate(0, acrossShift);

  // 1. Broad unresolved golden/champagne galactic plane glow ribbon
  const ribbonGrad = ctx.createLinearGradient(
    0,
    -bandHalfHeight,
    0,
    bandHalfHeight,
  );
  const skirtAlpha = (0.028 + clusterBoost * 0.014) * bandIntensity;
  const bodyAlpha = (0.064 + clusterBoost * 0.026) * bandIntensity;
  const coreAlpha = (0.098 + clusterBoost * 0.036) * bandIntensity;

  ribbonGrad.addColorStop(0, 'rgba(120, 92, 56, 0)');
  ribbonGrad.addColorStop(0.2, `rgba(160, 122, 74, ${skirtAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.39, `rgba(245, 200, 118, ${bodyAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.5, `rgba(254, 241, 204, ${coreAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.61, `rgba(245, 200, 118, ${bodyAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.8, `rgba(160, 122, 74, ${skirtAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(1, 'rgba(120, 92, 56, 0)');

  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(
    -bandLength * 0.65,
    -bandHalfHeight,
    bandLength * 1.3,
    bandHalfHeight * 2,
  );

  // 2. Seeded luminous star-cloud knots wrapping smoothly along the spiral arm
  const cloudParallax = 0.015;
  for (let i = 0; i < MILKY_WAY_CLOUDS.length; i++) {
    const knot = MILKY_WAY_CLOUDS[i];
    const localX =
      positiveMod(knot.alongNorm * wrapLen - camAlong * cloudParallax, wrapLen) -
      wrapLen * 0.5;
    const rx = knot.rxFrac * diag;
    if (localX + rx < -bandLength * 0.6 || localX - rx > bandLength * 0.6) {
      continue;
    }
    const localY = knot.acrossOffset * bandHalfHeight;
    const ry = knot.ryFrac * diag;
    const peakAlpha = Math.min(
      0.16,
      knot.alpha * bandIntensity * (0.88 + clusterBoost * 0.35),
    );

    ctx.save();
    ctx.translate(localX, localY);
    ctx.rotate(knot.rotation);
    ctx.scale(1, ry / rx);

    const grad = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx);
    grad.addColorStop(0, `rgba(${knot.rgb}, ${peakAlpha.toFixed(4)})`);
    grad.addColorStop(
      0.46,
      `rgba(${knot.rgb}, ${(peakAlpha * 0.42).toFixed(4)})`,
    );
    grad.addColorStop(1, `rgba(${knot.rgb}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Delicate dark interstellar dust-lane rifts bisecting the luminous core
  const riftParallax = 0.019;
  for (let i = 0; i < MILKY_WAY_DUST_RIFTS.length; i++) {
    const rift = MILKY_WAY_DUST_RIFTS[i];
    const localX =
      positiveMod(rift.alongNorm * wrapLen - camAlong * riftParallax, wrapLen) -
      wrapLen * 0.5;
    const rx = rift.rxFrac * diag;
    if (localX + rx < -bandLength * 0.6 || localX - rx > bandLength * 0.6) {
      continue;
    }
    const localY = rift.acrossOffset * bandHalfHeight;
    const ry = rift.ryFrac * diag;
    const peakAlpha = rift.alpha * bandIntensity * 0.72;

    ctx.save();
    ctx.translate(localX, localY);
    ctx.rotate(rift.rotation);
    ctx.scale(1, ry / rx);

    const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    grad.addColorStop(0, `rgba(3, 4, 8, ${peakAlpha.toFixed(4)})`);
    grad.addColorStop(0.55, `rgba(5, 6, 12, ${(peakAlpha * 0.45).toFixed(4)})`);
    grad.addColorStop(1, 'rgba(5, 6, 12, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export function drawNebulaBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sector: SectorData,
  camX: number,
  camY: number,
  backdrop: GalacticBackdropSample,
): void {
  // Smoothly deepen the space canvas from rich cosmic obsidian in arms down to near-pitch-black in intergalactic voids
  const voidDepth = 1 - smoothstep(0.32, 0.49, backdrop.density);
  const armWarmth = smoothstep(0.46, 0.72, backdrop.density);

  const baseR = Math.round(5 - voidDepth * 4 + armWarmth * 3);
  const baseG = Math.round(8 - voidDepth * 6 + armWarmth * 2);
  const baseB = Math.round(17 - voidDepth * 12 + armWarmth * 1);
  ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
  ctx.fillRect(0, 0, width, height);

  // Ultra-deep sweeping golden Milky Way ribbon & dust haze (emerges in spiral arms & clusters, dissolves in voids)
  const bandIntensity = computeGalacticBandIntensity(backdrop);
  drawMilkyWayBand(ctx, width, height, backdrop, bandIntensity);

  const { nebula, archetype } = sector;
  const maxSpan = Math.max(width, height);

  if (!nebula.isNebula) {
    // Subtle deep-space ambient wash for non-nebula sectors (fades almost completely out in deep voids)
    const washVisibility =
      archetype === 'BELT_CLUSTER' || archetype === 'FORGE_SYSTEM'
        ? Math.max(0.65, 1 - voidDepth * 0.35)
        : 1 - voidDepth * 0.92;
    if (washVisibility > 0.02) {
      const centerX = width * 0.52 - camX * 0.018;
      const centerY = height * 0.48 - camY * 0.018;
      const radius = maxSpan * 0.72;
      const grad = ctx.createRadialGradient(
        centerX,
        centerY,
        radius * 0.08,
        centerX,
        centerY,
        radius,
      );
      const a = Math.min(0.11, nebula.intensity * 0.7) * washVisibility;
      const midAlpha = 0.095 * washVisibility;
      grad.addColorStop(0, `rgba(${nebula.rgb}, ${a.toFixed(4)})`);
      grad.addColorStop(0.55, `rgba(15, 23, 42, ${midAlpha.toFixed(4)})`);
      grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    // Rich, multi-layered parallax nebula clouds for nebula-region sectors
    const lobes = getNebulaLobes(nebula.cloudSeed);
    const parallaxFactors = [0.022, 0.055, 0.105] as const;
    const wrapW = width * 1.45;
    const wrapH = height * 1.45;

    ctx.save();
    for (let i = 0; i < lobes.length; i++) {
      const lobe = lobes[i];
      const pf = parallaxFactors[lobe.layer];
      const baseX = lobe.xNorm * wrapW;
      const baseY = lobe.yNorm * wrapH;
      const sx =
        positiveMod(baseX - camX * pf, wrapW) - (wrapW - width) * 0.5;
      const sy =
        positiveMod(baseY - camY * pf, wrapH) - (wrapH - height) * 0.5;

      const r = lobe.radiusFrac * maxSpan;
      const rgb = lobe.useSecondary ? nebula.secondaryRgb : nebula.rgb;
      const peakAlpha = Math.min(
        0.34,
        lobe.alphaScale * (0.72 + nebula.intensity * 0.65),
      );

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(lobe.rotation);
      ctx.scale(lobe.stretchX, lobe.stretchY);

      const grad = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
      grad.addColorStop(0, `rgba(${rgb}, ${peakAlpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(${rgb}, ${(peakAlpha * 0.48).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Archetype atmospheric mood washes (subtle, layered cleanly above nebula/deep space)
  if (archetype === 'BELT_CLUSTER') {
    // Dusty amber prospector haze
    const hazeX = width * 0.5 - (camX * 0.024) % (width * 0.4);
    const hazeY = height * 0.5 - (camY * 0.024) % (height * 0.4);
    const hazeR = maxSpan * 0.85;
    const grad = ctx.createRadialGradient(hazeX, hazeY, hazeR * 0.08, hazeX, hazeY, hazeR);
    grad.addColorStop(0, 'rgba(217, 119, 6, 0.145)');
    grad.addColorStop(0.45, 'rgba(180, 108, 42, 0.085)');
    grad.addColorStop(1, 'rgba(15, 10, 5, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (archetype === 'FORGE_SYSTEM') {
    // Superheated inner-system ember wash
    const glowR = maxSpan * 0.82;
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      glowR * 0.06,
      width * 0.5,
      height * 0.5,
      glowR,
    );
    grad.addColorStop(0, 'rgba(249, 115, 22, 0.105)');
    grad.addColorStop(0.5, 'rgba(234, 88, 12, 0.048)');
    grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (archetype === 'SHIP_GRAVEYARD') {
    // Cold eerie slate-ash mist
    const mistR = maxSpan * 0.88;
    const grad = ctx.createRadialGradient(
      width * 0.48,
      height * 0.52,
      mistR * 0.08,
      width * 0.5,
      height * 0.5,
      mistR,
    );
    grad.addColorStop(0, 'rgba(71, 85, 105, 0.10)');
    grad.addColorStop(0.55, 'rgba(30, 41, 59, 0.07)');
    grad.addColorStop(1, 'rgba(2, 4, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (archetype === 'BIO_SANCTUARY') {
    // Calm bioluminescent teal-emerald glow
    const glowR = maxSpan * 0.85;
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      glowR * 0.06,
      width * 0.5,
      height * 0.5,
      glowR,
    );
    grad.addColorStop(0, 'rgba(45, 212, 191, 0.095)');
    grad.addColorStop(0.52, 'rgba(16, 185, 129, 0.045)');
    grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (archetype === 'RELIC_ANOMALY') {
    // Subtle ancient violet-indigo veil
    const glowR = maxSpan * 0.82;
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      glowR * 0.08,
      width * 0.5,
      height * 0.5,
      glowR,
    );
    grad.addColorStop(0, 'rgba(168, 85, 247, 0.085)');
    grad.addColorStop(0.52, 'rgba(56, 189, 248, 0.04)');
    grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
}

export function drawMidgroundPhenomenaBleed(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  worldTime: number,
  bleed: PhenomenaBleedContext,
): void {
  const maxSpan = Math.max(width, height);

  // 1. Supernova Remnant: faint mid-ground shockwave filament wisps & ionized cosmic glow
  if (bleed.remnant) {
    const { seed, sx: remX, sy: remY, intensity } = bleed.remnant;
    const wisps = getRemnantWisps(seed);
    const wrapW = width * 1.45;
    const wrapH = height * 1.45;
    const pf = 0.155;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Subtle sector-wide ionized remnant glow loosely biased toward the remnant's direction
    const clampedX = Math.max(-width * 0.35, Math.min(width * 1.35, remX));
    const clampedY = Math.max(-height * 0.35, Math.min(height * 1.35, remY));
    const glowR = maxSpan * 0.78;
    const ambientGrad = ctx.createRadialGradient(
      clampedX,
      clampedY,
      glowR * 0.05,
      clampedX,
      clampedY,
      glowR,
    );
    ambientGrad.addColorStop(0, `rgba(232, 121, 249, ${(0.042 * intensity).toFixed(4)})`);
    ambientGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(0.032 * intensity).toFixed(4)})`);
    ambientGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = ambientGrad;
    ctx.fillRect(0, 0, width, height);

    // Sweeping mid-ground shockwave filament wisps
    ctx.lineCap = 'round';
    for (let i = 0; i < wisps.length; i++) {
      const wisp = wisps[i];
      const cx =
        positiveMod(wisp.xNorm * wrapW - camX * pf, wrapW) -
        (wrapW - width) * 0.5;
      const cy =
        positiveMod(wisp.yNorm * wrapH - camY * pf, wrapH) -
        (wrapH - height) * 0.5;
      const len = wisp.lengthFrac * maxSpan;
      if (cx + len < -40 || cx - len > width + 40 || cy + len < -40 || cy - len > height + 40) {
        continue;
      }

      const breath = 0.86 + 0.14 * Math.sin(worldTime * 0.52 + wisp.phase);
      const driftWave = Math.sin(worldTime * 0.34 + wisp.phase) * len * 0.035;
      const halfL = len * 0.5;
      const ctrlY = wisp.curveAmp * maxSpan + driftWave;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(wisp.rotation);

      // Broad diffuse shockwave haze ribbon
      ctx.strokeStyle = `rgba(${wisp.rgb}, ${(wisp.alpha * 0.52 * intensity * breath).toFixed(4)})`;
      ctx.lineWidth = wisp.width;
      ctx.beginPath();
      ctx.moveTo(-halfL, 0);
      ctx.quadraticCurveTo(0, ctrlY, halfL, 0);
      ctx.stroke();

      // Gossamer crisp filament edge
      ctx.strokeStyle = `rgba(${wisp.rgb}, ${(wisp.alpha * 1.15 * intensity * breath).toFixed(4)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-halfL * 0.92, ctrlY * 0.08);
      ctx.quadraticCurveTo(0, ctrlY * 1.06, halfL * 0.92, -ctrlY * 0.06);
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }

  // 2. Magnetar: faint mid-ground hyper-magnetic flux veils & harmonic violet-cyan arcs
  if (bleed.magnetar) {
    const { seed, intensity, spinAngle } = bleed.magnetar;
    const arcs = getMagnetarFluxArcs(seed);
    const wrapW = width * 1.45;
    const wrapH = height * 1.45;
    const pf = 0.16;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const cx =
        positiveMod(arc.xNorm * wrapW - camX * pf, wrapW) -
        (wrapW - width) * 0.5;
      const cy =
        positiveMod(arc.yNorm * wrapH - camY * pf, wrapH) -
        (wrapH - height) * 0.5;
      const rx = arc.rxFrac * maxSpan;
      const ry = arc.ryFrac * maxSpan;
      if (cx + rx < -40 || cx - rx > width + 40 || cy + rx < -40 || cy - rx > height + 40) {
        continue;
      }

      const harmonic = 0.82 + 0.18 * Math.sin(worldTime * 1.15 + arc.phase);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(arc.rotation + Math.sin(spinAngle * 0.15 + arc.phase) * 0.08);

      // Soft ionized magnetic veil
      ctx.strokeStyle = `rgba(${arc.rgb}, ${(arc.alpha * 0.55 * intensity * harmonic).toFixed(4)})`;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.stroke();

      // Delicate magnetic field-line filament
      ctx.strokeStyle = `rgba(${arc.rgb}, ${(arc.alpha * 1.2 * intensity * harmonic).toFixed(4)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }

  // 3. Black Hole: ultra-subtle background spacetime lensing veil hugging the event horizon
  if (bleed.blackHoles.length > 0) {
    ctx.save();
    for (let i = 0; i < bleed.blackHoles.length; i++) {
      const bh = bleed.blackHoles[i];
      const grad = ctx.createRadialGradient(
        bh.sx,
        bh.sy,
        bh.screenR * 0.95,
        bh.sx,
        bh.sy,
        bh.lensRadius,
      );
      grad.addColorStop(0, 'rgba(253, 224, 71, 0.055)');
      grad.addColorStop(0.24, 'rgba(192, 132, 252, 0.042)');
      grad.addColorStop(0.58, 'rgba(99, 102, 241, 0.02)');
      grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bh.sx, bh.sy, bh.lensRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function drawMilkyWayBandStars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: GalacticBackdropSample,
  bandIntensity: number,
  worldTime: number,
  blackHoles: readonly BlackHoleLensSource[] | null,
): void {
  if (bandIntensity <= 0.015) return;

  const diag = Math.hypot(width, height);
  const bandHalfHeight = diag * 0.255;
  const cosA = Math.cos(backdrop.armAngle);
  const sinA = Math.sin(backdrop.armAngle);

  const camAlong = backdrop.globalCamX * cosA + backdrop.globalCamY * sinA;
  const camAcross = -backdrop.globalCamX * sinA + backdrop.globalCamY * cosA;
  const acrossShift = Math.sin(camAcross * 0.000018) * diag * 0.062;

  const clusterBoost = smoothstep(0.58, 0.82, backdrop.density);
  const brightnessScale = 0.58 + bandIntensity * 0.55 + clusterBoost * 0.22;

  const halfSpanX = diag * 0.62;
  const tileShift = positiveMod(-camAlong * 0.036, BAND_STAR_TILE_LEN);
  const firstTileX =
    Math.floor((-halfSpanX - tileShift) / BAND_STAR_TILE_LEN) *
      BAND_STAR_TILE_LEN +
    tileShift;

  const hasLensing = blackHoles !== null && blackHoles.length > 0;
  const centerX = width * 0.5;
  const centerY = height * 0.5;

  ctx.save();
  if (!hasLensing) {
    ctx.translate(centerX, centerY);
    ctx.rotate(backdrop.armAngle);
    ctx.translate(0, acrossShift);
  }

  for (
    let tileOrigin = firstTileX;
    tileOrigin < halfSpanX + BAND_STAR_TILE_LEN;
    tileOrigin += BAND_STAR_TILE_LEN
  ) {
    for (let i = 0; i < MILKY_WAY_BAND_STARS.length; i++) {
      const star = MILKY_WAY_BAND_STARS[i];
      if (bandIntensity < star.densityThreshold - 0.09) continue;

      const lx = tileOrigin + star.along;
      if (lx < -halfSpanX || lx > halfSpanX) continue;

      const fade = smoothstep(
        star.densityThreshold - 0.09,
        star.densityThreshold + 0.09,
        bandIntensity,
      );
      if (fade <= 0.01) continue;

      const ly = star.acrossNorm * bandHalfHeight;
      const shimmer =
        0.9 + 0.1 * Math.sin(worldTime * 1.45 + star.twinklePhase);
      let alpha = Math.min(1, star.alpha * fade * brightnessScale * shimmer);
      if (alpha <= 0.015) continue;

      if (!hasLensing) {
        if (star.hasGlow && bandIntensity > 0.2) {
          const glowFade = smoothstep(0.2, 0.55, bandIntensity);
          const haloSize = star.size * 2.85;
          ctx.globalAlpha = alpha * 0.26 * glowFade;
          ctx.fillStyle = '#FDE68A';
          ctx.fillRect(
            lx - (haloSize - star.size) * 0.5,
            ly - (haloSize - star.size) * 0.5,
            haloSize,
            haloSize,
          );
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.fillRect(lx, ly, star.size, star.size);
      } else {
        // Project into screen space so Milky Way band stars bend seamlessly behind black hole event horizons
        const shiftedY = ly + acrossShift;
        let sx = centerX + lx * cosA - shiftedY * sinA;
        let sy = centerY + lx * sinA + shiftedY * cosA;
        if (sx < -48 || sx > width + 48 || sy < -48 || sy > height + 48) {
          continue;
        }

        let maxLens = 0;
        let lensBh: BlackHoleLensSource | null = null;
        let lensDist = 0;
        let lensAngle = 0;
        let centerAttenuation = 1;

        for (let b = 0; b < blackHoles.length; b++) {
          const bh = blackHoles[b];
          const dx = sx - bh.sx;
          const dy = sy - bh.sy;
          const distSq = dx * dx + dy * dy;
          if (distSq < bh.lensRadiusSq) {
            const dist = Math.sqrt(distSq);
            const safeDist = Math.max(dist, 0.001);
            const rx = dx / safeDist;
            const ry = dy / safeDist;
            const rImg = 0.5 * (dist + Math.sqrt(distSq + 4 * bh.einsteinRSq));
            const windowFade = smoothstep(bh.lensRadius, bh.screenR * 1.25, dist);
            const push = (rImg - dist) * windowFade;
            sx += rx * push;
            sy += ry * push;

            const localLens = smoothstep(bh.lensRadius, bh.screenR * 1.05, dist);
            if (localLens > maxLens) {
              maxLens = localLens;
              lensBh = bh;
              lensDist = Math.hypot(sx - bh.sx, sy - bh.sy);
              lensAngle = Math.atan2(sy - bh.sy, sx - bh.sx);
              centerAttenuation = smoothstep(
                bh.screenR * 0.06,
                bh.screenR * 0.36,
                dist,
              );
            }
          }
        }

        if (maxLens > 0.18 && lensBh && lensDist > lensBh.screenR * 0.92) {
          const arcHalf = Math.min(
            0.22,
            (maxLens * maxLens * (star.size * 5.2 + 4.5)) / Math.max(18, lensDist),
          );
          alpha = Math.min(1, alpha * (1 + maxLens * 0.35) * centerAttenuation);
          if (alpha <= 0.015) continue;
          ctx.lineCap = 'round';
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = maxLens > 0.5 ? '#FEF3C7' : star.color;
          ctx.lineWidth = Math.max(0.85, star.size * 0.85);
          ctx.beginPath();
          ctx.arc(lensBh.sx, lensBh.sy, lensDist, lensAngle - arcHalf, lensAngle + arcHalf);
          ctx.stroke();
        } else {
          if (star.hasGlow && bandIntensity > 0.2) {
            const glowFade = smoothstep(0.2, 0.55, bandIntensity);
            const haloSize = star.size * 2.85;
            ctx.globalAlpha = alpha * 0.26 * glowFade;
            ctx.fillStyle = '#FDE68A';
            ctx.fillRect(
              sx - (haloSize - star.size) * 0.5,
              sy - (haloSize - star.size) * 0.5,
              haloSize,
              haloSize,
            );
          }

          ctx.globalAlpha = alpha;
          ctx.fillStyle = star.color;
          ctx.fillRect(sx, sy, star.size, star.size);
        }
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

export function drawBioluminescentSporeDrift(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  worldTime: number,
  sporeDrift: BioSporeDriftContext,
): void {
  const motes = getBioSporeMotes(sporeDrift.seed);
  const tile = BIO_SPORE_TILE_SIZE;
  const parallaxFactor = 0.195;
  const activeRatio = 0.42 + sporeDrift.thicknessFactor * 0.58;
  const intensityScale = 0.68 + sporeDrift.thicknessFactor * 0.32;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let i = 0; i < motes.length; i++) {
    const mote = motes[i];
    if (mote.densityThreshold > activeRatio) continue;

    // Slow organic pulse: long quiet embers gently blooming into faint bioluminescent motes
    const rawWave =
      0.5 + 0.5 * Math.sin(worldTime * mote.pulseFreq + mote.pulsePhase);
    const pulse = Math.pow(rawWave, 1.85);
    const peakAlpha = (0.045 + pulse * mote.baseAlpha) * intensityScale;
    if (peakAlpha <= 0.02) continue;

    const swayX =
      Math.sin(worldTime * mote.swayFreq + mote.swayPhase) * mote.swayAmp;
    const swayY =
      Math.cos(worldTime * mote.swayFreq * 0.73 + mote.swayPhase * 1.37) *
      mote.swayAmp *
      0.76;

    const baseX = positiveMod(
      mote.x + worldTime * mote.driftVx - camX * parallaxFactor + swayX,
      tile,
    );
    const baseY = positiveMod(
      mote.y + worldTime * mote.driftVy - camY * parallaxFactor + swayY,
      tile,
    );

    const haloR = mote.haloRadius * (0.76 + pulse * 0.44);
    const coreR = mote.coreRadius * (0.8 + pulse * 0.32);
    const color =
      sporeDrift.colors[mote.paletteSlot % sporeDrift.colors.length];

    const startX = baseX > tile - 24 ? baseX - tile : baseX;
    const startY = baseY > tile - 24 ? baseY - tile : baseY;

    for (let sx = startX; sx < width + 24; sx += tile) {
      for (let sy = startY; sy < height + 24; sy += tile) {
        if (sx < -24 || sy < -24) continue;

        // Soft glowing bioluminescent halo
        ctx.globalAlpha = peakAlpha * 0.78;
        const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, haloR);
        grad.addColorStop(0, color);
        grad.addColorStop(0.42, color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate luminous spore nucleus
        ctx.globalAlpha = Math.min(1, peakAlpha * (1.05 + pulse * 0.45));
        ctx.fillStyle = pulse > 0.65 ? '#F0FDFA' : color;
        ctx.beginPath();
        ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

export function drawParallaxStarfields(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  backdrop: GalacticBackdropSample,
  worldTime: number,
  shipVx: number,
  shipVy: number,
  cruiseActive: boolean,
  titleScreenMode: boolean,
  phenomenaBleed: PhenomenaBleedContext | null,
  bioSporeDrift: BioSporeDriftContext | null,
  graveyardDebris: GraveyardDebrisContext | null = null,
): void {
  const speed = Math.hypot(shipVx, shipVy);
  const streakProfile = titleScreenMode
    ? { starStreak: 0, hyperStreak: 0, dustStreak: 0 }
    : computeSupercruiseSpeedLineProfile(speed, cruiseActive);
  const streakScale = streakProfile.starStreak;
  const hyperStreak = streakProfile.hyperStreak;

  const bandIntensity = computeGalacticBandIntensity(backdrop);
  const farDensityFactor = smoothstep(0.33, 0.69, backdrop.density);
  const midDensityFactor = smoothstep(0.32, 0.56, backdrop.density);
  const armWarmth = smoothstep(0.42, 0.64, backdrop.density);
  const farHaloStrength = smoothstep(0.46, 0.69, backdrop.density);

  const blackHoles =
    phenomenaBleed && phenomenaBleed.blackHoles.length > 0
      ? phenomenaBleed.blackHoles
      : null;

  // Layer 0a: Ultra-deep concentrated golden/white Milky Way band micro-stars
  drawMilkyWayBandStars(
    ctx,
    width,
    height,
    backdrop,
    bandIntensity,
    worldTime,
    blackHoles,
  );

  // Dynamic density ratios & brightness multipliers per parallax depth
  // Deepest layer (0): thins dramatically down to ~4.5% in deep voids and fills 100% warmly in dense arms/clusters
  const farTargetRatio = 0.045 + farDensityFactor * 0.955;
  const farBrightness = 0.26 + farDensityFactor * 1.04;

  // Mid layer (1): subtle thinning (~52% -> 100%) and gentle dimming in intergalactic voids
  const midTargetRatio = 0.52 + midDensityFactor * 0.48;
  const midBrightness = 0.58 + midDensityFactor * 0.48;

  // Near layer (2): preserved at 100% count with high clarity for flight sensation & cruise streaks
  const nearBrightness = 0.84 + midDensityFactor * 0.16;

  const globalCamX = backdrop.globalCamX;
  const globalCamY = backdrop.globalCamY;

  for (let l = 0; l < PARALLAX_LAYERS.length; l++) {
    // Layer 0b -> 1 transition: render mid-ground phenomena bleed-through wisps & flux veils behind the mid star layer
    if (l === 1 && phenomenaBleed) {
      ctx.globalAlpha = 1;
      drawMidgroundPhenomenaBleed(
        ctx,
        width,
        height,
        camX,
        camY,
        worldTime,
        phenomenaBleed,
      );
    }

    const layer = PARALLAX_LAYERS[l];
    const tile = layer.tileSize;
    const shiftX = positiveMod(-globalCamX * layer.factor, tile);
    const shiftY = positiveMod(-globalCamY * layer.factor, tile);

    const startX = shiftX - tile;
    const startY = shiftY - tile;

    const targetRatio =
      l === 0 ? farTargetRatio : l === 1 ? midTargetRatio : 1.0;
    const layerBrightness =
      l === 0 ? farBrightness : l === 1 ? midBrightness : nearBrightness;
    const rampHalfWidth = l === 0 ? 0.075 : 0.1;
    const applyLensing = l <= 1 && blackHoles !== null;

    for (let tx = startX; tx < width + tile; tx += tile) {
      for (let ty = startY; ty < height + tile; ty += tile) {
        for (let i = 0; i < layer.stars.length; i++) {
          const star = layer.stars[i];

          let densityFade = 1;
          if (l < 2) {
            if (targetRatio < star.densityThreshold - rampHalfWidth) {
              continue;
            }
            densityFade = smoothstep(
              star.densityThreshold - rampHalfWidth,
              star.densityThreshold + rampHalfWidth,
              targetRatio,
            );
            if (densityFade <= 0.015) continue;
          }

          let sx = tx + star.x;
          let sy = ty + star.y;
          const cullPad = applyLensing ? 72 : 24;
          if (
            sx < -cullPad ||
            sx > width + cullPad ||
            sy < -cullPad ||
            sy > height + cullPad
          ) {
            continue;
          }

          // Seamless palette layering: sparse void stragglers stay crisp cool-white/silver,
          // while emerging arm & cluster stars fade in smoothly with warm golden/champagne/white tints (zero color snaps)
          let starColor = star.color;
          if (l === 0) {
            if (star.densityThreshold < 0.16) {
              starColor = star.voidColor;
            } else if (star.densityThreshold > 0.24) {
              starColor = star.warmColor;
            }
          } else if (l === 1 && star.densityThreshold > 0.58) {
            starColor = star.warmColor;
          }

          let extraBrightness = 1;

          // Phenomena Bleed-Through on mid-ground star layer (Remnant ionization & Magnetar EM field / pulse ripples)
          if (l === 1 && phenomenaBleed) {
            if (phenomenaBleed.remnant) {
              if (i % 5 !== 0) {
                starColor =
                  REMNANT_MID_STAR_COLORS[i % REMNANT_MID_STAR_COLORS.length];
              }
              const remShimmer =
                0.92 + 0.08 * Math.sin(worldTime * 1.35 + star.twinklePhase);
              extraBrightness *=
                (1 + 0.14 * phenomenaBleed.remnant.intensity) * remShimmer;
            }

            if (phenomenaBleed.magnetar) {
              if (i % 4 !== 0) {
                starColor =
                  MAGNETAR_MID_STAR_COLORS[i % MAGNETAR_MID_STAR_COLORS.length];
              }
              const magShimmer =
                0.88 + 0.12 * Math.sin(worldTime * 2.4 + star.twinklePhase * 1.7);
              extraBrightness *=
                (1 + 0.12 * phenomenaBleed.magnetar.intensity) * magShimmer;

              // Live Magnetar EM pulse ripple subtly deflects & brightens mid-ground stars as the wavefront sweeps past
              const pulses = phenomenaBleed.magnetarPulses;
              for (let p = 0; p < pulses.length; p++) {
                const pulse = pulses[p];
                const pdx = sx - pulse.ox;
                const pdy = sy - pulse.oy;
                const pDist = Math.hypot(pdx, pdy);
                const ringDelta = Math.abs(pDist - pulse.screenRadius);
                if (ringDelta < pulse.screenBandWidth && pDist > 1) {
                  const waveEnv =
                    1 - smoothstep(0, pulse.screenBandWidth, ringDelta);
                  const ripple = waveEnv * pulse.intensity;
                  const shift = ripple * 5.8;
                  sx += (pdx / pDist) * shift;
                  sy += (pdy / pDist) * shift;
                  extraBrightness *= 1 + ripple * 0.52;
                  if (ripple > 0.25) {
                    starColor = i % 2 === 0 ? '#BAE6FD' : '#E9D5FF';
                  }
                }
              }
            }
          }

          // Black Hole Gravitational Lensing distortion on far & mid background stars behind the event horizon
          let maxLens = 0;
          let lensBh: BlackHoleLensSource | null = null;
          let lensDist = 0;
          let lensAngle = 0;
          let centerAttenuation = 1;

          if (applyLensing && blackHoles) {
            for (let b = 0; b < blackHoles.length; b++) {
              const bh = blackHoles[b];
              const dx = sx - bh.sx;
              const dy = sy - bh.sy;
              const distSq = dx * dx + dy * dy;
              if (distSq < bh.lensRadiusSq) {
                const dist = Math.sqrt(distSq);
                const safeDist = Math.max(dist, 0.001);
                const rx = dx / safeDist;
                const ry = dy / safeDist;
                // Point-mass Einstein thin-lens deflection smoothly windowed to zero at lensRadius
                const rImg =
                  0.5 * (dist + Math.sqrt(distSq + 4 * bh.einsteinRSq));
                const windowFade = smoothstep(
                  bh.lensRadius,
                  bh.screenR * 1.25,
                  dist,
                );
                const push = (rImg - dist) * windowFade;
                sx += rx * push;
                sy += ry * push;

                const localLens = smoothstep(
                  bh.lensRadius,
                  bh.screenR * 1.05,
                  dist,
                );
                if (localLens > maxLens) {
                  maxLens = localLens;
                  lensBh = bh;
                  lensDist = Math.hypot(sx - bh.sx, sy - bh.sy);
                  lensAngle = Math.atan2(sy - bh.sy, sx - bh.sx);
                  centerAttenuation = smoothstep(
                    bh.screenR * 0.06,
                    bh.screenR * 0.36,
                    dist,
                  );
                }
              }
            }

            if (maxLens > 0.08) {
              // Subtle gravitational magnification & photon-ring spectral shift near the event horizon
              extraBrightness *= (1 + maxLens * 0.42) * centerAttenuation;
              if (maxLens > 0.48) {
                starColor = i % 3 === 0 ? '#FEF3C7' : '#FDE68A';
              } else if (l === 1 && maxLens > 0.16) {
                starColor = i % 2 === 0 ? '#DDD6FE' : '#FED7AA';
              }
            }
          }

          const shimmer =
            l === 0 && armWarmth > 0.01
              ? 1 -
                0.08 * armWarmth +
                0.08 * armWarmth * Math.sin(worldTime * 1.2 + star.twinklePhase)
              : 1;
          const finalAlpha = Math.min(
            1,
            star.alpha * densityFade * layerBrightness * shimmer * extraBrightness,
          );
          if (finalAlpha <= 0.015) continue;

          if (streakScale > 0.04 && l >= 1 && maxLens < 0.25) {
            const stretch =
              (streakScale * (l === 2 ? 0.024 : 0.011) +
                hyperStreak * (l === 2 ? 0.022 : 0.008)) *
              (l === 2 ? 1 : 0.92);
            const tailX = sx - shipVx * stretch;
            const tailY = sy - shipVy * stretch;
            const streakColor =
              l === 2 && hyperStreak > 0.35 && i % 3 === 0
                ? '#BAE6FD'
                : starColor;

            ctx.lineCap = 'round';
            if (l === 2 && hyperStreak > 0.08) {
              // Sleek tapered two-segment streak: soft wake tail + bright leading star core
              ctx.globalAlpha = finalAlpha * 0.44;
              ctx.strokeStyle = streakColor;
              ctx.lineWidth = Math.max(0.95, star.size * 0.62);
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(tailX, tailY);
              ctx.stroke();

              ctx.globalAlpha = Math.min(1, finalAlpha * (0.9 + hyperStreak * 0.16));
              ctx.strokeStyle = hyperStreak > 0.5 ? '#F0F9FF' : streakColor;
              ctx.lineWidth = Math.max(1.15, star.size * 0.8);
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(sx - shipVx * stretch * 0.38, sy - shipVy * stretch * 0.38);
              ctx.stroke();
            } else {
              ctx.globalAlpha = finalAlpha;
              ctx.strokeStyle = streakColor;
              ctx.lineWidth = Math.max(1, star.size * 0.72);
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(tailX, tailY);
              ctx.stroke();
            }
          } else if (
            maxLens > 0.16 &&
            lensBh &&
            lensDist > lensBh.screenR * 0.94
          ) {
            // Draw tangentially stretched Einstein-lens micro-arc wrapping gently around the black hole
            const stretchFactor = l === 1 ? 7.4 : 5.4;
            const arcHalf = Math.min(
              0.28,
              (maxLens * maxLens * (star.size * stretchFactor + 5.0)) /
                Math.max(18, lensDist),
            );
            ctx.lineCap = 'round';
            if (maxLens > 0.42) {
              ctx.globalAlpha = finalAlpha * 0.28;
              ctx.strokeStyle = '#FDE68A';
              ctx.lineWidth = Math.max(2.2, star.size * 2.1);
              ctx.beginPath();
              ctx.arc(
                lensBh.sx,
                lensBh.sy,
                lensDist,
                lensAngle - arcHalf * 1.15,
                lensAngle + arcHalf * 1.15,
              );
              ctx.stroke();
            }
            ctx.globalAlpha = finalAlpha;
            ctx.strokeStyle = starColor;
            ctx.lineWidth = Math.max(0.95, star.size * 0.92);
            ctx.beginPath();
            ctx.arc(
              lensBh.sx,
              lensBh.sy,
              lensDist,
              lensAngle - arcHalf,
              lensAngle + arcHalf,
            );
            ctx.stroke();
          } else {
            if (l === 0 && star.hasHalo && farHaloStrength > 0.01) {
              const haloSize = star.size * 2.55;
              ctx.globalAlpha = finalAlpha * 0.24 * farHaloStrength;
              ctx.fillStyle = star.warmColor;
              ctx.fillRect(
                sx - (haloSize - star.size) * 0.5,
                sy - (haloSize - star.size) * 0.5,
                haloSize,
                haloSize,
              );
            }
            ctx.globalAlpha = finalAlpha;
            ctx.fillStyle = starColor;
            ctx.fillRect(sx, sy, star.size, star.size);
          }
        }
      }
    }

    // Mid-ground Bio-Luminescent Spore Drift floats gently among mid-layer stars in Void Leviathan / Bio-Sanctuary nebulae
    if (l === 1 && bioSporeDrift) {
      ctx.globalAlpha = 1;
      drawBioluminescentSporeDrift(
        ctx,
        width,
        height,
        camX,
        camY,
        worldTime,
        bioSporeDrift,
      );
    }

    // Mid-ground drifting hull debris shards in Ship Graveyard sectors
    if (l === 2 && graveyardDebris) {
      ctx.globalAlpha = 1;
      drawGraveyardDebrisDrift(
        ctx,
        width,
        height,
        camX,
        camY,
        worldTime,
        graveyardDebris,
      );
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
}

/**
 * Draws faint foreground micro-dust motes at ~1.2x parallax that stretch into sleek
 * aerodynamic/relativistic speed-lines as Supercruise climbs past 1,000+ u/s.
 * Rendered above world-space geometry and below HUD overlays for unmistakable depth & speed feel.
 */
export function drawForegroundMicroDust(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: GalacticBackdropSample,
  worldTime: number,
  shipVx: number,
  shipVy: number,
  cruiseActive: boolean,
  warpBurstAlpha: number = 0,
): void {
  const speed = Math.hypot(shipVx, shipVy);
  const profile = computeSupercruiseSpeedLineProfile(speed, cruiseActive);
  const dustStreak = Math.min(1, profile.dustStreak + warpBurstAlpha * 0.45);
  const hyperStreak = Math.min(1, profile.hyperStreak + warpBurstAlpha * 0.55);

  const dirX = speed > 1 ? shipVx / speed : 0;
  const dirY = speed > 1 ? shipVy / speed : 0;
  const speedCap = Math.min(speed, 3200);
  // Base streak length grows subtly from 620 u/s and surges dramatically past 1,000+ u/s
  const baseLineLen =
    dustStreak > 0.01
      ? (12 + (speedCap / 1000) * 28 + hyperStreak * 56) * dustStreak
      : 0;

  const tile = FOREGROUND_DUST_TILE;
  const globalCamX = backdrop.globalCamX;
  const globalCamY = backdrop.globalCamY;
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  const cullPad = Math.max(24, baseLineLen + 20);

  ctx.save();
  ctx.lineCap = 'round';

  for (let i = 0; i < FOREGROUND_DUST_MOTES.length; i++) {
    const mote = FOREGROUND_DUST_MOTES[i];
    const baseX = positiveMod(
      mote.x + worldTime * mote.driftVx - globalCamX * mote.parallaxFactor,
      tile,
    );
    const baseY = positiveMod(
      mote.y + worldTime * mote.driftVy - globalCamY * mote.parallaxFactor,
      tile,
    );
    const startX = baseX > tile - cullPad ? baseX - tile : baseX;
    const startY = baseY > tile - cullPad ? baseY - tile : baseY;

    const shimmer = 0.85 + 0.15 * Math.sin(worldTime * 1.9 + mote.twinklePhase);
    const alpha = Math.min(
      0.58,
      (mote.baseAlpha + dustStreak * 0.19 + hyperStreak * 0.14) * shimmer,
    );
    if (alpha <= 0.015) continue;

    for (let sx = startX; sx < width + cullPad; sx += tile) {
      for (let sy = startY; sy < height + cullPad; sy += tile) {
        if (sx < -cullPad || sy < -cullPad) continue;

        // Keep a clean breathing aperture around the ship at screen center
        const distCenter = Math.hypot(sx - centerX, sy - centerY);
        const centerFade = smoothstep(28, 86, distCenter);
        if (centerFade <= 0.02) continue;

        const finalAlpha = alpha * centerFade;

        if (baseLineLen > 3.5 && speed > 520) {
          const len = Math.min(148, baseLineLen * mote.streakWeight);
          const tailX = sx - dirX * len;
          const tailY = sy - dirY * len;
          const midX = sx - dirX * len * 0.36;
          const midY = sy - dirY * len * 0.36;
          const lineColor = hyperStreak > 0.25 ? mote.cruiseColor : mote.color;

          // Full-length faint aerodynamic wake
          ctx.globalAlpha = finalAlpha * 0.42;
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = Math.max(0.75, mote.size * 0.65);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          // Crisp luminous leading speed-line core
          ctx.globalAlpha = Math.min(0.85, finalAlpha * (0.95 + hyperStreak * 0.25));
          ctx.strokeStyle = hyperStreak > 0.55 ? '#F0F9FF' : lineColor;
          ctx.lineWidth = Math.max(0.95, mote.size * 0.85);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(midX, midY);
          ctx.stroke();
        } else {
          // Subtle ambient micro-dust mote at maneuver speeds
          ctx.globalAlpha = finalAlpha;
          ctx.fillStyle = mote.color;
          ctx.beginPath();
          ctx.arc(sx, sy, mote.size * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.restore();
}

export function drawCoordinateGridAndBounds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  zoom: number,
  hexRadius: number,
  warpLocked = false,
): void {
  const apothem = getHexApothem(hexRadius);
  const hexVerts = getHexVertices(hexRadius);

  const halfW = width / (2 * zoom);
  const halfH = height / (2 * zoom);
  const minX = Math.max(-hexRadius, camX - halfW);
  const maxX = Math.min(hexRadius, camX + halfW);
  const minY = Math.max(-apothem, camY - halfH);
  const maxY = Math.min(apothem, camY + halfH);

  const minorStep = 500;
  const majorStep = 2000;

  const traceHexPath = () => {
    ctx.beginPath();
    for (let i = 0; i < hexVerts.length; i++) {
      const v = hexVerts[i];
      if (i === 0) ctx.moveTo(v.x, v.y);
      else ctx.lineTo(v.x, v.y);
    }
    ctx.closePath();
  };

  // Clip cartographic coordinate grid cleanly inside the regular flat-top hexagon
  ctx.save();
  traceHexPath();
  ctx.clip();

  // Subtle minor grid lines
  if (zoom > 0.52) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    const firstMinorX = Math.ceil(minX / minorStep) * minorStep;
    for (let x = firstMinorX; x <= maxX; x += minorStep) {
      if (x % majorStep === 0) continue;
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    const firstMinorY = Math.ceil(minY / minorStep) * minorStep;
    for (let y = firstMinorY; y <= maxY; y += minorStep) {
      if (y % majorStep === 0) continue;
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  }

  // Major cartographic grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.095)';
  ctx.lineWidth = 1.2 / zoom;
  ctx.beginPath();
  const firstMajorX = Math.ceil(minX / majorStep) * majorStep;
  for (let x = firstMajorX; x <= maxX; x += majorStep) {
    ctx.moveTo(x, minY);
    ctx.lineTo(x, maxY);
  }
  const firstMajorY = Math.ceil(minY / majorStep) * majorStep;
  for (let y = firstMajorY; y <= maxY; y += majorStep) {
    ctx.moveTo(minX, y);
    ctx.lineTo(maxX, y);
  }
  ctx.stroke();

  // Quiet coordinate ticks at major intersections strictly inside the hex
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.font = `${10 / zoom}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let x = firstMajorX; x <= maxX; x += majorStep) {
    for (let y = firstMajorY; y <= maxY; y += majorStep) {
      if (!isPointInHex(x, y, hexRadius - 400)) continue;
      const lx = x === 0 ? '0' : `${x > 0 ? '+' : ''}${x / 1000}k`;
      const ly = y === 0 ? '0' : `${y > 0 ? '+' : ''}${y / 1000}k`;
      ctx.fillText(`${lx}, ${ly}`, x + 7 / zoom, y + 6 / zoom);
    }
  }

  ctx.restore();

  // Subtle hexagonal perimeter warp boundary line (amber warning tint while Warp Drive is locked < Lv 5)
  ctx.save();
  traceHexPath();
  ctx.strokeStyle = warpLocked
    ? 'rgba(245, 158, 11, 0.14)'
    : 'rgba(56, 189, 248, 0.11)';
  ctx.lineWidth = 7 / zoom;
  ctx.stroke();
  ctx.setLineDash([28 / zoom, 20 / zoom]);
  ctx.lineWidth = 2.0 / zoom;
  ctx.strokeStyle = warpLocked
    ? 'rgba(251, 191, 36, 0.56)'
    : 'rgba(56, 189, 248, 0.44)';
  ctx.stroke();
  ctx.restore();
}
