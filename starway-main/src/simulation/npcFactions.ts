import {
  CargoSlotStack,
  FreeTraderStockItem,
  FreeTraderTradeResult,
  GalaxyConfig,
  HexDirection,
  NpcFaction,
  NpcFactionCoord,
  SectorData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getHexNeighborInDirection, hexDistance } from './hexMath';
import {
  getNpcEnclaveDistanceSpec,
  resolveNpcEnclaveCount,
  resolveNpcEnclaveDistance,
} from './galaxyConfig';
import { getItemBaseTradeValue } from './freeTraders';
import {
  addItemToShipHold,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
} from './inventory';
import {
  getPlanetPosition,
  START_GRID_X,
  START_GRID_Y,
} from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { getActiveOwnedShip } from './ships';
import { generateSector } from './worldGen';

export const NPC_FACTION_COUNT = 4;
export const NPC_FACTION_MIN_RING = 8;
export const NPC_FACTION_MAX_RING = 12;
export const NPC_FACTION_MIN_SEPARATION = 4;
export const NPC_OUTPOST_HAIL_RANGE = 320;
export const NPC_OUTPOST_RADIUS = 44;

const ALL_HEX_DIRS: readonly HexDirection[] = ['N', 'NE', 'SE', 'S', 'SW', 'NW'];

const STELLARIS_ROOTS = [
  'Vaelor',
  'Oryn',
  'Keth',
  'Syra',
  'Tahr',
  'Velari',
  'Caelis',
  'Noryn',
  'Drakon',
  'Solen',
  'Xylar',
  'Corvus',
  'Thule',
  'Zephira',
  'Icaris',
  'Halcyon',
  'Riven',
  'Talos',
  'Nyxar',
  'Pelor',
  'Aurelia',
  'Khoris',
  'Myra',
  'Sable',
] as const;

const STELLARIS_NAME_TEMPLATES: readonly ((root: string) => string)[] = [
  (r) => `Sovereignty of ${r}`,
  (r) => `${r} Concordat`,
  (r) => `Commonwealth of ${r}`,
  (r) => `${r} Directorate`,
  (r) => `Free Mandate of ${r}`,
  (r) => `${r} Assembly`,
  (r) => `United ${r} Compact`,
  (r) => `Principality of ${r}`,
  (r) => `${r} League`,
  (r) => `Star Coalition of ${r}`,
  (r) => `${r} Enclave`,
  (r) => `Dominion of ${r}`,
];

const OUTPOST_SUFFIXES = [
  'Bastion',
  'Anchorage',
  'Citadel',
  'Relay',
  'Spire',
  'Station',
  'Watch',
  'Hold',
] as const;

const ENCLAVE_DESIGNATIONS = [
  'Independent Polity',
  'Autonomous Enclave',
  'Frontier Compact',
  'Sovereign Protectorate',
  'Outer-Rim Mandate',
  'Free Star Assembly',
] as const;

const ENCLAVE_GREETINGS = [
  'Transponder [{shortCode}] verified, Cmdr. {commanderName}. Respect our territorial mining laws and our docks remain open to {empireName}.',
  'Welcome to sovereign space, {empireName}. Extraction beams are restricted within our borders, but our trade desk is open to [{shortCode}] vessels.',
  'Docking vector cleared for Cmdr. {commanderName} ("{commanderCallsign}"). We maintain peace along this reach—repairs and exchange are available.',
  'Subspace handshake complete, {empireName}. Keep your mining lasers cold in our sectors, {commanderCallsign}, and we will get along fine.',
] as const;

const FACTION_PALETTES = [
  { colorHex: '#A855F7', colorRgb: '168, 85, 247', liveryId: 'CARTOGRAPHER_INDIGO' as const }, // Violet
  { colorHex: '#F43F5E', colorRgb: '244, 63, 94', liveryId: 'CRIMSON_CORSAIR' as const }, // Rose
  { colorHex: '#06B6D4', colorRgb: '6, 182, 212', liveryId: 'POLAR_SURVEY' as const }, // Cyan
  { colorHex: '#F97316', colorRgb: '249, 115, 22', liveryId: 'SOLAR_VANGUARD' as const }, // Orange
  { colorHex: '#EC4899', colorRgb: '236, 72, 153', liveryId: 'BIOLUME_DRIFT' as const }, // Magenta
  { colorHex: '#84CC16', colorRgb: '132, 204, 22', liveryId: 'VIRIDIAN_RECON' as const }, // Lime
  { colorHex: '#14B8A6', colorRgb: '20, 184, 166', liveryId: 'POLAR_SURVEY' as const }, // Teal
  { colorHex: '#EAB308', colorRgb: '234, 179, 8', liveryId: 'SOLAR_VANGUARD' as const }, // Gold
] as const;

const OUTPOST_SUPPLY_POOL = [
  'structural_plating',
  'conduit_coil',
  'cryo_coolant',
  'reinforced_alloy',
  'avionics_core',
  'flux_cell',
  'titanium_ore',
  'water_ice',
  'helium',
] as const;

function buildOutpostSupplies(
  globalSeed: string,
  factionId: string,
): FreeTraderStockItem[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::NPC_SUPPLIES::${factionId}`),
  );
  const chosen = new Set<string>();
  const supplies: FreeTraderStockItem[] = [];

  for (let attempt = 0; attempt < 20 && supplies.length < 4; attempt++) {
    const itemId = rng.pick(OUTPOST_SUPPLY_POOL);
    if (chosen.has(itemId)) continue;
    chosen.add(itemId);
    const base = getItemBaseTradeValue(itemId);
    supplies.push({
      itemId,
      quantity: rng.int(4, 9),
      unitPrice: Math.round(base * rng.range(1.1, 1.25)),
    });
  }
  return supplies;
}

/**
 * Deterministically generates procedurally named Stellaris-style independent enclaves
 * according to `galaxyConfig.npcEnclaveCount` (0–8, default 4) and `npcEnclaveDistance`
 * (`CLOSE` 5–8, `STANDARD` 8–12, `DISTANT` 12–16), each claiming a 1–3 hex cluster.
 */
export function createInitialNpcFactions(
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
): NpcFaction[] {
  const targetCount = resolveNpcEnclaveCount(galaxyConfig);
  if (targetCount <= 0) {
    return [];
  }
  const distSpec = getNpcEnclaveDistanceSpec(
    resolveNpcEnclaveDistance(galaxyConfig),
  );
  const minRing = distSpec.minRing;
  const maxRing = distSpec.maxRing;
  const minSeparation = distSpec.minSeparation;

  const rng = new SeededRng(hashStringToSeed(`${globalSeed}::NPC_FACTIONS_V1`));
  const factions: NpcFaction[] = [];
  const claimedSet = new Set<string>();
  const usedRoots = new Set<string>();
  const capitals: NpcFactionCoord[] = [];
  const candidateSectorCache = new Map<string, SectorData>();

  const getOrGenerateSector = (q: number, r: number): SectorData => {
    const key = `${q},${r}`;
    let sec = candidateSectorCache.get(key);
    if (!sec) {
      sec = generateSector(globalSeed, q, r, galaxyConfig);
      candidateSectorCache.set(key, sec);
    }
    return sec;
  };

  for (let i = 0; i < targetCount; i++) {
    // Pick a unique Stellaris-style root name
    let root: string = STELLARIS_ROOTS[i % STELLARIS_ROOTS.length];
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = rng.pick(STELLARIS_ROOTS);
      if (!usedRoots.has(candidate)) {
        root = candidate;
        break;
      }
    }
    usedRoots.add(root);

    const template = rng.pick(STELLARIS_NAME_TEMPLATES);
    const name = template(root);
    const shortCode = root.slice(0, 3).toUpperCase();
    const palette = FACTION_PALETTES[i % FACTION_PALETTES.length];
    const id = `npc-enclave-${i + 1}-${shortCode.toLowerCase()}`;

    // Place capital inside [minRing, maxRing], well separated from other enclaves
    let capQ = START_GRID_X + minRing + (i % Math.max(1, maxRing - minRing + 1));
    let capR = START_GRID_Y - 2 + i * 2;
    let chosenSector: SectorData | null = null;

    for (let attempt = 0; attempt < 80; attempt++) {
      const q = START_GRID_X + rng.int(-maxRing, maxRing);
      const r = START_GRID_Y + rng.int(-maxRing, maxRing);
      const dist = hexDistance(START_GRID_X, START_GRID_Y, q, r);
      if (dist < minRing || dist > maxRing) continue;
      if (claimedSet.has(`${q},${r}`)) continue;

      const tooClose = capitals.some(
        (c) => hexDistance(c.q, c.r, q, r) < minSeparation,
      );
      if (tooClose) continue;

      const sec = getOrGenerateSector(q, r);
      // Prefer sectors with stars/planets on early attempts
      if (attempt < 50 && sec.planets.length === 0) continue;

      capQ = q;
      capR = r;
      chosenSector = sec;
      break;
    }

    if (!chosenSector) {
      // Deterministic ring fallback scan: respect minSeparation first, then relax if crowded
      for (const enforceSep of [true, false]) {
        let found = false;
        for (let radius = minRing; radius <= maxRing && !found; radius++) {
          for (let dq = -radius; dq <= radius && !found; dq++) {
            for (let dr = -radius; dr <= radius && !found; dr++) {
              const q = START_GRID_X + dq;
              const r = START_GRID_Y + dr;
              if (hexDistance(START_GRID_X, START_GRID_Y, q, r) !== radius) {
                continue;
              }
              if (claimedSet.has(`${q},${r}`)) continue;
              if (
                enforceSep &&
                capitals.some(
                  (c) => hexDistance(c.q, c.r, q, r) < minSeparation,
                )
              ) {
                continue;
              }
              capQ = q;
              capR = r;
              chosenSector = getOrGenerateSector(q, r);
              found = true;
            }
          }
        }
        if (found) break;
      }
      if (!chosenSector) {
        chosenSector = getOrGenerateSector(capQ, capR);
      }
    }

    capitals.push({ q: capQ, r: capR });
    const claimedCoords: NpcFactionCoord[] = [{ q: capQ, r: capR }];
    claimedSet.add(`${capQ},${capR}`);

    // Expand to 1–3 hex enclave cluster
    const targetClusterSize = rng.int(1, 3);
    const shuffledDirs = [...ALL_HEX_DIRS];
    for (let k = shuffledDirs.length - 1; k > 0; k--) {
      const swapIdx = rng.int(0, k);
      const tmp = shuffledDirs[k];
      shuffledDirs[k] = shuffledDirs[swapIdx];
      shuffledDirs[swapIdx] = tmp;
    }

    const clusterMinRing = Math.max(2, minRing - 1);
    for (const dir of shuffledDirs) {
      if (claimedCoords.length >= targetClusterSize) break;
      const n = getHexNeighborInDirection(capQ, capR, dir);
      const dist = hexDistance(START_GRID_X, START_GRID_Y, n.q, n.r);
      const nKey = `${n.q},${n.r}`;
      if (dist < clusterMinRing || claimedSet.has(nKey)) continue;
      claimedCoords.push({ q: n.q, r: n.r });
      claimedSet.add(nKey);
    }

    // Anchor rudimentary orbital outpost in the capital sector
    const hostPlanetIndex =
      chosenSector.planets.length > 0 ? 0 : null;
    const hostPlanet =
      hostPlanetIndex !== null ? chosenSector.planets[hostPlanetIndex] : null;
    const outpostAngle = rng.range(0, Math.PI * 2);

    const outpost = {
      stationName: `${root} ${rng.pick(OUTPOST_SUFFIXES)}`,
      planetIndex: hostPlanetIndex,
      anchorX: hostPlanet ? 0 : Math.cos(outpostAngle) * 1400,
      anchorY: hostPlanet ? 0 : Math.sin(outpostAngle) * 1400,
      orbitRadius: hostPlanet ? hostPlanet.radius + 175 : 0,
      orbitSpeed: hostPlanet ? 0.14 : 0,
      initialAngle: outpostAngle,
      dockingRingRadius: 210,
      stationRadius: NPC_OUTPOST_RADIUS,
    };

    factions.push({
      id,
      name,
      shortCode,
      designation: rng.pick(ENCLAVE_DESIGNATIONS),
      greeting: rng.pick(ENCLAVE_GREETINGS),
      colorHex: palette.colorHex,
      colorRgb: palette.colorRgb,
      liveryId: palette.liveryId,
      capitalQ: capQ,
      capitalR: capR,
      claimedCoords,
      outpost,
      supplies: buildOutpostSupplies(globalSeed, id),
    });
  }

  return factions;
}

export function sanitizeNpcFactions(
  raw: unknown,
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
): NpcFaction[] {
  const expectedCount = resolveNpcEnclaveCount(galaxyConfig);
  if (expectedCount === 0 && Array.isArray(raw) && raw.length === 0) {
    return [];
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    return createInitialNpcFactions(globalSeed, galaxyConfig);
  }
  const valid: NpcFaction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<NpcFaction>;
    if (
      typeof f.id !== 'string' ||
      typeof f.name !== 'string' ||
      typeof f.capitalQ !== 'number' ||
      typeof f.capitalR !== 'number' ||
      !Array.isArray(f.claimedCoords) ||
      !f.outpost
    ) {
      continue;
    }
    valid.push({
      id: f.id,
      name: f.name,
      shortCode: typeof f.shortCode === 'string' ? f.shortCode : 'ENC',
      designation:
        typeof f.designation === 'string'
          ? f.designation
          : 'Independent Polity',
      greeting:
        typeof f.greeting === 'string'
          ? f.greeting
          : ENCLAVE_GREETINGS[0],
      colorHex: typeof f.colorHex === 'string' ? f.colorHex : '#A855F7',
      colorRgb: typeof f.colorRgb === 'string' ? f.colorRgb : '168, 85, 247',
      liveryId:
        typeof f.liveryId === 'string'
          ? f.liveryId
          : 'CARTOGRAPHER_INDIGO',
      capitalQ: Math.round(f.capitalQ),
      capitalR: Math.round(f.capitalR),
      claimedCoords: f.claimedCoords
        .filter(
          (c): c is NpcFactionCoord =>
            Boolean(c) && typeof c.q === 'number' && typeof c.r === 'number',
        )
        .map((c) => ({ q: Math.round(c.q), r: Math.round(c.r) })),
      outpost: {
        stationName:
          typeof f.outpost.stationName === 'string'
            ? f.outpost.stationName
            : `${f.name} Outpost`,
        planetIndex:
          typeof f.outpost.planetIndex === 'number'
            ? f.outpost.planetIndex
            : null,
        anchorX: Number.isFinite(f.outpost.anchorX) ? f.outpost.anchorX : 0,
        anchorY: Number.isFinite(f.outpost.anchorY) ? f.outpost.anchorY : 0,
        orbitRadius: Number.isFinite(f.outpost.orbitRadius)
          ? f.outpost.orbitRadius
          : 220,
        orbitSpeed: Number.isFinite(f.outpost.orbitSpeed)
          ? f.outpost.orbitSpeed
          : 0.14,
        initialAngle: Number.isFinite(f.outpost.initialAngle)
          ? f.outpost.initialAngle
          : 0,
        dockingRingRadius: Number.isFinite(f.outpost.dockingRingRadius)
          ? f.outpost.dockingRingRadius
          : 210,
        stationRadius: Number.isFinite(f.outpost.stationRadius)
          ? f.outpost.stationRadius
          : NPC_OUTPOST_RADIUS,
      },
      supplies: Array.isArray(f.supplies)
        ? f.supplies.filter(
            (s): s is FreeTraderStockItem =>
              Boolean(s) &&
              typeof s.itemId === 'string' &&
              typeof s.quantity === 'number' &&
              s.quantity > 0 &&
              typeof s.unitPrice === 'number' &&
              s.unitPrice > 0,
          )
        : [],
    });
  }
  return valid.length > 0
    ? valid
    : createInitialNpcFactions(globalSeed, galaxyConfig);
}

export function getNpcFactionClaimAt(
  factions: readonly NpcFaction[] | undefined,
  q: number,
  r: number,
): NpcFaction | null {
  if (!factions || factions.length === 0) return null;
  for (const faction of factions) {
    if (faction.claimedCoords.some((c) => c.q === q && c.r === r)) {
      return faction;
    }
  }
  return null;
}

export function isSectorClaimedByNpc(
  factions: readonly NpcFaction[] | undefined,
  q: number,
  r: number,
): boolean {
  return getNpcFactionClaimAt(factions, q, r) !== null;
}

export function getNpcCapitalFactionAt(
  factions: readonly NpcFaction[] | undefined,
  q: number,
  r: number,
): NpcFaction | null {
  if (!factions || factions.length === 0) return null;
  return factions.find((f) => f.capitalQ === q && f.capitalR === r) ?? null;
}

export function getNpcOutpostPosition(
  faction: NpcFaction,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  const { outpost } = faction;
  if (
    outpost.planetIndex !== null &&
    sector.planets[outpost.planetIndex]
  ) {
    const planet = sector.planets[outpost.planetIndex];
    const pPos = getPlanetPosition(planet, worldTime);
    const angle = outpost.initialAngle + outpost.orbitSpeed * worldTime;
    return {
      x: pPos.x + Math.cos(angle) * outpost.orbitRadius,
      y: pPos.y + Math.sin(angle) * outpost.orbitRadius,
    };
  }
  return { x: outpost.anchorX, y: outpost.anchorY };
}

export function getNearestHailableNpcOutpost(
  state: Pick<
    UniverseState,
    'npcFactions' | 'currentGridX' | 'currentGridY' | 'sectors' | 'worldTime' | 'ship'
  >,
): { faction: NpcFaction; distance: number } | null {
  if (state.ship.isDocked || state.ship.isDestroyed) return null;
  const faction = getNpcCapitalFactionAt(
    state.npcFactions,
    state.currentGridX,
    state.currentGridY,
  );
  if (!faction) return null;
  const sector = state.sectors[`${state.currentGridX},${state.currentGridY}`];
  if (!sector) return null;
  const pos = getNpcOutpostPosition(faction, sector, state.worldTime);
  const distance = Math.hypot(pos.x - state.ship.x, pos.y - state.ship.y);
  if (distance <= NPC_OUTPOST_HAIL_RANGE) {
    return { faction, distance };
  }
  return null;
}

export function getNpcOutpostRepairQuote(
  hull: number,
  maxHull: number,
): { missingHull: number; creditCost: number } {
  const missingHull = Math.max(0, Math.ceil(maxHull - hull));
  if (missingHull <= 0) return { missingHull: 0, creditCost: 0 };
  return {
    missingHull,
    creditCost: Math.max(25, Math.ceil(missingHull * 1.25)),
  };
}

export function repairShipAtNpcOutpost(
  state: UniverseState,
  factionId: string,
): { nextState: UniverseState; repaired: boolean; cost: number } {
  const faction = (state.npcFactions ?? []).find((f) => f.id === factionId);
  if (
    !faction ||
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return { nextState: state, repaired: false, cost: 0 };
  }
  const { missingHull, creditCost } = getNpcOutpostRepairQuote(
    state.ship.hull,
    state.ship.maxHull,
  );
  if (missingHull <= 0 || state.credits < creditCost) {
    return { nextState: state, repaired: false, cost: creditCost };
  }
  return {
    nextState: {
      ...state,
      credits: state.credits - creditCost,
      ship: {
        ...state.ship,
        hull: state.ship.maxHull,
        shield: state.ship.maxShield,
      },
    },
    repaired: true,
    cost: creditCost,
  };
}

export function buyFromNpcOutpost(
  state: UniverseState,
  factionId: string,
  itemId: string,
  quantity = 1,
): { nextState: UniverseState; result: FreeTraderTradeResult } {
  const qty = Math.max(1, Math.floor(quantity));
  const idx = (state.npcFactions ?? []).findIndex((f) => f.id === factionId);
  if (idx < 0) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'TRADER_NOT_FOUND',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const faction = state.npcFactions[idx];
  if (
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const stock = faction.supplies.find((s) => s.itemId === itemId);
  if (!stock || stock.quantity < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_STOCK',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const totalCost = stock.unitPrice * qty;
  if (state.credits < totalCost) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'INSUFFICIENT_CREDITS',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const cargoSlots = getShipCargoCapacity(activeShip);
  if (getShipFreeCapacityForItem(activeShip.cargo, cargoSlots, itemId) < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'CARGO_FULL',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const { nextCargo, added } = addItemToShipHold(
    activeShip.cargo,
    cargoSlots,
    itemId,
    qty,
  );
  if (added < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'CARGO_FULL',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const nextSupplies = faction.supplies
    .map((s) =>
      s.itemId === itemId ? { ...s, quantity: s.quantity - qty } : s,
    )
    .filter((s) => s.quantity > 0);

  return {
    nextState: {
      ...state,
      credits: state.credits - totalCost,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
      npcFactions: state.npcFactions.map((f, i) =>
        i === idx ? { ...f, supplies: nextSupplies } : f,
      ),
    },
    result: {
      success: true,
      creditsDelta: -totalCost,
      itemId,
      quantity: qty,
    },
  };
}

export function sellToNpcOutpost(
  state: UniverseState,
  factionId: string,
  itemId: string,
  quantity = 1,
): { nextState: UniverseState; result: FreeTraderTradeResult } {
  const qty = Math.max(1, Math.floor(quantity));
  const faction = (state.npcFactions ?? []).find((f) => f.id === factionId);
  if (
    !faction ||
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const owned = activeShip.cargo.reduce(
    (sum, s) => (s.itemId === itemId ? sum + s.quantity : sum),
    0,
  );
  if (owned < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'INSUFFICIENT_CARGO',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  let remaining = qty;
  const nextCargo: CargoSlotStack[] = [];
  for (const slot of activeShip.cargo) {
    if (slot.itemId === itemId && remaining > 0) {
      const take = Math.min(slot.quantity, remaining);
      remaining -= take;
      const left = slot.quantity - take;
      if (left > 0) nextCargo.push({ ...slot, quantity: left });
    } else {
      nextCargo.push(slot);
    }
  }
  const unitPrice = Math.max(10, Math.round(getItemBaseTradeValue(itemId) * 0.9));
  const payout = unitPrice * qty;

  return {
    nextState: {
      ...state,
      credits: state.credits + payout,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
    },
    result: {
      success: true,
      creditsDelta: payout,
      itemId,
      quantity: qty,
    },
  };
}
