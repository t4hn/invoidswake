import {
  HomeBaseConfig,
  ShipLiveryId,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import {
  DEFAULT_SHIP_LIVERY_ID,
  isShipLiveryUnlocked,
  sanitizeShipLiveryId,
} from './liveries';
import {
  createOwnedShipFromHull,
  getEffectiveShipSpec,
  sanitizeShipName,
} from './ships';
import {
  DEFAULT_STATION_NAME,
  sanitizeStationName,
  selectHomeOutpostPlanetIndex,
} from './orbitalMath';
import {
  getResolvedOutpostRelativeVelocity,
  resolveActiveSectorOutpost,
} from './territory';
import {
  getLeisureStationRelativeVelocity,
  resolveActiveSectorLeisureStation,
} from './leisure';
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
  const dockedKind = state.ship.dockedStationKind ?? 'PLAYER_OUTPOST';
  const resolvedOutpost =
    dockedKind === 'PLAYER_OUTPOST'
      ? resolveActiveSectorOutpost(
          activeSector,
          state.homeBase,
          state.claimedTerritories,
        )
      : null;
  const activeLeisure =
    dockedKind === 'LEISURE_STATION'
      ? resolveActiveSectorLeisureStation(
          activeSector,
          state.homeBase,
          state.npcFactions,
        )
      : null;
  const relVel = resolvedOutpost
    ? getResolvedOutpostRelativeVelocity(resolvedOutpost, state.worldTime)
    : activeLeisure
      ? getLeisureStationRelativeVelocity(
          activeLeisure,
          activeSector,
          state.worldTime,
        )
      : { x: 0, y: 0 };
  const nextEventId = state.eventCounter + 1;
  const stationName =
    state.ship.dockedStationName ??
    activeLeisure?.name ??
    resolvedOutpost?.outpost.stationName ??
    DEFAULT_STATION_NAME;

  return {
    ...state,
    eventCounter: nextEventId,
    lastDockingEvent: {
      id: nextEventId,
      docked: false,
      stationName,
      stationKind: dockedKind,
    },
    ship: {
      ...state.ship,
      vx: relVel.x,
      vy: relVel.y,
      speed: Math.hypot(relVel.x, relVel.y),
      isDocked: false,
      dockedStationName: null,
      dockedStationKind: null,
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
  const clampedFuel = Math.max(
    0,
    Math.min(
      targetSpec.maxCruiseFuel,
      target.cruiseFuel ?? targetSpec.maxCruiseFuel,
    ),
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
      cruiseFuel: clampedFuel,
      maxCruiseFuel: targetSpec.maxCruiseFuel,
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

/**
 * Applies a hull paint / livery coat to an owned ship in the player's hangar roster.
 * Enforces Logbook Milestone unlocks for special liveries.
 */
export function setHangarShipLivery(
  state: UniverseState,
  shipId: string,
  liveryId: ShipLiveryId,
): UniverseState {
  const idx = state.hangarShips.findIndex((s) => s.id === shipId);
  if (idx < 0) return state;

  const cleanLivery = sanitizeShipLiveryId(liveryId);
  if (
    !isShipLiveryUnlocked(
      cleanLivery,
      state.logbook,
      state.terrariumState?.unlockedBioLiveries,
    )
  ) {
    return state;
  }

  const existing = state.hangarShips[idx];
  const currentLivery = existing.liveryId ?? DEFAULT_SHIP_LIVERY_ID;
  if (currentLivery === cleanLivery) return state;

  const nextHangar = state.hangarShips.map((ship, i) => {
    if (i !== idx) return ship;
    if (cleanLivery === DEFAULT_SHIP_LIVERY_ID) {
      const copy = { ...ship };
      delete copy.liveryId;
      return copy;
    }
    return { ...ship, liveryId: cleanLivery };
  });

  return {
    ...state,
    hangarShips: nextHangar,
  };
}

/**
 * Adds or removes the optional Admin / Test Valkyrie Heavy Cruiser in the player's hangar.
 * If disabled while currently boarded, safely transfers any cargo to the Outpost Warehouse
 * and switches the player back to their primary standard hull.
 */
export function setAdminTestCruiserEnabled(
  state: UniverseState,
  enabled: boolean,
): UniverseState {
  const existingCruiser = state.hangarShips.find(
    (s) => s.hullType === 'HEAVY_CRUISER',
  );

  if (enabled) {
    if (existingCruiser) return state;
    const idTaken = state.hangarShips.some((s) => s.id === 'ship-heavy-cruiser');
    const cruiser = createOwnedShipFromHull(
      'HEAVY_CRUISER',
      idTaken ? `ship-heavy-cruiser-${state.hangarShips.length + 1}` : undefined,
    );
    return {
      ...state,
      hangarShips: [...state.hangarShips, cruiser],
    };
  }

  if (!existingCruiser) return state;

  // Rescue any cargo stored aboard the removed test cruiser into the Outpost Warehouse
  let nextWarehouse: WarehouseInventory = state.outpostWarehouse;
  const removedCruisers = state.hangarShips.filter(
    (s) => s.hullType === 'HEAVY_CRUISER',
  );
  const hasAnyCargo = removedCruisers.some((s) => s.cargo.length > 0);
  if (hasAnyCargo) {
    nextWarehouse = { ...state.outpostWarehouse };
    for (const cruiser of removedCruisers) {
      for (const slot of cruiser.cargo) {
        if (slot.quantity > 0) {
          nextWarehouse[slot.itemId] = Math.min(
            9999999,
            (nextWarehouse[slot.itemId] ?? 0) + slot.quantity,
          );
        }
      }
    }
  }

  let nextHangar = state.hangarShips.filter(
    (s) => s.hullType !== 'HEAVY_CRUISER',
  );
  if (nextHangar.length === 0) {
    nextHangar = [createOwnedShipFromHull('HELIOS_SURVEYOR')];
  }

  const stillHasActive = nextHangar.some((s) => s.id === state.activeShipId);
  if (stillHasActive) {
    return {
      ...state,
      hangarShips: nextHangar,
      outpostWarehouse: nextWarehouse,
    };
  }

  const fallbackShip =
    nextHangar.find((s) => s.hullType === 'HELIOS_SURVEYOR') ?? nextHangar[0];
  const fallbackSpec = getEffectiveShipSpec(fallbackShip);
  const clampedHull = Math.max(
    1,
    Math.min(fallbackSpec.maxHull, fallbackShip.currentHull ?? fallbackSpec.maxHull),
  );
  const clampedFuel = Math.max(
    0,
    Math.min(
      fallbackSpec.maxCruiseFuel,
      fallbackShip.cruiseFuel ?? fallbackSpec.maxCruiseFuel,
    ),
  );

  return {
    ...state,
    activeShipId: fallbackShip.id,
    hangarShips: nextHangar,
    outpostWarehouse: nextWarehouse,
    particles: [],
    particleAccumulator: 0,
    ship: {
      ...state.ship,
      thrustLevel: 0,
      hull: clampedHull,
      maxHull: fallbackSpec.maxHull,
      cruiseFuel: clampedFuel,
      maxCruiseFuel: fallbackSpec.maxCruiseFuel,
      shield: fallbackSpec.maxShield,
      maxShield: fallbackSpec.maxShield,
      shieldRegenCooldown: 0,
      shieldHitFlash: 0,
      hullHitFlash: 0,
      activeHazardCause: null,
    },
  };
}
