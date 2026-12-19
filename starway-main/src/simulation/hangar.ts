import { HomeBaseConfig, UniverseState } from '../types/universe';
import { getEffectiveShipSpec, sanitizeShipName } from './ships';
import {
  DEFAULT_STATION_NAME,
  getOutpostRelativeVelocity,
  getSectorOutpost,
  sanitizeStationName,
  selectHomeOutpostPlanetIndex,
} from './orbitalMath';
import {
  ensureSectorCached,
  getCurrentSector,
  getDiscoveryState,
} from './sectorCache';

export const DOCKING_RECAPTURE_COOLDOWN = 1.6;

/**
 * Designates any visited star system (with at least 1 planet) as the player's Home System,
 * spawning a Frontier Outpost around its most habitable / primary planet.
 */
export function setHomeBaseSystem(
  state: UniverseState,
  gridX: number,
  gridY: number,
  stationName?: string,
): UniverseState {
  if (getDiscoveryState(state.discovery, gridX, gridY) !== 'VISITED') {
    return state;
  }

  const nextSectors = { ...state.sectors };
  const targetSector = ensureSectorCached(
    nextSectors,
    state.globalSeed,
    gridX,
    gridY,
    state.galaxyConfig,
  );
  if (targetSector.planets.length === 0) {
    return state;
  }

  const isSameSector =
    state.homeBase !== null &&
    state.homeBase.q === gridX &&
    state.homeBase.r === gridY;

  const planetIndex =
    isSameSector &&
    state.homeBase &&
    state.homeBase.planetIndex >= 0 &&
    state.homeBase.planetIndex < targetSector.planets.length
      ? state.homeBase.planetIndex
      : selectHomeOutpostPlanetIndex(targetSector);

  if (planetIndex < 0) return state;

  const resolvedName = sanitizeStationName(
    stationName !== undefined
      ? stationName
      : state.homeBase?.stationName ?? DEFAULT_STATION_NAME,
  );

  const nextHomeBase: HomeBaseConfig = {
    q: gridX,
    r: gridY,
    planetIndex,
    stationName: resolvedName,
  };

  let nextShip = state.ship;
  let nextWaypoint = state.activeWaypoint;

  if (!isSameSector) {
    // Relocating away from the previous Home System releases any active docking lock
    if (state.ship.isDocked) {
      nextShip = {
        ...state.ship,
        isDocked: false,
        dockedStationName: null,
        dockingCooldown: DOCKING_RECAPTURE_COOLDOWN,
      };
    }
    if (nextWaypoint?.targetKind === 'OUTPOST') {
      nextWaypoint = null;
    }
  } else {
    if (state.ship.isDocked) {
      nextShip = {
        ...state.ship,
        dockedStationName: resolvedName,
      };
    }
    if (nextWaypoint?.targetKind === 'OUTPOST') {
      nextWaypoint = {
        ...nextWaypoint,
        label: resolvedName,
      };
    }
  }

  return {
    ...state,
    sectors: nextSectors,
    homeBase: nextHomeBase,
    ship: nextShip,
    activeWaypoint: nextWaypoint,
  };
}

/**
 * Updates the custom station name of the active Home Base Frontier Outpost.
 */
export function renameHomeBaseStation(
  state: UniverseState,
  newName: string,
): UniverseState {
  if (!state.homeBase) return state;
  const cleaned = sanitizeStationName(newName);
  const nextHomeBase: HomeBaseConfig = {
    ...state.homeBase,
    stationName: cleaned,
  };
  const nextShip = state.ship.isDocked
    ? { ...state.ship, dockedStationName: cleaned }
    : state.ship;
  const nextWaypoint =
    state.activeWaypoint?.targetKind === 'OUTPOST'
      ? { ...state.activeWaypoint, label: cleaned }
      : state.activeWaypoint;

  return {
    ...state,
    homeBase: nextHomeBase,
    ship: nextShip,
    activeWaypoint: nextWaypoint,
  };
}

/**
 * Smoothly releases the ship from Station-Keeping / Docked state (e.g. from Ship OS drawer).
 */
export function undockShip(state: UniverseState): UniverseState {
  if (!state.ship.isDocked) return state;
  const activeSector = getCurrentSector(state);
  const activeOutpost = getSectorOutpost(activeSector, state.homeBase);
  const relVel = activeOutpost
    ? getOutpostRelativeVelocity(activeOutpost, state.worldTime)
    : { x: 0, y: 0 };
  const nextEventId = state.eventCounter + 1;
  const stationName =
    state.ship.dockedStationName ??
    activeOutpost?.stationName ??
    DEFAULT_STATION_NAME;

  return {
    ...state,
    eventCounter: nextEventId,
    lastDockingEvent: {
      id: nextEventId,
      docked: false,
      stationName,
    },
    ship: {
      ...state.ship,
      vx: relVel.x,
      vy: relVel.y,
      speed: Math.hypot(relVel.x, relVel.y),
      isDocked: false,
      dockedStationName: null,
      dockingCooldown: DOCKING_RECAPTURE_COOLDOWN,
    },
  };
}

/**
 * Swaps the player's active hull while docked at their Home Outpost.
 * Preserves station-keeping coordinates cleanly and clears transient exhaust trails.
 */
export function boardHangarShip(
  state: UniverseState,
  shipId: string,
): UniverseState {
  if (!state.ship.isDocked) return state;
  if (state.activeShipId === shipId) return state;
  const target = state.hangarShips.find((s) => s.id === shipId);
  if (!target) return state;
  const targetSpec = getEffectiveShipSpec(target);
  const clampedHull = Math.max(
    1,
    Math.min(targetSpec.maxHull, target.currentHull ?? targetSpec.maxHull),
  );

  return {
    ...state,
    activeShipId: target.id,
    particles: [],
    particleAccumulator: 0,
    ship: {
      ...state.ship,
      thrustLevel: 0,
      hull: clampedHull,
      maxHull: targetSpec.maxHull,
      shield: targetSpec.maxShield,
      maxShield: targetSpec.maxShield,
      shieldRegenCooldown: 0,
      shieldHitFlash: 0,
      hullHitFlash: 0,
      activeHazardCause: null,
    },
  };
}

/**
 * Updates the custom callsign of any owned ship in the player's hangar roster.
 */
export function renameHangarShip(
  state: UniverseState,
  shipId: string,
  newName: string,
): UniverseState {
  const idx = state.hangarShips.findIndex((s) => s.id === shipId);
  if (idx < 0) return state;
  const existing = state.hangarShips[idx];
  const cleaned = sanitizeShipName(newName, existing.hullType);
  if (cleaned === existing.customName) return state;

  const nextHangar = state.hangarShips.map((ship, i) =>
    i === idx ? { ...ship, customName: cleaned } : ship,
  );
  return {
    ...state,
    hangarShips: nextHangar,
  };
}
