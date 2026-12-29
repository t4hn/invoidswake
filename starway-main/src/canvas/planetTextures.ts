import {
  DeepSpacePoiData,
  PlanetCategory,
  PlanetData,
  RoguePlanetCategory,
} from '../types/universe';
import { fbm2D, SeededRng } from '../simulation/prng';
import { setLruMapEntry } from './utils';

export type RgbTriplet = readonly [number, number, number];

export interface BakedPlanetTextures {
  surfaceCanvas: HTMLCanvasElement;
  cloudCanvas: HTMLCanvasElement | null;
  emissiveCanvas: HTMLCanvasElement | null;
}

export interface CachedRinglet {
  scale: number;
  widthScale: number;
  color: string;
  alpha: number;
  glintWeight: number;
}

export interface CityLightDot {
  /** Normalized planet-local coordinates in [-1..1] before axisTilt. */
  xNorm: number;
  yNorm: number;
  radiusNorm: number;
  warmth: number; // 0 = pale gold, 1 = deep amber
  twinklePhase: number;
  twinkleSpeed: number;
  isHub: boolean;
}

export interface PlanetAtmosphereProfile {
  hasAtmosphere: boolean;
  twilightRgb: RgbTriplet;
  twilightOpacity: number;
  fresnelRgb: RgbTriplet;
  fresnelOpacity: number;
  hasAurora: boolean;
  auroraPrimaryRgb: RgbTriplet;
  auroraSecondaryRgb: RgbTriplet;
  auroraIntensity: number;
}

const PLANET_TEX_SIZE = 256;
const MAX_CACHED_PLANETS = 36;

const bakedPlanetCache = new Map<number, BakedPlanetTextures>();
const planetRingletCache = new Map<number, CachedRinglet[]>();
const planetCityLightCache = new Map<number, CityLightDot[]>();

const ATMOSPHERE_PROFILES: Record<PlanetCategory, PlanetAtmosphereProfile> = {
  TERRAN: {
    hasAtmosphere: true,
    twilightRgb: [251, 146, 60],
    twilightOpacity: 0.36,
    fresnelRgb: [125, 211, 252],
    fresnelOpacity: 0.72,
    hasAurora: true,
    auroraPrimaryRgb: [52, 211, 153],
    auroraSecondaryRgb: [56, 189, 248],
    auroraIntensity: 0.42,
  },
  ARCHIPELAGO: {
    hasAtmosphere: true,
    twilightRgb: [251, 146, 60],
    twilightOpacity: 0.34,
    fresnelRgb: [103, 232, 249],
    fresnelOpacity: 0.74,
    hasAurora: true,
    auroraPrimaryRgb: [45, 212, 191],
    auroraSecondaryRgb: [56, 189, 248],
    auroraIntensity: 0.34,
  },
  VERDANT: {
    hasAtmosphere: true,
    twilightRgb: [251, 191, 36],
    twilightOpacity: 0.34,
    fresnelRgb: [110, 231, 183],
    fresnelOpacity: 0.72,
    hasAurora: true,
    auroraPrimaryRgb: [52, 211, 153],
    auroraSecondaryRgb: [163, 230, 53],
    auroraIntensity: 0.36,
  },
  BOG: {
    hasAtmosphere: true,
    twilightRgb: [163, 230, 53],
    twilightOpacity: 0.28,
    fresnelRgb: [134, 239, 172],
    fresnelOpacity: 0.58,
    hasAurora: false,
    auroraPrimaryRgb: [134, 239, 172],
    auroraSecondaryRgb: [74, 222, 128],
    auroraIntensity: 0,
  },
  BIOLUMINESCENT: {
    hasAtmosphere: true,
    twilightRgb: [168, 85, 247],
    twilightOpacity: 0.4,
    fresnelRgb: [56, 189, 248],
    fresnelOpacity: 0.76,
    hasAurora: true,
    auroraPrimaryRgb: [34, 211, 238],
    auroraSecondaryRgb: [192, 132, 252],
    auroraIntensity: 0.54,
  },
  OCEANIC: {
    hasAtmosphere: true,
    twilightRgb: [56, 189, 248],
    twilightOpacity: 0.34,
    fresnelRgb: [103, 232, 249],
    fresnelOpacity: 0.76,
    hasAurora: true,
    auroraPrimaryRgb: [45, 212, 191],
    auroraSecondaryRgb: [125, 211, 252],
    auroraIntensity: 0.36,
  },
  SAVANNA: {
    hasAtmosphere: true,
    twilightRgb: [249, 115, 22],
    twilightOpacity: 0.34,
    fresnelRgb: [253, 224, 155],
    fresnelOpacity: 0.56,
    hasAurora: false,
    auroraPrimaryRgb: [251, 191, 36],
    auroraSecondaryRgb: [251, 146, 60],
    auroraIntensity: 0,
  },
  TUNDRA: {
    hasAtmosphere: true,
    twilightRgb: [147, 197, 253],
    twilightOpacity: 0.28,
    fresnelRgb: [186, 230, 253],
    fresnelOpacity: 0.56,
    hasAurora: true,
    auroraPrimaryRgb: [56, 189, 248],
    auroraSecondaryRgb: [167, 139, 250],
    auroraIntensity: 0.45,
  },
  GLACIAL: {
    hasAtmosphere: true,
    twilightRgb: [147, 197, 253],
    twilightOpacity: 0.3,
    fresnelRgb: [224, 242, 254],
    fresnelOpacity: 0.68,
    hasAurora: true,
    auroraPrimaryRgb: [56, 189, 248],
    auroraSecondaryRgb: [129, 140, 248],
    auroraIntensity: 0.48,
  },
  EYEBALL: {
    hasAtmosphere: true,
    twilightRgb: [251, 146, 60],
    twilightOpacity: 0.34,
    fresnelRgb: [186, 230, 253],
    fresnelOpacity: 0.6,
    hasAurora: true,
    auroraPrimaryRgb: [56, 189, 248],
    auroraSecondaryRgb: [251, 146, 60],
    auroraIntensity: 0.34,
  },
  ALKALI: {
    hasAtmosphere: true,
    twilightRgb: [245, 198, 158],
    twilightOpacity: 0.26,
    fresnelRgb: [232, 224, 206],
    fresnelOpacity: 0.44,
    hasAurora: false,
    auroraPrimaryRgb: [94, 234, 212],
    auroraSecondaryRgb: [245, 208, 181],
    auroraIntensity: 0,
  },
  HYDROCARBON: {
    hasAtmosphere: true,
    twilightRgb: [234, 88, 12],
    twilightOpacity: 0.42,
    fresnelRgb: [251, 191, 36],
    fresnelOpacity: 0.78,
    hasAurora: false,
    auroraPrimaryRgb: [251, 191, 36],
    auroraSecondaryRgb: [234, 88, 12],
    auroraIntensity: 0,
  },
  HOT_JUPITER: {
    hasAtmosphere: true,
    twilightRgb: [244, 63, 94],
    twilightOpacity: 0.42,
    fresnelRgb: [251, 146, 60],
    fresnelOpacity: 0.66,
    hasAurora: true,
    auroraPrimaryRgb: [251, 113, 133],
    auroraSecondaryRgb: [251, 191, 36],
    auroraIntensity: 0.42,
  },
  GAS_GIANT: {
    hasAtmosphere: true,
    twilightRgb: [245, 158, 11],
    twilightOpacity: 0.28,
    fresnelRgb: [253, 230, 138],
    fresnelOpacity: 0.54,
    hasAurora: true,
    auroraPrimaryRgb: [96, 165, 250],
    auroraSecondaryRgb: [192, 132, 252],
    auroraIntensity: 0.38,
  },
  STORM_GIANT: {
    hasAtmosphere: true,
    twilightRgb: [129, 140, 248],
    twilightOpacity: 0.36,
    fresnelRgb: [96, 165, 250],
    fresnelOpacity: 0.68,
    hasAurora: true,
    auroraPrimaryRgb: [56, 189, 248],
    auroraSecondaryRgb: [129, 140, 248],
    auroraIntensity: 0.56,
  },
  HAZE_GIANT: {
    hasAtmosphere: true,
    twilightRgb: [192, 132, 252],
    twilightOpacity: 0.36,
    fresnelRgb: [216, 180, 254],
    fresnelOpacity: 0.68,
    hasAurora: true,
    auroraPrimaryRgb: [192, 132, 252],
    auroraSecondaryRgb: [45, 212, 191],
    auroraIntensity: 0.4,
  },
  PALE_GIANT: {
    hasAtmosphere: true,
    twilightRgb: [203, 213, 225],
    twilightOpacity: 0.28,
    fresnelRgb: [248, 250, 252],
    fresnelOpacity: 0.62,
    hasAurora: true,
    auroraPrimaryRgb: [167, 243, 208],
    auroraSecondaryRgb: [226, 232, 240],
    auroraIntensity: 0.34,
  },
  ICE_GIANT: {
    hasAtmosphere: true,
    twilightRgb: [56, 189, 248],
    twilightOpacity: 0.32,
    fresnelRgb: [165, 243, 252],
    fresnelOpacity: 0.64,
    hasAurora: true,
    auroraPrimaryRgb: [129, 140, 248],
    auroraSecondaryRgb: [56, 189, 248],
    auroraIntensity: 0.44,
  },
  RINGED_DWARF: {
    hasAtmosphere: false,
    twilightRgb: [148, 163, 184],
    twilightOpacity: 0.08,
    fresnelRgb: [203, 213, 225],
    fresnelOpacity: 0.18,
    hasAurora: false,
    auroraPrimaryRgb: [148, 163, 184],
    auroraSecondaryRgb: [203, 213, 225],
    auroraIntensity: 0,
  },
  CRYSTALLINE: {
    hasAtmosphere: true,
    twilightRgb: [232, 121, 249],
    twilightOpacity: 0.36,
    fresnelRgb: [240, 171, 252],
    fresnelOpacity: 0.78,
    hasAurora: true,
    auroraPrimaryRgb: [232, 121, 249],
    auroraSecondaryRgb: [34, 211, 238],
    auroraIntensity: 0.52,
  },
  FROZEN: {
    hasAtmosphere: true,
    twilightRgb: [125, 211, 252],
    twilightOpacity: 0.2,
    fresnelRgb: [186, 230, 253],
    fresnelOpacity: 0.38,
    hasAurora: false,
    auroraPrimaryRgb: [125, 211, 252],
    auroraSecondaryRgb: [192, 132, 252],
    auroraIntensity: 0,
  },
  ARID: {
    hasAtmosphere: true,
    twilightRgb: [234, 88, 12],
    twilightOpacity: 0.26,
    fresnelRgb: [253, 186, 116],
    fresnelOpacity: 0.4,
    hasAurora: false,
    auroraPrimaryRgb: [251, 146, 60],
    auroraSecondaryRgb: [253, 224, 71],
    auroraIntensity: 0,
  },
  MAGMA_OCEAN: {
    hasAtmosphere: true,
    twilightRgb: [249, 115, 22],
    twilightOpacity: 0.44,
    fresnelRgb: [253, 186, 116],
    fresnelOpacity: 0.62,
    hasAurora: false,
    auroraPrimaryRgb: [249, 115, 22],
    auroraSecondaryRgb: [250, 204, 21],
    auroraIntensity: 0,
  },
  VOLCANIC: {
    hasAtmosphere: true,
    twilightRgb: [234, 88, 12],
    twilightOpacity: 0.24,
    fresnelRgb: [251, 146, 60],
    fresnelOpacity: 0.32,
    hasAurora: false,
    auroraPrimaryRgb: [251, 146, 60],
    auroraSecondaryRgb: [239, 68, 68],
    auroraIntensity: 0,
  },
  ASH: {
    hasAtmosphere: true,
    twilightRgb: [180, 83, 9],
    twilightOpacity: 0.24,
    fresnelRgb: [168, 162, 158],
    fresnelOpacity: 0.46,
    hasAurora: false,
    auroraPrimaryRgb: [168, 162, 158],
    auroraSecondaryRgb: [234, 88, 12],
    auroraIntensity: 0,
  },
  SHATTERED: {
    hasAtmosphere: false,
    twilightRgb: [234, 88, 12],
    twilightOpacity: 0.12,
    fresnelRgb: [251, 146, 60],
    fresnelOpacity: 0.2,
    hasAurora: false,
    auroraPrimaryRgb: [249, 115, 22],
    auroraSecondaryRgb: [239, 68, 68],
    auroraIntensity: 0,
  },
  TOXIC: {
    hasAtmosphere: true,
    twilightRgb: [217, 249, 157],
    twilightOpacity: 0.4,
    fresnelRgb: [190, 242, 100],
    fresnelOpacity: 0.78,
    hasAurora: false,
    auroraPrimaryRgb: [163, 230, 53],
    auroraSecondaryRgb: [250, 204, 21],
    auroraIntensity: 0,
  },
  CARBON: {
    hasAtmosphere: true,
    twilightRgb: [148, 163, 184],
    twilightOpacity: 0.18,
    fresnelRgb: [203, 213, 225],
    fresnelOpacity: 0.3,
    hasAurora: false,
    auroraPrimaryRgb: [148, 163, 184],
    auroraSecondaryRgb: [226, 232, 240],
    auroraIntensity: 0,
  },
  SCORCHED: {
    hasAtmosphere: false,
    twilightRgb: [217, 119, 6],
    twilightOpacity: 0.14,
    fresnelRgb: [253, 186, 116],
    fresnelOpacity: 0.22,
    hasAurora: false,
    auroraPrimaryRgb: [251, 146, 60],
    auroraSecondaryRgb: [234, 88, 12],
    auroraIntensity: 0,
  },
};

export function getPlanetAtmosphereProfile(
  category: PlanetCategory,
): PlanetAtmosphereProfile {
  return ATMOSPHERE_PROFILES[category];
}

function parseHexColor(hex: string, fallback: RgbTriplet): RgbTriplet {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  return fallback;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mixRgb(
  a: RgbTriplet,
  b: RgbTriplet,
  t: number,
): [number, number, number] {
  const c = clamp01(t);
  return [
    Math.round(a[0] + (b[0] - a[0]) * c),
    Math.round(a[1] + (b[1] - a[1]) * c),
    Math.round(a[2] + (b[2] - a[2]) * c),
  ];
}

function scaleRgb(
  rgb: RgbTriplet,
  factor: number,
): [number, number, number] {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * factor))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * factor))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * factor))),
  ];
}

function projectSphere(nx: number, ny: number, dist: number): [number, number] {
  if (dist < 0.0001) return [0, 0];
  const clamped = Math.min(0.999, dist);
  const sphereR = Math.asin(clamped) / (Math.PI * 0.5);
  const s = sphereR / clamped;
  return [nx * s, ny * s];
}

interface CraterSpec {
  x: number;
  y: number;
  r: number;
  depth: number;
}

interface StormEyeSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
  swirl: number;
  color: RgbTriplet;
  coreColor: RgbTriplet;
}

/**
 * Evaluates deterministic continental elevation for TERRAN / OCEANIC planets at spherical
 * coordinates (sx, sy) so both the baked texture and Home Base city-light placement agree on coastlines.
 */
function sampleTerranElevation(
  sx: number,
  sy: number,
  seed: number,
): number {
  const warpX = fbm2D(sx * 2.1 + 3.7, sy * 2.1 - 1.9, (seed + 101) >>> 0, 3) - 0.5;
  const warpY = fbm2D(sx * 2.1 - 5.2, sy * 2.1 + 4.3, (seed + 211) >>> 0, 3) - 0.5;
  const wx = sx * 2.55 + warpX * 1.15;
  const wy = sy * 2.55 + warpY * 1.15;
  const base = fbm2D(wx + 7.1, wy - 3.4, (seed + 307) >>> 0, 5, 2.05, 0.52);
  const detail = fbm2D(wx * 2.6 - 2.3, wy * 2.6 + 6.1, (seed + 409) >>> 0, 3, 2.1, 0.5);
  return clamp01(base * 0.78 + detail * 0.22);
}

/**
 * Lazily bakes a planet's 256×256 procedural surface (plus optional cloud & emissive night-side
 * fissure layers) using deterministic fbm2D noise. Cached per planet.seed with a bounded LRU cap.
 */
export function getBakedPlanetTextures(
  planet: PlanetData,
): BakedPlanetTextures | null {
  const existing = bakedPlanetCache.get(planet.seed);
  if (existing) {
    // Refresh LRU order
    bakedPlanetCache.delete(planet.seed);
    bakedPlanetCache.set(planet.seed, existing);
    return existing;
  }
  if (typeof document === 'undefined') return null;

  const size = PLANET_TEX_SIZE;
  const half = size * 0.5;
  const invHalf = 1 / half;
  const seed = planet.seed >>> 0;
  const rng = new SeededRng(seed ^ 0x504c4e32);

  const surfaceCanvas = document.createElement('canvas');
  surfaceCanvas.width = size;
  surfaceCanvas.height = size;
  const sCtx = surfaceCanvas.getContext('2d');
  if (!sCtx) return null;
  const sImg = sCtx.createImageData(size, size);
  const sData = sImg.data;

  const needsClouds =
    planet.category === 'TERRAN' ||
    planet.category === 'ARCHIPELAGO' ||
    planet.category === 'VERDANT' ||
    planet.category === 'BOG' ||
    planet.category === 'BIOLUMINESCENT' ||
    planet.category === 'OCEANIC' ||
    planet.category === 'SAVANNA' ||
    planet.category === 'EYEBALL' ||
    planet.category === 'TUNDRA' ||
    planet.category === 'GLACIAL' ||
    planet.category === 'HYDROCARBON' ||
    planet.category === 'FROZEN' ||
    planet.category === 'TOXIC' ||
    planet.category === 'ASH';
  const needsEmissive =
    planet.category === 'MAGMA_OCEAN' ||
    planet.category === 'VOLCANIC' ||
    planet.category === 'SCORCHED' ||
    planet.category === 'ASH' ||
    planet.category === 'SHATTERED' ||
    planet.category === 'HOT_JUPITER' ||
    planet.category === 'STORM_GIANT' ||
    planet.category === 'CRYSTALLINE' ||
    planet.category === 'BIOLUMINESCENT';

  let cloudCanvas: HTMLCanvasElement | null = null;
  let cCtx: CanvasRenderingContext2D | null = null;
  let cImg: ImageData | null = null;
  if (needsClouds) {
    cloudCanvas = document.createElement('canvas');
    cloudCanvas.width = size;
    cloudCanvas.height = size;
    cCtx = cloudCanvas.getContext('2d');
    if (cCtx) cImg = cCtx.createImageData(size, size);
  }

  let emissiveCanvas: HTMLCanvasElement | null = null;
  let eCtx: CanvasRenderingContext2D | null = null;
  let eImg: ImageData | null = null;
  if (needsEmissive) {
    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = size;
    emissiveCanvas.height = size;
    eCtx = emissiveCanvas.getContext('2d');
    if (eCtx) eImg = eCtx.createImageData(size, size);
  }

  const baseRgb = parseHexColor(planet.color, [100, 116, 139]);
  const secRgb = parseHexColor(planet.secondaryColor, [71, 85, 105]);

  // Pre-generate deterministic craters for ARID / SCORCHED / VOLCANIC / CARBON / RINGED_DWARF worlds
  const craters: CraterSpec[] = [];
  if (
    planet.category === 'ARID' ||
    planet.category === 'SCORCHED' ||
    planet.category === 'VOLCANIC' ||
    planet.category === 'CARBON' ||
    planet.category === 'RINGED_DWARF'
  ) {
    const count =
      planet.category === 'RINGED_DWARF'
        ? rng.int(16, 24)
        : planet.category === 'ARID' || planet.category === 'CARBON'
          ? rng.int(12, 18)
          : rng.int(7, 11);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * 0.82;
      craters.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        r:
          planet.category === 'RINGED_DWARF'
            ? rng.range(0.05, 0.19)
            : rng.range(0.055, 0.165),
        depth: rng.range(0.55, 1.0),
      });
    }
  }

  // Pre-generate deterministic storm eyes for all giant categories
  const stormEyes: StormEyeSpec[] = [];
  const isGiantCategory =
    planet.category === 'GAS_GIANT' ||
    planet.category === 'STORM_GIANT' ||
    planet.category === 'ICE_GIANT' ||
    planet.category === 'HAZE_GIANT' ||
    planet.category === 'PALE_GIANT' ||
    planet.category === 'HOT_JUPITER';
  if (isGiantCategory) {
    const count = planet.category === 'STORM_GIANT' ? rng.int(2, 3) : rng.int(1, 2);
    for (let i = 0; i < count; i++) {
      stormEyes.push({
        x: rng.range(-0.48, 0.48),
        y: rng.range(-0.44, 0.44),
        rx: rng.range(0.14, 0.24),
        ry: rng.range(0.08, 0.14),
        swirl: rng.range(1.6, 2.8) * (rng.chance(0.5) ? 1 : -1),
        color:
          planet.category === 'HOT_JUPITER'
            ? ([225, 29, 72] as const)
            : planet.category === 'STORM_GIANT'
              ? ([59, 130, 246] as const)
              : planet.category === 'PALE_GIANT'
                ? ([148, 163, 184] as const)
                : planet.category === 'HAZE_GIANT'
                  ? ([126, 98, 168] as const)
                  : planet.category === 'GAS_GIANT'
                    ? ([217, 95, 36] as const)
                    : ([30, 64, 175] as const),
        coreColor:
          planet.category === 'HOT_JUPITER'
            ? ([254, 240, 138] as const)
            : planet.category === 'STORM_GIANT'
              ? ([224, 242, 254] as const)
              : planet.category === 'PALE_GIANT'
                ? ([255, 255, 255] as const)
                : planet.category === 'HAZE_GIANT'
                  ? ([233, 213, 255] as const)
                  : planet.category === 'GAS_GIANT'
                    ? ([254, 215, 170] as const)
                    : ([186, 230, 253] as const),
      });
    }
  }

  const bandFreq =
    planet.category === 'HAZE_GIANT' || planet.category === 'PALE_GIANT'
      ? rng.range(6.8, 10.2)
      : rng.range(9.5, 14.5);
  const bandPhase = rng.range(0, Math.PI * 2);
  const polarCapThreshold =
    planet.category === 'GLACIAL'
      ? rng.range(0.5, 0.6)
      : planet.category === 'TUNDRA'
        ? rng.range(0.56, 0.66)
        : planet.category === 'VERDANT' ||
            planet.category === 'ARCHIPELAGO' ||
            planet.category === 'BOG'
          ? rng.range(0.9, 0.96)
          : planet.category === 'SAVANNA' || planet.category === 'BIOLUMINESCENT'
            ? rng.range(0.86, 0.93)
            : planet.category === 'TERRAN'
              ? rng.range(0.76, 0.83)
              : rng.range(0.81, 0.88);
  const seaLevel =
    planet.category === 'OCEANIC'
      ? 0.655
      : planet.category === 'ARCHIPELAGO'
        ? 0.58
        : planet.category === 'BOG'
          ? 0.46
          : planet.category === 'BIOLUMINESCENT'
            ? 0.45
            : planet.category === 'GLACIAL'
              ? 0.44
              : planet.category === 'TUNDRA'
                ? 0.42
                : planet.category === 'VERDANT'
                  ? 0.36
                  : planet.category === 'SAVANNA'
                    ? 0.34
                    : 0.495;

  // Giant rich multi-stop atmospheric palettes
  const gasPalette: RgbTriplet[] =
    planet.category === 'HOT_JUPITER'
      ? [
          [42, 10, 22],
          [116, 22, 34],
          baseRgb,
          [194, 65, 12],
          secRgb,
          [254, 215, 130],
        ]
      : planet.category === 'STORM_GIANT'
        ? [
            [15, 23, 42],
            [30, 27, 75],
            baseRgb,
            [55, 65, 132],
            secRgb,
            [191, 219, 254],
          ]
        : planet.category === 'PALE_GIANT'
          ? [
              [148, 163, 184],
              baseRgb,
              [226, 232, 240],
              [203, 213, 225],
              secRgb,
              [255, 255, 255],
            ]
          : planet.category === 'HAZE_GIANT'
            ? [
                [62, 52, 86],
                baseRgb,
                [118, 102, 148],
                [92, 142, 152],
                secRgb,
                [224, 212, 246],
              ]
            : planet.category === 'GAS_GIANT'
              ? [
                  [116, 56, 26],
                  secRgb,
                  [217, 132, 62],
                  baseRgb,
                  [246, 224, 181],
                  [168, 92, 48],
                ]
              : [
                  [23, 52, 122],
                  secRgb,
                  [38, 128, 206],
                  baseRgb,
                  [178, 235, 252],
                  [56, 168, 224],
                ];

  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5 - half) * invHalf;
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - half) * invHalf;
      const dist = Math.hypot(nx, ny);
      const idx = (py * size + px) * 4;
      if (dist > 1.015) {
        sData[idx + 3] = 0;
        continue;
      }

      const [sx, sy] = projectSphere(nx, ny, dist);
      const edgeAlpha =
        dist > 0.985 ? Math.max(0, 1 - (dist - 0.985) / 0.03) : 1;
      const aByte = Math.round(edgeAlpha * 255);

      let rgb: [number, number, number] = [baseRgb[0], baseRgb[1], baseRgb[2]];

      if (
        planet.category === 'TERRAN' ||
        planet.category === 'ARCHIPELAGO' ||
        planet.category === 'OCEANIC' ||
        planet.category === 'VERDANT' ||
        planet.category === 'BOG' ||
        planet.category === 'BIOLUMINESCENT' ||
        planet.category === 'SAVANNA' ||
        planet.category === 'TUNDRA' ||
        planet.category === 'GLACIAL'
      ) {
        let elev = sampleTerranElevation(sx, sy, seed);
        if (planet.category === 'ARCHIPELAGO') {
          // Higher-frequency island chain ripples for scattered coral & emerald archipelagos
          const islandDetail = fbm2D(sx * 7.8 + 2.1, sy * 7.8 - 1.7, (seed + 547) >>> 0, 3);
          elev = elev * 0.72 + islandDetail * 0.34;
        }
        const moisture = fbm2D(
          sx * 3.1 - 4.4,
          sy * 3.1 + 2.8,
          (seed + 613) >>> 0,
          4,
        );
        const lat = Math.abs(sy);
        const iceNoise = fbm2D(
          sx * 5.2 + 1.1,
          sy * 5.2 - 3.3,
          (seed + 821) >>> 0,
          3,
        );
        const isPolarIce = lat + (iceNoise - 0.5) * 0.17 > polarCapThreshold;

        if (isPolarIce) {
          const snowShade = 0.88 + iceNoise * 0.14;
          rgb = scaleRgb([238, 246, 255], snowShade);
        } else if (elev < seaLevel) {
          const depth = (seaLevel - elev) / seaLevel;
          if (planet.category === 'ARCHIPELAGO') {
            // Vivid turquoise reef shallows fading into bright tropical sapphire seas
            rgb =
              depth < 0.24
                ? mixRgb([64, 236, 226], [14, 152, 184], depth / 0.24)
                : mixRgb([14, 152, 184], [10, 56, 112], (depth - 0.24) / 0.76);
          } else if (planet.category === 'BOG') {
            // Murky dark olive-teal wetland shallows
            rgb =
              depth < 0.3
                ? mixRgb([58, 112, 86], [28, 66, 58], depth / 0.3)
                : mixRgb([28, 66, 58], [14, 34, 36], (depth - 0.3) / 0.7);
          } else if (planet.category === 'BIOLUMINESCENT') {
            // Deep twilight indigo seas with subtle cyan-teal coastal shoals
            rgb =
              depth < 0.22
                ? mixRgb([24, 118, 146], [22, 34, 88], depth / 0.22)
                : mixRgb([22, 34, 88], [10, 14, 46], (depth - 0.22) / 0.78);
          } else if (planet.category === 'GLACIAL') {
            // Deep cobalt-sapphire glacial fjords
            rgb =
              depth < 0.25
                ? mixRgb([56, 152, 212], [22, 72, 142], depth / 0.25)
                : mixRgb([22, 72, 142], [12, 34, 84], (depth - 0.25) / 0.75);
          } else if (planet.category === 'VERDANT') {
            // Emerald-teal jungle seas & luminous mangrove shallows
            rgb =
              depth < 0.28
                ? mixRgb([45, 212, 191], [15, 118, 110], depth / 0.28)
                : mixRgb([15, 118, 110], [8, 56, 68], (depth - 0.28) / 0.72);
          } else if (planet.category === 'SAVANNA') {
            // Warm shallow turquoise-slate inland seas
            rgb =
              depth < 0.32
                ? mixRgb([56, 178, 172], [22, 94, 114], depth / 0.32)
                : mixRgb([22, 94, 114], [14, 52, 78], (depth - 0.32) / 0.68);
          } else if (planet.category === 'TUNDRA') {
            // Dark frigid steel-blue polar oceans
            rgb =
              depth < 0.26
                ? mixRgb([71, 128, 162], [30, 64, 96], depth / 0.26)
                : mixRgb([30, 64, 96], [15, 34, 58], (depth - 0.26) / 0.74);
          } else if (depth < 0.14) {
            // Ocean depth: deep abyssal basins -> mid ocean -> luminous turquoise coastal shelves
            const shelfT = depth / 0.14;
            rgb = mixRgb([56, 212, 226], [14, 116, 168], shelfT);
          } else if (depth < 0.42) {
            const midT = (depth - 0.14) / 0.28;
            rgb = mixRgb([14, 116, 168], [13, 62, 116], midT);
          } else {
            const deepT = clamp01((depth - 0.42) / 0.58);
            rgb = mixRgb([13, 62, 116], [7, 30, 66], deepT);
          }
        } else {
          // Fractal landmasses with biome-specific elevation & moisture shading
          const h = clamp01((elev - seaLevel) / (1 - seaLevel));
          const elevDx = sampleTerranElevation(sx + 0.018, sy, seed) - elev;
          const elevDy = sampleTerranElevation(sx, sy - 0.018, seed) - elev;
          const relief = clamp01(0.5 + (elevDx * 5.5 + elevDy * 4.0));

          if (planet.category === 'ARCHIPELAGO') {
            // Bright coral-sand beaches & lush tropical emerald island ridges
            if (h < 0.14) {
              rgb = mixRgb([242, 222, 164], [94, 210, 146], h / 0.14);
            } else if (h < 0.72) {
              rgb = mixRgb([34, 168, 102], secRgb, clamp01(moisture * 1.1));
            } else {
              rgb = mixRgb([94, 126, 104], [218, 232, 224], (h - 0.72) / 0.28);
            }
          } else if (planet.category === 'BOG') {
            // Dark peatlands, mossy olive fens, & misty wetland hills
            if (h < 0.1) {
              rgb = mixRgb([56, 94, 72], baseRgb, h / 0.1);
            } else if (h < 0.62) {
              const peat = mixRgb(baseRgb, [42, 62, 44], 0.55);
              const moss = mixRgb(secRgb, [92, 134, 48], 0.5);
              rgb = mixRgb(peat, moss, clamp01((moisture - 0.22) * 1.5));
            } else {
              rgb = mixRgb([68, 84, 68], [116, 126, 112], (h - 0.62) / 0.38);
            }
          } else if (planet.category === 'BIOLUMINESCENT') {
            // Deep indigo/teal twilight continents with glowing cyan & violet bioluminescent forests
            const bioCluster = fbm2D(sx * 5.6 + 1.4, sy * 5.6 - 2.9, (seed + 773) >>> 0, 3);
            if (h < 0.08) {
              rgb = mixRgb([26, 92, 116], baseRgb, h / 0.08);
            } else if (h < 0.68) {
              const darkFlora = mixRgb(baseRgb, [22, 68, 92], 0.5);
              const violetFlora = [66, 38, 118] as const;
              rgb = mixRgb(darkFlora, violetFlora, clamp01(bioCluster * 1.15));
              if (moisture > 0.45 && bioCluster > 0.46 && eImg) {
                const bioT = clamp01(((moisture - 0.45) + (bioCluster - 0.46)) * 1.6);
                const glowCol = mixRgb(
                  [34, 211, 238],
                  [192, 132, 252],
                  clamp01(bioCluster * 1.3 - 0.35),
                );
                rgb = mixRgb(rgb, glowCol, bioT * 0.42);
                eImg.data[idx] = glowCol[0];
                eImg.data[idx + 1] = glowCol[1];
                eImg.data[idx + 2] = glowCol[2];
                eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(bioT, 0.8) * 230);
              }
            } else {
              rgb = mixRgb([58, 52, 108], [148, 163, 224], (h - 0.68) / 0.32);
            }
          } else if (planet.category === 'GLACIAL') {
            // Crisp snowfields, ice-blue glaciers, & towering snow-capped alpine peaks
            if (h < 0.14) {
              rgb = mixRgb([76, 106, 138], [148, 178, 206], h / 0.14);
            } else if (h < 0.38) {
              rgb = mixRgb([158, 194, 224], [224, 242, 254], (h - 0.14) / 0.24);
            } else {
              rgb = mixRgb([224, 242, 254], [248, 252, 255], (h - 0.38) / 0.62);
            }
          } else if (planet.category === 'VERDANT') {
            // Dense emerald rainforest canopy, misty jade plateaus, & mossy highlands
            if (h < 0.06) {
              rgb = mixRgb([45, 164, 122], baseRgb, h / 0.06);
            } else if (h < 0.56) {
              const deepCanopy = mixRgb(baseRgb, [14, 92, 54], 0.55);
              const sunlitCanopy = mixRgb(secRgb, [52, 184, 98], 0.45);
              rgb = mixRgb(deepCanopy, sunlitCanopy, clamp01((moisture - 0.18) * 1.45));
            } else if (h < 0.82) {
              rgb = mixRgb([34, 108, 72], [86, 126, 94], (h - 0.56) / 0.26);
            } else {
              rgb = mixRgb([112, 140, 122], [198, 224, 212], (h - 0.82) / 0.18);
            }
          } else if (planet.category === 'SAVANNA') {
            // Golden-ochre plains, olive scrublands, & sun-baked terracotta mesas
            if (h < 0.06) {
              rgb = mixRgb([214, 188, 128], secRgb, h / 0.06);
            } else if (h < 0.52) {
              const dryPlains = mixRgb(baseRgb, [212, 162, 82], 0.5);
              const oliveScrub = mixRgb(secRgb, [118, 142, 62], 0.48);
              rgb = mixRgb(dryPlains, oliveScrub, clamp01((moisture - 0.34) * 1.8));
            } else if (h < 0.8) {
              rgb = mixRgb([158, 104, 62], [186, 134, 88], (h - 0.52) / 0.28);
            } else {
              rgb = mixRgb([186, 148, 118], [228, 208, 182], (h - 0.8) / 0.2);
            }
          } else if (planet.category === 'TUNDRA') {
            // Permafrost slate, boreal lichen-moss valleys, & snow-capped alpine ranges
            if (h < 0.06) {
              rgb = mixRgb([96, 112, 124], baseRgb, h / 0.06);
            } else if (h < 0.44) {
              const slateRock = mixRgb(baseRgb, [84, 98, 112], 0.5);
              const lichenMoss = mixRgb(secRgb, [104, 136, 118], 0.5);
              rgb = mixRgb(slateRock, lichenMoss, clamp01((moisture - 0.3) * 1.65));
            } else if (h < 0.68) {
              rgb = mixRgb([118, 128, 138], [176, 190, 202], (h - 0.44) / 0.24);
            } else {
              rgb = mixRgb([196, 214, 228], [242, 248, 255], (h - 0.68) / 0.32);
            }
          } else if (h < 0.055) {
            // Warm coastal sand / littoral fringe
            rgb = mixRgb([212, 192, 146], secRgb, h / 0.055);
          } else if (h < 0.48) {
            const lush = mixRgb(secRgb, [34, 128, 76], 0.45);
            const steppe = [156, 142, 92] as const;
            const biome = mixRgb(steppe, lush, clamp01((moisture - 0.25) * 1.65));
            rgb = mixRgb(biome, [88, 108, 72], (h - 0.055) / 0.425 * 0.4);
          } else if (h < 0.76) {
            // Mountain foothills & rocky highlands
            rgb = mixRgb([112, 106, 94], [154, 146, 138], (h - 0.48) / 0.28);
          } else {
            // Snow-dusted alpine peaks
            rgb = mixRgb([164, 168, 174], [240, 246, 252], (h - 0.76) / 0.24);
          }
          // Subtle topographic hillshading
          rgb = scaleRgb(rgb, 0.84 + relief * 0.34);
        }

        // Separate drifting fractal cloud canopy
        if (cImg) {
          const cwX = fbm2D(sx * 2.4 + 9.2, sy * 2.4 - 4.1, (seed + 1103) >>> 0, 3) - 0.5;
          const cwY = fbm2D(sx * 2.4 - 3.8, sy * 2.4 + 7.6, (seed + 1217) >>> 0, 3) - 0.5;
          const cloudVal = fbm2D(
            sx * 3.1 + cwX * 1.45,
            sy * 4.4 + cwY * 0.95,
            (seed + 1327) >>> 0,
            4,
            2.05,
            0.52,
          );
          const cloudThreshold =
            planet.category === 'BOG'
              ? 0.47
              : planet.category === 'VERDANT'
                ? 0.5
                : planet.category === 'OCEANIC'
                  ? 0.51
                  : planet.category === 'SAVANNA'
                    ? 0.6
                    : planet.category === 'TUNDRA' || planet.category === 'GLACIAL'
                      ? 0.565
                      : planet.category === 'BIOLUMINESCENT'
                        ? 0.56
                        : 0.545;
          if (cloudVal > cloudThreshold) {
            const density = clamp01((cloudVal - cloudThreshold) / (1 - cloudThreshold) * 1.9);
            const cAlpha = Math.round(
              edgeAlpha *
                Math.pow(density, 0.85) *
                (planet.category === 'SAVANNA' ? 168 : planet.category === 'BOG' ? 204 : 218),
            );
            cImg.data[idx] =
              planet.category === 'SAVANNA'
                ? 254
                : planet.category === 'BOG'
                  ? 214
                  : planet.category === 'VERDANT'
                    ? 236
                    : planet.category === 'BIOLUMINESCENT'
                      ? 224
                      : 248;
            cImg.data[idx + 1] =
              planet.category === 'SAVANNA'
                ? 248
                : planet.category === 'BOG'
                  ? 234
                  : planet.category === 'VERDANT'
                    ? 253
                    : planet.category === 'BIOLUMINESCENT'
                      ? 236
                      : 251;
            cImg.data[idx + 2] =
              planet.category === 'SAVANNA'
                ? 232
                : planet.category === 'BOG'
                  ? 216
                  : planet.category === 'VERDANT'
                    ? 245
                    : 255;
            cImg.data[idx + 3] = cAlpha;
          }
        }
      } else if (isGiantCategory) {
        // Domain-warped turbulent atmospheric bands & anticyclonic storm eyes
        let wx = sx;
        let wy = sy;
        let stormBlend = 0;
        let stormRgb: [number, number, number] = [255, 255, 255];

        for (let i = 0; i < stormEyes.length; i++) {
          const st = stormEyes[i];
          const dx = (sx - st.x) / st.rx;
          const dy = (sy - st.y) / st.ry;
          const d2 = dx * dx + dy * dy;
          if (d2 < 2.2) {
            const d = Math.sqrt(d2);
            const falloff = Math.exp(-d2 * 1.45);
            const twist = falloff * st.swirl;
            const cosT = Math.cos(twist);
            const sinT = Math.sin(twist);
            const rx = dx * cosT - dy * sinT;
            const ry = dx * sinT + dy * cosT;
            wx = st.x + rx * st.rx;
            wy = st.y + ry * st.ry;
            if (d < 1.05) {
              const eyeT = clamp01(1 - d / 1.05);
              stormBlend = Math.max(stormBlend, Math.pow(eyeT, 0.7) * 0.78);
              stormRgb = mixRgb(st.color, st.coreColor, clamp01(eyeT * 1.15));
            }
          }
        }

        // Two-stage shear turbulence domain warp (softer on HAZE_GIANT, fiercer on HOT_JUPITER)
        const shearScale =
          planet.category === 'HAZE_GIANT'
            ? 0.65
            : planet.category === 'HOT_JUPITER'
              ? 1.2
              : 1.0;
        const shearA =
          fbm2D(wx * 2.6 + 2.1, wy * 5.2 - 1.4, (seed + 2003) >>> 0, 4, 2.0, 0.52) - 0.5;
        const shearB =
          fbm2D(
            wx * 5.2 + shearA * 2.1,
            wy * 8.4 + shearA * 1.4,
            (seed + 2111) >>> 0,
            3,
            2.1,
            0.5,
          ) - 0.5;

        const warpedLat = wy + shearA * 0.2 * shearScale + shearB * 0.085 * shearScale;
        const zonalWave =
          0.5 +
          0.36 * Math.sin(warpedLat * bandFreq + bandPhase) +
          0.14 * Math.cos(warpedLat * bandFreq * 2.15 - bandPhase * 0.7);
        const eddyNoise = fbm2D(
          wx * 4.4 + shearA * 1.8,
          warpedLat * 9.0,
          (seed + 2237) >>> 0,
          3,
        );
        const bandSignal = clamp01(zonalWave * 0.72 + eddyNoise * 0.28);
        const palettePos = bandSignal * (gasPalette.length - 1);
        const pIdx = Math.min(gasPalette.length - 2, Math.floor(palettePos));
        const pFrac = palettePos - pIdx;
        rgb = mixRgb(gasPalette[pIdx], gasPalette[pIdx + 1], pFrac);

        // Subtle polar darkening on giants
        const polarShade = 1 - Math.pow(Math.abs(sy), 3.2) * 0.28;
        rgb = scaleRgb(rgb, polarShade);

        if (stormBlend > 0.01) {
          rgb = mixRgb(rgb, stormRgb, stormBlend);
        }

        // Superheated glowing atmospheric ember bands on HOT_JUPITER night hemisphere
        if (planet.category === 'HOT_JUPITER' && eImg) {
          const glowSignal = Math.max(bandSignal, stormBlend * 0.95);
          if (glowSignal > 0.62) {
            const gT = clamp01((glowSignal - 0.62) / 0.38);
            const emberRgb =
              gT < 0.5
                ? mixRgb([190, 24, 48], [249, 115, 22], gT / 0.5)
                : mixRgb([249, 115, 22], [254, 240, 138], (gT - 0.5) / 0.5);
            eImg.data[idx] = emberRgb[0];
            eImg.data[idx + 1] = emberRgb[1];
            eImg.data[idx + 2] = emberRgb[2];
            eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(gT, 1.05) * 185);
          }
        } else if (planet.category === 'STORM_GIANT' && eImg) {
          // Electric-cyan lightning storm cells across deep indigo cloud decks
          const bolt = fbm2D(wx * 9.5 + 3.2, wy * 9.5 - 4.7, (seed + 2663) >>> 0, 3);
          const flashSignal = Math.max(bolt, stormBlend * 0.9);
          if (flashSignal > 0.72) {
            const lT = clamp01((flashSignal - 0.72) / 0.28);
            const boltRgb = mixRgb([56, 189, 248], [240, 249, 255], lT);
            eImg.data[idx] = boltRgb[0];
            eImg.data[idx + 1] = boltRgb[1];
            eImg.data[idx + 2] = boltRgb[2];
            eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(lT, 0.8) * 235);
          }
        }
      } else if (planet.category === 'VOLCANIC' || planet.category === 'SCORCHED') {
        // Cracked dark basalt tectonic plates + emissive lava fissures
        const warpX = fbm2D(sx * 3.0 + 1.3, sy * 3.0 - 2.7, (seed + 3001) >>> 0, 3) - 0.5;
        const warpY = fbm2D(sx * 3.0 - 4.1, sy * 3.0 + 3.9, (seed + 3109) >>> 0, 3) - 0.5;
        const plateNoise = fbm2D(
          sx * 3.6 + warpX * 1.25,
          sy * 3.6 + warpY * 1.25,
          (seed + 3203) >>> 0,
          4,
          2.05,
          0.52,
        );
        // Sharp ridged tectonic crack lines where noise crosses 0.5
        const crackA = 1 - Math.abs(plateNoise * 2 - 1);
        const crackB =
          1 -
          Math.abs(
            fbm2D(
              sx * 6.2 - warpY * 1.1,
              sy * 6.2 + warpX * 1.1,
              (seed + 3313) >>> 0,
              3,
            ) *
              2 -
              1,
          );
        const crackField = Math.max(crackA, crackB * 0.92);
        const basaltRough = fbm2D(sx * 8.5, sy * 8.5, (seed + 3407) >>> 0, 3);

        // Basalt crust albedo
        const darkBasalt: RgbTriplet =
          planet.category === 'VOLCANIC' ? [22, 18, 17] : [36, 30, 27];
        const midBasalt: RgbTriplet =
          planet.category === 'VOLCANIC' ? [54, 42, 38] : [82, 66, 56];
        rgb = mixRgb(darkBasalt, midBasalt, clamp01(basaltRough * 0.75 + (1 - crackA) * 0.35));

        // Subtle crater rims on scorched/volcanic basalt
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dx = sx - cr.x;
          const dy = sy - cr.y;
          const d = Math.hypot(dx, dy) / cr.r;
          if (d < 1.25) {
            if (d < 0.85) {
              rgb = scaleRgb(rgb, 0.82 + (d / 0.85) * 0.18);
            } else if (d < 1.12) {
              const rim = 1 - Math.abs(d - 0.98) / 0.14;
              rgb = scaleRgb(rgb, 1 + rim * 0.24);
            }
          }
        }

        // Emissive molten lava fissures baked to emissiveCanvas (drawn above shadow terminator!)
        const lavaThresh = planet.category === 'VOLCANIC' ? 0.855 : 0.905;
        if (crackField > lavaThresh && eImg) {
          const lavaT = clamp01((crackField - lavaThresh) / (1 - lavaThresh));
          const magmaGlow =
            lavaT < 0.45
              ? mixRgb([194, 48, 12], [249, 115, 22], lavaT / 0.45)
              : mixRgb([249, 115, 22], [254, 240, 138], (lavaT - 0.45) / 0.55);
          // Warm day-side fissure hint on surface canvas
          rgb = mixRgb(rgb, magmaGlow, lavaT * 0.65);
          // Full emissive crack on night-side overlay canvas
          eImg.data[idx] = magmaGlow[0];
          eImg.data[idx + 1] = magmaGlow[1];
          eImg.data[idx + 2] = magmaGlow[2];
          eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(lavaT, 0.75) * 245);
        }
      } else if (planet.category === 'FROZEN') {
        // Europa-style criss-crossing ice fractures & frost ridges
        const baseIce = fbm2D(sx * 3.4 + 2.2, sy * 3.4 - 5.1, (seed + 4001) >>> 0, 4);
        const iceBright: RgbTriplet = [232, 246, 255];
        const iceMid = mixRgb(baseRgb, [165, 216, 246], 0.45);
        rgb = mixRgb(iceMid, iceBright, clamp01(baseIce * 1.1));

        // 3 intersecting rotated ridged fracture networks (Europa lineae)
        let maxCrack = 0;
        let maxRidge = 0;
        const angles = [0.42, 1.58, 2.64];
        for (let k = 0; k < angles.length; k++) {
          const ca = Math.cos(angles[k]);
          const sa = Math.sin(angles[k]);
          const rx = sx * ca - sy * sa;
          const ry = sx * sa + sy * ca;
          const w = fbm2D(rx * 2.2 + k * 3.1, ry * 2.2 - k * 2.7, (seed + 4100 + k * 79) >>> 0, 3) - 0.5;
          const n = fbm2D(
            rx * 2.6 + w * 0.85,
            ry * 5.8 + w * 0.65,
            (seed + 4300 + k * 97) >>> 0,
            3,
          );
          const distFromZero = Math.abs(n - 0.5);
          if (distFromZero < 0.032) {
            maxCrack = Math.max(maxCrack, 1 - distFromZero / 0.032);
          } else if (distFromZero < 0.068) {
            maxRidge = Math.max(maxRidge, 1 - (distFromZero - 0.032) / 0.036);
          }
        }

        if (maxRidge > 0.02) {
          rgb = mixRgb(rgb, [248, 252, 255], maxRidge * 0.62);
        }
        if (maxCrack > 0.02) {
          // Deep slate-cyan / subtle Europa mineral-ochre tectonic fracture
          const crackCol = mixRgb([56, 86, 118], [108, 92, 84], 0.35);
          rgb = mixRgb(rgb, crackCol, Math.pow(maxCrack, 0.7) * 0.78);
        }

        // Light wispy cryo-cirrus cloud veil
        if (cImg) {
          const cirrus = fbm2D(sx * 3.8 + 4.1, sy * 6.2 - 1.7, (seed + 4703) >>> 0, 3);
          if (cirrus > 0.64) {
            const d = clamp01((cirrus - 0.64) / 0.36);
            cImg.data[idx] = 224;
            cImg.data[idx + 1] = 242;
            cImg.data[idx + 2] = 254;
            cImg.data[idx + 3] = Math.round(edgeAlpha * d * 105);
          }
        }
      } else if (planet.category === 'TOXIC') {
        // Corrosive sulfur-stained crust, glowing acid basins, & thick Venusian greenhouse cloud deck
        const warpX = fbm2D(sx * 2.6 + 3.4, sy * 2.6 - 1.9, (seed + 6007) >>> 0, 3) - 0.5;
        const warpY = fbm2D(sx * 2.6 - 2.8, sy * 2.6 + 4.3, (seed + 6113) >>> 0, 3) - 0.5;
        const terrain = fbm2D(
          sx * 3.3 + warpX * 1.15,
          sy * 3.3 + warpY * 1.15,
          (seed + 6217) >>> 0,
          4,
          2.05,
          0.52,
        );
        const sulfurRidge =
          1 -
          Math.abs(
            fbm2D(
              sx * 5.2 - warpY * 0.9,
              sy * 5.2 + warpX * 0.9,
              (seed + 6323) >>> 0,
              3,
            ) *
              2 -
              1,
          );

        const darkCrust = scaleRgb(baseRgb, 0.54);
        const oliveHighland = mixRgb(baseRgb, [138, 134, 62], 0.42);
        const sulfurDeposit = mixRgb(secRgb, [212, 204, 92], 0.45);

        if (terrain < 0.41) {
          // Shallow-to-deep caustic acid seas & sulfur-green basins
          const poolT = clamp01((0.41 - terrain) / 0.41);
          rgb = mixRgb([124, 168, 38], [186, 232, 74], Math.pow(poolT, 0.72));
        } else {
          const landT = clamp01((terrain - 0.41) / 0.59);
          rgb = mixRgb(darkCrust, oliveHighland, landT);
          if (sulfurRidge > 0.74) {
            const ridgeT = clamp01((sulfurRidge - 0.74) / 0.26);
            rgb = mixRgb(rgb, sulfurDeposit, ridgeT * 0.58);
          }
        }

        // Dense shear-warped sulfuric cloud canopy with swirling breaks
        if (cImg) {
          const shear =
            fbm2D(sx * 2.4 + 6.1, sy * 4.8 - 2.3, (seed + 6521) >>> 0, 3) - 0.5;
          const cloudVal = fbm2D(
            sx * 2.9 + shear * 1.85,
            sy * 5.4 + shear * 0.95,
            (seed + 6637) >>> 0,
            4,
            2.05,
            0.54,
          );
          const cloudThreshold = 0.42;
          if (cloudVal > cloudThreshold) {
            const density = clamp01(
              ((cloudVal - cloudThreshold) / (1 - cloudThreshold)) * 1.65,
            );
            const cloudTone = mixRgb(
              [184, 214, 88],
              [238, 246, 164],
              clamp01(density * 0.9 + shear * 0.35),
            );
            cImg.data[idx] = cloudTone[0];
            cImg.data[idx + 1] = cloudTone[1];
            cImg.data[idx + 2] = cloudTone[2];
            cImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(density, 0.72) * 232);
          }
        }
      } else if (planet.category === 'CARBON') {
        // Obsidian-charcoal plates, pale graphite/diamond ridges, & ash-rimmed impact craters
        const warpX = fbm2D(sx * 2.8 + 4.1, sy * 2.8 - 2.3, (seed + 7001) >>> 0, 3) - 0.5;
        const warpY = fbm2D(sx * 2.8 - 3.7, sy * 2.8 + 1.9, (seed + 7109) >>> 0, 3) - 0.5;
        const plateNoise = fbm2D(
          sx * 3.5 + warpX * 1.15,
          sy * 3.5 + warpY * 1.15,
          (seed + 7213) >>> 0,
          4,
          2.05,
          0.52,
        );
        const ridgeA = 1 - Math.abs(plateNoise * 2 - 1);
        const ridgeB =
          1 -
          Math.abs(
            fbm2D(
              sx * 6.4 - warpY * 0.95,
              sy * 6.4 + warpX * 0.95,
              (seed + 7321) >>> 0,
              3,
            ) *
              2 -
              1,
          );
        const grain = fbm2D(sx * 9.0, sy * 9.0, (seed + 7417) >>> 0, 3);

        const obsidian = scaleRgb(baseRgb, 0.45);
        const charcoal = mixRgb(baseRgb, [58, 62, 72], 0.42);
        const graphite = mixRgb(secRgb, [216, 224, 236], 0.45);
        rgb = mixRgb(obsidian, charcoal, clamp01(grain * 0.72 + plateNoise * 0.38));

        // Sharp silvery-graphite tectonic ridges & crystalline carbon seams
        const ridgeField = Math.max(ridgeA, ridgeB * 0.88);
        if (ridgeField > 0.76) {
          const ridgeT = clamp01((ridgeField - 0.76) / 0.24);
          rgb = mixRgb(rgb, graphite, Math.pow(ridgeT, 1.15) * 0.76);
        }

        // Rim-lit ash craters
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dx = sx - cr.x;
          const dy = sy - cr.y;
          const d = Math.hypot(dx, dy) / cr.r;
          if (d < 1.32) {
            const dirDot = (dx * 0.72 - dy * 0.69) / Math.max(0.001, cr.r);
            if (d < 0.84) {
              const bowl = 1 - (d / 0.84) * (d / 0.84);
              const shade = 0.72 - bowl * 0.18 * cr.depth + dirDot * 0.16;
              rgb = scaleRgb(rgb, shade);
            } else if (d < 1.14) {
              const rim = 1 - Math.abs(d - 0.98) / 0.16;
              const rimMix = clamp01(rim * (0.42 + dirDot * 0.24) * cr.depth);
              rgb = mixRgb(rgb, graphite, rimMix * 0.65);
            }
          }
        }
      } else if (planet.category === 'RINGED_DWARF') {
        // Heavily cratered dusty regolith dwarf with pale ejecta & dark maria basins
        const maria = fbm2D(sx * 2.8 + 1.9, sy * 2.8 - 2.4, (seed + 8009) >>> 0, 4);
        const regolith = fbm2D(sx * 8.4 - 1.2, sy * 8.4 + 3.1, (seed + 8117) >>> 0, 3);
        const darkMaria = scaleRgb(baseRgb, 0.64);
        const dustyHighland = mixRgb(baseRgb, secRgb, 0.45);
        rgb = mixRgb(darkMaria, dustyHighland, clamp01(maria * 0.85 + regolith * 0.3));

        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dx = sx - cr.x;
          const dy = sy - cr.y;
          const d = Math.hypot(dx, dy) / cr.r;
          if (d < 1.4) {
            const dirDot = (dx * 0.72 - dy * 0.69) / Math.max(0.001, cr.r);
            if (d < 0.84) {
              const bowl = 1 - (d / 0.84) * (d / 0.84);
              const shade = 0.74 - bowl * 0.2 * cr.depth + dirDot * 0.18;
              rgb = scaleRgb(rgb, shade);
            } else if (d < 1.16) {
              const rim = 1 - Math.abs(d - 0.98) / 0.18;
              const rimLight = 1 + rim * (0.28 + dirDot * 0.22) * cr.depth;
              rgb = scaleRgb(rgb, rimLight);
            } else {
              // Subtle pale crater ejecta apron
              const ejecta = 1 - (d - 1.16) / 0.24;
              rgb = mixRgb(rgb, secRgb, ejecta * 0.18 * cr.depth);
            }
          }
        }
      } else if (planet.category === 'CRYSTALLINE') {
        // Faceted amethyst/indigo/quartz crystal planes with specular glints & luminous prism veins
        const angles = [0.32, 1.38, 2.46];
        let facetSum = 0;
        let maxEdge = 0;
        let prismHue = 0;

        for (let k = 0; k < angles.length; k++) {
          const ca = Math.cos(angles[k]);
          const sa = Math.sin(angles[k]);
          const rx = sx * ca - sy * sa;
          const ry = sx * sa + sy * ca;
          const n = fbm2D(
            rx * 4.4 + k * 2.3,
            ry * 4.4 - k * 1.9,
            (seed + 9001 + k * 113) >>> 0,
            3,
          );
          // Quantized angular facet steps + sharp crystalline cleavage edges
          const stepped = Math.floor(n * 5) / 5;
          facetSum += stepped * (k === 0 ? 0.45 : k === 1 ? 0.35 : 0.2);
          const ridge = 1 - Math.abs(n * 2 - 1);
          if (ridge > maxEdge) {
            maxEdge = ridge;
            prismHue = k * 0.5;
          }
        }

        const deepAmethyst = scaleRgb(baseRgb, 0.48);
        const midCrystal = mixRgb(baseRgb, secRgb, 0.42);
        const prismCyan: RgbTriplet = [165, 243, 252];
        const prismMagenta: RgbTriplet = [245, 208, 254];
        const glintColor = mixRgb(prismMagenta, prismCyan, prismHue);

        rgb = mixRgb(deepAmethyst, midCrystal, clamp01(facetSum * 1.25));
        if (maxEdge > 0.72) {
          const edgeT = clamp01((maxEdge - 0.72) / 0.28);
          rgb = mixRgb(rgb, glintColor, Math.pow(edgeT, 1.2) * 0.86);
        }

        // Luminous refracted crystal fracture veins on the night hemisphere
        if (maxEdge > 0.86 && eImg) {
          const vT = clamp01((maxEdge - 0.86) / 0.14);
          const veinRgb = mixRgb(secRgb, prismCyan, prismHue * 0.75);
          eImg.data[idx] = veinRgb[0];
          eImg.data[idx + 1] = veinRgb[1];
          eImg.data[idx + 2] = veinRgb[2];
          eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(vT, 0.85) * 210);
        }
      } else if (planet.category === 'MAGMA_OCEAN') {
        // Convective molten ocean covering most of the globe with small dark floating crust islands
        const warpX = fbm2D(sx * 2.8 + 1.7, sy * 2.8 - 3.1, (seed + 9403) >>> 0, 3) - 0.5;
        const warpY = fbm2D(sx * 2.8 - 2.9, sy * 2.8 + 2.4, (seed + 9511) >>> 0, 3) - 0.5;
        const magma = fbm2D(
          sx * 3.8 + warpX * 1.4,
          sy * 3.8 + warpY * 1.4,
          (seed + 9619) >>> 0,
          4,
          2.05,
          0.54,
        );
        if (magma > 0.64) {
          // Small dark floating slag / cooled basalt crust islands
          const crustT = clamp01((magma - 0.64) / 0.36);
          rgb = mixRgb([56, 26, 20], [20, 14, 14], Math.pow(crustT, 0.65));
        } else {
          // Convective molten lava sea: deep crimson -> blazing orange -> white-gold upwellings
          const heat = clamp01((0.64 - magma) / 0.64);
          const lavaRgb =
            heat < 0.45
              ? mixRgb([153, 27, 27], [234, 88, 12], heat / 0.45)
              : heat < 0.8
                ? mixRgb([234, 88, 12], [250, 204, 21], (heat - 0.45) / 0.35)
                : mixRgb([250, 204, 21], [254, 249, 195], (heat - 0.8) / 0.2);
          rgb = lavaRgb;
          if (eImg) {
            eImg.data[idx] = lavaRgb[0];
            eImg.data[idx + 1] = lavaRgb[1];
            eImg.data[idx + 2] = lavaRgb[2];
            eImg.data[idx + 3] = Math.round(edgeAlpha * (135 + heat * 115));
          }
        }
      } else if (planet.category === 'ASH') {
        // Charred obsidian-grey ash plains, sparse smoldering vents, & slow-drifting dark soot clouds
        const ashTerrain = fbm2D(sx * 3.6 + 2.1, sy * 3.6 - 1.4, (seed + 9719) >>> 0, 4);
        const emberNoise = fbm2D(sx * 7.2 - 3.3, sy * 7.2 + 4.1, (seed + 9817) >>> 0, 3);
        const darkAsh = scaleRgb(baseRgb, 0.56);
        const sootHighland = mixRgb(baseRgb, [118, 112, 108], 0.42);
        rgb = mixRgb(darkAsh, sootHighland, clamp01(ashTerrain * 1.15));

        if (emberNoise > 0.78 && eImg) {
          const eT = clamp01((emberNoise - 0.78) / 0.22);
          const ember = mixRgb([194, 65, 12], [251, 146, 60], eT);
          rgb = mixRgb(rgb, ember, eT * 0.5);
          eImg.data[idx] = ember[0];
          eImg.data[idx + 1] = ember[1];
          eImg.data[idx + 2] = ember[2];
          eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(eT, 0.9) * 185);
        }

        // Slow-drifting dark soot & volcanic smog canopy
        if (cImg) {
          const smWarp =
            fbm2D(sx * 2.5 + 4.8, sy * 3.8 - 2.1, (seed + 9901) >>> 0, 3) - 0.5;
          const smog = fbm2D(
            sx * 3.0 + smWarp * 1.4,
            sy * 4.2 + smWarp * 0.9,
            (seed + 9973) >>> 0,
            4,
          );
          if (smog > 0.46) {
            const d = clamp01(((smog - 0.46) / 0.54) * 1.65);
            const sootTone = mixRgb([44, 41, 40], [108, 102, 98], d);
            cImg.data[idx] = sootTone[0];
            cImg.data[idx + 1] = sootTone[1];
            cImg.data[idx + 2] = sootTone[2];
            cImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(d, 0.8) * 212);
          }
        }
      } else if (planet.category === 'SHATTERED') {
        // World torn open by massive planetary chasms exposing a glowing molten core
        const warpX = fbm2D(sx * 2.4 + 3.2, sy * 2.4 - 1.6, (seed + 10103) >>> 0, 3) - 0.5;
        const warpY = fbm2D(sx * 2.4 - 2.1, sy * 2.4 + 3.8, (seed + 10211) >>> 0, 3) - 0.5;
        const rockRough = fbm2D(sx * 6.5, sy * 6.5, (seed + 10301) >>> 0, 3);
        const crustDark = scaleRgb(baseRgb, 0.58);
        const crustMid = mixRgb(baseRgb, [92, 86, 84], 0.42);
        rgb = mixRgb(crustDark, crustMid, clamp01(rockRough * 1.1));

        // 3 wide jagged planetary-scale tectonic rifts
        let maxRift = 0;
        const riftAngles = [0.55, 1.85, 2.95];
        for (let k = 0; k < riftAngles.length; k++) {
          const ca = Math.cos(riftAngles[k]);
          const sa = Math.sin(riftAngles[k]);
          const rx = sx * ca - sy * sa;
          const ry = sx * sa + sy * ca;
          const rNoise = fbm2D(
            rx * 2.1 + warpX * 1.2 + k * 1.7,
            ry * 2.1 + warpY * 1.2 - k * 2.3,
            (seed + 10400 + k * 83) >>> 0,
            4,
          );
          const distZero = Math.abs(rNoise - 0.5);
          if (distZero < 0.062) {
            maxRift = Math.max(maxRift, 1 - distZero / 0.062);
          }
        }

        if (maxRift > 0.05) {
          const coreGlow =
            maxRift < 0.45
              ? mixRgb([124, 45, 18], [234, 88, 12], maxRift / 0.45)
              : mixRgb([234, 88, 12], [254, 240, 138], (maxRift - 0.45) / 0.55);
          rgb = mixRgb(rgb, coreGlow, clamp01(maxRift * 1.15));
          if (eImg) {
            eImg.data[idx] = coreGlow[0];
            eImg.data[idx + 1] = coreGlow[1];
            eImg.data[idx + 2] = coreGlow[2];
            eImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(maxRift, 0.7) * 248);
          }
        }
      } else if (planet.category === 'ALKALI') {
        // Pale bone-white/peach salt flats, cracked mineral ridges, & turquoise brine basins
        const saltFlat = fbm2D(sx * 3.4 + 2.4, sy * 3.4 - 1.8, (seed + 10709) >>> 0, 4);
        const crackA =
          1 -
          Math.abs(fbm2D(sx * 7.4 + 1.1, sy * 7.4 - 2.2, (seed + 10831) >>> 0, 3) * 2 - 1);
        const boneWhite: RgbTriplet = [242, 236, 224];
        const chalkPeach = mixRgb(baseRgb, [238, 206, 178], 0.45);

        if (saltFlat < 0.36) {
          // Bright turquoise-cyan mineral brine pans
          const brineT = clamp01((0.36 - saltFlat) / 0.36);
          rgb = mixRgb([124, 218, 210], [45, 168, 178], Math.pow(brineT, 0.8));
        } else {
          const flatT = clamp01((saltFlat - 0.36) / 0.64);
          rgb = mixRgb(chalkPeach, boneWhite, flatT);
          if (crackA > 0.8) {
            const cT = clamp01((crackA - 0.8) / 0.2);
            rgb = mixRgb(rgb, [168, 146, 128], cT * 0.55);
          }
        }
      } else if (planet.category === 'HYDROCARBON') {
        // Titan-like dark obsidian liquid-methane seas, frost-ochre continents, & thick amber smog
        const elev = sampleTerranElevation(sx, sy, seed);
        if (elev < 0.44) {
          const depth = (0.44 - elev) / 0.44;
          rgb = mixRgb([48, 38, 32], [14, 12, 14], Math.pow(depth, 0.7));
        } else {
          const h = clamp01((elev - 0.44) / 0.56);
          const ochre = mixRgb(baseRgb, [212, 142, 68], 0.45);
          const frostDust = [228, 198, 152] as const;
          rgb = mixRgb(ochre, frostDust, h * 0.72);
        }

        if (cImg) {
          const smX = fbm2D(sx * 2.3 + 5.1, sy * 4.4 - 1.9, (seed + 10903) >>> 0, 3) - 0.5;
          const smog = fbm2D(
            sx * 2.8 + smX * 1.6,
            sy * 5.0 + smX * 0.9,
            (seed + 11003) >>> 0,
            4,
          );
          if (smog > 0.4) {
            const d = clamp01(((smog - 0.4) / 0.6) * 1.55);
            const amberHaze = mixRgb([217, 119, 6], [253, 214, 138], d);
            cImg.data[idx] = amberHaze[0];
            cImg.data[idx + 1] = amberHaze[1];
            cImg.data[idx + 2] = amberHaze[2];
            cImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(d, 0.75) * 208);
          }
        }
      } else if (planet.category === 'EYEBALL') {
        // Tidally locked eyeball world: sunlit desert/sea iris ringed by temperate twilight & glacial shell
        const radial = Math.hypot(sx, sy);
        const rimNoise =
          (fbm2D(sx * 4.2 + 1.5, sy * 4.2 - 2.3, (seed + 11113) >>> 0, 4) - 0.5) * 0.14;
        const rZone = radial + rimNoise;
        const tex = fbm2D(sx * 5.2 - 1.8, sy * 5.2 + 3.1, (seed + 11213) >>> 0, 3);

        if (rZone < 0.34) {
          // Sun-baked desert / warm turquoise ocean "pupil"
          const isOceanEye = (seed & 1) === 0;
          rgb = isOceanEye
            ? mixRgb([14, 116, 168], [56, 212, 226], clamp01(rZone / 0.34 + (tex - 0.5) * 0.3))
            : mixRgb([194, 96, 36], [236, 184, 116], clamp01(rZone / 0.34 + (tex - 0.5) * 0.3));
        } else if (rZone < 0.58) {
          // Temperate twilight terminator ring (ochre/olive/coastal band)
          const ringT = clamp01((rZone - 0.34) / 0.24);
          const twilightGreen = mixRgb([74, 148, 86], [148, 164, 116], tex);
          rgb = mixRgb(twilightGreen, [168, 204, 224], Math.pow(ringT, 1.3));
        } else {
          // Frozen glacial outer hemisphere
          const iceT = clamp01((rZone - 0.58) / 0.42);
          rgb = mixRgb([186, 224, 248], [244, 250, 255], clamp01(iceT * 0.7 + tex * 0.35));
        }

        // Swirling cloud ring concentrated around the temperate twilight iris
        if (cImg) {
          const ringBand = Math.exp(-Math.pow((radial - 0.44) / 0.2, 2));
          const cVal = fbm2D(sx * 4.0 + 3.3, sy * 4.0 - 2.1, (seed + 11317) >>> 0, 3);
          const cDens = ringBand * cVal;
          if (cDens > 0.36) {
            const d = clamp01((cDens - 0.36) / 0.64 * 1.8);
            cImg.data[idx] = 248;
            cImg.data[idx + 1] = 251;
            cImg.data[idx + 2] = 255;
            cImg.data[idx + 3] = Math.round(edgeAlpha * Math.pow(d, 0.85) * 215);
          }
        }
      } else {
        // ARID: Mars-style canyon rifts, stratified dunes, & rim-lit impact craters
        const warp = fbm2D(sx * 2.5 + 1.8, sy * 2.5 - 3.2, (seed + 5003) >>> 0, 3) - 0.5;
        const dune = fbm2D(
          sx * 3.4 + warp * 0.9,
          sy * 4.2 + warp * 0.9,
          (seed + 5107) >>> 0,
          4,
          2.05,
          0.52,
        );
        const canyonNoise = fbm2D(
          sx * 2.2 + warp * 1.15,
          sy * 3.8 - warp * 0.85,
          (seed + 5209) >>> 0,
          4,
        );
        const canyonDist = Math.abs(canyonNoise - 0.5);
        const darkRust = scaleRgb(secRgb, 0.62);
        const lightOchre = mixRgb(baseRgb, [238, 194, 146], 0.38);
        rgb = mixRgb(darkRust, lightOchre, clamp01(dune * 1.15));

        // Deep Valles-Marineris-style canyon rifts + bright canyon rim escarpment
        if (canyonDist < 0.042) {
          const depth = 1 - canyonDist / 0.042;
          rgb = mixRgb(rgb, [58, 24, 14], Math.pow(depth, 0.75) * 0.78);
        } else if (canyonDist < 0.075) {
          const rim = 1 - (canyonDist - 0.042) / 0.033;
          rgb = scaleRgb(rgb, 1 + rim * 0.18);
        }

        // Rim-lit procedural impact craters
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dx = sx - cr.x;
          const dy = sy - cr.y;
          const d = Math.hypot(dx, dy) / cr.r;
          if (d < 1.35) {
            // Directional shading inside crater bowl & raised rim
            const dirDot = (dx * 0.72 - dy * 0.69) / Math.max(0.001, cr.r);
            if (d < 0.84) {
              const bowl = 1 - (d / 0.84) * (d / 0.84);
              const shade = 0.78 - bowl * 0.16 * cr.depth + dirDot * 0.16;
              rgb = scaleRgb(rgb, shade);
            } else if (d < 1.14) {
              const rim = 1 - Math.abs(d - 0.98) / 0.16;
              const rimLight = 1 + rim * (0.26 + dirDot * 0.18) * cr.depth;
              rgb = scaleRgb(rgb, rimLight);
            }
          }
        }
      }

      sData[idx] = rgb[0];
      sData[idx + 1] = rgb[1];
      sData[idx + 2] = rgb[2];
      sData[idx + 3] = aByte;
    }
  }

  sCtx.putImageData(sImg, 0, 0);
  if (cCtx && cImg) cCtx.putImageData(cImg, 0, 0);
  if (eCtx && eImg) eCtx.putImageData(eImg, 0, 0);

  const bundle: BakedPlanetTextures = {
    surfaceCanvas,
    cloudCanvas,
    emissiveCanvas,
  };

  // Enforce bounded cache size for mobile memory friendliness
  if (bakedPlanetCache.size >= MAX_CACHED_PLANETS) {
    const oldestKey = bakedPlanetCache.keys().next().value;
    if (oldestKey !== undefined) {
      bakedPlanetCache.delete(oldestKey);
    }
  }
  bakedPlanetCache.set(planet.seed, bundle);
  return bundle;
}

/**
 * Expands a planet's coarse ringBands into a fine multi-ringlet icy system with Cassini-style
 * narrow gaps and specular glint weights so ringed worlds stay crisp even when zoomed in.
 */
export function getPlanetRingletSystem(planet: PlanetData): CachedRinglet[] {
  const existing = planetRingletCache.get(planet.seed);
  if (existing) return existing;
  if (!planet.hasRings || planet.ringBands.length === 0) return [];

  const rng = new SeededRng(planet.seed ^ 0x52494e47);
  const ringlets: CachedRinglet[] = [];

  for (let b = 0; b < planet.ringBands.length; b++) {
    const band = planet.ringBands[b];
    const baseRgb = parseHexColor(band.color, [215, 206, 186]);
    const span = Math.max(0.05, band.outerScale - band.innerScale);
    const subCount = Math.max(6, Math.min(12, Math.round(span * 24)));
    // Optional narrow Cassini-style division inside wide bands
    const gapIndex = subCount >= 8 ? rng.int(2, subCount - 3) : -1;

    for (let i = 0; i < subCount; i++) {
      if (i === gapIndex) continue;
      const t = (i + 0.5) / subCount;
      const scale = band.innerScale + t * span + rng.range(-0.004, 0.004);
      const widthScale = (span / subCount) * rng.range(0.52, 0.92);
      // Subtle icy luminance & hue modulation across fine concentric ringlets
      const lum = rng.range(0.76, 1.18);
      const icyMix = rng.chance(0.35) ? rng.range(0.1, 0.28) : 0;
      const tinted = mixRgb(scaleRgb(baseRgb, lum), [241, 245, 249], icyMix);
      const edgeFade = Math.sin(t * Math.PI);
      const alpha = Math.max(
        0.08,
        Math.min(0.82, band.opacity * rng.range(0.42, 1.15) * (0.55 + edgeFade * 0.55)),
      );

      ringlets.push({
        scale,
        widthScale,
        color: `rgb(${tinted[0]}, ${tinted[1]}, ${tinted[2]})`,
        alpha,
        glintWeight: rng.range(0.4, 1.0),
      });
    }
  }

  return setLruMapEntry(planetRingletCache, planet.seed, ringlets, 128);
}

/**
 * Generates deterministic warm colony / city light clusters for the player's Home Base planet.
 * On TERRAN / OCEANIC worlds, clusters are placed preferentially on fractal continental land.
 */
export function getPlanetCityLightClusters(planet: PlanetData): CityLightDot[] {
  const existing = planetCityLightCache.get(planet.seed);
  if (existing) return existing;

  const rng = new SeededRng(planet.seed ^ 0x43495459);
  const seed = planet.seed >>> 0;
  const dots: CityLightDot[] = [];
  const isWaterWorld =
    planet.category === 'TERRAN' ||
    planet.category === 'ARCHIPELAGO' ||
    planet.category === 'OCEANIC' ||
    planet.category === 'VERDANT' ||
    planet.category === 'BOG' ||
    planet.category === 'BIOLUMINESCENT' ||
    planet.category === 'SAVANNA' ||
    planet.category === 'TUNDRA' ||
    planet.category === 'GLACIAL';
  const seaLevel =
    planet.category === 'OCEANIC'
      ? 0.655
      : planet.category === 'ARCHIPELAGO'
        ? 0.58
        : planet.category === 'BOG'
          ? 0.46
          : planet.category === 'BIOLUMINESCENT'
            ? 0.45
            : planet.category === 'GLACIAL'
              ? 0.44
              : planet.category === 'TUNDRA'
                ? 0.42
                : planet.category === 'VERDANT'
                  ? 0.36
                  : planet.category === 'SAVANNA'
                    ? 0.34
                    : 0.495;

  const hubCount = rng.int(6, 10);
  for (let h = 0; h < hubCount; h++) {
    // Attempt to anchor each colony hub on continental land (for Terran/Oceanic)
    let hx = 0;
    let hy = 0;
    let found = false;
    for (let attempt = 0; attempt < 28; attempt++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * 0.78;
      const cx = Math.cos(a) * d;
      const cy = Math.sin(a) * d;
      if (Math.abs(cy) > 0.72) continue; // avoid polar ice caps
      if (isWaterWorld) {
        const [sx, sy] = projectSphere(cx, cy, d);
        const elev = sampleTerranElevation(sx, sy, seed);
        if (elev < seaLevel + 0.015) continue;
      }
      hx = cx;
      hy = cy;
      found = true;
      break;
    }
    if (!found) continue;

    // Central colony metropolis hub
    dots.push({
      xNorm: hx,
      yNorm: hy,
      radiusNorm: rng.range(0.015, 0.024),
      warmth: rng.range(0.15, 0.55),
      twinklePhase: rng.range(0, Math.PI * 2),
      twinkleSpeed: rng.range(1.4, 3.2),
      isHub: true,
    });

    // Surrounding satellite settlements & transport corridor lights
    const satCount = rng.int(4, 8);
    for (let s = 0; s < satCount; s++) {
      const sa = rng.range(0, Math.PI * 2);
      const sd = rng.range(0.028, 0.11);
      const sxNorm = hx + Math.cos(sa) * sd;
      const syNorm = hy + Math.sin(sa) * sd;
      const rDist = Math.hypot(sxNorm, syNorm);
      if (rDist > 0.86) continue;
      if (isWaterWorld) {
        const [sx, sy] = projectSphere(sxNorm, syNorm, rDist);
        if (sampleTerranElevation(sx, sy, seed) < seaLevel - 0.01) continue;
      }
      dots.push({
        xNorm: sxNorm,
        yNorm: syNorm,
        radiusNorm: rng.range(0.007, 0.014),
        warmth: rng.range(0.35, 0.95),
        twinklePhase: rng.range(0, Math.PI * 2),
        twinkleSpeed: rng.range(1.8, 4.2),
        isHub: false,
      });
    }
  }

  return setLruMapEntry(planetCityLightCache, planet.seed, dots, 64);
}

const MAX_CACHED_ROGUES = 18;
const bakedRogueCache = new Map<number, BakedPlanetTextures>();

/**
 * Lazily bakes a 256×256 spherical procedural texture set for a ROGUE_PLANET POI
 * (surface, optional cloud veil, and optional emissive geothermal/infrared/diamond layer).
 */
export function getBakedRogueTextures(
  poi: DeepSpacePoiData,
): BakedPlanetTextures | null {
  const existing = bakedRogueCache.get(poi.seed);
  if (existing) {
    bakedRogueCache.delete(poi.seed);
    bakedRogueCache.set(poi.seed, existing);
    return existing;
  }
  if (typeof document === 'undefined') return null;

  const category: RoguePlanetCategory = poi.rogueCategory ?? 'FROZEN_ORPHAN';
  const size = PLANET_TEX_SIZE;
  const half = size * 0.5;
  const invHalf = 1 / half;
  const seed = poi.seed >>> 0;
  const rng = new SeededRng(seed ^ 0x524f4755);

  const surfaceCanvas = document.createElement('canvas');
  surfaceCanvas.width = size;
  surfaceCanvas.height = size;
  const sCtx = surfaceCanvas.getContext('2d');
  if (!sCtx) return null;
  const sImg = sCtx.createImageData(size, size);
  const sData = sImg.data;

  const needsClouds =
    category === 'FROZEN_ORPHAN' || category === 'ABYSSAL_ROGUE';
  const needsEmissive =
    category === 'GEOTHERMAL_ROGUE' ||
    category === 'ROGUE_GIANT' ||
    category === 'CARBON_ROGUE' ||
    category === 'ABYSSAL_ROGUE' ||
    category === 'CORE_REMNANT' ||
    category === 'CRYSTALLINE_ROGUE';

  let cloudCanvas: HTMLCanvasElement | null = null;
  let cCtx: CanvasRenderingContext2D | null = null;
  let cImg: ImageData | null = null;
  let cData: Uint8ClampedArray | null = null;
  if (needsClouds) {
    cloudCanvas = document.createElement('canvas');
    cloudCanvas.width = size;
    cloudCanvas.height = size;
    cCtx = cloudCanvas.getContext('2d');
    if (cCtx) {
      cImg = cCtx.createImageData(size, size);
      cData = cImg.data;
    }
  }

  let emissiveCanvas: HTMLCanvasElement | null = null;
  let eCtx: CanvasRenderingContext2D | null = null;
  let eImg: ImageData | null = null;
  let eData: Uint8ClampedArray | null = null;
  if (needsEmissive) {
    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = size;
    emissiveCanvas.height = size;
    eCtx = emissiveCanvas.getContext('2d');
    if (eCtx) {
      eImg = eCtx.createImageData(size, size);
      eData = eImg.data;
    }
  }

  // Deterministic craters for solid rocky/metallic rogue bodies
  const craters: CraterSpec[] = [];
  if (
    category !== 'ROGUE_GIANT' &&
    category !== 'ABYSSAL_ROGUE' &&
    category !== 'CRYSTALLINE_ROGUE'
  ) {
    const craterCount =
      category === 'RINGED_ROGUE'
        ? rng.int(12, 18)
        : category === 'CARBON_ROGUE' || category === 'CORE_REMNANT'
          ? rng.int(10, 16)
          : rng.int(8, 14);
    for (let i = 0; i < craterCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const rDist = Math.sqrt(rng.next()) * 0.78;
      craters.push({
        x: Math.cos(a) * rDist,
        y: Math.sin(a) * rDist,
        r: rng.range(0.055, 0.17),
        depth: rng.range(0.35, 0.85),
      });
    }
  }

  // Swirling storm vortex for ROGUE_GIANT
  const giantVortex =
    category === 'ROGUE_GIANT'
      ? {
          x: rng.range(-0.35, 0.35),
          y: rng.range(-0.32, 0.32),
          rx: rng.range(0.18, 0.28),
          ry: rng.range(0.1, 0.16),
        }
      : null;

  const bandFreq = rng.range(7.2, 11.5);
  const bandPhase = rng.range(0, Math.PI * 2);
  const facetAngleA = rng.range(0, Math.PI);
  const facetAngleB = facetAngleA + rng.range(0.85, 1.25);

  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5 - half) * invHalf;
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - half) * invHalf;
      const distSq = nx * nx + ny * ny;
      if (distSq > 1.0) continue;
      const dist = Math.sqrt(distSq);
      const idx = (py * size + px) * 4;
      const [sx, sy] = projectSphere(nx, ny, dist);

      // Soft spherical limb anti-aliasing
      const edgeAlpha = dist > 0.975 ? clamp01((1 - dist) / 0.025) : 1;

      let r = 64;
      let g = 76;
      let b = 96;

      if (category === 'FROZEN_ORPHAN') {
        const warp = fbm2D(sx * 2.2 + 4.1, sy * 2.2 - 3.3, seed + 17, 3) - 0.5;
        const base = fbm2D(sx * 2.8 + warp * 0.9, sy * 2.8 - warp * 0.8, seed + 41, 4);
        const ridgeRaw = Math.abs(
          fbm2D(sx * 4.6 - 1.7, sy * 4.6 + 2.9, seed + 89, 4) - 0.5,
        );
        const crack = Math.pow(clamp01(1 - ridgeRaw * 11.5), 2.4);
        const deepIce: RgbTriplet = [26, 38, 62];
        const slateIce: RgbTriplet = [68, 92, 124];
        const frostRidge: RgbTriplet = [178, 218, 245];
        let col = mixRgb(deepIce, slateIce, smoothRange(base, 0.28, 0.72));
        col = mixRgb(col, frostRidge, crack * 0.82);

        // Subtle polar nitrogen-frost cap
        const pole = clamp01((Math.abs(sy) - 0.62) / 0.35);
        col = mixRgb(col, [202, 228, 248], pole * 0.32);

        r = col[0];
        g = col[1];
        b = col[2];

        if (cData) {
          const wisp = fbm2D(sx * 3.1 + 9.2, sy * 2.4 - 5.1, seed + 173, 4);
          const ca = clamp01((wisp - 0.56) * 2.8) * 0.52 * edgeAlpha;
          cData[idx] = 186;
          cData[idx + 1] = 224;
          cData[idx + 2] = 250;
          cData[idx + 3] = Math.round(ca * 255);
        }
      } else if (category === 'GEOTHERMAL_ROGUE') {
        const warpX = fbm2D(sx * 2.4 + 2.1, sy * 2.4 - 1.8, seed + 31, 3) - 0.5;
        const warpY = fbm2D(sx * 2.4 - 3.7, sy * 2.4 + 4.4, seed + 59, 3) - 0.5;
        const crust = fbm2D(sx * 3.2 + warpX * 0.9, sy * 3.2 + warpY * 0.9, seed + 103, 4);
        const riftNoise = Math.abs(
          fbm2D(sx * 3.8 + warpX * 1.35, sy * 3.8 + warpY * 1.35, seed + 149, 4) - 0.5,
        );
        const rift = Math.pow(clamp01(1 - riftNoise * 13.0), 2.3);
        const hotspot = clamp01(
          (fbm2D(sx * 4.5 - 6.1, sy * 4.5 + 3.2, seed + 223, 3) - 0.66) * 4.2,
        );
        const glow = clamp01(rift * 0.95 + hotspot * 0.55);

        const basaltDark: RgbTriplet = [18, 17, 22];
        const basaltMid: RgbTriplet = [52, 42, 46];
        const ashCrust: RgbTriplet = [84, 72, 74];
        let col = mixRgb(basaltDark, basaltMid, smoothRange(crust, 0.25, 0.72));
        col = mixRgb(col, ashCrust, smoothRange(crust, 0.68, 0.92) * 0.45);
        col = mixRgb(col, [185, 62, 22], glow * 0.75);
        r = col[0];
        g = col[1];
        b = col[2];

        if (eData && glow > 0.08) {
          const core = clamp01((glow - 0.45) / 0.55);
          const eCol = mixRgb([234, 68, 28], [254, 215, 110], core);
          eData[idx] = eCol[0];
          eData[idx + 1] = eCol[1];
          eData[idx + 2] = eCol[2];
          eData[idx + 3] = Math.round(clamp01(glow * 1.15) * edgeAlpha * 255);
        }
      } else if (category === 'ROGUE_GIANT') {
        const turb = fbm2D(sx * 2.6 + 1.4, sy * 4.2 - 2.3, seed + 71, 4) - 0.5;
        const fine = fbm2D(sx * 5.8 - 4.1, sy * 8.4 + 1.7, seed + 131, 3) - 0.5;
        const lat = sy * bandFreq + turb * 2.35 + fine * 0.45 + bandPhase;
        const wave = 0.5 + 0.5 * Math.sin(lat);
        const subWave = 0.5 + 0.5 * Math.cos(lat * 1.9 + turb * 2.8);

        const deepVoid: RgbTriplet = [20, 14, 34];
        const plumBand: RgbTriplet = [66, 32, 92];
        const slateBand: RgbTriplet = [44, 42, 74];
        const emberMist: RgbTriplet = [128, 36, 74];
        let col = mixRgb(deepVoid, plumBand, wave);
        col = mixRgb(col, slateBand, subWave * 0.48);
        col = mixRgb(col, emberMist, clamp01((wave - 0.68) * 2.6) * 0.65);

        // Swirling storm eye
        let vortexHeat = 0;
        if (giantVortex) {
          const dx = (sx - giantVortex.x) / giantVortex.rx;
          const dy = (sy - giantVortex.y) / giantVortex.ry;
          const vd = Math.hypot(dx, dy);
          if (vd < 1.0) {
            const vFactor = clamp01(1 - vd);
            col = mixRgb(col, [164, 48, 92], vFactor * 0.65);
            vortexHeat = vFactor * vFactor * 0.8;
          }
        }

        // Polar darkening
        const poleDark = 1 - clamp01((Math.abs(sy) - 0.65) / 0.35) * 0.32;
        const finalCol = scaleRgb(col, poleDark);
        r = finalCol[0];
        g = finalCol[1];
        b = finalCol[2];

        // Sub-brown dwarf infrared glow seeping through narrow dark cloud gaps
        if (eData) {
          const riftGap = clamp01((0.26 - wave) / 0.26);
          const streak = fbm2D(sx * 4.5 + 3.2, sy * 9.0 - 1.9, seed + 257, 3);
          const ir = clamp01(riftGap * smoothRange(streak, 0.46, 0.82) * 0.95 + vortexHeat * 0.65);
          if (ir > 0.06) {
            const eCol = mixRgb([190, 24, 93], [251, 113, 133], clamp01(ir * 1.2));
            eData[idx] = eCol[0];
            eData[idx + 1] = eCol[1];
            eData[idx + 2] = eCol[2];
            eData[idx + 3] = Math.round(ir * 0.78 * edgeAlpha * 255);
          }
        }
      } else if (category === 'RINGED_ROGUE') {
        const base = fbm2D(sx * 3.0 + 5.2, sy * 3.0 - 2.6, seed + 67, 4);
        const ridge = Math.abs(
          fbm2D(sx * 5.2 - 3.1, sy * 5.2 + 4.4, seed + 127, 4) - 0.5,
        );
        const fracture = Math.pow(clamp01(1 - ridge * 10.5), 2.1);
        // Equatorial frost dusting from ring infall
        const eqBand = Math.exp(-Math.pow(sy * 4.8, 2)) * 0.45;
        const rockDark: RgbTriplet = [38, 46, 62];
        const rockLight: RgbTriplet = [96, 112, 134];
        const iceDust: RgbTriplet = [194, 228, 248];
        let col = mixRgb(rockDark, rockLight, smoothRange(base, 0.25, 0.75));
        col = mixRgb(col, iceDust, clamp01(fracture * 0.6 + eqBand));
        r = col[0];
        g = col[1];
        b = col[2];
      } else if (category === 'ABYSSAL_ROGUE') {
        // Hydrogen-blanketed dark liquid ocean with glowing chemosynthetic blooms
        const warpX = fbm2D(sx * 2.2 + 3.4, sy * 2.2 - 2.9, seed + 47, 3) - 0.5;
        const warpY = fbm2D(sx * 2.2 - 4.1, sy * 2.2 + 3.7, seed + 79, 3) - 0.5;
        const depth = fbm2D(sx * 2.6 + warpX * 1.1, sy * 2.6 + warpY * 1.1, seed + 113, 4);
        const bloomNoise = fbm2D(
          sx * 4.2 + warpX * 1.4,
          sy * 4.2 + warpY * 1.4,
          seed + 199,
          4,
        );
        const filament = Math.pow(
          clamp01(1 - Math.abs(fbm2D(sx * 5.0 - 2.1, sy * 5.0 + 1.8, seed + 269, 3) - 0.5) * 11),
          2.0,
        );
        const bloom = clamp01(
          smoothRange(bloomNoise, 0.56, 0.84) * 0.85 + filament * 0.45,
        );

        const abyss: RgbTriplet = [7, 19, 36];
        const trench: RgbTriplet = [16, 48, 72];
        const reef: RgbTriplet = [24, 94, 112];
        let col = mixRgb(abyss, trench, smoothRange(depth, 0.25, 0.72));
        col = mixRgb(col, reef, bloom * 0.65);
        r = col[0];
        g = col[1];
        b = col[2];

        if (cData) {
          const haze = fbm2D(sx * 2.8 + 6.4, sy * 2.1 - 3.8, seed + 331, 4);
          const ca = clamp01((haze - 0.48) * 2.2) * 0.48 * edgeAlpha;
          cData[idx] = 125;
          cData[idx + 1] = 211;
          cData[idx + 2] = 232;
          cData[idx + 3] = Math.round(ca * 255);
        }

        if (eData && bloom > 0.14) {
          const violetShift = smoothRange(depth, 0.52, 0.84);
          const eCol = mixRgb([45, 212, 191], [167, 139, 250], violetShift);
          eData[idx] = eCol[0];
          eData[idx + 1] = eCol[1];
          eData[idx + 2] = eCol[2];
          eData[idx + 3] = Math.round(clamp01(bloom * 1.05) * edgeAlpha * 255);
        }
      } else if (category === 'CORE_REMNANT') {
        // Stripped iron-nickel metallic planetary core with radioactive decay seams
        const warp = fbm2D(sx * 2.8 + 1.5, sy * 2.8 - 2.2, seed + 61, 3) - 0.5;
        const plate = fbm2D(sx * 3.8 + warp * 0.8, sy * 3.8 - warp * 0.8, seed + 109, 4);
        const striation = Math.sin((sx * 8.5 + sy * 5.0) + plate * 4.0) * 0.5 + 0.5;
        const seamRaw = Math.abs(
          fbm2D(sx * 4.4 + warp * 1.25, sy * 4.4 - warp * 1.1, seed + 181, 4) - 0.5,
        );
        const seam = Math.pow(clamp01(1 - seamRaw * 14.0), 2.4);

        const gunmetal: RgbTriplet = [28, 34, 44];
        const nickel: RgbTriplet = [78, 88, 102];
        const steel: RgbTriplet = [118, 132, 148];
        let col = mixRgb(gunmetal, nickel, smoothRange(plate, 0.24, 0.72));
        col = mixRgb(col, steel, striation * 0.34);
        col = mixRgb(col, [48, 148, 104], seam * 0.65);
        r = col[0];
        g = col[1];
        b = col[2];

        if (eData && seam > 0.08) {
          const hotAmber = smoothRange(plate, 0.58, 0.86);
          const eCol = mixRgb([52, 211, 153], [251, 191, 36], hotAmber);
          eData[idx] = eCol[0];
          eData[idx + 1] = eCol[1];
          eData[idx + 2] = eCol[2];
          eData[idx + 3] = Math.round(clamp01(seam * 1.2) * edgeAlpha * 255);
        }
      } else if (category === 'CRYSTALLINE_ROGUE') {
        // Faceted dark-amethyst & prism-cyan crystal monolith refracting nebula light
        const uA = sx * Math.cos(facetAngleA) + sy * Math.sin(facetAngleA);
        const vA = -sx * Math.sin(facetAngleA) + sy * Math.cos(facetAngleA);
        const uB = sx * Math.cos(facetAngleB) + sy * Math.sin(facetAngleB);
        const vB = -sx * Math.sin(facetAngleB) + sy * Math.cos(facetAngleB);
        const jitter = fbm2D(sx * 3.0 + 2.3, sy * 3.0 - 1.9, seed + 157, 3) * 0.45;
        const cellA = Math.floor((uA * 3.6 + jitter) * 1.6);
        const cellB = Math.floor((vA * 3.4 - jitter) * 1.6);
        const cellC = Math.floor((uB * 3.1 + vB * 2.3) * 1.5);
        const facetHash =
          Math.abs(Math.sin(cellA * 12.9898 + cellB * 78.233 + cellC * 37.719 + seed * 0.001)) % 1;
        const fracA = Math.abs(((uA * 3.6 + jitter) * 1.6) - Math.round((uA * 3.6 + jitter) * 1.6));
        const fracB = Math.abs(((vA * 3.4 - jitter) * 1.6) - Math.round((vA * 3.4 - jitter) * 1.6));
        const edgeDist = Math.min(fracA, fracB);
        const edgeGlow = Math.pow(clamp01(1 - edgeDist * 11.5), 2.2);

        const deepAmethyst: RgbTriplet = [38, 16, 68];
        const royalViolet: RgbTriplet = [104, 38, 148];
        const prismCyan: RgbTriplet = [56, 152, 198];
        let col = mixRgb(deepAmethyst, royalViolet, facetHash);
        col = mixRgb(col, prismCyan, smoothRange(facetHash, 0.58, 0.92) * 0.72);
        col = mixRgb(col, [240, 171, 252], edgeGlow * 0.78);
        r = col[0];
        g = col[1];
        b = col[2];

        if (eData) {
          const shimmer = clamp01(edgeGlow * 0.95 + (facetHash > 0.84 ? 0.35 : 0));
          if (shimmer > 0.08) {
            const eCol = mixRgb([232, 121, 249], [103, 232, 249], facetHash);
            eData[idx] = eCol[0];
            eData[idx + 1] = eCol[1];
            eData[idx + 2] = eCol[2];
            eData[idx + 3] = Math.round(shimmer * 0.92 * edgeAlpha * 255);
          }
        }
      } else {
        // CARBON_ROGUE: pitch-black graphite & tar crust with subtle diamond-dust specular flecks
        const base = fbm2D(sx * 3.4 + 1.9, sy * 3.4 - 4.7, seed + 97, 4);
        const strata = Math.sin(sy * 9.0 + base * 5.2) * 0.5 + 0.5;
        const obsidian: RgbTriplet = [12, 13, 18];
        const graphite: RgbTriplet = [36, 40, 52];
        const sheen: RgbTriplet = [72, 86, 112];
        let col = mixRgb(obsidian, graphite, smoothRange(base, 0.22, 0.78));
        col = mixRgb(col, sheen, strata * 0.28);
        r = col[0];
        g = col[1];
        b = col[2];

        if (eData) {
          const sparkleNoise = fbm2D(sx * 16.5 + 7.1, sy * 16.5 - 8.3, seed + 313, 2);
          if (sparkleNoise > 0.79) {
            const glint = clamp01((sparkleNoise - 0.79) / 0.14);
            eData[idx] = 178;
            eData[idx + 1] = 216;
            eData[idx + 2] = 255;
            eData[idx + 3] = Math.round(glint * 0.68 * edgeAlpha * 255);
          }
        }
      }

      // Apply impact crater shading on solid rogue worlds
      if (craters.length > 0) {
        let shadeMod = 1.0;
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dx = sx - cr.x;
          const dy = sy - cr.y;
          const d = Math.hypot(dx, dy) / cr.r;
          if (d < 1.25) {
            if (d < 0.85) {
              shadeMod -= (1 - d / 0.85) * 0.24 * cr.depth;
            } else {
              const rim = 1 - Math.abs(d - 1.0) / 0.25;
              shadeMod += clamp01(rim) * 0.2 * cr.depth;
            }
          }
        }
        r = Math.max(0, Math.min(255, Math.round(r * shadeMod)));
        g = Math.max(0, Math.min(255, Math.round(g * shadeMod)));
        b = Math.max(0, Math.min(255, Math.round(b * shadeMod)));
      }

      // Subtle spherical darkening toward limb
      const limbShade = 0.68 + 0.32 * Math.sqrt(Math.max(0, 1 - distSq));
      sData[idx] = Math.round(r * limbShade);
      sData[idx + 1] = Math.round(g * limbShade);
      sData[idx + 2] = Math.round(b * limbShade);
      sData[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }

  sCtx.putImageData(sImg, 0, 0);
  if (cCtx && cImg) cCtx.putImageData(cImg, 0, 0);
  if (eCtx && eImg) eCtx.putImageData(eImg, 0, 0);

  return setLruMapEntry(
    bakedRogueCache,
    poi.seed,
    {
      surfaceCanvas,
      cloudCanvas,
      emissiveCanvas,
    },
    MAX_CACHED_ROGUES,
  );
}

function smoothRange(v: number, edge0: number, edge1: number): number {
  const t = clamp01((v - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}
