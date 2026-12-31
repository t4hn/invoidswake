import {
  OwnedShip,
  RefinedMaterialId,
  ResourceId,
  ShipHullType,
  ShipyardCompletedEvent,
  ShipyardJob,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import {
  createOwnedShipFromHull,
  getDefaultShipIdForHull,
  getShipSpec,
  isValidShipHullType,
} from './ships';
import { getStationModifiers } from './stationModifiers';

export type ShipyardBlueprintTier = 'EARLY' | 'MID' | 'LATE';

export interface ShipBlueprintCostItem {
  itemId: RefinedMaterialId | ResourceId;
  quantity: number;
}

export interface ShipBlueprintSpec {
  hullType: ShipHullType;
  tier: ShipyardBlueprintTier;
  tierLabel: string;
  /** Drydock assembly time in seconds. */
  buildDurationSeconds: number;
  costs: readonly ShipBlueprintCostItem[];
  summary: string;
  /** Highlighted hull trait badge shown on blueprint cards (optional). */
  traitBadge?: string;
}

export interface QueueShipConstructionResult {
  nextState: UniverseState;
  queued: boolean;
  hullType: ShipHullType;
  totalDurationSeconds: number;
}

export interface CancelShipyardJobResult {
  nextState: UniverseState;
  cancelled: boolean;
  hullType: ShipHullType | null;
}

export interface TickShipyardJobsResult {
  nextJobs: ShipyardJob[];
  nextHangarShips: OwnedShip[];
  nextEventCounter: number;
  completedCount: number;
  completedShips: OwnedShip[];
  lastCompletedEvent: ShipyardCompletedEvent | null;
}

/**
 * Craftable ship blueprints displayed in the Outpost Shipyard Drydock.
 * Ordered cleanly from Early-tier starter hulls -> Mid-tier specialist hulls -> Late-tier deep explorers.
 * (Owned starter vessels display as Owned in the drydock; Valkyrie Heavy Cruiser is the toggleable Admin/Test hull.)
 */
export const SHIPYARD_BLUEPRINTS: readonly ShipBlueprintSpec[] = [
  {
    hullType: 'HELIOS_SURVEYOR',
    tier: 'EARLY',
    tierLabel: 'Tier I · Balanced Explorer',
    buildDurationSeconds: 28,
    costs: [
      { itemId: 'structural_plating', quantity: 8 },
      { itemId: 'conduit_coil', quantity: 4 },
      { itemId: 'cryo_coolant', quantity: 3 },
    ],
    summary:
      'Versatile twin-nacelle survey frame with dependable thrust, smooth Cruise cadence, and strong sensors.',
    traitBadge: 'Balanced All-Rounder',
  },
  {
    hullType: 'VANGUARD_DART',
    tier: 'EARLY',
    tierLabel: 'Tier I · Agile Recon',
    buildDurationSeconds: 25,
    costs: [
      { itemId: 'structural_plating', quantity: 6 },
      { itemId: 'conduit_coil', quantity: 4 },
      { itemId: 'cryo_coolant', quantity: 3 },
    ],
    summary:
      'Rapid-response planetary scout built for tight asteroid weaving, swift braking, and nimble recon.',
    traitBadge: 'Top Maneuverability',
  },
  {
    hullType: 'COURIER_FREIGHTER',
    tier: 'EARLY',
    tierLabel: 'Tier I · Light Freighter',
    buildDurationSeconds: 30,
    costs: [
      { itemId: 'structural_plating', quantity: 8 },
      { itemId: 'conduit_coil', quantity: 4 },
      { itemId: 'cryo_coolant', quantity: 3 },
    ],
    summary:
      'Compact twin-bay cargo runner built to open early frontier trade lanes with 10 cargo slots and a defensive turret.',
    traitBadge: '10 Cargo Slots',
  },
  {
    hullType: 'VESTA_MINER',
    tier: 'EARLY',
    tierLabel: 'Tier I · Light Miner',
    buildDurationSeconds: 30,
    costs: [
      { itemId: 'structural_plating', quantity: 8 },
      { itemId: 'conduit_coil', quantity: 4 },
      { itemId: 'cryo_coolant', quantity: 3 },
    ],
    summary:
      'Compact industrial asteroid miner with dual ore pods, 8 cargo slots, +15% mining speed, and +10% beam reach.',
    traitBadge: '+15% Mining · +10% Reach',
  },
  {
    hullType: 'MAGPIE_SKIFF',
    tier: 'EARLY',
    tierLabel: 'Tier I · Salvage Skiff',
    buildDurationSeconds: 26,
    costs: [
      { itemId: 'structural_plating', quantity: 7 },
      { itemId: 'conduit_coil', quantity: 4 },
      { itemId: 'cryo_coolant', quantity: 3 },
    ],
    summary:
      'Nimble articulated grapple-skiff with extended sensors, 7 cargo slots, and faster salvage/scoop recovery.',
    traitBadge: '+10% Extraction · 1.12× Radar',
  },
  {
    hullType: 'ATLAS_FREIGHTER',
    tier: 'MID',
    tierLabel: 'Tier II · Heavy Hauler',
    buildDurationSeconds: 45,
    costs: [
      { itemId: 'structural_plating', quantity: 10 },
      { itemId: 'reinforced_alloy', quantity: 8 },
      { itemId: 'conduit_coil', quantity: 5 },
      { itemId: 'cryo_coolant', quantity: 4 },
      { itemId: 'flux_cell', quantity: 2 },
    ],
    summary:
      'Armored twin-boom industrial barge engineered to tank hazards, mine faster, and haul massive 16-slot ore loads.',
    traitBadge: '16 Cargo Slots · +15% Mining Speed',
  },
  {
    hullType: 'CERES_PROSPECTOR',
    tier: 'MID',
    tierLabel: 'Tier II · Extraction Rig',
    buildDurationSeconds: 52,
    costs: [
      { itemId: 'structural_plating', quantity: 12 },
      { itemId: 'reinforced_alloy', quantity: 8 },
      { itemId: 'conduit_coil', quantity: 6 },
      { itemId: 'cryo_coolant', quantity: 4 },
      { itemId: 'flux_cell', quantity: 3 },
    ],
    summary:
      'Dedicated deep-space mining & salvage rig with articulated forward mandibles, 14 cargo slots, and industry-leading extraction speed and beam reach.',
    traitBadge: '+30% Mining Speed · +25% Beam Range',
  },
  {
    hullType: 'MERIDIAN_CORVETTE',
    tier: 'MID',
    tierLabel: 'Tier II · Multi-Crew Corvette',
    buildDurationSeconds: 50,
    costs: [
      { itemId: 'structural_plating', quantity: 10 },
      { itemId: 'reinforced_alloy', quantity: 8 },
      { itemId: 'avionics_core', quantity: 4 },
      { itemId: 'cryo_coolant', quantity: 5 },
      { itemId: 'flux_cell', quantity: 3 },
    ],
    summary:
      'Larger multi-crew expedition corvette with an armored command bridge, crew habitat deck, 12 cargo slots, and extended mining & sensor reach.',
    traitBadge: '1.32× Sensors · +12% Beam Range',
  },
  {
    hullType: 'AEGIS_CARTOGRAPHER',
    tier: 'LATE',
    tierLabel: 'Tier III · Deep Explorer',
    buildDurationSeconds: 60,
    costs: [
      { itemId: 'reinforced_alloy', quantity: 8 },
      { itemId: 'avionics_core', quantity: 6 },
      { itemId: 'flux_cell', quantity: 4 },
      { itemId: 'bio_catalyst', quantity: 2 },
      { itemId: 'quantum_matrix', quantity: 2 },
    ],
    summary:
      'Long-range multi-wing survey flagship built for fast 14,000 u hex crossings and sweeping deep-space anomalies.',
    traitBadge: '1.45× Sensor & Radar Reach',
  },
  {
    hullType: 'TITAN_HAULER',
    tier: 'LATE',
    tierLabel: 'Tier III · Super-Heavy Freighter',
    buildDurationSeconds: 75,
    costs: [
      { itemId: 'structural_plating', quantity: 16 },
      { itemId: 'reinforced_alloy', quantity: 14 },
      { itemId: 'avionics_core', quantity: 5 },
      { itemId: 'flux_cell', quantity: 5 },
      { itemId: 'quantum_matrix', quantity: 2 },
    ],
    summary:
      'Massive elongated multi-crew bulk freighter with a 10-container twin spine, aft bridge tower, 24 cargo slots, and peak strip-mining throughput.',
    traitBadge: '24 Cargo Slots · +25% Mining Speed',
  },
  {
    hullType: 'SOLARIS_FRIGATE',
    tier: 'LATE',
    tierLabel: 'Tier III · Strike Frigate',
    buildDurationSeconds: 70,
    costs: [
      { itemId: 'structural_plating', quantity: 14 },
      { itemId: 'reinforced_alloy', quantity: 14 },
      { itemId: 'conduit_coil', quantity: 8 },
      { itemId: 'avionics_core', quantity: 6 },
      { itemId: 'flux_cell', quantity: 6 },
      { itemId: 'quantum_matrix', quantity: 3 },
    ],
    summary:
      'Armored twin-sponson strike frigate engineered for frontier combat superiority, heavy gimbaled strike cannons, and rapid shield recovery.',
    traitBadge: 'Heavy Firepower · 480 Shields',
  },
  {
    hullType: 'VANGUARD_ESCORT',
    tier: 'LATE',
    tierLabel: 'Tier III · Vanguard-Class Escort Cruiser',
    buildDurationSeconds: 90,
    costs: [
      { itemId: 'structural_plating', quantity: 20 },
      { itemId: 'reinforced_alloy', quantity: 18 },
      { itemId: 'conduit_coil', quantity: 12 },
      { itemId: 'avionics_core', quantity: 10 },
      { itemId: 'cryo_coolant', quantity: 8 },
      { itemId: 'flux_cell', quantity: 8 },
      { itemId: 'quantum_matrix', quantity: 5 },
    ],
    summary:
      'Armored Vanguard-class escort cruiser mounting a dorsal long-range radar dish, quad cyan drive pods, 620-point Class III shields, and a 360° heavy escort turret battery.',
    traitBadge: '360° Escort Turrets · 620 Shields',
  },
  {
    hullType: 'VIPER_INTERCEPTOR',
    tier: 'LATE',
    tierLabel: 'Tier III · Viper-Class Interceptor',
    buildDurationSeconds: 110,
    costs: [
      { itemId: 'structural_plating', quantity: 22 },
      { itemId: 'reinforced_alloy', quantity: 24 },
      { itemId: 'conduit_coil', quantity: 16 },
      { itemId: 'avionics_core', quantity: 12 },
      { itemId: 'cryo_coolant', quantity: 12 },
      { itemId: 'flux_cell', quantity: 12 },
      { itemId: 'bio_catalyst', quantity: 6 },
      { itemId: 'quantum_matrix', quantity: 8 },
    ],
    summary:
      'Expensive crescent-winged obsidian Viper-class interceptor combining razor-sharp agility, 2,350 u/s Cruise drive, deep Class III shielding, and twin heavy plasma lances.',
    traitBadge: '2,350 u/s Cruise · Twin Plasma Lances',
  },
  {
    hullType: 'SHADE_INTERCEPTOR',
    tier: 'LATE',
    tierLabel: 'Tier IV · Black Ops Interceptor',
    buildDurationSeconds: 140,
    costs: [
      { itemId: 'structural_plating', quantity: 30 },
      { itemId: 'reinforced_alloy', quantity: 30 },
      { itemId: 'conduit_coil', quantity: 22 },
      { itemId: 'avionics_core', quantity: 18 },
      { itemId: 'cryo_coolant', quantity: 16 },
      { itemId: 'flux_cell', quantity: 16 },
      { itemId: 'bio_catalyst', quantity: 10 },
      { itemId: 'quantum_matrix', quantity: 12 },
    ],
    summary:
      'Classified Shade-class stealth black-ops interceptor with faceted matte-obsidian armor, triple emerald drive cores, 1.6× deep recon sensors, 2,650 u/s Cruise, and twin phase lances.',
    traitBadge: 'Black Ops · 2,650 u/s · 1.6× Recon',
  },
  {
    hullType: 'HEAVY_CRUISER',
    tier: 'LATE',
    tierLabel: 'Tier IV · Endgame Flagship',
    buildDurationSeconds: 180,
    costs: [
      { itemId: 'structural_plating', quantity: 45 },
      { itemId: 'reinforced_alloy', quantity: 40 },
      { itemId: 'conduit_coil', quantity: 30 },
      { itemId: 'avionics_core', quantity: 24 },
      { itemId: 'cryo_coolant', quantity: 24 },
      { itemId: 'flux_cell', quantity: 22 },
      { itemId: 'bio_catalyst', quantity: 14 },
      { itemId: 'quantum_matrix', quantity: 16 },
    ],
    summary:
      'Apex obsidian-armored heavy cruiser with 2,500 Hull/Shield reserves, 3,200 u/s Cruise drive, triple heavy plasma array, and 24 cargo slots.',
    traitBadge: 'Apex Flagship · 2,500 Hull & Shields',
  },
];

const BLUEPRINT_BY_HULL: Readonly<
  Partial<Record<ShipHullType, ShipBlueprintSpec>>
> = Object.fromEntries(SHIPYARD_BLUEPRINTS.map((bp) => [bp.hullType, bp]));

export function getShipBlueprint(
  hullType: ShipHullType,
): ShipBlueprintSpec | null {
  return BLUEPRINT_BY_HULL[hullType] ?? null;
}

export function isHullOwned(
  hangarShips: readonly OwnedShip[],
  hullType: ShipHullType,
): boolean {
  return hangarShips.some((ship) => ship.hullType === hullType);
}

export function isHullUnderConstruction(
  shipyardJobs: readonly ShipyardJob[],
  hullType: ShipHullType,
): boolean {
  return shipyardJobs.some((job) => job.hullType === hullType);
}

export function getShipyardJobRemainingSeconds(job: ShipyardJob): number {
  return Math.max(0, job.totalDurationSeconds - job.elapsedSeconds);
}

export function canAffordShipBlueprint(
  state: UniverseState,
  hullType: ShipHullType,
): boolean {
  const blueprint = getShipBlueprint(hullType);
  if (!blueprint) return false;
  return blueprint.costs.every(
    (cost) => getAvailableStationItemCount(state, cost.itemId) >= cost.quantity,
  );
}

export function canQueueShipConstruction(
  state: UniverseState,
  hullType: ShipHullType,
): boolean {
  if (!state.ship.isDocked) return false;
  const mods = getStationModifiers(state);
  if (!mods.shipyardUnlocked) return false;
  if (state.shipyardJobs.length >= mods.maxConcurrentShipyardJobs) return false;
  const blueprint = getShipBlueprint(hullType);
  if (!blueprint) return false;
  if (isHullOwned(state.hangarShips, hullType)) return false;
  if (isHullUnderConstruction(state.shipyardJobs, hullType)) return false;
  return canAffordShipBlueprint(state, hullType);
}

export function countBuildableShipBlueprints(state: UniverseState): number {
  if (!state.ship.isDocked) return 0;
  let count = 0;
  for (const bp of SHIPYARD_BLUEPRINTS) {
    if (canQueueShipConstruction(state, bp.hullType)) {
      count += 1;
    }
  }
  return count;
}

export function sanitizeShipyardJobs(
  raw: unknown,
  ownedHangarShips: readonly OwnedShip[] = [],
): ShipyardJob[] {
  if (!Array.isArray(raw)) return [];
  const out: ShipyardJob[] = [];
  const seenIds = new Set<string>();
  const seenHulls = new Set<ShipHullType>(
    ownedHangarShips.map((ship) => ship.hullType),
  );

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    if (!isValidShipHullType(rec.hullType)) continue;
    if (seenHulls.has(rec.hullType)) continue;
    const blueprint = getShipBlueprint(rec.hullType);
    if (!blueprint) continue;

    const totalDurationSeconds = blueprint.buildDurationSeconds;
    const elapsedSeconds =
      typeof rec.elapsedSeconds === 'number' &&
      Number.isFinite(rec.elapsedSeconds)
        ? Math.max(0, Math.min(totalDurationSeconds, rec.elapsedSeconds))
        : 0;
    if (elapsedSeconds >= totalDurationSeconds) continue;

    const rawId =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim().slice(0, 64)
        : `shipyard-${rec.hullType.toLowerCase()}-${out.length + 1}`;
    if (seenIds.has(rawId)) continue;

    seenIds.add(rawId);
    seenHulls.add(rec.hullType);
    out.push({
      id: rawId,
      hullType: rec.hullType,
      totalDurationSeconds,
      elapsedSeconds,
    });
    if (out.length >= SHIPYARD_BLUEPRINTS.length) break;
  }

  return out;
}

/**
 * Starts timed drydock assembly for a craftable hull while docked at the Home Outpost.
 * Deducts required refined materials from Outpost Warehouse first, spilling into active ship cargo.
 * Enforces 1 vessel per hull class (blocks if already owned or already building).
 */
export function queueShipConstruction(
  state: UniverseState,
  hullType: ShipHullType,
): QueueShipConstructionResult {
  const blueprint = getShipBlueprint(hullType);
  if (!blueprint || !canQueueShipConstruction(state, hullType)) {
    return {
      nextState: state,
      queued: false,
      hullType,
      totalDurationSeconds: 0,
    };
  }

  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    blueprint.costs,
  );
  const nextEventCounter = state.eventCounter + 1;
  const newJob: ShipyardJob = {
    id: `shipyard-${hullType.toLowerCase()}-${nextEventCounter}`,
    hullType,
    totalDurationSeconds: blueprint.buildDurationSeconds,
    elapsedSeconds: 0,
  };

  return {
    nextState: {
      ...state,
      eventCounter: nextEventCounter,
      hangarShips: nextHangarShips,
      outpostWarehouse: nextWarehouse,
      shipyardJobs: [...state.shipyardJobs, newJob],
    },
    queued: true,
    hullType,
    totalDurationSeconds: blueprint.buildDurationSeconds,
  };
}

/**
 * Cancels an active Shipyard construction job and refunds 100% of its blueprint materials
 * back into the Outpost Warehouse.
 */
export function cancelShipyardJob(
  state: UniverseState,
  jobId: string,
): CancelShipyardJobResult {
  const idx = state.shipyardJobs.findIndex((job) => job.id === jobId);
  if (idx < 0) {
    return {
      nextState: state,
      cancelled: false,
      hullType: null,
    };
  }

  const job = state.shipyardJobs[idx];
  const blueprint = getShipBlueprint(job.hullType);
  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };

  if (blueprint) {
    for (const cost of blueprint.costs) {
      nextWarehouse[cost.itemId] = Math.min(
        9999999,
        (nextWarehouse[cost.itemId] ?? 0) + cost.quantity,
      );
    }
  }

  const nextJobs = state.shipyardJobs.filter((j) => j.id !== jobId);

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      shipyardJobs: nextJobs,
    },
    cancelled: true,
    hullType: job.hullType,
  };
}

/**
 * Advances all active timed Shipyard drydock construction jobs by `dt` seconds.
 * When a hull finishes assembling, berths the brand-new OwnedShip in `hangarShips`.
 */
export function tickShipyardJobs(
  jobs: readonly ShipyardJob[],
  hangarShips: readonly OwnedShip[],
  eventCounter: number,
  dt: number,
  speedMultiplier = 1.0,
): TickShipyardJobsResult {
  if (jobs.length === 0 || dt <= 0) {
    return {
      nextJobs: jobs as ShipyardJob[],
      nextHangarShips: hangarShips as OwnedShip[],
      nextEventCounter: eventCounter,
      completedCount: 0,
      completedShips: [],
      lastCompletedEvent: null,
    };
  }

  const effectiveSpeed = Math.max(0.1, speedMultiplier);
  let nextHangarShips: OwnedShip[] | null = null;
  const nextJobs: ShipyardJob[] = [];
  let nextEventCounter = eventCounter;
  const completedShips: OwnedShip[] = [];
  let lastCompletedEvent: ShipyardCompletedEvent | null = null;

  for (const job of jobs) {
    const duration = Math.max(1, job.totalDurationSeconds);
    const nextElapsed = job.elapsedSeconds + dt * effectiveSpeed;

    if (nextElapsed >= duration) {
      const currentHangar = nextHangarShips ?? hangarShips;
      if (!isHullOwned(currentHangar, job.hullType)) {
        if (!nextHangarShips) {
          nextHangarShips = [...hangarShips];
        }
        const defaultId = getDefaultShipIdForHull(job.hullType);
        const idTaken = nextHangarShips.some((s) => s.id === defaultId);
        const shipId = idTaken
          ? `${defaultId}-${nextEventCounter + 1}`
          : defaultId;
        const newShip = createOwnedShipFromHull(job.hullType, shipId);
        nextHangarShips.push(newShip);
        nextEventCounter += 1;
        completedShips.push(newShip);
        lastCompletedEvent = {
          id: nextEventCounter,
          shipId: newShip.id,
          hullType: newShip.hullType,
          shipName: newShip.customName || getShipSpec(newShip.hullType).modelName,
        };
      }
    } else {
      nextJobs.push({
        ...job,
        elapsedSeconds: nextElapsed,
      });
    }
  }

  return {
    nextJobs,
    nextHangarShips: nextHangarShips ?? (hangarShips as OwnedShip[]),
    nextEventCounter,
    completedCount: completedShips.length,
    completedShips,
    lastCompletedEvent,
  };
}
