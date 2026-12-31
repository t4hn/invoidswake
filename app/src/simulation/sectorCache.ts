import {
  DiscoveryState,
  GalaxyConfig,
  SectorData,
  UniverseState,
} from '../types/universe';
import { getHexNeighbors } from './hexMath';
import { generateSector, sectorKey } from './worldGen';

/**
 * Maximum number of unpinned SectorData geometries retained inside `UniverseState.sectors`.
 * Pinned sectors (active sector + 6 neighbors, home base, claimed territories, bookmarks,
 * and sectors with sightings) are always preserved; older unpinned sectors are evicted
 * in LRU order and regenerated deterministically on demand.
 */
export const MAX_CACHED_SECTORS = 64;

/**
 * Bounded read-through LRU cache used by Star Chart panning/inspection when rendering
 * discovered sectors that were evicted from `UniverseState.sectors`.
 */
const MAX_READ_THROUGH_SECTORS = 128;
const readThroughSectorCache = new Map<string, SectorData>();

export interface PruneSectorCacheOptions {
  currentGridX: number;
  currentGridY: number;
  homeBase?: { q: number; r: number } | null;
  claimedTerritories?: Record<string, unknown>;
  bookmarks?: Record<string, unknown>;
  bioSightings?: Record<string, readonly unknown[]>;
  phenomenonSightings?: Record<string, readonly unknown[]>;
  maxEntries?: number;
}

export function getDiscoveryState(
  discovery: Record<string, DiscoveryState>,
  gridX: number,
  gridY: number,
): DiscoveryState {
  return discovery[sectorKey(gridX, gridY)] ?? 'UNEXPLORED';
}

/**
 * Ensures a sector is generated and cached in `sectors` (lazy on-demand generation),
 * refreshing its LRU position in object key order.
 */
export function ensureSectorCached(
  sectors: Record<string, SectorData>,
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): SectorData {
  const key = sectorKey(gridX, gridY);
  const existing = sectors[key];
  if (existing) {
    // Refresh LRU order (delete + re-insert moves non-integer string key to tail)
    delete sectors[key];
    sectors[key] = existing;
    return existing;
  }
  const generated = generateSector(globalSeed, gridX, gridY, galaxyConfig);
  sectors[key] = generated;
  return generated;
}

/**
 * Prunes `sectors` in LRU order (oldest insertion first) down to `maxEntries`,
 * while preserving pinned sectors (active sector + its 6 neighbors, home base,
 * claimed territories, bookmarks, and sectors with recorded sightings).
 * Returns the original object reference if no eviction is required.
 */
export function pruneSectorCache(
  sectors: Record<string, SectorData>,
  options: PruneSectorCacheOptions,
): Record<string, SectorData> {
  const maxEntries = Math.max(7, options.maxEntries ?? MAX_CACHED_SECTORS);
  const keys = Object.keys(sectors);
  if (keys.length <= maxEntries) {
    return sectors;
  }

  const pinned = new Set<string>();
  pinned.add(sectorKey(options.currentGridX, options.currentGridY));
  for (const neighbor of getHexNeighbors(
    options.currentGridX,
    options.currentGridY,
  )) {
    pinned.add(sectorKey(neighbor.q, neighbor.r));
  }
  if (options.homeBase) {
    pinned.add(sectorKey(options.homeBase.q, options.homeBase.r));
  }
  if (options.claimedTerritories) {
    for (const k of Object.keys(options.claimedTerritories)) {
      pinned.add(k);
    }
  }
  if (options.bookmarks) {
    for (const k of Object.keys(options.bookmarks)) {
      pinned.add(k);
    }
  }
  if (options.bioSightings) {
    for (const [k, list] of Object.entries(options.bioSightings)) {
      if (list && list.length > 0) pinned.add(k);
    }
  }
  if (options.phenomenonSightings) {
    for (const [k, list] of Object.entries(options.phenomenonSightings)) {
      if (list && list.length > 0) pinned.add(k);
    }
  }

  let excess = keys.length - maxEntries;
  let pruned: Record<string, SectorData> | null = null;
  for (const key of keys) {
    if (excess <= 0) break;
    if (pinned.has(key)) continue;
    if (!pruned) {
      pruned = { ...sectors };
    }
    delete pruned[key];
    excess -= 1;
  }

  return pruned ?? sectors;
}

/**
 * Applies strict fog-of-war discovery when entering any axial hex (gridX, gridY) and lazily caches
 * the entered sector + its 6 equidistant adjacent hex neighbors across an unbounded grid:
 * - Entered sector becomes 'VISITED'.
 * - Adjacent flat-top hex neighbors (N, NE, SE, S, SW, NW) transition from 'UNEXPLORED' to 'SCANNED'.
 */
export function applySectorDiscovery(
  discovery: Record<string, DiscoveryState>,
  sectors: Record<string, SectorData>,
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): {
  nextDiscovery: Record<string, DiscoveryState>;
  nextSectors: Record<string, SectorData>;
  newlyDiscovered: boolean;
} {
  const currentKey = sectorKey(gridX, gridY);
  const newlyDiscovered = discovery[currentKey] !== 'VISITED';
  const nextDiscovery: Record<string, DiscoveryState> = { ...discovery };
  const nextSectors: Record<string, SectorData> = { ...sectors };

  nextDiscovery[currentKey] = 'VISITED';
  ensureSectorCached(nextSectors, globalSeed, gridX, gridY, galaxyConfig);

  const neighbors = getHexNeighbors(gridX, gridY);

  for (const neighbor of neighbors) {
    const nKey = sectorKey(neighbor.q, neighbor.r);
    if (!nextDiscovery[nKey] || nextDiscovery[nKey] === 'UNEXPLORED') {
      nextDiscovery[nKey] = 'SCANNED';
    }
    ensureSectorCached(nextSectors, globalSeed, neighbor.q, neighbor.r, galaxyConfig);
  }

  return { nextDiscovery, nextSectors, newlyDiscovered };
}

function getReadThroughCacheKey(
  globalSeed: string,
  galaxyConfig: GalaxyConfig | undefined,
  key: string,
): string {
  const cfg = galaxyConfig
    ? `${galaxyConfig.starDensity}:${galaxyConfig.nebulaCoverage}:${galaxyConfig.exoticFrequency}:${galaxyConfig.phenomenaRarity}:${galaxyConfig.lifeRarity}:${galaxyConfig.planetAbundance}`
    : 'default';
  return `${globalSeed}|${cfg}|${key}`;
}

function applyCustomNamesToSector(
  sector: SectorData,
  key: string,
  customSectorNames?: Record<string, string>,
  customBodyNames?: Record<string, string>,
): SectorData {
  const customName = customSectorNames?.[key];
  const needsSectorName = Boolean(customName) && customName !== sector.name;

  let starsChanged = false;
  let planetsChanged = false;
  let nextStars = sector.stars;
  let nextPlanets = sector.planets;

  if (customBodyNames) {
    const prefix = `${key}:`;
    nextStars = sector.stars.map((s) => {
      const override = customBodyNames[`${prefix}${s.id}`];
      if (override && override !== s.name) {
        starsChanged = true;
        return { ...s, name: override };
      }
      return s;
    });
    nextPlanets = sector.planets.map((p) => {
      const override = customBodyNames[`${prefix}${p.id}`];
      const renamePlanet = Boolean(override && override !== p.name);
      let moonsChanged = false;
      const nextMoons = p.moons.map((m) => {
        const moonOverride = customBodyNames[`${prefix}${m.id}`];
        if (moonOverride && moonOverride !== m.name) {
          moonsChanged = true;
          return { ...m, name: moonOverride };
        }
        return m;
      });
      if (renamePlanet || moonsChanged) {
        planetsChanged = true;
        return {
          ...p,
          ...(renamePlanet && override ? { name: override } : {}),
          ...(moonsChanged ? { moons: nextMoons } : {}),
        };
      }
      return p;
    });
  }

  if (!needsSectorName && !starsChanged && !planetsChanged) {
    return sector;
  }

  return {
    ...sector,
    ...(needsSectorName && customName ? { name: customName } : {}),
    ...(starsChanged ? { stars: nextStars } : {}),
    ...(planetsChanged ? { planets: nextPlanets } : {}),
  };
}

/**
 * Returns a sector from `state.sectors`, falling back to a bounded read-through LRU cache
 * and deterministic regeneration (with persisted sightings re-hydrated) on cache miss.
 */
export function getOrGenerateSector(
  state: UniverseState,
  gridX: number,
  gridY: number,
): SectorData {
  const key = sectorKey(gridX, gridY);
  const cached = state.sectors[key];
  if (cached) {
    return applyCustomNamesToSector(
      cached,
      key,
      state.customSectorNames,
      state.customBodyNames,
    );
  }

  const rtKey = getReadThroughCacheKey(state.globalSeed, state.galaxyConfig, key);
  let sector = readThroughSectorCache.get(rtKey);
  if (sector) {
    readThroughSectorCache.delete(rtKey);
    readThroughSectorCache.set(rtKey, sector);
  } else {
    sector = generateSector(state.globalSeed, gridX, gridY, state.galaxyConfig);
    readThroughSectorCache.set(rtKey, sector);
    if (readThroughSectorCache.size > MAX_READ_THROUGH_SECTORS) {
      const oldestKey = readThroughSectorCache.keys().next().value;
      if (oldestKey !== undefined) {
        readThroughSectorCache.delete(oldestKey);
      }
    }
  }

  const bio = state.bioSightings[key];
  const phen = state.phenomenonSightings[key];
  let hydrated = sector;
  if (
    (bio && bio.length > 0 && sector.sightedSpecies.length === 0) ||
    (phen && phen.length > 0 && sector.sightedPhenomena.length === 0)
  ) {
    hydrated = {
      ...sector,
      sightedSpecies: bio && bio.length > 0 ? bio : sector.sightedSpecies,
      sightedPhenomena: phen && phen.length > 0 ? phen : sector.sightedPhenomena,
    };
  }
  return applyCustomNamesToSector(
    hydrated,
    key,
    state.customSectorNames,
    state.customBodyNames,
  );
}

/**
 * Key-based variant of `getOrGenerateSector` for `"q,r"` keys.
 */
export function getOrGenerateSectorByKey(
  state: UniverseState,
  key: string,
): SectorData | null {
  const cached = state.sectors[key];
  if (cached) {
    return applyCustomNamesToSector(
      cached,
      key,
      state.customSectorNames,
      state.customBodyNames,
    );
  }
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const q = Number(parts[0]);
  const r = Number(parts[1]);
  if (!Number.isInteger(q) || !Number.isInteger(r)) return null;
  return getOrGenerateSector(state, q, r);
}

export function getCurrentSector(state: UniverseState): SectorData {
  return getOrGenerateSector(state, state.currentGridX, state.currentGridY);
}
