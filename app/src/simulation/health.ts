import {
  CargoSlotStack,
  OwnedShip,
  ResourceId,
  ShipDamageCause,
  ShipDeathEvent,
  ShipHullType,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import { createSectorEcology } from './ecology';
import { createIdleScoopState } from './harvesting';
import { createIdleMiningBeamState } from './mining';
import { createIdleWeaponRuntimeState } from './weapons';
import {
  DEFAULT_STATION_NAME,
  getOutpostPosition,
  getSectorOutpost,
} from './orbitalMath';
import { createSectorPhenomenaState } from './phenomena';
import { ensureSectorCached } from './sectorCache';
import { getActiveOwnedShip, getEffectiveShipSpec } from './ships';
import {
  findNearestRespawnAnchor,
  getResolvedOutpostPosition,
  resolveActiveSectorOutpost,
} from './territory';
import { getStationModifiers } from './stationModifiers';
import { createEmptyStationTrafficState } from './stationTraffic';
import { START_GRID_X, START_GRID_Y } from './worldGen';

export const SHIP_RESPAWN_DELAY_SECONDS = 2.0;
export const ASTEROID_IMPACT_COOLDOWN_SECONDS = 0.28;
export const DOCKED_SHIELD_RECHARGE_MULTIPLIER = 6.0;

export interface DamageApplicationOptions {
  /** Multiplier applied to damage absorbed by shields (e.g. EM storms shred shields). */
  shieldMultiplier?: number;
  /** Multiplier applied to overflow damage hitting hull (e.g. EM storms deal minimal hull bleed). */
  hullMultiplier?: number;
  /** True for EM / disruption hits that still stall shield regen. */
  resetShieldCooldown?: boolean;
}

export interface DamageApplicationResult {
  hull: number;
  shield: number;
  shieldRegenCooldown: number;
  shieldDamageDealt: number;
  hullDamageDealt: number;
  shieldDepleted: boolean;
  destroyed: boolean;
}

export interface HullRepairCostItem {
  itemId: ResourceId;
  quantity: number;
}

export interface HullRepairQuote {
  missingHull: number;
  maxHull: number;
  missingRatio: number;
  costs: HullRepairCostItem[];
}

export interface HullRepairResult {
  nextState: UniverseState;
  repaired: boolean;
  repairedHull: number;
  costsPaid: HullRepairCostItem[];
}

export function formatDamageCauseLabel(cause: ShipDamageCause): string {
  switch (cause) {
    case 'ASTEROID_IMPACT':
      return 'Asteroid Impact';
    case 'SOLAR_CORONA':
      return 'Stellar Corona Heat';
    case 'SOLAR_FLARE':
      return 'Solar Flare Eruption';
    case 'EM_STORM':
      return 'Electromagnetic Surge';
    case 'PULSAR_BEAM':
      return 'Relativistic Pulsar Beam';
    case 'BLACK_HOLE':
      return 'Event Horizon Tidal Stress';
    case 'DERELICT_DETONATION':
      return 'Derelict Core Detonation';
    case 'RADIATION_SURGE':
      return 'Sector Environmental Surge';
    case 'HOSTILE_FIRE':
      return 'Hostile Weapons Fire';
  }
}

/**
 * Pure two-layer damage resolver:
 * Shields absorb damage first (scaled by shieldMultiplier), then any remaining
 * fractional damage spills over into hull integrity (scaled by hullMultiplier).
 */
export function applyShipDamage(
  currentHull: number,
  currentShield: number,
  shieldRegenDelay: number,
  rawDamage: number,
  options: DamageApplicationOptions = {},
): DamageApplicationResult {
  if (rawDamage <= 0 || currentHull <= 0) {
    return {
      hull: Math.max(0, currentHull),
      shield: Math.max(0, currentShield),
      shieldRegenCooldown: 0,
      shieldDamageDealt: 0,
      hullDamageDealt: 0,
      shieldDepleted: false,
      destroyed: currentHull <= 0,
    };
  }

  const shieldMult = options.shieldMultiplier ?? 1.0;
  const hullMult = options.hullMultiplier ?? 1.0;
  const effectiveShieldDamage = rawDamage * shieldMult;

  let nextShield = Math.max(0, currentShield);
  let nextHull = Math.max(0, currentHull);
  let shieldDamageDealt = 0;
  let hullDamageDealt = 0;
  let shieldDepleted = false;

  if (nextShield > 0 && effectiveShieldDamage > 0) {
    if (nextShield >= effectiveShieldDamage) {
      shieldDamageDealt = effectiveShieldDamage;
      nextShield -= effectiveShieldDamage;
    } else {
      shieldDamageDealt = nextShield;
      const absorbedFraction = nextShield / effectiveShieldDamage;
      nextShield = 0;
      shieldDepleted = true;
      const overflowRaw = rawDamage * (1 - absorbedFraction);
      hullDamageDealt = overflowRaw * hullMult;
      nextHull = Math.max(0, nextHull - hullDamageDealt);
    }
  } else {
    hullDamageDealt = rawDamage * hullMult;
    nextHull = Math.max(0, nextHull - hullDamageDealt);
  }

  const shouldResetCooldown =
    options.resetShieldCooldown ?? (shieldDamageDealt > 0 || hullDamageDealt > 0);

  return {
    hull: nextHull,
    shield: nextShield,
    shieldRegenCooldown: shouldResetCooldown ? shieldRegenDelay : 0,
    shieldDamageDealt,
    hullDamageDealt,
    shieldDepleted,
    destroyed: nextHull <= 0,
  };
}

/**
 * Computes asteroid collision damage from relative impact speed.
 * Every impact hurts (minimum base chip), scaling smoothly with collision velocity.
 */
export function computeAsteroidImpactDamage(impactSpeed: number): number {
  const safeSpeed = Math.max(0, impactSpeed);
  // Base chip of 8 ensures even gentle bumps are felt; high-speed Cruise slams hurt heavily
  return Math.min(110, 8 + safeSpeed * 0.065);
}

const HULL_REPAIR_CLASS_SCALE: Readonly<Record<ShipHullType, number>> = {
  VANGUARD_DART: 1.0,
  HELIOS_SURVEYOR: 1.35,
  COURIER_FREIGHTER: 1.35,
  VESTA_MINER: 1.35,
  MAGPIE_SKIFF: 1.25,
  ATLAS_FREIGHTER: 1.6,
  CERES_PROSPECTOR: 1.7,
  MERIDIAN_CORVETTE: 1.75,
  AEGIS_CARTOGRAPHER: 1.85,
  TITAN_HAULER: 2.1,
  SOLARIS_FRIGATE: 1.95,
  VANGUARD_ESCORT: 2.05,
  VIPER_INTERCEPTOR: 2.05,
  SHADE_INTERCEPTOR: 2.15,
  HEAVY_CRUISER: 2.2,
};

/**
 * Calculates balanced, resource-backed hull repair costs at the Home Outpost.
 * Uses common structural ores (Iron, Aluminium, and Copper for heavier structural damage).
 * Cost scales by missing hull ratio and hull tier so standard ships cost a handful of ore
 * from 1-2 mining trips while the OP Valkyrie stays practical to repair during gametesting.
 */
export function calculateHullRepairCost(
  ship: OwnedShip,
  costMultiplier = 1.0,
): HullRepairQuote {
  const spec = getEffectiveShipSpec(ship);
  const clampedHull = Math.max(0, Math.min(spec.maxHull, ship.currentHull));
  const missingHull = Math.max(0, spec.maxHull - clampedHull);
  const missingRatio = spec.maxHull > 0 ? missingHull / spec.maxHull : 0;

  if (missingHull < 0.5) {
    return {
      missingHull: 0,
      maxHull: spec.maxHull,
      missingRatio: 0,
      costs: [],
    };
  }

  const classScale = HULL_REPAIR_CLASS_SCALE[ship.hullType];
  const discount = Math.max(0.25, Math.min(1.5, costMultiplier));

  const ironQty = Math.max(1, Math.ceil(missingRatio * 14 * classScale * discount));
  const costs: HullRepairCostItem[] = [{ itemId: 'iron_ore', quantity: ironQty }];

  if (missingRatio >= 0.12) {
    const aluQty = Math.max(1, Math.ceil(missingRatio * 8 * classScale * discount));
    costs.push({ itemId: 'aluminium_ore', quantity: aluQty });
  }

  if (missingRatio >= 0.4) {
    const copperQty = Math.max(
      1,
      Math.ceil((missingRatio - 0.25) * 6 * classScale * discount),
    );
    costs.push({ itemId: 'copper_ore', quantity: copperQty });
  }

  return {
    missingHull: Math.ceil(missingHull),
    maxHull: spec.maxHull,
    missingRatio,
    costs,
  };
}

/**
 * Returns total available quantity of an item across the Outpost Warehouse
 * plus the currently active docked ship's cargo hold.
 */
export function getAvailableRepairItemCount(
  state: UniverseState,
  itemId: ResourceId,
): number {
  const warehouseQty = Math.max(0, Math.floor(state.outpostWarehouse[itemId] ?? 0));
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  let shipQty = 0;
  for (const slot of activeShip.cargo) {
    if (slot.itemId === itemId) {
      shipQty += slot.quantity;
    }
  }
  return warehouseQty + shipQty;
}

export function canAffordHullRepair(
  state: UniverseState,
  shipId: string,
): boolean {
  if (!state.ship.isDocked) return false;
  const target = state.hangarShips.find((s) => s.id === shipId);
  if (!target) return false;
  const mods = getStationModifiers(state);
  const quote = calculateHullRepairCost(target, mods.repairCostMultiplier);
  if (quote.costs.length === 0) return false;
  return quote.costs.every(
    (cost) => getAvailableRepairItemCount(state, cost.itemId) >= cost.quantity,
  );
}

/**
 * Repairs a damaged hangar ship while docked at the Home Outpost.
 * Deducts required ores from the Outpost Warehouse first, then spills over into
 * the active ship's onboard cargo hold if needed.
 */
export function repairHangarShip(
  state: UniverseState,
  shipId: string,
): HullRepairResult {
  if (!state.ship.isDocked) {
    return { nextState: state, repaired: false, repairedHull: 0, costsPaid: [] };
  }
  const targetIndex = state.hangarShips.findIndex((s) => s.id === shipId);
  if (targetIndex < 0) {
    return { nextState: state, repaired: false, repairedHull: 0, costsPaid: [] };
  }

  const targetShip = state.hangarShips[targetIndex];
  const targetSpec = getEffectiveShipSpec(targetShip);
  const mods = getStationModifiers(state);
  const quote = calculateHullRepairCost(targetShip, mods.repairCostMultiplier);
  if (quote.costs.length === 0) {
    return { nextState: state, repaired: false, repairedHull: 0, costsPaid: [] };
  }

  for (const cost of quote.costs) {
    if (getAvailableRepairItemCount(state, cost.itemId) < cost.quantity) {
      return { nextState: state, repaired: false, repairedHull: 0, costsPaid: [] };
    }
  }

  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  const activeShipIndex = state.hangarShips.findIndex(
    (s) => s.id === state.activeShipId,
  );
  let nextActiveCargo: CargoSlotStack[] =
    activeShipIndex >= 0
      ? state.hangarShips[activeShipIndex].cargo.map((slot) => ({ ...slot }))
      : [];

  for (const cost of quote.costs) {
    let remaining = cost.quantity;
    const inWarehouse = Math.max(0, Math.floor(nextWarehouse[cost.itemId] ?? 0));
    if (inWarehouse > 0) {
      const takeWarehouse = Math.min(inWarehouse, remaining);
      const left = inWarehouse - takeWarehouse;
      if (left > 0) {
        nextWarehouse[cost.itemId] = left;
      } else {
        delete nextWarehouse[cost.itemId];
      }
      remaining -= takeWarehouse;
    }

    if (remaining > 0 && nextActiveCargo.length > 0) {
      const updatedCargo: CargoSlotStack[] = [];
      for (const slot of nextActiveCargo) {
        if (slot.itemId === cost.itemId && remaining > 0) {
          const takeSlot = Math.min(slot.quantity, remaining);
          remaining -= takeSlot;
          const left = slot.quantity - takeSlot;
          if (left > 0) {
            updatedCargo.push({ ...slot, quantity: left });
          }
        } else {
          updatedCargo.push(slot);
        }
      }
      nextActiveCargo = updatedCargo;
    }
  }

  const nextHangarShips = state.hangarShips.map((ship, idx) => {
    let updated = ship;
    if (idx === activeShipIndex) {
      updated = { ...updated, cargo: nextActiveCargo };
    }
    if (idx === targetIndex) {
      updated = { ...updated, currentHull: targetSpec.maxHull };
    }
    return updated;
  });

  const nextShipState =
    shipId === state.activeShipId
      ? {
          ...state.ship,
          hull: targetSpec.maxHull,
          maxHull: targetSpec.maxHull,
          shield: targetSpec.maxShield,
          maxShield: targetSpec.maxShield,
          shieldRegenCooldown: 0,
        }
      : state.ship;

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      ship: nextShipState,
    },
    repaired: true,
    repairedHull: quote.missingHull,
    costsPaid: quote.costs,
  };
}

/**
 * Triggers ship destruction: zeroes hull, freezes controls, records the death event
 * (including lost onboard cargo counts), and starts the short recovery countdown.
 */
export function triggerShipDestruction(
  state: UniverseState,
  cause: ShipDamageCause,
): UniverseState {
  if (state.ship.isDestroyed) return state;

  const activeOwned = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const lostCargoUnits = activeOwned.cargo.reduce((sum, s) => sum + s.quantity, 0);
  const lostCargoStacks = activeOwned.cargo.length;
  const respawnStationName =
    state.homeBase?.stationName ?? DEFAULT_STATION_NAME;
  const nextEventId = state.eventCounter + 1;

  const deathEvent: ShipDeathEvent = {
    id: nextEventId,
    shipName: activeOwned.customName,
    cause,
    lostCargoUnits,
    lostCargoStacks,
    respawnStationName,
  };

  // Burst of fiery destruction debris particles around the ship
  const explosionParticles = [...state.particles];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + (i % 3) * 0.17;
    const spd = 90 + (i % 5) * 65;
    explosionParticles.push({
      x: state.ship.x,
      y: state.ship.y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: 0,
      maxLife: 0.75 + (i % 4) * 0.25,
      size: 3.5 + (i % 3) * 2.2,
      cruise: false,
      tint: i % 2 === 0 ? 'AMBER' : 'CYAN',
    });
  }

  return {
    ...state,
    eventCounter: nextEventId,
    lastShipDeathEvent: deathEvent,
    cameraShake: Math.max(state.cameraShake, 14),
    particles: explosionParticles.slice(-72),
    hangarShips: state.hangarShips.map((s) =>
      s.id === state.activeShipId ? { ...s, currentHull: 0 } : s,
    ),
    ship: {
      ...state.ship,
      vx: state.ship.vx * 0.15,
      vy: state.ship.vy * 0.15,
      speed: state.ship.speed * 0.15,
      thrustLevel: 0,
      cruiseActive: false,
      cruiseToggled: false,
      hull: 0,
      shield: 0,
      hullHitFlash: 1,
      activeHazardCause: cause,
      isDestroyed: true,
      respawnTimer: SHIP_RESPAWN_DELAY_SECONDS,
      miningBeam: createIdleMiningBeamState(),
      scoop: createIdleScoopState(),
      weapons: createIdleWeaponRuntimeState(),
    },
  };
}

/**
 * Completes emergency recovery at the player's Home Outpost:
 * - Onboard cargo on the destroyed ship is lost (outpostWarehouse remains intact).
 * - Active ship hull & shields are restored to full.
 * - Ship relocates docked at the Home Outpost (or starter sector fallback if unassigned).
 */
export function respawnShipAtHomeBase(state: UniverseState): UniverseState {
  const activeOwned = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const spec = getEffectiveShipSpec(activeOwned);

  const nextSectors = { ...state.sectors };
  const respawnAnchor = findNearestRespawnAnchor(state);
  const targetQ = respawnAnchor.q;
  const targetR = respawnAnchor.r;
  const targetSector = ensureSectorCached(
    nextSectors,
    state.globalSeed,
    targetQ,
    targetR,
    state.galaxyConfig,
  );
  const resolvedOutpost = resolveActiveSectorOutpost(
    targetSector,
    state.homeBase,
    state.claimedTerritories,
  );

  let spawnX = 0;
  let spawnY = 2940;
  let isDocked = false;
  let dockedStationName: string | null = null;
  let orbitSyncPlanetId: string | null = null;
  let orbitSyncPlanetName: string | null = null;

  if (resolvedOutpost) {
    const outpostPos = getResolvedOutpostPosition(
      resolvedOutpost,
      state.worldTime,
    );
    spawnX = outpostPos.x + 96;
    spawnY = outpostPos.y;
    isDocked = true;
    dockedStationName = resolvedOutpost.outpost.stationName;
    orbitSyncPlanetId = resolvedOutpost.hostPlanet?.id ?? null;
    orbitSyncPlanetName = resolvedOutpost.hostPlanet?.name ?? null;
  }

  const sectorChanged =
    targetQ !== state.currentGridX || targetR !== state.currentGridY;

  const nextEcology = sectorChanged
    ? createSectorEcology(targetSector, state.worldTime)
    : state.ecology;
  const nextPhenomenaState = sectorChanged
    ? createSectorPhenomenaState(targetSector, state.worldTime)
    : state.phenomenaState;

  // Wipe onboard cargo of the destroyed ship & restore hull and cruise fuel to full
  const nextHangarShips = state.hangarShips.map((s) =>
    s.id === activeOwned.id
      ? {
          ...s,
          cargo: [],
          currentHull: spec.maxHull,
          cruiseFuel: spec.maxCruiseFuel,
        }
      : s,
  );

  return {
    ...state,
    currentGridX: targetQ,
    currentGridY: targetR,
    sectors: nextSectors,
    ecology: nextEcology,
    phenomenaState: nextPhenomenaState,
    hangarShips: nextHangarShips,
    activeWaypoint: sectorChanged ? null : state.activeWaypoint,
    asteroidNodes: sectorChanged ? {} : state.asteroidNodes,
    activeSalvageFuses: sectorChanged ? [] : state.activeSalvageFuses,
    salvageBlastEffects: sectorChanged ? [] : state.salvageBlastEffects,
    miningPickups: [],
    weaponProjectiles: sectorChanged ? [] : (state.weaponProjectiles ?? []),
    weaponImpacts: sectorChanged ? [] : (state.weaponImpacts ?? []),
    hostiles: sectorChanged ? [] : (state.hostiles ?? []),
    stationTraffic: sectorChanged
      ? createEmptyStationTrafficState()
      : state.stationTraffic,
    particles: [],
    particleAccumulator: 0,
    cameraShake: 0,
    ship: {
      ...state.ship,
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      speed: 0,
      angle: -Math.PI / 2,
      thrustLevel: 0,
      cruiseActive: false,
      cruiseToggled: false,
      gravityPullIntensity: 0,
      beamSweepGlow: 0,
      thermalHeat: 0,
      orbitSyncPlanetId,
      orbitSyncPlanetName,
      isDocked,
      dockedStationName,
      dockingCooldown: 0,
      hull: spec.maxHull,
      maxHull: spec.maxHull,
      cruiseFuel: spec.maxCruiseFuel,
      maxCruiseFuel: spec.maxCruiseFuel,
      shield: spec.maxShield,
      maxShield: spec.maxShield,
      shieldRegenCooldown: 0,
      impactDamageCooldown: 0,
      shieldHitFlash: 0,
      hullHitFlash: 0,
      activeHazardCause: null,
      isDestroyed: false,
      respawnTimer: 0,
      miningBeam: createIdleMiningBeamState(),
      scoop: createIdleScoopState(),
      weapons: createIdleWeaponRuntimeState(),
    },
  };
}
