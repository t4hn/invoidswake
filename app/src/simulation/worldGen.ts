import {
  AsteroidBeltData,
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiData,
  DeepSpacePoiKind,
  EccentricCometData,
  GalacticRegionKind,
  GalaxyConfig,
  MoonCategory,
  MoonData,
  NebulaRegionInfo,
  PhysicalAsteroidData,
  PlanetCategory,
  PlanetData,
  PlanetRingBand,
  RoguePlanetCategory,
  SectorBioSpawn,
  SectorData,
  SectorKind,
  SectorPhenomenonData,
  SpectralClass,
  StarData,
  StellarObjectKind,
  SystemArchetype,
  SystemMetadataTag,
  Vec2,
} from '../types/universe';
import {
  applyHazardDepositScaling,
  computeSectorHazard,
} from './hazards';
import { clampPointToHex, SECTOR_HEX_APOTHEM } from './hexMath';
import {
  deriveSectorSeed,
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
import {
  createDefaultGalaxyConfig,
  resolveStartingSectorTheme,
  sanitizeGalaxyConfig,
} from './galaxyConfig';
import {
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from './orbitalMath';
import {
  ANCIENT_RUINS_PREFIXES,
  BIO_SANCTUARY_PALETTES,
  DEEP_SPACE_NAMES,
  MOON_LETTERS,
  ROMAN_NUMERALS,
  SPECTRAL_SPECS,
  SpectralSpec,
  SYSTEM_SYLLABLES_A,
  SYSTEM_SYLLABLES_B,
} from './worldGen/catalogs';
import {
  GalacticBackdropSample,
  sampleGalacticBackdropAtWorldPos,
  sampleGalacticFields,
} from './worldGen/galacticFields';
import { rollSalvagePois, stemCode } from './worldGen/salvageGen';
import { rollSectorVoidgateRelics } from './worldGen/voidgateGen';
import { rollSectorLeisureStation } from './leisure/leisureStationGen';

export * from './galaxyConfig';
export * from './orbitalMath';
export * from './formatters';
export type { GalacticBackdropSample };
export { sampleGalacticBackdropAtWorldPos, sampleGalacticFields };

/** Maximum deterministic barycenter shift inside a 20,000 u hex for star-bearing systems. */
export const MAX_SYSTEM_CENTER_OFFSET = 4200;

/**
 * Deterministically shifts a star-bearing system's barycenter up to 4,200 u from (0, 0)
 * while preserving a safe margin inside the hexagonal sector walls for outer planetary orbits.
 * Empty DEEP_SPACE sectors always remain centered at { x: 0, y: 0 }.
 */
function computeSystemCenterOffset(sectorSeed: number, kind: SectorKind): Vec2 {
  if (kind === 'DEEP_SPACE') {
    return { x: 0, y: 0 };
  }
  const maxSafeOffset = Math.min(
    MAX_SYSTEM_CENTER_OFFSET,
    Math.max(0, SECTOR_HEX_APOTHEM - 11900),
  );
  if (maxSafeOffset <= 0) {
    return { x: 0, y: 0 };
  }
  const offsetRng = new SeededRng((sectorSeed ^ 0x53595343) >>> 0);
  const angle = offsetRng.range(0, Math.PI * 2);
  const dist = Math.sqrt(offsetRng.next()) * maxSafeOffset;
  return {
    x: Math.round(Math.cos(angle) * dist),
    y: Math.round(Math.sin(angle) * dist),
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
  const isHaze = category === 'HAZE_GIANT';
  const isPale = category === 'PALE_GIANT';
  const isStorm = category === 'STORM_GIANT';
  const isHot = category === 'HOT_JUPITER';
  const isDwarf = category === 'RINGED_DWARF';
  const isCrystal = category === 'CRYSTALLINE';
  const isShattered = category === 'SHATTERED';
  const bandCount =
    isDwarf || isCrystal || isShattered ? rng.int(2, 3) : rng.int(2, 4);
  const bands: PlanetRingBand[] = [];
  let cursor =
    isDwarf || isShattered ? rng.range(1.36, 1.48) : rng.range(1.42, 1.56);

  const ringPalette = isIce
    ? ['#BAE6FD', '#E0F2FE', '#93C5FD', '#C7D2FE']
    : isPale
      ? ['#F8FAFC', '#E2E8F0', '#CBD5E1', '#F1F5F9']
      : isStorm
        ? ['#475569', '#60A5FA', '#818CF8', '#94A3B8']
        : isShattered
          ? ['#78716C', '#A8A29E', '#F97316', '#57534E']
          : isCrystal
            ? ['#F5D0FE', '#E879F9', '#A5F3FC', '#DDD6FE']
            : isHaze
              ? ['#DDD6FE', '#C4B5FD', '#A5F3FC', '#E9D5FF']
              : isHot
                ? ['#FB923C', '#FCA5A5', '#9A3412', '#FDBA74']
                : isDwarf
                  ? ['#CBD5E1', '#D6D3D1', '#A8A29E', '#E2E8F0']
                  : ['#E7D3B7', '#FDE68A', '#D6B792', '#CBD5E1'];

  for (let i = 0; i < bandCount; i++) {
    const width = isDwarf ? rng.range(0.1, 0.2) : rng.range(0.14, 0.28);
    const gap = rng.range(0.06, 0.14);
    bands.push({
      innerScale: cursor,
      outerScale: cursor + width,
      color: rng.pick(ringPalette),
      opacity: isDwarf ? rng.range(0.28, 0.48) : rng.range(0.24, 0.46),
    });
    cursor += width + gap;
  }
  return bands;
}

interface RoguePlanetAppearance {
  rogueCategory: RoguePlanetCategory;
  radius: number;
  color: string;
  secondaryColor: string;
  axisTilt: number;
  hasRings: boolean;
  ringTilt: number;
  ringBands: PlanetRingBand[];
}

function buildRogueRings(
  rng: SeededRng,
  category: RoguePlanetCategory,
): PlanetRingBand[] {
  const isGiant = category === 'ROGUE_GIANT';
  const isCrystal = category === 'CRYSTALLINE_ROGUE';
  const bandCount = isGiant || isCrystal ? rng.int(2, 3) : rng.int(2, 4);
  const bands: PlanetRingBand[] = [];
  let cursor = isGiant ? rng.range(1.42, 1.56) : rng.range(1.38, 1.52);
  const palette = isGiant
    ? ['#6B21A8', '#94A3B8', '#A855F7', '#475569']
    : isCrystal
      ? ['#E879F9', '#67E8F9', '#C084FC', '#A5F3FC']
      : ['#BAE6FD', '#CBD5E1', '#93C5FD', '#E2E8F0'];

  for (let i = 0; i < bandCount; i++) {
    const width = isGiant ? rng.range(0.12, 0.22) : rng.range(0.14, 0.26);
    const gap = rng.range(0.06, 0.14);
    bands.push({
      innerScale: cursor,
      outerScale: cursor + width,
      color: rng.pick(palette),
      opacity: isGiant ? rng.range(0.18, 0.34) : rng.range(0.24, 0.44),
    });
    cursor += width + gap;
  }
  return bands;
}

function pickRoguePlanetAppearance(rng: SeededRng): RoguePlanetAppearance {
  const roll = rng.next();
  let rogueCategory: RoguePlanetCategory;
  if (roll < 0.24) {
    rogueCategory = 'FROZEN_ORPHAN';
  } else if (roll < 0.44) {
    rogueCategory = 'GEOTHERMAL_ROGUE';
  } else if (roll < 0.60) {
    rogueCategory = 'ROGUE_GIANT';
  } else if (roll < 0.73) {
    rogueCategory = 'RINGED_ROGUE';
  } else if (roll < 0.85) {
    rogueCategory = 'CARBON_ROGUE';
  } else if (roll < 0.91) {
    rogueCategory = 'ABYSSAL_ROGUE';
  } else if (roll < 0.97) {
    rogueCategory = 'CORE_REMNANT';
  } else {
    rogueCategory = 'CRYSTALLINE_ROGUE';
  }

  const axisTilt = rng.range(-0.34, 0.34);

  switch (rogueCategory) {
    case 'FROZEN_ORPHAN':
      return {
        rogueCategory,
        radius: rng.range(88, 126),
        color: rng.pick(['#475569', '#334155', '#3B4D6B']),
        secondaryColor: rng.pick(['#93C5FD', '#BAE6FD', '#94A3B8']),
        axisTilt,
        hasRings: false,
        ringTilt: 0,
        ringBands: [],
      };
    case 'GEOTHERMAL_ROGUE':
      return {
        rogueCategory,
        radius: rng.range(86, 122),
        color: rng.pick(['#451A03', '#3F1D1B', '#292524']),
        secondaryColor: rng.pick(['#FB923C', '#F97316', '#F87171']),
        axisTilt,
        hasRings: false,
        ringTilt: 0,
        ringBands: [],
      };
    case 'ROGUE_GIANT': {
      const hasRings = rng.chance(0.24);
      return {
        rogueCategory,
        radius: rng.range(132, 176),
        color: rng.pick(['#4C1D95', '#3B0764', '#312E81']),
        secondaryColor: rng.pick(['#F43F5E', '#C084FC', '#E879F9']),
        axisTilt,
        hasRings,
        ringTilt: hasRings ? rng.range(-0.36, 0.36) : 0,
        ringBands: hasRings ? buildRogueRings(rng, rogueCategory) : [],
      };
    }
    case 'RINGED_ROGUE':
      return {
        rogueCategory,
        radius: rng.range(90, 124),
        color: rng.pick(['#475569', '#334155', '#52525B']),
        secondaryColor: rng.pick(['#BAE6FD', '#E2E8F0', '#7DD3FC']),
        axisTilt,
        hasRings: true,
        ringTilt: rng.range(-0.42, 0.42),
        ringBands: buildRogueRings(rng, rogueCategory),
      };
    case 'CARBON_ROGUE':
      return {
        rogueCategory,
        radius: rng.range(84, 118),
        color: rng.pick(['#18181B', '#27272A', '#1E293B']),
        secondaryColor: rng.pick(['#93C5FD', '#CBD5E1', '#A5B4FC']),
        axisTilt,
        hasRings: false,
        ringTilt: 0,
        ringBands: [],
      };
    case 'ABYSSAL_ROGUE':
      return {
        rogueCategory,
        radius: rng.range(92, 128),
        color: rng.pick(['#0F2942', '#0D2638', '#162044']),
        secondaryColor: rng.pick(['#2DD4BF', '#38BDF8', '#A78BFA']),
        axisTilt,
        hasRings: false,
        ringTilt: 0,
        ringBands: [],
      };
    case 'CORE_REMNANT':
      return {
        rogueCategory,
        radius: rng.range(82, 114),
        color: rng.pick(['#334155', '#3F3F46', '#1F2937']),
        secondaryColor: rng.pick(['#34D399', '#FBBF24', '#86EFAC']),
        axisTilt,
        hasRings: false,
        ringTilt: 0,
        ringBands: [],
      };
    case 'CRYSTALLINE_ROGUE': {
      const hasRings = rng.chance(0.42);
      return {
        rogueCategory,
        radius: rng.range(82, 112),
        color: rng.pick(['#4A044E', '#3B0764', '#1E1B4B']),
        secondaryColor: rng.pick(['#E879F9', '#67E8F9', '#F0ABFC']),
        axisTilt,
        hasRings,
        ringTilt: hasRings ? rng.range(-0.4, 0.4) : 0,
        ringBands: hasRings ? buildRogueRings(rng, rogueCategory) : [],
      };
    }
  }
}

interface MoonAppearance {
  category: MoonCategory;
  radius: number;
  color: string;
  atmosphereColor: string | null;
}

function pickMoonAppearance(
  rng: SeededRng,
  parentCategory: PlanetCategory,
  archetype: SystemArchetype,
): MoonAppearance {
  const r = rng.next();
  let category: MoonCategory;

  if (archetype === 'BELT_CLUSTER') {
    category =
      r < 0.48 ? 'CAPTURED_ASTEROID' : r < 0.78 ? 'REGOLITH' : 'SULFUR';
  } else if (
    parentCategory === 'HOT_JUPITER' ||
    parentCategory === 'MAGMA_OCEAN' ||
    parentCategory === 'VOLCANIC' ||
    parentCategory === 'SCORCHED' ||
    parentCategory === 'ASH' ||
    parentCategory === 'SHATTERED' ||
    parentCategory === 'CARBON' ||
    parentCategory === 'TOXIC'
  ) {
    category = r < 0.52 ? 'SULFUR' : r < 0.8 ? 'REGOLITH' : 'CAPTURED_ASTEROID';
  } else if (
    parentCategory === 'GAS_GIANT' ||
    parentCategory === 'STORM_GIANT'
  ) {
    category =
      r < 0.32
        ? 'ICY'
        : r < 0.56
          ? 'SULFUR'
          : r < 0.8
            ? 'HAZY'
            : r < 0.92
              ? 'REGOLITH'
              : 'CAPTURED_ASTEROID';
  } else if (
    parentCategory === 'ICE_GIANT' ||
    parentCategory === 'HAZE_GIANT' ||
    parentCategory === 'PALE_GIANT' ||
    parentCategory === 'HYDROCARBON'
  ) {
    category =
      r < 0.44
        ? 'ICY'
        : r < 0.76
          ? 'HAZY'
          : r < 0.9
            ? 'REGOLITH'
            : 'CAPTURED_ASTEROID';
  } else if (
    parentCategory === 'FROZEN' ||
    parentCategory === 'TUNDRA' ||
    parentCategory === 'GLACIAL' ||
    parentCategory === 'OCEANIC' ||
    parentCategory === 'ARCHIPELAGO'
  ) {
    category =
      r < 0.55
        ? 'ICY'
        : r < 0.8
          ? 'REGOLITH'
          : r < 0.9
            ? 'HAZY'
            : 'CAPTURED_ASTEROID';
  } else if (
    parentCategory === 'RINGED_DWARF' ||
    parentCategory === 'ARID' ||
    parentCategory === 'ALKALI' ||
    parentCategory === 'SAVANNA'
  ) {
    category =
      r < 0.52 ? 'REGOLITH' : r < 0.86 ? 'CAPTURED_ASTEROID' : 'SULFUR';
  } else {
    // TERRAN / VERDANT
    category =
      r < 0.58
        ? 'REGOLITH'
        : r < 0.76
          ? 'ICY'
          : r < 0.9
            ? 'CAPTURED_ASTEROID'
            : 'HAZY';
  }

  switch (category) {
    case 'ICY':
      return {
        category,
        radius: rng.range(28, 42),
        color: rng.pick(['#BAE6FD', '#E0F2FE', '#A5F3FC', '#C7D2FE']),
        atmosphereColor: null,
      };
    case 'SULFUR':
      return {
        category,
        radius: rng.range(26, 40),
        color: rng.pick(['#EAB308', '#CA8A04', '#D97706', '#D4A73A']),
        atmosphereColor: null,
      };
    case 'HAZY':
      return {
        category,
        radius: rng.range(31, 44),
        color: rng.pick(['#D97706', '#EA983E', '#C2783B', '#B4693A']),
        atmosphereColor: 'rgba(251, 191, 36, 0.5)',
      };
    case 'CAPTURED_ASTEROID':
      return {
        category,
        radius: rng.range(25, 33),
        color: rng.pick(['#78716C', '#64748B', '#57534E', '#6B7280']),
        atmosphereColor: null,
      };
    case 'REGOLITH':
    default:
      return {
        category: 'REGOLITH',
        radius: rng.range(26, 40),
        color: rng.pick(['#CBD5E1', '#94A3B8', '#D6D3D1', '#A8A29E']),
        atmosphereColor: null,
      };
  }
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
    case 'MAGMA_OCEAN':
      return {
        category,
        radius: rng.range(78, 108),
        color: rng.pick(['#9A3412', '#B45309', '#7C2D12']),
        secondaryColor: rng.pick(['#FACC15', '#FB923C', '#F97316']),
        atmosphereColor: 'rgba(249, 115, 22, 0.48)',
        hasRings: false,
        ringBands: [],
      };
    case 'VOLCANIC':
      return {
        category,
        radius: rng.range(80, 113),
        color: rng.pick(['#57332A', '#4A2B26', '#633728']),
        secondaryColor: rng.pick(['#F97316', '#FB923C', '#F59E0B']),
        atmosphereColor: 'rgba(249, 115, 22, 0.28)',
        hasRings: false,
        ringBands: [],
      };
    case 'SCORCHED':
      return {
        category,
        radius: rng.range(79, 106),
        color: rng.pick(['#78716C', '#8C624A', '#6B5B53']),
        secondaryColor: rng.pick(['#F59E0B', '#D6B196', '#EA580C']),
        atmosphereColor: null,
        hasRings: false,
        ringBands: [],
      };
    case 'ASH':
      return {
        category,
        radius: rng.range(76, 104),
        color: rng.pick(['#3F3F46', '#44403C', '#374151']),
        secondaryColor: rng.pick(['#71717A', '#78716C', '#EA580C']),
        atmosphereColor: 'rgba(120, 113, 108, 0.34)',
        hasRings: false,
        ringBands: [],
      };
    case 'SHATTERED':
      return {
        category,
        radius: rng.range(76, 98),
        color: rng.pick(['#292524', '#334155', '#3B2F2F']),
        secondaryColor: rng.pick(['#F97316', '#F59E0B', '#EF4444']),
        atmosphereColor: null,
        hasRings: true,
        ringBands: buildMultiRings(rng, category),
      };
    case 'CARBON':
      return {
        category,
        radius: rng.range(76, 102),
        color: rng.pick(['#27272A', '#1F242B', '#2E2A2B', '#23272F']),
        secondaryColor: rng.pick(['#94A3B8', '#A1A1AA', '#CBD5E1', '#71717A']),
        atmosphereColor: 'rgba(148, 163, 184, 0.22)',
        hasRings: false,
        ringBands: [],
      };
    case 'TOXIC':
      return {
        category,
        radius: rng.range(89, 128),
        color: rng.pick(['#5C6B2E', '#4D6B3C', '#6E7A2A', '#566936']),
        secondaryColor: rng.pick(['#BEF264', '#D9F99D', '#A3E635', '#EAB308']),
        atmosphereColor: 'rgba(190, 242, 100, 0.44)',
        hasRings: false,
        ringBands: [],
      };
    case 'ARID':
      return {
        category,
        radius: rng.range(87, 123),
        color: rng.pick(['#C2783B', '#B4693A', '#A16207']),
        secondaryColor: rng.pick(['#E7B882', '#D9A066', '#FCD34D']),
        atmosphereColor: 'rgba(251, 191, 36, 0.2)',
        hasRings: false,
        ringBands: [],
      };
    case 'ALKALI':
      return {
        category,
        radius: rng.range(84, 118),
        color: rng.pick(['#E7E0D2', '#DED6C6', '#E2D4C0']),
        secondaryColor: rng.pick(['#5EEAD4', '#67E8F9', '#F5D0B5']),
        atmosphereColor: 'rgba(241, 232, 214, 0.34)',
        hasRings: false,
        ringBands: [],
      };
    case 'SAVANNA':
      return {
        category,
        radius: rng.range(95, 133),
        color: rng.pick(['#B45309', '#A16207', '#92400E', '#9A6B2F']),
        secondaryColor: rng.pick(['#A3B14B', '#84A94C', '#D9B464', '#CA8A04']),
        atmosphereColor: 'rgba(253, 224, 155, 0.36)',
        hasRings: false,
        ringBands: [],
      };
    case 'EYEBALL':
      return {
        category,
        radius: rng.range(86, 120),
        color: rng.pick(['#D97706', '#C2783B', '#0284C7']),
        secondaryColor: rng.pick(['#E0F2FE', '#BAE6FD', '#F8FAFC']),
        atmosphereColor: 'rgba(186, 230, 253, 0.38)',
        hasRings: false,
        ringBands: [],
      };
    case 'TERRAN':
      return {
        category,
        radius: rng.range(99, 139),
        color: rng.pick(['#1E40AF', '#1D4ED8', '#0F766E']),
        secondaryColor: rng.pick(['#4ADE80', '#22C55E', '#65A30D']),
        atmosphereColor: 'rgba(125, 211, 252, 0.44)',
        hasRings: false,
        ringBands: [],
      };
    case 'ARCHIPELAGO':
      return {
        category,
        radius: rng.range(94, 130),
        color: rng.pick(['#0891B2', '#0D9488', '#0284C7']),
        secondaryColor: rng.pick(['#34D399', '#4ADE80', '#FDE68A']),
        atmosphereColor: 'rgba(103, 232, 249, 0.46)',
        hasRings: false,
        ringBands: [],
      };
    case 'VERDANT':
      return {
        category,
        radius: rng.range(99, 138),
        color: rng.pick(['#14532D', '#166534', '#065F46', '#115E59']),
        secondaryColor: rng.pick(['#4ADE80', '#34D399', '#2DD4BF', '#84CC16']),
        atmosphereColor: 'rgba(110, 231, 183, 0.44)',
        hasRings: false,
        ringBands: [],
      };
    case 'BOG':
      return {
        category,
        radius: rng.range(90, 126),
        color: rng.pick(['#2F4F3E', '#365314', '#284B3C']),
        secondaryColor: rng.pick(['#65A30D', '#4D7C0F', '#84A98C']),
        atmosphereColor: 'rgba(134, 239, 172, 0.36)',
        hasRings: false,
        ringBands: [],
      };
    case 'BIOLUMINESCENT':
      return {
        category,
        radius: rng.range(92, 128),
        color: rng.pick(['#1E1B4B', '#164E63', '#312E81']),
        secondaryColor: rng.pick(['#22D3EE', '#A855F7', '#2DD4BF']),
        atmosphereColor: 'rgba(56, 189, 248, 0.46)',
        hasRings: false,
        ringBands: [],
      };
    case 'OCEANIC':
      return {
        category,
        radius: rng.range(102, 139),
        color: rng.pick(['#0369A1', '#0284C7', '#0E7490']),
        secondaryColor: rng.pick(['#38BDF8', '#7DD3FC', '#A5F3FC']),
        atmosphereColor: 'rgba(56, 189, 248, 0.48)',
        hasRings: false,
        ringBands: [],
      };
    case 'TUNDRA':
      return {
        category,
        radius: rng.range(91, 130),
        color: rng.pick(['#475569', '#52606D', '#4B5563', '#3F5462']),
        secondaryColor: rng.pick(['#CBD5E1', '#94A3B8', '#86A397', '#7F9C90']),
        atmosphereColor: 'rgba(186, 230, 253, 0.36)',
        hasRings: false,
        ringBands: [],
      };
    case 'GLACIAL':
      return {
        category,
        radius: rng.range(88, 125),
        color: rng.pick(['#1E3A8A', '#1D4ED8', '#0369A1']),
        secondaryColor: rng.pick(['#F0F9FF', '#E0F2FE', '#BAE6FD']),
        atmosphereColor: 'rgba(186, 230, 253, 0.44)',
        hasRings: false,
        ringBands: [],
      };
    case 'HYDROCARBON':
      return {
        category,
        radius: rng.range(86, 120),
        color: rng.pick(['#B45309', '#C26D24', '#9A4E1C']),
        secondaryColor: rng.pick(['#1E1B18', '#292524', '#F59E0B']),
        atmosphereColor: 'rgba(245, 158, 11, 0.48)',
        hasRings: false,
        ringBands: [],
      };
    case 'HOT_JUPITER': {
      const hasRings = rng.chance(0.28);
      return {
        category,
        radius: rng.range(155, 210),
        color: rng.pick(['#7F1D1D', '#881337', '#6B2139', '#7C2D12']),
        secondaryColor: rng.pick(['#FB923C', '#F97316', '#F43F5E', '#FBBF24']),
        atmosphereColor: 'rgba(251, 146, 60, 0.42)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'GAS_GIANT': {
      const hasRings = rng.chance(0.66);
      return {
        category,
        radius: rng.range(182, 254),
        color: rng.pick(['#C67D3B', '#B48A64', '#A86E44', '#9C7A5B']),
        secondaryColor: rng.pick(['#FDE68A', '#E2C6A8', '#FDBA74', '#E5D3B3']),
        atmosphereColor: 'rgba(253, 224, 155, 0.32)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'STORM_GIANT': {
      const hasRings = rng.chance(0.45);
      return {
        category,
        radius: rng.range(160, 215),
        color: rng.pick(['#1E1B4B', '#1E293B', '#27264D']),
        secondaryColor: rng.pick(['#60A5FA', '#818CF8', '#38BDF8']),
        atmosphereColor: 'rgba(96, 165, 250, 0.44)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'HAZE_GIANT': {
      const hasRings = rng.chance(0.42);
      return {
        category,
        radius: rng.range(108, 144),
        color: rng.pick(['#6D597A', '#5B6C8A', '#7C658C', '#4A7C82']),
        secondaryColor: rng.pick(['#D8B4FE', '#C4B5FD', '#99F6E4', '#E9D5FF']),
        atmosphereColor: 'rgba(196, 181, 253, 0.42)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'PALE_GIANT': {
      const hasRings = rng.chance(0.72);
      return {
        category,
        radius: rng.range(150, 208),
        color: rng.pick(['#CBD5E1', '#D8DEE9', '#CFD8DC']),
        secondaryColor: rng.pick(['#F8FAFC', '#F1F5F9', '#E2E8F0']),
        atmosphereColor: 'rgba(241, 245, 249, 0.42)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'ICE_GIANT': {
      const hasRings = rng.chance(0.58);
      return {
        category,
        radius: rng.range(158, 211),
        color: rng.pick(['#38BDF8', '#6366F1', '#0EA5E9', '#60A5FA']),
        secondaryColor: rng.pick(['#BAE6FD', '#C7D2FE', '#E0F2FE', '#93C5FD']),
        atmosphereColor: 'rgba(147, 197, 253, 0.36)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'RINGED_DWARF':
      return {
        category,
        radius: rng.range(75, 88),
        color: rng.pick(['#8B8580', '#7E828C', '#948B82', '#7C8594']),
        secondaryColor: rng.pick(['#CBD5E1', '#D6D3D1', '#A8A29E', '#B8C4D4']),
        atmosphereColor: null,
        hasRings: true,
        ringBands: buildMultiRings(rng, category),
      };
    case 'CRYSTALLINE': {
      const hasRings = rng.chance(0.45);
      return {
        category,
        radius: rng.range(76, 106),
        color: rng.pick(['#5B21B6', '#6D28D9', '#86198F', '#312E81']),
        secondaryColor: rng.pick(['#F0ABFC', '#E879F9', '#A5F3FC', '#C4B5FD']),
        atmosphereColor: 'rgba(232, 121, 249, 0.44)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'FROZEN':
      return {
        category,
        radius: rng.range(82, 119),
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
  isExoticSystem = false,
): PlanetAppearance {
  if (archetype === 'FORGE_SYSTEM') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.28
        ? 'VOLCANIC'
        : r < 0.48
          ? 'MAGMA_OCEAN'
          : r < 0.68
            ? 'SCORCHED'
            : r < 0.8
              ? 'ASH'
              : r < 0.9
                ? 'CARBON'
                : 'TOXIC';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'BELT_CLUSTER') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.2
        ? 'SCORCHED'
        : r < 0.38
          ? 'ARID'
          : r < 0.54
            ? 'RINGED_DWARF'
            : r < 0.68
              ? 'SHATTERED'
              : r < 0.8
                ? 'CARBON'
                : r < 0.9
                  ? 'ASH'
                  : r < 0.95
                    ? 'VOLCANIC'
                    : 'TOXIC';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'SHIP_GRAVEYARD') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.26
        ? 'FROZEN'
        : r < 0.48
          ? 'SCORCHED'
          : r < 0.68
            ? 'ASH'
            : r < 0.84
              ? 'SHATTERED'
              : r < 0.94
                ? 'RINGED_DWARF'
                : 'CARBON';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'RELIC_ANOMALY') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.24
        ? 'FROZEN'
        : r < 0.46
          ? 'CRYSTALLINE'
          : r < 0.64
            ? 'SHATTERED'
            : r < 0.8
              ? 'SCORCHED'
              : r < 0.92
                ? 'RINGED_DWARF'
                : 'CARBON';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (archetype === 'BIO_SANCTUARY') {
    const r = rng.next();
    const category: PlanetCategory =
      r < 0.18
        ? 'OCEANIC'
        : r < 0.36
          ? 'VERDANT'
          : r < 0.52
            ? 'ARCHIPELAGO'
            : r < 0.66
              ? 'BIOLUMINESCENT'
              : r < 0.78
                ? 'BOG'
                : r < 0.88
                  ? 'TERRAN'
                  : r < 0.94
                    ? 'HAZE_GIANT'
                    : r < 0.97
                      ? 'GAS_GIANT'
                      : 'ICE_GIANT';
    return buildPlanetAppearanceForCategory(rng, category);
  }

  if (isExoticSystem && rng.chance(0.28)) {
    return buildPlanetAppearanceForCategory(rng, 'CRYSTALLINE');
  }

  const effectiveLum = Math.max(0.14, totalLuminosity);
  const insolation =
    (Math.sqrt(effectiveLum) * 4000) / Math.max(875, orbitRadius);

  let category: PlanetCategory;
  const r = rng.next();
  if (insolation >= 2.25) {
    category =
      r < 0.26
        ? 'VOLCANIC'
        : r < 0.44
          ? 'MAGMA_OCEAN'
          : r < 0.66
            ? 'SCORCHED'
            : r < 0.8
              ? 'HOT_JUPITER'
              : r < 0.9
                ? 'CARBON'
                : r < 0.96
                  ? 'ASH'
                  : 'TOXIC';
  } else if (insolation >= 1.38) {
    category =
      r < 0.14
        ? 'SCORCHED'
        : r < 0.28
          ? 'ARID'
          : r < 0.39
            ? 'ALKALI'
            : r < 0.51
              ? 'TOXIC'
              : r < 0.61
                ? 'SAVANNA'
                : r < 0.7
                  ? 'EYEBALL'
                  : r < 0.79
                    ? 'ASH'
                    : r < 0.86
                      ? 'CARBON'
                      : r < 0.92
                        ? 'HOT_JUPITER'
                        : r < 0.96
                          ? 'SHATTERED'
                          : 'VOLCANIC';
  } else if (insolation >= 0.78) {
    category =
      r < 0.16
        ? 'TERRAN'
        : r < 0.29
          ? 'OCEANIC'
          : r < 0.41
            ? 'ARCHIPELAGO'
            : r < 0.52
              ? 'VERDANT'
              : r < 0.62
                ? 'SAVANNA'
                : r < 0.71
                  ? 'BOG'
                  : r < 0.78
                    ? 'ARID'
                    : r < 0.84
                      ? 'ALKALI'
                      : r < 0.89
                        ? 'EYEBALL'
                        : r < 0.95
                          ? 'BIOLUMINESCENT'
                          : 'TOXIC';
  } else if (insolation >= 0.42) {
    category =
      r < 0.22
        ? 'GAS_GIANT'
        : r < 0.36
          ? 'STORM_GIANT'
          : r < 0.52
            ? 'HAZE_GIANT'
            : r < 0.64
              ? 'PALE_GIANT'
              : r < 0.76
                ? 'ICE_GIANT'
                : r < 0.84
                  ? 'TUNDRA'
                  : r < 0.91
                    ? 'GLACIAL'
                    : r < 0.96
                      ? 'HYDROCARBON'
                      : r < 0.98
                        ? 'ARID'
                        : 'CRYSTALLINE';
  } else if (insolation >= 0.24) {
    category =
      r < 0.18
        ? 'ICE_GIANT'
        : r < 0.32
          ? 'PALE_GIANT'
          : r < 0.44
            ? 'STORM_GIANT'
            : r < 0.56
              ? 'GAS_GIANT'
              : r < 0.68
                ? 'HAZE_GIANT'
                : r < 0.78
                  ? 'HYDROCARBON'
                  : r < 0.86
                    ? 'FROZEN'
                    : r < 0.92
                      ? 'RINGED_DWARF'
                      : r < 0.96
                        ? 'GLACIAL'
                        : r < 0.98
                          ? 'TUNDRA'
                          : 'CRYSTALLINE';
  } else {
    category =
      r < 0.36
        ? 'FROZEN'
        : r < 0.54
          ? 'HYDROCARBON'
          : r < 0.72
            ? 'RINGED_DWARF'
            : r < 0.86
              ? 'PALE_GIANT'
              : r < 0.96
                ? 'ICE_GIANT'
                : 'CRYSTALLINE';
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

  const tierRoll = rng.next();
  let singularityClass: 'STELLAR' | 'MASSIVE' | 'SUPERMASSIVE';
  let radius: number;
  let gravityRadius: number;
  let gravityStrength: number;
  let tidalDamageScale: number;
  let color: string;
  let glowColor: string;

  if (tierRoll < 0.45) {
    singularityClass = 'STELLAR';
    radius = rng.range(95, 145);
    gravityRadius = Math.round(radius * rng.range(18, 22));
    gravityStrength = Math.round(rng.range(190, 270));
    tidalDamageScale = Number(rng.range(0.8, 1.05).toFixed(2));
    color = '#F59E0B';
    glowColor = 'rgba(245, 158, 11, 0.56)';
  } else if (tierRoll < 0.8) {
    singularityClass = 'MASSIVE';
    radius = rng.range(170, 260);
    gravityRadius = Math.round(radius * rng.range(17, 21));
    gravityStrength = Math.round(rng.range(290, 410));
    tidalDamageScale = Number(rng.range(1.25, 1.7).toFixed(2));
    color = '#F97316';
    glowColor = 'rgba(249, 115, 22, 0.62)';
  } else {
    singularityClass = 'SUPERMASSIVE';
    radius = rng.range(300, 440);
    gravityRadius = Math.round(radius * rng.range(15, 18.5));
    gravityStrength = Math.round(rng.range(430, 590));
    tidalDamageScale = Number(rng.range(1.85, 2.5).toFixed(2));
    color = '#FB923C';
    glowColor = 'rgba(234, 88, 12, 0.72)';
  }

  return {
    id: `${key}-star-0`,
    name: `${name} Singularity`,
    objectKind: 'BLACK_HOLE',
    spectralClass: null,
    luminosity: 0.32,
    radius,
    color,
    coreColor: '#02040A',
    glowColor,
    orbitRadius: 0,
    orbitSpeed: 0,
    initialAngle: 0,
    gravityRadius,
    gravityStrength,
    singularityClass,
    tidalDamageScale,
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
  if (isStarter) {
    return resolveStartingSectorTheme(config) === 'FRONTIER_BELT'
      ? 'BELT_CLUSTER'
      : 'FRONTIER_STANDARD';
  }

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
  const frontierWeight = 0.86;
  const beltWeight =
    (regionKind === 'GALACTIC_VOID' ? 0.025 : 0.105) * starScale;
  const graveyardWeight =
    salvageFrequency <= 0.001
      ? 0
      : (regionKind === 'GALACTIC_VOID' ? 0.105 : 0.07) *
        Math.min(1.85, Math.max(0.3, salvageFrequency));
  const forgeWeight =
    (regionKind === 'STAR_CLUSTER'
      ? 0.095
      : regionKind === 'GALACTIC_VOID'
        ? 0.015
        : 0.065) * starScale;
  const bioWeight =
    lifeRarity <= 0.001 || nebulaCoverage <= 0.001
      ? 0
      : (nebula.isNebula ? 0.1 : 0.05) *
        Math.min(1.6, Math.max(0.4, lifeRarity));
  const relicWeight =
    exoticFrequency <= 0.001
      ? 0
      : (regionKind === 'GALACTIC_VOID'
          ? 0.035
          : isDeepFringe
            ? 0.065
            : 0.05) * Math.min(1.75, Math.max(0.35, exoticFrequency));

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
  hotStars: StarData[],
  icyPlanets: PlanetData[],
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

  if (species === 'GLACIAL_NAUTILUS') {
    const hostPlanet = icyPlanets.length > 0 ? bioRng.pick(icyPlanets) : undefined;
    return {
      id: `${key}-bio-nautilus`,
      species: 'GLACIAL_NAUTILUS',
      seed: spawnSeed,
      count: archetype === 'BIO_SANCTUARY' ? bioRng.int(3, 5) : bioRng.int(2, 4),
      ...(hostPlanet ? { hostPlanetId: hostPlanet.id } : {}),
    };
  }

  if (species === 'PRISM_STRIDER') {
    return {
      id: `${key}-bio-strider`,
      species: 'PRISM_STRIDER',
      seed: spawnSeed,
      count: archetype === 'BIO_SANCTUARY' ? bioRng.int(2, 4) : bioRng.int(2, 3),
    };
  }

  if (species === 'SOLAR_DRIFTER') {
    const hostStarPool = hotStars.length > 0 ? hotStars : warmStars;
    if (hostStarPool.length === 0) return null;
    const hostStar = bioRng.pick(hostStarPool);
    return {
      id: `${key}-bio-drifter`,
      species: 'SOLAR_DRIFTER',
      seed: spawnSeed,
      count: archetype === 'BIO_SANCTUARY' ? bioRng.int(4, 6) : bioRng.int(3, 5),
      hostStarId: hostStar.id,
    };
  }

  return {
    id: `${key}-bio-jelly`,
    species: 'AETHER_JELLY',
    seed: spawnSeed,
    count: archetype === 'BIO_SANCTUARY' ? bioRng.int(3, 5) : bioRng.int(2, 5),
  };
}

const ICY_PLANET_CATEGORIES = new Set<PlanetCategory>([
  'GLACIAL',
  'FROZEN',
  'TUNDRA',
  'ICE_GIANT',
  'RINGED_DWARF',
  'CRYSTALLINE',
]);

/**
 * Deterministic biome-weighted spaceborne life generator (~18-26% of sectors overall,
 * plus guaranteed multi-species spawns in BIO_SANCTUARY sectors).
 */
function rollBiomeSpaceborneLife(
  sectorSeed: number,
  key: string,
  kind: SectorKind,
  archetype: SystemArchetype,
  regionKind: GalacticRegionKind,
  stars: StarData[],
  planets: PlanetData[],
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
  const hotStars = stars.filter(
    (s) =>
      s.objectKind === 'MAIN_SEQUENCE' &&
      (s.spectralClass === 'O' ||
        s.spectralClass === 'B' ||
        s.spectralClass === 'A'),
  );
  const icyPlanets = planets.filter((p) => ICY_PLANET_CATEGORIES.has(p.category));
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
      hotStars,
      icyPlanets,
      primaryBelt,
      archetype,
    );
    if (leviathan) spawns.push(leviathan);

    const secondaryPool: BioSpeciesKind[] = ['PRISM_STRIDER', 'AETHER_JELLY'];
    if (warmStars.length > 0) secondaryPool.push('CORONA_MANTA');
    if (hotStars.length > 0 || warmStars.length > 0) {
      secondaryPool.push('SOLAR_DRIFTER');
    }
    if (icyPlanets.length > 0) secondaryPool.push('GLACIAL_NAUTILUS');
    if (primaryBelt && primaryBelt.asteroids.length >= 2) {
      secondaryPool.push('ASTEROID_SWARMER');
    }

    // Shuffle secondary pool deterministically and spawn 1-2 additional species
    for (let i = secondaryPool.length - 1; i > 0; i--) {
      const j = bioRng.int(0, i);
      const tmp = secondaryPool[i];
      secondaryPool[i] = secondaryPool[j];
      secondaryPool[j] = tmp;
    }

    const extraCount =
      secondaryPool.length >= 2 && bioRng.chance(0.6) ? 2 : 1;
    for (let i = 0; i < Math.min(extraCount, secondaryPool.length); i++) {
      const entry = buildBioSpawnEntry(
        bioRng,
        key,
        secondaryPool[i],
        warmStars,
        hotStars,
        icyPlanets,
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
    eligible.push({ species: 'PRISM_STRIDER', chance: 0.15 });
  } else if (regionKind === 'STAR_CLUSTER') {
    eligible.push({ species: 'PRISM_STRIDER', chance: 0.12 });
  }
  if (warmStars.length > 0) {
    eligible.push({ species: 'CORONA_MANTA', chance: 0.12 });
  }
  if (hotStars.length > 0 || archetype === 'FORGE_SYSTEM') {
    eligible.push({ species: 'SOLAR_DRIFTER', chance: 0.16 });
  }
  if (icyPlanets.length > 0) {
    eligible.push({ species: 'GLACIAL_NAUTILUS', chance: 0.15 });
  }
  if (primaryBelt && primaryBelt.asteroids.length >= 2) {
    eligible.push({ species: 'ASTEROID_SWARMER', chance: 0.14 });
  }

  const isStarlessVoid = kind === 'DEEP_SPACE' && stars.length === 0;
  const isExoticRemnant = kind === 'EXOTIC_SYSTEM';
  if (isStarlessVoid || isExoticRemnant) {
    eligible.push({ species: 'AETHER_JELLY', chance: 0.14 });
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
    hotStars,
    icyPlanets,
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
  systemCenter: Vec2,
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
    const clampedPos = clampPointToHex(
      systemCenter.x + Math.cos(angle) * dist,
      systemCenter.y + Math.sin(angle) * dist,
      SECTOR_HEX_APOTHEM - outerRadius - 500,
    );
    return [
      {
        id: `${key}-phen-snr`,
        kind: 'SUPERNOVA_REMNANT',
        name: `${sectorName} Remnant`,
        x: clampedPos.x,
        y: clampedPos.y,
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
        x: systemCenter.x,
        y: systemCenter.y,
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
    const clampedPos = clampPointToHex(
      systemCenter.x + Math.cos(angle) * dist,
      systemCenter.y + Math.sin(angle) * dist,
      SECTOR_HEX_APOTHEM - outerRadius - 500,
    );
    return [
      {
        id: `${key}-phen-ionstorm`,
        kind: 'ION_STORM',
        name: `${sectorName} Ion Storm`,
        x: clampedPos.x,
        y: clampedPos.y,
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
      x: systemCenter.x,
      y: systemCenter.y,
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
  const startTheme = isStarter
    ? resolveStartingSectorTheme(effectiveConfig)
    : 'BALANCED';

  const {
    regionKind: sampledRegionKind,
    macroField,
    nebula: sampledNebula,
  } = sampleGalacticFields(
    globalSeed,
    gridX,
    gridY,
    effectiveConfig,
  );
  const regionKind: GalacticRegionKind =
    isStarter && startTheme === 'QUIET_VOID'
      ? 'GALACTIC_VOID'
      : sampledRegionKind;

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

  if (isStarter && startTheme === 'NEBULA_EDGE') {
    nebula.isNebula = true;
    if (!sampledNebula.isNebula || nebula.intensity < 0.62) {
      const startNebulaRng = new SeededRng((seed ^ 0x4e454245) >>> 0);
      const startPalette = startNebulaRng.pick(BIO_SANCTUARY_PALETTES);
      nebula.rgb = startPalette.rgb;
      nebula.secondaryRgb = startPalette.secondaryRgb;
      nebula.tintHex = startPalette.tintHex;
      nebula.intensity = Math.max(nebula.intensity, 0.72);
    }
  } else if (isStarter && startTheme === 'QUIET_VOID') {
    nebula.isNebula = false;
    nebula.intensity = 0;
  }

  // Outer galactic fringes & deep intergalactic voids yield higher exotic remnant rates anywhere in space
  const isDeepFringe = macroField < 0.43;

  let kind: SectorKind;
  if (archetype === 'FRONTIER_STANDARD') {
    let baseSingle = 0.17;
    let baseMulti = 0.035;
    let baseExotic = 0.02;

    if (regionKind === 'STAR_CLUSTER') {
      baseSingle = 0.3;
      baseMulti = 0.08;
      baseExotic = isDeepFringe ? 0.035 : 0.02;
    } else if (regionKind === 'GALACTIC_VOID') {
      baseSingle = 0.07;
      baseMulti = 0.015;
      baseExotic = isDeepFringe ? 0.06 : 0.04;
    } else if (isDeepFringe) {
      baseExotic = 0.05;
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
  const systemCenter = computeSystemCenterOffset(seed, kind);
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

  for (const star of stars) {
    star.centerX = systemCenter.x;
    star.centerY = systemCenter.y;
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
        kind === 'EXOTIC_SYSTEM',
      );
      const orbitDirection = rng.chance(0.92) ? 1 : -1;
      const orbitSpeed =
        orbitDirection *
        (18 / Math.pow(orbitRadius, 0.88)) *
        rng.range(0.85, 1.18);
      const initialAngle = rng.range(0, Math.PI * 2);

      const isGiant =
        appearance.category === 'GAS_GIANT' ||
        appearance.category === 'STORM_GIANT' ||
        appearance.category === 'ICE_GIANT' ||
        appearance.category === 'HAZE_GIANT' ||
        appearance.category === 'PALE_GIANT' ||
        appearance.category === 'HOT_JUPITER';
      const maxMoons = isGiant
        ? 3
        : appearance.category === 'TERRAN' ||
            appearance.category === 'ARCHIPELAGO' ||
            appearance.category === 'OCEANIC' ||
            appearance.category === 'VERDANT' ||
            appearance.category === 'BOG' ||
            appearance.category === 'BIOLUMINESCENT' ||
            appearance.category === 'SAVANNA' ||
            appearance.category === 'TUNDRA' ||
            appearance.category === 'GLACIAL'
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
          m * rng.range(111, 162) +
          rng.range(46, 78);
        farthestMoonOrbit = Math.max(farthestMoonOrbit, moonOrbit);
        const moonSeed = hashStringToSeed(`${globalSeed}::MOON::${key}::${i}::${m}`);
        const moonRng = new SeededRng(moonSeed);
        const moonSpec = pickMoonAppearance(
          moonRng,
          appearance.category,
          archetype,
        );
        moons.push({
          id: `${key}-p${i}-m${m}`,
          name: `${name} ${planetOrdinal}${MOON_LETTERS[m]}`,
          seed: moonSeed,
          category: moonSpec.category,
          radius: moonSpec.radius,
          orbitRadius: moonOrbit,
          orbitSpeed:
            ((rng.chance(0.85) ? 1 : -1) * rng.range(0.22, 0.48)) / (m + 1),
          initialAngle: rng.range(0, Math.PI * 2),
          color: moonSpec.color,
          atmosphereColor: moonSpec.atmosphereColor,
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
        const rogueApp = pickRoguePlanetAppearance(rng);
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Rogue World ${stemCode(rng)}`,
          kind: poiKind,
          rogueCategory: rogueApp.rogueCategory,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rogueApp.radius,
          seed: poiSeed,
          pulseSpeed: rng.range(0.8, 1.3),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: rogueApp.color,
          secondaryColor: rogueApp.secondaryColor,
          axisTilt: rogueApp.axisTilt,
          hasRings: rogueApp.hasRings,
          ringTilt: rogueApp.ringTilt,
          ringBands: rogueApp.ringBands,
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

  for (const planet of planets) {
    planet.centerX = systemCenter.x;
    planet.centerY = systemCenter.y;
  }
  for (const belt of asteroidBelts) {
    for (const ast of belt.asteroids) {
      ast.centerX = systemCenter.x;
      ast.centerY = systemCenter.y;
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
    const clampedPos = clampPointToHex(
      systemCenter.x + Math.cos(angle) * dist,
      systemCenter.y + Math.sin(angle) * dist,
      SECTOR_HEX_APOTHEM - 1200,
    );
    pois.push({
      id: `${key}-poi-sanctuary-pocket`,
      name: `Sanctuary Pocket ${stemCode(pocketRng)}`,
      kind: 'DENSE_NEBULA_POCKET',
      x: clampedPos.x,
      y: clampedPos.y,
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
      const clampedPos = clampPointToHex(
        systemCenter.x + Math.cos(angle) * dist,
        systemCenter.y + Math.sin(angle) * dist,
        SECTOR_HEX_APOTHEM - 1200,
      );
      pois.push({
        id: `${key}-ruins-${rIdx}`,
        name: `${ruinsRng.pick(ANCIENT_RUINS_PREFIXES)} ${stemCode(ruinsRng)}`,
        kind: 'ANCIENT_RUINS',
        x: clampedPos.x,
        y: clampedPos.y,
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
    regionKind,
    stars,
    planets,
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
    systemCenter,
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
    systemCenter,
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

  const { voidgate, fallenVoidgateWreck } = rollSectorVoidgateRelics(
    seed,
    key,
    kind,
    archetype,
    regionKind,
    stars,
    planets,
    systemCenter,
  );

  const leisureStation = rollSectorLeisureStation({
    sectorSeed: seed,
    sectorKey: key,
    gridX,
    gridY,
    kind,
    regionKind,
    hazardClass,
    stars,
    planets,
    systemCenter,
    voidgate,
  });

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
    systemCenter,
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
    voidgate,
    fallenVoidgateWreck,
    leisureStation,
  };
}
