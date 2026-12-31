import type {
  GalacticRegionKind,
  GalaxyConfig,
  NebulaRegionInfo,
} from '../../types/universe';
import {
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  SQRT3,
  axialToHexPlane,
} from '../hexMath';
import { START_GRID_X, START_GRID_Y } from '../orbitalMath';
import { fbm2D, hashStringToSeed } from '../prng';
import { NEBULA_PALETTES } from './catalogs';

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

const MAX_GALACTIC_SEED_CACHE = 32;
const galacticSeedCache = new Map<string, GalacticFieldSeeds>();
const START_HEX_PLANE = axialToHexPlane(START_GRID_X, START_GRID_Y);
const START_HX = START_HEX_PLANE.x / SQRT3;
const START_HY = START_HEX_PLANE.y / SQRT3;
const HEX_CENTER_WORLD_SPACING = SECTOR_HEX_APOTHEM * 2;

function getGalacticFieldSeeds(globalSeed: string): GalacticFieldSeeds {
  const existing = galacticSeedCache.get(globalSeed);
  if (existing) {
    galacticSeedCache.delete(globalSeed);
    galacticSeedCache.set(globalSeed, existing);
    return existing;
  }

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
  if (galacticSeedCache.size >= MAX_GALACTIC_SEED_CACHE) {
    const oldest = galacticSeedCache.keys().next().value;
    if (oldest !== undefined) galacticSeedCache.delete(oldest);
  }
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
  spiralRidge: number;
  detailDensity: number;
  nebula: NebulaRegionInfo;
} {
  const starDensity = galaxyConfig?.starDensity ?? 1.0;
  const nebulaCoverage = galaxyConfig?.nebulaCoverage ?? 1.0;
  const seeds = getGalacticFieldSeeds(globalSeed);

  // Convert flat-top axial (q, r) to isotropic Euclidean hex coordinates (neighbor spacing = 1.0)
  const hexPos = axialToHexPlane(gridX, gridY);
  const hx = hexPos.x / SQRT3;
  const hy = hexPos.y / SQRT3;

  const { density, macroField, spiralRidge, detailDensity } =
    evaluateGalacticDensityAtHexPlane(seeds, hx, hy, starDensity);

  let regionKind: GalacticRegionKind;
  if (density >= 0.65) {
    regionKind = 'STAR_CLUSTER';
  } else if (density >= 0.49) {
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
    spiralRidge,
    detailDensity,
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
