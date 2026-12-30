import type {
  ColonyBiomeRole,
  ColonySupplyShuttle,
  ColonyTier,
  HydroponicsCropId,
  HydroponicsQualityTier,
  PlanetCategory,
  PlanetData,
  RefinedMaterialId,
  ResourceId,
  SectorData,
  ShipHullType,
  ShipLiveryId,
  UniverseState,
  Vec2,
  WarehouseInventory,
} from '../types/universe';
import {
  getHydroponicsItemId,
  HYDROPONICS_CROP_MAP,
  HYDROPONICS_CROPS,
} from './hydroponics';
import { getActiveOwnedShip } from './ships';
import { normalizeAngleDiff } from './mining';
import { getPlanetPosition, sectorKey } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { awardProgressionXp } from './progression';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getStationDeckLevel } from './stationModifiers';
import {
  getResolvedOutpostPosition,
  isSectorClaimed,
  resolveActiveSectorOutpost,
} from './territory';

export const HABITABLE_PLANET_CATEGORIES: ReadonlySet<PlanetCategory> = new Set([
  'TERRAN',
  'ARCHIPELAGO',
  'VERDANT',
  'BIOLUMINESCENT',
  'OCEANIC',
  'SAVANNA',
  'BOG',
]);

export function isHabitablePlanetCategory(category: PlanetCategory): boolean {
  return HABITABLE_PLANET_CATEGORIES.has(category);
}

export function getColonyKey(q: number, r: number, planetId: string): string {
  return `${sectorKey(q, r)}:${planetId}`;
}

/** Founding timegate (seconds) before a newly established Tier I colony becomes operational. */
export const COLONY_FOUNDING_DURATION_SECONDS = 75;

export function isColonyEstablishing(
  colony: Pick<
    import('../types/station').PlanetaryColony,
    'foundingRemainingSeconds'
  >,
): boolean {
  return (colony.foundingRemainingSeconds ?? 0) > 0;
}

export interface ColonyBiomeSpec {
  role: ColonyBiomeRole;
  label: string;
  shortLabel: string;
  accentColor: string;
  summary: string;
  returnResourceId: ResourceId;
  tier3BonusResourceId: ResourceId | RefinedMaterialId;
  creditMultiplier: number;
  costMultiplier: number;
}

export const COLONY_BIOME_SPECS: Readonly<
  Record<ColonyBiomeRole, ColonyBiomeSpec>
> = {
  CIVIC_TRADE: {
    role: 'CIVIC_TRADE',
    label: 'Civic Trade Hub',
    shortLabel: 'Trade Hub',
    accentColor: '#38BDF8',
    summary: '+35% Credit taxes & clean water exports. Tier III yields Gold Ore.',
    returnResourceId: 'water_ice',
    tier3BonusResourceId: 'gold_ore',
    creditMultiplier: 1.35,
    costMultiplier: 1.0,
  },
  AGRARIAN: {
    role: 'AGRARIAN',
    label: 'Agrarian Biosphere',
    shortLabel: 'Agrarian',
    accentColor: '#34D399',
    summary: 'Exports Verdant Spores to fuel Hydroponics. Tier III yields Bio-Catalyst.',
    returnResourceId: 'verdant_spores',
    tier3BonusResourceId: 'bio_catalyst',
    creditMultiplier: 1.0,
    costMultiplier: 1.0,
  },
  XENOBIOLOGY: {
    role: 'XENOBIOLOGY',
    label: 'Xenobiology Enclave',
    shortLabel: 'Xenobio',
    accentColor: '#C084FC',
    summary: '+20% telemetry Credits & Verdant Spores. Tier III yields Quantum Crystals.',
    returnResourceId: 'verdant_spores',
    tier3BonusResourceId: 'quantum_crystal',
    creditMultiplier: 1.2,
    costMultiplier: 1.0,
  },
  CRYO_FUEL: {
    role: 'CRYO_FUEL',
    label: 'Cryo-Fuel Depot',
    shortLabel: 'Cryo-Fuel',
    accentColor: '#22D3EE',
    summary: 'Exports Hydrogen fuel feedstock. Tier III yields Helium.',
    returnResourceId: 'hydrogen',
    tier3BonusResourceId: 'helium',
    creditMultiplier: 1.0,
    costMultiplier: 1.0,
  },
  INDUSTRIAL: {
    role: 'INDUSTRIAL',
    label: 'Frontier Industrial',
    shortLabel: 'Industrial',
    accentColor: '#F59E0B',
    summary: '-15% build & upgrade Credits; exports Iron Ore & Tier III Titanium Ore.',
    returnResourceId: 'iron_ore',
    tier3BonusResourceId: 'titanium_ore',
    creditMultiplier: 1.0,
    costMultiplier: 0.85,
  },
};

export function getColonyBiomeRoleForPlanet(
  category: PlanetCategory,
): ColonyBiomeRole {
  switch (category) {
    case 'TERRAN':
    case 'ARCHIPELAGO':
      return 'CIVIC_TRADE';
    case 'VERDANT':
    case 'BOG':
      return 'AGRARIAN';
    case 'BIOLUMINESCENT':
      return 'XENOBIOLOGY';
    case 'OCEANIC':
      return 'CRYO_FUEL';
    case 'SAVANNA':
    default:
      return 'INDUSTRIAL';
  }
}

export function getColonyBiomeSpec(category: PlanetCategory): ColonyBiomeSpec {
  return COLONY_BIOME_SPECS[getColonyBiomeRoleForPlanet(category)];
}

export interface ColonyCostMaterial {
  itemId: RefinedMaterialId | ResourceId;
  quantity: number;
}

export interface ColonyTierSpec {
  tier: ColonyTier;
  title: string;
  cycleDurationSeconds: number;
  baseCreditsPerCycle: number;
  thrivingMultiplier: number;
  returnQtyBase: number;
  returnQtyThriving: number;
  requiredCropTier: 1 | 2 | 3;
  manualDeliveryBonusCredits: number;
  xpReward: number;
  creditsCost: number;
  materials: readonly ColonyCostMaterial[];
  cropQuantity: number;
}

export const COLONY_TIER_SPECS: Readonly<Record<ColonyTier, ColonyTierSpec>> = {
  1: {
    tier: 1,
    title: 'Landing Hub',
    cycleDurationSeconds: 60,
    baseCreditsPerCycle: 35,
    thrivingMultiplier: 2.0,
    returnQtyBase: 1,
    returnQtyThriving: 2,
    requiredCropTier: 1,
    manualDeliveryBonusCredits: 30,
    xpReward: 40,
    creditsCost: 350,
    materials: [
      { itemId: 'structural_plating', quantity: 2 },
      { itemId: 'water_ice', quantity: 4 },
    ],
    cropQuantity: 1,
  },
  2: {
    tier: 2,
    title: 'Frontier Colony',
    cycleDurationSeconds: 70,
    baseCreditsPerCycle: 90,
    thrivingMultiplier: 2.0,
    returnQtyBase: 2,
    returnQtyThriving: 3,
    requiredCropTier: 2,
    manualDeliveryBonusCredits: 60,
    xpReward: 75,
    creditsCost: 950,
    materials: [
      { itemId: 'reinforced_alloy', quantity: 3 },
      { itemId: 'conduit_coil', quantity: 2 },
    ],
    cropQuantity: 2,
  },
  3: {
    tier: 3,
    title: 'Biosphere Metropolis',
    cycleDurationSeconds: 80,
    baseCreditsPerCycle: 195,
    thrivingMultiplier: 2.0,
    returnQtyBase: 3,
    returnQtyThriving: 4,
    requiredCropTier: 3,
    manualDeliveryBonusCredits: 110,
    xpReward: 130,
    creditsCost: 2200,
    materials: [
      { itemId: 'avionics_core', quantity: 3 },
      { itemId: 'quantum_crystal', quantity: 2 },
    ],
    cropQuantity: 2,
  },
};

/** Random Tier I cargo / utility hulls assigned for free to colony supply shuttles. */
export const COLONY_SHUTTLE_TIER1_HULLS: readonly ShipHullType[] = [
  'COURIER_FREIGHTER',
  'COURIER_FREIGHTER',
  'MAGPIE_SKIFF',
  'VESTA_MINER',
] as const;

const COLONY_SHUTTLE_LIVERIES: readonly ShipLiveryId[] = [
  'STANDARD',
  'POLAR_SURVEY',
  'VIRIDIAN_RECON',
  'SOLAR_VANGUARD',
  'DEEP_COBALT',
  'PROSPECTOR_FORGE',
] as const;

const SHUTTLE_CALLSIGN_ROOTS = [
  'HARVEST',
  'SOWER',
  'KESTREL',
  'HERON',
  'VERDANT',
  'CARAVAN',
  'PIONEER',
  'CANOPY',
  'DRIFT',
  'ORCHARD',
  'MEADOW',
  'LARK',
] as const;

export function pickColonyShuttleSpec(colonyKey: string): {
  hullType: ShipHullType;
  liveryId: ShipLiveryId;
  callsign: string;
} {
  const rng = new SeededRng(hashStringToSeed(`colony-shuttle:${colonyKey}`));
  const hullType =
    COLONY_SHUTTLE_TIER1_HULLS[
      rng.int(0, COLONY_SHUTTLE_TIER1_HULLS.length - 1)
    ];
  const liveryId =
    COLONY_SHUTTLE_LIVERIES[rng.int(0, COLONY_SHUTTLE_LIVERIES.length - 1)];
  const root =
    SHUTTLE_CALLSIGN_ROOTS[rng.int(0, SHUTTLE_CALLSIGN_ROOTS.length - 1)];
  const num = String(rng.int(1, 99)).padStart(2, '0');
  return {
    hullType,
    liveryId,
    callsign: `SUP-${root}-${num}`,
  };
}

export function sanitizeColonyName(
  raw: string | undefined,
  fallbackPlanetName: string,
): string {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 28);
  if (trimmed.length > 0) return trimmed;
  return `${fallbackPlanetName} Landing`.slice(0, 28);
}

export interface EligibleCropMatch {
  itemId: string;
  cropId: HydroponicsCropId;
  quality: HydroponicsQualityTier;
  tier: 1 | 2 | 3;
}

/**
 * Returns eligible hydroponics crop item IDs for a minimum crop tier, ordered so
 * STANDARD crops of the lowest eligible tier are always consumed first.
 */
export function getEligibleCropCandidates(
  minTier: 1 | 2 | 3,
  allowPremium: boolean,
): EligibleCropMatch[] {
  const eligibleCrops = HYDROPONICS_CROPS.filter((c) => c.tier >= minTier).sort(
    (a, b) => a.tier - b.tier,
  );
  const qualities: HydroponicsQualityTier[] = allowPremium
    ? ['STANDARD', 'RARE', 'GOLDEN']
    : ['STANDARD'];
  const matches: EligibleCropMatch[] = [];
  for (const quality of qualities) {
    for (const crop of eligibleCrops) {
      matches.push({
        itemId: getHydroponicsItemId(crop.id, quality),
        cropId: crop.id,
        quality,
        tier: crop.tier,
      });
    }
  }
  return matches;
}

export function countEligibleCropsInWarehouse(
  warehouse: WarehouseInventory | undefined,
  minTier: 1 | 2 | 3,
  allowPremium: boolean,
): number {
  if (!warehouse) return 0;
  let total = 0;
  for (const cand of getEligibleCropCandidates(minTier, allowPremium)) {
    total += Math.max(0, Math.floor(warehouse[cand.itemId] ?? 0));
  }
  return total;
}

export function findAvailableCropInWarehouse(
  warehouse: WarehouseInventory | undefined,
  minTier: 1 | 2 | 3,
  allowPremium: boolean,
): EligibleCropMatch | null {
  if (!warehouse) return null;
  for (const cand of getEligibleCropCandidates(minTier, allowPremium)) {
    if ((warehouse[cand.itemId] ?? 0) >= 1) {
      return cand;
    }
  }
  return null;
}

export function findAvailableCropInShipCargo(
  state: Pick<UniverseState, 'hangarShips' | 'activeShipId'>,
  minTier: 1 | 2 | 3,
  allowPremium = true,
): (EligibleCropMatch & { slotIndex: number }) | null {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const candidates = getEligibleCropCandidates(minTier, allowPremium);
  for (const cand of candidates) {
    const slotIndex = activeShip.cargo.findIndex(
      (slot) => slot.itemId === cand.itemId && slot.quantity >= 1,
    );
    if (slotIndex >= 0) {
      return { ...cand, slotIndex };
    }
  }
  return null;
}

function deductCropsFromWarehouse(
  warehouse: WarehouseInventory,
  minTier: 1 | 2 | 3,
  quantity: number,
  allowPremium: boolean,
): { nextWarehouse: WarehouseInventory; consumed: EligibleCropMatch[] } | null {
  const nextWarehouse: WarehouseInventory = { ...warehouse };
  const consumed: EligibleCropMatch[] = [];
  let remaining = quantity;

  for (const cand of getEligibleCropCandidates(minTier, allowPremium)) {
    if (remaining <= 0) break;
    const avail = Math.max(0, Math.floor(nextWarehouse[cand.itemId] ?? 0));
    if (avail <= 0) continue;
    const take = Math.min(avail, remaining);
    const left = avail - take;
    if (left <= 0) {
      delete nextWarehouse[cand.itemId];
    } else {
      nextWarehouse[cand.itemId] = left;
    }
    for (let i = 0; i < take; i++) {
      consumed.push(cand);
    }
    remaining -= take;
  }

  if (remaining > 0) return null;
  return { nextWarehouse, consumed };
}

export function getColonyThrivingDurationSeconds(
  tier: ColonyTier,
  quality: HydroponicsQualityTier,
  isManualDelivery: boolean,
): number {
  const base = COLONY_TIER_SPECS[tier].cycleDurationSeconds * 1.25;
  const qualityMult =
    quality === 'GOLDEN' ? 2.0 : quality === 'RARE' ? 1.5 : 1.0;
  const manualMult = isManualDelivery ? 1.35 : 1.0;
  return Math.round(base * qualityMult * manualMult);
}

export interface ColonyBuildQuote {
  targetTier: ColonyTier;
  credits: number;
  materials: readonly ColonyCostMaterial[];
  requiredCropTier: 1 | 2 | 3;
  cropQuantity: number;
}

export function getColonyBuildQuote(
  category: PlanetCategory,
  targetTier: ColonyTier,
): ColonyBuildQuote {
  const biome = getColonyBiomeSpec(category);
  const tierSpec = COLONY_TIER_SPECS[targetTier];
  return {
    targetTier,
    credits: Math.round(tierSpec.creditsCost * biome.costMultiplier),
    materials: tierSpec.materials,
    requiredCropTier: tierSpec.requiredCropTier,
    cropQuantity: tierSpec.cropQuantity,
  };
}

export type ColonyEstablishBlockReason =
  | 'NOT_HABITABLE'
  | 'HYDROPONICS_REQUIRED'
  | 'SECTOR_UNCLAIMED'
  | 'PLANET_UNSCANNED'
  | 'ALREADY_COLONIZED'
  | 'INSUFFICIENT_CREDITS'
  | 'INSUFFICIENT_MATERIALS'
  | 'INSUFFICIENT_CROPS';

export function canEstablishColony(
  state: UniverseState,
  q: number,
  r: number,
  planet: PlanetData,
): {
  ok: boolean;
  reason?: ColonyEstablishBlockReason;
  quote: ColonyBuildQuote;
} {
  const quote = getColonyBuildQuote(planet.category, 1);
  if (!isHabitablePlanetCategory(planet.category)) {
    return { ok: false, reason: 'NOT_HABITABLE', quote };
  }
  if (getStationDeckLevel(state, 'HYDROPONICS') < 1) {
    return { ok: false, reason: 'HYDROPONICS_REQUIRED', quote };
  }
  if (!isSectorClaimed(state, q, r)) {
    return { ok: false, reason: 'SECTOR_UNCLAIMED', quote };
  }
  const sKey = sectorKey(q, r);
  const scanned = state.scannedBodies[sKey] ?? [];
  if (!scanned.includes(planet.id)) {
    return { ok: false, reason: 'PLANET_UNSCANNED', quote };
  }
  const cKey = getColonyKey(q, r, planet.id);
  if (state.planetaryColonies?.[cKey]) {
    return { ok: false, reason: 'ALREADY_COLONIZED', quote };
  }
  if (state.credits < quote.credits) {
    return { ok: false, reason: 'INSUFFICIENT_CREDITS', quote };
  }
  for (const mat of quote.materials) {
    if (getAvailableStationItemCount(state, mat.itemId) < mat.quantity) {
      return { ok: false, reason: 'INSUFFICIENT_MATERIALS', quote };
    }
  }
  const availableCrops = countEligibleCropsInWarehouse(
    state.outpostWarehouse,
    quote.requiredCropTier,
    true,
  );
  if (availableCrops < quote.cropQuantity) {
    return { ok: false, reason: 'INSUFFICIENT_CROPS', quote };
  }
  return { ok: true, quote };
}

export interface EstablishColonyResult {
  nextState: UniverseState;
  established: boolean;
  colony: import('../types/station').PlanetaryColony | null;
  reason?: ColonyEstablishBlockReason;
}

export function establishColony(
  state: UniverseState,
  q: number,
  r: number,
  planet: PlanetData,
  customName?: string,
): EstablishColonyResult {
  const check = canEstablishColony(state, q, r, planet);
  if (!check.ok) {
    return {
      nextState: state,
      established: false,
      colony: null,
      reason: check.reason,
    };
  }

  const deducted = deductStationResources(state, check.quote.materials);
  const cropDeduct = deductCropsFromWarehouse(
    deducted.nextWarehouse,
    check.quote.requiredCropTier,
    check.quote.cropQuantity,
    true,
  );
  if (!cropDeduct) {
    return {
      nextState: state,
      established: false,
      colony: null,
      reason: 'INSUFFICIENT_CROPS',
    };
  }

  const cKey = getColonyKey(q, r, planet.id);
  const shuttleSpec = pickColonyShuttleSpec(cKey);
  const firstCrop = cropDeduct.consumed[0];

  const colony: import('../types/station').PlanetaryColony = {
    id: cKey,
    sectorKey: sectorKey(q, r),
    q,
    r,
    planetId: planet.id,
    planetCategory: planet.category,
    biomeRole: getColonyBiomeRoleForPlanet(planet.category),
    name: sanitizeColonyName(customName, planet.name),
    tier: 1,
    establishedAt: state.worldTime,
    foundingRemainingSeconds: COLONY_FOUNDING_DURATION_SECONDS,
    foundingTotalSeconds: COLONY_FOUNDING_DURATION_SECONDS,
    autoSupply: true,
    allowPremiumCrops: false,
    cycleElapsedSeconds: 0,
    thrivingRemainingSeconds: 0,
    lastSuppliedCropId: firstCrop?.itemId ?? null,
    shuttleHullType: shuttleSpec.hullType,
    shuttleLiveryId: shuttleSpec.liveryId,
    shuttleCallsign: shuttleSpec.callsign,
    totalDeliveries: 1,
    totalCreditsEarned: 0,
  };

  const xpRes = awardProgressionXp({
    progression: state.progression,
    skillId: 'ENGINEERING',
    amount: COLONY_TIER_SPECS[1].xpReward,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  const nextState: UniverseState = {
    ...state,
    credits: Math.max(0, state.credits - check.quote.credits),
    hangarShips: deducted.nextHangarShips,
    outpostWarehouse: cropDeduct.nextWarehouse,
    progression: xpRes.progression,
    eventCounter: xpRes.eventCounter,
    lastLevelUpEvent: xpRes.lastLevelUpEvent,
    planetaryColonies: {
      ...(state.planetaryColonies ?? {}),
      [cKey]: colony,
    },
  };

  return {
    nextState,
    established: true,
    colony,
  };
}

export type ColonyUpgradeBlockReason =
  | 'NOT_FOUND'
  | 'ESTABLISHING'
  | 'MAX_TIER'
  | 'INSUFFICIENT_CREDITS'
  | 'INSUFFICIENT_MATERIALS'
  | 'INSUFFICIENT_CROPS';

export function canUpgradeColony(
  state: UniverseState,
  colonyKey: string,
): {
  ok: boolean;
  reason?: ColonyUpgradeBlockReason;
  quote: ColonyBuildQuote | null;
} {
  const colony = state.planetaryColonies?.[colonyKey];
  if (!colony) {
    return { ok: false, reason: 'NOT_FOUND', quote: null };
  }
  if (isColonyEstablishing(colony)) {
    return { ok: false, reason: 'ESTABLISHING', quote: null };
  }
  if (colony.tier >= 3) {
    return { ok: false, reason: 'MAX_TIER', quote: null };
  }
  const nextTier = (colony.tier + 1) as ColonyTier;
  const quote = getColonyBuildQuote(colony.planetCategory, nextTier);

  if (state.credits < quote.credits) {
    return { ok: false, reason: 'INSUFFICIENT_CREDITS', quote };
  }
  for (const mat of quote.materials) {
    if (getAvailableStationItemCount(state, mat.itemId) < mat.quantity) {
      return { ok: false, reason: 'INSUFFICIENT_MATERIALS', quote };
    }
  }
  const availableCrops = countEligibleCropsInWarehouse(
    state.outpostWarehouse,
    quote.requiredCropTier,
    true,
  );
  if (availableCrops < quote.cropQuantity) {
    return { ok: false, reason: 'INSUFFICIENT_CROPS', quote };
  }
  return { ok: true, quote };
}

export function upgradeColony(
  state: UniverseState,
  colonyKey: string,
): {
  nextState: UniverseState;
  upgraded: boolean;
  colony: import('../types/station').PlanetaryColony | null;
  reason?: ColonyUpgradeBlockReason;
} {
  const check = canUpgradeColony(state, colonyKey);
  if (!check.ok || !check.quote) {
    return {
      nextState: state,
      upgraded: false,
      colony: null,
      reason: check.reason,
    };
  }
  const existing = state.planetaryColonies![colonyKey];
  const deducted = deductStationResources(state, check.quote.materials);
  const cropDeduct = deductCropsFromWarehouse(
    deducted.nextWarehouse,
    check.quote.requiredCropTier,
    check.quote.cropQuantity,
    true,
  );
  if (!cropDeduct) {
    return {
      nextState: state,
      upgraded: false,
      colony: null,
      reason: 'INSUFFICIENT_CROPS',
    };
  }

  const nextTier = check.quote.targetTier;
  const firstCrop = cropDeduct.consumed[0];
  const updatedColony: import('../types/station').PlanetaryColony = {
    ...existing,
    tier: nextTier,
    thrivingRemainingSeconds: Math.max(
      existing.thrivingRemainingSeconds,
      getColonyThrivingDurationSeconds(
        nextTier,
        firstCrop?.quality ?? 'STANDARD',
        false,
      ),
    ),
    lastSuppliedCropId: firstCrop?.itemId ?? existing.lastSuppliedCropId,
  };

  const xpRes = awardProgressionXp({
    progression: state.progression,
    skillId: 'ENGINEERING',
    amount: COLONY_TIER_SPECS[nextTier].xpReward,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  const nextState: UniverseState = {
    ...state,
    credits: Math.max(0, state.credits - check.quote.credits),
    hangarShips: deducted.nextHangarShips,
    outpostWarehouse: cropDeduct.nextWarehouse,
    progression: xpRes.progression,
    eventCounter: xpRes.eventCounter,
    lastLevelUpEvent: xpRes.lastLevelUpEvent,
    planetaryColonies: {
      ...(state.planetaryColonies ?? {}),
      [colonyKey]: updatedColony,
    },
  };

  return {
    nextState,
    upgraded: true,
    colony: updatedColony,
  };
}

export function renameColony(
  state: UniverseState,
  colonyKey: string,
  newName: string,
): UniverseState {
  const existing = state.planetaryColonies?.[colonyKey];
  if (!existing) return state;
  const sanitized = sanitizeColonyName(newName, existing.name);
  if (sanitized === existing.name) return state;
  return {
    ...state,
    planetaryColonies: {
      ...state.planetaryColonies,
      [colonyKey]: {
        ...existing,
        name: sanitized,
      },
    },
  };
}

export function setColonySupplySettings(
  state: UniverseState,
  colonyKey: string,
  settings: { autoSupply?: boolean; allowPremiumCrops?: boolean },
): UniverseState {
  const existing = state.planetaryColonies?.[colonyKey];
  if (!existing) return state;
  return {
    ...state,
    planetaryColonies: {
      ...state.planetaryColonies,
      [colonyKey]: {
        ...existing,
        autoSupply: settings.autoSupply ?? existing.autoSupply,
        allowPremiumCrops:
          settings.allowPremiumCrops ?? existing.allowPremiumCrops,
      },
    },
  };
}

export interface ManualColonyDeliveryOffer {
  colonyKey: string;
  colonyName: string;
  colonyTier: ColonyTier;
  planetId: string;
  cropItemId: string;
  cropName: string;
  cropQuality: HydroponicsQualityTier;
  bonusCredits: number;
  thrivingDurationSeconds: number;
}

/**
 * Checks whether the player is currently orbit-synced with a colonized planet in
 * the active sector and carrying an eligible hydroponics crop for manual delivery.
 */
export function getManualColonyDeliveryOffer(
  state: UniverseState,
): ManualColonyDeliveryOffer | null {
  if (state.ship.isDocked || state.ship.isDestroyed) return null;
  const orbitPlanetId = state.ship.orbitSyncPlanetId;
  if (!orbitPlanetId) return null;

  const cKey = getColonyKey(
    state.currentGridX,
    state.currentGridY,
    orbitPlanetId,
  );
  const colony = state.planetaryColonies?.[cKey];
  if (!colony || isColonyEstablishing(colony)) return null;

  const tierSpec = COLONY_TIER_SPECS[colony.tier];
  const cropMatch = findAvailableCropInShipCargo(
    state,
    tierSpec.requiredCropTier,
    true,
  );
  if (!cropMatch) return null;

  const cropDef = HYDROPONICS_CROP_MAP[cropMatch.cropId];
  const qualityPrefix =
    cropMatch.quality === 'GOLDEN'
      ? 'Golden '
      : cropMatch.quality === 'RARE'
        ? 'Rare '
        : '';

  return {
    colonyKey: cKey,
    colonyName: colony.name,
    colonyTier: colony.tier,
    planetId: colony.planetId,
    cropItemId: cropMatch.itemId,
    cropName: `${qualityPrefix}${cropDef.name}`,
    cropQuality: cropMatch.quality,
    bonusCredits: tierSpec.manualDeliveryBonusCredits,
    thrivingDurationSeconds: getColonyThrivingDurationSeconds(
      colony.tier,
      cropMatch.quality,
      true,
    ),
  };
}

export interface ManualDeliveryResult {
  nextState: UniverseState;
  delivered: boolean;
  offer: ManualColonyDeliveryOffer | null;
}

/**
 * Delivers 1 eligible crop from the player's active ship cargo directly to the
 * orbit-synced colony, granting immediate Thriving status, bonus Credits, and XP.
 */
export function deliverManualColonySupply(
  state: UniverseState,
  expectedColonyKey?: string,
): ManualDeliveryResult {
  const offer = getManualColonyDeliveryOffer(state);
  if (!offer) {
    return { nextState: state, delivered: false, offer: null };
  }
  if (expectedColonyKey && offer.colonyKey !== expectedColonyKey) {
    return { nextState: state, delivered: false, offer: null };
  }

  const existing = state.planetaryColonies?.[offer.colonyKey];
  if (!existing) {
    return { nextState: state, delivered: false, offer: null };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const slotIdx = activeShip.cargo.findIndex(
    (s) => s.itemId === offer.cropItemId && s.quantity >= 1,
  );
  if (slotIdx < 0) {
    return { nextState: state, delivered: false, offer: null };
  }

  const nextCargo = activeShip.cargo
    .map((slot, idx) =>
      idx === slotIdx ? { ...slot, quantity: slot.quantity - 1 } : slot,
    )
    .filter((slot) => slot.quantity > 0);

  const nextHangarShips = state.hangarShips.map((s) =>
    s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
  );

  const nextThriving = Math.max(
    existing.thrivingRemainingSeconds,
    offer.thrivingDurationSeconds,
  );

  const updatedColony: import('../types/station').PlanetaryColony = {
    ...existing,
    thrivingRemainingSeconds: nextThriving,
    lastSuppliedCropId: offer.cropItemId,
    totalDeliveries: existing.totalDeliveries + 1,
    totalCreditsEarned: existing.totalCreditsEarned + offer.bonusCredits,
  };

  const xpRes = awardProgressionXp({
    progression: state.progression,
    skillId: 'ENGINEERING',
    amount: 15 * existing.tier,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  const nextState: UniverseState = {
    ...state,
    hangarShips: nextHangarShips,
    credits: state.credits + offer.bonusCredits,
    progression: xpRes.progression,
    eventCounter: xpRes.eventCounter,
    lastLevelUpEvent: xpRes.lastLevelUpEvent,
    planetaryColonies: {
      ...(state.planetaryColonies ?? {}),
      [offer.colonyKey]: updatedColony,
    },
  };

  return {
    nextState,
    delivered: true,
    offer,
  };
}

export function getColonyCycleYieldPreview(
  colony: Pick<
    import('../types/station').PlanetaryColony,
    'tier' | 'planetCategory' | 'thrivingRemainingSeconds'
  >,
): {
  isThriving: boolean;
  creditsPerCycle: number;
  returnResourceId: ResourceId;
  returnQuantity: number;
  tier3BonusResourceId: ResourceId | RefinedMaterialId | null;
  cycleDurationSeconds: number;
} {
  const tierSpec = COLONY_TIER_SPECS[colony.tier];
  const biome = getColonyBiomeSpec(colony.planetCategory);
  const isThriving = colony.thrivingRemainingSeconds > 0;
  const mult = isThriving ? tierSpec.thrivingMultiplier : 1.0;
  return {
    isThriving,
    creditsPerCycle: Math.round(
      tierSpec.baseCreditsPerCycle * biome.creditMultiplier * mult,
    ),
    returnResourceId: biome.returnResourceId,
    returnQuantity: isThriving
      ? tierSpec.returnQtyThriving
      : tierSpec.returnQtyBase,
    tier3BonusResourceId:
      colony.tier === 3 && isThriving ? biome.tier3BonusResourceId : null,
    cycleDurationSeconds: tierSpec.cycleDurationSeconds,
  };
}

const SHUTTLE_MAX_SPEED = 240;
const SHUTTLE_ACCEL = 220;
const SHUTTLE_TURN_RATE = 3.2;
const SHUTTLE_PLANET_UNLOAD_SECONDS = 3.5;
const SHUTTLE_RESUPPLY_THRESHOLD_SECONDS = 12;

function steerShuttleToward(
  shuttle: ColonySupplyShuttle,
  targetX: number,
  targetY: number,
  dt: number,
): { dist: number; next: ColonySupplyShuttle } {
  const dx = targetX - shuttle.x;
  const dy = targetY - shuttle.y;
  const dist = Math.hypot(dx, dy);
  const desiredAngle = Math.atan2(dy, dx);
  const angleDiff = normalizeAngleDiff(desiredAngle, shuttle.angle);
  const maxTurn = SHUTTLE_TURN_RATE * dt;
  const angle =
    shuttle.angle + Math.max(-maxTurn, Math.min(maxTurn, angleDiff));

  const desiredSpeed = Math.min(SHUTTLE_MAX_SPEED, Math.max(45, dist * 0.9));
  const alignFactor = Math.max(0.15, Math.cos(angleDiff));
  const targetVx = Math.cos(angle) * desiredSpeed * alignFactor;
  const targetVy = Math.sin(angle) * desiredSpeed * alignFactor;
  const blend = Math.min(1, (SHUTTLE_ACCEL * dt) / SHUTTLE_MAX_SPEED);
  const vx = shuttle.vx + (targetVx - shuttle.vx) * blend;
  const vy = shuttle.vy + (targetVy - shuttle.vy) * blend;
  const speed = Math.hypot(vx, vy);

  return {
    dist,
    next: {
      ...shuttle,
      x: shuttle.x + vx * dt,
      y: shuttle.y + vy * dt,
      vx,
      vy,
      angle,
      thrustLevel: Math.min(1, speed / SHUTTLE_MAX_SPEED),
    },
  };
}

export interface TickColoniesParams {
  colonies: Record<string, import('../types/station').PlanetaryColony>;
  shuttles: ColonySupplyShuttle[];
  warehouse: WarehouseInventory;
  credits: number;
  currentSector: SectorData;
  homeBase: UniverseState['homeBase'];
  claimedTerritories: UniverseState['claimedTerritories'];
  worldTime: number;
  dt: number;
  didWarp: boolean;
}

export interface TickColoniesResult {
  colonies: Record<string, import('../types/station').PlanetaryColony>;
  shuttles: ColonySupplyShuttle[];
  warehouse: WarehouseInventory;
  credits: number;
}

/**
 * Advances all planetary colonies (passive cycles, Thriving decay, off-screen auto-supply)
 * and updates live active-sector Colony Supply Shuttles flying between the station and
 * colonized planets whenever matching crops exist in the Station Warehouse.
 */
export function tickColoniesAndShuttles(
  params: TickColoniesParams,
): TickColoniesResult {
  const {
    currentSector,
    homeBase,
    claimedTerritories,
    worldTime,
    dt,
    didWarp,
  } = params;

  const colonyEntries = Object.entries(params.colonies);
  if (colonyEntries.length === 0) {
    return {
      colonies: params.colonies,
      shuttles: [],
      warehouse: params.warehouse,
      credits: params.credits,
    };
  }

  let warehouse: WarehouseInventory = params.warehouse;
  let credits = params.credits;
  const warehouseAdditions: Record<string, number> = {};
  let warehouseMutated = false;

  const nextColonies: Record<string, import('../types/station').PlanetaryColony> =
    {};

  // Clear shuttles on sector warp (they re-dispatch cleanly in the new sector)
  const existingShuttleByColony = new Map<string, ColonySupplyShuttle>();
  if (!didWarp) {
    for (const s of params.shuttles) {
      if (s.sectorKey === currentSector.key) {
        existingShuttleByColony.set(s.colonyKey, s);
      }
    }
  }

  const resolvedOutpost = resolveActiveSectorOutpost(
    currentSector,
    homeBase,
    claimedTerritories,
  );
  const outpostPos: Vec2 | null = resolvedOutpost
    ? getResolvedOutpostPosition(resolvedOutpost, worldTime)
    : null;

  const planetById = new Map<string, PlanetData>();
  for (const p of currentSector.planets) {
    planetById.set(p.id, p);
  }

  const nextShuttles: ColonySupplyShuttle[] = [];

  for (const [cKey, rawColony] of colonyEntries) {
    let colony = { ...rawColony };
    const tierSpec = COLONY_TIER_SPECS[colony.tier];
    const biome = getColonyBiomeSpec(colony.planetCategory);
    const isInCurrentSector =
      colony.sectorKey === currentSector.key &&
      outpostPos !== null &&
      planetById.has(colony.planetId);

    // 0. Advance founding timegate if colony is still being established
    if (isColonyEstablishing(colony)) {
      const nextRem = Math.max(0, (colony.foundingRemainingSeconds ?? 0) - dt);
      colony.foundingRemainingSeconds = nextRem;
      if (nextRem <= 0) {
        // Founding complete: activate initial Thriving window from starter supplies
        colony.thrivingRemainingSeconds = getColonyThrivingDurationSeconds(
          colony.tier,
          'STANDARD',
          false,
        );
      }
      nextColonies[cKey] = colony;
      continue;
    }

    // 1. Decay Thriving timer
    colony.thrivingRemainingSeconds = Math.max(
      0,
      colony.thrivingRemainingSeconds - dt,
    );

    // 2. Advance passive output cycle
    colony.cycleElapsedSeconds += dt;
    let pendingReturnResource: ResourceId | null = null;
    let pendingReturnQty = 0;

    while (colony.cycleElapsedSeconds >= tierSpec.cycleDurationSeconds) {
      colony.cycleElapsedSeconds -= tierSpec.cycleDurationSeconds;
      const yieldInfo = getColonyCycleYieldPreview(colony);
      credits += yieldInfo.creditsPerCycle;
      colony.totalCreditsEarned += yieldInfo.creditsPerCycle;

      if (isInCurrentSector && existingShuttleByColony.has(cKey)) {
        // Queue biome return cargo to ride back on the active shuttle if possible
        pendingReturnResource = yieldInfo.returnResourceId;
        pendingReturnQty += yieldInfo.returnQuantity;
      } else {
        warehouseAdditions[yieldInfo.returnResourceId] =
          (warehouseAdditions[yieldInfo.returnResourceId] ?? 0) +
          yieldInfo.returnQuantity;
      }

      if (yieldInfo.tier3BonusResourceId) {
        warehouseAdditions[yieldInfo.tier3BonusResourceId] =
          (warehouseAdditions[yieldInfo.tier3BonusResourceId] ?? 0) + 1;
      }
    }

    // 3. Handle in-sector shuttle OR off-screen auto-supply
    if (isInCurrentSector && outpostPos) {
      const planet = planetById.get(colony.planetId)!;
      const planetPos = getPlanetPosition(planet, worldTime);
      let shuttle = existingShuttleByColony.get(cKey) ?? null;

      if (!shuttle) {
        // Dispatch a new supply shuttle ONLY if autoSupply is on, colony needs resupply,
        // and the Station Warehouse actually has a matching crop available!
        if (
          colony.autoSupply &&
          colony.thrivingRemainingSeconds <= SHUTTLE_RESUPPLY_THRESHOLD_SECONDS
        ) {
          const deducted = deductCropsFromWarehouse(
            warehouse,
            tierSpec.requiredCropTier,
            1,
            colony.allowPremiumCrops,
          );
          if (deducted) {
            warehouse = deducted.nextWarehouse;
            warehouseMutated = true;
            const crop = deducted.consumed[0];
            const launchAngle = Math.atan2(
              planetPos.y - outpostPos.y,
              planetPos.x - outpostPos.x,
            );
            shuttle = {
              colonyKey: cKey,
              sectorKey: currentSector.key,
              planetId: colony.planetId,
              hullType: colony.shuttleHullType,
              liveryId: colony.shuttleLiveryId,
              callsign: colony.shuttleCallsign,
              phase: 'TO_PLANET',
              x: outpostPos.x + Math.cos(launchAngle) * 56,
              y: outpostPos.y + Math.sin(launchAngle) * 56,
              vx: Math.cos(launchAngle) * 60,
              vy: Math.sin(launchAngle) * 60,
              angle: launchAngle,
              thrustLevel: 0.7,
              phaseTimer: 0,
              navLightPhase: (hashStringToSeed(cKey) % 1000) / 100,
              carriedCropItemId: crop.itemId,
              carriedCropQuality: crop.quality,
              carriedReturnResourceId: pendingReturnResource,
              carriedReturnQuantity: pendingReturnQty,
            };
          } else if (pendingReturnResource && pendingReturnQty > 0) {
            warehouseAdditions[pendingReturnResource] =
              (warehouseAdditions[pendingReturnResource] ?? 0) +
              pendingReturnQty;
          }
        } else if (pendingReturnResource && pendingReturnQty > 0) {
          warehouseAdditions[pendingReturnResource] =
            (warehouseAdditions[pendingReturnResource] ?? 0) + pendingReturnQty;
        }
      } else {
        // Attach any newly produced return cargo if shuttle hasn't returned yet
        if (pendingReturnResource && pendingReturnQty > 0) {
          if (shuttle.phase === 'TO_PLANET' || shuttle.phase === 'AT_PLANET') {
            shuttle = {
              ...shuttle,
              carriedReturnResourceId: pendingReturnResource,
              carriedReturnQuantity:
                shuttle.carriedReturnQuantity + pendingReturnQty,
            };
          } else {
            warehouseAdditions[pendingReturnResource] =
              (warehouseAdditions[pendingReturnResource] ?? 0) +
              pendingReturnQty;
          }
        }

        if (shuttle.phase === 'TO_PLANET') {
          const { dist, next } = steerShuttleToward(
            shuttle,
            planetPos.x,
            planetPos.y,
            dt,
          );
          shuttle = next;
          if (dist <= planet.radius + 36) {
            // Touchdown! Begin unloading at the planet surface
            shuttle = {
              ...shuttle,
              phase: 'AT_PLANET',
              phaseTimer: SHUTTLE_PLANET_UNLOAD_SECONDS,
              vx: 0,
              vy: 0,
              thrustLevel: 0,
            };
          }
        } else if (shuttle.phase === 'AT_PLANET') {
          // Co-move smoothly with the planet while unloading
          const surfaceAngle = shuttle.angle + Math.PI;
          shuttle = {
            ...shuttle,
            x: planetPos.x + Math.cos(surfaceAngle) * (planet.radius + 22),
            y: planetPos.y + Math.sin(surfaceAngle) * (planet.radius + 22),
            phaseTimer: Math.max(0, shuttle.phaseTimer - dt),
            thrustLevel: 0,
          };
          if (shuttle.phaseTimer <= 0) {
            // Complete crop delivery: activate Thriving on the colony!
            const deliveredQuality = shuttle.carriedCropQuality ?? 'STANDARD';
            const thrivingSec = getColonyThrivingDurationSeconds(
              colony.tier,
              deliveredQuality,
              false,
            );
            colony.thrivingRemainingSeconds = Math.max(
              colony.thrivingRemainingSeconds,
              thrivingSec,
            );
            colony.lastSuppliedCropId =
              shuttle.carriedCropItemId ?? colony.lastSuppliedCropId;
            colony.totalDeliveries += 1;

            // If no return cargo was queued yet, carry a small sample of the biome resource
            const returnRes =
              shuttle.carriedReturnResourceId ?? biome.returnResourceId;
            const returnQty = shuttle.carriedReturnQuantity;

            const returnAngle = Math.atan2(
              outpostPos.y - planetPos.y,
              outpostPos.x - planetPos.x,
            );
            shuttle = {
              ...shuttle,
              phase: 'TO_STATION',
              angle: returnAngle,
              carriedCropItemId: null,
              carriedCropQuality: null,
              carriedReturnResourceId: returnQty > 0 ? returnRes : null,
              carriedReturnQuantity: returnQty,
            };
          }
        } else if (shuttle.phase === 'TO_STATION') {
          const { dist, next } = steerShuttleToward(
            shuttle,
            outpostPos.x,
            outpostPos.y,
            dt,
          );
          const nextDist = Math.hypot(
            outpostPos.x - next.x,
            outpostPos.y - next.y,
          );
          shuttle = next;
          if (Math.min(dist, nextDist) <= 96) {
            // Docked back at orbital outpost: deposit any carried return cargo
            if (
              shuttle.carriedReturnResourceId &&
              shuttle.carriedReturnQuantity > 0
            ) {
              warehouseAdditions[shuttle.carriedReturnResourceId] =
                (warehouseAdditions[shuttle.carriedReturnResourceId] ?? 0) +
                shuttle.carriedReturnQuantity;
            }
            shuttle = null;
          }
        }
      }

      if (shuttle) {
        nextShuttles.push(shuttle);
      }
    } else {
      // Off-screen sector: keep auto-supply ticking cleanly without visual shuttle entities
      if (colony.autoSupply && colony.thrivingRemainingSeconds <= 0) {
        const deducted = deductCropsFromWarehouse(
          warehouse,
          tierSpec.requiredCropTier,
          1,
          colony.allowPremiumCrops,
        );
        if (deducted) {
          warehouse = deducted.nextWarehouse;
          warehouseMutated = true;
          const crop = deducted.consumed[0];
          colony.thrivingRemainingSeconds = getColonyThrivingDurationSeconds(
            colony.tier,
            crop.quality,
            false,
          );
          colony.lastSuppliedCropId = crop.itemId;
          colony.totalDeliveries += 1;
        }
      }
    }

    nextColonies[cKey] = colony;
  }

  const additionKeys = Object.keys(warehouseAdditions);
  if (additionKeys.length > 0) {
    const merged: WarehouseInventory = { ...warehouse };
    for (const key of additionKeys) {
      const qty = warehouseAdditions[key];
      if (qty > 0) {
        merged[key] = (merged[key] ?? 0) + qty;
      }
    }
    warehouse = merged;
    warehouseMutated = true;
  }

  return {
    colonies: nextColonies,
    shuttles: nextShuttles,
    warehouse: warehouseMutated ? warehouse : params.warehouse,
    credits,
  };
}

export function sanitizePlanetaryColonies(
  raw: unknown,
): Record<string, import('../types/station').PlanetaryColony> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, import('../types/station').PlanetaryColony> = {};

  for (const [key, value] of Object.entries(src)) {
    if (!value || typeof value !== 'object') continue;
    const c = value as Record<string, unknown>;
    if (
      typeof c.planetId !== 'string' ||
      typeof c.q !== 'number' ||
      typeof c.r !== 'number' ||
      typeof c.planetCategory !== 'string'
    ) {
      continue;
    }
    const category = c.planetCategory as PlanetCategory;
    if (!isHabitablePlanetCategory(category)) continue;

    const cKey = getColonyKey(Math.trunc(c.q), Math.trunc(c.r), c.planetId);
    const shuttleDefaults = pickColonyShuttleSpec(cKey);
    const rawTier = typeof c.tier === 'number' ? Math.trunc(c.tier) : 1;
    const tier: ColonyTier =
      rawTier >= 3 ? 3 : rawTier === 2 ? 2 : 1;

    out[cKey] = {
      id: cKey,
      sectorKey: sectorKey(Math.trunc(c.q), Math.trunc(c.r)),
      q: Math.trunc(c.q),
      r: Math.trunc(c.r),
      planetId: c.planetId,
      planetCategory: category,
      biomeRole: getColonyBiomeRoleForPlanet(category),
      name: sanitizeColonyName(
        typeof c.name === 'string' ? c.name : undefined,
        c.planetId,
      ),
      tier,
      establishedAt:
        typeof c.establishedAt === 'number' && Number.isFinite(c.establishedAt)
          ? c.establishedAt
          : 0,
      ...(typeof c.foundingRemainingSeconds === 'number' &&
      Number.isFinite(c.foundingRemainingSeconds) &&
      c.foundingRemainingSeconds > 0
        ? {
            foundingRemainingSeconds: Math.max(0, c.foundingRemainingSeconds),
            foundingTotalSeconds:
              typeof c.foundingTotalSeconds === 'number' &&
              Number.isFinite(c.foundingTotalSeconds) &&
              c.foundingTotalSeconds > 0
                ? c.foundingTotalSeconds
                : COLONY_FOUNDING_DURATION_SECONDS,
          }
        : {}),
      autoSupply: typeof c.autoSupply === 'boolean' ? c.autoSupply : true,
      allowPremiumCrops:
        typeof c.allowPremiumCrops === 'boolean' ? c.allowPremiumCrops : false,
      cycleElapsedSeconds:
        typeof c.cycleElapsedSeconds === 'number' &&
        Number.isFinite(c.cycleElapsedSeconds)
          ? Math.max(0, c.cycleElapsedSeconds)
          : 0,
      thrivingRemainingSeconds:
        typeof c.thrivingRemainingSeconds === 'number' &&
        Number.isFinite(c.thrivingRemainingSeconds)
          ? Math.max(0, c.thrivingRemainingSeconds)
          : 0,
      lastSuppliedCropId:
        typeof c.lastSuppliedCropId === 'string' ? c.lastSuppliedCropId : null,
      shuttleHullType:
        typeof c.shuttleHullType === 'string'
          ? (c.shuttleHullType as ShipHullType)
          : shuttleDefaults.hullType,
      shuttleLiveryId:
        typeof c.shuttleLiveryId === 'string'
          ? (c.shuttleLiveryId as ShipLiveryId)
          : shuttleDefaults.liveryId,
      shuttleCallsign:
        typeof c.shuttleCallsign === 'string' && c.shuttleCallsign.trim()
          ? c.shuttleCallsign
          : shuttleDefaults.callsign,
      totalDeliveries:
        typeof c.totalDeliveries === 'number' &&
        Number.isFinite(c.totalDeliveries)
          ? Math.max(0, Math.trunc(c.totalDeliveries))
          : 0,
      totalCreditsEarned:
        typeof c.totalCreditsEarned === 'number' &&
        Number.isFinite(c.totalCreditsEarned)
          ? Math.max(0, Math.round(c.totalCreditsEarned))
          : 0,
    };
  }
  return out;
}

/**
 * Advances only the founding timegate timers for establishing colonies
 * (used while menus/overlays are open so founding progress never freezes).
 */
export function tickColonyFoundingTimers(
  colonies: Record<string, import('../types/station').PlanetaryColony> | undefined,
  dt: number,
): Record<string, import('../types/station').PlanetaryColony> | undefined {
  if (!colonies || dt <= 0) return colonies;
  let changed = false;
  const next: Record<string, import('../types/station').PlanetaryColony> = {};
  for (const [k, col] of Object.entries(colonies)) {
    if (!isColonyEstablishing(col)) {
      next[k] = col;
      continue;
    }
    changed = true;
    const rem = Math.max(0, (col.foundingRemainingSeconds ?? 0) - dt);
    next[k] = {
      ...col,
      foundingRemainingSeconds: rem,
      ...(rem <= 0
        ? {
            thrivingRemainingSeconds: Math.max(
              col.thrivingRemainingSeconds,
              getColonyThrivingDurationSeconds(col.tier, 'STANDARD', false),
            ),
          }
        : {}),
    };
  }
  return changed ? next : colonies;
}

