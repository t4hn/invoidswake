import type {
  ActivePheromoneLureState,
  ResourceId,
  ShipLiveryId,
  StasisSpecimenMetadata,
  StationBuildCostItem,
  TerrariumEnclosure,
  TerrariumMoodStatus,
  TerrariumState,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import { spawnLuredWildlifeNearShip } from './ecology';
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
import { getCurrentSector } from './sectorCache';
import { getActiveOwnedShip } from './ships';
import { getStationDeckLevel } from './stationModifiers';
import {
  BIO_NUTRIENT_CONCENTRATE_ITEM_ID,
  PHEROMONE_LURE_ITEM_ID,
  STASIS_SPECIMEN_POD_ITEM_ID,
  sanitizeSpecimenNickname,
  sanitizeStasisSpecimenMetadata,
} from './xenobiology';

export const TERRARIUM_DORMANT_FLOOR = 15;
export const TERRARIUM_THRIVING_VITALITY_THRESHOLD = 70;
export const TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE = 12;

export const TERRARIUM_PRIME_BOND_THRESHOLD = 100;
export const TERRARIUM_PRIME_HARVEST_BONUS = 0.25;
export const TERRARIUM_BOND_GAIN_PER_SEC_THRIVING = 0.08;
export const TERRARIUM_BIO_STIM_COOLDOWN_SEC = 45;
export const TERRARIUM_BIO_STIM_VITALITY_GAIN = 16;
export const TERRARIUM_BIO_STIM_BOND_GAIN = 10;

export const PHEROMONE_LURE_DURATION_SEC = 180;
export const PHEROMONE_LURE_RARE_MORPH_MULTIPLIER = 2.5;
export const PHEROMONE_LURE_ENCOUNTER_BONUS = 0.5;

/** Gentle per-second decay rates so specimens never die and require low-stress check-ins. */
export const TERRARIUM_SATIATION_DECAY_PER_SEC = 0.045;
export const TERRARIUM_STABILITY_DECAY_PER_SEC = 0.035;
export const TERRARIUM_VITALITY_DRIFT_PER_SEC = 0.06;

export const TERRARIUM_FEED_SATIATION_GAIN = 34;
export const TERRARIUM_FEED_VITALITY_GAIN = 14;
export const TERRARIUM_FEED_BOND_GAIN = 4;

export const TERRARIUM_PREFERRED_FEED_SATIATION_GAIN = 44;
export const TERRARIUM_PREFERRED_FEED_VITALITY_GAIN = 26;
export const TERRARIUM_PREFERRED_FEED_BOND_GAIN = 10;

export const TERRARIUM_CALIBRATE_STABILITY_GAIN = 42;
export const TERRARIUM_CALIBRATE_VITALITY_GAIN = 14;
export const TERRARIUM_CALIBRATE_BOND_GAIN = 5;

export const TERRARIUM_CONCENTRATE_BOND_GAIN = 18;

export const TERRARIUM_BASE_HARVEST_CYCLE_SEC = 90;

export const BIO_TERRARIUM_LIVERY_IDS: readonly ShipLiveryId[] = [
  'BIOLUME_CYAN',
  'SOLAR_AUREATE',
  'ABYSSAL_ALBINO',
  'NEBULA_PRISM',
  'VOID_EMERALD',
];

const VALID_BIO_LIVERY_SET = new Set<string>(BIO_TERRARIUM_LIVERY_IDS);

export interface SpecimenDietSpec {
  /** Preferred favorite raw resource granting bonus Vitality & Bond. */
  primaryItemId: ResourceId;
  /** Generic acceptable fallback raw resources. */
  fallbackItemIds: readonly ResourceId[];
  dietLabel: string;
  favoriteHint: string;
}

export type BioSynthesisRecipeId =
  | 'bio_nutrient_concentrate'
  | 'pheromone_lure'
  | 'livery_nebula_prism'
  | 'livery_void_emerald';

export interface BioSynthesisRecipe {
  id: BioSynthesisRecipeId;
  name: string;
  subtitle: string;
  description: string;
  kind: 'ITEM' | 'LIVERY';
  outputItemId?: string;
  outputQuantity?: number;
  unlockLiveryId?: ShipLiveryId;
  inputs: readonly StationBuildCostItem[];
  accentColor: string;
}

export const BIO_SYNTHESIS_RECIPES: readonly BioSynthesisRecipe[] = [
  {
    id: 'bio_nutrient_concentrate',
    name: 'Bio-Nutrient Concentrate',
    subtitle: 'Full Care & Bond Boost Vial',
    description:
      'Restores 100% Satiation & 100% Vitality and grants +18 Bond to any housed Terrarium specimen.',
    kind: 'ITEM',
    outputItemId: BIO_NUTRIENT_CONCENTRATE_ITEM_ID,
    outputQuantity: 1,
    inputs: [
      { itemId: 'aether_gel', quantity: 2 },
      { itemId: 'hive_resin', quantity: 1 },
    ],
    accentColor: '#34D399',
  },
  {
    id: 'pheromone_lure',
    name: 'Pheromone Stasis Lure',
    subtitle: 'Deep-Space Wildlife & Rare Morph Attractor',
    description:
      'Activate from Ship Cargo in deep space to attract nearby wildlife and boost rare/apex color-morph odds (2.5×) for 3 minutes.',
    kind: 'ITEM',
    outputItemId: PHEROMONE_LURE_ITEM_ID,
    outputQuantity: 1,
    inputs: [
      { itemId: 'manta_scale', quantity: 2 },
      { itemId: 'leviathan_spores', quantity: 1 },
      { itemId: 'aether_gel', quantity: 1 },
    ],
    accentColor: '#E879F9',
  },
  {
    id: 'livery_nebula_prism',
    name: 'Nebula Prism Hull Dye',
    subtitle: 'Exotic Bio-Luminescent Ship Livery',
    description:
      'Permanently unlocks the refractive violet-cyan Nebula Prism bio-livery for all fleet ships at the Shipyard.',
    kind: 'LIVERY',
    unlockLiveryId: 'NEBULA_PRISM',
    inputs: [
      { itemId: 'leviathan_spores', quantity: 3 },
      { itemId: 'aether_gel', quantity: 3 },
      { itemId: 'manta_scale', quantity: 2 },
    ],
    accentColor: '#A855F7',
  },
  {
    id: 'livery_void_emerald',
    name: 'Void Emerald Hull Dye',
    subtitle: 'Exotic Bio-Luminescent Ship Livery',
    description:
      'Permanently unlocks the abyssal-emerald phosphor Void Emerald bio-livery for all fleet ships at the Shipyard.',
    kind: 'LIVERY',
    unlockLiveryId: 'VOID_EMERALD',
    inputs: [
      { itemId: 'hive_resin', quantity: 3 },
      { itemId: 'leviathan_spores', quantity: 3 },
      { itemId: 'aether_gel', quantity: 2 },
    ],
    accentColor: '#10B981',
  },
];

export function getBioSynthesisRecipe(
  recipeId: BioSynthesisRecipeId,
): BioSynthesisRecipe | null {
  return BIO_SYNTHESIS_RECIPES.find((r) => r.id === recipeId) ?? null;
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
 * Maps a specimen to its species-appropriate preferred & acceptable raw diet
 * consumed from Ship Cargo or Outpost Warehouse.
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
        fallbackItemIds: ['helium', 'water_ice'],
        dietLabel: 'Solar Plasma / Hydrogen',
        favoriteHint: 'Prefers Hydrogen (Solar Plasma)',
      };
    case 'ASTEROID_SWARMER':
    case 'VOID_MITE':
    case 'CRAG_LEECH':
    case 'RIFT_STALKER':
      return {
        primaryItemId: 'iron_ore',
        fallbackItemIds: ['nickel_ore', 'copper_ore'],
        dietLabel: 'Ferrite / Nickel Lithovore',
        favoriteHint: 'Prefers Iron Ore (Ferrite)',
      };
    case 'VOID_LEVIATHAN':
    case 'ABYSSAL_HYDRA':
    case 'SPORE_MEDUSA':
      return {
        primaryItemId: 'ammonia_ice',
        fallbackItemIds: ['water_ice', 'methane_ice'],
        dietLabel: 'Cryo Volatiles / Aether Organics',
        favoriteHint: 'Prefers Ammonia Ice (Deep-Void Cryo)',
      };
    default:
      return {
        primaryItemId: 'water_ice',
        fallbackItemIds: ['ammonia_ice', 'methane_ice'],
        dietLabel: 'Cryo Ice / Aether Mist',
        favoriteHint: 'Prefers Water Ice (Cryo Mist)',
      };
  }
}

/**
 * Resolves the first available raw feed item in Ship Cargo or Outpost Warehouse for a specimen,
 * prioritizing its preferred favorite feed first.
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
  const morphText =
    `${specimen.colorMorphId} ${specimen.colorMorphLabel}`.toLowerCase();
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

export function isPrimeSpecimen(
  enclosure: Pick<TerrariumEnclosure, 'bond'>,
): boolean {
  return (enclosure.bond ?? 0) >= TERRARIUM_PRIME_BOND_THRESHOLD;
}

export function getBioStimCooldownRemaining(
  enclosure: Pick<TerrariumEnclosure, 'lastBioStimAtWorldTime'>,
  worldTime: number,
): number {
  const last = enclosure.lastBioStimAtWorldTime;
  if (typeof last !== 'number' || !Number.isFinite(last) || last < 0) {
    return 0;
  }
  return Math.max(0, TERRARIUM_BIO_STIM_COOLDOWN_SEC - (worldTime - last));
}

export function getSpecimenHarvestRateMultiplier(
  specimen: Pick<StasisSpecimenMetadata, 'sizeClass' | 'variantRarity'>,
  prime = false,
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
  const primeMult = prime ? 1 + TERRARIUM_PRIME_HARVEST_BONUS : 1.0;
  return sizeMult * rarityMult * primeMult;
}

function clampStat(value: number): number {
  if (!Number.isFinite(value)) return TERRARIUM_DORMANT_FLOOR;
  return Math.max(TERRARIUM_DORMANT_FLOOR, Math.min(100, value));
}

function clampBond(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(TERRARIUM_PRIME_BOND_THRESHOLD, value));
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

export function sanitizeActivePheromoneLure(
  raw: unknown,
): ActivePheromoneLureState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const remainingSeconds =
    typeof rec.remainingSeconds === 'number' &&
    Number.isFinite(rec.remainingSeconds)
      ? Math.max(0, Math.min(600, rec.remainingSeconds))
      : 0;
  if (remainingSeconds <= 0) return null;
  const durationSeconds =
    typeof rec.durationSeconds === 'number' &&
    Number.isFinite(rec.durationSeconds)
      ? Math.max(remainingSeconds, Math.min(600, rec.durationSeconds))
      : PHEROMONE_LURE_DURATION_SEC;
  const rareMorphMultiplier =
    typeof rec.rareMorphMultiplier === 'number' &&
    Number.isFinite(rec.rareMorphMultiplier)
      ? Math.max(1, Math.min(5, rec.rareMorphMultiplier))
      : PHEROMONE_LURE_RARE_MORPH_MULTIPLIER;
  const encounterBonus =
    typeof rec.encounterBonus === 'number' &&
    Number.isFinite(rec.encounterBonus)
      ? Math.max(0, Math.min(2, rec.encounterBonus))
      : PHEROMONE_LURE_ENCOUNTER_BONUS;
  const activatedSectorKey =
    typeof rec.activatedSectorKey === 'string' &&
    rec.activatedSectorKey.trim().length > 0
      ? rec.activatedSectorKey.trim().slice(0, 32)
      : '16,16';
  return {
    remainingSeconds,
    durationSeconds,
    rareMorphMultiplier,
    encounterBonus,
    activatedSectorKey,
  };
}

export function tickPheromoneLure(
  lure: ActivePheromoneLureState | null | undefined,
  dt: number,
): ActivePheromoneLureState | null {
  if (!lure || lure.remainingSeconds <= 0) return null;
  if (dt <= 0) return lure;
  const nextRemaining = lure.remainingSeconds - dt;
  if (nextRemaining <= 0) return null;
  return {
    ...lure,
    remainingSeconds: nextRemaining,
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
      const lastBioStimAtWorldTime =
        typeof entry.lastBioStimAtWorldTime === 'number' &&
        Number.isFinite(entry.lastBioStimAtWorldTime)
          ? entry.lastBioStimAtWorldTime
          : undefined;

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
        bond: clampBond(typeof entry.bond === 'number' ? entry.bond : 0),
        ...(lastBioStimAtWorldTime !== undefined
          ? { lastBioStimAtWorldTime }
          : {}),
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
 * - Steadily grows Bond/Affinity while Vitality >= 70 (Prime Specimen at 100 grants +25% shed rate).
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

    const currentBond = clampBond(enc.bond ?? 0);
    const nextBond =
      nextVitality >= TERRARIUM_THRIVING_VITALITY_THRESHOLD
        ? clampBond(currentBond + TERRARIUM_BOND_GAIN_PER_SEC_THRIVING * dt)
        : currentBond;

    const prime = nextBond >= TERRARIUM_PRIME_BOND_THRESHOLD;

    let nextProgress = enc.harvestProgress;
    let nextPending = enc.pendingHarvestQuantity;

    if (
      nextVitality >= TERRARIUM_THRIVING_VITALITY_THRESHOLD &&
      nextPending < TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE
    ) {
      const rateMult = getSpecimenHarvestRateMultiplier(enc.specimen, prime);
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
      bond: nextBond,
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
    bond: 0,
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
 * Assigns or clears a custom nickname on a housed Terrarium specimen (persisted across re-podding & saves).
 */
export function renameTerrariumSpecimen(
  state: UniverseState,
  slotIndex: number,
  rawNickname: string,
): {
  nextState: UniverseState;
  renamed: boolean;
  nickname?: string;
} {
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure) {
    return { nextState: state, renamed: false };
  }
  const cleanNick = sanitizeSpecimenNickname(rawNickname);
  const nextSpecimen: StasisSpecimenMetadata = { ...enclosure.specimen };
  if (cleanNick) {
    nextSpecimen.nickname = cleanNick;
  } else {
    delete nextSpecimen.nickname;
  }
  const nextEnclosures = terrarium.enclosures.map((e) =>
    e.slotIndex === slotIndex ? { ...e, specimen: nextSpecimen } : e,
  );
  return {
    nextState: {
      ...state,
      terrariumState: {
        ...terrarium,
        enclosures: nextEnclosures,
      },
    },
    renamed: true,
    nickname: cleanNick,
  };
}

/**
 * Feeds a housed specimen using species-appropriate raw resources from Ship Cargo or Outpost Warehouse.
 * Feeding the specimen's Preferred Feed grants bonus Satiation, Vitality, and Bond.
 */
export function feedTerrariumSpecimen(
  state: UniverseState,
  slotIndex: number,
  requestedItemId?: ResourceId,
): {
  nextState: UniverseState;
  fed: boolean;
  reason?: 'NOT_DOCKED' | 'NOT_FOUND' | 'NO_FOOD';
  consumedItemId?: ResourceId;
  usedPreferredDiet?: boolean;
  bondGain?: number;
  vitalityGain?: number;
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

  const diet = getSpecimenDietSpec(enclosure.specimen);
  const allowedIds: ResourceId[] = [diet.primaryItemId, ...diet.fallbackItemIds];

  let foodItemId: ResourceId | null = null;
  if (
    requestedItemId &&
    allowedIds.includes(requestedItemId) &&
    getAvailableStationItemCount(state, requestedItemId) >= 1
  ) {
    foodItemId = requestedItemId;
  } else {
    foodItemId = resolveAvailableFeedItem(state, enclosure.specimen);
  }

  if (!foodItemId) {
    return { nextState: state, fed: false, reason: 'NO_FOOD' };
  }

  const deducted = deductStationResources(state, [
    { itemId: foodItemId, quantity: 1 },
  ]);

  const usedPreferredDiet = foodItemId === diet.primaryItemId;
  const satiationGain = usedPreferredDiet
    ? TERRARIUM_PREFERRED_FEED_SATIATION_GAIN
    : TERRARIUM_FEED_SATIATION_GAIN;
  const vitalityGain = usedPreferredDiet
    ? TERRARIUM_PREFERRED_FEED_VITALITY_GAIN
    : TERRARIUM_FEED_VITALITY_GAIN;
  const bondGain = usedPreferredDiet
    ? TERRARIUM_PREFERRED_FEED_BOND_GAIN
    : TERRARIUM_FEED_BOND_GAIN;

  const nextSatiation = clampStat(enclosure.satiation + satiationGain);
  const nextVitality = clampStat(enclosure.vitality + vitalityGain);
  const nextBond = clampBond((enclosure.bond ?? 0) + bondGain);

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
          bond: nextBond,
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
    nextState: grantStateXp(
      updatedState,
      'EXPLORATION',
      usedPreferredDiet ? 22 : 15,
    ),
    fed: true,
    consumedItemId: foodItemId,
    usedPreferredDiet,
    bondGain,
    vitalityGain,
    newlyUnlockedLivery: liveryCheck.newlyUnlocked,
  };
}

/**
 * Calibrates a Terrarium enclosure's containment field to restore Environment Stability, Vitality, and Bond.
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
  const nextBond = clampBond(
    (enclosure.bond ?? 0) + TERRARIUM_CALIBRATE_BOND_GAIN,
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
          bond: nextBond,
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
 * Interactive Bio-Stim Enrichment pulse on a short cooldown to boost Vitality / Mood and Bond.
 */
export function enrichTerrariumSpecimen(
  state: UniverseState,
  slotIndex: number,
): {
  nextState: UniverseState;
  enriched: boolean;
  reason?: 'NOT_DOCKED' | 'NOT_FOUND' | 'COOLDOWN';
  cooldownRemaining?: number;
  newlyUnlockedLivery?: ShipLiveryId | null;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, enriched: false, reason: 'NOT_DOCKED' };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure) {
    return { nextState: state, enriched: false, reason: 'NOT_FOUND' };
  }

  const remaining = getBioStimCooldownRemaining(enclosure, state.worldTime);
  if (remaining > 0) {
    return {
      nextState: state,
      enriched: false,
      reason: 'COOLDOWN',
      cooldownRemaining: remaining,
    };
  }

  const nextVitality = clampStat(
    enclosure.vitality + TERRARIUM_BIO_STIM_VITALITY_GAIN,
  );
  const nextBond = clampBond(
    (enclosure.bond ?? 0) + TERRARIUM_BIO_STIM_BOND_GAIN,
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
          vitality: nextVitality,
          bond: nextBond,
          lastCaredAtWorldTime: state.worldTime,
          lastBioStimAtWorldTime: state.worldTime,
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
    nextState: grantStateXp(updatedState, 'EXPLORATION', 12),
    enriched: true,
    newlyUnlockedLivery: liveryCheck.newlyUnlocked,
  };
}

/**
 * Applies a synthesized Bio-Nutrient Concentrate to restore 100% Satiation, 100% Vitality, and +18 Bond.
 */
export function applyBioNutrientConcentrate(
  state: UniverseState,
  slotIndex: number,
): {
  nextState: UniverseState;
  applied: boolean;
  reason?: 'NOT_DOCKED' | 'NOT_FOUND' | 'NO_CONCENTRATE';
  newlyUnlockedLivery?: ShipLiveryId | null;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, applied: false, reason: 'NOT_DOCKED' };
  }
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const enclosure = terrarium.enclosures.find((e) => e.slotIndex === slotIndex);
  if (!enclosure) {
    return { nextState: state, applied: false, reason: 'NOT_FOUND' };
  }

  // Consume 1x bio_nutrient_concentrate from Warehouse first, else active Ship Cargo
  let nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  let nextHangarShips = state.hangarShips;
  const whCount = nextWarehouse[BIO_NUTRIENT_CONCENTRATE_ITEM_ID] ?? 0;

  if (whCount >= 1) {
    if (whCount === 1) {
      delete nextWarehouse[BIO_NUTRIENT_CONCENTRATE_ITEM_ID];
    } else {
      nextWarehouse[BIO_NUTRIENT_CONCENTRATE_ITEM_ID] = whCount - 1;
    }
  } else {
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const cargoIdx = activeShip.cargo.findIndex(
      (s) => s.itemId === BIO_NUTRIENT_CONCENTRATE_ITEM_ID && s.quantity >= 1,
    );
    if (cargoIdx < 0) {
      return { nextState: state, applied: false, reason: 'NO_CONCENTRATE' };
    }
    const nextCargo = activeShip.cargo
      .map((s, idx) =>
        idx === cargoIdx ? { ...s, quantity: s.quantity - 1 } : s,
      )
      .filter((s) => s.quantity > 0);
    nextHangarShips = state.hangarShips.map((s) =>
      s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
    );
  }

  const nextBond = clampBond(
    (enclosure.bond ?? 0) + TERRARIUM_CONCENTRATE_BOND_GAIN,
  );
  const liveryCheck = unlockBioLiveryIfEligible(
    terrarium.unlockedBioLiveries,
    enclosure.specimen,
    100,
  );

  const nextEnclosures = terrarium.enclosures.map((e) =>
    e.slotIndex === slotIndex
      ? {
          ...e,
          satiation: 100,
          vitality: 100,
          bond: nextBond,
          lastCaredAtWorldTime: state.worldTime,
        }
      : e,
  );

  const updatedState: UniverseState = {
    ...state,
    outpostWarehouse: nextWarehouse,
    hangarShips: nextHangarShips,
    terrariumState: {
      ...terrarium,
      enclosures: nextEnclosures,
      unlockedBioLiveries: liveryCheck.nextUnlocked,
      totalCareActions: terrarium.totalCareActions + 1,
    },
  };

  return {
    nextState: grantStateXp(updatedState, 'EXPLORATION', 30),
    applied: true,
    newlyUnlockedLivery: liveryCheck.newlyUnlocked,
  };
}

/**
 * Synthesizes a Bio-Synthesis recipe inside the Bio Terrarium deck using harvested xenobiology compounds.
 */
export function synthesizeTerrariumRecipe(
  state: UniverseState,
  recipeId: BioSynthesisRecipeId,
): {
  nextState: UniverseState;
  synthesized: boolean;
  reason?:
    | 'NOT_DOCKED'
    | 'DECK_LOCKED'
    | 'UNKNOWN_RECIPE'
    | 'ALREADY_UNLOCKED'
    | 'INSUFFICIENT_MATERIALS';
  recipe?: BioSynthesisRecipe;
  depositedTo?: 'WAREHOUSE' | 'SHIP_CARGO' | 'LIVERY';
} {
  if (!state.ship.isDocked) {
    return { nextState: state, synthesized: false, reason: 'NOT_DOCKED' };
  }
  const deckLevel = getStationDeckLevel(state, 'BIO_TERRARIUM');
  if (deckLevel < 1) {
    return { nextState: state, synthesized: false, reason: 'DECK_LOCKED' };
  }
  const recipe = getBioSynthesisRecipe(recipeId);
  if (!recipe) {
    return { nextState: state, synthesized: false, reason: 'UNKNOWN_RECIPE' };
  }

  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  if (
    recipe.kind === 'LIVERY' &&
    recipe.unlockLiveryId &&
    terrarium.unlockedBioLiveries.includes(recipe.unlockLiveryId)
  ) {
    return {
      nextState: state,
      synthesized: false,
      reason: 'ALREADY_UNLOCKED',
      recipe,
    };
  }

  for (const req of recipe.inputs) {
    if (getAvailableStationItemCount(state, req.itemId) < req.quantity) {
      return {
        nextState: state,
        synthesized: false,
        reason: 'INSUFFICIENT_MATERIALS',
        recipe,
      };
    }
  }

  const deducted = deductStationResources(state, recipe.inputs);
  let nextWarehouse: WarehouseInventory = { ...deducted.nextWarehouse };
  let nextHangarShips = deducted.nextHangarShips;
  let nextUnlocked = [...terrarium.unlockedBioLiveries];
  let depositedTo: 'WAREHOUSE' | 'SHIP_CARGO' | 'LIVERY' = 'WAREHOUSE';

  if (recipe.kind === 'LIVERY' && recipe.unlockLiveryId) {
    nextUnlocked.push(recipe.unlockLiveryId);
    depositedTo = 'LIVERY';
  } else if (recipe.outputItemId) {
    const qty = recipe.outputQuantity ?? 1;
    // Place Pheromone Stasis Lure directly into Ship Cargo when a slot is available for immediate flight deployment
    if (recipe.outputItemId === PHEROMONE_LURE_ITEM_ID) {
      const activeShip = getActiveOwnedShip(
        nextHangarShips,
        state.activeShipId,
      );
      const maxSlots = getShipCargoCapacity(activeShip, state);
      const added = addItemToShipHold(
        activeShip.cargo,
        maxSlots,
        recipe.outputItemId,
        qty,
      );
      if (added.added === qty) {
        nextHangarShips = nextHangarShips.map((s) =>
          s.id === activeShip.id ? { ...s, cargo: added.nextCargo } : s,
        );
        depositedTo = 'SHIP_CARGO';
      } else {
        nextWarehouse[recipe.outputItemId] =
          (nextWarehouse[recipe.outputItemId] ?? 0) + qty;
        depositedTo = 'WAREHOUSE';
      }
    } else {
      nextWarehouse[recipe.outputItemId] =
        (nextWarehouse[recipe.outputItemId] ?? 0) + qty;
      depositedTo = 'WAREHOUSE';
    }
  }

  const updatedState: UniverseState = {
    ...state,
    outpostWarehouse: nextWarehouse,
    hangarShips: nextHangarShips,
    terrariumState: {
      ...terrarium,
      unlockedBioLiveries: nextUnlocked,
    },
  };

  return {
    nextState: grantStateXp(
      updatedState,
      'EXPLORATION',
      recipe.kind === 'LIVERY' ? 85 : 35,
    ),
    synthesized: true,
    recipe,
    depositedTo,
  };
}

/**
 * Activates a Pheromone Stasis Lure from the active ship's Cargo Hold:
 * - Grants a timed regional wildlife & rare color-morph encounter boost (180s, 2.5× rare morph weights).
 * - Immediately attracts 2 nearby spaceborne wildlife specimens with boosted rare-morph odds into the current sector.
 */
export function activatePheromoneLure(state: UniverseState): {
  nextState: UniverseState;
  activated: boolean;
  reason?: 'NO_LURE';
  attractedCount: number;
} {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const cargoIdx = activeShip.cargo.findIndex(
    (s) => s.itemId === PHEROMONE_LURE_ITEM_ID && s.quantity >= 1,
  );
  if (cargoIdx < 0) {
    return { nextState: state, activated: false, reason: 'NO_LURE', attractedCount: 0 };
  }

  const nextCargo = activeShip.cargo
    .map((s, idx) =>
      idx === cargoIdx ? { ...s, quantity: s.quantity - 1 } : s,
    )
    .filter((s) => s.quantity > 0);
  const nextHangarShips = state.hangarShips.map((s) =>
    s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
  );

  const sector = getCurrentSector(state);
  const lured = spawnLuredWildlifeNearShip(
    state.ecology,
    sector,
    state.ship,
    state.worldTime,
    PHEROMONE_LURE_RARE_MORPH_MULTIPLIER,
  );

  const activeLure: ActivePheromoneLureState = {
    remainingSeconds: PHEROMONE_LURE_DURATION_SEC,
    durationSeconds: PHEROMONE_LURE_DURATION_SEC,
    rareMorphMultiplier: PHEROMONE_LURE_RARE_MORPH_MULTIPLIER,
    encounterBonus: PHEROMONE_LURE_ENCOUNTER_BONUS,
    activatedSectorKey: sector.key,
  };

  return {
    nextState: {
      ...state,
      hangarShips: nextHangarShips,
      ecology: lured.nextEcology,
      activePheromoneLure: activeLure,
    },
    activated: true,
    attractedCount: lured.spawnedCount,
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
