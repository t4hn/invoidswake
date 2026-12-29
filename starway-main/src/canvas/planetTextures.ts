import { PlanetCategory, PlanetData } from '../types/universe';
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
    planet.category === 'VERDANT' ||
    planet.category === 'OCEANIC' ||
    planet.category === 'SAVANNA' ||
    planet.category === 'TUNDRA' ||
    planet.category === 'FROZEN' ||
    planet.category === 'TOXIC';
  const needsEmissive =
    planet.category === 'VOLCANIC' || planet.category === 'SCORCHED';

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

  // Pre-generate deterministic craters for ARID / SCORCHED / VOLCANIC worlds
  const craters: CraterSpec[] = [];
  if (
    planet.category === 'ARID' ||
    planet.category === 'SCORCHED' ||
    planet.category === 'VOLCANIC'
  ) {
    const count = planet.category === 'ARID' ? rng.int(12, 18) : rng.int(7, 11);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * 0.82;
      craters.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        r: rng.range(0.055, 0.165),
        depth: rng.range(0.55, 1.0),
      });
    }
  }

  // Pre-generate deterministic storm eyes for GAS_GIANT / ICE_GIANT
  const stormEyes: StormEyeSpec[] = [];
  if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
    const count = rng.int(1, 2);
    for (let i = 0; i < count; i++) {
      stormEyes.push({
        x: rng.range(-0.48, 0.48),
        y: rng.range(-0.44, 0.44),
        rx: rng.range(0.14, 0.24),
        ry: rng.range(0.08, 0.14),
        swirl: rng.range(1.6, 2.8) * (rng.chance(0.5) ? 1 : -1),
        color:
          planet.category === 'GAS_GIANT'
            ? ([217, 95, 36] as const)
            : ([30, 64, 175] as const),
        coreColor:
          planet.category === 'GAS_GIANT'
            ? ([254, 215, 170] as const)
            : ([186, 230, 253] as const),
      });
    }
  }

  const bandFreq = rng.range(9.5, 14.5);
  const bandPhase = rng.range(0, Math.PI * 2);
  const polarCapThreshold =
    planet.category === 'TUNDRA'
      ? rng.range(0.56, 0.66)
      : planet.category === 'VERDANT'
        ? rng.range(0.9, 0.96)
        : planet.category === 'SAVANNA'
          ? rng.range(0.87, 0.93)
          : planet.category === 'TERRAN'
            ? rng.range(0.76, 0.83)
            : rng.range(0.81, 0.88);
  const seaLevel =
    planet.category === 'OCEANIC'
      ? 0.655
      : planet.category === 'TUNDRA'
        ? 0.42
        : planet.category === 'VERDANT'
          ? 0.36
          : planet.category === 'SAVANNA'
            ? 0.34
            : 0.495;

  // Gas / Ice giant rich multi-stop palette
  const gasPalette: RgbTriplet[] =
    planet.category === 'GAS_GIANT'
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
        planet.category === 'OCEANIC' ||
        planet.category === 'VERDANT' ||
        planet.category === 'SAVANNA' ||
        planet.category === 'TUNDRA'
      ) {
        const elev = sampleTerranElevation(sx, sy, seed);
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
          if (planet.category === 'VERDANT') {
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

          if (planet.category === 'VERDANT') {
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
            planet.category === 'VERDANT'
              ? 0.5
              : planet.category === 'OCEANIC'
                ? 0.51
                : planet.category === 'SAVANNA'
                  ? 0.6
                  : planet.category === 'TUNDRA'
                    ? 0.57
                    : 0.545;
          if (cloudVal > cloudThreshold) {
            const density = clamp01((cloudVal - cloudThreshold) / (1 - cloudThreshold) * 1.9);
            const cAlpha = Math.round(
              edgeAlpha *
                Math.pow(density, 0.85) *
                (planet.category === 'SAVANNA' ? 168 : 218),
            );
            cImg.data[idx] = planet.category === 'SAVANNA' ? 254 : planet.category === 'VERDANT' ? 236 : 248;
            cImg.data[idx + 1] = planet.category === 'SAVANNA' ? 248 : planet.category === 'VERDANT' ? 253 : 251;
            cImg.data[idx + 2] = planet.category === 'SAVANNA' ? 232 : planet.category === 'VERDANT' ? 245 : 255;
            cImg.data[idx + 3] = cAlpha;
          }
        }
      } else if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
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

        // Two-stage shear turbulence domain warp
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

        const warpedLat = wy + shearA * 0.2 + shearB * 0.085;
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
        const palettePos = clamp01(zonalWave * 0.72 + eddyNoise * 0.28) * (gasPalette.length - 1);
        const pIdx = Math.min(gasPalette.length - 2, Math.floor(palettePos));
        const pFrac = palettePos - pIdx;
        rgb = mixRgb(gasPalette[pIdx], gasPalette[pIdx + 1], pFrac);

        // Subtle polar darkening on giants
        const polarShade = 1 - Math.pow(Math.abs(sy), 3.2) * 0.28;
        rgb = scaleRgb(rgb, polarShade);

        if (stormBlend > 0.01) {
          rgb = mixRgb(rgb, stormRgb, stormBlend);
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
    planet.category === 'OCEANIC' ||
    planet.category === 'VERDANT' ||
    planet.category === 'SAVANNA' ||
    planet.category === 'TUNDRA';
  const seaLevel =
    planet.category === 'OCEANIC'
      ? 0.655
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
