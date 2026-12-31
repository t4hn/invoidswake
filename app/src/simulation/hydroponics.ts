import {
  HydroponicsCropId,
  HydroponicsGrowBed,
  HydroponicsQualityTier,
  HydroponicsState,
  ResourceRarity,
  StationBuildCostItem,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import type { InventoryItemDefinition } from './inventory';
import { hashStringToSeed, SeededRng } from './prng';
import { awardProgressionXp } from './progression';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getStationModifiers } from './stationModifiers';

export interface HydroponicsCropDefinition {
  id: HydroponicsCropId;
  name: string;
  shortCode: string;
  tier: 1 | 2 | 3;
  growDurationSeconds: number;
  inputs: readonly StationBuildCostItem[];
  baseTradeValue: number;
  xpReward: number;
  accentColor: string;
  summary: string;
  description: string;
}

export const HYDROPONICS_CROPS: readonly HydroponicsCropDefinition[] = [
  {
    id: 'lumen_kelp',
    name: 'Lumen Kelp',
    shortCode: 'L-Klp',
    tier: 1,
    growDurationSeconds: 45,
    inputs: [
      { itemId: 'water_ice', quantity: 2 },
      { itemId: 'verdant_spores', quantity: 1 },
    ],
    baseTradeValue: 65,
    xpReward: 10,
    accentColor: '#34D399',
    summary: 'Fast-growing bioluminescent kelp fronds prized by frontier outposts.',
    description:
      'Nutrient-dense photosynthetic kelp grown in low-G nutrient trays. Reliable starter crop for building botanical mastery.',
  },
  {
    id: 'sunberry_cluster',
    name: 'Sunberry Cluster',
    shortCode: 'S-Bry',
    tier: 1,
    growDurationSeconds: 75,
    inputs: [
      { itemId: 'water_ice', quantity: 3 },
      { itemId: 'verdant_spores', quantity: 1 },
      { itemId: 'copper_ore', quantity: 1 },
    ],
    baseTradeValue: 110,
    xpReward: 18,
    accentColor: '#FB923C',
    summary: 'Sweet citrus-amber berries enriched with trace mineral electrolytes.',
    description:
      'High-vitamin orbital fruit clusters cultivated under full-spectrum solar lamps. Sought after by long-haul merchant crews.',
  },
  {
    id: 'cinder_mint',
    name: 'Cinder-Mint',
    shortCode: 'C-Mnt',
    tier: 2,
    growDurationSeconds: 110,
    inputs: [
      { itemId: 'water_ice', quantity: 3 },
      { itemId: 'verdant_spores', quantity: 1 },
      { itemId: 'ammonia_ice', quantity: 1 },
    ],
    baseTradeValue: 180,
    xpReward: 30,
    accentColor: '#F43F5E',
    summary: 'Aromatic thermal-adapted botanical leaves distilled for stim-teas.',
    description:
      'Nitrogen-fed crimson foliage that thrives in pressurized hydro-mist chambers and commands strong enclave exchange rates.',
  },
  {
    id: 'aether_moss',
    name: 'Aether Moss',
    shortCode: 'A-Mos',
    tier: 2,
    growDurationSeconds: 140,
    inputs: [
      { itemId: 'water_ice', quantity: 4 },
      { itemId: 'verdant_spores', quantity: 1 },
      { itemId: 'helium', quantity: 1 },
    ],
    baseTradeValue: 245,
    xpReward: 42,
    accentColor: '#2DD4BF',
    summary: 'Buoyant micro-filaments grown in helium-buffered mist canopies.',
    description:
      'Silky air-filtering bryophyte valued by luxury habitats and orbital syndicates for bio-scrubbing and culinary infusions.',
  },
  {
    id: 'astral_orchid',
    name: 'Astral Orchid',
    shortCode: 'A-Orc',
    tier: 3,
    growDurationSeconds: 180,
    inputs: [
      { itemId: 'water_ice', quantity: 4 },
      { itemId: 'verdant_spores', quantity: 2 },
      { itemId: 'quantum_crystal', quantity: 1 },
    ],
    baseTradeValue: 420,
    xpReward: 65,
    accentColor: '#38BDF8',
    summary: 'Crystalline-veined zero-G blossom grown over quantum lattice dust.',
    description:
      'Delicate refractive petals that shimmer across ultraviolet bands; collectors and Free Traders pay steep premiums for high-tier specimens.',
  },
  {
    id: 'void_lotus',
    name: 'Void-Lotus',
    shortCode: 'V-Lot',
    tier: 3,
    growDurationSeconds: 240,
    inputs: [
      { itemId: 'water_ice', quantity: 5 },
      { itemId: 'verdant_spores', quantity: 2 },
      { itemId: 'bio_catalyst', quantity: 1 },
    ],
    baseTradeValue: 590,
    xpReward: 95,
    accentColor: '#C084FC',
    summary: 'Apex xenobotanical bloom stabilized with Bio-Resonant Catalyst.',
    description:
      'Masterwork orbital flora suspended in magnetic nutrient fields. Golden specimens are among the rarest trade goods on the frontier.',
  },
];

export const HYDROPONICS_CROP_MAP: Readonly<
  Record<HydroponicsCropId, HydroponicsCropDefinition>
> = Object.fromEntries(
  HYDROPONICS_CROPS.map((crop) => [crop.id, crop]),
) as Record<HydroponicsCropId, HydroponicsCropDefinition>;

export const MAX_FARMING_LEVEL = 10;

/** Cumulative XP required to reach each Farming Level (index 0 = Lv 1, index 9 = Lv 10). */
export const FARMING_LEVEL_XP_THRESHOLDS: readonly number[] = [
  0, // Lv 1
  60, // Lv 2
  160, // Lv 3
  320, // Lv 4
  560, // Lv 5
  900, // Lv 6
  1360, // Lv 7
  1960, // Lv 8
  2720, // Lv 9
  3660, // Lv 10
];

export const HYDROPONICS_QUALITY_MULTIPLIER: Readonly<
  Record<HydroponicsQualityTier, number>
> = {
  STANDARD: 1.0,
  RARE: 2.5,
  GOLDEN: 6.0,
};

export function getHydroponicsItemId(
  cropId: HydroponicsCropId,
  quality: HydroponicsQualityTier,
): string {
  if (quality === 'RARE') return `${cropId}_rare`;
  if (quality === 'GOLDEN') return `${cropId}_golden`;
  return cropId;
}

function buildHydroponicsItemRegistry(): {
  registry: Record<string, InventoryItemDefinition>;
  tradeValues: Record<string, number>;
  metaByItemId: Record<
    string,
    { cropId: HydroponicsCropId; quality: HydroponicsQualityTier }
  >;
} {
  const registry: Record<string, InventoryItemDefinition> = {};
  const tradeValues: Record<string, number> = {};
  const metaByItemId: Record<
    string,
    { cropId: HydroponicsCropId; quality: HydroponicsQualityTier }
  > = {};

  for (const crop of HYDROPONICS_CROPS) {
    const standardRarity: ResourceRarity =
      crop.tier === 3 ? 'RARE' : crop.tier === 2 ? 'UNCOMMON' : 'COMMON';
    const rareRarity: ResourceRarity = crop.tier === 3 ? 'EXOTIC' : 'RARE';

    const variants: Array<{
      quality: HydroponicsQualityTier;
      id: string;
      name: string;
      shortCode: string;
      rarity: ResourceRarity;
      accentColor: string;
      description: string;
    }> = [
      {
        quality: 'STANDARD',
        id: getHydroponicsItemId(crop.id, 'STANDARD'),
        name: crop.name,
        shortCode: crop.shortCode,
        rarity: standardRarity,
        accentColor: crop.accentColor,
        description: `${crop.description} Sell to Free Traders or NPC Outposts for Credits.`,
      },
      {
        quality: 'RARE',
        id: getHydroponicsItemId(crop.id, 'RARE'),
        name: `Rare ${crop.name}`,
        shortCode: `${crop.shortCode}+`,
        rarity: rareRarity,
        accentColor: '#38BDF8',
        description: `Rare-grade harvest of ${crop.name} exhibiting exceptional vigor and purity. Fetches 2.5× Credits from traders.`,
      },
      {
        quality: 'GOLDEN',
        id: getHydroponicsItemId(crop.id, 'GOLDEN'),
        name: `Golden ${crop.name}`,
        shortCode: `${crop.shortCode}★`,
        rarity: 'EXOTIC',
        accentColor: '#FACC15',
        description: `Lustrous golden/shiny specimen of ${crop.name} prized by frontier collectors. Fetches 6× Credits from traders.`,
      },
    ];

    for (const v of variants) {
      registry[v.id] = {
        id: v.id,
        name: v.name,
        shortCode: v.shortCode,
        category: 'HYDROPONICS',
        rarity: v.rarity,
        unitVolume: 0.5,
        maxStackSize: 50,
        accentColor: v.accentColor,
        description: v.description,
      };
      tradeValues[v.id] = Math.round(
        crop.baseTradeValue * HYDROPONICS_QUALITY_MULTIPLIER[v.quality],
      );
      metaByItemId[v.id] = { cropId: crop.id, quality: v.quality };
    }
  }

  return { registry, tradeValues, metaByItemId };
}

const BUILT_HYDROPONICS = buildHydroponicsItemRegistry();

export const HYDROPONICS_ITEM_REGISTRY: Readonly<
  Record<string, InventoryItemDefinition>
> = BUILT_HYDROPONICS.registry;

export const HYDROPONICS_TRADE_VALUES: Readonly<Record<string, number>> =
  BUILT_HYDROPONICS.tradeValues;

export function isValidHydroponicsCropId(
  value: unknown,
): value is HydroponicsCropId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(HYDROPONICS_CROP_MAP, value)
  );
}

export function isValidHydroponicsItemId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(HYDROPONICS_ITEM_REGISTRY, value)
  );
}

export function getHydroponicsItemTradeValue(itemId: string): number | null {
  return HYDROPONICS_TRADE_VALUES[itemId] ?? null;
}

export function getHydroponicsItemMeta(
  itemId: string,
): { cropId: HydroponicsCropId; quality: HydroponicsQualityTier } | null {
  return BUILT_HYDROPONICS.metaByItemId[itemId] ?? null;
}

export function createInitialHydroponicsState(): HydroponicsState {
  return {
    beds: [],
    farmingXp: 0,
    totalHarvests: 0,
    rareHarvests: 0,
    goldenHarvests: 0,
    harvestRollCounter: 0,
  };
}

export function sanitizeHydroponicsState(raw: unknown): HydroponicsState {
  const base = createInitialHydroponicsState();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;

  const beds: HydroponicsGrowBed[] = [];
  const seenIndices = new Set<number>();
  if (Array.isArray(src.beds)) {
    for (const entry of src.beds) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const bedIndex =
        typeof obj.bedIndex === 'number' && Number.isFinite(obj.bedIndex)
          ? Math.trunc(obj.bedIndex)
          : -1;
      if (bedIndex < 0 || bedIndex >= 6 || seenIndices.has(bedIndex)) continue;
      if (!isValidHydroponicsCropId(obj.cropId)) continue;
      const cropDef = HYDROPONICS_CROP_MAP[obj.cropId];
      const totalDurationSeconds =
        typeof obj.totalDurationSeconds === 'number' &&
        Number.isFinite(obj.totalDurationSeconds) &&
        obj.totalDurationSeconds > 0
          ? obj.totalDurationSeconds
          : cropDef.growDurationSeconds;
      const elapsedSeconds =
        typeof obj.elapsedSeconds === 'number' &&
        Number.isFinite(obj.elapsedSeconds)
          ? Math.max(0, Math.min(totalDurationSeconds, obj.elapsedSeconds))
          : 0;
      seenIndices.add(bedIndex);
      beds.push({
        bedIndex,
        cropId: obj.cropId,
        totalDurationSeconds,
        elapsedSeconds,
      });
    }
  }
  beds.sort((a, b) => a.bedIndex - b.bedIndex);

  const nonNegInt = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.trunc(val))
      : 0;

  return {
    beds,
    farmingXp: nonNegInt(src.farmingXp),
    totalHarvests: nonNegInt(src.totalHarvests),
    rareHarvests: nonNegInt(src.rareHarvests),
    goldenHarvests: nonNegInt(src.goldenHarvests),
    harvestRollCounter: nonNegInt(src.harvestRollCounter),
  };
}

export interface FarmingLevelInfo {
  level: number;
  maxLevel: number;
  currentXp: number;
  currentLevelXpFloor: number;
  nextLevelXp: number | null;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressRatio: number;
  speedBonus: number;
  doubleYieldChance: number;
}

export function getFarmingLevelInfo(farmingXp: number): FarmingLevelInfo {
  const safeXp = Math.max(0, Math.floor(farmingXp));
  let level = 1;
  for (let i = FARMING_LEVEL_XP_THRESHOLDS.length - 1; i >= 0; i--) {
    if (safeXp >= FARMING_LEVEL_XP_THRESHOLDS[i]) {
      level = i + 1;
      break;
    }
  }
  const currentLevelXpFloor = FARMING_LEVEL_XP_THRESHOLDS[level - 1] ?? 0;
  const nextLevelXp =
    level < MAX_FARMING_LEVEL ? FARMING_LEVEL_XP_THRESHOLDS[level] : null;
  const xpIntoLevel = safeXp - currentLevelXpFloor;
  const xpNeededForNext =
    nextLevelXp !== null ? Math.max(1, nextLevelXp - currentLevelXpFloor) : 0;
  const progressRatio =
    nextLevelXp !== null
      ? Math.max(0, Math.min(1, xpIntoLevel / xpNeededForNext))
      : 1;

  return {
    level,
    maxLevel: MAX_FARMING_LEVEL,
    currentXp: safeXp,
    currentLevelXpFloor,
    nextLevelXp,
    xpIntoLevel,
    xpNeededForNext,
    progressRatio,
    speedBonus: (level - 1) * 0.02,
    doubleYieldChance: level >= MAX_FARMING_LEVEL ? 0.1 : 0,
  };
}

export interface HydroponicsQualityOdds {
  standardChance: number;
  rareChance: number;
  goldenChance: number;
  effectiveSpeedMultiplier: number;
  doubleYieldChance: number;
}

export function getHydroponicsOdds(
  state: Pick<
    UniverseState,
    'stationDecks' | 'stationPowerAllocation' | 'hydroponicsState'
  >,
): HydroponicsQualityOdds {
  const mods = getStationModifiers(state);
  const lvl = getFarmingLevelInfo(state.hydroponicsState?.farmingXp ?? 0);

  const goldenChance = Math.min(
    0.25,
    0.005 + (lvl.level - 1) * 0.008 + mods.hydroponicsGoldenBonus,
  );
  const rareChance = Math.min(
    0.6,
    0.05 + (lvl.level - 1) * 0.025 + mods.hydroponicsRareBonus,
  );
  const standardChance = Math.max(0, 1 - goldenChance - rareChance);

  return {
    standardChance,
    rareChance,
    goldenChance,
    effectiveSpeedMultiplier: mods.hydroponicsSpeedMultiplier + lvl.speedBonus,
    doubleYieldChance: lvl.doubleYieldChance,
  };
}

export function isHydroponicsBedReady(bed: HydroponicsGrowBed): boolean {
  return bed.elapsedSeconds >= bed.totalDurationSeconds - 0.001;
}

export function getHydroponicsBedRemainingSeconds(
  bed: HydroponicsGrowBed,
  speedMultiplier = 1,
): number {
  const remaining = Math.max(0, bed.totalDurationSeconds - bed.elapsedSeconds);
  return remaining / Math.max(0.1, speedMultiplier);
}

export function tickHydroponicsState(
  hydro: HydroponicsState,
  dt: number,
  speedMultiplier = 1,
): { nextState: HydroponicsState; newlyReadyCount: number } {
  if (dt <= 0 || hydro.beds.length === 0) {
    return { nextState: hydro, newlyReadyCount: 0 };
  }
  const safeSpeed = Math.max(0.1, speedMultiplier);
  let changed = false;
  let newlyReadyCount = 0;

  const nextBeds = hydro.beds.map((bed) => {
    if (isHydroponicsBedReady(bed)) return bed;
    const nextElapsed = Math.min(
      bed.totalDurationSeconds,
      bed.elapsedSeconds + dt * safeSpeed,
    );
    changed = true;
    if (nextElapsed >= bed.totalDurationSeconds - 0.001) {
      newlyReadyCount += 1;
    }
    return { ...bed, elapsedSeconds: nextElapsed };
  });

  if (!changed) {
    return { nextState: hydro, newlyReadyCount: 0 };
  }

  return {
    nextState: {
      ...hydro,
      beds: nextBeds,
    },
    newlyReadyCount,
  };
}

export interface PlantCropResult {
  nextState: UniverseState;
  planted: boolean;
  reason: string | null;
}

export function plantHydroponicsCrop(
  state: UniverseState,
  bedIndex: number,
  cropId: HydroponicsCropId,
): PlantCropResult {
  if (!state.ship.isDocked) {
    return { nextState: state, planted: false, reason: 'Dock at your Home Outpost to plant crops.' };
  }
  const mods = getStationModifiers(state);
  if (!mods.hydroponicsUnlocked) {
    return { nextState: state, planted: false, reason: 'Construct the Hydroponics Deck first.' };
  }
  if (bedIndex < 0 || bedIndex >= mods.hydroponicsBedCount) {
    return { nextState: state, planted: false, reason: 'Grow bed is locked. Upgrade the Hydroponics Deck.' };
  }
  const crop = HYDROPONICS_CROP_MAP[cropId];
  if (!crop) {
    return { nextState: state, planted: false, reason: 'Unknown crop species.' };
  }
  if (crop.tier > mods.hydroponicsMaxCropTier) {
    return {
      nextState: state,
      planted: false,
      reason: `Requires Hydroponics Deck Mk ${crop.tier === 3 ? 'III' : 'II'}.`,
    };
  }
  const hydro = state.hydroponicsState ?? createInitialHydroponicsState();
  if (hydro.beds.some((b) => b.bedIndex === bedIndex)) {
    return { nextState: state, planted: false, reason: 'This grow bed is already occupied.' };
  }

  const hasInputs = crop.inputs.every(
    (cost) => getAvailableStationItemCount(state, cost.itemId) >= cost.quantity,
  );
  if (!hasInputs) {
    return {
      nextState: state,
      planted: false,
      reason: 'Insufficient materials in Warehouse & Cargo Hold.',
    };
  }

  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    crop.inputs,
  );

  const newBed: HydroponicsGrowBed = {
    bedIndex,
    cropId,
    totalDurationSeconds: crop.growDurationSeconds,
    elapsedSeconds: 0,
  };
  const nextBeds = [...hydro.beds, newBed].sort((a, b) => a.bedIndex - b.bedIndex);

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      hydroponicsState: {
        ...hydro,
        beds: nextBeds,
      },
    },
    planted: true,
    reason: null,
  };
}

export interface UprootCropResult {
  nextState: UniverseState;
  uprooted: boolean;
  cropId: HydroponicsCropId | null;
}

export function uprootHydroponicsBed(
  state: UniverseState,
  bedIndex: number,
): UprootCropResult {
  if (!state.ship.isDocked) {
    return { nextState: state, uprooted: false, cropId: null };
  }
  const hydro = state.hydroponicsState ?? createInitialHydroponicsState();
  const bed = hydro.beds.find((b) => b.bedIndex === bedIndex);
  if (!bed) {
    return { nextState: state, uprooted: false, cropId: null };
  }
  const crop = HYDROPONICS_CROP_MAP[bed.cropId];
  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  for (const input of crop.inputs) {
    nextWarehouse[input.itemId] = (nextWarehouse[input.itemId] ?? 0) + input.quantity;
  }

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hydroponicsState: {
        ...hydro,
        beds: hydro.beds.filter((b) => b.bedIndex !== bedIndex),
      },
    },
    uprooted: true,
    cropId: bed.cropId,
  };
}

export interface HydroponicsHarvestYield {
  bedIndex: number;
  cropId: HydroponicsCropId;
  quality: HydroponicsQualityTier;
  itemId: string;
  quantity: number;
  xpGained: number;
}

export interface HarvestHydroponicsResult {
  nextState: UniverseState;
  harvested: HydroponicsHarvestYield[];
  totalXpGained: number;
  previousLevel: number;
  newLevel: number;
}

export function harvestHydroponicsBed(
  state: UniverseState,
  bedIndex: number,
): HarvestHydroponicsResult {
  const hydro = state.hydroponicsState ?? createInitialHydroponicsState();
  const prevLvl = getFarmingLevelInfo(hydro.farmingXp).level;
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      harvested: [],
      totalXpGained: 0,
      previousLevel: prevLvl,
      newLevel: prevLvl,
    };
  }
  const bed = hydro.beds.find((b) => b.bedIndex === bedIndex);
  if (!bed || !isHydroponicsBedReady(bed)) {
    return {
      nextState: state,
      harvested: [],
      totalXpGained: 0,
      previousLevel: prevLvl,
      newLevel: prevLvl,
    };
  }

  const odds = getHydroponicsOdds(state);
  const crop = HYDROPONICS_CROP_MAP[bed.cropId];
  const nextCounter = hydro.harvestRollCounter + 1;
  const rng = new SeededRng(
    hashStringToSeed(
      `${state.globalSeed}::HYDRO_HARVEST::${bed.bedIndex}::${bed.cropId}::${nextCounter}`,
    ),
  );

  const roll = rng.next();
  let quality: HydroponicsQualityTier = 'STANDARD';
  if (roll < odds.goldenChance) {
    quality = 'GOLDEN';
  } else if (roll < odds.goldenChance + odds.rareChance) {
    quality = 'RARE';
  }

  const quantity =
    odds.doubleYieldChance > 0 && rng.next() < odds.doubleYieldChance ? 2 : 1;
  const itemId = getHydroponicsItemId(bed.cropId, quality);

  const xpMult = quality === 'GOLDEN' ? 2.5 : quality === 'RARE' ? 1.5 : 1.0;
  const xpGained = Math.round(crop.xpReward * xpMult);

  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  nextWarehouse[itemId] = (nextWarehouse[itemId] ?? 0) + quantity;

  const nextHydro: HydroponicsState = {
    beds: hydro.beds.filter((b) => b.bedIndex !== bedIndex),
    farmingXp: hydro.farmingXp + xpGained,
    totalHarvests: hydro.totalHarvests + 1,
    rareHarvests: hydro.rareHarvests + (quality === 'RARE' ? 1 : 0),
    goldenHarvests: hydro.goldenHarvests + (quality === 'GOLDEN' ? 1 : 0),
    harvestRollCounter: nextCounter,
  };

  const newLevel = getFarmingLevelInfo(nextHydro.farmingXp).level;
  const xpProg = awardProgressionXp({
    progression: state.progression,
    skillId: 'FARMING',
    amount: xpGained,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  return {
    nextState: {
      ...state,
      progression: xpProg.progression,
      eventCounter: xpProg.eventCounter,
      lastLevelUpEvent: xpProg.lastLevelUpEvent,
      outpostWarehouse: nextWarehouse,
      hydroponicsState: nextHydro,
    },
    harvested: [
      {
        bedIndex: bed.bedIndex,
        cropId: bed.cropId,
        quality,
        itemId,
        quantity,
        xpGained,
      },
    ],
    totalXpGained: xpGained,
    previousLevel: prevLvl,
    newLevel,
  };
}

export function harvestAllReadyHydroponicsBeds(
  state: UniverseState,
): HarvestHydroponicsResult {
  const hydro = state.hydroponicsState ?? createInitialHydroponicsState();
  const prevLvl = getFarmingLevelInfo(hydro.farmingXp).level;
  const readyIndices = hydro.beds
    .filter((b) => isHydroponicsBedReady(b))
    .map((b) => b.bedIndex);

  let working = state;
  const allHarvested: HydroponicsHarvestYield[] = [];
  let totalXpGained = 0;

  for (const idx of readyIndices) {
    const res = harvestHydroponicsBed(working, idx);
    working = res.nextState;
    allHarvested.push(...res.harvested);
    totalXpGained += res.totalXpGained;
  }

  const newLevel = getFarmingLevelInfo(working.hydroponicsState.farmingXp).level;
  return {
    nextState: working,
    harvested: allHarvested,
    totalXpGained,
    previousLevel: prevLvl,
    newLevel,
  };
}

export function formatHydroponicsDuration(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  if (clamped < 60) return `${clamped}s`;
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}
