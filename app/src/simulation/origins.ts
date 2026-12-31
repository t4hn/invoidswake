import type {
  DiscoveryState,
  GalaxyConfig,
  PlayerOriginId,
  SalvageLead,
  ShipHullType,
  StartingSectorTheme,
  WarehouseInventory,
} from '../types/universe';
import { hexDistance } from './hexMath';
import { findNearbySalvageLeadTarget } from './leads';
import { sectorKey } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';

/** Tier III & IV combat/black-ops hulls eligible for the Dark Core admin/testing loadout. */
export const DARK_CORE_TIER_3_4_HULLS: readonly ShipHullType[] = [
  'SOLARIS_FRIGATE',
  'VANGUARD_ESCORT',
  'VIPER_INTERCEPTOR',
  'SHADE_INTERCEPTOR',
  'HEAVY_CRUISER',
];

export interface OriginLoadoutSpec {
  id: PlayerOriginId;
  name: string;
  roleBadge: string;
  tagline: string;
  startingHull: ShipHullType;
  /** Optional pool to deterministically pick a random starting hull from at galaxy launch. */
  startingHullPool?: readonly ShipHullType[];
  /** Optional starting Commander level (default 1). */
  startingCommanderLevel?: number;
  /** Marks admin/testing loadouts so normal randomization skips them and the UI badges them. */
  isAdminTest?: boolean;
  startingCredits: number;
  warehouseBundle: Readonly<WarehouseInventory>;
  /** Hex discovery scan radius around starting sector (1 = default immediate neighbors). */
  initialScanRadius: 1 | 2;
  /** When true, deterministically decodes a nearby Salvage Lead at galaxy creation. */
  startsWithSalvageLead: boolean;
  /** Recommended starting sector theme synced automatically until the player overrides it. */
  recommendedStartingTheme: StartingSectorTheme;
  /** Short UI highlight chips shown on the Origin Picker card. */
  highlights: readonly string[];
}

export const ORIGIN_LOADOUT_CATALOG: readonly OriginLoadoutSpec[] = [
  {
    id: 'STARWAY_CHARTER',
    name: 'Starway Charter',
    roleBadge: 'Balanced · Survey',
    tagline:
      'Balanced survey expedition commissioned to chart unknown spiral arms from scratch.',
    startingHull: 'HELIOS_SURVEYOR',
    startingCredits: 0,
    warehouseBundle: {},
    initialScanRadius: 1,
    startsWithSalvageLead: false,
    recommendedStartingTheme: 'BALANCED',
    highlights: ['Helios Surveyor', 'Classic frontier start'],
  },
  {
    id: 'RECON_VANGUARD',
    name: 'Recon Vanguard',
    roleBadge: 'Agile · Recon',
    tagline:
      'Fast-moving forward scouts built for rapid sector sweeps, nimble belt flying, and early intel.',
    startingHull: 'VANGUARD_DART',
    startingCredits: 350,
    warehouseBundle: {
      cryo_coolant: 2,
      conduit_coil: 2,
    },
    initialScanRadius: 2,
    startsWithSalvageLead: false,
    recommendedStartingTheme: 'NEBULA_EDGE',
    highlights: ['Vanguard Dart', '+350 CR', '2-ring star chart'],
  },
  {
    id: 'BELT_SYNDICATE',
    name: 'Belt Syndicate',
    roleBadge: 'Light Mining · Ore',
    tagline:
      'Hardened asteroid miners and foundry crews carving out rich border seams with a light mining hull.',
    startingHull: 'VESTA_MINER',
    startingCredits: 150,
    warehouseBundle: {
      iron_ore: 24,
      copper_ore: 16,
      titanium_ore: 12,
      structural_plating: 4,
      reinforced_alloy: 2,
    },
    initialScanRadius: 1,
    startsWithSalvageLead: false,
    recommendedStartingTheme: 'FRONTIER_BELT',
    highlights: ['Vesta Miner', '+150 CR', 'Ore & alloy cache'],
  },
  {
    id: 'FREE_HAULERS',
    name: 'Free Haulers',
    roleBadge: 'Light Freight · Trade',
    tagline:
      'Independent cargo captains opening frontier trade lanes with a 10-slot light freighter and working capital.',
    startingHull: 'COURIER_FREIGHTER',
    startingCredits: 500,
    warehouseBundle: {
      structural_plating: 4,
      conduit_coil: 4,
      cryo_coolant: 3,
      water_ice: 15,
      helium: 10,
    },
    initialScanRadius: 1,
    startsWithSalvageLead: false,
    recommendedStartingTheme: 'BALANCED',
    highlights: ['Courier Freighter', '+500 CR', 'Trade supplies'],
  },
  {
    id: 'VOID_SALVAGERS',
    name: 'Void Salvagers',
    roleBadge: 'Salvage · Leads',
    tagline:
      'Resourceful wreck-divers launching in a grapple-skiff with a scrap stockpile and a fresh decoded wreckage lead.',
    startingHull: 'MAGPIE_SKIFF',
    startingCredits: 200,
    warehouseBundle: {
      hull_scrap: 12,
      damaged_avionics: 6,
      fused_power_core: 2,
    },
    initialScanRadius: 1,
    startsWithSalvageLead: true,
    recommendedStartingTheme: 'QUIET_VOID',
    highlights: ['Magpie Skiff', '+200 CR', 'Salvage cache + Lead'],
  },
  {
    id: 'DARK_CORE',
    name: 'Dark Core',
    roleBadge: 'Admin · Black Ops',
    tagline:
      'Admin/testing black-ops loadout deploying with a random Tier III–IV vessel and Commander Level 5.',
    startingHull: 'SHADE_INTERCEPTOR',
    startingHullPool: DARK_CORE_TIER_3_4_HULLS,
    startingCommanderLevel: 5,
    isAdminTest: true,
    startingCredits: 0,
    warehouseBundle: {},
    initialScanRadius: 1,
    startsWithSalvageLead: false,
    recommendedStartingTheme: 'BALANCED',
    highlights: ['Random Tier III–IV hull', 'Commander Lv 5', 'Warp unlocked'],
  },
];

const LOADOUT_BY_ID = new Map<PlayerOriginId, OriginLoadoutSpec>(
  ORIGIN_LOADOUT_CATALOG.map((spec) => [spec.id, spec]),
);

export function getOriginLoadoutSpec(
  originId?: PlayerOriginId,
): OriginLoadoutSpec {
  return (
    (originId ? LOADOUT_BY_ID.get(originId) : undefined) ??
    ORIGIN_LOADOUT_CATALOG[0]
  );
}

/**
 * Resolves the actual starting hull for an origin and galaxy seed.
 * Origins with `startingHullPool` deterministically select one hull from the pool.
 */
export function resolveOriginStartingHull(
  originId: PlayerOriginId | undefined,
  globalSeed: string,
): ShipHullType {
  const spec = getOriginLoadoutSpec(originId);
  if (spec.startingHullPool && spec.startingHullPool.length > 0) {
    const rng = new SeededRng(
      hashStringToSeed(`${globalSeed}::ORIGIN_HULL::${spec.id}`),
    );
    return rng.pick(spec.startingHullPool);
  }
  return spec.startingHull;
}

/**
 * Returns a fresh mutable copy of an origin's starter warehouse inventory.
 */
export function createOriginWarehouseInventory(
  originId?: PlayerOriginId,
): WarehouseInventory {
  const spec = getOriginLoadoutSpec(originId);
  const out: WarehouseInventory = {};
  for (const [itemId, qty] of Object.entries(spec.warehouseBundle)) {
    if (typeof qty === 'number' && qty > 0) {
      out[itemId] = Math.trunc(qty);
    }
  }
  return out;
}

/**
 * Marks additional unvisited sectors within `scanRadius` hex hops around `(centerQ, centerR)`
 * as `'SCANNED'` without mutating the input discovery map or downgrading `'VISITED'` hexes.
 */
export function applyOriginInitialScanRadius(
  discovery: Record<string, DiscoveryState>,
  centerQ: number,
  centerR: number,
  scanRadius: number,
): Record<string, DiscoveryState> {
  if (scanRadius <= 1) return discovery;
  const next: Record<string, DiscoveryState> = { ...discovery };
  for (let dq = -scanRadius; dq <= scanRadius; dq++) {
    for (let dr = -scanRadius; dr <= scanRadius; dr++) {
      const q = centerQ + dq;
      const r = centerR + dr;
      const dist = hexDistance(centerQ, centerR, q, r);
      if (dist <= 0 || dist > scanRadius) continue;
      const key = sectorKey(q, r);
      if (!next[key] || next[key] === 'UNEXPLORED') {
        next[key] = 'SCANNED';
      }
    }
  }
  return next;
}

/**
 * Deterministically decodes a starter Salvage Lead for salvage-focused origins.
 * Returns null if the galaxy modifiers yield no qualifying nearby target.
 */
export function createOriginStarterSalvageLead(params: {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  originId: PlayerOriginId;
  startQ: number;
  startR: number;
  discovery: Record<string, DiscoveryState>;
}): SalvageLead | null {
  const { globalSeed, galaxyConfig, originId, startQ, startR, discovery } =
    params;
  const spec = getOriginLoadoutSpec(originId);
  if (!spec.startsWithSalvageLead) return null;

  const target = findNearbySalvageLeadTarget({
    globalSeed,
    galaxyConfig,
    originQ: startQ,
    originR: startR,
    discovery,
    existingLeads: [],
    poiId: `origin-${originId.toLowerCase()}-starter`,
    poiKind: 'DERELICT_WRECK',
  });

  if (!target) return null;

  const bonusCredits =
    Math.round(
      (275 +
        target.hops * 65 +
        (target.kind === 'ANOMALY_SIGNAL'
          ? 150
          : target.kind === 'WRECK_FIELD'
            ? 100
            : 75)) /
        25,
    ) * 25;

  return {
    id: `lead-origin-${originId.toLowerCase()}-1`,
    kind: target.kind,
    title: target.title,
    sourcePoiId: `origin-${originId.toLowerCase()}-starter`,
    sourcePoiName: 'Charter Salvage Intercept',
    sourceSectorKey: sectorKey(startQ, startR),
    targetQ: target.q,
    targetR: target.r,
    targetSectorKey: target.sector.key,
    targetSectorName: target.sector.name,
    signalDetail: target.signalDetail,
    bonusCredits,
    discoveredAt: 0,
    resolved: false,
  };
}
