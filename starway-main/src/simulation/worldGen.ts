import {
  AsteroidBeltData,
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiData,
  DeepSpacePoiKind,
  EccentricCometData,
  GalacticRegionKind,
  GalaxyConfig,
  MoonData,
  NebulaRegionInfo,
  PhysicalAsteroidData,
  PlanetCategory,
  PlanetData,
  PlanetRingBand,
  SalvageHazardKind,
  SalvagePoiKind,
  SectorBioSpawn,
  SectorData,
  SectorKind,
  SectorPhenomenonData,
  SpectralClass,
  StarData,
  StellarObjectKind,
  SystemArchetype,
  SystemMetadataTag,
} from '../types/universe';
import {
  applyHazardDepositScaling,
  computeSectorHazard,
} from './hazards';
import {
  axialToHexPlane,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  SQRT3,
} from './hexMath';
import {
  deriveSectorSeed,
  fbm2D,
  hashStringToSeed,
  SeededRng,
} from './prng';
import {
  generateBeltDeposits,
  generateMoonDeposits,
  generatePlanetDeposits,
  generatePoiDeposits,
  RESOURCE_REGISTRY,
} from './resources';
import { createDefaultGalaxyConfig, sanitizeGalaxyConfig } from './galaxyConfig';
import {
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from './orbitalMath';

export * from './galaxyConfig';
export * from './orbitalMath';
export * from './formatters';

interface SpectralSpec {
  spectralClass: SpectralClass;
  color: string;
  coreColor: string;
  glowColor: string;
  minRadius: number;
  maxRadius: number;
  luminosity: number;
  gravityScale: number;
  baseWeight: number;
  clusterBoost: number;
}

const SPECTRAL_SPECS: readonly SpectralSpec[] = [
  {
    spectralClass: 'O',
    color: '#93C5FD',
    coreColor: '#F0F9FF',
    glowColor: 'rgba(147, 197, 253, 0.6)',
    minRadius: 650,
    maxRadius: 850,
    luminosity: 16.0,
    gravityScale: 1.45,
    baseWeight: 0.03,
    clusterBoost: 2.2,
  },
  {
    spectralClass: 'B',
    color: '#BFDBFE',
    coreColor: '#F8FAFC',
    glowColor: 'rgba(191, 219, 254, 0.56)',
    minRadius: 540,
    maxRadius: 690,
    luminosity: 7.5,
    gravityScale: 1.3,
    baseWeight: 0.07,
    clusterBoost: 1.8,
  },
  {
    spectralClass: 'A',
    color: '#E2E8F0',
    coreColor: '#FFFFFF',
    glowColor: 'rgba(226, 232, 240, 0.54)',
    minRadius: 455,
    maxRadius: 575,
    luminosity: 3.4,
    gravityScale: 1.15,
    baseWeight: 0.13,
    clusterBoost: 1.3,
  },
  {
    spectralClass: 'F',
    color: '#FEF08A',
    coreColor: '#FEFCE8',
    glowColor: 'rgba(254, 240, 138, 0.54)',
    minRadius: 410,
    maxRadius: 515,
    luminosity: 1.85,
    gravityScale: 1.05,
    baseWeight: 0.17,
    clusterBoost: 1.0,
  },
  {
    spectralClass: 'G',
    color: '#FCD34D',
    coreColor: '#FFFBEB',
    glowColor: 'rgba(251, 191, 36, 0.56)',
    minRadius: 380,
    maxRadius: 480,
    luminosity: 1.0,
    gravityScale: 0.95,
    baseWeight: 0.22,
    clusterBoost: 1.0,
  },
  {
    spectralClass: 'K',
    color: '#FB923C',
    coreColor: '#FFF7ED',
    glowColor: 'rgba(251, 146, 60, 0.54)',
    minRadius: 310,
    maxRadius: 405,
    luminosity: 0.42,
    gravityScale: 0.85,
    baseWeight: 0.2,
    clusterBoost: 0.9,
  },
  {
    spectralClass: 'M',
    color: '#F87171',
    coreColor: '#FEF2F2',
    glowColor: 'rgba(248, 113, 113, 0.5)',
    minRadius: 240,
    maxRadius: 320,
    luminosity: 0.16,
    gravityScale: 0.72,
    baseWeight: 0.18,
    clusterBoost: 0.8,
  },
];

interface NebulaPaletteSpec {
  rgb: string;
  secondaryRgb: string;
  tintHex: string;
}

const NEBULA_PALETTES: readonly NebulaPaletteSpec[] = [
  { rgb: '56, 189, 248', secondaryRgb: '45, 212, 191', tintHex: '#38BDF8' },
  { rgb: '129, 140, 248', secondaryRgb: '192, 132, 252', tintHex: '#818CF8' },
  { rgb: '244, 114, 182', secondaryRgb: '251, 146, 60', tintHex: '#F472B6' },
  { rgb: '52, 211, 153', secondaryRgb: '56, 189, 248', tintHex: '#34D399' },
];

const BIO_SANCTUARY_PALETTES: readonly NebulaPaletteSpec[] = [
  { rgb: '45, 212, 191', secondaryRgb: '52, 211, 153', tintHex: '#2DD4BF' },
  { rgb: '34, 211, 238', secondaryRgb: '45, 212, 191', tintHex: '#22D3EE' },
  { rgb: '52, 211, 153', secondaryRgb: '103, 232, 249', tintHex: '#34D399' },
];

const ANCIENT_RUINS_PREFIXES = [
  'Monolith Array',
  'Precursor Vault',
  'Aether Spire',
  'Relic Obelisk',
  'Crystalline Conduit',
  'Sunken Orrery',
] as const;

const SYSTEM_SYLLABLES_A = [
  'Hel',
  'Kael',
  'Vyr',
  'Sol',
  'Taur',
  'Oph',
  'Cyg',
  'Aet',
  'Nyr',
  'Val',
  'Zeph',
  'Kor',
  'Mer',
  'Thal',
  'Lyr',
  'Rha',
  'Syr',
  'Dor',
  'Cal',
  'Vex',
  'Ar',
  'Eri',
] as const;

const SYSTEM_SYLLABLES_B = [
  'ios',
  'ara',
  'en',
  'on',
  'us',
  'is',
  'or',
  'ia',
  'al',
  'um',
  'ex',
  'an',
  'eth',
  'os',
  'in',
] as const;

const DEEP_SPACE_NAMES = [
  'Drift',
  'Reach',
  'Hollow',
  'Expanse',
  'Veil',
  'Basin',
  'Shoal',
  'Rift',
] as const;

const ROMAN_NUMERALS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;
const MOON_LETTERS = ['a', 'b', 'c', 'd'] as const;

interface GalacticFieldSeeds {
  macroSeed: number;
  warpXSeed: number;
  warpYSeed: number;
  armSeed: number;
  detailSeed: number;
  nebulaSeed: number;
  hueSeed: number;
  bandAngleSeed: number;
}

const galacticSeedCache = new Map<string, GalacticFieldSeeds>();
const START_HEX_PLANE = axialToHexPlane(START_GRID_X, START_GRID_Y);
const START_HX = START_HEX_PLANE.x / SQRT3;
const START_HY = START_HEX_PLANE.y / SQRT3;
const HEX_CENTER_WORLD_SPACING = SECTOR_HEX_APOTHEM * 2;

function getGalacticFieldSeeds(globalSeed: string): GalacticFieldSeeds {
  const existing = galacticSeedCache.get(globalSeed);
  if (existing) return existing;

  const created: GalacticFieldSeeds = {
    macroSeed: hashStringToSeed(`${globalSeed}::COSMIC_MACRO`),
    warpXSeed: hashStringToSeed(`${globalSeed}::SPIRAL_WARP_X`),
    warpYSeed: hashStringToSeed(`${globalSeed}::SPIRAL_WARP_Y`),
    armSeed: hashStringToSeed(`${globalSeed}::SPIRAL_ARM_FIELD`),
    detailSeed: hashStringToSeed(`${globalSeed}::GALAXY_DENSITY`),
    nebulaSeed: hashStringToSeed(`${globalSeed}::NEBULA_FIELD`),
    hueSeed: hashStringToSeed(`${globalSeed}::NEBULA_HUE`),
    bandAngleSeed: hashStringToSeed(`${globalSeed}::MILKY_WAY_ANGLE`),
  };
  galacticSeedCache.set(globalSeed, created);
  return created;
}

function evaluateGalacticDensityAtHexPlane(
  seeds: GalacticFieldSeeds,
  hx: number,
  hy: number,
  starDensity: number,
): {
  density: number;
  macroField: number;
  spiralRidge: number;
  detailDensity: number;
} {
  // Vast cosmic super-structure: alternates between rich galactic expanses and deep intergalactic voids
  const macroField = fbm2D(
    hx * 0.032 + 3.7,
    hy * 0.032 - 5.1,
    seeds.macroSeed,
    3,
  );

  // Domain-warped ridge noise forms sweeping, continuous spiral arms anywhere in the infinite plane
  const warpX =
    (fbm2D(hx * 0.048 + 13.1, hy * 0.048 - 8.4, seeds.warpXSeed, 2) - 0.5) * 14;
  const warpY =
    (fbm2D(hx * 0.048 - 6.9, hy * 0.048 + 17.3, seeds.warpYSeed, 2) - 0.5) * 14;
  const warpedArmRaw = fbm2D(
    (hx + warpX) * 0.082,
    (hy + warpY) * 0.082,
    seeds.armSeed,
    3,
  );
  // Ridge transform peaks cleanly along curved spiral filaments
  const spiralRidge = Math.max(0, 1 - Math.abs(warpedArmRaw * 2 - 1) * 1.35);

  // Mid-scale stellar cluster density
  const detailDensity = fbm2D(hx * 0.155, hy * 0.155, seeds.detailSeed, 3);

  // Gentle local anchor around the starting spawn (16, 16) so the home region begins inside a lively arm
  const dxHome = hx - START_HX;
  const dyHome = hy - START_HY;
  const homeDistSq = dxHome * dxHome + dyHome * dyHome;
  const homeBoost =
    Math.exp(-homeDistSq / (2 * 13 * 13)) * 0.12 * Math.min(1, starDensity);

  // Combine cosmic macro-structure, curved spiral arms, local cluster pockets, and Star Density modifier
  const densityShift = (starDensity - 1.0) * 0.2;
  const rawDensity =
    macroField * 0.44 +
    spiralRidge * 0.28 +
    detailDensity * 0.28 +
    homeBoost +
    densityShift;
  const density = Math.max(0, Math.min(1, rawDensity));

  return {
    density,
    macroField,
    spiralRidge,
    detailDensity,
  };
}

export interface GalacticBackdropSample {
  /** Continuous spatial star density [0..1] matching sector world-gen fields seamlessly across hex walls. */
  density: number;
  /** Local curved spiral-arm filament intensity [0..1]. */
  spiralRidge: number;
  /** Local mid-scale stellar cluster detail [0..1]. */
  detailDensity: number;
  /** Smoothly varying local orientation (radians) of the sweeping Milky Way band. */
  armAngle: number;
  /** Continuous global world X coordinate across the infinite hex lattice. */
  globalCamX: number;
  /** Continuous global world Y coordinate across the infinite hex lattice. */
  globalCamY: number;
}

/**
 * Samples continuous galactic star-density noise and global coordinates at any in-sector
 * camera/ship position so deep starfields and Milky Way bands blend seamlessly across space
 * with zero discontinuity across hexagonal sector warps.
 */
export function sampleGalacticBackdropAtWorldPos(
  globalSeed: string,
  gridX: number,
  gridY: number,
  localWorldX: number,
  localWorldY: number,
  galaxyConfig?: GalaxyConfig,
): GalacticBackdropSample {
  const starDensity = galaxyConfig?.starDensity ?? 1.0;
  const seeds = getGalacticFieldSeeds(globalSeed);

  const hexPos = axialToHexPlane(gridX, gridY);
  const globalCamX = hexPos.x * SECTOR_HEX_RADIUS + localWorldX;
  const globalCamY = hexPos.y * SECTOR_HEX_RADIUS + localWorldY;

  const hx = hexPos.x / SQRT3 + localWorldX / HEX_CENTER_WORLD_SPACING;
  const hy = hexPos.y / SQRT3 + localWorldY / HEX_CENTER_WORLD_SPACING;

  const { density, spiralRidge, detailDensity } =
    evaluateGalacticDensityAtHexPlane(seeds, hx, hy, starDensity);

  // Ultra-low-frequency smooth band sweep angle (no 180-degree flips, gentle multi-sector arcs)
  const baseTilt =
    (((seeds.bandAngleSeed % 1000) / 1000) * 0.72 - 0.36) * Math.PI;
  const angleDrift =
    (fbm2D(hx * 0.016 + 5.2, hy * 0.016 - 3.9, seeds.bandAngleSeed, 2) - 0.5) *
    0.95;
  const armAngle = baseTilt + angleDrift;

  return {
    density,
    spiralRidge,
    detailDensity,
    armAngle,
    globalCamX,
    globalCamY,
  };
}

/**
 * Samples unbounded, continuous multi-octave 2D spatial noise at any integer (gridX, gridY).
 * Flying outward in any direction (positive or negative) naturally transitions across vast
 * intergalactic voids into new spiral arms, dense star clusters, and multi-sector nebula regions.
 */
export function sampleGalacticFields(
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): {
  regionKind: GalacticRegionKind;
  density: number;
  macroField: number;
  nebula: NebulaRegionInfo;
} {
  const starDensity = galaxyConfig?.starDensity ?? 1.0;
  const nebulaCoverage = galaxyConfig?.nebulaCoverage ?? 1.0;
  const seeds = getGalacticFieldSeeds(globalSeed);

  // Convert flat-top axial (q, r) to isotropic Euclidean hex coordinates (neighbor spacing = 1.0)
  const hexPos = axialToHexPlane(gridX, gridY);
  const hx = hexPos.x / SQRT3;
  const hy = hexPos.y / SQRT3;

  const { density, macroField } = evaluateGalacticDensityAtHexPlane(
    seeds,
    hx,
    hy,
    starDensity,
  );

  let regionKind: GalacticRegionKind;
  if (density >= 0.62) {
    regionKind = 'STAR_CLUSTER';
  } else if (density >= 0.45) {
    regionKind = 'GALACTIC_ARM';
  } else {
    regionKind = 'GALACTIC_VOID';
  }

  // Contiguous multi-sector nebula regions scaled deterministically by nebulaCoverage
  const nebField = fbm2D(
    hx * 0.145 + 11.3,
    hy * 0.145 - 7.1,
    seeds.nebulaSeed,
    4,
  );
  const baseNebThreshold = regionKind === 'GALACTIC_VOID' ? 0.61 : 0.545;
  let isNebula = false;
  let rawIntensity = 0;

  if (nebulaCoverage > 0.001) {
    const thresholdOffset =
      nebulaCoverage >= 1.0
        ? -(nebulaCoverage - 1.0) * 0.185
        : (1.0 - nebulaCoverage) * 0.175;
    const nebThreshold = Math.max(
      0.24,
      Math.min(0.84, baseNebThreshold + thresholdOffset),
    );
    isNebula = nebField >= nebThreshold;
    const intensityScale = Math.min(1.25, 0.72 + nebulaCoverage * 0.28);
    rawIntensity = isNebula
      ? Math.min(
          1,
          (0.42 + ((nebField - nebThreshold) / 0.3) * 0.58) * intensityScale,
        )
      : (0.08 + nebField * 0.08) * Math.min(1, nebulaCoverage);
  }

  const hueNoise = fbm2D(
    hx * 0.062 - 4.2,
    hy * 0.062 + 9.4,
    seeds.hueSeed,
    2,
  );
  const paletteIdx = Math.min(
    NEBULA_PALETTES.length - 1,
    Math.floor(hueNoise * NEBULA_PALETTES.length),
  );
  const palette = NEBULA_PALETTES[paletteIdx];

  return {
    regionKind,
    density,
    macroField,
    nebula: {
      isNebula,
      rgb: palette.rgb,
      secondaryRgb: palette.secondaryRgb,
      tintHex: palette.tintHex,
      intensity: rawIntensity,
      cloudSeed: hashStringToSeed(`${globalSeed}::CLOUD::${gridX},${gridY}`),
    },
  };
}

function pickSpectralSpec(
  rng: SeededRng,
  regionKind: GalacticRegionKind,
  allowedClasses?: readonly SpectralClass[],
): SpectralSpec {
  const pool = allowedClasses
    ? SPECTRAL_SPECS.filter((s) => allowedClasses.includes(s.spectralClass))
    : SPECTRAL_SPECS;
  const specs = pool.length > 0 ? pool : SPECTRAL_SPECS;
  const weights = specs.map((s) =>
    regionKind === 'STAR_CLUSTER' ? s.baseWeight * s.clusterBoost : s.baseWeight,
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.range(0, total);
  for (let i = 0; i < specs.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return specs[i];
  }
  return specs[specs.length - 1] ?? SPECTRAL_SPECS[4];
}

function generateSystemName(
  rng: SeededRng,
  kind: SectorKind,
  gridX: number,
  gridY: number,
): string {
  const stem = `${rng.pick(SYSTEM_SYLLABLES_A)}${rng.pick(SYSTEM_SYLLABLES_B)}`;
  if (kind === 'DEEP_SPACE') {
    return `${stem} ${rng.pick(DEEP_SPACE_NAMES)}`;
  }
  const coordHash =
    Math.abs((Math.imul(gridX, 73) ^ Math.imul(gridY, 197)) + 413) % 880;
  const catalogNum = 100 + coordHash + rng.int(1, 19);
  return `${stem}-${catalogNum}`;
}

function buildMultiRings(
  rng: SeededRng,
  category: PlanetCategory,
): PlanetRingBand[] {
  const isIce = category === 'ICE_GIANT';
  const bandCount = rng.int(2, 4);
  const bands: PlanetRingBand[] = [];
  let cursor = rng.range(1.42, 1.56);

  const ringPalette = isIce
    ? ['#BAE6FD', '#E0F2FE', '#93C5FD', '#C7D2FE']
    : ['#E7D3B7', '#FDE68A', '#D6B792', '#CBD5E1'];

  for (let i = 0; i < bandCount; i++) {
    const width = rng.range(0.14, 0.28);
    const gap = rng.range(0.06, 0.14);
    bands.push({
      innerScale: cursor,
      outerScale: cursor + width,
      color: rng.pick(ringPalette),
      opacity: rng.range(0.24, 0.46),
    });
    cursor += width + gap;
  }
  return bands;
}

function buildPhysicalAsteroidClusters(
  beltSeed: number,
  beltId: string,
  innerRadius: number,
  outerRadius: number,
  baseOrbitSpeed: number,
  options?: {
    dense?: boolean;
    palette?: readonly string[];
  },
): PhysicalAsteroidData[] {
  const rng = new SeededRng(beltSeed ^ 0x51f15e);
  const clusterCount = options?.dense ? rng.int(7, 10) : rng.int(5, 8);
  const asteroids: PhysicalAsteroidData[] = [];
  const palette = options?.palette ?? ['#94A3B8', '#A8A29E', '#78716C', '#64748B'];

  let idx = 0;
  for (let c = 0; c < clusterCount; c++) {
    const clusterAngle =
      (c * Math.PI * 2) / clusterCount + rng.range(-0.28, 0.28);
    const pad = Math.min(45, (outerRadius - innerRadius) * 0.25);
    const clusterRadius = rng.range(innerRadius + pad, outerRadius - pad);
    const rocksInCluster = options?.dense ? rng.int(6, 9) : rng.int(5, 8);

    for (let r = 0; r < rocksInCluster; r++) {
      const angularSpread = rng.range(-0.085, 0.085);
      const radialSpread = rng.range(-155, 155);
      const orbitRadius = Math.max(
        innerRadius,
        Math.min(outerRadius, clusterRadius + radialSpread),
      );
      asteroids.push({
        id: `${beltId}-rock-${idx++}`,
        orbitRadius,
        initialAngle: clusterAngle + angularSpread,
        orbitSpeed: baseOrbitSpeed * rng.range(0.92, 1.08),
        radius: rng.range(16, 36),
        initialRotation: rng.range(0, Math.PI * 2),
        rotationSpeed: rng.range(-0.55, 0.55),
        shapeSeed: rng.int(1, 0x7fffffff),
        color: rng.pick(palette),
      });
    }
  }

  return asteroids;
}

interface PlanetAppearance {
  category: PlanetCategory;
  radius: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string | null;
  hasRings: boolean;
  ringBands: PlanetRingBand[];
}

function buildPlanetAppearanceForCategory(
  rng: SeededRng,
  category: PlanetCategory,
): PlanetAppearance {
  switch (category) {
    case 'VOLCANIC':
      return {
        category,
        radius: rng.range(66, 94),
        color: rng.pick(['#57332A', '#4A2B26', '#633728']),
        secondaryColor: rng.pick(['#F97316', '#FB923C', '#F59E0B']),
        atmosphereColor: 'rgba(249, 115, 22, 0.28)',
        hasRings: false,
        ringBands: [],
      };
    case 'SCORCHED':
      return {
        category,
        radius: rng.range(65, 88),
        color: rng.pick(['#78716C', '#8C624A', '#6B5B53']),
        secondaryColor: rng.pick(['#F59E0B', '#D6B196', '#EA580C']),
        atmosphereColor: null,
        hasRings: false,
        ringBands: [],
      };
    case 'ARID':
      return {
        category,
        radius: rng.range(72, 102),
        color: rng.pick(['#C2783B', '#B4693A', '#A16207']),
        secondaryColor: rng.pick(['#E7B882', '#D9A066', '#FCD34D']),
        atmosphereColor: 'rgba(251, 191, 36, 0.2)',
        hasRings: false,
        ringBands: [],
      };
    case 'TERRAN':
      return {
        category,
        radius: rng.range(82, 115),
        color: rng.pick(['#1E40AF', '#1D4ED8', '#0F766E']),
        secondaryColor: rng.pick(['#4ADE80', '#22C55E', '#65A30D']),
        atmosphereColor: 'rgba(125, 211, 252, 0.44)',
        hasRings: false,
        ringBands: [],
      };
    case 'OCEANIC':
      return {
        category,
        radius: rng.range(84, 115),
        color: rng.pick(['#0369A1', '#0284C7', '#0E7490']),
        secondaryColor: rng.pick(['#38BDF8', '#7DD3FC', '#A5F3FC']),
        atmosphereColor: 'rgba(56, 189, 248, 0.48)',
        hasRings: false,
        ringBands: [],
      };
    case 'GAS_GIANT': {
      const hasRings = rng.chance(0.66);
      return {
        category,
        radius: rng.range(150, 210),
        color: rng.pick(['#C67D3B', '#B48A64', '#A86E44', '#9C7A5B']),
        secondaryColor: rng.pick(['#FDE68A', '#E2C6A8', '#FDBA74', '#E5D3B3']),
        atmosphereColor: 'rgba(253, 224, 155, 0.32)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'ICE_GIANT': {
      const hasRings = rng.chance(0.58);
      return {
        category,
        radius: rng.range(130, 175),
        color: rng.pick(['#38BDF8', '#6366F1', '#0EA5E9', '#60A5FA']),
        secondaryColor: rng.pick(['#BAE6FD', '#C7D2FE', '#E0F2FE', '#93C5FD']),
        atmosphereColor: 'rgba(147, 197, 253, 0.36)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'FROZEN':
      return {
        category,
        radius: rng.range(68, 98),
        color: rng.pick(['#94A3B8', '#7DD3FC', '#A5B4FC']),
        secondaryColor: rng.pick(['#E2E8F0', '#F0F9FF', '#E0E7FF']),
        atmosphereColor: 'rgba(224, 242, 254, 0.24)',
        hasRings: false,
        ringBands: [],
      };
  }
}

/**
 * Assigns planet archetype deterministically from orbital distance and stellar luminosity.
 */
function pickPlanetFromOrbitalZone(
  rng: SeededRng,
  orbitRadius: number,
  totalLuminosity: number,
  archetype: SystemArchetype = 'FRONTIER_STANDARD',
): PlanetAppearance {
  if (archetype === 'FORGE_SYSTEM') {
    const category: PlanetCategory = rng.chance(0.56) ? 'VOLCANIC' : 'SCORCHED';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'BELT_CLUSTER') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.46 ? 'SCORCHED' : r < 0.82 ? 'ARID' : 'VOLCANIC';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'SHIP_GRAVEYARD') {
    const category: PlanetCategory = rng.chance(0.55) ? 'FROZEN' : 'SCORCHED';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'RELIC_ANOMALY') {
    const category: PlanetCategory = rng.chance(0.58) ? 'FROZEN' : 'SCORCHED';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'BIO_SANCTUARY') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.36
        ? 'OCEANIC'
        : r < 0.68
          ? 'TERRAN'
          : r < 0.86
            ? 'GAS_GIANT'
            : 'ICE_GIANT';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  const effectiveLum = Math.max(0.14, totalLuminosity);
  const insolation =
    (Math.sqrt(effectiveLum) * 4000) / Math.max(875, orbitRadius);

  let category: PlanetCategory;
  const r = rng.next();
  if (insolation >= 2.25) {
    category = r < 0.56 ? 'VOLCANIC' : 'SCORCHED';
  } else if (insolation >= 1.38) {
    category = r < 0.42 ? 'SCORCHED' : r < 0.85 ? 'ARID' : 'VOLCANIC';
  } else if (insolation >= 0.78) {
    category = r < 0.4 ? 'TERRAN' : r < 0.72 ? 'OCEANIC' : 'ARID';
  } else if (insolation >= 0.42) {
    category = r < 0.58 ? 'GAS_GIANT' : r < 0.88 ? 'ICE_GIANT' : 'ARID';
  } else if (insolation >= 0.24) {
    category = r < 0.44 ? 'ICE_GIANT' : r < 0.72 ? 'GAS_GIANT' : 'FROZEN';
  } else {
    category = r < 0.72 ? 'FROZEN' : 'ICE_GIANT';
  }

  return buildPlanetAppearanceForCategory(rng, category);
}

function buildExoticStar(
  rng: SeededRng,
  key: string,
  name: string,
  forcedKind?: Exclude<StellarObjectKind, 'MAIN_SEQUENCE'>,
): StarData {
  let objectKind: StellarObjectKind;
  if (forcedKind) {
    objectKind = forcedKind;
  } else {
    const roll = rng.next();
    if (roll < 0.42) {
      objectKind = 'WHITE_DWARF';
    } else if (roll < 0.74) {
      objectKind = 'NEUTRON_STAR';
    } else {
      objectKind = 'BLACK_HOLE';
    }
  }

  if (objectKind === 'WHITE_DWARF') {
    return {
      id: `${key}-star-0`,
      name: `${name} WD`,
      objectKind,
      spectralClass: null,
      luminosity: 0.24,
      radius: rng.range(82, 108),
      color: '#BAE6FD',
      coreColor: '#FFFFFF',
      glowColor: 'rgba(186, 230, 253, 0.65)',
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: 1950,
      gravityStrength: 145,
    };
  }

  if (objectKind === 'NEUTRON_STAR') {
    return {
      id: `${key}-star-0`,
      name: `${name} PSR`,
      objectKind,
      spectralClass: null,
      luminosity: 0.16,
      radius: rng.range(46, 62),
      color: '#67E8F9',
      coreColor: '#ECFEFF',
      glowColor: 'rgba(56, 189, 248, 0.72)',
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: 2350,
      gravityStrength: 185,
      beamRotationSpeed:
        rng.range(0.55, 1.15) * (rng.chance(0.5) ? 1 : -1),
      beamInitialAngle: rng.range(0, Math.PI * 2),
    };
  }

  return {
    id: `${key}-star-0`,
    name: `${name} Singularity`,
    objectKind: 'BLACK_HOLE',
    spectralClass: null,
    luminosity: 0.32,
    radius: rng.range(130, 170),
    color: '#F59E0B',
    coreColor: '#02040A',
    glowColor: 'rgba(245, 158, 11, 0.58)',
    orbitRadius: 0,
    orbitSpeed: 0,
    initialAngle: 0,
    gravityRadius: rng.range(3000, 3700),
    gravityStrength: rng.range(220, 285),
  };
}

function rollNaturalTags(
  regionKind: GalacticRegionKind,
  kind: SectorKind,
  stars: StarData[],
  hasBelt: boolean,
  isNebula: boolean,
  pois: DeepSpacePoiData[],
): SystemMetadataTag[] {
  const tags: SystemMetadataTag[] = [];

  if (kind === 'EXOTIC_SYSTEM') {
    tags.push('EXOTIC_REMNANT');
  }
  if (isNebula) {
    tags.push('NEBULA_CLOUD');
  }
  if (kind === 'BINARY_STAR' || kind === 'TRINARY_STAR') {
    tags.push('BINARY_DYNAMICS');
  }
  if (stars.some((s) => s.spectralClass === 'O' || s.spectralClass === 'B')) {
    tags.push('HIGH_LUMINOSITY');
  }
  if (hasBelt) {
    tags.push('MINERAL_BELT');
  }
  if (pois.some((p) => p.kind === 'ROGUE_PLANET')) {
    tags.push('ROGUE_BODY');
  }
  if (regionKind === 'STAR_CLUSTER') {
    tags.push('STAR_CLUSTER');
  } else if (regionKind === 'GALACTIC_VOID') {
    tags.push('GALACTIC_VOID');
  }

  const unique = Array.from(new Set(tags));
  return unique.slice(0, 3);
}

/**
 * Deterministically rolls one cohesive SystemArchetype for a sector.
 * The starter sector (16, 16) is always FRONTIER_STANDARD so Home Outpost onboarding stays consistent.
 * Across a standard galaxy, FRONTIER_STANDARD represents ~50-55% of systems while specialized
 * archetypes (BELT_CLUSTER, SHIP_GRAVEYARD, FORGE_SYSTEM, BIO_SANCTUARY, RELIC_ANOMALY) provide
 * distinct silhouettes, densities, hazards, resources, and moods.
 */
function rollSystemArchetype(
  sectorSeed: number,
  isStarter: boolean,
  regionKind: GalacticRegionKind,
  macroField: number,
  nebula: NebulaRegionInfo,
  config: GalaxyConfig,
): SystemArchetype {
  if (isStarter) return 'FRONTIER_STANDARD';

  const archRng = new SeededRng((sectorSeed ^ 0x41524348) >>> 0);
  const {
    starDensity,
    exoticFrequency,
    lifeRarity,
    nebulaCoverage,
    salvageFrequency,
  } = config;
  const isDeepFringe = macroField < 0.43;

  const starScale = Math.min(1.4, Math.max(0.3, starDensity));
  const frontierWeight = 0.54;
  const beltWeight =
    (regionKind === 'GALACTIC_VOID' ? 0.07 : 0.155) * starScale;
  const graveyardWeight =
    salvageFrequency <= 0.001
      ? 0
      : (regionKind === 'GALACTIC_VOID' ? 0.105 : 0.07) *
        Math.min(1.85, Math.max(0.3, salvageFrequency));
  const forgeWeight =
    (regionKind === 'STAR_CLUSTER'
      ? 0.125
      : regionKind === 'GALACTIC_VOID'
        ? 0.045
        : 0.095) * starScale;
  const bioWeight =
    lifeRarity <= 0.001 || nebulaCoverage <= 0.001
      ? 0
      : (nebula.isNebula ? 0.1 : 0.05) *
        Math.min(1.6, Math.max(0.4, lifeRarity));
  const relicWeight =
    exoticFrequency <= 0.001
      ? 0
      : (regionKind === 'GALACTIC_VOID' || isDeepFringe ? 0.085 : 0.055) *
        Math.min(1.75, Math.max(0.35, exoticFrequency));

  const entries: Array<{ archetype: SystemArchetype; weight: number }> = [
    { archetype: 'FRONTIER_STANDARD', weight: frontierWeight },
    { archetype: 'BELT_CLUSTER', weight: beltWeight },
    { archetype: 'SHIP_GRAVEYARD', weight: graveyardWeight },
    { archetype: 'FORGE_SYSTEM', weight: forgeWeight },
    { archetype: 'BIO_SANCTUARY', weight: bioWeight },
    { archetype: 'RELIC_ANOMALY', weight: relicWeight },
  ];

  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let roll = archRng.range(0, total);
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry.archetype;
  }
  return 'FRONTIER_STANDARD';
}

function buildBioSpawnEntry(
  bioRng: SeededRng,
  key: string,
  species: BioSpeciesKind,
  warmStars: StarData[],
  primaryBelt: AsteroidBeltData | undefined,
  archetype: SystemArchetype,
): SectorBioSpawn | null {
  const spawnSeed = bioRng.int(1, 0x7fffffff);

  if (species === 'VOID_LEVIATHAN') {
    return {
      id: `${key}-bio-leviathan`,
      species: 'VOID_LEVIATHAN',
      seed: spawnSeed,
      count: archetype === 'BIO_SANCTUARY' ? bioRng.int(1, 2) : bioRng.int(1, 2),
    };
  }

  if (species === 'CORONA_MANTA') {
    if (warmStars.length === 0) return null;
    const hostStar = bioRng.pick(warmStars);
    return {
      id: `${key}-bio-manta`,
      species: 'CORONA_MANTA',
      seed: spawnSeed,
      count: archetype === 'BIO_SANCTUARY' ? bioRng.int(3, 5) : bioRng.int(2, 4),
      hostStarId: hostStar.id,
    };
  }

  if (species === 'ASTEROID_SWARMER') {
    if (!primaryBelt || primaryBelt.asteroids.length < 2) return null;
    const nestCount = bioRng.int(1, 2);
    const chosenIds: string[] = [];
    const totalRocks = primaryBelt.asteroids.length;
    const firstIdx = bioRng.int(0, totalRocks - 1);
    const indices =
      nestCount === 1
        ? [firstIdx]
        : [firstIdx, (firstIdx + Math.floor(totalRocks / 2)) % totalRocks];

    for (const idx of indices) {
      const rock = primaryBelt.asteroids[idx];
      rock.radius = Math.max(rock.radius, 34);
      rock.isBioNest = true;
      chosenIds.push(rock.id);
    }

    return {
      id: `${key}-bio-swarmer`,
      species: 'ASTEROID_SWARMER',
      seed: spawnSeed,
      count: nestCount,
      hostBeltId: primaryBelt.id,
      hostAsteroidIds: chosenIds,
    };
  }

  return {
    id: `${key}-bio-jelly`,
    species: 'AETHER_JELLY',
    seed: spawnSeed,
    count: archetype === 'BIO_SANCTUARY' ? bioRng.int(3, 5) : bioRng.int(2, 5),
  };
}

/**
 * Deterministic biome-weighted rare spaceborne life generator (~15-20% of sectors overall,
 * plus guaranteed multi-species spawns in BIO_SANCTUARY sectors).
 */
function rollBiomeSpaceborneLife(
  sectorSeed: number,
  key: string,
  kind: SectorKind,
  archetype: SystemArchetype,
  stars: StarData[],
  asteroidBelts: AsteroidBeltData[],
  nebula: NebulaRegionInfo,
  lifeRarity: number,
): SectorBioSpawn[] {
  if (lifeRarity <= 0.001) return [];

  const warmStars = stars.filter(
    (s) =>
      s.objectKind === 'MAIN_SEQUENCE' &&
      (s.spectralClass === 'F' ||
        s.spectralClass === 'G' ||
        s.spectralClass === 'K'),
  );
  const primaryBelt = asteroidBelts[0];
  const bioRng = new SeededRng((sectorSeed ^ 0x42494f37) >>> 0);

  // BIO_SANCTUARY: guaranteed multi-species ecology spawns (2-3 distinct species)
  if (archetype === 'BIO_SANCTUARY') {
    const spawns: SectorBioSpawn[] = [];
    const leviathan = buildBioSpawnEntry(
      bioRng,
      key,
      'VOID_LEVIATHAN',
      warmStars,
      primaryBelt,
      archetype,
    );
    if (leviathan) spawns.push(leviathan);

    const secondaryPool: BioSpeciesKind[] = [];
    if (warmStars.length > 0) secondaryPool.push('CORONA_MANTA');
    if (primaryBelt && primaryBelt.asteroids.length >= 2) {
      secondaryPool.push('ASTEROID_SWARMER');
    }
    secondaryPool.push('AETHER_JELLY');

    // Shuffle secondary pool deterministically and spawn 1-2 additional species
    for (let i = secondaryPool.length - 1; i > 0; i--) {
      const j = bioRng.int(0, i);
      const tmp = secondaryPool[i];
      secondaryPool[i] = secondaryPool[j];
      secondaryPool[j] = tmp;
    }

    const extraCount =
      secondaryPool.length >= 2 && bioRng.chance(0.55) ? 2 : 1;
    for (let i = 0; i < Math.min(extraCount, secondaryPool.length); i++) {
      const entry = buildBioSpawnEntry(
        bioRng,
        key,
        secondaryPool[i],
        warmStars,
        primaryBelt,
        archetype,
      );
      if (entry) spawns.push(entry);
    }

    return spawns;
  }

  const eligible: Array<{ species: BioSpeciesKind; chance: number }> = [];

  if (nebula.isNebula) {
    eligible.push({ species: 'VOID_LEVIATHAN', chance: 0.14 });
  }
  if (warmStars.length > 0) {
    eligible.push({ species: 'CORONA_MANTA', chance: 0.11 });
  }
  if (primaryBelt && primaryBelt.asteroids.length >= 2) {
    eligible.push({ species: 'ASTEROID_SWARMER', chance: 0.14 });
  }

  const isStarlessVoid = kind === 'DEEP_SPACE' && stars.length === 0;
  const isExoticRemnant = kind === 'EXOTIC_SYSTEM';
  if (isStarlessVoid || isExoticRemnant) {
    eligible.push({ species: 'AETHER_JELLY', chance: 0.12 });
  }

  if (eligible.length === 0) return [];

  const candidate = bioRng.pick(eligible);
  const effectiveChance = Math.min(0.95, candidate.chance * lifeRarity);
  if (bioRng.next() >= effectiveChance) {
    return [];
  }

  const entry = buildBioSpawnEntry(
    bioRng,
    key,
    candidate.species,
    warmStars,
    primaryBelt,
    archetype,
  );
  return entry ? [entry] : [];
}

/**
 * Deterministic generator for Rare Cosmic Phenomena (~5% base chance per eligible sector at phenomenaRarity = 1.0,
 * plus archetype overrides for RELIC_ANOMALY and FORGE_SYSTEM).
 */
function rollCosmicPhenomena(
  sectorSeed: number,
  key: string,
  sectorName: string,
  kind: SectorKind,
  archetype: SystemArchetype,
  regionKind: GalacticRegionKind,
  stars: StarData[],
  nebula: NebulaRegionInfo,
  phenomenaRarity: number,
): SectorPhenomenonData[] {
  if (phenomenaRarity <= 0.001) return [];

  const eligible: Array<{ kind: CosmicPhenomenonKind; chance: number }> = [];
  const primaryStar = stars[0];

  const isYoungMassiveStar =
    primaryStar !== undefined &&
    primaryStar.objectKind === 'MAIN_SEQUENCE' &&
    (primaryStar.spectralClass === 'O' ||
      primaryStar.spectralClass === 'B' ||
      primaryStar.spectralClass === 'A');

  if (isYoungMassiveStar) {
    eligible.push({
      kind: 'PROTO_PLANETARY_DISK',
      chance: archetype === 'FORGE_SYSTEM' ? 0.24 : 0.055,
    });
  }

  const isNeutronExotic =
    kind === 'EXOTIC_SYSTEM' && primaryStar?.objectKind === 'NEUTRON_STAR';
  if (isNeutronExotic) {
    eligible.push({
      kind: 'MAGNETAR',
      chance: archetype === 'RELIC_ANOMALY' ? 1.0 : 0.09,
    });
  }

  const isVoidOrRemnant =
    kind === 'DEEP_SPACE' ||
    kind === 'EXOTIC_SYSTEM' ||
    regionKind === 'GALACTIC_VOID';
  if (isVoidOrRemnant) {
    eligible.push({
      kind: 'SUPERNOVA_REMNANT',
      chance: archetype === 'RELIC_ANOMALY' ? 0.42 : 0.05,
    });
  }

  // Only dense, volatile nebula cores (intensity >= 0.72) or non-neutron exotic remnants can host Ion Storms
  const isDenseNebulaCoreOrRemnant =
    (nebula.isNebula && nebula.intensity >= 0.72) || kind === 'EXOTIC_SYSTEM';
  if (isDenseNebulaCoreOrRemnant && !isNeutronExotic) {
    eligible.push({
      kind: 'ION_STORM',
      chance:
        archetype === 'RELIC_ANOMALY'
          ? 0.36
          : archetype === 'BIO_SANCTUARY'
            ? 0.02
            : 0.05,
    });
  }

  if (eligible.length === 0) return [];

  const rng = new SeededRng((sectorSeed ^ 0x5048454e) >>> 0);
  // Guarantee Magnetar phenomenon for Neutron Star RELIC_ANOMALY systems
  const candidate =
    archetype === 'RELIC_ANOMALY' && isNeutronExotic
      ? { kind: 'MAGNETAR' as const, chance: 1.0 }
      : rng.pick(eligible);
  const effectiveChance =
    candidate.chance >= 0.999
      ? 1.0
      : Math.min(0.8, candidate.chance * phenomenaRarity);
  if (rng.next() >= effectiveChance) {
    return [];
  }

  const phenSeed = rng.int(1, 0x7fffffff);

  if (candidate.kind === 'SUPERNOVA_REMNANT') {
    const angle = rng.range(0, Math.PI * 2);
    const dist =
      stars.length === 0 ? rng.range(1350, 5200) : rng.range(4200, 6500);
    const outerRadius = rng.range(1550, 2150);
    return [
      {
        id: `${key}-phen-snr`,
        kind: 'SUPERNOVA_REMNANT',
        name: `${sectorName} Remnant`,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        innerRadius: rng.range(28, 40),
        outerRadius,
        scanRadius: outerRadius + 780,
        seed: phenSeed,
        primaryColor: '#38BDF8',
        secondaryColor: '#E879F9',
        accentColor: '#F59E0B',
        pulsePeriod: rng.range(5.2, 7.6),
        pulsePhase: rng.range(0, Math.PI * 2),
        maxPulseRadius: outerRadius * 1.15,
      },
    ];
  }

  if (candidate.kind === 'MAGNETAR' && primaryStar) {
    return [
      {
        id: `${key}-phen-magnetar`,
        kind: 'MAGNETAR',
        name: `${sectorName} Magnetar`,
        x: 0,
        y: 0,
        innerRadius: primaryStar.radius,
        outerRadius: 520,
        scanRadius: 2300,
        seed: phenSeed,
        hostStarId: primaryStar.id,
        primaryColor: '#C084FC',
        secondaryColor: '#38BDF8',
        accentColor: '#F472B6',
        pulsePeriod: rng.range(7.2, 9.8),
        pulsePhase: rng.range(0, 1),
        maxPulseRadius: 9600,
      },
    ];
  }

  if (candidate.kind === 'ION_STORM') {
    const angle = rng.range(0, Math.PI * 2);
    const dist =
      stars.length === 0 ? rng.range(1600, 5600) : rng.range(3100, 6400);
    const outerRadius = rng.range(1050, 1480);
    return [
      {
        id: `${key}-phen-ionstorm`,
        kind: 'ION_STORM',
        name: `${sectorName} Ion Storm`,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        innerRadius: rng.range(210, 320),
        outerRadius,
        scanRadius: outerRadius + 820,
        seed: phenSeed,
        primaryColor: '#A855F7',
        secondaryColor: '#38BDF8',
        accentColor: '#F59E0B',
        pulsePeriod: rng.range(7.8, 10.6),
        pulsePhase: rng.range(0, 1),
        maxPulseRadius: rng.range(6800, 8600),
      },
    ];
  }

  // PROTO_PLANETARY_DISK around young O/B/A star
  const hostStar = primaryStar;
  const innerRadius = Math.max(540, (hostStar?.radius ?? 280) * 2.05);
  const outerRadius = rng.range(2350, 3350);
  return [
    {
      id: `${key}-phen-protodisk`,
      kind: 'PROTO_PLANETARY_DISK',
      name: `${sectorName} Accretion Disk`,
      x: 0,
      y: 0,
      innerRadius,
      outerRadius,
      scanRadius: outerRadius + 680,
      seed: phenSeed,
      hostStarId: hostStar?.id,
      primaryColor: '#F59E0B',
      secondaryColor: '#38BDF8',
      accentColor: '#FDE68A',
      pulsePeriod: rng.range(18, 28),
      pulsePhase: rng.range(0, Math.PI * 2),
      maxPulseRadius: outerRadius,
      planetesimalCount: rng.int(30, 46),
    },
  ];
}

/**
 * Deterministic generator for periodic Eccentric Comets (~8% base chance per star system, scaled by phenomenaRarity).
 * Sweeps along an elongated Keplerian ellipse from close perihelion out toward the 14,000 u hex perimeter
 * while staying safely inside the ~12,124 u flat-top hex apothem.
 */
function rollEccentricComets(
  sectorSeed: number,
  key: string,
  sectorName: string,
  kind: SectorKind,
  stars: StarData[],
  phenomenaRarity: number,
): EccentricCometData[] {
  if (phenomenaRarity <= 0.001 || kind === 'DEEP_SPACE' || stars.length === 0) {
    return [];
  }

  const rng = new SeededRng((sectorSeed ^ 0x434f4d54) >>> 0);
  const effectiveChance = Math.min(0.65, 0.08 * phenomenaRarity);
  if (rng.next() >= effectiveChance) return [];

  const primaryRadius = stars[0]?.radius ?? 220;
  const eccentricity = rng.range(0.64, 0.75);
  const maxSafeSemiMajor = 10750 / (1 + eccentricity);
  const minSafeSemiMajor = Math.max(1220, primaryRadius * 3.3) / (1 - eccentricity);
  const lowA = Math.min(maxSafeSemiMajor - 250, Math.max(5200, minSafeSemiMajor));
  const highA = Math.max(lowA + 150, Math.min(6350, maxSafeSemiMajor));
  const semiMajorAxis = rng.range(lowA, highA);

  const codeLetter = String.fromCharCode(65 + rng.int(0, 25));
  const codeNum = rng.int(11, 98);
  const ionPalette = ['#38BDF8', '#7DD3FC', '#67E8F9', '#60A5FA'];
  const dustPalette = ['#E0F2FE', '#FDE68A', '#F8FAFC', '#FED7AA'];

  return [
    {
      id: `${key}-comet-0`,
      name: `Comet ${sectorName.split('-')[0]} ${codeLetter}${codeNum}`,
      seed: rng.int(1, 0x7fffffff),
      semiMajorAxis,
      eccentricity,
      periapsisAngle: rng.range(0, Math.PI * 2),
      orbitalPeriod: rng.range(76, 114),
      initialMeanAnomaly: rng.range(0, Math.PI * 2),
      orbitDirection: rng.chance(0.55) ? 1 : -1,
      nucleusRadius: rng.range(16, 23),
      ionColor: rng.pick(ionPalette),
      dustColor: rng.pick(dustPalette),
    },
  ];
}

/**
 * Pure deterministic sector generator (called lazily on demand).
 */
export function generateSector(
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): SectorData {
  const effectiveConfig = galaxyConfig ?? createDefaultGalaxyConfig(globalSeed);
  const seed = deriveSectorSeed(globalSeed, gridX, gridY);
  const rng = new SeededRng(seed);
  const key = sectorKey(gridX, gridY);
  const isStarter = gridX === START_GRID_X && gridY === START_GRID_Y;

  const { regionKind, macroField, nebula: sampledNebula } = sampleGalacticFields(
    globalSeed,
    gridX,
    gridY,
    effectiveConfig,
  );

  // Deterministically roll one cohesive SystemArchetype that coordinates layout, density, hazards, and mood
  const archetype = rollSystemArchetype(
    seed,
    isStarter,
    regionKind,
    macroField,
    sampledNebula,
    effectiveConfig,
  );

  const nebula: NebulaRegionInfo = { ...sampledNebula };
  if (archetype === 'BIO_SANCTUARY') {
    const bioPaletteRng = new SeededRng((seed ^ 0x42494f50) >>> 0);
    const bioPalette = bioPaletteRng.pick(BIO_SANCTUARY_PALETTES);
    nebula.isNebula = true;
    nebula.rgb = bioPalette.rgb;
    nebula.secondaryRgb = bioPalette.secondaryRgb;
    nebula.tintHex = bioPalette.tintHex;
    nebula.intensity = Math.max(
      0.76,
      Math.min(0.96, 0.78 + bioPaletteRng.range(0, 0.18)),
    );
  } else if (archetype === 'BELT_CLUSTER' && !nebula.isNebula) {
    nebula.rgb = '217, 119, 6';
    nebula.secondaryRgb = '245, 158, 11';
    nebula.tintHex = '#F59E0B';
    nebula.intensity = Math.max(nebula.intensity, 0.24);
  } else if (archetype === 'RELIC_ANOMALY' && nebula.isNebula) {
    nebula.rgb = '139, 92, 246';
    nebula.secondaryRgb = '56, 189, 248';
    nebula.tintHex = '#A78BFA';
  }

  // Outer galactic fringes & deep intergalactic voids yield higher exotic remnant rates anywhere in space
  const isDeepFringe = macroField < 0.43;

  let kind: SectorKind;
  if (archetype === 'FRONTIER_STANDARD') {
    let baseSingle = 0.53;
    let baseMulti = 0.11;
    let baseExotic = 0.03;

    if (regionKind === 'STAR_CLUSTER') {
      baseSingle = 0.59;
      baseMulti = 0.2;
      baseExotic = isDeepFringe ? 0.05 : 0.025;
    } else if (regionKind === 'GALACTIC_VOID') {
      baseSingle = 0.22;
      baseMulti = 0.04;
      baseExotic = isDeepFringe ? 0.2 : 0.14;
    } else if (isDeepFringe) {
      baseExotic = 0.095;
    }

    // Apply Star Density and Exotic Remnants multipliers deterministically (exact identity at 1.0)
    const { starDensity, exoticFrequency } = effectiveConfig;
    let singleChance = baseSingle * starDensity;
    let multiChance =
      exoticFrequency <= 0.001
        ? 0
        : baseMulti * starDensity * exoticFrequency;
    let exoticChance =
      exoticFrequency <= 0.001 ? 0 : baseExotic * exoticFrequency;

    const totalSystemChance = singleChance + multiChance + exoticChance;
    const maxSystemCap = 0.96;
    if (totalSystemChance > maxSystemCap) {
      const norm = maxSystemCap / totalSystemChance;
      singleChance *= norm;
      multiChance *= norm;
      exoticChance *= norm;
    }

    const kindRoll = rng.next();
    if (kindRoll < singleChance) {
      kind = 'SINGLE_STAR';
    } else if (kindRoll < singleChance + multiChance) {
      // Slightly higher trinary share when exoticFrequency is boosted (exact 0.72 binary at 1.0)
      const binaryShare = Math.max(
        0.56,
        Math.min(0.82, 0.72 - (exoticFrequency - 1.0) * 0.08),
      );
      kind = rng.chance(binaryShare) ? 'BINARY_STAR' : 'TRINARY_STAR';
    } else if (kindRoll < singleChance + multiChance + exoticChance) {
      kind = 'EXOTIC_SYSTEM';
    } else {
      kind = isStarter ? 'SINGLE_STAR' : 'DEEP_SPACE';
    }
  } else if (archetype === 'BELT_CLUSTER') {
    kind =
      effectiveConfig.exoticFrequency > 0.001 && rng.chance(0.18)
        ? 'BINARY_STAR'
        : 'SINGLE_STAR';
  } else if (archetype === 'SHIP_GRAVEYARD') {
    const r = rng.next();
    kind =
      r < 0.48
        ? 'DEEP_SPACE'
        : r < 0.86 || effectiveConfig.exoticFrequency <= 0.001
          ? 'SINGLE_STAR'
          : 'EXOTIC_SYSTEM';
  } else if (archetype === 'FORGE_SYSTEM') {
    kind =
      effectiveConfig.exoticFrequency > 0.001 && rng.chance(0.55)
        ? 'BINARY_STAR'
        : 'SINGLE_STAR';
  } else if (archetype === 'BIO_SANCTUARY') {
    kind = rng.chance(0.65) ? 'SINGLE_STAR' : 'DEEP_SPACE';
  } else {
    // RELIC_ANOMALY: always anchored by a Magnetar / Black Hole / White Dwarf exotic remnant
    kind = 'EXOTIC_SYSTEM';
  }

  const name = generateSystemName(rng, kind, gridX, gridY);
  const stars: StarData[] = [];
  const planets: PlanetData[] = [];
  const asteroidBelts: AsteroidBeltData[] = [];
  const pois: DeepSpacePoiData[] = [];

  if (kind === 'SINGLE_STAR') {
    const allowedClasses: readonly SpectralClass[] | undefined =
      archetype === 'FORGE_SYSTEM'
        ? ['O', 'B']
        : archetype === 'SHIP_GRAVEYARD'
          ? ['K', 'M']
          : archetype === 'BIO_SANCTUARY'
            ? ['F', 'G', 'K']
            : archetype === 'BELT_CLUSTER'
              ? ['A', 'F', 'G', 'K', 'M']
              : undefined;
    const spec = pickSpectralSpec(rng, regionKind, allowedClasses);
    const radius = rng.range(spec.minRadius, spec.maxRadius);
    stars.push({
      id: `${key}-star-0`,
      name: `${name} Primary`,
      objectKind: 'MAIN_SEQUENCE',
      spectralClass: spec.spectralClass,
      luminosity: spec.luminosity,
      radius,
      color: spec.color,
      coreColor: spec.coreColor,
      glowColor: spec.glowColor,
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: radius * 8.5,
      gravityStrength: 135 * spec.gravityScale,
    });
  } else if (kind === 'BINARY_STAR') {
    const isForge = archetype === 'FORGE_SYSTEM';
    const baseAngle = rng.range(0, Math.PI * 2);
    const sharedSpeed =
      (isForge ? rng.range(0.068, 0.112) : rng.range(0.044, 0.078)) *
      (rng.chance(0.5) ? 1 : -1);
    const sepGap = isForge ? rng.range(180, 310) : rng.range(420, 680);
    const binaryEntries: Array<{
      spec: SpectralSpec;
      scale: number;
      radius: number;
    }> = [];
    for (let i = 0; i < 2; i++) {
      const allowedClasses: readonly SpectralClass[] | undefined = isForge
        ? i === 0
          ? ['O', 'B']
          : ['O', 'B', 'A', 'F']
        : archetype === 'BELT_CLUSTER'
          ? ['F', 'G', 'K', 'M']
          : undefined;
      const spec = pickSpectralSpec(rng, regionKind, allowedClasses);
      const scale = i === 0 ? (isForge ? 0.84 : 0.9) : rng.range(0.64, 0.8);
      const radius = rng.range(spec.minRadius, spec.maxRadius) * scale;
      binaryEntries.push({ spec, scale, radius });
    }
    const sep = binaryEntries[0].radius + binaryEntries[1].radius + sepGap;
    for (let i = 0; i < 2; i++) {
      const { spec, scale, radius } = binaryEntries[i];
      stars.push({
        id: `${key}-star-${i}`,
        name: `${name} ${i === 0 ? 'A' : 'B'}`,
        objectKind: 'MAIN_SEQUENCE',
        spectralClass: spec.spectralClass,
        luminosity: spec.luminosity * scale,
        radius,
        color: spec.color,
        coreColor: spec.coreColor,
        glowColor: spec.glowColor,
        orbitRadius: i === 0 ? sep * 0.44 : sep * 0.56,
        orbitSpeed: sharedSpeed,
        initialAngle: baseAngle + i * Math.PI,
        gravityRadius: radius * 6.5,
        gravityStrength: 110 * spec.gravityScale,
      });
    }
  } else if (kind === 'TRINARY_STAR') {
    const baseAngle = rng.range(0, Math.PI * 2);
    const sharedSpeed = rng.range(0.038, 0.068) * (rng.chance(0.5) ? 1 : -1);
    const trinaryEntries: Array<{
      spec: SpectralSpec;
      scale: number;
      radius: number;
    }> = [];
    let maxR = 0;
    for (let i = 0; i < 3; i++) {
      const spec = pickSpectralSpec(rng, regionKind);
      const scale = i === 0 ? 0.84 : rng.range(0.56, 0.74);
      const radius = rng.range(spec.minRadius, spec.maxRadius) * scale;
      if (radius > maxR) maxR = radius;
      trinaryEntries.push({ spec, scale, radius });
    }
    const sep = Math.max(rng.range(760, 1080), maxR * 2.25);
    for (let i = 0; i < 3; i++) {
      const { spec, scale, radius } = trinaryEntries[i];
      stars.push({
        id: `${key}-star-${i}`,
        name: `${name} ${['A', 'B', 'C'][i]}`,
        objectKind: 'MAIN_SEQUENCE',
        spectralClass: spec.spectralClass,
        luminosity: spec.luminosity * scale,
        radius,
        color: spec.color,
        coreColor: spec.coreColor,
        glowColor: spec.glowColor,
        orbitRadius: sep * rng.range(0.86, 1.08),
        orbitSpeed: sharedSpeed,
        initialAngle: baseAngle + (i * Math.PI * 2) / 3,
        gravityRadius: radius * 6.2,
        gravityStrength: 95 * spec.gravityScale,
      });
    }
  } else if (kind === 'EXOTIC_SYSTEM') {
    const forcedExotic: Exclude<StellarObjectKind, 'MAIN_SEQUENCE'> | undefined =
      archetype === 'SHIP_GRAVEYARD'
        ? 'WHITE_DWARF'
        : archetype === 'RELIC_ANOMALY'
          ? rng.next() < 0.36
            ? 'NEUTRON_STAR'
            : rng.next() < 0.54
              ? 'BLACK_HOLE'
              : 'WHITE_DWARF'
          : undefined;
    stars.push(buildExoticStar(rng, key, name, forcedExotic));
  }

  if (kind !== 'DEEP_SPACE') {
    const totalLuminosity = stars.reduce((sum, s) => sum + s.luminosity, 0);
    const isExotic = kind === 'EXOTIC_SYSTEM';
    const isBlackHole = stars[0]?.objectKind === 'BLACK_HOLE';

    let basePlanetCount: number;
    if (archetype === 'BELT_CLUSTER') {
      const r = rng.next();
      basePlanetCount = r < 0.45 ? 0 : r < 0.85 ? 1 : 2;
    } else if (archetype === 'SHIP_GRAVEYARD') {
      basePlanetCount = rng.chance(0.6) ? 0 : 1;
    } else if (archetype === 'FORGE_SYSTEM') {
      basePlanetCount = rng.int(2, 5);
    } else if (archetype === 'BIO_SANCTUARY') {
      basePlanetCount = rng.int(1, 4);
    } else if (archetype === 'RELIC_ANOMALY') {
      basePlanetCount = rng.int(0, 2);
    } else {
      basePlanetCount = isExotic
        ? rng.int(0, 3)
        : regionKind === 'STAR_CLUSTER'
          ? rng.int(3, 7)
          : rng.int(1, 7);
    }

    const { planetAbundance } = effectiveConfig;
    const allowZeroPlanets =
      isExotic ||
      archetype === 'BELT_CLUSTER' ||
      archetype === 'SHIP_GRAVEYARD' ||
      archetype === 'RELIC_ANOMALY' ||
      planetAbundance < 0.55;
    let planetCount =
      Math.abs(planetAbundance - 1.0) < 0.005
        ? basePlanetCount
        : Math.max(
            allowZeroPlanets ? 0 : 1,
            Math.min(12, Math.round(basePlanetCount * planetAbundance)),
          );
    if (isStarter) {
      planetCount = Math.max(2, planetCount);
    }

    // Compute outer thermal corona footprint so inner orbits & belts clear monumental stars
    const maxStellarCoronaClearance = stars.reduce(
      (max, s) =>
        Math.max(
          max,
          s.orbitRadius +
            s.radius * (s.objectKind === 'BLACK_HOLE' ? 4.5 : 2.95),
        ),
      0,
    );

    const baseInnerStart = isBlackHole
      ? 3875
      : archetype === 'FORGE_SYSTEM'
        ? kind === 'BINARY_STAR'
          ? 2450
          : 2150
        : kind === 'SINGLE_STAR' || isExotic
          ? 2150
          : 2950;
    const innerStart = Math.max(
      baseInnerStart,
      Math.round(maxStellarCoronaClearance + 420),
    );
    const outerLimit = archetype === 'FORGE_SYSTEM' ? 9600 : 10900;
    const availableSpan = Math.max(1600, outerLimit - innerStart);
    const step = availableSpan / Math.max(planetCount, 1);

    for (let i = 0; i < planetCount; i++) {
      const jitter = rng.range(-step * 0.14, step * 0.14);
      const orbitRadius = Math.max(
        innerStart,
        Math.min(outerLimit, innerStart + step * (i + 0.5) + jitter),
      );
      const appearance = pickPlanetFromOrbitalZone(
        rng,
        orbitRadius,
        totalLuminosity,
        archetype,
      );
      const orbitDirection = rng.chance(0.92) ? 1 : -1;
      const orbitSpeed =
        orbitDirection *
        (18 / Math.pow(orbitRadius, 0.88)) *
        rng.range(0.85, 1.18);
      const initialAngle = rng.range(0, Math.PI * 2);

      const isGiant =
        appearance.category === 'GAS_GIANT' ||
        appearance.category === 'ICE_GIANT';
      const maxMoons = isGiant
        ? 3
        : appearance.category === 'TERRAN' || appearance.category === 'OCEANIC'
          ? 2
          : 1;
      const moonChance = isGiant ? 0.82 : 0.48;
      const moonCount = rng.chance(moonChance) ? rng.int(1, maxMoons) : 0;
      const moons: MoonData[] = [];

      const outerRingScale =
        appearance.ringBands.length > 0
          ? appearance.ringBands[appearance.ringBands.length - 1].outerScale
          : 1.5;

      const planetOrdinal = ROMAN_NUMERALS[i] ?? String(i + 1);
      let farthestMoonOrbit = 0;
      for (let m = 0; m < moonCount; m++) {
        const moonOrbit =
          appearance.radius * Math.max(1.88, outerRingScale + 0.45) +
          m * rng.range(92, 134) +
          rng.range(38, 64);
        farthestMoonOrbit = Math.max(farthestMoonOrbit, moonOrbit);
        moons.push({
          id: `${key}-p${i}-m${m}`,
          name: `${name} ${planetOrdinal}${MOON_LETTERS[m]}`,
          radius: rng.range(22, 38),
          orbitRadius: moonOrbit,
          orbitSpeed:
            ((rng.chance(0.85) ? 1 : -1) * rng.range(0.22, 0.48)) / (m + 1),
          initialAngle: rng.range(0, Math.PI * 2),
          color: rng.pick(['#CBD5E1', '#94A3B8', '#D6D3D1', '#BAE6FD']),
        });
      }

      const outerRingRadius =
        appearance.hasRings && appearance.ringBands.length > 0
          ? appearance.radius * outerRingScale
          : appearance.radius;
      const gravitySphereRadius = Math.max(
        appearance.radius * 4.5,
        outerRingRadius + 320,
        farthestMoonOrbit + 190,
        420,
      );

      planets.push({
        id: `${key}-planet-${i}`,
        name: `${name} ${planetOrdinal}`,
        seed: hashStringToSeed(`${globalSeed}::PLANET::${key}::${i}`),
        category: appearance.category,
        radius: appearance.radius,
        gravitySphereRadius,
        orbitRadius,
        orbitSpeed,
        initialAngle,
        color: appearance.color,
        secondaryColor: appearance.secondaryColor,
        atmosphereColor: appearance.atmosphereColor,
        hasRings: appearance.hasRings,
        ringBands: appearance.ringBands,
        ringTilt: rng.range(-0.42, 0.42),
        moons,
      });
    }

    if (archetype === 'BELT_CLUSTER') {
      // 2-3 dense, overlapping asteroid belts forming an industrial prospector ring complex
      const beltCount = rng.chance(0.55) ? 3 : 2;
      const amberRockPalette = ['#B49A7A', '#A89074', '#948470', '#78716C'];
      let prevOuter = 0;

      for (let b = 0; b < beltCount; b++) {
        const halfWidth = rng.range(520, 760);
        let innerR: number;
        let outerR: number;
        if (b === 0) {
          const minBeltCenter = Math.max(
            3250,
            maxStellarCoronaClearance + halfWidth + 460,
          );
          const center = rng.range(minBeltCenter, Math.max(minBeltCenter + 900, 4400));
          innerR = center - halfWidth;
          outerR = center + halfWidth;
        } else {
          // Overlap adjacent belt bands by 180-460 u for dense interlocking ring geometry
          const overlap = rng.range(180, 460);
          innerR = Math.max(
            maxStellarCoronaClearance + 420,
            prevOuter - overlap,
          );
          outerR = Math.min(10400, innerR + halfWidth * 2);
        }
        prevOuter = outerR;

        const beltId = `${key}-belt-${b}`;
        const beltSeed = rng.int(1, 0x7fffffff);
        const beltOrbitSpeed =
          rng.range(0.007, 0.017) * (b % 2 === 1 && rng.chance(0.35) ? -1 : 1);

        asteroidBelts.push({
          id: beltId,
          innerRadius: innerR,
          outerRadius: outerR,
          orbitSpeed: beltOrbitSpeed,
          rockCount: rng.int(210, 310),
          seed: beltSeed,
          color: rng.pick(['#B49A7A', '#A89074', '#C2A878']),
          asteroids: buildPhysicalAsteroidClusters(
            beltSeed,
            beltId,
            innerR,
            outerR,
            beltOrbitSpeed,
            { dense: true, palette: amberRockPalette },
          ),
        });
      }
    } else {
      const beltChance =
        archetype === 'BIO_SANCTUARY'
          ? 0.72
          : archetype === 'SHIP_GRAVEYARD'
            ? 0.25
            : archetype === 'FORGE_SYSTEM'
              ? 0.38
              : archetype === 'RELIC_ANOMALY'
                ? 0.35
                : isExotic
                  ? 0.45
                  : planetCount >= 3
                    ? 0.65
                    : 0.35;
      if (rng.chance(beltChance)) {
        const beltHalfWidth = rng.range(300, 525);
        const minBeltCenter = Math.max(
          isBlackHole ? 5250 : 3450,
          maxStellarCoronaClearance + beltHalfWidth + 460,
        );
        const beltCenter = rng.range(
          minBeltCenter,
          Math.max(minBeltCenter + 2200, 8200),
        );
        const beltId = `${key}-belt-0`;
        const beltSeed = rng.int(1, 0x7fffffff);
        const beltOrbitSpeed = rng.range(0.008, 0.018);
        const innerR = beltCenter - beltHalfWidth;
        const outerR = beltCenter + beltHalfWidth;

        asteroidBelts.push({
          id: beltId,
          innerRadius: innerR,
          outerRadius: outerR,
          orbitSpeed: beltOrbitSpeed,
          rockCount: rng.int(120, 210),
          seed: beltSeed,
          color: rng.pick(['#94A3B8', '#A8A29E', '#78716C']),
          asteroids: buildPhysicalAsteroidClusters(
            beltSeed,
            beltId,
            innerR,
            outerR,
            beltOrbitSpeed,
          ),
        });
      }
    }
  } else {
    const poiCount =
      archetype === 'BIO_SANCTUARY'
        ? rng.int(1, 2)
        : archetype === 'SHIP_GRAVEYARD'
          ? rng.chance(0.4)
            ? 1
            : 0
          : rng.chance(0.22)
            ? 0
            : rng.chance(0.62)
              ? 1
              : 2;
    for (let i = 0; i < poiCount; i++) {
      let poiKind: DeepSpacePoiKind;
      if (archetype === 'BIO_SANCTUARY' && i === 0) {
        poiKind = 'DENSE_NEBULA_POCKET';
      } else {
        const r = rng.next();
        if (effectiveConfig.nebulaCoverage <= 0.001) {
          poiKind = r < 0.54 ? 'ROGUE_PLANET' : 'COMET_CLUSTER';
        } else if (nebula.isNebula && r < 0.52) {
          poiKind = 'DENSE_NEBULA_POCKET';
        } else if (r < 0.42) {
          poiKind = 'ROGUE_PLANET';
        } else if (r < 0.78) {
          poiKind = 'COMET_CLUSTER';
        } else {
          poiKind = 'DENSE_NEBULA_POCKET';
        }
      }

      const angle = rng.range(0, Math.PI * 2) + i * Math.PI;
      const dist = rng.range(1375, 6500);
      const poiSeed = rng.int(1, 0x7fffffff);

      if (poiKind === 'ROGUE_PLANET') {
        const icy = rng.chance(0.65);
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Rogue World ${stemCode(rng)}`,
          kind: poiKind,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rng.range(68, 108),
          seed: poiSeed,
          pulseSpeed: rng.range(0.8, 1.3),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: icy ? '#64748B' : '#7C2D12',
          secondaryColor: icy ? '#94A3B8' : '#EA580C',
        });
      } else if (poiKind === 'COMET_CLUSTER') {
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Comet Swarm ${stemCode(rng)}`,
          kind: poiKind,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rng.range(150, 240),
          seed: poiSeed,
          pulseSpeed: rng.range(1.1, 1.8),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: '#7DD3FC',
          secondaryColor: '#E0F2FE',
        });
      } else {
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Nebula Pocket ${stemCode(rng)}`,
          kind: poiKind,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rng.range(260, 420),
          seed: poiSeed,
          pulseSpeed: rng.range(0.7, 1.2),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: nebula.tintHex,
          secondaryColor: `rgb(${nebula.secondaryRgb})`,
        });
      }
    }
  }

  // Archetype-specific guaranteed landmark POIs
  if (
    archetype === 'BIO_SANCTUARY' &&
    !pois.some((p) => p.kind === 'DENSE_NEBULA_POCKET')
  ) {
    const pocketRng = new SeededRng((seed ^ 0x42494f4b) >>> 0);
    const angle = pocketRng.range(0, Math.PI * 2);
    const dist = pocketRng.range(3200, 6800);
    pois.push({
      id: `${key}-poi-sanctuary-pocket`,
      name: `Sanctuary Pocket ${stemCode(pocketRng)}`,
      kind: 'DENSE_NEBULA_POCKET',
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      radius: pocketRng.range(310, 460),
      seed: pocketRng.int(1, 0x7fffffff),
      pulseSpeed: pocketRng.range(0.65, 1.05),
      pulseOffset: pocketRng.range(0, Math.PI * 2),
      color: nebula.tintHex,
      secondaryColor: `rgb(${nebula.secondaryRgb})`,
    });
  }

  if (archetype === 'RELIC_ANOMALY') {
    const ruinsRng = new SeededRng((seed ^ 0x52454c43) >>> 0);
    const ruinsCount = ruinsRng.chance(0.42) ? 2 : 1;
    const baseAngle = ruinsRng.range(0, Math.PI * 2);
    for (let rIdx = 0; rIdx < ruinsCount; rIdx++) {
      const angle = baseAngle + rIdx * Math.PI + ruinsRng.range(-0.45, 0.45);
      const dist = ruinsRng.range(2800, 7400);
      pois.push({
        id: `${key}-ruins-${rIdx}`,
        name: `${ruinsRng.pick(ANCIENT_RUINS_PREFIXES)} ${stemCode(ruinsRng)}`,
        kind: 'ANCIENT_RUINS',
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        radius: ruinsRng.range(48, 66),
        seed: ruinsRng.int(1, 0x7fffffff),
        pulseSpeed: ruinsRng.range(0.9, 1.45),
        pulseOffset: ruinsRng.range(0, Math.PI * 2),
        color: '#C084FC',
        secondaryColor: '#22D3EE',
      });
    }
  }

  const tags = rollNaturalTags(
    regionKind,
    kind,
    stars,
    asteroidBelts.length > 0,
    nebula.isNebula,
    pois,
  );

  const bioSpawns = rollBiomeSpaceborneLife(
    seed,
    key,
    kind,
    archetype,
    stars,
    asteroidBelts,
    nebula,
    effectiveConfig.lifeRarity,
  );

  const phenomena = rollCosmicPhenomena(
    seed,
    key,
    name,
    kind,
    archetype,
    regionKind,
    stars,
    nebula,
    effectiveConfig.phenomenaRarity,
  );

  const comets = rollEccentricComets(
    seed,
    key,
    name,
    kind,
    stars,
    effectiveConfig.phenomenaRarity,
  );

  // Deterministically attach harvestable resource deposits using isolated seeds
  for (const planet of planets) {
    planet.deposits = generatePlanetDeposits(globalSeed, planet, archetype);
    for (const moon of planet.moons) {
      moon.deposits = generateMoonDeposits(
        globalSeed,
        moon,
        planet.category,
        archetype,
      );
    }
  }
  for (const belt of asteroidBelts) {
    belt.deposits = generateBeltDeposits(globalSeed, belt, archetype);
    const beltDeposits = belt.deposits;
    if (beltDeposits.length > 0) {
      const isBeltCluster = archetype === 'BELT_CLUSTER';
      for (let idx = 0; idx < belt.asteroids.length; idx++) {
        const ast = belt.asteroids[idx];
        const astRng = new SeededRng(ast.shapeSeed ^ 0x4f3a19);
        // BELT_CLUSTER: ~91% mineral-bearing nodes; standard belts: ~65% mineral-bearing nodes
        const isMineralNode = isBeltCluster
          ? idx % 10 !== 9 || astRng.next() < 0.25
          : idx % 3 === 0 || astRng.next() < 0.62;
        if (!isMineralNode) {
          ast.isMineralNode = false;
          continue;
        }
        const primary = beltDeposits[idx % beltDeposits.length];
        const rockDeposits = [primary];
        if (beltDeposits.length > 1 && astRng.next() < (isBeltCluster ? 0.68 : 0.45)) {
          const secondary = beltDeposits[(idx + 1) % beltDeposits.length];
          if (secondary.resourceId !== primary.resourceId) {
            rockDeposits.push(secondary);
          }
        }
        const sizeFactor = Math.max(0, Math.min(1, (ast.radius - 16) / 20));
        const richnessBonus =
          primary.richness === 'RICH'
            ? 0.9
            : primary.richness === 'MODERATE'
              ? 0.35
              : 0;
        const clusterCycleBonus = isBeltCluster ? 0.65 : 0;
        ast.isMineralNode = true;
        ast.deposits = rockDeposits;
        ast.veinColor = RESOURCE_REGISTRY[primary.resourceId].accentColor;
        ast.maxCycles = Math.max(
          3,
          Math.min(
            5,
            Math.round(3 + sizeFactor * 1.3 + richnessBonus + clusterCycleBonus),
          ),
        );
      }
    }
  }
  for (const poi of pois) {
    poi.deposits = generatePoiDeposits(globalSeed, poi, archetype);
  }

  const salvagePois = rollSalvagePois(
    globalSeed,
    key,
    isStarter,
    kind,
    archetype,
    regionKind,
    stars,
    asteroidBelts,
    bioSpawns,
    phenomena,
    pois,
    nebula,
    effectiveConfig.salvageFrequency,
  );
  pois.push(...salvagePois);

  const { hazardClass, hazardProfile } = computeSectorHazard({
    globalSeed,
    gridX,
    gridY,
    kind,
    archetype,
    regionKind,
    stars,
    phenomena,
  });

  if (hazardClass >= 2) {
    for (const planet of planets) {
      planet.deposits = applyHazardDepositScaling(planet.deposits, hazardClass);
      for (const moon of planet.moons) {
        moon.deposits = applyHazardDepositScaling(moon.deposits, hazardClass);
      }
    }
    for (const belt of asteroidBelts) {
      belt.deposits = applyHazardDepositScaling(belt.deposits, hazardClass);
      for (const ast of belt.asteroids) {
        if (ast.deposits) {
          ast.deposits = applyHazardDepositScaling(ast.deposits, hazardClass);
        }
      }
    }
    for (const poi of pois) {
      poi.deposits = applyHazardDepositScaling(poi.deposits, hazardClass);
    }
  }

  return {
    key,
    gridX,
    gridY,
    name,
    kind,
    archetype,
    regionKind,
    seed,
    hazardClass,
    hazardProfile,
    stars,
    planets,
    asteroidBelts,
    pois,
    tags,
    nebula,
    bioSpawns,
    sightedSpecies: [],
    phenomena,
    comets,
    sightedPhenomena: [],
  };
}

function stemCode(rng: SeededRng): string {
  const letter = String.fromCharCode(65 + rng.int(0, 25));
  return `${letter}-${rng.int(10, 99)}`;
}

const PROBE_PREFIXES = [
  'Helios Probe',
  'Relay Drone',
  'Survey Beacon',
  'Cartography Probe',
  'Drift Sensor',
];

const WRECK_PREFIXES = [
  'Derelict Freighter',
  'Stranded Corvette',
  'Hulk Remnant',
  'Drifting Cutter',
  'Shattered Hauler',
];

const CACHE_PREFIXES = [
  'Signal Cache',
  'Dead-Drop Vault',
  'Encrypted Pod',
  'Smuggler Cache',
  'Distress Vault',
];

/**
 * Deterministically spawns interactive Salvage POIs (Survey Probes, Derelict Wrecks, Signal Caches)
 * using an isolated seed stream so existing star/planet/belt/natural-POI RNG stays bit-identical.
 */
function rollSalvagePois(
  globalSeed: string,
  key: string,
  isStarterSector: boolean,
  kind: SectorKind,
  archetype: SystemArchetype,
  regionKind: GalacticRegionKind,
  stars: StarData[],
  asteroidBelts: AsteroidBeltData[],
  bioSpawns: SectorBioSpawn[],
  phenomena: SectorPhenomenonData[],
  existingPois: DeepSpacePoiData[],
  nebula: NebulaRegionInfo,
  salvageFrequency = 1.0,
): DeepSpacePoiData[] {
  if (salvageFrequency <= 0.001) return [];

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::SALVAGE_POIS::${key}`),
  );
  const spawned: DeepSpacePoiData[] = [];

  const maxSafeRadius = SECTOR_HEX_APOTHEM * 0.82;
  const minStarClearance =
    stars.reduce((maxR, s) => Math.max(maxR, s.orbitRadius + s.radius + 520), 0) ||
    900;

  const isPositionClear = (
    px: number,
    py: number,
    minSalvageSpacing = 900,
  ): boolean => {
    const distFromOrigin = Math.hypot(px, py);
    if (distFromOrigin > maxSafeRadius) return false;
    if (stars.length > 0 && distFromOrigin < Math.max(850, minStarClearance * 0.72)) {
      return false;
    }
    for (const other of existingPois) {
      if (Math.hypot(px - other.x, py - other.y) < other.radius + 320) {
        return false;
      }
    }
    for (const other of spawned) {
      if (Math.hypot(px - other.x, py - other.y) < minSalvageSpacing) {
        return false;
      }
    }
    return true;
  };

  const rollHazardForKind = (
    poiKind: SalvagePoiKind,
    forceSafe: boolean,
    forceHazardous = false,
  ): SalvageHazardKind => {
    if (forceSafe) return 'INTACT';
    if (forceHazardous) {
      if (poiKind === 'SIGNAL_CACHE') {
        return rng.chance(0.65) ? 'ARMED_SCUTTLE' : 'UNSTABLE_CORE';
      }
      return rng.chance(0.55) ? 'UNSTABLE_CORE' : 'ARMED_SCUTTLE';
    }
    const dangerBoost =
      regionKind === 'GALACTIC_VOID' || kind === 'EXOTIC_SYSTEM' ? 0.03 : 0;
    const roll = rng.next();
    if (poiKind === 'SURVEY_PROBE') {
      if (roll < 0.06 + dangerBoost * 0.5) return 'UNSTABLE_CORE';
      if (roll < 0.08 + dangerBoost) return 'ARMED_SCUTTLE';
      return 'INTACT';
    }
    if (poiKind === 'DERELICT_WRECK') {
      if (roll < 0.1 + dangerBoost * 0.7) return 'UNSTABLE_CORE';
      if (roll < 0.13 + dangerBoost) return 'ARMED_SCUTTLE';
      return 'INTACT';
    }
    // SIGNAL_CACHE leans toward booby-trapped scuttle charges
    if (roll < 0.1 + dangerBoost * 0.7) return 'ARMED_SCUTTLE';
    if (roll < 0.14 + dangerBoost) return 'UNSTABLE_CORE';
    return 'INTACT';
  };

  const buildSalvagePoi = (
    index: number,
    poiKind: SalvagePoiKind,
    x: number,
    y: number,
    forceSafe: boolean,
    salvageContext?: string,
    forceHazardous = false,
  ): DeepSpacePoiData => {
    const poiSeed = rng.int(1, 0x7fffffff);
    const hazard = rollHazardForKind(poiKind, forceSafe, forceHazardous);
    const isVolatile = hazard !== 'INTACT';

    let name: string;
    let radius: number;
    let color: string;
    let secondaryColor: string;
    let blastRadius: number | undefined;
    let blastDamage: number | undefined;
    let fuseDuration: number | undefined;

    if (poiKind === 'SURVEY_PROBE') {
      name = `${rng.pick(PROBE_PREFIXES)} ${stemCode(rng)}`;
      radius = rng.range(24, 30);
      color = '#38BDF8';
      secondaryColor = '#BAE6FD';
      if (isVolatile) {
        blastRadius = 275;
        blastDamage = 48;
        fuseDuration = rng.range(3.3, 3.8);
      }
    } else if (poiKind === 'DERELICT_WRECK') {
      name = `${rng.pick(WRECK_PREFIXES)} ${stemCode(rng)}`;
      radius = rng.range(38, 50);
      color = '#F59E0B';
      secondaryColor = '#FDE68A';
      if (isVolatile) {
        blastRadius = 320;
        blastDamage = 78;
        fuseDuration = rng.range(3.2, 3.7);
      }
    } else {
      name = `${rng.pick(CACHE_PREFIXES)} ${stemCode(rng)}`;
      radius = rng.range(26, 33);
      color = '#C084FC';
      secondaryColor = '#F3E8FF';
      if (isVolatile) {
        blastRadius = 335;
        blastDamage = 92;
        fuseDuration = rng.range(2.95, 3.4);
      }
    }

    return {
      id: `${key}-salvage-${index}`,
      name,
      kind: poiKind,
      x,
      y,
      radius,
      seed: poiSeed,
      pulseSpeed: rng.range(1.2, 2.2),
      pulseOffset: rng.range(0, Math.PI * 2),
      color,
      secondaryColor,
      deposits: [],
      salvageHazard: hazard,
      blastRadius,
      blastDamage,
      fuseDuration,
      salvageContext,
    };
  };

  // Starter system always gets 1 guaranteed safe Survey Probe to introduce salvage cleanly
  if (isStarterSector) {
    const angle = rng.range(-Math.PI, Math.PI);
    const dist = rng.range(2200, 3200);
    spawned.push(
      buildSalvagePoi(
        0,
        'SURVEY_PROBE',
        Math.cos(angle) * dist,
        Math.sin(angle) * dist,
        true,
        'Home Sector Relay',
      ),
    );
    return spawned;
  }

  // SHIP_GRAVEYARD: 3-5 clustered salvage POIs (with at least 1 armed/volatile wreck)
  if (archetype === 'SHIP_GRAVEYARD') {
    const targetCount = rng.int(3, 5);
    const clusterAngle = rng.range(0, Math.PI * 2);
    const clusterDist =
      stars.length === 0
        ? rng.range(1100, 3600)
        : rng.range(Math.max(2400, minStarClearance + 900), 5600);
    const clusterX = Math.cos(clusterAngle) * clusterDist;
    const clusterY = Math.sin(clusterAngle) * clusterDist;
    const graveyardContexts = [
      'Graveyard Drift',
      'Battlefield Hulk',
      'Fractured Convoy',
      'Debris Shoal',
    ];

    for (let i = 0; i < targetCount; i++) {
      const r = rng.next();
      const chosenKind: SalvagePoiKind =
        i === 0
          ? 'DERELICT_WRECK'
          : r < 0.62
            ? 'DERELICT_WRECK'
            : r < 0.86
              ? 'SIGNAL_CACHE'
              : 'SURVEY_PROBE';
      const context = rng.pick(graveyardContexts);
      let px = clusterX;
      let py = clusterY;
      let placed = false;

      for (let attempt = 0; attempt < 18; attempt++) {
        const ringSpread =
          attempt < 12 ? rng.range(380, 1450) : rng.range(1200, 2600);
        const a =
          (i * Math.PI * 2) / targetCount +
          rng.range(-0.55, 0.55) +
          attempt * 0.41;
        const candX = clusterX + Math.cos(a) * ringSpread;
        const candY = clusterY + Math.sin(a) * ringSpread;
        if (isPositionClear(candX, candY, 440)) {
          px = candX;
          py = candY;
          placed = true;
          break;
        }
      }

      if (placed) {
        // Guarantee one volatile/armed wreck per graveyard; keep the rest intact so overall hazard rate stays modest
        const forceHazardous = i === 0;
        const forceSafe = i > 0;
        spawned.push(
          buildSalvagePoi(
            i,
            chosenKind,
            px,
            py,
            forceSafe,
            context,
            forceHazardous,
          ),
        );
      }
    }
    return spawned;
  }

  let targetCount = 0;
  if (archetype === 'RELIC_ANOMALY') {
    const relicAny = Math.min(0.95, 0.55 * salvageFrequency);
    const relicSecond = Math.min(0.75, 0.25 * salvageFrequency);
    targetCount = rng.chance(relicAny) ? (rng.chance(relicSecond) ? 2 : 1) : 0;
  } else if (archetype === 'BELT_CLUSTER') {
    targetCount = rng.chance(Math.min(0.85, 0.3 * salvageFrequency)) ? 1 : 0;
  } else if (kind === 'DEEP_SPACE') {
    const r = rng.next();
    const deepTwo = Math.min(0.45, 0.08 * salvageFrequency);
    const deepAny = Math.min(0.9, 0.36 * salvageFrequency);
    targetCount = r < deepTwo ? 2 : r < deepAny ? 1 : 0;
  } else if (kind === 'EXOTIC_SYSTEM' || phenomena.length > 0) {
    targetCount = rng.chance(Math.min(0.85, 0.32 * salvageFrequency)) ? 1 : 0;
  } else {
    targetCount = rng.chance(Math.min(0.75, 0.2 * salvageFrequency)) ? 1 : 0;
  }

  if (targetCount === 0) return spawned;

  const swarmerSpawn = bioSpawns.find(
    (b) => b.species === 'ASTEROID_SWARMER' && b.hostBeltId,
  );
  const swarmerBelt = swarmerSpawn
    ? asteroidBelts.find((b) => b.id === swarmerSpawn.hostBeltId)
    : undefined;
  const freePhenomenon = phenomena.find((p) => !p.hostStarId);
  const ruinsPoi = existingPois.find((p) => p.kind === 'ANCIENT_RUINS');

  for (let i = 0; i < targetCount; i++) {
    let chosenKind: SalvagePoiKind;
    let px = 0;
    let py = 0;
    let context: string | undefined;
    let placed = false;

    // 0. RELIC_ANOMALY: place high-value Signal Cache near Ancient Ruins
    if (archetype === 'RELIC_ANOMALY' && ruinsPoi && i === 0) {
      chosenKind = 'SIGNAL_CACHE';
      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = rng.range(0, Math.PI * 2);
        const dist = ruinsPoi.radius + rng.range(420, 950);
        const candX = ruinsPoi.x + Math.cos(angle) * dist;
        const candY = ruinsPoi.y + Math.sin(angle) * dist;
        if (isPositionClear(candX, candY)) {
          px = candX;
          py = candY;
          context = 'Relic Perimeter';
          placed = true;
          break;
        }
      }
    }

    // 1. Contextual placement near Asteroid Swarmer Nest (Derelict Wreck)
    if (!placed && i === 0 && swarmerBelt && rng.chance(0.65)) {
      chosenKind = 'DERELICT_WRECK';
      const angle = rng.range(0, Math.PI * 2);
      const dist = Math.min(
        maxSafeRadius,
        swarmerBelt.outerRadius + rng.range(160, 380),
      );
      px = Math.cos(angle) * dist;
      py = Math.sin(angle) * dist;
      if (isPositionClear(px, py)) {
        context = 'Swarmer Nest Fringe';
        placed = true;
      }
    }

    // 2. Contextual placement near a Cosmic Phenomenon (Signal Cache or Survey Probe)
    if (!placed && i === 0 && freePhenomenon && rng.chance(0.58)) {
      chosenKind = rng.chance(0.6) ? 'SIGNAL_CACHE' : 'SURVEY_PROBE';
      const angle = rng.range(0, Math.PI * 2);
      const dist = freePhenomenon.outerRadius + rng.range(180, 420);
      px = freePhenomenon.x + Math.cos(angle) * dist;
      py = freePhenomenon.y + Math.sin(angle) * dist;
      if (isPositionClear(px, py)) {
        context = 'Anomaly Fringe';
        placed = true;
      }
    }

    // 3. Contextual placement near a Dense Nebula Pocket in Deep Space (Signal Cache)
    if (!placed && kind === 'DEEP_SPACE') {
      const pocket = existingPois.find((p) => p.kind === 'DENSE_NEBULA_POCKET');
      if (pocket && i === 0 && rng.chance(0.5)) {
        chosenKind = 'SIGNAL_CACHE';
        const angle = rng.range(0, Math.PI * 2);
        const dist = pocket.radius + rng.range(240, 520);
        px = pocket.x + Math.cos(angle) * dist;
        py = pocket.y + Math.sin(angle) * dist;
        if (isPositionClear(px, py)) {
          context = 'Nebula Concealment';
          placed = true;
        }
      }
    }

    // 4. Contextual placement near an Asteroid Belt (Derelict Wreck)
    if (!placed && asteroidBelts.length > 0 && rng.chance(0.32)) {
      const belt = asteroidBelts[rng.int(0, asteroidBelts.length - 1)];
      chosenKind = 'DERELICT_WRECK';
      const angle = rng.range(0, Math.PI * 2);
      const dist = Math.min(
        maxSafeRadius,
        belt.outerRadius + rng.range(180, 460),
      );
      px = Math.cos(angle) * dist;
      py = Math.sin(angle) * dist;
      if (isPositionClear(px, py)) {
        context =
          archetype === 'BELT_CLUSTER' ? 'Prospector Claim' : 'Belt Perimeter';
        placed = true;
      }
    }

    // 5. General Deep Space / Outer System placement
    if (!placed) {
      const r = rng.next();
      if (archetype === 'RELIC_ANOMALY') {
        chosenKind = r < 0.72 ? 'SIGNAL_CACHE' : 'SURVEY_PROBE';
      } else if (kind === 'DEEP_SPACE') {
        chosenKind =
          r < 0.4 ? 'SURVEY_PROBE' : r < 0.75 ? 'SIGNAL_CACHE' : 'DERELICT_WRECK';
      } else {
        chosenKind =
          r < 0.45 ? 'SURVEY_PROBE' : r < 0.78 ? 'DERELICT_WRECK' : 'SIGNAL_CACHE';
      }
      context =
        archetype === 'RELIC_ANOMALY'
          ? 'Relic Signal Fringe'
          : kind === 'DEEP_SPACE'
            ? nebula.isNebula
              ? 'Nebula Drift'
              : 'Deep Void'
            : 'Outer Orbit';

      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = rng.range(0, Math.PI * 2) + i * 2.1;
        const minD = kind === 'DEEP_SPACE' ? 1200 : Math.max(1800, minStarClearance);
        const maxD = Math.max(minD + 600, maxSafeRadius);
        const dist = rng.range(minD, maxD);
        const candX = Math.cos(angle) * dist;
        const candY = Math.sin(angle) * dist;
        if (isPositionClear(candX, candY)) {
          px = candX;
          py = candY;
          placed = true;
          break;
        }
      }
    }

    if (placed) {
      spawned.push(buildSalvagePoi(i, chosenKind!, px, py, false, context));
    }
  }

  return spawned;
}
