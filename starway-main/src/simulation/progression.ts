import type {
  CommanderLevelUpEvent,
  CommanderProgressionState,
  CommanderSkillId,
  CommanderSkillMeta,
  HostileDestroyedEvent,
  LevelProgressInfo,
  MiningHarvestEvent,
  SalvageCompletionEvent,
  UniverseState,
} from '../types/universe';
import { RESOURCE_REGISTRY } from './resources';
import { SALVAGE_ITEM_REGISTRY } from './salvageCatalog';

export const COMMANDER_SKILL_ORDER: readonly CommanderSkillId[] = [
  'MINING',
  'COMBAT',
  'SALVAGE',
  'EXPLORATION',
  'FARMING',
  'ENGINEERING',
];

export const COMMANDER_SKILL_CATALOG: Readonly<
  Record<CommanderSkillId, CommanderSkillMeta>
> = {
  MINING: {
    id: 'MINING',
    label: 'Mining & Extraction',
    shortLabel: 'Mining',
    accentColor: '#F59E0B',
    summary:
      'Asteroid beam cutting, planetary crust drilling, gas scooping, and exotic skimming.',
  },
  COMBAT: {
    id: 'COMBAT',
    label: 'Tactical Combat',
    shortLabel: 'Combat',
    accentColor: '#F43F5E',
    summary:
      'Neutralizing derelict defense drones, frontier raider patrols, and hostile void fauna.',
  },
  SALVAGE: {
    id: 'SALVAGE',
    label: 'Wreckage & Salvage',
    shortLabel: 'Salvage',
    accentColor: '#FB923C',
    summary:
      'Tethering derelict hulls, recovering black boxes, and resolving deep-space distress leads.',
  },
  EXPLORATION: {
    id: 'EXPLORATION',
    label: 'Survey & Exploration',
    shortLabel: 'Exploration',
    accentColor: '#38BDF8',
    summary:
      'Charting unknown sectors, active sensor scanning, Logbook discoveries, and survey contracts.',
  },
  FARMING: {
    id: 'FARMING',
    label: 'Hydroponics & Botany',
    shortLabel: 'Farming',
    accentColor: '#34D399',
    summary:
      'Cultivating orbital flora and harvesting high-grade specimens in the Hydroponics Deck.',
  },
  ENGINEERING: {
    id: 'ENGINEERING',
    label: 'Outpost & Engineering',
    shortLabel: 'Engineering',
    accentColor: '#A78BFA',
    summary:
      'Smelting refined alloys, assembling drydock hulls, installing upgrades, and expanding station decks.',
  },
};

export const MAX_COMMANDER_LEVEL = 50;
export const MAX_SKILL_LEVEL = 25;
export const WARP_DRIVE_UNLOCK_LEVEL = 5;
export const WARP_GATE_WARNING_COOLDOWN = 4.0;

/**
 * Cumulative XP thresholds for overall Commander Level (index 0 = Lv 1, index 49 = Lv 50).
 * Steeper quadratic ramp so early levels feel earned while Lv 50 offers long-term runway.
 */
export const COMMANDER_LEVEL_XP_THRESHOLDS: readonly number[] = (() => {
  const thresholds: number[] = [0];
  let cumulative = 0;
  for (let lvl = 2; lvl <= MAX_COMMANDER_LEVEL; lvl++) {
    const step =
      Math.round((250 + (lvl - 2) * 140 + Math.pow(lvl - 2, 2) * 28) / 10) * 10;
    cumulative += step;
    thresholds.push(cumulative);
  }
  return thresholds;
})();

/**
 * Cumulative XP thresholds for individual Discipline Levels (index 0 = Lv 1, index 24 = Lv 25).
 */
export const SKILL_LEVEL_XP_THRESHOLDS: readonly number[] = (() => {
  const thresholds: number[] = [0];
  let cumulative = 0;
  for (let lvl = 2; lvl <= MAX_SKILL_LEVEL; lvl++) {
    const step =
      Math.round((150 + (lvl - 2) * 90 + Math.pow(lvl - 2, 2) * 20) / 10) * 10;
    cumulative += step;
    thresholds.push(cumulative);
  }
  return thresholds;
})();

export function isValidCommanderSkillId(
  value: unknown,
): value is CommanderSkillId {
  return (
    typeof value === 'string' &&
    (COMMANDER_SKILL_ORDER as readonly string[]).includes(value)
  );
}

export function createInitialProgressionState(): CommanderProgressionState {
  return {
    totalXp: 0,
    skillXp: {
      MINING: 0,
      COMBAT: 0,
      SALVAGE: 0,
      EXPLORATION: 0,
      FARMING: 0,
      ENGINEERING: 0,
    },
  };
}

/**
 * Creates a fresh CommanderProgressionState seeded at the exact cumulative XP
 * threshold for `targetLevel` (clamped to `[1, MAX_COMMANDER_LEVEL]`).
 */
export function createInitialProgressionStateForLevel(
  targetLevel = 1,
): CommanderProgressionState {
  const base = createInitialProgressionState();
  const safeLevel = Number.isFinite(targetLevel)
    ? Math.max(1, Math.min(MAX_COMMANDER_LEVEL, Math.trunc(targetLevel)))
    : 1;
  if (safeLevel <= 1) return base;
  base.totalXp = COMMANDER_LEVEL_XP_THRESHOLDS[safeLevel - 1] ?? 0;
  return base;
}

export function sanitizeProgressionState(
  raw: unknown,
  fallbackFarmingXp = 0,
): CommanderProgressionState {
  const base = createInitialProgressionState();
  const safeFarmingFallback =
    typeof fallbackFarmingXp === 'number' && Number.isFinite(fallbackFarmingXp)
      ? Math.max(0, Math.trunc(fallbackFarmingXp))
      : 0;

  if (!raw || typeof raw !== 'object') {
    if (safeFarmingFallback > 0) {
      base.skillXp.FARMING = safeFarmingFallback;
      base.totalXp = safeFarmingFallback;
    }
    return base;
  }

  const src = raw as Record<string, unknown>;
  const rawSkills =
    src.skillXp && typeof src.skillXp === 'object'
      ? (src.skillXp as Record<string, unknown>)
      : {};

  const nonNegInt = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.min(999_999_999, Math.trunc(val)))
      : 0;

  let skillSum = 0;
  for (const skillId of COMMANDER_SKILL_ORDER) {
    const val = nonNegInt(rawSkills[skillId]);
    base.skillXp[skillId] = val;
    skillSum += val;
  }

  if (base.skillXp.FARMING < safeFarmingFallback) {
    skillSum += safeFarmingFallback - base.skillXp.FARMING;
    base.skillXp.FARMING = safeFarmingFallback;
  }

  base.totalXp = Math.max(skillSum, nonNegInt(src.totalXp));
  return base;
}

export function computeLevelProgressFromThresholds(
  xp: number,
  thresholds: readonly number[],
): LevelProgressInfo {
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.trunc(xp)) : 0;
  const maxLevel = thresholds.length;
  let level = 1;
  for (let i = thresholds.length - 1; i >= 0; i--) {
    if (safeXp >= thresholds[i]) {
      level = i + 1;
      break;
    }
  }

  const isMaxLevel = level >= maxLevel;
  const currentLevelStartXp = thresholds[level - 1] ?? 0;
  const nextLevelXp = isMaxLevel ? null : (thresholds[level] ?? null);
  const xpIntoLevel = Math.max(0, safeXp - currentLevelStartXp);
  const xpNeededForNext =
    nextLevelXp !== null ? Math.max(1, nextLevelXp - currentLevelStartXp) : 0;
  const progressRatio = isMaxLevel
    ? 1
    : Math.max(0, Math.min(1, xpIntoLevel / xpNeededForNext));

  return {
    level,
    maxLevel,
    totalXp: safeXp,
    currentLevelStartXp,
    nextLevelXp,
    xpIntoLevel,
    xpNeededForNext,
    progressRatio,
    isMaxLevel,
  };
}

export function getCommanderLevelInfo(totalXp: number): LevelProgressInfo {
  return computeLevelProgressFromThresholds(
    totalXp,
    COMMANDER_LEVEL_XP_THRESHOLDS,
  );
}

/** Returns true once the player has reached Commander Level 5 and unlocked interstellar sector warping. */
export function isWarpDriveUnlocked(
  progression: CommanderProgressionState | undefined,
): boolean {
  return (
    getCommanderLevelInfo(progression?.totalXp ?? 0).level >=
    WARP_DRIVE_UNLOCK_LEVEL
  );
}

export function getSkillLevelInfo(skillXp: number): LevelProgressInfo {
  return computeLevelProgressFromThresholds(skillXp, SKILL_LEVEL_XP_THRESHOLDS);
}

export interface AwardXpParams {
  progression: CommanderProgressionState | undefined;
  skillId: CommanderSkillId;
  amount: number;
  eventCounter: number;
  lastLevelUpEvent?: CommanderLevelUpEvent | null;
}

export interface AwardXpResult {
  progression: CommanderProgressionState;
  eventCounter: number;
  levelUpEvent: CommanderLevelUpEvent | null;
  lastLevelUpEvent: CommanderLevelUpEvent | null;
  commanderLeveledUp: boolean;
  skillLeveledUp: boolean;
}

/**
 * Pure helper that awards XP to a discipline and overall Commander XP simultaneously.
 * Emits a CommanderLevelUpEvent whenever overall Commander Level (prioritized) or
 * the target discipline crosses a level threshold.
 */
export function awardProgressionXp(params: AwardXpParams): AwardXpResult {
  const current = params.progression ?? createInitialProgressionState();
  const delta = Number.isFinite(params.amount)
    ? Math.max(0, Math.trunc(params.amount))
    : 0;
  const prevLastEvt = params.lastLevelUpEvent ?? null;

  if (delta <= 0) {
    return {
      progression: current,
      eventCounter: params.eventCounter,
      levelUpEvent: null,
      lastLevelUpEvent: prevLastEvt,
      commanderLeveledUp: false,
      skillLeveledUp: false,
    };
  }

  const prevCmdLevel = getCommanderLevelInfo(current.totalXp).level;
  const prevSkillXp = current.skillXp[params.skillId] ?? 0;
  const prevSkillLevel = getSkillLevelInfo(prevSkillXp).level;

  const nextTotalXp = current.totalXp + delta;
  const nextSkillXp = prevSkillXp + delta;

  const nextProgression: CommanderProgressionState = {
    totalXp: nextTotalXp,
    skillXp: {
      ...current.skillXp,
      [params.skillId]: nextSkillXp,
    },
  };

  const newCmdLevel = getCommanderLevelInfo(nextTotalXp).level;
  const newSkillLevel = getSkillLevelInfo(nextSkillXp).level;

  const commanderLeveledUp = newCmdLevel > prevCmdLevel;
  const skillLeveledUp = newSkillLevel > prevSkillLevel;

  let nextCounter = params.eventCounter;
  let levelUpEvent: CommanderLevelUpEvent | null = null;

  if (commanderLeveledUp) {
    nextCounter += 1;
    levelUpEvent = {
      id: nextCounter,
      kind: 'COMMANDER',
      previousLevel: prevCmdLevel,
      newLevel: newCmdLevel,
      xpAwarded: delta,
      sourceSkill: params.skillId,
    };
  } else if (skillLeveledUp) {
    nextCounter += 1;
    levelUpEvent = {
      id: nextCounter,
      kind: 'SKILL',
      skillId: params.skillId,
      previousLevel: prevSkillLevel,
      newLevel: newSkillLevel,
      xpAwarded: delta,
      sourceSkill: params.skillId,
    };
  }

  return {
    progression: nextProgression,
    eventCounter: nextCounter,
    levelUpEvent,
    lastLevelUpEvent: levelUpEvent ?? prevLastEvt,
    commanderLeveledUp,
    skillLeveledUp,
  };
}

/**
 * Convenience wrapper that returns an updated UniverseState with XP awarded.
 */
export function grantStateXp(
  state: UniverseState,
  skillId: CommanderSkillId,
  amount: number,
): UniverseState {
  const res = awardProgressionXp({
    progression: state.progression,
    skillId,
    amount,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });
  if (res.progression === state.progression) return state;
  return {
    ...state,
    progression: res.progression,
    eventCounter: res.eventCounter,
    lastLevelUpEvent: res.lastLevelUpEvent,
  };
}

/**
 * Future expansion hook for passive Commander / Discipline bonuses.
 * Kept neutral (1.0x / 0%) in v1 so progression bones are clean and ready to extend.
 */
export interface CommanderEffectiveBonuses {
  miningSpeedBonusPct: number;
  combatDamageBonusPct: number;
  salvageSpeedBonusPct: number;
  scannerRangeBonusPct: number;
  farmingSpeedBonusPct: number;
  engineeringSpeedBonusPct: number;
}

export function computeCommanderBonuses(
  _progression: CommanderProgressionState | undefined,
): CommanderEffectiveBonuses {
  return {
    miningSpeedBonusPct: 0,
    combatDamageBonusPct: 0,
    salvageSpeedBonusPct: 0,
    scannerRangeBonusPct: 0,
    farmingSpeedBonusPct: 0,
    engineeringSpeedBonusPct: 0,
  };
}

// --- Balanced XP Reward Calculators for Core Gameplay Loops ---

export function computeMiningHarvestXp(evt: MiningHarvestEvent): number {
  const resDef =
    RESOURCE_REGISTRY[evt.itemId as keyof typeof RESOURCE_REGISTRY];
  const salvageDef =
    SALVAGE_ITEM_REGISTRY[evt.itemId as keyof typeof SALVAGE_ITEM_REGISTRY];
  const rarity = resDef?.rarity ?? salvageDef?.rarity ?? 'COMMON';
  const basePerCycle =
    rarity === 'EXOTIC'
      ? 24
      : rarity === 'RARE'
        ? 15
        : rarity === 'UNCOMMON'
          ? 10
          : 6;
  const qtyBonus = Math.min(8, Math.max(0, evt.quantity - 1));
  return basePerCycle + qtyBonus;
}

export function computeSalvageCompletionXp(
  evt: SalvageCompletionEvent,
): number {
  const itemTotal = evt.itemsAwarded.reduce(
    (sum, item) => sum + Math.max(1, item.quantity),
    0,
  );
  const hazardBonus =
    evt.hazardKind === 'ARMED_SCUTTLE'
      ? 18
      : evt.hazardKind === 'UNSTABLE_CORE'
        ? 12
        : 0;
  return 22 + Math.min(28, itemTotal * 4) + hazardBonus;
}

export function computeHostileDestroyedXp(
  evt: HostileDestroyedEvent,
): number {
  const bountyBase = Math.max(15, Math.round(evt.bountyCredits * 0.24));
  const rarityMult =
    evt.variantRarity === 'APEX'
      ? 1.75
      : evt.variantRarity === 'RARE'
        ? 1.35
        : 1.0;
  return Math.round(bountyBase * rarityMult);
}
