import type {
  ResourceId,
  ShipLiveryId,
  StasisSpecimenMetadata,
  TerrariumEnclosure,
  TerrariumMoodStatus,
  TerrariumState,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import {
  addItemToShipHold,
  addSpecimenPodToShipHold,
  getShipCargoCapacity,
} from './inventory';
import { grantStateXp } from './progression';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getActiveOwnedShip } from './ships';
import { getStationDeckLevel } from './stationModifiers';
import {
  STASIS_SPECIMEN_POD_ITEM_ID,
  sanitizeStasisSpecimenMetadata,
} from './xenobiology';

export const TERRARIUM_DORMANT_FLOOR = 15;
export const TERRARIUM_THRIVING_VITALITY_THRESHOLD = 70;
export const TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE = 12;

/** Gentle per-second decay rates so specimens never die and require low-stress check-ins. */
export const TERRARIUM_SATIATION_DECAY_PER_SEC = 0.045;
export const TERRARIUM_STABILITY_DECAY_PER_SEC = 0.035;
export const TERRARIUM_VITALITY_DRIFT_PER_SEC = 0.06;

export const TERRARIUM_FEED_SATIATION_GAIN = 38;
export const TERRARIUM_FEED_VITALITY_GAIN = 18;
export const TERRARIUM_CALIBRATE_STABILITY_GAIN = 42;
export const TERRARIUM_CALIBRATE_VITALITY_GAIN = 14;

export const TERRARIUM_BASE_HARVEST_CYCLE_SEC = 90;

export const BIO_TERRARIUM_LIVERY_IDS: readonly ShipLiveryId[] = [
  'BIOLUME_CYAN',
  'SOLAR_AUREATE',
  'ABYSSAL_ALBINO',
];

const VALID_BIO_LIVERY_SET = new Set<string>(BIO_TERRARIUM_LIVERY_IDS);

export interface SpecimenDietSpec {
  primaryItemId: ResourceId;
  fallbackItemIds: readonly ResourceId[];
  dietLabel: string;
}

export function createInitialTerrariumState(): TerrariumState {
  return {
    enclosures: [],
    unlockedBioLiveries: [],
    totalBioHarvests: 0,
    totalCareActions: 0,
  };
}

/**
 * Returns the maximum number of active Terrarium enclosure slots for a given deck level.
 * Lv 0 = 0, Lv 1 = 3, Lv 2 = 6, Lv 3 = 9.
 */
export function getTerrariumCapacityForLevel(deckLevel: number): number {
  if (deckLevel >= 3) return 9;
  if (deckLevel === 2) return 6;
  if (deckLevel === 1) return 3;
  return 0;
}

/**
 * Returns the minimum Bio Terrarium deck level (1, 2, or 3) required to house a specimen:
 * - Level 1: Swarmer & Small species (plus Aether Jelly)
 * - Level 2: Medium & Large non-apex species (Crag Leech, Rift Stalker, Corona Manta, Prism Strider, Spore Medusa)
 * - Level 3: Apex Hostile & Colossal species (Void Leviathan, Abyssal Hydra, Solar Behemoth)
 */
export function getRequiredTerrariumLevelForSpecimen(
  specimen: Pick<
    StasisSpecimenMetadata,
    'speciesId' | 'sizeClass' | 'temperament'
  >,
): 1 | 2 | 3 {
  if (
    specimen.sizeClass === 'COLOSSAL' ||
    specimen.temperament === 'APEX_HOSTILE'
  ) {
    return 3;
  }
  if (
    specimen.sizeClass === 'SWARMER' ||
    specimen.sizeClass === 'SMALL' ||
    specimen.speciesId === 'AETHER_JELLY'
  ) {
    return 1;
  }
  return 2;
}

export function canHouseSpecimenAtTerrariumLevel(
  specimen: Pick<
    StasisSpecimenMetadata,
    'speciesId' | 'sizeClass' | 'temperament'
  >,
  deckLevel: number,
): boolean {
  if (deckLevel < 1) return false;
  return deckLevel >= getRequiredTerrariumLevelForSpecimen(specimen);
}

/**
 * Maps a specimen to its species-appropriate raw diet consumed from Ship Cargo or Outpost Warehouse.
 */
export function getSpecimenDietSpec(
  specimen: Pick<StasisSpecimenMetadata, 'speciesId'>,
): SpecimenDietSpec {
  switch (specimen.speciesId) {
    case 'CORONA_MANTA':
    case 'SOLAR_DRIFTER':
    case 'SOLAR_BEHEMOTH':
    case 'PLASMA_WASP':
      return {
        primaryItemId: 'hydrogen',
        fallbackItemIds: ['helium'],
        dietLabel: 'Solar Plasma / Hydrogen',
      };
    case 'ASTEROID_SWARMER':
    case 'VOID_MITE':
    case 'CRAG_LEECH':
    case 'RIFT_STALKER':
      return {
        primaryItemId: 'iron_ore',
        fallbackItemIds: ['nickel_ore', 'copper_ore'],
        dietLabel: 'Mineral Ore / Lithovore',
      };
    default:
      return {
        primaryItemId: 'water_ice',
        fallbackItemIds: ['ammonia_ice', 'leviathan_spores'],
        dietLabel: 'Cryo Ice / Aether Organics',
      };
  }
}

/**
 * Resolves the first available raw feed item in Ship Cargo or Outpost Warehouse for a specimen.
 */
export function resolveAvailableFeedItem(
  state: UniverseState,
  specimen: Pick<StasisSpecimenMetadata, 'speciesId'>,
): ResourceId | null {
  const diet = getSpecimenDietSpec(specimen);
  const candidates: ResourceId[] = [diet.primaryItemId, ...diet.fallbackItemIds];
  for (const id of candidates) {
    if (getAvailableStationItemCount(state, id) >= 1) {
      return id;
    }
  }
  return null;
}

/**
 * Maps a specimen species to the passive xenobiology compound it produces while thriving.
 */
export function getSpecimenHarvestItemId(
  specimen: Pick<StasisSpecimenMetadata, 'speciesId'>,
): ResourceId {
  switch (specimen.speciesId) {
    case 'VOID_LEVIATHAN':
    case 'ABYSSAL_HYDRA':
      return 'leviathan_spores';
    case 'CORONA_MANTA':
    case 'SOLAR_DRIFTER':
    case 'SOLAR_BEHEMOTH':
    case 'PLASMA_WASP':
      return 'manta_scale';
    case 'ASTEROID_SWARMER':
    case 'VOID_MITE':
    case 'CRAG_LEECH':
    case 'RIFT_STALKER':
      return 'hive_resin';
    default:
      return 'aether_gel';
  }
}

/**
 * Returns the Bio-Luminescent Ship Livery unlocked when this specimen's color morph is thriving,
 * or null for standard common morphs.
 */
export function getBioLiveryUnlockForSpecimen(
  specimen: Pick<
    StasisSpecimenMetadata,
    'variantRarity' | 'colorMorphLabel' | 'colorMorphId'
  >,
): ShipLiveryId | null {
  const morphText = `${specimen.colorMorphId} ${specimen.colorMorphLabel}`.toLowerCase();
  if (
    specimen.variantRarity === 'APEX' ||
    morphText.includes('abyssal') ||
    morphText.includes('albino') ||
    morphText.includes('voidbound') ||
    morphText.includes('spectral') ||
    morphText.includes('prismatic')
  ) {
    return 'ABYSSAL_ALBINO';
  }
  if (
    specimen.variantRarity === 'RARE' ||
    morphText.includes('solar') ||
    morphText.includes('gold') ||
    morphText.includes('gilded') ||
    morphText.includes('sun') ||
    morphText.includes('amber')
  ) {
    return 'SOLAR_AUREATE';
  }
  if (
    specimen.variantRarity === 'UNCOMMON' ||
    morphText.includes('biolum') ||
    morphText.includes('lumen') ||
    morphText.includes('cyan') ||
    morphText.includes('emerald') ||
    morphText.includes('neon')
  ) {
    return 'BIOLUME_CYAN';
  }
  return null;
}

export function getTerrariumMoodStatus(vitality: number): TerrariumMoodStatus {
  if (vitality >= TERRARIUM_THRIVING_VITALITY_THRESHOLD) return 'THRIVING';
  if (vitality >= 35) return 'STABLE';
  return 'DORMANT';
}

export function getSpecimenHarvestRateMultiplier(
  specimen: Pick<StasisSpecimenMetadata, 'sizeClass' | 'variantRarity'>,
): number {
  const sizeMult =
    specimen.sizeClass === 'COLOSSAL'
      ? 1.85
      : specimen.sizeClass === 'LARGE'
        ? 1.45
        : specimen.sizeClass === 'MEDIUM'
          ? 1.2
          : specimen.sizeClass === 'SMALL'
            ? 1.0
            : 0.9;
  const rarityMult =
    specimen.variantRarity === 'APEX'
      ? 2.0
      : specimen.variantRarity === 'RARE'
        ? 1.55
        : specimen.variantRarity === 'UNCOMMON'
          ? 1.25
          : 1.0;
  return sizeMult * rarityMult;
}

function clampStat(value: number): number {
  if (!Number.isFinite(value)) return TERRARIUM_DORMANT_FLOOR;
  return Math.max(TERRARIUM_DORMANT_FLOOR, Math.min(100, value));
}

function unlockBioLiveryIfEligible(
  unlocked: readonly ShipLiveryId[],
  specimen: StasisSpecimenMetadata,
  vitality: number,
): { nextUnlocked: ShipLiveryId[]; newlyUnlocked: ShipLiveryId | null } {
  if (vitality < TERRARIUM_THRIVING_VITALITY_THRESHOLD) {
    return { nextUnlocked: [...unlocked], newlyUnlocked: null };
  }
  const candidate = getBioLiveryUnlockForSpecimen(specimen);
  if (!candidate || unlocked.includes(candidate)) {
    return { nextUnlocked: [...unlocked], newlyUnlocked: null };
  }
  return {
    nextUnlocked: [...unlocked, candidate],
    newlyUnlocked: candidate,
  };
}

export function sanitizeTerrariumState(raw: unknown): TerrariumState {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createInitialTerrariumState();
  }
  const rec = raw as Record<string, unknown>;
  const enclosures: TerrariumEnclosure[] = [];
  const usedSlots = new Set<number>();
  const usedSpecimenIds = new Set<string>();

  if (Array.isArray(rec.enclosures)) {
    for (const item of rec.enclosures) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        continue;
      }
      const entry = item as Record<string, unknown>;
      const slotIndex =
        typeof entry.slotIndex === 'number' && Number.isInteger(entry.slotIndex)
          ? entry.slotIndex
          : -1;
      if (slotIndex < 0 || slotIndex >= 9 || usedSlots.has(slotIndex)) continue;
      const specimen = sanitizeStasisSpecimenMetadata(entry.specimen);
      if (!specimen || usedSpecimenIds.has(specimen.specimenId)) continue;

      usedSlots.add(slotIndex);
      usedSpecimenIds.add(specimen.specimenId);
      const pendingHarvestQuantity =
        typeof entry.pendingHarvestQuantity === 'number' &&
        Number.isFinite(entry.pendingHarvestQuantity)
          ? Math.max(
              0,
              Math.min(
                TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE,
                Math.floor(entry.pendingHarvestQuantity),
              ),
            )
          : 0;
      const harvestProgress =
        typeof entry.harvestProgress === 'number' &&
        Number.isFinite(entry.harvestProgress)
          ? Math.max(0, Math.min(0.999, entry.harvestProgress))
          : 0;

      enclosures.push({
        slotIndex,
        specimen,
        satiation: clampStat(
          typeof entry.satiation === 'number' ? entry.satiation : 80,
        ),
        environmentStability: clampStat(
          typeof entry.environmentStability === 'number'
            ? entry.environmentStability
            : 85,
        ),
        vitality: clampStat(
          typeof entry.vitality === 'number' ? entry.vitality : 82,
        ),
        harvestProgress,
        pendingHarvestQuantity,
        pendingHarvestItemId: getSpecimenHarvestItemId(specimen),
        housedAtWorldTime:
          typeof entry.housedAtWorldTime === 'number' &&
          Number.isFinite(entry.housedAtWorldTime)
            ? Math.max(0, entry.housedAtWorldTime)
            : 0,
        lastCaredAtWorldTime:
          typeof entry.lastCaredAtWorldTime === 'number' &&
          Number.isFinite(entry.lastCaredAtWorldTime)
            ? Math.max(0, entry.lastCaredAtWorldTime)
            : 0,
      });
    }
  }

  enclosures.sort((a, b) => a.slotIndex - b.slotIndex);

  const unlockedBioLiveries: ShipLiveryId[] = [];
  if (Array.isArray(rec.unlockedBioLiveries)) {
    for (const id of rec.unlockedBioLiveries) {
      if (
        typeof id === 'string' &&
        VALID_BIO_LIVERY_SET.has(id) &&
        !unlockedBioLiveries.includes(id as ShipLiveryId)
      ) {
        unlockedBioLiveries.push(id as ShipLiveryId);
      }
    }
  }

  return {
    enclosures,
    unlockedBioLiveries,
    totalBioHarvests:
      typeof rec.totalBioHarvests === 'number' &&
      Number.isFinite(rec.totalBioHarvests)
        ? Math.max(0, Math.floor(rec.totalBioHarvests))
        : 0,
    totalCareActions:
      typeof rec.totalCareActions === 'number' &&
      Number.isFinite(rec.totalCareActions)
        ? Math.max(0, Math.floor(rec.totalCareActions))
        : 0,
  };
}

/**
 * Pure per-tick simulation step for housed Bio Terrarium specimens:
 * - Gently decays Satiation & Environment Stability down to the dormant floor (never kills).
 * - Drifts Vitality smoothly toward the weighted care average.
 * - Accumulates passive bio-compound harvests when Vitality >= 70.
 * - Unlocks permanent Bio-Luminescent Ship Liveries for thriving rare-morph specimens.
 */
export function tickTerrariumState(
  terrarium: TerrariumState | undefined,
  dt: number,
  deckLevel: number,
): {
  nextState: TerrariumState;
  newlyUnlockedLiveries: ShipLiveryId[];
} {
  const base = terrarium ?? createInitialTerrariumState();
  if (dt <= 0 || deckLevel < 1 || base.enclosures.length === 0) {
    return { nextState: base, newlyUnlockedLiveries: [] };
  }

  let unlocked = [...base.unlockedBioLiveries];
  const newlyUnlockedLiveries: ShipLiveryId[] = [];

  const nextEnclosures = base.enclosures.map((enc) => {
    const nextSatiation = clampStat(
      enc.satiation - TERRARIUM_SATIATION_DECAY_PER_SEC * dt,
    );
    const nextStability = clampStat(
      enc.environmentStability - TERRARIUM_STABILITY_DECAY_PER_SEC * dt,
    );
    const targetVitality = nextSatiation * 0.55 + nextStability * 0.45;
    const maxDelta = TERRARIUM_VITALITY_DRIFT_PER_SEC * dt;
    const delta = targetVitality - enc.vitality;
    const steppedVitality =
      Math.abs(delta) <= maxDelta
        ? targetVitality
        : enc.vitality + Math.sign(delta) * maxDelta;
    const nextVitality = clampStat(steppedVitality);

    let nextProgress = enc.harvestProgress;
    let nextPending = enc.pendingHarvestQuantity;

    if (
      nextVitality >= TERRARIUM_THRIVING_VITALITY_THRESHOLD &&
      nextPending < TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE
    ) {
      const rateMult = getSpecimenHarvestRateMultiplier(enc.specimen);
      const vitalityBonus = 1 + ((nextVitality - 70) / 30) * 0.25;
      const cycleGain =
        (dt / TERRARIUM_BASE_HARVEST_CYCLE_SEC) * rateMult * vitalityBonus;
      nextProgress += cycleGain;
      while (
        nextProgress >= 1 &&
        nextPending < TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE
      ) {
        nextProgress -= 1;
        nextPending += 1;
      }
      if (nextPending >= TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE) {
        nextProgress = 0;
      }
    }

    const liveryCheck = unlockBioLiveryIfEligible(
      unlocked,
      enc.specimen,
      nextVitality,
    );
    if (liveryCheck.newlyUnlocked) {
      unlocked = liveryCheck.nextUnlocked;
      newlyUnlockedLiveries.push(liveryCheck.newlyUnlocked);
    }

    return {
      ...enc,
      satiation: nextSatiation,
      environmentStability: nextStability,
      vitality: nextVitality,
      harvestProgress: nextProgress,
      pendingHarvestQuantity: nextPending,
    };
  });

  return {
    nextState: {
      ...base,
      enclosures: nextEnclosures,
      unlockedBioLiveries: unlocked,
    },
    newlyUnlockedLiveries,
  };
}

export type HouseSpecimenSource =
  | { source: 'SHIP_CARGO'; cargoSlotIndex: number }
  | { source: 'STASIS_VAULT'; specimenId: string };

export interface HouseSpecimenResult {
  nextState: UniverseState;
  housed: boolean;
  reason?:
    | 'NOT_DOCKED'
    | 'DECK_LOCKED'
    | 'SPECIMEN_NOT_FOUND'
    | 'TIER_TOO_LOW'
    | 'NO_FREE_ENCLOSURE';
  requiredLevel?: 1 | 2 | 3;
  slotIndex?: number;
  specimen?: StasisSpecimenMetadata;
  newlyUnlockedLivery?: ShipLiveryId | null;
}

/**
 * Transfers a captured Stasis Specimen Pod from Ship Cargo or Homestation Stasis Vault
 * into an open Bio Terrarium enclosure (validating deck level & size-class eligibility).
 */
export function houseSpecimenInTerrarium(
  state: UniverseState,
  source: HouseSpecimenSource,
  preferredSlotIndex?: number,
): HouseSpecimenResult {
  if (!state.ship.isDocked) {
    return { nextState: state, housed: false, reason: 'NOT_DOCKED' };
  }
  const deckLevel = getStationDeckLevel(state, 'BIO_TERRARIUM');
  if (deckLevel < 1) {
    return { nextState: state, housed: false, reason: 'DECK_LOCKED' };
  }

  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const capacity = getTerrariumCapacityForLevel(deckLevel);
  const occupiedSlots = new Set(terrarium.enclosures.map((e) => e.slotIndex));

  let targetSlot = -1;
  if (
    preferredSlotIndex !== undefined &&
    Number.isInteger(preferredSlotIndex) &&
    preferredSlotIndex >= 0 &&
    preferredSlotIndex < capacity &&
    !occupiedSlots.has(preferredSlotIndex)
  ) {
    targetSlot = preferredSlotIndex;
  } else {
    for (let i = 0; i < capacity; i++) {
      if (!occupiedSlots.has(i)) {
        targetSlot = i;
        break;
      }
    }
  }
  if (targetSlot < 0) {
    return { nextState: state, housed: false, reason: 'NO_FREE_ENCLOSURE' };
  }

  let specimen: StasisSpecimenMetadata | null = null;
  let nextHangarShips = state.hangarShips;
  let nextStoredSpecimens = state.storedSpecimens ?? [];

  if (source.source === 'SHIP_CARGO') {
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const slot = activeShip.cargo[source.cargoSlotIndex];
    if (
      !slot ||
      slot.itemId !== STASIS_SPECIMEN_POD_ITEM_ID ||
      !slot.specimen
    ) {
      return { nextState: state, housed: false, reason: 'SPECIMEN_NOT_FOUND' };
    }
    specimen = { ...slot.specimen };
    const nextCargo = activeShip.cargo
      .filter((_, idx) => idx !== source.cargoSlotIndex)
      .map((s) =>
        s.specimen
          ? { itemId: s.itemId, quantity: s.quantity, specimen: { ...s.specimen } }
          : { itemId: s.itemId, quantity: s.quantity },
      );
    nextHangarShips = state.hangarShips.map((s) =>
      s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
    );
  } else {
    const idx = nextStoredSpecimens.findIndex(
      (s) => s.specimenId === source.specimenId,
    );
    if (idx < 0) {
      return { nextState: state, housed: false, reason: 'SPECIMEN_NOT_FOUND' };
    }
    specimen = { ...nextStoredSpecimens[idx] };
    nextStoredSpecimens = nextStoredSpecimens.filter((_, i) => i !== idx);
  }

  const requiredLevel = getRequiredTerrariumLevelForSpecimen(specimen);
  if (!canHouseSpecimenAtTerrariumLevel(specimen, deckLevel)) {
    return {
      nextState: state,
      housed: false,
      reason: 'TIER_TOO_LOW',
      requiredLevel,
      specimen,
    };
  }

  const initialVitality = 82;
  const newEnclosure: TerrariumEnclosure = {
    slotIndex: targetSlot,
    specimen,
    satiation: 80,
    environmentStability: 85,
    vitality: initialVitality,
    harvestProgress: 0,
    pendingHarvestQuantity: 0,
    pendingHarvestItemId: getSpecimenHarvestItemId(specimen),
    housedAtWorldTime: state.worldTime,
    lastCaredAtWorldTime: state.worldTime,
  };

  const liveryCheck = unlockBioLiveryIfEligible(
    terrarium.unlockedBioLiveries,
    specimen,
    initialVitality,
  );

  const nextEnclosures = [...terrarium.enclosures, newEnclosure].sort(
    (a, b) => a.slotIndex - b.slotIndex,
  );

  return {
    nextState: {
      ...state,
      hangarShips: nextHangarShips,
      storedSpecimens: nextStoredSpecimens,
      terrariumState: {
        ...terrarium,
        enclosures: nextEnclosures,
        unlockedBioLiveries: liveryCheck.nextUnlocked,
      },
    },
    housed: true,
    slotIndex: targetSlot,
    specimen,
    newlyUnlockedLivery: liveryCheck.newlyUnlocked,
  };
}

/**
 * Re-pods a housed specimen from a Terrarium enclosure back into the Homestation Stasis Vault
 * or the active ship's Cargo Hold (auto-depositing any pending bio-harvests to the Warehouse).
 */
export function repodTerrariumSpecimen(
  state: UniverseState,
  slotIndex: number,
  destination: 'STASIS_VAULT' | 'SHIP_CARGO' = 'STASIS_VAULT',
): {
  nextState: UniverseState;
  repodded: boolean;
  reason?: 'NOT_DOCKED' | 'NOT_FOUND' | 'CARGO_FULL';
  specimen?: StasisSpecimenMetadata;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, repodded: false, reason: 'NOT_DOCKED' };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure) {
    return { nextState: state, repodded: false, reason: 'NOT_FOUND' };
  }

  let nextHangarShips = state.hangarShips;
  let nextStoredSpecimens = [...(state.storedSpecimens ?? [])];

  if (destination === 'SHIP_CARGO') {
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const maxSlots = getShipCargoCapacity(activeShip, state);
    const addedRes = addSpecimenPodToShipHold(
      activeShip.cargo,
      maxSlots,
      enclosure.specimen,
    );
    if (!addedRes.added) {
      return { nextState: state, repodded: false, reason: 'CARGO_FULL' };
    }
    nextHangarShips = state.hangarShips.map((s) =>
      s.id === activeShip.id ? { ...s, cargo: addedRes.nextCargo } : s,
    );
  } else {
    nextStoredSpecimens.push({ ...enclosure.specimen });
  }

  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  let totalBioHarvests = terrarium.totalBioHarvests;
  if (enclosure.pendingHarvestQuantity > 0) {
    nextWarehouse[enclosure.pendingHarvestItemId] =
      (nextWarehouse[enclosure.pendingHarvestItemId] ?? 0) +
      enclosure.pendingHarvestQuantity;
    totalBioHarvests += enclosure.pendingHarvestQuantity;
  }

  return {
    nextState: {
      ...state,
      hangarShips: nextHangarShips,
      storedSpecimens: nextStoredSpecimens,
      outpostWarehouse: nextWarehouse,
      terrariumState: {
        ...terrarium,
        enclosures: terrarium.enclosures.filter(
          (e) => e.slotIndex !== slotIndex,
        ),
        totalBioHarvests,
      },
    },
    repodded: true,
    specimen: enclosure.specimen,
  };
}

/**
 * Feeds a housed specimen using species-appropriate raw resources from Ship Cargo or Outpost Warehouse.
 */
export function feedTerrariumSpecimen(
  state: UniverseState,
  slotIndex: number,
): {
  nextState: UniverseState;
  fed: boolean;
  reason?: 'NOT_DOCKED' | 'NOT_FOUND' | 'NO_FOOD';
  consumedItemId?: ResourceId;
  newlyUnlockedLivery?: ShipLiveryId | null;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, fed: false, reason: 'NOT_DOCKED' };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure) {
    return { nextState: state, fed: false, reason: 'NOT_FOUND' };
  }

  const foodItemId = resolveAvailableFeedItem(state, enclosure.specimen);
  if (!foodItemId) {
    return { nextState: state, fed: false, reason: 'NO_FOOD' };
  }

  const deducted = deductStationResources(state, [
    { itemId: foodItemId, quantity: 1 },
  ]);

  const nextSatiation = clampStat(
    enclosure.satiation + TERRARIUM_FEED_SATIATION_GAIN,
  );
  const nextVitality = clampStat(
    enclosure.vitality + TERRARIUM_FEED_VITALITY_GAIN,
  );
  const liveryCheck = unlockBioLiveryIfEligible(
    terrarium.unlockedBioLiveries,
    enclosure.specimen,
    nextVitality,
  );

  const nextEnclosures = terrarium.enclosures.map((e) =>
    e.slotIndex === slotIndex
      ? {
          ...e,
          satiation: nextSatiation,
          vitality: nextVitality,
          lastCaredAtWorldTime: state.worldTime,
        }
      : e,
  );

  const updatedState: UniverseState = {
    ...state,
    outpostWarehouse: deducted.nextWarehouse,
    hangarShips: deducted.nextHangarShips,
    terrariumState: {
      ...terrarium,
      enclosures: nextEnclosures,
      unlockedBioLiveries: liveryCheck.nextUnlocked,
      totalCareActions: terrarium.totalCareActions + 1,
    },
  };

  return {
    nextState: grantStateXp(updatedState, 'EXPLORATION', 15),
    fed: true,
    consumedItemId: foodItemId,
    newlyUnlockedLivery: liveryCheck.newlyUnlocked,
  };
}

/**
 * Calibrates a Terrarium enclosure's containment field to restore Environment Stability and Vitality.
 */
export function calibrateTerrariumHabitat(
  state: UniverseState,
  slotIndex: number,
): {
  nextState: UniverseState;
  calibrated: boolean;
  reason?: 'NOT_DOCKED' | 'NOT_FOUND';
  newlyUnlockedLivery?: ShipLiveryId | null;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, calibrated: false, reason: 'NOT_DOCKED' };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure) {
    return { nextState: state, calibrated: false, reason: 'NOT_FOUND' };
  }

  const nextStability = clampStat(
    enclosure.environmentStability + TERRARIUM_CALIBRATE_STABILITY_GAIN,
  );
  const nextVitality = clampStat(
    enclosure.vitality + TERRARIUM_CALIBRATE_VITALITY_GAIN,
  );
  const liveryCheck = unlockBioLiveryIfEligible(
    terrarium.unlockedBioLiveries,
    enclosure.specimen,
    nextVitality,
  );

  const nextEnclosures = terrarium.enclosures.map((e) =>
    e.slotIndex === slotIndex
      ? {
          ...e,
          environmentStability: nextStability,
          vitality: nextVitality,
          lastCaredAtWorldTime: state.worldTime,
        }
      : e,
  );

  const updatedState: UniverseState = {
    ...state,
    terrariumState: {
      ...terrarium,
      enclosures: nextEnclosures,
      unlockedBioLiveries: liveryCheck.nextUnlocked,
      totalCareActions: terrarium.totalCareActions + 1,
    },
  };

  return {
    nextState: grantStateXp(updatedState, 'EXPLORATION', 10),
    calibrated: true,
    newlyUnlockedLivery: liveryCheck.newlyUnlocked,
  };
}

/**
 * Collects pending passive bio-yields from a single enclosure into the Outpost Warehouse or active Ship Cargo.
 */
export function collectTerrariumHarvest(
  state: UniverseState,
  slotIndex: number,
  destination: 'WAREHOUSE' | 'SHIP_CARGO' = 'WAREHOUSE',
): {
  nextState: UniverseState;
  collected: number;
  itemId: string | null;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, collected: 0, itemId: null };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure || enclosure.pendingHarvestQuantity <= 0) {
    return { nextState: state, collected: 0, itemId: null };
  }

  const itemId = enclosure.pendingHarvestItemId;
  const qty = enclosure.pendingHarvestQuantity;
  let nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  let nextHangarShips = state.hangarShips;
  let collected = qty;

  if (destination === 'SHIP_CARGO') {
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const maxSlots = getShipCargoCapacity(activeShip, state);
    const res = addItemToShipHold(activeShip.cargo, maxSlots, itemId, qty);
    if (res.added <= 0) {
      return { nextState: state, collected: 0, itemId };
    }
    collected = res.added;
    nextHangarShips = state.hangarShips.map((s) =>
      s.id === activeShip.id ? { ...s, cargo: res.nextCargo } : s,
    );
  } else {
    nextWarehouse[itemId] = (nextWarehouse[itemId] ?? 0) + qty;
  }

  const remaining = Math.max(0, qty - collected);
  const nextEnclosures = terrarium.enclosures.map((e) =>
    e.slotIndex === slotIndex
      ? { ...e, pendingHarvestQuantity: remaining }
      : e,
  );

  const updatedState: UniverseState = {
    ...state,
    hangarShips: nextHangarShips,
    outpostWarehouse: nextWarehouse,
    terrariumState: {
      ...terrarium,
      enclosures: nextEnclosures,
      totalBioHarvests: terrarium.totalBioHarvests + collected,
    },
  };

  return {
    nextState: grantStateXp(updatedState, 'EXPLORATION', collected * 12),
    collected,
    itemId,
  };
}

/**
 * Collects all pending passive bio-yields across every housed specimen into the Outpost Warehouse.
 */
export function collectAllTerrariumHarvests(state: UniverseState): {
  nextState: UniverseState;
  totalCollected: number;
  enclosuresCollected: number;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, totalCollected: 0, enclosuresCollected: 0 };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const ready = terrarium.enclosures.filter((e) => e.pendingHarvestQuantity > 0);
  if (ready.length === 0) {
    return { nextState: state, totalCollected: 0, enclosuresCollected: 0 };
  }

  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  let totalCollected = 0;

  for (const enc of ready) {
    nextWarehouse[enc.pendingHarvestItemId] =
      (nextWarehouse[enc.pendingHarvestItemId] ?? 0) +
      enc.pendingHarvestQuantity;
    totalCollected += enc.pendingHarvestQuantity;
  }

  const nextEnclosures = terrarium.enclosures.map((e) =>
    e.pendingHarvestQuantity > 0 ? { ...e, pendingHarvestQuantity: 0 } : e,
  );

  const updatedState: UniverseState = {
    ...state,
    outpostWarehouse: nextWarehouse,
    terrariumState: {
      ...terrarium,
      enclosures: nextEnclosures,
      totalBioHarvests: terrarium.totalBioHarvests + totalCollected,
    },
  };

  return {
    nextState: grantStateXp(updatedState, 'EXPLORATION', totalCollected * 12),
    totalCollected,
    enclosuresCollected: ready.length,
  };
}
