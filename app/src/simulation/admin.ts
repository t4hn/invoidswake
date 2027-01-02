import {
  DeepSpacePoiData,
  DiscoveryState,
  HostileShip,
  LocalSystemVessel,
  LogbookEntry,
  SalvageHazardKind,
  SalvagePoiKind,
  SectorData,
  ShipHullType,
  StationDeckLevelId,
  StationDeckState,
  SystemArchetype,
  SystemVesselRole,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import {
  getPlayerSystemVesselsInSector,
  SYSTEM_VESSEL_CATALOG,
} from './systemFleet';
import { createEmptyStationTrafficState } from './stationTraffic';
import { createSectorEcology } from './ecology';
import { createIdleScoopState } from './harvesting';
import { hexDistance } from './hexMath';
import { getHostileSpec, pickFaunaColorVariant } from './hostiles';
import {
  FARMING_LEVEL_XP_THRESHOLDS,
  isHydroponicsBedReady,
  tickHydroponicsState,
} from './hydroponics';
import { tickTerrariumState } from './terrarium';
import {
  addItemToShipHold,
  getInventoryItemDef,
} from './inventory';
import { LOGBOOK_CATALOG } from './logbook';
import { createIdleMiningBeamState } from './mining';
import {
  DEFAULT_STATION_NAME,
  getOutpostPosition,
  getPlanetPosition,
  getSectorOutpost,
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from './orbitalMath';
import { createSectorPhenomenaState } from './phenomena';
import { hashStringToSeed, SeededRng } from './prng';
import { getCommanderLevelInfo, grantStateXp } from './progression';
import { REFINED_MATERIAL_REGISTRY, tickRefineryJobs } from './refinery';
import { RESOURCE_LIST } from './resources';
import { reconcileRouteAfterWarp } from './routing';
import { SALVAGE_ITEM_REGISTRY } from './salvageCatalog';
import {
  applySectorDiscovery,
  ensureSectorCached,
  getCurrentSector,
  pruneSectorCache,
} from './sectorCache';
import {
  createOwnedShipFromHull,
  getActiveOwnedShip,
  getEffectiveShipSpec,
  SHIP_HULL_ORDER,
} from './ships';
import { tickShipyardJobs } from './shipyard';
import {
  MAX_STATION_DECK_LEVEL,
  STATION_DECK_CATALOG,
  tickStationBuildJobs,
} from './stationDecks';
import { generateSector } from './worldGen';

export type AdminArchetypeQuery =
  | SystemArchetype
  | 'BLACK_HOLE'
  | 'NEUTRON_STAR'
  | 'WHITE_DWARF';

export interface AdminTeleportResult {
  nextState: UniverseState;
  sector: SectorData;
  found: boolean;
  hops: number;
}

export interface AdminDiagnostics {
  sectorKey: string;
  sectorName: string;
  archetype: SystemArchetype;
  regionKind: string;
  sectorKind: string;
  sectorSeed: number;
  starCount: number;
  planetCount: number;
  beltCount: number;
  poiCount: number;
  bioCount: number;
  phenomenaCount: number;
  cometCount: number;
  discoveredSectors: number;
  visitedSectors: number;
  activeJobsCount: number;
  warehouseItemTypes: number;
  warehouseTotalUnits: number;
  worldTime: number;
  godMode: boolean;
  timeScale: number;
}

/**
 * Adds (or subtracts, clamped >= 0) Credits (CR) to the player wallet.
 */
export function adminGrantCredits(
  state: UniverseState,
  delta: number,
): UniverseState {
  if (!Number.isFinite(delta) || delta === 0) return state;
  const nextCredits = Math.max(0, Math.floor(state.credits + delta));
  return {
    ...state,
    credits: nextCredits,
  };
}

/**
 * Stocks the Outpost Warehouse with `quantityPerItem` of every raw resource,
 * refined material, and salvage item.
 */
export function adminStockWarehouse(
  state: UniverseState,
  quantityPerItem = 50,
): UniverseState {
  const qty = Math.max(1, Math.floor(quantityPerItem));
  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };

  for (const res of RESOURCE_LIST) {
    nextWarehouse[res.id] = (nextWarehouse[res.id] ?? 0) + qty;
  }
  for (const id of Object.keys(REFINED_MATERIAL_REGISTRY)) {
    nextWarehouse[id] = (nextWarehouse[id] ?? 0) + qty;
  }
  for (const id of Object.keys(SALVAGE_ITEM_REGISTRY)) {
    nextWarehouse[id] = (nextWarehouse[id] ?? 0) + qty;
  }

  return {
    ...state,
    outpostWarehouse: nextWarehouse,
  };
}

export type AdminSpawnItemDestination = 'WAREHOUSE' | 'CARGO';

/**
 * Spawns a specific inventory item (raw resource, refined material, hydroponics crop,
 * or salvage item) directly into the Station Warehouse or active Ship Cargo hold.
 */
export function adminSpawnInventoryItem(
  state: UniverseState,
  itemId: string,
  quantity: number,
  destination: AdminSpawnItemDestination = 'WAREHOUSE',
): { nextState: UniverseState; added: number; itemName: string } {
  const def = getInventoryItemDef(itemId);
  const qty = Math.max(1, Math.floor(quantity));
  if (!def || !Number.isFinite(qty)) {
    return { nextState: state, added: 0, itemName: itemId };
  }

  if (destination === 'WAREHOUSE') {
    const nextWarehouse: WarehouseInventory = {
      ...state.outpostWarehouse,
      [def.id]: (state.outpostWarehouse[def.id] ?? 0) + qty,
    };
    return {
      nextState: {
        ...state,
        outpostWarehouse: nextWarehouse,
      },
      added: qty,
      itemName: def.name,
    };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const spec = getEffectiveShipSpec(activeShip);
  const res = addItemToShipHold(activeShip.cargo, spec.cargoSlots, def.id, qty);
  if (res.added <= 0) {
    return { nextState: state, added: 0, itemName: def.name };
  }
  const nextHangarShips = state.hangarShips.map((s) =>
    s.id === activeShip.id ? { ...s, cargo: res.nextCargo } : s,
  );
  return {
    nextState: {
      ...state,
      hangarShips: nextHangarShips,
    },
    added: res.added,
    itemName: def.name,
  };
}

/**
 * Clears the currently boarded ship's onboard cargo hold.
 */
export function adminClearActiveCargo(state: UniverseState): UniverseState {
  const nextHangarShips = state.hangarShips.map((ship) =>
    ship.id === state.activeShipId ? { ...ship, cargo: [] } : ship,
  );
  return {
    ...state,
    hangarShips: nextHangarShips,
  };
}

/**
 * Clears all items from the Outpost Warehouse.
 */
export function adminClearWarehouse(state: UniverseState): UniverseState {
  return {
    ...state,
    outpostWarehouse: {},
  };
}

/**
 * Instantly completes all active Refinery, Shipyard, and Station Construction timers
 * and resets the Observatory sweep cooldown.
 */
export function adminCompleteAllJobs(state: UniverseState): UniverseState {
  let nextState = state;
  const hugeDt = 1_000_000;

  if (nextState.refineryJobs.length > 0) {
    const refTick = tickRefineryJobs(
      nextState.refineryJobs,
      nextState.outpostWarehouse,
      hugeDt,
    );
    nextState = {
      ...nextState,
      outpostWarehouse: refTick.nextWarehouse,
      refineryJobs: refTick.nextJobs,
      refineryCompletedCounter:
        nextState.refineryCompletedCounter + refTick.completedBatchesCount,
    };
  }

  if (nextState.shipyardJobs.length > 0) {
    const shipTick = tickShipyardJobs(
      nextState.shipyardJobs,
      nextState.hangarShips,
      nextState.eventCounter,
      hugeDt,
    );
    nextState = {
      ...nextState,
      hangarShips: shipTick.nextHangarShips,
      shipyardJobs: shipTick.nextJobs,
      eventCounter: shipTick.nextEventCounter,
      shipyardCompletedCounter:
        nextState.shipyardCompletedCounter + shipTick.completedCount,
      lastShipyardCompletedEvent:
        shipTick.lastCompletedEvent ?? nextState.lastShipyardCompletedEvent,
    };
  }

  if (nextState.stationBuildJobs.length > 0) {
    const buildTick = tickStationBuildJobs(
      nextState.stationBuildJobs,
      nextState.stationDecks,
      nextState.eventCounter,
      hugeDt,
    );
    nextState = {
      ...nextState,
      stationDecks: buildTick.nextDecks,
      stationBuildJobs: buildTick.nextJobs,
      eventCounter: buildTick.nextEventCounter,
      stationBuildCompletedCounter:
        nextState.stationBuildCompletedCounter + buildTick.completedCount,
      lastStationBuildCompletedEvent:
        buildTick.lastCompletedEvent ?? nextState.lastStationBuildCompletedEvent,
    };
  }

  if (nextState.hydroponicsState.beds.length > 0) {
    const hydroTick = tickHydroponicsState(
      nextState.hydroponicsState,
      hugeDt,
      1,
    );
    nextState = {
      ...nextState,
      hydroponicsState: hydroTick.nextState,
    };
  }

  nextState = {
    ...nextState,
    observatoryState: {
      ...nextState.observatoryState,
      lastSweepWorldTime: -9999,
    },
  };

  return nextState;
}

/**
 * Advances worldTime by `seconds` and ticks all background station timers accordingly.
 */
export function adminAdvanceWorldTime(
  state: UniverseState,
  seconds: number,
): UniverseState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  let nextState: UniverseState = {
    ...state,
    worldTime: state.worldTime + seconds,
  };

  if (nextState.refineryJobs.length > 0) {
    const refTick = tickRefineryJobs(
      nextState.refineryJobs,
      nextState.outpostWarehouse,
      seconds,
    );
    nextState = {
      ...nextState,
      outpostWarehouse: refTick.nextWarehouse,
      refineryJobs: refTick.nextJobs,
      refineryCompletedCounter:
        nextState.refineryCompletedCounter + refTick.completedBatchesCount,
    };
  }

  if (nextState.shipyardJobs.length > 0) {
    const shipTick = tickShipyardJobs(
      nextState.shipyardJobs,
      nextState.hangarShips,
      nextState.eventCounter,
      seconds,
    );
    nextState = {
      ...nextState,
      hangarShips: shipTick.nextHangarShips,
      shipyardJobs: shipTick.nextJobs,
      eventCounter: shipTick.nextEventCounter,
      shipyardCompletedCounter:
        nextState.shipyardCompletedCounter + shipTick.completedCount,
      lastShipyardCompletedEvent:
        shipTick.lastCompletedEvent ?? nextState.lastShipyardCompletedEvent,
    };
  }

  if (nextState.stationBuildJobs.length > 0) {
    const buildTick = tickStationBuildJobs(
      nextState.stationBuildJobs,
      nextState.stationDecks,
      nextState.eventCounter,
      seconds,
    );
    nextState = {
      ...nextState,
      stationDecks: buildTick.nextDecks,
      stationBuildJobs: buildTick.nextJobs,
      eventCounter: buildTick.nextEventCounter,
      stationBuildCompletedCounter:
        nextState.stationBuildCompletedCounter + buildTick.completedCount,
      lastStationBuildCompletedEvent:
        buildTick.lastCompletedEvent ?? nextState.lastStationBuildCompletedEvent,
    };
  }

  if (nextState.hydroponicsState.beds.length > 0) {
    const hydroTick = tickHydroponicsState(
      nextState.hydroponicsState,
      seconds,
      1,
    );
    nextState = {
      ...nextState,
      hydroponicsState: hydroTick.nextState,
    };
  }

  if ((nextState.terrariumState?.enclosures.length ?? 0) > 0) {
    const terrTick = tickTerrariumState(
      nextState.terrariumState,
      seconds,
      nextState.stationDecks.BIO_TERRARIUM ?? 0,
    );
    nextState = {
      ...nextState,
      terrariumState: terrTick.nextState,
    };
  }

  return nextState;
}

/**
 * Grants Farming XP toward Hydroponics Deck mastery.
 */
export function adminGrantFarmingXp(
  state: UniverseState,
  deltaXp: number,
): UniverseState {
  if (!Number.isFinite(deltaXp) || deltaXp <= 0) return state;
  return {
    ...state,
    hydroponicsState: {
      ...state.hydroponicsState,
      farmingXp: state.hydroponicsState.farmingXp + Math.floor(deltaXp),
    },
  };
}

/**
 * Sets Hydroponics Farming Mastery to maximum Level 10.
 */
export function adminMaxFarmingLevel(state: UniverseState): UniverseState {
  const maxXp =
    FARMING_LEVEL_XP_THRESHOLDS[FARMING_LEVEL_XP_THRESHOLDS.length - 1] ?? 3660;
  return {
    ...state,
    hydroponicsState: {
      ...state.hydroponicsState,
      farmingXp: Math.max(state.hydroponicsState.farmingXp, maxXp),
    },
  };
}

/**
 * Grants Commander XP via the standard progression helper so level-ups and events fire cleanly.
 */
export function adminGrantCommanderXp(
  state: UniverseState,
  deltaXp: number,
): UniverseState {
  if (!Number.isFinite(deltaXp) || deltaXp <= 0) return state;
  return grantStateXp(state, 'EXPLORATION', Math.floor(deltaXp));
}

/**
 * Advances the Commander directly to the next level threshold (no-op if already at max level).
 */
export function adminLevelUpCommander(state: UniverseState): UniverseState {
  const info = getCommanderLevelInfo(state.progression?.totalXp ?? 0);
  if (info.isMaxLevel || info.nextLevelXp === null || info.nextLevelXp <= info.totalXp) {
    return state;
  }
  const needed = Math.max(1, info.nextLevelXp - info.totalXp);
  return grantStateXp(state, 'EXPLORATION', needed);
}

/**
 * Sets runtime-only simulation time multiplier (clamped to [1, 20]).
 */
export function adminSetTimeScale(
  state: UniverseState,
  scale: number,
): UniverseState {
  const safeScale = Number.isFinite(scale)
    ? Math.max(1, Math.min(20, scale))
    : 1;
  return {
    ...state,
    adminTimeScale: safeScale,
  };
}

/**
 * Toggles runtime-only invincibility. Enabling restores hull & shield to max.
 */
export function adminSetGodMode(
  state: UniverseState,
  enabled: boolean,
): UniverseState {
  const base: UniverseState = {
    ...state,
    adminGodMode: enabled,
  };
  return enabled ? adminFullRestoreShip(base) : base;
}

/**
 * Restores the active ship's hull & shield to 100% and clears active hazard/death state.
 */
export function adminFullRestoreShip(state: UniverseState): UniverseState {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const spec = getEffectiveShipSpec(activeShip);
  const nextHangarShips = state.hangarShips.map((ship) =>
    ship.id === activeShip.id ? { ...ship, currentHull: spec.maxHull } : ship,
  );
  return {
    ...state,
    hangarShips: nextHangarShips,
    ship: {
      ...state.ship,
      hull: spec.maxHull,
      maxHull: spec.maxHull,
      shield: spec.maxShield,
      maxShield: spec.maxShield,
      shieldRegenCooldown: 0,
      thermalHeat: 0,
      activeHazardCause: null,
      isDestroyed: false,
      respawnTimer: 0,
    },
  };
}

/**
 * Applies direct hull damage (bypassing shields) to test damage visuals and repair flows.
 */
export function adminApplyTestDamage(
  state: UniverseState,
  hullFraction = 0.3,
): UniverseState {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const spec = getEffectiveShipSpec(activeShip);
  const dmg = Math.max(1, Math.round(spec.maxHull * Math.max(0.05, Math.min(0.9, hullFraction))));
  const nextHull = Math.max(1, Math.round(state.ship.hull - dmg));
  const nextHangarShips = state.hangarShips.map((ship) =>
    ship.id === activeShip.id ? { ...ship, currentHull: nextHull } : ship,
  );
  return {
    ...state,
    hangarShips: nextHangarShips,
    hullHitCounter: state.hullHitCounter + 1,
    cameraShake: Math.max(state.cameraShake, 6),
    ship: {
      ...state.ship,
      hull: nextHull,
      hullHitFlash: 1.0,
    },
  };
}

/**
 * Safely teleports the ship to any integer hex coordinate (gridX, gridY),
 * updating fog-of-war discovery, sector cache, ecology, phenomena, and route state.
 */
export function adminTeleportToSector(
  state: UniverseState,
  gridX: number,
  gridY: number,
): AdminTeleportResult {
  const q = Math.trunc(gridX);
  const r = Math.trunc(gridY);
  const hops = hexDistance(state.currentGridX, state.currentGridY, q, r);

  const { nextDiscovery, nextSectors } = applySectorDiscovery(
    state.discovery,
    state.sectors,
    state.globalSeed,
    q,
    r,
    state.galaxyConfig,
  );
  const prunedSectors = pruneSectorCache(nextSectors, {
    currentGridX: q,
    currentGridY: r,
    homeBase: state.homeBase,
    claimedTerritories: state.claimedTerritories,
    bookmarks: state.bookmarks,
    bioSightings: state.bioSightings,
    phenomenonSightings: state.phenomenonSightings,
  });

  const targetSector = ensureSectorCached(
    prunedSectors,
    state.globalSeed,
    q,
    r,
    state.galaxyConfig,
  );

  // Pick a safe spawn position outside any central star/corona
  let spawnX = 0;
  let spawnY = 2600;
  if (targetSector.stars.length > 0) {
    const maxStarR = Math.max(...targetSector.stars.map((s) => s.radius + s.orbitRadius));
    spawnY = Math.max(2200, maxStarR * 3.2 + 420);
  }
  if (targetSector.planets.length > 0) {
    const p0 = targetSector.planets[0];
    const pPos = getPlanetPosition(p0, state.worldTime);
    const angle = Math.atan2(pPos.y, pPos.x);
    spawnX = pPos.x + Math.cos(angle) * (p0.radius + 260);
    spawnY = pPos.y + Math.sin(angle) * (p0.radius + 260);
  }

  const nextEcology = createSectorEcology(targetSector, state.worldTime);
  const nextPhenomena = createSectorPhenomenaState(targetSector, state.worldTime);
  const routeRes = reconcileRouteAfterWarp(state.galacticRoute, q, r);

  const nextState: UniverseState = {
    ...state,
    currentGridX: q,
    currentGridY: r,
    sectors: prunedSectors,
    discovery: nextDiscovery,
    ecology: nextEcology,
    phenomenaState: nextPhenomena,
    galacticRoute: routeRes.nextRoute,
    activeWaypoint: null,
    asteroidNodes: {},
    miningPickups: [],
    activeSalvageFuses: [],
    salvageBlastEffects: [],
    stationTraffic: createEmptyStationTrafficState(),
    particles: [],
    warpFlashAlpha: 0.75,
    warpFlashDirection: null,
    warpFlashBlocked: false,
    ship: {
      ...state.ship,
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      speed: 0,
      cruiseActive: false,
      cruiseToggled: false,
      isDocked: false,
      dockedStationName: null,
      orbitSyncPlanetId: null,
      orbitSyncPlanetName: null,
      thermalHeat: 0,
      activeHazardCause: null,
      miningBeam: createIdleMiningBeamState(),
      scoop: createIdleScoopState(),
    },
  };

  return {
    nextState,
    sector: targetSector,
    found: true,
    hops,
  };
}

function sectorMatchesAdminQuery(
  sector: SectorData,
  query: AdminArchetypeQuery,
): boolean {
  if (query === 'BLACK_HOLE' || query === 'NEUTRON_STAR' || query === 'WHITE_DWARF') {
    return sector.stars.some((s) => s.objectKind === query);
  }
  return sector.archetype === query;
}

/**
 * Searches expanding hex rings around the ship's current sector for the nearest
 * sector matching the requested SystemArchetype or exotic star class, and teleports there.
 */
export function adminFindAndTeleportToArchetype(
  state: UniverseState,
  query: AdminArchetypeQuery,
  maxRadius = 24,
): AdminTeleportResult {
  const cx = state.currentGridX;
  const cy = state.currentGridY;

  for (let ring = 1; ring <= maxRadius; ring++) {
    for (let dq = -ring; dq <= ring; dq++) {
      for (let dr = -ring; dr <= ring; dr++) {
        if (hexDistance(0, 0, dq, dr) !== ring) continue;
        const q = cx + dq;
        const r = cy + dr;
        const candidate =
          state.sectors[sectorKey(q, r)] ??
          generateSector(state.globalSeed, q, r, state.galaxyConfig);
        if (sectorMatchesAdminQuery(candidate, query)) {
          return adminTeleportToSector(state, q, r);
        }
      }
    }
  }

  return {
    nextState: state,
    sector: getCurrentSector(state),
    found: false,
    hops: 0,
  };
}

/**
 * Teleports the ship directly to the Home Base system and docks at the Frontier Outpost.
 */
export function adminTeleportHomeDocked(state: UniverseState): UniverseState {
  const targetQ = state.homeBase?.q ?? START_GRID_X;
  const targetR = state.homeBase?.r ?? START_GRID_Y;
  const { nextState, sector } = adminTeleportToSector(state, targetQ, targetR);
  const outpost = getSectorOutpost(sector, nextState.homeBase);
  if (!outpost) return nextState;

  const hostPlanet = sector.planets[outpost.planetIndex];
  if (!hostPlanet) return nextState;

  const outpostPos = getOutpostPosition(outpost, hostPlanet, nextState.worldTime);
  const stationName = nextState.homeBase?.stationName ?? DEFAULT_STATION_NAME;

  return {
    ...nextState,
    ship: {
      ...nextState.ship,
      x: outpostPos.x + 96,
      y: outpostPos.y,
      vx: 0,
      vy: 0,
      speed: 0,
      isDocked: true,
      dockedStationName: stationName,
      dockingCooldown: 0,
    },
  };
}

/**
 * Reveals all hex sectors within `radius` hops of the current sector as at least 'SCANNED'.
 */
export function adminRevealHexRadius(
  state: UniverseState,
  radius = 4,
): UniverseState {
  const safeRadius = Math.max(1, Math.min(10, Math.floor(radius)));
  const nextDiscovery: Record<string, DiscoveryState> = { ...state.discovery };
  const cx = state.currentGridX;
  const cy = state.currentGridY;

  for (let dq = -safeRadius; dq <= safeRadius; dq++) {
    for (let dr = -safeRadius; dr <= safeRadius; dr++) {
      if (hexDistance(0, 0, dq, dr) > safeRadius) continue;
      const key = sectorKey(cx + dq, cy + dr);
      if (nextDiscovery[key] !== 'VISITED') {
        nextDiscovery[key] = 'SCANNED';
      }
    }
  }

  return {
    ...state,
    discovery: nextDiscovery,
  };
}

/**
 * Spawns an interactive salvage POI directly ahead of the ship in the current sector.
 */
export function adminSpawnSalvageNearShip(
  state: UniverseState,
  poiKind: SalvagePoiKind = 'DERELICT_WRECK',
  hazardKind: SalvageHazardKind = 'UNSTABLE_CORE',
): UniverseState {
  const sector = getCurrentSector(state);
  const nextEventCounter = state.eventCounter + 1;
  const dist = 260;
  const spawnX = state.ship.x + Math.cos(state.ship.angle) * dist;
  const spawnY = state.ship.y + Math.sin(state.ship.angle) * dist;

  const poiId = `${sector.key}-debug-salvage-${nextEventCounter}`;
  const isVolatile = hazardKind !== 'INTACT';
  const newPoi: DeepSpacePoiData = {
    id: poiId,
    name:
      poiKind === 'DERELICT_WRECK'
        ? `Debug Wreck #${nextEventCounter}`
        : poiKind === 'SIGNAL_CACHE'
          ? `Debug Signal Cache #${nextEventCounter}`
          : `Debug Survey Probe #${nextEventCounter}`,
    kind: poiKind,
    x: spawnX,
    y: spawnY,
    radius: poiKind === 'DERELICT_WRECK' ? 42 : 28,
    seed: (sector.seed + nextEventCounter * 7919) >>> 0,
    pulseSpeed: 1.8,
    pulseOffset: 0,
    color: hazardKind === 'ARMED_SCUTTLE' ? '#F43F5E' : '#F59E0B',
    secondaryColor: '#38BDF8',
    salvageHazard: hazardKind,
    blastRadius: isVolatile ? (hazardKind === 'ARMED_SCUTTLE' ? 360 : 280) : undefined,
    blastDamage: isVolatile ? (hazardKind === 'ARMED_SCUTTLE' ? 115 : 75) : undefined,
    fuseDuration: isVolatile ? (hazardKind === 'ARMED_SCUTTLE' ? 4.2 : 5.4) : undefined,
    salvageContext: 'Admin Spawn',
  };

  const nextSector: SectorData = {
    ...sector,
    pois: [...sector.pois, newPoi],
  };

  return {
    ...state,
    eventCounter: nextEventCounter,
    sectors: {
      ...state.sectors,
      [sector.key]: nextSector,
    },
  };
}

/**
 * Instantly spawns an active autonomous player system vessel ahead of the ship
 * in the current sector (bypassing credits, materials, sector cap, and build timer).
 */
export function adminSpawnSystemVessel(
  state: UniverseState,
  role: SystemVesselRole,
): UniverseState {
  const bp = SYSTEM_VESSEL_CATALOG[role];
  const nextEventCounter = state.eventCounter + 1;
  const sectorQ = state.currentGridX;
  const sectorR = state.currentGridY;
  const existingCount = (state.playerSystemVessels ?? []).length;
  const shortNum =
    getPlayerSystemVesselsInSector(state.playerSystemVessels, sectorQ, sectorR)
      .filter((v) => v.role === role).length + 1;

  const dist = 180;
  const spawnX = state.ship.x + Math.cos(state.ship.angle) * dist;
  const spawnY = state.ship.y + Math.sin(state.ship.angle) * dist;
  const patrolAngle = (existingCount * 1.9) % (Math.PI * 2);

  const vessel: LocalSystemVessel = {
    id: `admin-sys-${role.toLowerCase()}-${nextEventCounter}`,
    name: `${bp.shortLabel}-${shortNum}`,
    role,
    ownerKind: 'PLAYER',
    ownerFactionId: null,
    hullType: bp.hullType,
    accentColor: bp.accentColor,
    sectorQ,
    sectorR,
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    angle: state.ship.angle,
    activity: role === 'PATROL' ? 'ORBITING' : 'OUTBOUND',
    targetX: spawnX + Math.cos(state.ship.angle) * 900,
    targetY: spawnY + Math.sin(state.ship.angle) * 900,
    workTimer: 0,
    effectActive: false,
    beamTargetX: spawnX + Math.cos(state.ship.angle) * 900,
    beamTargetY: spawnY + Math.sin(state.ship.angle) * 900,
    cyclesCompleted: 0,
    patrolOrbitAngle: patrolAngle,
  };

  return {
    ...state,
    eventCounter: nextEventCounter,
    playerSystemVessels: [...(state.playerSystemVessels ?? []), vessel],
  };
}

export type AdminFaunaSpawnChoice =
  | 'VOID_MITE'
  | 'PLASMA_WASP'
  | 'RIFT_STALKER'
  | 'CRAG_LEECH'
  | 'SPORE_MEDUSA'
  | 'ABYSSAL_HYDRA'
  | 'SOLAR_BEHEMOTH'
  | 'ALL';

/**
 * Instantly spawns aggressive VOID_FAUNA near the player ship for QA / combat testing.
 */
export function adminSpawnFaunaNearShip(
  state: UniverseState,
  choice: AdminFaunaSpawnChoice = 'ALL',
): UniverseState {
  const archetypes: Array<Exclude<AdminFaunaSpawnChoice, 'ALL'>> =
    choice === 'ALL'
      ? [
          'VOID_MITE',
          'PLASMA_WASP',
          'CRAG_LEECH',
          'RIFT_STALKER',
          'SPORE_MEDUSA',
          'ABYSSAL_HYDRA',
          'SOLAR_BEHEMOTH',
        ]
      : [choice];

  let nextEventCounter = state.eventCounter;
  const spawned: HostileShip[] = [];
  const baseAngle = state.ship.angle;

  for (let i = 0; i < archetypes.length; i++) {
    const archetypeId = archetypes[i];
    const spec = getHostileSpec(archetypeId);
    nextEventCounter += 1;
    const rng = new SeededRng(
      hashStringToSeed(`${state.globalSeed}::ADMIN_FAUNA::${archetypeId}::${nextEventCounter}`),
    );
    const variant = pickFaunaColorVariant(archetypeId, rng);
    const displayName =
      variant && variant.rarity !== 'COMMON'
        ? `${variant.label} ${spec.name}`
        : spec.name;
    const spreadAngle =
      archetypes.length === 1
        ? baseAngle
        : baseAngle + (i - (archetypes.length - 1) * 0.5) * 0.85;
    const dist = archetypes.length === 1 ? 300 : 340 + i * 25;
    const sx = state.ship.x + Math.cos(spreadAngle) * dist;
    const sy = state.ship.y + Math.sin(spreadAngle) * dist;

    spawned.push({
      id: `admin-fauna-${archetypeId.toLowerCase()}-${nextEventCounter}`,
      archetypeId,
      factionId: spec.factionId,
      name: displayName,
      colorVariantId: variant?.id,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      angle: Math.atan2(state.ship.y - sy, state.ship.x - sx),
      hull: spec.maxHull,
      maxHull: spec.maxHull,
      shield: spec.maxShield,
      maxShield: spec.maxShield,
      shieldRegenCooldown: 0,
      shieldHitFlash: 0,
      hullHitFlash: 0,
      aiState: 'PATROL',
      alertTimer: 0,
      weaponCooldown: 0.4,
      lungeTimer: 0,
      lungeCooldown: 0.6,
      pulseCooldown: 1.0,
      pulseCharge: 0,
      hitCooldown: 0,
      anchorX: sx,
      anchorY: sy,
      orbitRadius: 160,
      orbitDirection: i % 2 === 0 ? 1 : -1,
      anchorPoiId: null,
    });
  }

  return {
    ...state,
    eventCounter: nextEventCounter,
    hostiles: [...(state.hostiles ?? []), ...spawned],
  };
}

export type AdminRaiderFleetChoice =
  | 'SCOUT_WING'
  | 'HEAVY_BLOCKADE'
  | 'DREADNOUGHT_FLEET';

/**
 * Instantly spawns a tiered Frontier Raider fleet ahead of the player ship for QA testing.
 */
export function adminSpawnRaiderFleetNearShip(
  state: UniverseState,
  choice: AdminRaiderFleetChoice = 'HEAVY_BLOCKADE',
): UniverseState {
  const fleet: Array<
    | 'RAIDER_INTERCEPTOR'
    | 'RAIDER_SCOUT'
    | 'RAIDER_CORVETTE'
    | 'RAIDER_FRIGATE'
    | 'RAIDER_DREADNOUGHT'
  > =
    choice === 'SCOUT_WING'
      ? ['RAIDER_SCOUT', 'RAIDER_INTERCEPTOR', 'RAIDER_INTERCEPTOR']
      : choice === 'DREADNOUGHT_FLEET'
        ? [
            'RAIDER_DREADNOUGHT',
            'RAIDER_CORVETTE',
            'RAIDER_SCOUT',
            'RAIDER_INTERCEPTOR',
          ]
        : [
            'RAIDER_FRIGATE',
            'RAIDER_CORVETTE',
            'RAIDER_INTERCEPTOR',
            'RAIDER_INTERCEPTOR',
          ];

  let nextEventCounter = state.eventCounter;
  const spawned: HostileShip[] = [];
  const baseAngle = state.ship.angle;
  const anchorX = state.ship.x + Math.cos(baseAngle) * 420;
  const anchorY = state.ship.y + Math.sin(baseAngle) * 420;

  for (let i = 0; i < fleet.length; i++) {
    const archetypeId = fleet[i];
    const spec = getHostileSpec(archetypeId);
    nextEventCounter += 1;
    const isCapital =
      archetypeId === 'RAIDER_DREADNOUGHT' || archetypeId === 'RAIDER_FRIGATE';
    const orbitR = isCapital ? 90 : 185 + i * 25;
    const angle = baseAngle + (i * Math.PI * 2) / fleet.length;
    const sx = anchorX + Math.cos(angle) * orbitR;
    const sy = anchorY + Math.sin(angle) * orbitR;

    spawned.push({
      id: `admin-raider-${archetypeId.toLowerCase()}-${nextEventCounter}`,
      archetypeId,
      factionId: spec.factionId,
      name: spec.name,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      angle: Math.atan2(state.ship.y - sy, state.ship.x - sx),
      hull: spec.maxHull,
      maxHull: spec.maxHull,
      shield: spec.maxShield,
      maxShield: spec.maxShield,
      shieldRegenCooldown: 0,
      shieldHitFlash: 0,
      hullHitFlash: 0,
      aiState: 'PATROL',
      alertTimer: 0,
      weaponCooldown: 0.4,
      anchorX,
      anchorY,
      orbitRadius: isCapital ? 160 : 240,
      orbitDirection: i % 2 === 0 ? 1 : -1,
      anchorPoiId: null,
    });
  }

  return {
    ...state,
    eventCounter: nextEventCounter,
    hostiles: [...(state.hostiles ?? []), ...spawned],
  };
}

/**
 * Unlocks all craftable non-admin ship hulls in the player's hangar.
 */
export function adminUnlockAllHulls(state: UniverseState): UniverseState {
  const ownedTypes = new Set<ShipHullType>(
    state.hangarShips.map((ship) => ship.hullType),
  );
  const additions = SHIP_HULL_ORDER.filter(
    (hullType) => hullType !== 'HEAVY_CRUISER' && !ownedTypes.has(hullType),
  ).map((hullType) => createOwnedShipFromHull(hullType));

  if (additions.length === 0) return state;

  return {
    ...state,
    hangarShips: [...state.hangarShips, ...additions],
    shipyardJobs: [],
  };
}

/**
 * Unlocks and upgrades every Home Outpost station deck to Mk III.
 */
export function adminMaxAllStationDecks(state: UniverseState): UniverseState {
  const nextDecks: StationDeckState = { ...state.stationDecks };
  for (const deckId of Object.keys(STATION_DECK_CATALOG) as StationDeckLevelId[]) {
    nextDecks[deckId] = MAX_STATION_DECK_LEVEL;
  }
  return {
    ...state,
    stationDecks: nextDecks,
    stationBuildJobs: [],
  };
}

/**
 * Marks all currently active Survey Contracts as COMPLETED so they can be claimed immediately.
 */
export function adminCompleteActiveContracts(
  state: UniverseState,
): UniverseState {
  if (state.activeContracts.length === 0) return state;
  const nextActive = state.activeContracts.map((c) =>
    c.status === 'ACTIVE'
      ? {
          ...c,
          progress: c.target,
          status: 'COMPLETED' as const,
          completedAt: state.worldTime,
        }
      : c,
  );
  return {
    ...state,
    activeContracts: nextActive,
  };
}

/**
 * Unlocks all Field Guide Logbook entries for QA / milestone inspection.
 */
export function adminUnlockAllLogbook(state: UniverseState): UniverseState {
  const sector = getCurrentSector(state);
  const nextLogbook: Record<string, LogbookEntry> = { ...state.logbook };
  const now = Date.now();

  for (const spec of LOGBOOK_CATALOG) {
    if (!nextLogbook[spec.id]) {
      nextLogbook[spec.id] = {
        archetypeId: spec.id,
        category: spec.category,
        firstDiscoveredAt: now,
        firstSectorKey: sector.key,
        firstSectorName: sector.name,
        firstGridX: state.currentGridX,
        firstGridY: state.currentGridY,
        firstBodyName: spec.title,
        scanCount: 1,
        prospectedSites: [],
      };
    }
  }

  return {
    ...state,
    logbook: nextLogbook,
  };
}

/**
 * Computes compact live telemetry diagnostics for the Admin Console Inspector tab.
 */
export function getAdminDiagnostics(state: UniverseState): AdminDiagnostics {
  const sector = getCurrentSector(state);
  let discoveredSectors = 0;
  let visitedSectors = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') {
      visitedSectors += 1;
      discoveredSectors += 1;
    } else if (val === 'SCANNED') {
      discoveredSectors += 1;
    }
  }

  let warehouseItemTypes = 0;
  let warehouseTotalUnits = 0;
  for (const qty of Object.values(state.outpostWarehouse)) {
    if (qty > 0) {
      warehouseItemTypes += 1;
      warehouseTotalUnits += qty;
    }
  }

  const bioCount =
    state.ecology.leviathans.length +
    state.ecology.mantas.length +
    state.ecology.swarmerClusters.length +
    state.ecology.jellies.length +
    (state.ecology.nautiluses?.length ?? 0) +
    (state.ecology.striders?.length ?? 0) +
    (state.ecology.drifters?.length ?? 0);

  return {
    sectorKey: sector.key,
    sectorName: sector.name,
    archetype: sector.archetype,
    regionKind: sector.regionKind,
    sectorKind: sector.kind,
    sectorSeed: sector.seed,
    starCount: sector.stars.length,
    planetCount: sector.planets.length,
    beltCount: sector.asteroidBelts.length,
    poiCount: sector.pois.length,
    bioCount,
    phenomenaCount: state.phenomenaState.activePhenomena.length,
    cometCount: state.phenomenaState.liveComets.length,
    discoveredSectors,
    visitedSectors,
    activeJobsCount:
      state.refineryJobs.length +
      state.shipyardJobs.length +
      state.stationBuildJobs.length +
      state.hydroponicsState.beds.filter((b) => !isHydroponicsBedReady(b)).length,
    warehouseItemTypes,
    warehouseTotalUnits,
    worldTime: state.worldTime,
    godMode: Boolean(state.adminGodMode),
    timeScale: state.adminTimeScale ?? 1,
  };
}
