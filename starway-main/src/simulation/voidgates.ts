import type {
  DiscoveredVoidgateRecord,
  FallenVoidgateWreckData,
  GalacticRegionKind,
  PlanetData,
  SectorData,
  SectorKind,
  StarData,
  SystemArchetype,
  UniverseState,
  Vec2,
  VoidgateData,
} from '../types/universe';
import { advanceContractsOnSectorVisit } from './contracts';
import { createSectorEcology } from './ecology';
import {
  clampPointToHex,
  hexDistance,
  SECTOR_HEX_APOTHEM,
} from './hexMath';
import { createSectorHostiles } from './hostiles';
import { addItemToShipHold, getShipCargoCapacity } from './inventory';
import { resolveSalvageLeadsOnArrival } from './leads';
import {
  evaluateNewLogbookMilestones,
  recordLogbookDiscovery,
} from './logbook';
import { getNpcFactionClaimAt } from './npcFactions';
import { sectorKey } from './orbitalMath';
import { createSectorPhenomenaState } from './phenomena';
import { SeededRng } from './prng';
import { grantStateXp } from './progression';
import { reconcileRouteAfterWarp } from './routing';
import {
  applySectorDiscovery,
  pruneSectorCache,
} from './sectorCache';
import { getActiveOwnedShip } from './ships';
import { createEmptyStationTrafficState } from './stationTraffic';
import { createAmbientNpcVesselsForSector } from './systemFleet';

/** Proximity distance (world units) at which flying near a dormant Voidgate awakens it. */
export const VOIDGATE_AWAKEN_RANGE = 450;

/** Center aperture distance (world units) required (with Cruise off) to engage an awakened Voidgate. */
export const VOIDGATE_APERTURE_RANGE = 180;

/** Proximity distance (world units) within which a Fallen Voidgate Wreck can be salvaged for a Gate Core. */
export const FALLEN_VOIDGATE_SALVAGE_RANGE = 320;

/** Number of recovered Gate Cores tracked toward the Voidgate construction unlock milestone. */
export const GATE_CORE_MILESTONE_TARGET = 5;

/** World time (seconds) advanced when transiting through the Voidgate network. */
export const VOIDGATE_TRANSIT_WORLD_TIME_DELTA = 18;

const VOIDGATE_PREFIXES = [
  'Aethyr',
  'Vespera',
  'Oryn',
  'Khor-Vael',
  'Solyx',
  'Nyxar',
  'Thalass',
  'Erebus',
  'Caelum',
  'Mireth',
  'Zephira',
  'Orpheon',
] as const;

const VOIDGATE_SUFFIXES = [
  'Gate',
  'Relay',
  'Conduit',
  'Arch',
  'Ring',
  'Threshold',
] as const;

const VOIDGATE_NUMERALS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;

const FALLEN_PREFIXES = [
  'Shattered',
  'Fallen',
  'Fractured',
  'Sundered',
  'Broken',
] as const;

export interface RolledSectorVoidgateRelics {
  voidgate: VoidgateData | null;
  fallenVoidgateWreck: FallenVoidgateWreckData | null;
}

export interface EngageableVoidgateInfo {
  gate: VoidgateData;
  record: DiscoveredVoidgateRecord;
  distance: number;
  networkCount: number;
}

export interface SalvageableFallenVoidgateInfo {
  wreck: FallenVoidgateWreckData;
  distance: number;
  coresRecovered: number;
}

export interface VoidgateDestinationEntry {
  record: DiscoveredVoidgateRecord;
  sectorName: string;
  hexDistance: number;
  isHomeSystem: boolean;
}

export interface SalvageFallenVoidgateResult {
  state: UniverseState;
  outcome: 'RECOVERED' | 'ALREADY_SALVAGED' | 'NO_WRECK' | 'CARGO_FULL';
}

export interface VoidgateTransitResult {
  state: UniverseState;
  ok: boolean;
  reason?: string;
}

/**
 * Computes a safe deep-space or outer-orbit position for a Voidgate or Fallen Voidgate Wreck,
 * clear of stars and inner planetary bodies and safely inside the hexagonal sector perimeter.
 */
function pickRelicPlacement(
  rng: SeededRng,
  kind: SectorKind,
  stars: readonly StarData[],
  planets: readonly PlanetData[],
  systemCenter: Vec2,
): Vec2 {
  const maxSafeApothem = Math.max(2400, SECTOR_HEX_APOTHEM - 1500);
  let maxPlanetOrbit = 0;
  for (const p of planets) {
    if (p.orbitRadius + p.radius > maxPlanetOrbit) {
      maxPlanetOrbit = p.orbitRadius + p.radius;
    }
  }
  const primaryStarRadius = stars[0]?.radius ?? 0;

  let minDist: number;
  let maxDist: number;
  if (kind === 'DEEP_SPACE' || stars.length === 0) {
    minDist = 1400;
    maxDist = Math.min(8200, maxSafeApothem - 400);
  } else {
    // Prefer outer orbits beyond the planetary disk, or wide deep-space fringe
    minDist = Math.max(primaryStarRadius * 4.5 + 900, Math.min(maxPlanetOrbit + 750, 7600));
    maxDist = Math.min(10400, maxSafeApothem);
    if (minDist >= maxDist - 400) {
      minDist = Math.max(primaryStarRadius * 3.5 + 700, 3400);
      maxDist = Math.min(9600, maxSafeApothem);
    }
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(minDist, Math.max(minDist + 200, maxDist));
    const rawX = systemCenter.x + Math.cos(angle) * dist;
    const rawY = systemCenter.y + Math.sin(angle) * dist;
    const clamped = clampPointToHex(rawX, rawY, maxSafeApothem);

    // Ensure safe clearance from stars
    let clear = true;
    for (const star of stars) {
      const sx = star.centerX ?? systemCenter.x;
      const sy = star.centerY ?? systemCenter.y;
      if (Math.hypot(clamped.x - sx, clamped.y - sy) < star.radius + star.orbitRadius + 650) {
        clear = false;
        break;
      }
    }
    if (clear) {
      return {
        x: Math.round(clamped.x),
        y: Math.round(clamped.y),
      };
    }
  }

  const fallbackAngle = rng.range(0, Math.PI * 2);
  const fallback = clampPointToHex(
    systemCenter.x + Math.cos(fallbackAngle) * 5800,
    systemCenter.y + Math.sin(fallbackAngle) * 5800,
    maxSafeApothem,
  );
  return { x: Math.round(fallback.x), y: Math.round(fallback.y) };
}

/**
 * Pure-RNG deterministic Voidgate & Fallen Voidgate Wreck generator.
 * Uses an isolated seed derived from `sectorSeed` so existing sector PRNG streams are never perturbed.
 * No artificial exclusion zones: any sector (including starting or adjacent hexes) rolls purely by PRNG.
 *
 * Target prevalence across a galaxy:
 * - Intact Ancient Voidgates: ~3.0% of sectors (weighted slightly toward RELIC_ANOMALY and GALACTIC_VOID)
 * - Fallen / Shattered Voidgate Wrecks: ~3.5% of sectors
 */
export function rollSectorVoidgateRelics(
  sectorSeed: number,
  key: string,
  kind: SectorKind,
  archetype: SystemArchetype,
  regionKind: GalacticRegionKind,
  stars: readonly StarData[],
  planets: readonly PlanetData[],
  systemCenter: Vec2,
): RolledSectorVoidgateRelics {
  const rng = new SeededRng((sectorSeed ^ 0x56474154) >>> 0);

  let intactChance = 0.024;
  if (regionKind === 'GALACTIC_VOID') intactChance += 0.011;
  if (archetype === 'RELIC_ANOMALY') intactChance += 0.032;

  let fallenChance = 0.031;
  if (regionKind === 'GALACTIC_VOID') fallenChance += 0.008;
  if (archetype === 'RELIC_ANOMALY') fallenChance += 0.018;
  if (archetype === 'SHIP_GRAVEYARD') fallenChance += 0.012;

  const roll = rng.next();

  if (roll < intactChance) {
    const pos = pickRelicPlacement(rng, kind, stars, planets, systemCenter);
    const prefix = rng.pick(VOIDGATE_PREFIXES);
    const suffix = rng.pick(VOIDGATE_SUFFIXES);
    const numeral = rng.pick(VOIDGATE_NUMERALS);
    const gateSeed = rng.int(1, 0x7fffffff);

    return {
      voidgate: {
        id: `${key}-voidgate`,
        name: `${prefix} ${suffix} ${numeral}`,
        x: pos.x,
        y: pos.y,
        radius: Math.round(rng.range(138, 156)),
        seed: gateSeed,
        rotationSpeed: (rng.chance(0.5) ? 1 : -1) * rng.range(0.14, 0.24),
        initialAngle: rng.range(0, Math.PI * 2),
        primaryColor: '#38BDF8',
        secondaryColor: '#A78BFA',
        isPlayerBuilt: false,
      },
      fallenVoidgateWreck: null,
    };
  }

  if (roll < intactChance + fallenChance) {
    const pos = pickRelicPlacement(rng, kind, stars, planets, systemCenter);
    const fallenPrefix = rng.pick(FALLEN_PREFIXES);
    const stem = rng.pick(VOIDGATE_PREFIXES);
    const numeral = rng.pick(VOIDGATE_NUMERALS);
    const wreckSeed = rng.int(1, 0x7fffffff);

    return {
      voidgate: null,
      fallenVoidgateWreck: {
        id: `${key}-fallen-voidgate`,
        name: `${fallenPrefix} ${stem} Gate ${numeral}`,
        x: pos.x,
        y: pos.y,
        radius: Math.round(rng.range(130, 152)),
        seed: wreckSeed,
        initialAngle: rng.range(0, Math.PI * 2),
        driftSpeed: (rng.chance(0.5) ? 1 : -1) * rng.range(0.03, 0.075),
        fragmentCount: rng.int(3, 5),
        primaryColor: '#64748B',
        secondaryColor: '#38BDF8',
      },
    };
  }

  return { voidgate: null, fallenVoidgateWreck: null };
}

export function isVoidgateAwakened(
  state: Pick<UniverseState, 'discoveredVoidgates'>,
  secKey: string,
): boolean {
  return Boolean(state.discoveredVoidgates?.[secKey]);
}

export function isFallenVoidgateSalvaged(
  state: Pick<UniverseState, 'salvagedVoidgateWrecks'>,
  secKey: string,
): boolean {
  return Boolean(state.salvagedVoidgateWrecks?.[secKey]);
}

/**
 * Returns the engageable awakened Voidgate if the ship is slowed inside its center aperture
 * (`< 180 u` with `Cruise` off), or null otherwise.
 */
export function getEngageableVoidgate(
  state: UniverseState,
): EngageableVoidgateInfo | null {
  if (state.ship.isDocked || state.ship.isDestroyed) return null;
  if (state.ship.cruiseActive || state.ship.cruiseToggled) return null;

  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[curKey];
  const gate = sector?.voidgate;
  if (!gate) return null;

  const record = state.discoveredVoidgates?.[curKey];
  if (!record) return null;

  const distance = Math.hypot(state.ship.x - gate.x, state.ship.y - gate.y);
  if (distance >= VOIDGATE_APERTURE_RANGE) return null;

  return {
    gate,
    record,
    distance,
    networkCount: Object.keys(state.discoveredVoidgates ?? {}).length,
  };
}

/**
 * Returns the salvageable Fallen Voidgate Wreck in the current sector if the ship is within `320 u`
 * and the wreck has not yet been salvaged.
 */
export function getSalvageableFallenVoidgate(
  state: UniverseState,
): SalvageableFallenVoidgateInfo | null {
  if (state.ship.isDocked || state.ship.isDestroyed) return null;

  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[curKey];
  const wreck = sector?.fallenVoidgateWreck;
  if (!wreck) return null;
  if (isFallenVoidgateSalvaged(state, curKey)) return null;

  const distance = Math.hypot(state.ship.x - wreck.x, state.ship.y - wreck.y);
  if (distance > FALLEN_VOIDGATE_SALVAGE_RANGE) return null;

  return {
    wreck,
    distance,
    coresRecovered: state.gateCoresRecovered ?? 0,
  };
}

/**
 * Awakens an intact Voidgate in the given sector (defaults to current sector),
 * registers it into `discoveredVoidgates`, logs it to the Galactic Logbook, and awards discovery XP.
 */
export function awakenSectorVoidgate(
  state: UniverseState,
  targetSectorKey?: string,
): UniverseState {
  const secKey = targetSectorKey ?? sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[secKey];
  const gate = sector?.voidgate;
  if (!sector || !gate) return state;
  if (state.discoveredVoidgates?.[secKey]) return state;

  const record: DiscoveredVoidgateRecord = {
    sectorKey: secKey,
    q: sector.gridX,
    r: sector.gridY,
    name: gate.name,
    isPlayerBuilt: Boolean(gate.isPlayerBuilt),
    awakenedAt: state.worldTime,
  };

  const nextDiscovered: Record<string, DiscoveredVoidgateRecord> = {
    ...(state.discoveredVoidgates ?? {}),
    [secKey]: record,
  };
  const networkCount = Object.keys(nextDiscovered).length;

  // Record in Galactic Logbook
  const logRes = recordLogbookDiscovery(state.logbook, {
    archetypeId: 'RELIC_VOIDGATE',
    bodyId: gate.id,
    bodyName: gate.name,
    sectorKey: secKey,
    sectorName: sector.name,
    gridX: sector.gridX,
    gridY: sector.gridY,
    deposits: [],
  });

  // Also mark the gate as scanned in scannedBodies for consistent scanner UI
  const existingScanned = state.scannedBodies[secKey] ?? [];
  const nextScannedBodies = existingScanned.includes(gate.id)
    ? state.scannedBodies
    : {
        ...state.scannedBodies,
        [secKey]: [...existingScanned, gate.id],
      };

  let eventCounter = state.eventCounter + 1;
  const awakenedEvent = {
    id: eventCounter,
    sectorKey: secKey,
    q: sector.gridX,
    r: sector.gridY,
    gateName: gate.name,
    networkCount,
    timestamp: state.worldTime,
  };

  const milestoneRes = evaluateNewLogbookMilestones(
    logRes.nextLogbook,
    state.claimedLogbookMilestones,
    state.credits,
    eventCounter,
  );
  eventCounter = milestoneRes.nextEventCounter;

  let nextState: UniverseState = {
    ...state,
    discoveredVoidgates: nextDiscovered,
    logbook: logRes.nextLogbook,
    scannedBodies: nextScannedBodies,
    claimedLogbookMilestones: milestoneRes.nextClaimedMilestones,
    credits: milestoneRes.nextCredits,
    lastLogbookMilestoneEvent:
      milestoneRes.unlockedEvent ?? state.lastLogbookMilestoneEvent,
    lastVoidgateAwakenedEvent: awakenedEvent,
    eventCounter,
  };

  nextState = grantStateXp(nextState, 'EXPLORATION', 120);
  return nextState;
}

/**
 * Recovers 1x Gate Core from a Fallen Voidgate Wreck in the given sector (defaults to current sector),
 * deposits it into the active ship's Cargo Hold, increments `gateCoresRecovered`,
 * logs `RELIC_FALLEN_VOIDGATE` to the Logbook, and marks the wreck salvaged.
 */
export function salvageFallenVoidgateCore(
  state: UniverseState,
  targetSectorKey?: string,
): SalvageFallenVoidgateResult {
  const secKey = targetSectorKey ?? sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[secKey];
  const wreck = sector?.fallenVoidgateWreck;
  if (!sector || !wreck) {
    return { state, outcome: 'NO_WRECK' };
  }
  if (state.salvagedVoidgateWrecks?.[secKey]) {
    return { state, outcome: 'ALREADY_SALVAGED' };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const maxSlots = getShipCargoCapacity(activeShip, state);
  const holdRes = addItemToShipHold(activeShip.cargo, maxSlots, 'gate_core', 1);

  if (holdRes.added <= 0) {
    return { state, outcome: 'CARGO_FULL' };
  }

  const nextHangarShips = state.hangarShips.map((ship) =>
    ship.id === activeShip.id ? { ...ship, cargo: holdRes.nextCargo } : ship,
  );
  const nextSalvagedWrecks: Record<string, boolean> = {
    ...(state.salvagedVoidgateWrecks ?? {}),
    [secKey]: true,
  };
  const nextCoresRecovered = (state.gateCoresRecovered ?? 0) + 1;

  // Record in Galactic Logbook
  const logRes = recordLogbookDiscovery(state.logbook, {
    archetypeId: 'RELIC_FALLEN_VOIDGATE',
    bodyId: wreck.id,
    bodyName: wreck.name,
    sectorKey: secKey,
    sectorName: sector.name,
    gridX: sector.gridX,
    gridY: sector.gridY,
    deposits: [],
  });

  const existingScanned = state.scannedBodies[secKey] ?? [];
  const nextScannedBodies = existingScanned.includes(wreck.id)
    ? state.scannedBodies
    : {
        ...state.scannedBodies,
        [secKey]: [...existingScanned, wreck.id],
      };

  let eventCounter = state.eventCounter + 1;
  const recoveredEvent = {
    id: eventCounter,
    sectorKey: secKey,
    wreckId: wreck.id,
    wreckName: wreck.name,
    totalRecovered: nextCoresRecovered,
    milestoneTarget: GATE_CORE_MILESTONE_TARGET,
    depositedToCargo: true,
    timestamp: state.worldTime,
  };

  const milestoneRes = evaluateNewLogbookMilestones(
    logRes.nextLogbook,
    state.claimedLogbookMilestones,
    state.credits,
    eventCounter,
  );
  eventCounter = milestoneRes.nextEventCounter;

  let nextState: UniverseState = {
    ...state,
    hangarShips: nextHangarShips,
    salvagedVoidgateWrecks: nextSalvagedWrecks,
    gateCoresRecovered: nextCoresRecovered,
    logbook: logRes.nextLogbook,
    scannedBodies: nextScannedBodies,
    claimedLogbookMilestones: milestoneRes.nextClaimedMilestones,
    credits: milestoneRes.nextCredits,
    lastLogbookMilestoneEvent:
      milestoneRes.unlockedEvent ?? state.lastLogbookMilestoneEvent,
    lastGateCoreRecoveredEvent: recoveredEvent,
    eventCounter,
  };

  nextState = grantStateXp(nextState, 'SALVAGE', 140);
  return { state: nextState, outcome: 'RECOVERED' };
}

/**
 * Per-tick proximity check for Voidgate awakening (flying within 450 u of a dormant gate).
 */
export function stepVoidgateProximity(state: UniverseState): UniverseState {
  if (state.ship.isDocked || state.ship.isDestroyed) return state;

  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[curKey];
  if (!sector?.voidgate) return state;
  if (state.discoveredVoidgates?.[curKey]) return state;

  const dist = Math.hypot(
    state.ship.x - sector.voidgate.x,
    state.ship.y - sector.voidgate.y,
  );
  if (dist <= VOIDGATE_AWAKEN_RANGE) {
    return awakenSectorVoidgate(state, curKey);
  }
  return state;
}

/**
 * Lists all other discovered/built Voidgates in the network (excluding the current sector's gate),
 * sorted by hex distance from the current sector.
 */
export function getVoidgateNetworkDestinations(
  state: UniverseState,
): VoidgateDestinationEntry[] {
  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const records = Object.values(state.discoveredVoidgates ?? {});
  const results: VoidgateDestinationEntry[] = [];

  for (const record of records) {
    if (record.sectorKey === curKey) continue;
    const customName = state.customSectorNames?.[record.sectorKey];
    const cachedSector = state.sectors[record.sectorKey];
    const sectorName =
      customName ?? cachedSector?.name ?? `Sector (${record.q}, ${record.r})`;
    const isHomeSystem = Boolean(
      state.homeBase &&
        state.homeBase.q === record.q &&
        state.homeBase.r === record.r,
    );
    results.push({
      record,
      sectorName,
      hexDistance: hexDistance(
        state.currentGridX,
        state.currentGridY,
        record.q,
        record.r,
      ),
      isHomeSystem,
    });
  }

  results.sort((a, b) => {
    if (a.isHomeSystem !== b.isHomeSystem) return a.isHomeSystem ? -1 : 1;
    if (a.hexDistance !== b.hexDistance) return a.hexDistance - b.hexDistance;
    return a.record.name.localeCompare(b.record.name);
  });

  return results;
}

/**
 * Warps the player ship directly from the current awakened Voidgate to the exit aperture
 * of the target discovered/built Voidgate, advancing `worldTime` slightly and refreshing sector state.
 */
export function transitThroughVoidgate(
  state: UniverseState,
  targetSectorKey: string,
): VoidgateTransitResult {
  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  if (targetSectorKey === curKey) {
    return { state, ok: false, reason: 'Already at this Voidgate.' };
  }

  const originRecord = state.discoveredVoidgates?.[curKey];
  if (!originRecord) {
    return { state, ok: false, reason: 'Current sector Voidgate is not awakened.' };
  }

  const destRecord = state.discoveredVoidgates?.[targetSectorKey];
  if (!destRecord) {
    return { state, ok: false, reason: 'Destination Voidgate not found in network.' };
  }

  const engageable = getEngageableVoidgate(state);
  if (!engageable) {
    return {
      state,
      ok: false,
      reason: 'Move inside the Voidgate aperture (< 180 u) with Cruise disengaged.',
    };
  }

  const nextWorldTime = state.worldTime + VOIDGATE_TRANSIT_WORLD_TIME_DELTA;
  const discoveryRes = applySectorDiscovery(
    state.discovery,
    state.sectors,
    state.globalSeed,
    destRecord.q,
    destRecord.r,
    state.galaxyConfig,
  );
  const discovery = discoveryRes.nextDiscovery;
  const newlyDiscovered = discoveryRes.newlyDiscovered;
  let sectors = discoveryRes.nextSectors;
  let destSector: SectorData = reconcileSectorVoidgateFromRecord(
    sectors[targetSectorKey],
    destRecord,
  );
  if (destSector !== sectors[targetSectorKey]) {
    sectors = {
      ...sectors,
      [targetSectorKey]: destSector,
    };
  }

  // Apply persisted sightings onto destination sector if needed
  const persistedBio = state.bioSightings[targetSectorKey];
  const persistedPhen = state.phenomenonSightings[targetSectorKey];
  if (
    (persistedBio && persistedBio.length > 0 && destSector.sightedSpecies.length === 0) ||
    (persistedPhen &&
      persistedPhen.length > 0 &&
      destSector.sightedPhenomena.length === 0)
  ) {
    destSector = {
      ...destSector,
      sightedSpecies:
        persistedBio && persistedBio.length > 0
          ? persistedBio
          : destSector.sightedSpecies,
      sightedPhenomena:
        persistedPhen && persistedPhen.length > 0
          ? persistedPhen
          : destSector.sightedPhenomena,
    };
    sectors = {
      ...sectors,
      [targetSectorKey]: destSector,
    };
  }

  // Exit directly at the destination Voidgate's center aperture
  const exitPos: Vec2 = destSector.voidgate
    ? { x: destSector.voidgate.x, y: destSector.voidgate.y }
    : { x: 0, y: 0 };

  sectors = pruneSectorCache(sectors, {
    currentGridX: destRecord.q,
    currentGridY: destRecord.r,
    homeBase: state.homeBase,
    claimedTerritories: state.claimedTerritories,
    bookmarks: state.bookmarks,
    bioSightings: state.bioSightings,
    phenomenonSightings: state.phenomenonSightings,
  });

  const ecology = createSectorEcology(destSector, nextWorldTime);
  const phenomenaState = createSectorPhenomenaState(destSector, nextWorldTime);
  const hostiles = createSectorHostiles({
    globalSeed: state.globalSeed,
    sector: destSector,
    homeBase: state.homeBase,
    claimedTerritories: state.claimedTerritories,
    npcFactions: state.npcFactions,
    salvageStates: state.salvageStates,
  });
  const npcClaim = getNpcFactionClaimAt(
    state.npcFactions,
    destRecord.q,
    destRecord.r,
  );
  const ambientNpcVessels = npcClaim
    ? createAmbientNpcVesselsForSector(
        npcClaim,
        destSector,
        nextWorldTime,
      )
    : [];

  let eventCounter = state.eventCounter + 1;
  const distHexes = hexDistance(
    state.currentGridX,
    state.currentGridY,
    destRecord.q,
    destRecord.r,
  );

  const transitEvent = {
    id: eventCounter,
    fromQ: state.currentGridX,
    fromR: state.currentGridY,
    fromGateName: originRecord.name,
    toQ: destRecord.q,
    toR: destRecord.r,
    toGateName: destRecord.name,
    hexDistance: distHexes,
    timestamp: nextWorldTime,
  };

  let galacticRoute = state.galacticRoute;
  let lastRouteArrivalEvent = state.lastRouteArrivalEvent;
  if (galacticRoute) {
    const reconciled = reconcileRouteAfterWarp(
      galacticRoute,
      destRecord.q,
      destRecord.r,
    );
    galacticRoute = reconciled.nextRoute;
    if (reconciled.arrived) {
      eventCounter += 1;
      lastRouteArrivalEvent = {
        id: eventCounter,
        targetQ: destRecord.q,
        targetR: destRecord.r,
        targetLabel: destSector.name,
      };
    }
  }

  let activeContracts = state.activeContracts;
  let lastContractEvent = state.lastContractEvent;
  const surveyContractRes = advanceContractsOnSectorVisit(
    activeContracts,
    destSector,
    newlyDiscovered,
    eventCounter,
    nextWorldTime,
  );
  activeContracts = surveyContractRes.nextActiveContracts;
  eventCounter = surveyContractRes.nextEventCounter;
  if (surveyContractRes.completedEvent) {
    lastContractEvent = surveyContractRes.completedEvent;
  }

  let salvageLeads = state.salvageLeads;
  let lastSalvageLeadEvent = state.lastSalvageLeadEvent;
  let credits = state.credits;
  const leadArrivalRes = resolveSalvageLeadsOnArrival({
    salvageLeads,
    arrivedQ: destRecord.q,
    arrivedR: destRecord.r,
    credits,
    eventCounter,
  });
  salvageLeads = leadArrivalRes.nextSalvageLeads;
  credits = leadArrivalRes.nextCredits;
  eventCounter = leadArrivalRes.nextEventCounter;
  if (leadArrivalRes.arrivedEvent) {
    lastSalvageLeadEvent = leadArrivalRes.arrivedEvent;
  }

  const nextState: UniverseState = {
    ...state,
    worldTime: nextWorldTime,
    currentGridX: destRecord.q,
    currentGridY: destRecord.r,
    sectors,
    discovery,
    ecology,
    phenomenaState,
    hostiles,
    ambientNpcVessels,
    stationTraffic: createEmptyStationTrafficState(),
    activeWaypoint: null,
    galacticRoute,
    lastRouteArrivalEvent,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    credits,
    radarStaticIntensity: 0,
    ambientSurgeWarning: false,
    ambientSurgeActive: false,
    ambientSurgeSheltered: false,
    ambientSurgeShelterName: null,
    asteroidNodes: {},
    miningPickups: [],
    activeSalvageFuses: [],
    salvageBlastEffects: [],
    weaponProjectiles: [],
    weaponImpacts: [],
    particles: [],
    warpFlashAlpha: 1,
    warpFlashDirection: null,
    warpFlashBlocked: false,
    cameraShake: 5.0,
    scanner: {
      ...state.scanner,
      activePulses: [],
      highlights: [],
    },
    ship: {
      ...state.ship,
      x: exitPos.x,
      y: exitPos.y,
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
    },
    lastVoidgateTransitEvent: transitEvent,
    eventCounter,
  };

  return { state: nextState, ok: true };
}

export interface DebugSpawnVoidgateResult {
  state: UniverseState;
  gateName: string;
  action: 'SPAWNED' | 'AWAKENED_EXISTING' | 'ALREADY_ACTIVE';
}

/**
 * Debug / QA helper: spawns an intact, awakened Ancient Voidgate ~380 u ahead of the
 * player ship's current heading (clear of stars/planets) in the active sector, registers it
 * in `discoveredVoidgates`, and logs it to the Logbook.
 * If the sector already has a dormant Voidgate, awakens it immediately instead of spawning a duplicate.
 */
export function debugSpawnVoidgateInCurrentSector(
  state: UniverseState,
): DebugSpawnVoidgateResult {
  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[curKey];
  if (!sector) {
    return { state, gateName: 'Unknown Gate', action: 'ALREADY_ACTIVE' };
  }

  // Existing gate in this sector -> awaken if dormant, otherwise keep it
  if (sector.voidgate) {
    if (isVoidgateAwakened(state, curKey)) {
      return {
        state,
        gateName: sector.voidgate.name,
        action: 'ALREADY_ACTIVE',
      };
    }
    const awakenedState = awakenSectorVoidgate(state, curKey);
    return {
      state: awakenedState,
      gateName: sector.voidgate.name,
      action: 'AWAKENED_EXISTING',
    };
  }

  const rng = new SeededRng((sector.seed ^ 0x44424756) >>> 0);
  const heading = state.ship.angle;
  const maxSafeApothem = Math.max(2400, SECTOR_HEX_APOTHEM - 1000);
  const spawnDist = 380;

  // Prefer ~380 u ahead of the ship; if overlapping a star or planet, step outward along safe angles
  let chosenX = state.ship.x + Math.cos(heading) * spawnDist;
  let chosenY = state.ship.y + Math.sin(heading) * spawnDist;
  const isClear = (cx: number, cy: number) => {
    for (const star of sector.stars) {
      const sx = star.centerX ?? sector.systemCenter?.x ?? 0;
      const sy = star.centerY ?? sector.systemCenter?.y ?? 0;
      if (Math.hypot(cx - sx, cy - sy) < star.radius + 220) return false;
    }
    for (const planet of sector.planets) {
      const px = (planet.centerX ?? sector.systemCenter?.x ?? 0) + Math.cos(planet.initialAngle) * planet.orbitRadius;
      const py = (planet.centerY ?? sector.systemCenter?.y ?? 0) + Math.sin(planet.initialAngle) * planet.orbitRadius;
      if (Math.hypot(cx - px, cy - py) < planet.radius + 180) return false;
    }
    return true;
  };

  let clamped = clampPointToHex(chosenX, chosenY, maxSafeApothem);
  if (!isClear(clamped.x, clamped.y)) {
    for (let step = 1; step <= 8; step++) {
      const angle = heading + step * (Math.PI / 4);
      const dist = spawnDist + (step > 4 ? 260 : 0);
      const candidate = clampPointToHex(
        state.ship.x + Math.cos(angle) * dist,
        state.ship.y + Math.sin(angle) * dist,
        maxSafeApothem,
      );
      if (isClear(candidate.x, candidate.y)) {
        clamped = candidate;
        break;
      }
    }
  }

  const prefix = rng.pick(VOIDGATE_PREFIXES);
  const suffix = rng.pick(VOIDGATE_SUFFIXES);
  const numeral = rng.pick(VOIDGATE_NUMERALS);
  const gate: VoidgateData = {
    id: `${curKey}-voidgate`,
    name: `${prefix} ${suffix} ${numeral}`,
    x: Math.round(clamped.x),
    y: Math.round(clamped.y),
    radius: 146,
    seed: rng.int(1, 0x7fffffff),
    rotationSpeed: 0.18,
    initialAngle: rng.range(0, Math.PI * 2),
    primaryColor: '#38BDF8',
    secondaryColor: '#A78BFA',
    isPlayerBuilt: false,
  };

  const withGate: UniverseState = {
    ...state,
    sectors: {
      ...state.sectors,
      [curKey]: {
        ...sector,
        voidgate: gate,
      },
    },
  };

  let awakenedState = awakenSectorVoidgate(withGate, curKey);
  if (awakenedState.discoveredVoidgates[curKey]) {
    awakenedState = {
      ...awakenedState,
      discoveredVoidgates: {
        ...awakenedState.discoveredVoidgates,
        [curKey]: {
          ...awakenedState.discoveredVoidgates[curKey],
          x: gate.x,
          y: gate.y,
        },
      },
    };
  }
  return {
    state: awakenedState,
    gateName: gate.name,
    action: 'SPAWNED',
  };
}

/**
 * Re-attaches a persisted Voidgate (player-built or debug-spawned) onto a freshly
 * generated/hydrated SectorData if `sector.voidgate` is absent and the record has coordinates.
 */
export function reconcileSectorVoidgateFromRecord(
  sector: SectorData,
  record: DiscoveredVoidgateRecord | undefined,
): SectorData {
  if (!record || sector.voidgate) return sector;
  if (record.x === undefined || record.y === undefined) return sector;
  return {
    ...sector,
    voidgate: {
      id: `${sector.key}-voidgate`,
      name: record.name,
      x: record.x,
      y: record.y,
      radius: 146,
      seed: (sector.seed ^ 0x504c4754) >>> 0,
      rotationSpeed: record.isPlayerBuilt ? 0.2 : 0.18,
      initialAngle: 0,
      primaryColor: record.isPlayerBuilt ? '#A78BFA' : '#38BDF8',
      secondaryColor: record.isPlayerBuilt ? '#38BDF8' : '#A78BFA',
      isPlayerBuilt: record.isPlayerBuilt,
    },
  };
}

export interface VoidgateFabricationMaterialCost {
  itemId: string;
  quantity: number;
}

/** Late-game refined/exotic stockpile required from Outpost Warehouse alongside 5x Gate Cores. */
export const VOIDGATE_FABRICATION_MATERIALS: readonly VoidgateFabricationMaterialCost[] =
  [
    { itemId: 'reinforced_alloy', quantity: 12 },
    { itemId: 'quantum_matrix', quantity: 6 },
    { itemId: 'flux_cell', quantity: 8 },
    { itemId: 'void_matter', quantity: 4 },
  ];

export interface GateCoreAvailability {
  inCargo: number;
  inWarehouse: number;
  total: number;
}

export interface VoidgateFabricationMaterialCheck {
  itemId: string;
  required: number;
  available: number;
  satisfied: boolean;
}

export interface VoidgateFabricationStatus {
  unlocked: boolean;
  gateCoresInCargo: number;
  gateCoresInWarehouse: number;
  gateCoresTotal: number;
  gateCoresRequired: number;
  materials: VoidgateFabricationMaterialCheck[];
  hasAllResources: boolean;
  hasExistingGateInSector: boolean;
  canFabricateToCargo: boolean;
  canDeployInCurrentSector: boolean;
  kitsInCargo: number;
  reason?: string;
}

export interface FabricateVoidgateResult {
  state: UniverseState;
  ok: boolean;
  mode: 'CARGO' | 'DEPLOY_NOW';
  gateName?: string;
  reason?: string;
}

export interface DeployVoidgateKitResult {
  state: UniverseState;
  ok: boolean;
  gateName?: string;
  reason?: string;
}

function countItemInShipCargo(
  cargo: ReadonlyArray<{ itemId: string; quantity: number }>,
  itemId: string,
): number {
  let total = 0;
  for (const slot of cargo) {
    if (slot.itemId === itemId) total += slot.quantity;
  }
  return total;
}

function consumeItemFromShipCargo(
  cargo: ReadonlyArray<{ itemId: string; quantity: number }>,
  itemId: string,
  amount: number,
): { nextCargo: Array<{ itemId: string; quantity: number }>; consumed: number } {
  let remaining = Math.max(0, Math.floor(amount));
  const nextCargo: Array<{ itemId: string; quantity: number }> = [];
  for (const slot of cargo) {
    if (slot.itemId === itemId && remaining > 0) {
      const take = Math.min(slot.quantity, remaining);
      remaining -= take;
      const left = slot.quantity - take;
      if (left > 0) {
        nextCargo.push({ itemId: slot.itemId, quantity: left });
      }
    } else {
      nextCargo.push({ ...slot });
    }
  }
  return { nextCargo, consumed: Math.max(0, Math.floor(amount)) - remaining };
}

/**
 * Counts Gate Cores currently held across the active ship's Cargo Hold and the Outpost Warehouse.
 */
export function getAvailableGateCores(state: UniverseState): GateCoreAvailability {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const inCargo = countItemInShipCargo(activeShip.cargo, 'gate_core');
  const inWarehouse = Math.max(0, Math.floor(state.outpostWarehouse?.gate_core ?? 0));
  return { inCargo, inWarehouse, total: inCargo + inWarehouse };
}

/**
 * Returns true once the player has unlocked the Voidgate Assembly schematic
 * (5+ Gate Cores recovered or currently held across Ship Cargo and Outpost Warehouse).
 */
export function isVoidgateAssemblyUnlocked(state: UniverseState): boolean {
  const avail = getAvailableGateCores(state);
  return (
    (state.gateCoresRecovered ?? 0) >= GATE_CORE_MILESTONE_TARGET ||
    avail.total >= GATE_CORE_MILESTONE_TARGET
  );
}

/**
 * Evaluates unlock status, Gate Core & warehouse material availability, and deployment eligibility
 * for Voidgate Fabrication at the docked Home Outpost.
 */
export function evaluateVoidgateFabrication(
  state: UniverseState,
): VoidgateFabricationStatus {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const cores = getAvailableGateCores(state);
  const unlocked = isVoidgateAssemblyUnlocked(state);
  const materials: VoidgateFabricationMaterialCheck[] =
    VOIDGATE_FABRICATION_MATERIALS.map((req) => {
      const available = Math.max(
        0,
        Math.floor(state.outpostWarehouse?.[req.itemId] ?? 0),
      );
      return {
        itemId: req.itemId,
        required: req.quantity,
        available,
        satisfied: available >= req.quantity,
      };
    });

  const hasAllResources =
    cores.total >= GATE_CORE_MILESTONE_TARGET &&
    materials.every((m) => m.satisfied);

  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const curSector = state.sectors[curKey];
  const hasExistingGateInSector = Boolean(curSector?.voidgate);
  const kitsInCargo = countItemInShipCargo(activeShip.cargo, 'voidgate_kit');

  const maxSlots = getShipCargoCapacity(activeShip, state);
  const probeHold = addItemToShipHold(activeShip.cargo, maxSlots, 'voidgate_kit', 1);
  const hasCargoSpace = probeHold.added > 0;

  let reason: string | undefined;
  if (!unlocked) {
    reason = `Recover ${GATE_CORE_MILESTONE_TARGET} Gate Cores from Fallen Voidgate Wrecks to unlock Voidgate Assembly.`;
  } else if (cores.total < GATE_CORE_MILESTONE_TARGET) {
    reason = `Need ${GATE_CORE_MILESTONE_TARGET - cores.total} more Gate Core(s) in Cargo or Warehouse.`;
  } else if (!hasAllResources) {
    reason = 'Insufficient refined materials in Outpost Warehouse.';
  }

  return {
    unlocked,
    gateCoresInCargo: cores.inCargo,
    gateCoresInWarehouse: cores.inWarehouse,
    gateCoresTotal: cores.total,
    gateCoresRequired: GATE_CORE_MILESTONE_TARGET,
    materials,
    hasAllResources,
    hasExistingGateInSector,
    canFabricateToCargo: unlocked && hasAllResources && hasCargoSpace,
    canDeployInCurrentSector:
      unlocked && hasAllResources && !hasExistingGateInSector,
    kitsInCargo,
    reason,
  };
}

function placePlayerBuiltVoidgateInSector(
  state: UniverseState,
  customName?: string,
): { state: UniverseState; gateName: string } {
  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[curKey];
  const rng = new SeededRng((sector.seed ^ 0x504c4754) >>> 0);
  const trimmed = (customName ?? '').trim().slice(0, 48);
  const fallbackName = `${sector.name} Gate`;
  const gateName = trimmed.length > 0 ? trimmed : fallbackName;

  const heading = state.ship.angle;
  const maxSafeApothem = Math.max(2400, SECTOR_HEX_APOTHEM - 1000);
  const spawnDist = 420;
  let clamped = clampPointToHex(
    state.ship.x + Math.cos(heading) * spawnDist,
    state.ship.y + Math.sin(heading) * spawnDist,
    maxSafeApothem,
  );

  // Keep clear of stars
  for (const star of sector.stars) {
    const sx = star.centerX ?? sector.systemCenter?.x ?? 0;
    const sy = star.centerY ?? sector.systemCenter?.y ?? 0;
    if (Math.hypot(clamped.x - sx, clamped.y - sy) < star.radius + 320) {
      const awayAngle = Math.atan2(clamped.y - sy, clamped.x - sx);
      clamped = clampPointToHex(
        sx + Math.cos(awayAngle) * (star.radius + 480),
        sy + Math.sin(awayAngle) * (star.radius + 480),
        maxSafeApothem,
      );
    }
  }

  const gate: VoidgateData = {
    id: `${curKey}-voidgate`,
    name: gateName,
    x: Math.round(clamped.x),
    y: Math.round(clamped.y),
    radius: 146,
    seed: rng.int(1, 0x7fffffff),
    rotationSpeed: 0.2,
    initialAngle: rng.range(0, Math.PI * 2),
    primaryColor: '#A78BFA',
    secondaryColor: '#38BDF8',
    isPlayerBuilt: true,
  };

  const withGate: UniverseState = {
    ...state,
    sectors: {
      ...state.sectors,
      [curKey]: {
        ...sector,
        voidgate: gate,
      },
    },
  };

  let awakened = awakenSectorVoidgate(withGate, curKey);
  // Persist exact world coordinates on the player-built record
  if (awakened.discoveredVoidgates[curKey]) {
    awakened = {
      ...awakened,
      discoveredVoidgates: {
        ...awakened.discoveredVoidgates,
        [curKey]: {
          ...awakened.discoveredVoidgates[curKey],
          isPlayerBuilt: true,
          x: gate.x,
          y: gate.y,
        },
      },
    };
  }
  return { state: awakened, gateName };
}

/**
 * Fabricates a Deployable Voidgate Kit at the docked Home Outpost (consuming 5x Gate Cores
 * from Warehouse + Ship Cargo and refined materials from Outpost Warehouse), either depositing
 * the kit into Ship Cargo or deploying it immediately in the current sector.
 */
export function fabricateVoidgateKit(
  state: UniverseState,
  options: { mode: 'CARGO' | 'DEPLOY_NOW'; customName?: string },
): FabricateVoidgateResult {
  const status = evaluateVoidgateFabrication(state);
  if (!status.unlocked) {
    return {
      state,
      ok: false,
      mode: options.mode,
      reason: status.reason ?? 'Voidgate Assembly schematic is locked.',
    };
  }
  if (!status.hasAllResources) {
    return {
      state,
      ok: false,
      mode: options.mode,
      reason: status.reason ?? 'Insufficient materials for Voidgate Assembly.',
    };
  }
  if (options.mode === 'DEPLOY_NOW' && status.hasExistingGateInSector) {
    return {
      state,
      ok: false,
      mode: options.mode,
      reason: 'This sector already hosts a Voidgate.',
    };
  }
  if (options.mode === 'CARGO' && !status.canFabricateToCargo) {
    return {
      state,
      ok: false,
      mode: options.mode,
      reason: 'Free 1 Cargo Hold slot to store the Deployable Voidgate Kit.',
    };
  }

  // Consume 5x gate_core (warehouse first, then active ship cargo)
  const nextWarehouse: Record<string, number> = { ...(state.outpostWarehouse ?? {}) };
  const fromWarehouse = Math.min(
    Math.max(0, Math.floor(nextWarehouse.gate_core ?? 0)),
    GATE_CORE_MILESTONE_TARGET,
  );
  if (fromWarehouse > 0) {
    const left = (nextWarehouse.gate_core ?? 0) - fromWarehouse;
    if (left > 0) nextWarehouse.gate_core = left;
    else delete nextWarehouse.gate_core;
  }

  const fromCargoNeeded = GATE_CORE_MILESTONE_TARGET - fromWarehouse;
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  let nextCargo = activeShip.cargo.map((s) => ({ ...s }));
  if (fromCargoNeeded > 0) {
    nextCargo = consumeItemFromShipCargo(
      nextCargo,
      'gate_core',
      fromCargoNeeded,
    ).nextCargo;
  }

  // Consume refined/exotic warehouse materials
  for (const req of VOIDGATE_FABRICATION_MATERIALS) {
    const left = Math.max(0, (nextWarehouse[req.itemId] ?? 0) - req.quantity);
    if (left > 0) nextWarehouse[req.itemId] = left;
    else delete nextWarehouse[req.itemId];
  }

  if (options.mode === 'CARGO') {
    const maxSlots = getShipCargoCapacity(activeShip, state);
    const holdRes = addItemToShipHold(nextCargo, maxSlots, 'voidgate_kit', 1);
    if (holdRes.added <= 0) {
      return {
        state,
        ok: false,
        mode: 'CARGO',
        reason: 'Cargo Hold is full.',
      };
    }
    nextCargo = holdRes.nextCargo;
  }

  let nextState: UniverseState = {
    ...state,
    outpostWarehouse: nextWarehouse,
    hangarShips: state.hangarShips.map((ship) =>
      ship.id === activeShip.id ? { ...ship, cargo: nextCargo } : ship,
    ),
  };

  nextState = grantStateXp(nextState, 'ENGINEERING', 250);

  if (options.mode === 'DEPLOY_NOW') {
    const placed = placePlayerBuiltVoidgateInSector(nextState, options.customName);
    return {
      state: placed.state,
      ok: true,
      mode: 'DEPLOY_NOW',
      gateName: placed.gateName,
    };
  }

  return {
    state: nextState,
    ok: true,
    mode: 'CARGO',
  };
}

/**
 * Deploys a fabricated Deployable Voidgate Kit from the active ship's Cargo Hold
 * into the current sector with a custom player-chosen designation.
 */
export function deployVoidgateKitFromCargo(
  state: UniverseState,
  customName?: string,
): DeployVoidgateKitResult {
  const curKey = sectorKey(state.currentGridX, state.currentGridY);
  const sector = state.sectors[curKey];
  if (!sector) {
    return { state, ok: false, reason: 'Current sector unavailable.' };
  }
  if (sector.voidgate) {
    return { state, ok: false, reason: 'This sector already hosts a Voidgate.' };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const consumedRes = consumeItemFromShipCargo(activeShip.cargo, 'voidgate_kit', 1);
  if (consumedRes.consumed < 1) {
    return {
      state,
      ok: false,
      reason: 'No Deployable Voidgate Kit in Cargo Hold.',
    };
  }

  const withConsumed: UniverseState = {
    ...state,
    hangarShips: state.hangarShips.map((ship) =>
      ship.id === activeShip.id
        ? { ...ship, cargo: consumedRes.nextCargo }
        : ship,
    ),
  };

  const placed = placePlayerBuiltVoidgateInSector(withConsumed, customName);
  return {
    state: placed.state,
    ok: true,
    gateName: placed.gateName,
  };
}

/**
 * Sanitizes persisted `discoveredVoidgates` records during save hydration.
 */
export function sanitizeDiscoveredVoidgates(
  raw: unknown,
): Record<string, DiscoveredVoidgateRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, DiscoveredVoidgateRecord> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const rec = v as Record<string, unknown>;
    const q = typeof rec.q === 'number' && Number.isFinite(rec.q) ? Math.trunc(rec.q) : null;
    const r = typeof rec.r === 'number' && Number.isFinite(rec.r) ? Math.trunc(rec.r) : null;
    if (q === null || r === null) continue;
    const canonicalKey = sectorKey(q, r);
    const name =
      typeof rec.name === 'string' && rec.name.trim().length > 0
        ? rec.name.trim().slice(0, 64)
        : `Ancient Voidgate (${q}, ${r})`;
    const isPlayerBuilt = Boolean(rec.isPlayerBuilt);
    const awakenedAt =
      typeof rec.awakenedAt === 'number' && Number.isFinite(rec.awakenedAt)
        ? Math.max(0, rec.awakenedAt)
        : 0;
    const x =
      typeof rec.x === 'number' && Number.isFinite(rec.x)
        ? Math.round(rec.x)
        : undefined;
    const y =
      typeof rec.y === 'number' && Number.isFinite(rec.y)
        ? Math.round(rec.y)
        : undefined;
    result[canonicalKey || k] = {
      sectorKey: canonicalKey,
      q,
      r,
      name,
      isPlayerBuilt,
      awakenedAt,
      ...(x !== undefined && y !== undefined ? { x, y } : {}),
    };
  }
  return result;
}

/**
 * Sanitizes persisted `salvagedVoidgateWrecks` map during save hydration.
 */
export function sanitizeSalvagedVoidgateWrecks(
  raw: unknown,
): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === true && typeof k === 'string' && k.includes(',')) {
      result[k] = true;
    }
  }
  return result;
}

/**
 * Sanitizes persisted `gateCoresRecovered` counter during save hydration.
 */
export function sanitizeGateCoresRecovered(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}
