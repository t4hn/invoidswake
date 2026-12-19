import {
  PowerGridTargetId,
  StationDeckLevel,
  StationDeckLevelId,
  StationDeckState,
  StationPowerAllocation,
  UniverseState,
} from '../types/universe';

export const MAX_STATION_DECK_LEVEL = 3 as const;
export const MAX_POWER_PIPS_PER_TARGET = 2;

export const POWER_GRID_TARGET_IDS: readonly PowerGridTargetId[] = [
  'REFINERY',
  'SHIPYARD',
  'REPAIR_UPGRADE',
  'OBSERVATORY',
];

export const STARTER_UNLOCKED_DECKS: ReadonlySet<StationDeckLevelId> = new Set([
  'BRIDGE',
  'STORAGE',
  'REPAIR_UPGRADE',
]);

export interface StationModifiers {
  // Bridge
  contractBoardSize: number;
  maxActiveContracts: number;
  contractPayoutMultiplier: number;
  // Storage
  fleetBonusCargoSlots: number;
  // Repair & Upgrade Bay
  repairCostMultiplier: number;
  dockedHullRegenPerSec: number;
  // Refinery
  refineryUnlocked: boolean;
  refinerySpeedMultiplier: number;
  refineryBonusOutputChance: number;
  // Shipyard
  shipyardUnlocked: boolean;
  shipyardSpeedMultiplier: number;
  maxConcurrentShipyardJobs: number;
  // Observatory
  observatoryUnlocked: boolean;
  observatoryScanRadiusHexes: number;
  observatoryCooldownSeconds: number;
  observatorySweepCreditCost: number;
  observatoryLeadDecodeChance: number;
  // Power Core
  powerCoreUnlocked: boolean;
  powerBudget: number;
  powerAllocated: number;
  powerAvailable: number;
}

export function createInitialStationDecks(): StationDeckState {
  return {
    BRIDGE: 1,
    STORAGE: 1,
    REPAIR_UPGRADE: 1,
    REFINERY: 0,
    OBSERVATORY: 0,
    POWER_CORE: 0,
    SHIPYARD: 0,
  };
}

export function createInitialStationPowerAllocation(): StationPowerAllocation {
  return {
    REFINERY: 0,
    SHIPYARD: 0,
    REPAIR_UPGRADE: 0,
    OBSERVATORY: 0,
  };
}

export function getPowerBudgetForLevel(level: StationDeckLevel): number {
  if (level <= 0) return 0;
  if (level === 1) return 3;
  if (level === 2) return 5;
  return 7;
}

export function sanitizeStationPowerAllocation(
  raw: unknown,
  decks: StationDeckState,
): StationPowerAllocation {
  const result = createInitialStationPowerAllocation();
  const budget = getPowerBudgetForLevel(decks.POWER_CORE);
  if (budget <= 0 || !raw || typeof raw !== 'object') return result;

  const src = raw as Record<string, unknown>;
  let used = 0;
  for (const target of POWER_GRID_TARGET_IDS) {
    if ((decks[target] ?? 0) <= 0) continue;
    const rawVal = src[target];
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
    const clamped = Math.max(
      0,
      Math.min(MAX_POWER_PIPS_PER_TARGET, Math.trunc(rawVal), budget - used),
    );
    result[target] = clamped;
    used += clamped;
  }
  return result;
}

export function getStationDeckLevel(
  state: Pick<UniverseState, 'stationDecks'>,
  deckId: StationDeckLevelId,
): StationDeckLevel {
  return (
    state.stationDecks?.[deckId] ??
    (STARTER_UNLOCKED_DECKS.has(deckId) ? 1 : 0)
  );
}

export function isStationDeckUnlocked(
  state: Pick<UniverseState, 'stationDecks'>,
  deckId: StationDeckLevelId,
): boolean {
  return getStationDeckLevel(state, deckId) >= 1;
}

/**
 * Central station modifier aggregator (zero circular dependencies).
 * Combines Mk I–III deck levels and optional Power Core pip routing into one pure snapshot.
 */
export function getStationModifiers(
  state: Pick<UniverseState, 'stationDecks' | 'stationPowerAllocation'>,
): StationModifiers {
  const decks = state.stationDecks ?? createInitialStationDecks();
  const power = sanitizeStationPowerAllocation(
    state.stationPowerAllocation,
    decks,
  );

  const bridgeLvl = decks.BRIDGE ?? 1;
  const storageLvl = decks.STORAGE ?? 1;
  const repairLvl = decks.REPAIR_UPGRADE ?? 1;
  const refineryLvl = decks.REFINERY ?? 0;
  const shipyardLvl = decks.SHIPYARD ?? 0;
  const obsLvl = decks.OBSERVATORY ?? 0;
  const powerLvl = decks.POWER_CORE ?? 0;

  const powerBudget = getPowerBudgetForLevel(powerLvl);
  const powerAllocated =
    power.REFINERY + power.SHIPYARD + power.REPAIR_UPGRADE + power.OBSERVATORY;

  // Bridge
  const contractBoardSize = bridgeLvl >= 3 ? 6 : bridgeLvl === 2 ? 5 : 4;
  const maxActiveContracts = bridgeLvl >= 3 ? 4 : 3;
  const contractPayoutMultiplier =
    bridgeLvl >= 3 ? 1.3 : bridgeLvl === 2 ? 1.15 : 1.0;

  // Storage
  const fleetBonusCargoSlots = storageLvl >= 3 ? 2 : storageLvl === 2 ? 1 : 0;

  // Repair & Upgrade Bay (+ Power Core Repair pips: +1.5/s regen & -10% cost per pip)
  const baseRepairCostMult =
    repairLvl >= 3 ? 0.6 : repairLvl === 2 ? 0.8 : 1.0;
  const repairCostMultiplier = Math.max(
    0.4,
    baseRepairCostMult - power.REPAIR_UPGRADE * 0.1,
  );
  const baseDockedRegen = repairLvl >= 3 ? 5 : repairLvl === 2 ? 2 : 0;
  const dockedHullRegenPerSec = baseDockedRegen + power.REPAIR_UPGRADE * 1.5;

  // Refinery (+ Power Core Refinery pips: +20% speed per pip)
  const baseRefinerySpeed =
    refineryLvl >= 3 ? 1.55 : refineryLvl === 2 ? 1.25 : 1.0;
  const refinerySpeedMultiplier = baseRefinerySpeed + power.REFINERY * 0.2;
  const refineryBonusOutputChance =
    refineryLvl >= 3 ? 0.2 : refineryLvl === 2 ? 0.1 : 0;

  // Shipyard (+ Power Core Shipyard pips: +20% speed per pip)
  const baseShipyardSpeed =
    shipyardLvl >= 3 ? 1.5 : shipyardLvl === 2 ? 1.25 : 1.0;
  const shipyardSpeedMultiplier = baseShipyardSpeed + power.SHIPYARD * 0.2;
  const maxConcurrentShipyardJobs = shipyardLvl >= 3 ? 2 : 1;

  // Observatory (+ Power Core Observatory pips: -20% cooldown & +15% lead chance per pip)
  const observatoryScanRadiusHexes =
    obsLvl >= 3 ? 4 : obsLvl === 2 ? 3 : obsLvl === 1 ? 2 : 0;
  const baseObsCooldown = obsLvl >= 3 ? 20 : obsLvl === 2 ? 30 : 45;
  const observatoryCooldownSeconds = Math.max(
    8,
    Math.round(baseObsCooldown * (1 - power.OBSERVATORY * 0.2)),
  );
  const observatorySweepCreditCost = obsLvl >= 3 ? 300 : obsLvl === 2 ? 240 : 180;
  const baseLeadChance = obsLvl >= 3 ? 1.0 : obsLvl === 2 ? 0.7 : 0.4;
  const observatoryLeadDecodeChance = Math.min(
    1.0,
    baseLeadChance + power.OBSERVATORY * 0.15,
  );

  return {
    contractBoardSize,
    maxActiveContracts,
    contractPayoutMultiplier,
    fleetBonusCargoSlots,
    repairCostMultiplier,
    dockedHullRegenPerSec,
    refineryUnlocked: refineryLvl >= 1,
    refinerySpeedMultiplier,
    refineryBonusOutputChance,
    shipyardUnlocked: shipyardLvl >= 1,
    shipyardSpeedMultiplier,
    maxConcurrentShipyardJobs,
    observatoryUnlocked: obsLvl >= 1,
    observatoryScanRadiusHexes,
    observatoryCooldownSeconds,
    observatorySweepCreditCost,
    observatoryLeadDecodeChance,
    powerCoreUnlocked: powerLvl >= 1,
    powerBudget,
    powerAllocated,
    powerAvailable: Math.max(0, powerBudget - powerAllocated),
  };
}
