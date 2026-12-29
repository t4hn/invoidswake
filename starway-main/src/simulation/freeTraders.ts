import {
  CargoSlotStack,
  FreeTraderStockItem,
  FreeTraderTradeResult,
  FreeTraderVessel,
  FreeTraderWantedItem,
  GalaxyConfig,
  HexDirection,
  NpcFaction,
  SectorData,
  UniverseState,
} from '../types/universe';
import {
  getHexNeighborInDirection,
  hexDistance,
  HEX_WARP_INSET,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  wrapPositionAcrossHexEdge,
} from './hexMath';
import {
  canShipEnterHazardClass,
  BASE_HULL_HAZARD_RATING,
} from './hazards';
import { getHydroponicsItemTradeValue } from './hydroponics';
import {
  addItemToShipHold,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
} from './inventory';
import { sectorKey, START_GRID_X, START_GRID_Y } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { getActiveOwnedShip } from './ships';
import { generateSector } from './worldGen';

export const FREE_TRADER_COUNT = 3;
export const FREE_TRADER_MIN_RING = 4;
export const FREE_TRADER_MAX_RING = 9;
export const FREE_TRADER_HAIL_RANGE = 950;
export const FREE_TRADER_TRANSIT_SPEED = 340;
export const FREE_TRADER_LOITER_MIN_SECONDS = 80;
export const FREE_TRADER_LOITER_MAX_SECONDS = 135;

const ALL_HEX_DIRS: readonly HexDirection[] = ['N', 'NE', 'SE', 'S', 'SW', 'NW'];

const EDGE_UNIT_VECTORS: Readonly<Record<HexDirection, { x: number; y: number }>> = {
  N: { x: 0, y: -1 },
  NE: { x: Math.sqrt(3) / 2, y: -0.5 },
  SE: { x: Math.sqrt(3) / 2, y: 0.5 },
  S: { x: 0, y: 1 },
  SW: { x: -Math.sqrt(3) / 2, y: 0.5 },
  NW: { x: -Math.sqrt(3) / 2, y: -0.5 },
};

const TRADER_IDENTITIES = [
  {
    id: 'ft-kestrel-9',
    callsign: 'FTV KESTREL-9',
    shipName: 'Kestrel Meridian',
    captainName: 'Capt. Orin Vane',
    hullType: 'ATLAS_FREIGHTER' as const,
    accentColor: '#F59E0B',
  },
  {
    id: 'ft-solstice-4',
    callsign: 'FTV SOLSTICE-4',
    shipName: 'Solstice Drift',
    captainName: 'Capt. Sera Okafor',
    hullType: 'ATLAS_FREIGHTER' as const,
    accentColor: '#10B981',
  },
  {
    id: 'ft-argonaut-1',
    callsign: 'FTV ARGONAUT-1',
    shipName: 'Argonaut Sovereign',
    captainName: 'Capt. Marek Kuroda',
    hullType: 'TITAN_HAULER' as const,
    accentColor: '#38BDF8',
  },
] as const;

const ITEM_BASE_VALUES: Readonly<Record<string, number>> = {
  // Raw ores
  iron_ore: 22,
  copper_ore: 26,
  aluminium_ore: 28,
  nickel_ore: 32,
  titanium_ore: 46,
  gold_ore: 78,
  platinum_ore: 105,
  uranium_ore: 115,
  // Ice & volatiles
  water_ice: 20,
  ammonia_ice: 28,
  methane_ice: 30,
  hydrogen: 24,
  helium: 34,
  // Exotic & xenobiology
  quantum_crystal: 185,
  void_matter: 240,
  leviathan_spores: 120,
  manta_scale: 135,
  hive_resin: 110,
  aether_gel: 150,
  verdant_spores: 95,
  // Refined materials
  structural_plating: 95,
  conduit_coil: 105,
  cryo_coolant: 110,
  cruise_fuel_cell: 115,
  overcharge_rounds: 14,
  reinforced_alloy: 180,
  avionics_core: 210,
  flux_cell: 230,
  quantum_matrix: 360,
  bio_catalyst: 280,
  // Salvage
  hull_scrap: 38,
  damaged_avionics: 115,
  fused_power_core: 165,
  encrypted_black_box: 290,
};

const STANDARD_FOR_SALE_POOL = [
  'structural_plating',
  'conduit_coil',
  'cryo_coolant',
  'cruise_fuel_cell',
  'overcharge_rounds',
  'reinforced_alloy',
  'avionics_core',
  'flux_cell',
  'titanium_ore',
  'gold_ore',
  'platinum_ore',
  'uranium_ore',
  'damaged_avionics',
] as const;

const DEEP_FRONTIER_FOR_SALE_POOL = [
  'cruise_fuel_cell',
  'overcharge_rounds',
  'reinforced_alloy',
  'avionics_core',
  'flux_cell',
  'quantum_matrix',
  'bio_catalyst',
  'quantum_crystal',
  'void_matter',
  'fused_power_core',
  'encrypted_black_box',
  'platinum_ore',
  'uranium_ore',
] as const;

const WANTED_ITEM_POOL = [
  'iron_ore',
  'copper_ore',
  'titanium_ore',
  'gold_ore',
  'platinum_ore',
  'uranium_ore',
  'water_ice',
  'methane_ice',
  'helium',
  'hull_scrap',
  'damaged_avionics',
  'fused_power_core',
  'leviathan_spores',
  'manta_scale',
  'hive_resin',
] as const;

export function getItemBaseTradeValue(itemId: string): number {
  return ITEM_BASE_VALUES[itemId] ?? getHydroponicsItemTradeValue(itemId) ?? 40;
}

export function getTraderSellPriceForItem(
  trader: Pick<FreeTraderVessel, 'wantedItems'>,
  itemId: string,
): { unitPrice: number; isWanted: boolean; premiumMultiplier: number } {
  const base = getItemBaseTradeValue(itemId);
  const wanted = trader.wantedItems.find((w) => w.itemId === itemId);
  if (wanted) {
    return {
      unitPrice: Math.max(10, Math.round(base * wanted.premiumMultiplier)),
      isWanted: true,
      premiumMultiplier: wanted.premiumMultiplier,
    };
  }
  return {
    unitPrice: Math.max(8, Math.round(base * 0.85)),
    isWanted: false,
    premiumMultiplier: 0.85,
  };
}

export function generateTraderManifest(
  globalSeed: string,
  traderId: string,
  hopsCompleted: number,
  isDeepFrontier: boolean,
): {
  forSale: FreeTraderStockItem[];
  wantedItems: FreeTraderWantedItem[];
} {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::FT_MANIFEST::${traderId}::${hopsCompleted}`),
  );
  const pool = isDeepFrontier
    ? DEEP_FRONTIER_FOR_SALE_POOL
    : STANDARD_FOR_SALE_POOL;

  const saleCount = isDeepFrontier ? rng.int(4, 5) : rng.int(3, 4);
  const chosenSale = new Set<string>();
  const forSale: FreeTraderStockItem[] = [];

  for (let attempt = 0; attempt < 24 && forSale.length < saleCount; attempt++) {
    const itemId = rng.pick(pool);
    if (chosenSale.has(itemId)) continue;
    chosenSale.add(itemId);
    const base = getItemBaseTradeValue(itemId);
    const markup = rng.range(1.12, 1.32);
    const quantity =
      base >= 220 ? rng.int(1, 3) : base >= 110 ? rng.int(2, 5) : rng.int(3, 7);
    forSale.push({
      itemId,
      quantity,
      unitPrice: Math.round(base * markup),
    });
  }

  const wantedCount = rng.int(2, 3);
  const chosenWanted = new Set<string>(chosenSale);
  const wantedItems: FreeTraderWantedItem[] = [];

  for (
    let attempt = 0;
    attempt < 24 && wantedItems.length < wantedCount;
    attempt++
  ) {
    const itemId = rng.pick(WANTED_ITEM_POOL);
    if (chosenWanted.has(itemId)) continue;
    chosenWanted.add(itemId);
    wantedItems.push({
      itemId,
      premiumMultiplier: Number(rng.range(1.3, 1.55).toFixed(2)),
    });
  }

  return { forSale, wantedItems };
}

function getEdgeTargetCoords(dir: HexDirection): { x: number; y: number } {
  const vec = EDGE_UNIT_VECTORS[dir];
  const dist = SECTOR_HEX_APOTHEM - 40;
  return { x: vec.x * dist, y: vec.y * dist };
}

function pickLoiterCoords(
  globalSeed: string,
  traderId: string,
  q: number,
  r: number,
  hops: number,
): { x: number; y: number } {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::FT_LOITER::${traderId}::${q},${r}::${hops}`),
  );
  const angle = rng.range(0, Math.PI * 2);
  const dist = rng.range(1200, 2600);
  return {
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist,
  };
}

function pickNextExitDirection(
  globalSeed: string,
  trader: Pick<FreeTraderVessel, 'id' | 'hullType' | 'gridX' | 'gridY' | 'hopsCompleted'>,
  galaxyConfig: GalaxyConfig,
  npcFactions?: readonly NpcFaction[],
  sectors?: Readonly<Record<string, SectorData>>,
): { dir: HexDirection; nextQ: number; nextR: number } {
  const rng = new SeededRng(
    hashStringToSeed(
      `${globalSeed}::FT_EXIT::${trader.id}::${trader.gridX},${trader.gridY}::${trader.hopsCompleted}`,
    ),
  );
  const hullRating = BASE_HULL_HAZARD_RATING[trader.hullType];
  const candidates: Array<{ dir: HexDirection; q: number; r: number }> = [];

  for (const dir of ALL_HEX_DIRS) {
    const n = getHexNeighborInDirection(trader.gridX, trader.gridY, dir);
    const dist = hexDistance(START_GRID_X, START_GRID_Y, n.q, n.r);
    if (dist < FREE_TRADER_MIN_RING - 1 || dist > FREE_TRADER_MAX_RING + 3) {
      continue;
    }
    const sec =
      sectors?.[sectorKey(n.q, n.r)] ??
      generateSector(globalSeed, n.q, n.r, galaxyConfig);
    if (canShipEnterHazardClass(hullRating, sec.hazardClass)) {
      candidates.push({ dir, q: n.q, r: n.r });
    }
  }

  if (candidates.length > 0) {
    // Bias Free Traders to periodically route toward nearby NPC Enclave capitals as trade hubs
    if (npcFactions && npcFactions.length > 0 && rng.chance(0.55)) {
      let nearestCap: { q: number; r: number; dist: number } | null = null;
      for (const f of npcFactions) {
        const d = hexDistance(trader.gridX, trader.gridY, f.capitalQ, f.capitalR);
        if (d > 0 && d <= 5 && (!nearestCap || d < nearestCap.dist)) {
          nearestCap = { q: f.capitalQ, r: f.capitalR, dist: d };
        }
      }
      if (nearestCap) {
        let bestCand = candidates[0];
        let bestDist = hexDistance(bestCand.q, bestCand.r, nearestCap.q, nearestCap.r);
        for (const c of candidates) {
          const d = hexDistance(c.q, c.r, nearestCap.q, nearestCap.r);
          if (d < bestDist) {
            bestDist = d;
            bestCand = c;
          }
        }
        return { dir: bestCand.dir, nextQ: bestCand.q, nextR: bestCand.r };
      }
    }
    const picked = rng.pick(candidates);
    return { dir: picked.dir, nextQ: picked.q, nextR: picked.r };
  }

  // Fallback: pick any direction that keeps dist >= 3
  for (const dir of ALL_HEX_DIRS) {
    const n = getHexNeighborInDirection(trader.gridX, trader.gridY, dir);
    if (hexDistance(START_GRID_X, START_GRID_Y, n.q, n.r) >= 3) {
      return { dir, nextQ: n.q, nextR: n.r };
    }
  }
  const fallback = getHexNeighborInDirection(trader.gridX, trader.gridY, 'NE');
  return { dir: 'NE', nextQ: fallback.q, nextR: fallback.r };
}

/**
 * Deterministically initializes the rare frontier Free Trader roster for a galaxy.
 * Traders spawn in distant rings (hex distance 4–9) so they are rare, outer-frontier discoveries.
 */
export function createInitialFreeTraders(
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
): FreeTraderVessel[] {
  const traders: FreeTraderVessel[] = [];
  const usedCoords = new Set<string>();

  for (let i = 0; i < Math.min(FREE_TRADER_COUNT, TRADER_IDENTITIES.length); i++) {
    const identity = TRADER_IDENTITIES[i];
    const isDeepFrontier = identity.hullType === 'TITAN_HAULER';
    const hullRating = BASE_HULL_HAZARD_RATING[identity.hullType];
    const rng = new SeededRng(
      hashStringToSeed(`${globalSeed}::FT_SPAWN::${identity.id}`),
    );

    const minRing = isDeepFrontier ? 6 : FREE_TRADER_MIN_RING;
    const maxRing = isDeepFrontier ? FREE_TRADER_MAX_RING : 7;

    let spawnQ = START_GRID_X + minRing;
    let spawnR = START_GRID_Y;

    for (let attempt = 0; attempt < 40; attempt++) {
      const q = START_GRID_X + rng.int(-maxRing, maxRing);
      const r = START_GRID_Y + rng.int(-maxRing, maxRing);
      const dist = hexDistance(START_GRID_X, START_GRID_Y, q, r);
      const key = `${q},${r}`;
      if (dist < minRing || dist > maxRing || usedCoords.has(key)) continue;
      const sec = generateSector(globalSeed, q, r, galaxyConfig);
      if (!canShipEnterHazardClass(hullRating, sec.hazardClass)) continue;
      spawnQ = q;
      spawnR = r;
      usedCoords.add(key);
      break;
    }

    const loiter = pickLoiterCoords(globalSeed, identity.id, spawnQ, spawnR, 0);
    const { dir, nextQ, nextR } = pickNextExitDirection(
      globalSeed,
      {
        id: identity.id,
        hullType: identity.hullType,
        gridX: spawnQ,
        gridY: spawnR,
        hopsCompleted: 0,
      },
      galaxyConfig,
    );
    const manifest = generateTraderManifest(
      globalSeed,
      identity.id,
      0,
      isDeepFrontier,
    );

    traders.push({
      id: identity.id,
      callsign: identity.callsign,
      shipName: identity.shipName,
      captainName: identity.captainName,
      hullType: identity.hullType,
      accentColor: identity.accentColor,
      gridX: spawnQ,
      gridY: spawnR,
      x: loiter.x,
      y: loiter.y,
      vx: 0,
      vy: 0,
      angle: rng.range(0, Math.PI * 2),
      activity: 'LOITERING',
      targetX: loiter.x,
      targetY: loiter.y,
      loiterRemaining: rng.range(
        FREE_TRADER_LOITER_MIN_SECONDS,
        FREE_TRADER_LOITER_MAX_SECONDS,
      ),
      exitDirection: dir,
      destinationQ: nextQ,
      destinationR: nextR,
      hopsCompleted: 0,
      forSale: manifest.forSale,
      wantedItems: manifest.wantedItems,
    });
  }

  return traders;
}

export function sanitizeFreeTraders(
  raw: unknown,
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
): FreeTraderVessel[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createInitialFreeTraders(globalSeed, galaxyConfig);
  }
  const valid: FreeTraderVessel[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<FreeTraderVessel>;
    if (
      typeof t.id !== 'string' ||
      typeof t.callsign !== 'string' ||
      typeof t.gridX !== 'number' ||
      typeof t.gridY !== 'number' ||
      !Array.isArray(t.forSale) ||
      !Array.isArray(t.wantedItems)
    ) {
      continue;
    }
    valid.push({
      id: t.id,
      callsign: t.callsign,
      shipName: typeof t.shipName === 'string' ? t.shipName : t.callsign,
      captainName:
        typeof t.captainName === 'string' ? t.captainName : 'Independent Captain',
      hullType: t.hullType === 'TITAN_HAULER' ? 'TITAN_HAULER' : 'ATLAS_FREIGHTER',
      accentColor: typeof t.accentColor === 'string' ? t.accentColor : '#F59E0B',
      gridX: Math.round(t.gridX),
      gridY: Math.round(t.gridY),
      x: Number.isFinite(t.x) ? (t.x as number) : 0,
      y: Number.isFinite(t.y) ? (t.y as number) : 0,
      vx: Number.isFinite(t.vx) ? (t.vx as number) : 0,
      vy: Number.isFinite(t.vy) ? (t.vy as number) : 0,
      angle: Number.isFinite(t.angle) ? (t.angle as number) : 0,
      activity: t.activity === 'TRANSITING' ? 'TRANSITING' : 'LOITERING',
      targetX: Number.isFinite(t.targetX) ? (t.targetX as number) : 0,
      targetY: Number.isFinite(t.targetY) ? (t.targetY as number) : 0,
      loiterRemaining: Number.isFinite(t.loiterRemaining)
        ? Math.max(0, t.loiterRemaining as number)
        : 90,
      exitDirection: ALL_HEX_DIRS.includes(t.exitDirection as HexDirection)
        ? (t.exitDirection as HexDirection)
        : 'NE',
      destinationQ: Number.isFinite(t.destinationQ)
        ? Math.round(t.destinationQ as number)
        : Math.round(t.gridX),
      destinationR: Number.isFinite(t.destinationR)
        ? Math.round(t.destinationR as number)
        : Math.round(t.gridY),
      hopsCompleted: Number.isFinite(t.hopsCompleted)
        ? Math.max(0, Math.round(t.hopsCompleted as number))
        : 0,
      forSale: t.forSale.filter(
        (s): s is FreeTraderStockItem =>
          Boolean(s) &&
          typeof s.itemId === 'string' &&
          typeof s.quantity === 'number' &&
          s.quantity > 0 &&
          typeof s.unitPrice === 'number' &&
          s.unitPrice > 0,
      ),
      wantedItems: t.wantedItems.filter(
        (w): w is FreeTraderWantedItem =>
          Boolean(w) &&
          typeof w.itemId === 'string' &&
          typeof w.premiumMultiplier === 'number' &&
          w.premiumMultiplier > 0,
      ),
    });
  }
  return valid.length > 0
    ? valid
    : createInitialFreeTraders(globalSeed, galaxyConfig);
}

export interface TickFreeTradersContext {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  playerGridX: number;
  playerGridY: number;
  playerX: number;
  playerY: number;
  npcFactions?: readonly NpcFaction[];
  sectors?: Readonly<Record<string, SectorData>>;
}

/**
 * Advances all roaming Free Traders across the galaxy (both off-screen and in-sector).
 * Traders hold position when the player is within hail range so they never flee mid-trade.
 */
export function tickFreeTraders(
  traders: FreeTraderVessel[],
  ctx: TickFreeTradersContext,
  dt: number,
): FreeTraderVessel[] {
  if (traders.length === 0 || dt <= 0) return traders;

  return traders.map((trader) => {
    const sameSector =
      trader.gridX === ctx.playerGridX && trader.gridY === ctx.playerGridY;
    const distToPlayer = sameSector
      ? Math.hypot(trader.x - ctx.playerX, trader.y - ctx.playerY)
      : Infinity;
    const heldByPlayer = sameSector && distToPlayer <= FREE_TRADER_HAIL_RANGE;

    if (heldByPlayer) {
      // Hold station smoothly while player is within hail range
      const damp = Math.exp(-3.2 * dt);
      return {
        ...trader,
        vx: trader.vx * damp,
        vy: trader.vy * damp,
        x: trader.x + trader.vx * dt,
        y: trader.y + trader.vy * dt,
      };
    }

    if (trader.activity === 'LOITERING') {
      const nextRemaining = trader.loiterRemaining - dt;
      const damp = Math.exp(-2.5 * dt);
      const vx = trader.vx * damp;
      const vy = trader.vy * damp;
      const x = trader.x + vx * dt;
      const y = trader.y + vy * dt;

      if (nextRemaining > 0) {
        return {
          ...trader,
          x,
          y,
          vx,
          vy,
          loiterRemaining: nextRemaining,
        };
      }

      // Departing for next sector along exitDirection
      const edgeTarget = getEdgeTargetCoords(trader.exitDirection);
      return {
        ...trader,
        x,
        y,
        vx,
        vy,
        activity: 'TRANSITING',
        targetX: edgeTarget.x,
        targetY: edgeTarget.y,
        loiterRemaining: 0,
      };
    }

    // TRANSITING toward targetX/targetY (either exit edge or new loiter point)
    const dx = trader.targetX - trader.x;
    const dy = trader.targetY - trader.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= 160) {
      // Check if we arrived at the sector exit edge -> warp to next sector!
      const isAtExitEdge = Math.hypot(trader.targetX, trader.targetY) > SECTOR_HEX_APOTHEM * 0.78;
      if (isAtExitEdge) {
        const nextCoord = getHexNeighborInDirection(
          trader.gridX,
          trader.gridY,
          trader.exitDirection,
        );
        const wrapped = wrapPositionAcrossHexEdge(
          trader.x,
          trader.y,
          trader.exitDirection,
          SECTOR_HEX_RADIUS,
          HEX_WARP_INSET * 1.5,
        );
        const nextHops = trader.hopsCompleted + 1;
        const loiterTarget = pickLoiterCoords(
          ctx.globalSeed,
          trader.id,
          nextCoord.q,
          nextCoord.r,
          nextHops,
        );
        const nextExit = pickNextExitDirection(
          ctx.globalSeed,
          {
            id: trader.id,
            hullType: trader.hullType,
            gridX: nextCoord.q,
            gridY: nextCoord.r,
            hopsCompleted: nextHops,
          },
          ctx.galaxyConfig,
          ctx.npcFactions,
          ctx.sectors,
        );
        const isDeep = trader.hullType === 'TITAN_HAULER';
        const refreshed = generateTraderManifest(
          ctx.globalSeed,
          trader.id,
          nextHops,
          isDeep,
        );
        const rng = new SeededRng(
          hashStringToSeed(`${ctx.globalSeed}::FT_DUR::${trader.id}::${nextHops}`),
        );

        return {
          ...trader,
          gridX: nextCoord.q,
          gridY: nextCoord.r,
          x: wrapped.x,
          y: wrapped.y,
          vx: 0,
          vy: 0,
          activity: 'TRANSITING',
          targetX: loiterTarget.x,
          targetY: loiterTarget.y,
          loiterRemaining: rng.range(
            FREE_TRADER_LOITER_MIN_SECONDS,
            FREE_TRADER_LOITER_MAX_SECONDS,
          ),
          exitDirection: nextExit.dir,
          destinationQ: nextExit.nextQ,
          destinationR: nextExit.nextR,
          hopsCompleted: nextHops,
          forSale: refreshed.forSale,
          wantedItems: refreshed.wantedItems,
        };
      }

      // Arrived at in-sector loiter point
      return {
        ...trader,
        activity: 'LOITERING',
        vx: trader.vx * 0.5,
        vy: trader.vy * 0.5,
      };
    }

    const dirX = dx / dist;
    const dirY = dy / dist;
    const desiredVx = dirX * FREE_TRADER_TRANSIT_SPEED;
    const desiredVy = dirY * FREE_TRADER_TRANSIT_SPEED;
    const blend = Math.min(1, dt * 2.4);
    const vx = trader.vx + (desiredVx - trader.vx) * blend;
    const vy = trader.vy + (desiredVy - trader.vy) * blend;
    const angle = Math.atan2(vy, vx);

    return {
      ...trader,
      x: trader.x + vx * dt,
      y: trader.y + vy * dt,
      vx,
      vy,
      angle,
    };
  });
}

export function getFreeTradersInSector(
  traders: readonly FreeTraderVessel[],
  gridX: number,
  gridY: number,
): FreeTraderVessel[] {
  return traders.filter((t) => t.gridX === gridX && t.gridY === gridY);
}

export function getNearestHailableFreeTrader(
  state: Pick<
    UniverseState,
    'freeTraders' | 'currentGridX' | 'currentGridY' | 'ship'
  >,
): { trader: FreeTraderVessel; distance: number } | null {
  if (state.ship.isDocked || state.ship.isDestroyed) return null;
  let best: { trader: FreeTraderVessel; distance: number } | null = null;
  for (const trader of state.freeTraders) {
    if (
      trader.gridX !== state.currentGridX ||
      trader.gridY !== state.currentGridY
    ) {
      continue;
    }
    const dist = Math.hypot(
      trader.x - state.ship.x,
      trader.y - state.ship.y,
    );
    if (dist <= FREE_TRADER_HAIL_RANGE && (!best || dist < best.distance)) {
      best = { trader, distance: dist };
    }
  }
  return best;
}

export function buyFromFreeTrader(
  state: UniverseState,
  traderId: string,
  itemId: string,
  quantity = 1,
): { nextState: UniverseState; result: FreeTraderTradeResult } {
  const qty = Math.max(1, Math.floor(quantity));
  const traderIndex = state.freeTraders.findIndex((t) => t.id === traderId);
  if (traderIndex < 0) {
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

  const trader = state.freeTraders[traderIndex];
  const dist =
    trader.gridX === state.currentGridX && trader.gridY === state.currentGridY
      ? Math.hypot(trader.x - state.ship.x, trader.y - state.ship.y)
      : Infinity;

  if (dist > FREE_TRADER_HAIL_RANGE) {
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

  const stockItem = trader.forSale.find((s) => s.itemId === itemId);
  if (!stockItem || stockItem.quantity < qty) {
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

  const totalCost = stockItem.unitPrice * qty;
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
  const freeCapacity = getShipFreeCapacityForItem(
    activeShip.cargo,
    cargoSlots,
    itemId,
  );
  if (freeCapacity < qty) {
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

  const nextHangarShips = state.hangarShips.map((ship) =>
    ship.id === activeShip.id ? { ...ship, cargo: nextCargo } : ship,
  );

  const nextForSale = trader.forSale
    .map((s) =>
      s.itemId === itemId ? { ...s, quantity: s.quantity - qty } : s,
    )
    .filter((s) => s.quantity > 0);

  const nextFreeTraders = state.freeTraders.map((t, idx) =>
    idx === traderIndex ? { ...t, forSale: nextForSale } : t,
  );

  return {
    nextState: {
      ...state,
      credits: state.credits - totalCost,
      hangarShips: nextHangarShips,
      freeTraders: nextFreeTraders,
    },
    result: {
      success: true,
      creditsDelta: -totalCost,
      itemId,
      quantity: qty,
    },
  };
}

export function sellToFreeTrader(
  state: UniverseState,
  traderId: string,
  itemId: string,
  quantity = 1,
): { nextState: UniverseState; result: FreeTraderTradeResult } {
  const qty = Math.max(1, Math.floor(quantity));
  const trader = state.freeTraders.find((t) => t.id === traderId);
  if (!trader) {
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

  const dist =
    trader.gridX === state.currentGridX && trader.gridY === state.currentGridY
      ? Math.hypot(trader.x - state.ship.x, trader.y - state.ship.y)
      : Infinity;

  if (dist > FREE_TRADER_HAIL_RANGE) {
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
  const ownedTotal = activeShip.cargo.reduce(
    (sum, slot) => (slot.itemId === itemId ? sum + slot.quantity : sum),
    0,
  );
  if (ownedTotal < qty) {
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

  // Deduct qty from active ship cargo slots
  let remaining = qty;
  const nextCargo: CargoSlotStack[] = [];
  for (const slot of activeShip.cargo) {
    if (slot.itemId === itemId && remaining > 0) {
      const take = Math.min(slot.quantity, remaining);
      remaining -= take;
      const left = slot.quantity - take;
      if (left > 0) {
        nextCargo.push({ ...slot, quantity: left });
      }
    } else {
      nextCargo.push(slot);
    }
  }

  const { unitPrice } = getTraderSellPriceForItem(trader, itemId);
  const payout = unitPrice * qty;

  const nextHangarShips = state.hangarShips.map((ship) =>
    ship.id === activeShip.id ? { ...ship, cargo: nextCargo } : ship,
  );

  return {
    nextState: {
      ...state,
      credits: state.credits + payout,
      hangarShips: nextHangarShips,
    },
    result: {
      success: true,
      creditsDelta: payout,
      itemId,
      quantity: qty,
    },
  };
}
