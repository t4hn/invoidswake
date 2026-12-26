import {
  ClaimedTerritory,
  HomeBaseConfig,
  OrbitalOutpostData,
  PlanetData,
  RefinedMaterialId,
  ResourceId,
  SectorData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { hexDistance } from './hexMath';
import {
  getOutpostPosition,
  getOutpostRelativeVelocity,
  getPlanetPosition,
  getSectorOutpost,
  sanitizeStationName,
  sectorKey,
  selectHomeOutpostPlanetIndex,
  START_GRID_X,
  START_GRID_Y,
} from './orbitalMath';
import { isSectorClaimedByNpc } from './npcFactions';
import { awardProgressionXp } from './progression';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { ensureSectorCached, getDiscoveryState } from './sectorCache';
import { getStationDeckLevel } from './stationModifiers';

export interface TerritoryClaimMaterialCost {
  itemId: RefinedMaterialId | ResourceId;
  quantity: number;
}

export interface TerritoryClaimQuote {
  credits: number;
  baseCredits: number;
  distanceSurchargeCredits: number;
  bridgeDiscountPercent: number;
  distanceToNearestClaim: number;
  distanceFromCapital: number;
  existingClaimCount: number;
  materials: TerritoryClaimMaterialCost[];
}

export interface ClaimTerritoryResult {
  nextState: UniverseState;
  claimed: boolean;
  territory: ClaimedTerritory | null;
  reason?:
    | 'UNVISITED'
    | 'ALREADY_CAPITAL'
    | 'ALREADY_CLAIMED'
    | 'NPC_CLAIMED'
    | 'INSUFFICIENT_FUNDS';
}

export interface ResolvedSectorOutpost {
  kind: 'CAPITAL' | 'FRONTIER_OUTPOST';
  outpost: OrbitalOutpostData;
  /** Host planet if orbiting a planet, or null if anchored in deep space / belt. */
  hostPlanet: PlanetData | null;
  /** Fixed local coordinates when hostPlanet is null. */
  anchorX: number;
  anchorY: number;
  territory: ClaimedTerritory | null;
}

export const FRONTIER_OUTPOST_RADIUS = 38;
export const FRONTIER_OUTPOST_DOCKING_RING_RADIUS = 175;

export function isHomeCapitalSector(
  state: Pick<UniverseState, 'homeBase'>,
  q: number,
  r: number,
): boolean {
  return (
    state.homeBase !== null &&
    state.homeBase.q === q &&
    state.homeBase.r === r
  );
}

export function getClaimedTerritoryAt(
  state: Pick<UniverseState, 'claimedTerritories'>,
  q: number,
  r: number,
): ClaimedTerritory | null {
  return state.claimedTerritories[sectorKey(q, r)] ?? null;
}

/**
 * Returns true if (q, r) is either the player's Home Capital or a claimed Frontier Territory.
 */
export function isSectorClaimed(
  state: Pick<UniverseState, 'homeBase' | 'claimedTerritories'>,
  q: number,
  r: number,
): boolean {
  if (isHomeCapitalSector(state, q, r)) return true;
  return Boolean(state.claimedTerritories[sectorKey(q, r)]);
}

export function getClaimedTerritoryCount(
  state: Pick<UniverseState, 'claimedTerritories'>,
): number {
  return Object.keys(state.claimedTerritories).length;
}

/**
 * Hex distance from (q, r) to the player's Home Capital (or starting origin if unset).
 */
export function getCapitalHexDistance(
  state: Pick<UniverseState, 'homeBase'>,
  q: number,
  r: number,
): number {
  const capQ = state.homeBase?.q ?? START_GRID_X;
  const capR = state.homeBase?.r ?? START_GRID_Y;
  return hexDistance(capQ, capR, q, r);
}

/**
 * Minimum hex distance from (q, r) to the Home Capital or any already-claimed territory.
 */
export function getNearestClaimedHexDistance(
  state: Pick<UniverseState, 'homeBase' | 'claimedTerritories'>,
  q: number,
  r: number,
): number {
  let minDist = Infinity;
  if (state.homeBase) {
    minDist = Math.min(
      minDist,
      hexDistance(state.homeBase.q, state.homeBase.r, q, r),
    );
  }
  for (const terr of Object.values(state.claimedTerritories)) {
    minDist = Math.min(minDist, hexDistance(terr.q, terr.r, q, r));
  }
  return Number.isFinite(minDist)
    ? minDist
    : hexDistance(START_GRID_X, START_GRID_Y, q, r);
}

/**
 * Calculates the Credit & Refined Material cost to claim (q, r) as Frontier Territory:
 * - Scales with existing territory count (prevents empty-hex spam).
 * - Scales with distance from the Home Capital (farther frontier systems cost more).
 * - Adds an extra exclave surcharge if claiming non-adjacent space (rewards contiguous borders).
 * - Command Bridge Mk II (-10%) and Mk III (-20%) reduce the Credit fee.
 */
export function calculateTerritoryClaimCost(
  state: Pick<UniverseState, 'homeBase' | 'claimedTerritories' | 'stationDecks'>,
  q: number,
  r: number,
): TerritoryClaimQuote {
  const existingClaimCount = getClaimedTerritoryCount(state);
  const distanceFromCapital = Math.max(1, getCapitalHexDistance(state, q, r));
  const distanceToNearestClaim = Math.max(
    1,
    getNearestClaimedHexDistance(state, q, r),
  );
  const bridgeLevel = getStationDeckLevel(state as UniverseState, 'BRIDGE');
  const bridgeDiscountPercent = bridgeLevel >= 3 ? 20 : bridgeLevel >= 2 ? 10 : 0;

  const baseCredits = 2200 + existingClaimCount * 750;
  const capitalDistanceSurcharge =
    distanceFromCapital > 1 ? (distanceFromCapital - 1) * 350 : 0;
  const exclaveSurcharge =
    distanceToNearestClaim > 1 ? (distanceToNearestClaim - 1) * 450 : 0;
  const distanceSurchargeCredits = capitalDistanceSurcharge + exclaveSurcharge;
  const rawCredits = baseCredits + distanceSurchargeCredits;
  const credits = Math.max(
    500,
    Math.round((rawCredits * (100 - bridgeDiscountPercent)) / 100 / 50) * 50,
  );

  const capitalPlatingExtra = Math.floor((distanceFromCapital - 1) / 2);
  const capitalCoilExtra = Math.floor((distanceFromCapital - 1) / 3);
  const materials: TerritoryClaimMaterialCost[] = [
    {
      itemId: 'structural_plating',
      quantity: 4 + existingClaimCount * 2 + capitalPlatingExtra,
    },
    {
      itemId: 'conduit_coil',
      quantity: 3 + existingClaimCount + capitalCoilExtra,
    },
  ];
  if (
    existingClaimCount >= 2 ||
    distanceToNearestClaim >= 3 ||
    distanceFromCapital >= 3
  ) {
    materials.push({
      itemId: 'flux_cell',
      quantity:
        1 +
        Math.floor(existingClaimCount / 2) +
        Math.floor(Math.max(0, distanceFromCapital - 3) / 3),
    });
  }

  return {
    credits,
    baseCredits,
    distanceSurchargeCredits,
    bridgeDiscountPercent,
    distanceToNearestClaim,
    distanceFromCapital,
    existingClaimCount,
    materials,
  };
}

export function canAffordTerritoryClaim(
  state: UniverseState,
  quote: TerritoryClaimQuote,
): boolean {
  if (state.credits < quote.credits) return false;
  return quote.materials.every(
    (m) => getAvailableStationItemCount(state, m.itemId) >= m.quantity,
  );
}

export function canClaimTerritory(
  state: UniverseState,
  q: number,
  r: number,
): {
  allowed: boolean;
  reason?:
    | 'UNVISITED'
    | 'ALREADY_CAPITAL'
    | 'ALREADY_CLAIMED'
    | 'NPC_CLAIMED'
    | 'INSUFFICIENT_FUNDS';
  quote: TerritoryClaimQuote;
} {
  const quote = calculateTerritoryClaimCost(state, q, r);
  if (isHomeCapitalSector(state, q, r)) {
    return { allowed: false, reason: 'ALREADY_CAPITAL', quote };
  }
  if (getClaimedTerritoryAt(state, q, r)) {
    return { allowed: false, reason: 'ALREADY_CLAIMED', quote };
  }
  if (isSectorClaimedByNpc(state.npcFactions, q, r)) {
    return { allowed: false, reason: 'NPC_CLAIMED', quote };
  }
  if (getDiscoveryState(state.discovery, q, r) !== 'VISITED') {
    return { allowed: false, reason: 'UNVISITED', quote };
  }
  if (!canAffordTerritoryClaim(state, quote)) {
    return { allowed: false, reason: 'INSUFFICIENT_FUNDS', quote };
  }
  return { allowed: true, quote };
}

function computeDeepSpaceOutpostAnchor(sector: SectorData): Vec2 {
  if (sector.stars.length > 0) {
    const maxStarR = Math.max(
      ...sector.stars.map((s) => s.radius + s.orbitRadius),
    );
    const safeR = Math.max(1500, maxStarR * 3.1 + 360);
    const angle = ((sector.seed % 360) * Math.PI) / 180;
    return {
      x: Math.round(Math.cos(angle) * safeR),
      y: Math.round(Math.sin(angle) * safeR),
    };
  }
  return { x: 0, y: 0 };
}

/**
 * Claims a visited star system or deep-space sector as player Frontier Territory,
 * deducting Credits and refined materials and anchoring a compact Frontier Outpost there.
 */
export function claimTerritorySystem(
  state: UniverseState,
  q: number,
  r: number,
  customOutpostName?: string,
): ClaimTerritoryResult {
  const check = canClaimTerritory(state, q, r);
  if (!check.allowed) {
    return {
      nextState: state,
      claimed: false,
      territory: null,
      reason: check.reason,
    };
  }

  const nextSectors = { ...state.sectors };
  const targetSector = ensureSectorCached(
    nextSectors,
    state.globalSeed,
    q,
    r,
    state.galaxyConfig,
  );

  const planetIndex = selectHomeOutpostPlanetIndex(targetSector);
  const deepAnchor =
    planetIndex < 0 ? computeDeepSpaceOutpostAnchor(targetSector) : null;

  const defaultName = `${targetSector.name} Outpost`;
  const outpostName = sanitizeStationName(
    customOutpostName !== undefined ? customOutpostName : defaultName,
  );

  const key = sectorKey(q, r);
  const territory: ClaimedTerritory = {
    sectorKey: key,
    q,
    r,
    outpostName,
    claimedAt: state.worldTime,
    planetIndex,
    anchorX: deepAnchor?.x,
    anchorY: deepAnchor?.y,
    specialization: 'STANDARD',
  };

  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    check.quote.materials,
  );

  const xpProg = awardProgressionXp({
    progression: state.progression,
    skillId: 'ENGINEERING',
    amount: 50,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  const nextState: UniverseState = {
    ...state,
    progression: xpProg.progression,
    eventCounter: xpProg.eventCounter,
    lastLevelUpEvent: xpProg.lastLevelUpEvent,
    credits: Math.max(0, Math.floor(state.credits - check.quote.credits)),
    outpostWarehouse: nextWarehouse,
    hangarShips: nextHangarShips,
    sectors: nextSectors,
    claimedTerritories: {
      ...state.claimedTerritories,
      [key]: territory,
    },
  };

  return {
    nextState,
    claimed: true,
    territory,
  };
}

export function getEffectiveSectorName(
  state: Pick<UniverseState, 'customSectorNames'>,
  q: number,
  r: number,
  fallbackName: string,
): string {
  const custom = state.customSectorNames?.[sectorKey(q, r)];
  return custom && custom.trim().length > 0 ? custom : fallbackName;
}

export function sanitizeSectorName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 28);
  return cleaned;
}

/**
 * Renames a star system if it is the player's Home Capital or a player-claimed territory.
 * Updates both `customSectorNames` and any cached `sectors[key]` entry.
 */
export function renameClaimedSector(
  state: UniverseState,
  q: number,
  r: number,
  newName: string,
): UniverseState {
  if (!isSectorClaimed(state, q, r)) return state;

  const cleaned = sanitizeSectorName(newName);
  if (!cleaned) return state;

  const key = sectorKey(q, r);
  const existingSector = state.sectors[key];
  const nextSectors = existingSector
    ? {
        ...state.sectors,
        [key]: {
          ...existingSector,
          name: cleaned,
        },
      }
    : state.sectors;

  return {
    ...state,
    customSectorNames: {
      ...(state.customSectorNames ?? {}),
      [key]: cleaned,
    },
    sectors: nextSectors,
  };
}

export function bodyNameKey(q: number, r: number, bodyId: string): string {
  return `${sectorKey(q, r)}:${bodyId}`;
}

/**
 * Renames a planet or star if its sector is the player's Home Capital or a claimed territory.
 * Updates `customBodyNames`, any cached `sectors[key]` entry, and live waypoint/orbit-sync labels.
 */
export function renameClaimedCelestialBody(
  state: UniverseState,
  q: number,
  r: number,
  bodyId: string,
  newName: string,
): UniverseState {
  if (!isSectorClaimed(state, q, r)) return state;

  const cleaned = sanitizeSectorName(newName);
  if (!cleaned) return state;

  const key = sectorKey(q, r);
  const existingSector = state.sectors[key];
  let foundInSector = false;
  let nextSectors = state.sectors;

  if (existingSector) {
    let changed = false;
    const nextStars = existingSector.stars.map((s) => {
      if (s.id !== bodyId) return s;
      foundInSector = true;
      if (s.name === cleaned) return s;
      changed = true;
      return { ...s, name: cleaned };
    });
    const nextPlanets = existingSector.planets.map((p) => {
      if (p.id === bodyId) {
        foundInSector = true;
        if (p.name === cleaned) return p;
        changed = true;
        return { ...p, name: cleaned };
      }
      let moonChanged = false;
      const nextMoons = p.moons.map((m) => {
        if (m.id !== bodyId) return m;
        foundInSector = true;
        if (m.name === cleaned) return m;
        moonChanged = true;
        changed = true;
        return { ...m, name: cleaned };
      });
      return moonChanged ? { ...p, moons: nextMoons } : p;
    });
    if (!foundInSector) return state;
    if (changed) {
      nextSectors = {
        ...state.sectors,
        [key]: {
          ...existingSector,
          stars: nextStars,
          planets: nextPlanets,
        },
      };
    }
  }

  const isCurrentSector = state.currentGridX === q && state.currentGridY === r;
  const nextWaypoint =
    isCurrentSector && state.activeWaypoint?.targetId === bodyId
      ? { ...state.activeWaypoint, label: cleaned }
      : state.activeWaypoint;
  const nextShip =
    isCurrentSector && state.ship.orbitSyncPlanetId === bodyId
      ? { ...state.ship, orbitSyncPlanetName: cleaned }
      : state.ship;

  return {
    ...state,
    customBodyNames: {
      ...(state.customBodyNames ?? {}),
      [bodyNameKey(q, r, bodyId)]: cleaned,
    },
    sectors: nextSectors,
    activeWaypoint: nextWaypoint,
    ship: nextShip,
  };
}

export function renameClaimedTerritoryOutpost(
  state: UniverseState,
  q: number,
  r: number,
  newName: string,
): UniverseState {
  const key = sectorKey(q, r);
  const existing = state.claimedTerritories[key];
  if (!existing) return state;

  const cleaned = sanitizeStationName(newName);
  const updated: ClaimedTerritory = {
    ...existing,
    outpostName: cleaned,
  };

  const isCurrentSector = state.currentGridX === q && state.currentGridY === r;
  const nextShip =
    isCurrentSector && state.ship.isDocked
      ? { ...state.ship, dockedStationName: cleaned }
      : state.ship;
  const nextWaypoint =
    isCurrentSector && state.activeWaypoint?.targetKind === 'OUTPOST'
      ? { ...state.activeWaypoint, label: cleaned }
      : state.activeWaypoint;

  return {
    ...state,
    claimedTerritories: {
      ...state.claimedTerritories,
      [key]: updated,
    },
    ship: nextShip,
    activeWaypoint: nextWaypoint,
  };
}

/**
 * Builds the OrbitalOutpostData for a claimed Frontier Territory sector.
 */
export function buildTerritoryOutpostData(
  sector: SectorData,
  territory: ClaimedTerritory,
): ResolvedSectorOutpost {
  const hostPlanet =
    territory.planetIndex >= 0 && territory.planetIndex < sector.planets.length
      ? sector.planets[territory.planetIndex]
      : null;

  if (hostPlanet) {
    const outerMoonExtent = hostPlanet.moons.reduce(
      (maxR, m) => Math.max(maxR, m.orbitRadius + m.radius),
      0,
    );
    const baseRingOuter = hostPlanet.hasRings
      ? hostPlanet.radius *
        Math.max(1.75, ...hostPlanet.ringBands.map((b) => b.outerScale))
      : hostPlanet.radius;
    const orbitRadius = Math.max(
      hostPlanet.radius + 230,
      baseRingOuter + 145,
      outerMoonExtent > 0 ? outerMoonExtent + 135 : 0,
    );

    const outpost: OrbitalOutpostData = {
      id: `${sector.key}-frontier-outpost`,
      sectorKey: sector.key,
      q: sector.gridX,
      r: sector.gridY,
      stationName: territory.outpostName,
      planetId: hostPlanet.id,
      planetIndex: territory.planetIndex,
      orbitRadius,
      orbitSpeed: 0.045,
      initialAngle: 0.85,
      stationRadius: FRONTIER_OUTPOST_RADIUS,
      dockingRingRadius: FRONTIER_OUTPOST_DOCKING_RING_RADIUS,
    };

    return {
      kind: 'FRONTIER_OUTPOST',
      outpost,
      hostPlanet,
      anchorX: 0,
      anchorY: 0,
      territory,
    };
  }

  const anchor = computeDeepSpaceOutpostAnchor(sector);
  const anchorX =
    typeof territory.anchorX === 'number' && Number.isFinite(territory.anchorX)
      ? territory.anchorX
      : anchor.x;
  const anchorY =
    typeof territory.anchorY === 'number' && Number.isFinite(territory.anchorY)
      ? territory.anchorY
      : anchor.y;

  const outpost: OrbitalOutpostData = {
    id: `${sector.key}-frontier-outpost`,
    sectorKey: sector.key,
    q: sector.gridX,
    r: sector.gridY,
    stationName: territory.outpostName,
    planetId: '',
    planetIndex: -1,
    orbitRadius: 0,
    orbitSpeed: 0,
    initialAngle: 0,
    stationRadius: FRONTIER_OUTPOST_RADIUS,
    dockingRingRadius: FRONTIER_OUTPOST_DOCKING_RING_RADIUS,
  };

  return {
    kind: 'FRONTIER_OUTPOST',
    outpost,
    hostPlanet: null,
    anchorX,
    anchorY,
    territory,
  };
}

/**
 * Unified outpost resolver for any sector: returns the Home Capital if present,
 * otherwise a claimed Frontier Outpost if the sector is claimed, otherwise null.
 */
export function resolveActiveSectorOutpost(
  sector: SectorData,
  homeBase: HomeBaseConfig | null,
  claimedTerritories: Readonly<Record<string, ClaimedTerritory>> | undefined,
): ResolvedSectorOutpost | null {
  const capitalOutpost = getSectorOutpost(sector, homeBase);
  if (capitalOutpost) {
    const hostPlanet = sector.planets[capitalOutpost.planetIndex] ?? null;
    if (hostPlanet) {
      return {
        kind: 'CAPITAL',
        outpost: capitalOutpost,
        hostPlanet,
        anchorX: 0,
        anchorY: 0,
        territory: null,
      };
    }
  }

  const territory = claimedTerritories?.[sector.key];
  if (territory) {
    return buildTerritoryOutpostData(sector, territory);
  }

  return null;
}

export function getResolvedOutpostPosition(
  resolved: ResolvedSectorOutpost,
  worldTime: number,
): Vec2 {
  if (resolved.hostPlanet) {
    return getOutpostPosition(resolved.outpost, resolved.hostPlanet, worldTime);
  }
  return { x: resolved.anchorX, y: resolved.anchorY };
}

export function getResolvedOutpostRelativeVelocity(
  resolved: ResolvedSectorOutpost,
  worldTime: number,
): Vec2 {
  if (resolved.hostPlanet) {
    return getOutpostRelativeVelocity(resolved.outpost, worldTime);
  }
  return { x: 0, y: 0 };
}

/**
 * Finds the nearest valid respawn anchor (Home Capital or claimed Frontier Territory)
 * to the ship's current sector coordinates.
 */
export function findNearestRespawnAnchor(
  state: Pick<
    UniverseState,
    'currentGridX' | 'currentGridY' | 'homeBase' | 'claimedTerritories'
  >,
): { q: number; r: number; stationName: string; isCapital: boolean } {
  let best = {
    q: state.homeBase?.q ?? START_GRID_X,
    r: state.homeBase?.r ?? START_GRID_Y,
    stationName: state.homeBase?.stationName ?? 'Frontier Outpost',
    isCapital: true,
    dist: hexDistance(
      state.currentGridX,
      state.currentGridY,
      state.homeBase?.q ?? START_GRID_X,
      state.homeBase?.r ?? START_GRID_Y,
    ),
  };

  for (const terr of Object.values(state.claimedTerritories)) {
    const d = hexDistance(state.currentGridX, state.currentGridY, terr.q, terr.r);
    if (d < best.dist) {
      best = {
        q: terr.q,
        r: terr.r,
        stationName: terr.outpostName,
        isCapital: false,
        dist: d,
      };
    }
  }

  return {
    q: best.q,
    r: best.r,
    stationName: best.stationName,
    isCapital: best.isCapital,
  };
}

/**
 * Sanitizes persisted `claimedTerritories` from localStorage / imported JSON saves.
 */
export function sanitizeClaimedTerritories(
  raw: unknown,
  homeBase: HomeBaseConfig | null = null,
): Record<string, ClaimedTerritory> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, ClaimedTerritory> = {};
  const homeKey = homeBase ? sectorKey(homeBase.q, homeBase.r) : null;

  for (const [, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const q = typeof rec.q === 'number' && Number.isFinite(rec.q) ? Math.trunc(rec.q) : null;
    const r = typeof rec.r === 'number' && Number.isFinite(rec.r) ? Math.trunc(rec.r) : null;
    if (q === null || r === null) continue;
    const key = sectorKey(q, r);
    if (key === homeKey) continue;

    const planetIndex =
      typeof rec.planetIndex === 'number' && Number.isFinite(rec.planetIndex)
        ? Math.trunc(rec.planetIndex)
        : -1;
    const claimedAt =
      typeof rec.claimedAt === 'number' && Number.isFinite(rec.claimedAt)
        ? Math.max(0, rec.claimedAt)
        : 0;
    const outpostName = sanitizeStationName(
      typeof rec.outpostName === 'string' ? rec.outpostName : `Sector ${key} Outpost`,
    );

    const anchorX =
      typeof rec.anchorX === 'number' && Number.isFinite(rec.anchorX)
        ? rec.anchorX
        : undefined;
    const anchorY =
      typeof rec.anchorY === 'number' && Number.isFinite(rec.anchorY)
        ? rec.anchorY
        : undefined;

    out[key] = {
      sectorKey: key,
      q,
      r,
      outpostName,
      claimedAt,
      planetIndex,
      anchorX,
      anchorY,
      specialization: 'STANDARD',
    };
  }

  return out;
}
