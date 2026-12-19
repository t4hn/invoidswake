import {
  DiscoveryState,
  GalaxyConfig,
  SectorData,
  UniverseState,
} from '../types/universe';
import { getHexNeighbors } from './hexMath';
import { generateSector, sectorKey } from './worldGen';

export function getDiscoveryState(
  discovery: Record<string, DiscoveryState>,
  gridX: number,
  gridY: number,
): DiscoveryState {
  return discovery[sectorKey(gridX, gridY)] ?? 'UNEXPLORED';
}

/**
 * Ensures a sector is generated and cached in `sectors` (lazy on-demand generation).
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
  if (existing) return existing;
  const generated = generateSector(globalSeed, gridX, gridY, galaxyConfig);
  sectors[key] = generated;
  return generated;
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

export function getCurrentSector(state: UniverseState): SectorData {
  const key = sectorKey(state.currentGridX, state.currentGridY);
  const cached = state.sectors[key];
  if (cached) return cached;
  return generateSector(
    state.globalSeed,
    state.currentGridX,
    state.currentGridY,
    state.galaxyConfig,
  );
}
