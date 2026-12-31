import type {
  DefencePlatform,
  DefencePlatformLevel,
  StationBuildCostItem,
  StationVitals,
  UniverseState,
  Vec2,
} from '../types/universe';
import { sectorKey } from './orbitalMath';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getStationDeckLevel } from './stationModifiers';

export const DEFENCE_PLATFORM_ORBIT_RADIUS = 310;
export const DEFENCE_PLATFORM_ORBIT_SPEED = 0.085;
export const MAX_DEFENCE_PLATFORM_SLOTS = 3;
export const DEFENCE_PLATFORM_HIT_RADIUS = 22;
/** Out-of-combat delay (seconds) before slow platform shield/hull regeneration begins. */
export const DEFENCE_PLATFORM_REGEN_DELAY_SECONDS = 8;
/** Slow out-of-combat shield regen per second (fraction of maxShield). */
export const DEFENCE_PLATFORM_SHIELD_REGEN_RATE = 0.035;
/** Slow out-of-combat hull regen per second (fraction of maxHull). */
export const DEFENCE_PLATFORM_HULL_REGEN_RATE = 0.008;

export const STATION_HIT_RADIUS = 64;
export const STATION_REGEN_DELAY_SECONDS = 10;
export const STATION_SHIELD_REGEN_RATE = 0.025;

export interface DefencePlatformTierSpec {
  level: DefencePlatformLevel;
  label: 'LVL 1' | 'LVL 2' | 'LVL 3';
  name: string;
  credits: number;
  materials: readonly StationBuildCostItem[];
  buildDurationSeconds: number;
  maxHull: number;
  maxShield: number;
  engageRange: number;
  weaponDamage: number;
  weaponFireRate: number;
  weaponSpeed: number;
  salvoBarrels: number;
  /** Out-of-combat shield regen fraction per second. */
  shieldRegenRate: number;
  /** Out-of-combat hull regen fraction per second. */
  hullRegenRate: number;
  accentColor: string;
  description: string;
}

export const DEFENCE_PLATFORM_TIERS: Readonly<
  Record<DefencePlatformLevel, DefencePlatformTierSpec>
> = {
  1: {
    level: 1,
    label: 'LVL 1',
    name: 'Point-Defence Battery',
    credits: 1200,
    materials: [
      { itemId: 'structural_plating', quantity: 8 },
      { itemId: 'reinforced_alloy', quantity: 4 },
      { itemId: 'conduit_coil', quantity: 4 },
    ],
    buildDurationSeconds: 180,
    maxHull: 260,
    maxShield: 160,
    engageRange: 880,
    weaponDamage: 16,
    weaponFireRate: 1.15,
    weaponSpeed: 980,
    salvoBarrels: 1,
    shieldRegenRate: DEFENCE_PLATFORM_SHIELD_REGEN_RATE,
    hullRegenRate: DEFENCE_PLATFORM_HULL_REGEN_RATE,
    accentColor: '#38BDF8',
    description:
      'Orbital sentry platform mounting a single auto-tracking defence turret around the station perimeter.',
  },
  2: {
    level: 2,
    label: 'LVL 2',
    name: 'Bastion Gun Platform',
    credits: 2800,
    materials: [
      { itemId: 'reinforced_alloy', quantity: 12 },
      { itemId: 'conduit_coil', quantity: 8 },
      { itemId: 'flux_cell', quantity: 4 },
      { itemId: 'avionics_core', quantity: 2 },
    ],
    buildDurationSeconds: 300,
    maxHull: 540,
    maxShield: 360,
    engageRange: 1020,
    weaponDamage: 24,
    weaponFireRate: 1.5,
    weaponSpeed: 1060,
    salvoBarrels: 2,
    shieldRegenRate: 0.04,
    hullRegenRate: 0.01,
    accentColor: '#F59E0B',
    description:
      'Twin-linked orbital artillery battery with expanded fire-control sensors and reinforced plating.',
  },
  3: {
    level: 3,
    label: 'LVL 3',
    name: 'Citadel Defence Array',
    credits: 5600,
    materials: [
      { itemId: 'reinforced_alloy', quantity: 20 },
      { itemId: 'flux_cell', quantity: 8 },
      { itemId: 'avionics_core', quantity: 5 },
      { itemId: 'quantum_matrix', quantity: 3 },
      { itemId: 'fused_power_core', quantity: 2 },
    ],
    buildDurationSeconds: 450,
    maxHull: 980,
    maxShield: 680,
    engageRange: 1180,
    weaponDamage: 34,
    weaponFireRate: 1.85,
    weaponSpeed: 1160,
    salvoBarrels: 3,
    shieldRegenRate: 0.045,
    hullRegenRate: 0.012,
    accentColor: '#FB7185',
    description:
      'Heavy fortress platform projecting overlapping triple-barrel fire across the outpost approach corridor.',
  },
};

export function getDefencePlatformSlotCount(
  state: Pick<UniverseState, 'stationDecks'>,
): number {
  const lvl = getStationDeckLevel(state, 'DEFENCE');
  return Math.max(0, Math.min(MAX_DEFENCE_PLATFORM_SLOTS, lvl));
}

export function getDefencePatrolCap(
  state: Pick<UniverseState, 'stationDecks'>,
): number {
  return getDefencePlatformSlotCount(state);
}

export function getDefencePlatformsInSector(
  platforms: readonly DefencePlatform[] | undefined,
  q: number,
  r: number,
): DefencePlatform[] {
  if (!platforms) return [];
  return platforms
    .filter((p) => p.sectorQ === q && p.sectorR === r)
    .sort((a, b) => a.slotIndex - b.slotIndex);
}

export function getDefencePlatformPosition(
  platform: Pick<DefencePlatform, 'slotIndex' | 'orbitAngle'>,
  outpostPos: Vec2,
  worldTime: number,
): Vec2 {
  const angle =
    platform.orbitAngle + worldTime * DEFENCE_PLATFORM_ORBIT_SPEED;
  const radius =
    DEFENCE_PLATFORM_ORBIT_RADIUS + (platform.slotIndex % 2) * 34;
  return {
    x: outpostPos.x + Math.cos(angle) * radius,
    y: outpostPos.y + Math.sin(angle) * radius,
  };
}

export function isDefencePlatformOperational(
  platform: DefencePlatform,
): boolean {
  return platform.buildRemainingSeconds <= 0;
}

export function isDefencePlatformUpgrading(
  platform: DefencePlatform,
): boolean {
  return (
    platform.upgradeTargetLevel !== undefined &&
    (platform.upgradeRemainingSeconds ?? 0) > 0
  );
}

export interface DefencePlatformActionCheck {
  allowed: boolean;
  reason: string | null;
  hasEnoughCredits: boolean;
  hasEnoughMaterials: boolean;
}

export function canBuildDefencePlatform(
  state: UniverseState,
  sectorQ: number,
  sectorR: number,
  slotIndex: number,
): DefencePlatformActionCheck {
  const spec = DEFENCE_PLATFORM_TIERS[1];
  const hasEnoughCredits = state.credits >= spec.credits;
  const hasEnoughMaterials = spec.materials.every(
    (m) => getAvailableStationItemCount(state, m.itemId) >= m.quantity,
  );
  const slotCount = getDefencePlatformSlotCount(state);

  if (!state.ship.isDocked) {
    return {
      allowed: false,
      reason: 'Dock at an outpost to build a defence platform.',
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (slotCount <= 0) {
    return {
      allowed: false,
      reason: 'Build the Defence Deck Mk I first.',
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (slotIndex < 0 || slotIndex >= slotCount) {
    return {
      allowed: false,
      reason: `Upgrade Defence Deck to unlock slot ${slotIndex + 1}.`,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  const existing = getDefencePlatformsInSector(
    state.defencePlatforms,
    sectorQ,
    sectorR,
  ).find((p) => p.slotIndex === slotIndex);
  if (existing) {
    return {
      allowed: false,
      reason: 'Slot already occupied.',
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughCredits) {
    return {
      allowed: false,
      reason: 'Insufficient Credits.',
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughMaterials) {
    return {
      allowed: false,
      reason: 'Insufficient materials in Cargo Hold & Warehouse.',
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  return {
    allowed: true,
    reason: null,
    hasEnoughCredits,
    hasEnoughMaterials,
  };
}

export function buildDefencePlatform(
  state: UniverseState,
  sectorQ: number,
  sectorR: number,
  slotIndex: number,
): {
  nextState: UniverseState;
  platform: DefencePlatform | null;
  reason: string | null;
} {
  const check = canBuildDefencePlatform(state, sectorQ, sectorR, slotIndex);
  if (!check.allowed) {
    return { nextState: state, platform: null, reason: check.reason };
  }

  const spec = DEFENCE_PLATFORM_TIERS[1];
  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    spec.materials.map((m) => ({ itemId: m.itemId, quantity: m.quantity })),
  );

  const id = `defplat-${sectorQ}-${sectorR}-s${slotIndex}-${Math.round(state.worldTime)}`;
  const orbitAngle = (slotIndex * Math.PI * 2) / MAX_DEFENCE_PLATFORM_SLOTS;

  const platform: DefencePlatform = {
    id,
    name: `Aegis-${slotIndex + 1}`,
    sectorQ,
    sectorR,
    slotIndex,
    level: 1,
    hull: spec.maxHull,
    maxHull: spec.maxHull,
    shield: spec.maxShield,
    maxShield: spec.maxShield,
    orbitAngle,
    buildRemainingSeconds: spec.buildDurationSeconds,
    buildTotalSeconds: spec.buildDurationSeconds,
  };

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      credits: state.credits - spec.credits,
      defencePlatforms: [...(state.defencePlatforms ?? []), platform],
    },
    platform,
    reason: null,
  };
}

export function canUpgradeDefencePlatform(
  state: UniverseState,
  platformId: string,
): DefencePlatformActionCheck & { targetLevel: 2 | 3 | null } {
  const platform = (state.defencePlatforms ?? []).find(
    (p) => p.id === platformId,
  );
  if (!platform) {
    return {
      allowed: false,
      reason: 'Defence platform not found.',
      targetLevel: null,
      hasEnoughCredits: false,
      hasEnoughMaterials: false,
    };
  }
  if (platform.level >= 3) {
    return {
      allowed: false,
      reason: 'Platform is already at maximum LVL 3.',
      targetLevel: null,
      hasEnoughCredits: true,
      hasEnoughMaterials: true,
    };
  }

  const targetLevel = (platform.level + 1) as 2 | 3;
  const spec = DEFENCE_PLATFORM_TIERS[targetLevel];
  const hasEnoughCredits = state.credits >= spec.credits;
  const hasEnoughMaterials = spec.materials.every(
    (m) => getAvailableStationItemCount(state, m.itemId) >= m.quantity,
  );

  if (!state.ship.isDocked) {
    return {
      allowed: false,
      reason: 'Dock at an outpost to upgrade a defence platform.',
      targetLevel,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!isDefencePlatformOperational(platform)) {
    return {
      allowed: false,
      reason: 'Initial construction is still in progress.',
      targetLevel,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (isDefencePlatformUpgrading(platform)) {
    return {
      allowed: false,
      reason: 'Upgrade already in progress.',
      targetLevel,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughCredits) {
    return {
      allowed: false,
      reason: 'Insufficient Credits.',
      targetLevel,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughMaterials) {
    return {
      allowed: false,
      reason: 'Insufficient materials in Cargo Hold & Warehouse.',
      targetLevel,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  return {
    allowed: true,
    reason: null,
    targetLevel,
    hasEnoughCredits,
    hasEnoughMaterials,
  };
}

export function upgradeDefencePlatform(
  state: UniverseState,
  platformId: string,
): {
  nextState: UniverseState;
  platform: DefencePlatform | null;
  reason: string | null;
} {
  const check = canUpgradeDefencePlatform(state, platformId);
  if (!check.allowed || !check.targetLevel) {
    return { nextState: state, platform: null, reason: check.reason };
  }

  const targetLevel = check.targetLevel;
  const spec = DEFENCE_PLATFORM_TIERS[targetLevel];
  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    spec.materials.map((m) => ({ itemId: m.itemId, quantity: m.quantity })),
  );

  let updatedPlatform: DefencePlatform | null = null;
  const nextPlatforms = (state.defencePlatforms ?? []).map((p) => {
    if (p.id !== platformId) return p;
    updatedPlatform = {
      ...p,
      upgradeTargetLevel: targetLevel,
      upgradeRemainingSeconds: spec.buildDurationSeconds,
      upgradeTotalSeconds: spec.buildDurationSeconds,
    };
    return updatedPlatform;
  });

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      credits: state.credits - spec.credits,
      defencePlatforms: nextPlatforms,
    },
    platform: updatedPlatform,
    reason: null,
  };
}

export function isDefencePlatformDisabled(platform: DefencePlatform): boolean {
  return platform.buildRemainingSeconds <= 0 && platform.hull <= 0;
}

export function isDefencePlatformActive(platform: DefencePlatform): boolean {
  return platform.buildRemainingSeconds <= 0 && platform.hull > 0;
}

export interface RepairCost {
  credits: number;
  materials: readonly StationBuildCostItem[];
}

export function getDefencePlatformRepairCost(
  platform: DefencePlatform,
): RepairCost {
  const spec = DEFENCE_PLATFORM_TIERS[platform.level];
  const missingFraction =
    platform.maxHull > 0
      ? Math.max(0.15, Math.min(1, (platform.maxHull - platform.hull) / platform.maxHull))
      : 0.5;
  const costScale = isDefencePlatformDisabled(platform)
    ? 0.35
    : 0.25 * missingFraction;
  return {
    credits: Math.max(50, Math.round(spec.credits * costScale)),
    materials: spec.materials
      .map((m) => ({
        itemId: m.itemId,
        quantity: Math.max(1, Math.round(m.quantity * costScale)),
      }))
      .slice(0, 2),
  };
}

export function canRepairDefencePlatform(
  state: UniverseState,
  platformId: string,
): DefencePlatformActionCheck & { cost: RepairCost | null } {
  const platform = (state.defencePlatforms ?? []).find(
    (p) => p.id === platformId,
  );
  if (!platform) {
    return {
      allowed: false,
      reason: 'Defence platform not found.',
      cost: null,
      hasEnoughCredits: false,
      hasEnoughMaterials: false,
    };
  }
  if (!isDefencePlatformOperational(platform)) {
    return {
      allowed: false,
      reason: 'Initial construction is still in progress.',
      cost: null,
      hasEnoughCredits: true,
      hasEnoughMaterials: true,
    };
  }
  if (platform.hull >= platform.maxHull && platform.shield >= platform.maxShield) {
    return {
      allowed: false,
      reason: 'Platform is already at full integrity.',
      cost: null,
      hasEnoughCredits: true,
      hasEnoughMaterials: true,
    };
  }
  const cost = getDefencePlatformRepairCost(platform);
  const hasEnoughCredits = state.credits >= cost.credits;
  const hasEnoughMaterials = cost.materials.every(
    (m) => getAvailableStationItemCount(state, m.itemId) >= m.quantity,
  );
  if (!state.ship.isDocked) {
    return {
      allowed: false,
      reason: 'Dock at an outpost to repair this platform.',
      cost,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughCredits) {
    return {
      allowed: false,
      reason: 'Insufficient Credits.',
      cost,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughMaterials) {
    return {
      allowed: false,
      reason: 'Insufficient materials in Cargo Hold & Warehouse.',
      cost,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  return {
    allowed: true,
    reason: null,
    cost,
    hasEnoughCredits,
    hasEnoughMaterials,
  };
}

export function repairDefencePlatform(
  state: UniverseState,
  platformId: string,
): {
  nextState: UniverseState;
  platform: DefencePlatform | null;
  reason: string | null;
} {
  const check = canRepairDefencePlatform(state, platformId);
  if (!check.allowed || !check.cost) {
    return { nextState: state, platform: null, reason: check.reason };
  }
  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    check.cost.materials.map((m) => ({ itemId: m.itemId, quantity: m.quantity })),
  );
  let repaired: DefencePlatform | null = null;
  const nextPlatforms = (state.defencePlatforms ?? []).map((p) => {
    if (p.id !== platformId) return p;
    repaired = {
      ...p,
      hull: p.maxHull,
      shield: p.maxShield,
      shieldRegenCooldown: 0,
    };
    return repaired;
  });
  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      credits: state.credits - check.cost.credits,
      defencePlatforms: nextPlatforms,
    },
    platform: repaired,
    reason: null,
  };
}

export function tickDefencePlatforms(
  platforms: readonly DefencePlatform[] | undefined,
  dt: number,
): DefencePlatform[] {
  if (!platforms || platforms.length === 0 || dt <= 0) {
    return platforms ? [...platforms] : [];
  }

  return platforms.map((p) => {
    if (p.buildRemainingSeconds > 0) {
      const nextRem = Math.max(0, p.buildRemainingSeconds - dt);
      return { ...p, buildRemainingSeconds: nextRem };
    }
    if (
      p.upgradeTargetLevel !== undefined &&
      p.upgradeRemainingSeconds !== undefined &&
      p.upgradeRemainingSeconds > 0
    ) {
      const nextRem = Math.max(0, p.upgradeRemainingSeconds - dt);
      if (nextRem <= 0) {
        const nextSpec = DEFENCE_PLATFORM_TIERS[p.upgradeTargetLevel];
        return {
          ...p,
          level: p.upgradeTargetLevel,
          hull: nextSpec.maxHull,
          maxHull: nextSpec.maxHull,
          shield: nextSpec.maxShield,
          maxShield: nextSpec.maxShield,
          shieldRegenCooldown: 0,
          upgradeTargetLevel: undefined,
          upgradeRemainingSeconds: undefined,
          upgradeTotalSeconds: undefined,
        };
      }
      return { ...p, upgradeRemainingSeconds: nextRem };
    }

    // Disabled platforms do not self-regenerate; they must be repaired from the Defence Deck.
    if (p.hull <= 0) {
      return p;
    }

    const prevCooldown = p.shieldRegenCooldown ?? 0;
    const nextCooldown = Math.max(0, prevCooldown - dt);
    let nextShield = p.shield;
    let nextHull = p.hull;

    // Slow regeneration ONLY when out of combat (regen cooldown elapsed), slightly faster on higher tiers
    if (nextCooldown <= 0) {
      const tierSpec = DEFENCE_PLATFORM_TIERS[p.level];
      if (nextShield < p.maxShield) {
        nextShield = Math.min(
          p.maxShield,
          nextShield + p.maxShield * tierSpec.shieldRegenRate * dt,
        );
      }
      if (nextHull < p.maxHull) {
        nextHull = Math.min(
          p.maxHull,
          nextHull + p.maxHull * tierSpec.hullRegenRate * dt,
        );
      }
    }

    if (
      nextCooldown === prevCooldown &&
      nextShield === p.shield &&
      nextHull === p.hull
    ) {
      return p;
    }

    return {
      ...p,
      shield: nextShield,
      hull: nextHull,
      shieldRegenCooldown: nextCooldown,
    };
  });
}

// --- Per-Sector Station / Outpost HP & Critical Lockdown ---

export function getStationMaxVitals(
  state: Pick<UniverseState, 'stationDecks' | 'homeBase'>,
  sectorQ: number,
  sectorR: number,
): { maxHull: number; maxShield: number } {
  const isHome =
    !!state.homeBase &&
    state.homeBase.q === sectorQ &&
    state.homeBase.r === sectorR;
  const defenceLvl = getStationDeckLevel(state, 'DEFENCE');
  if (isHome) {
    const deckSum = Object.values(state.stationDecks ?? {}).reduce<number>(
      (acc, lvl) => acc + lvl,
      0,
    );
    return {
      maxHull: 1200 + deckSum * 150 + defenceLvl * 250,
      maxShield: 800 + defenceLvl * 350,
    };
  }
  return {
    maxHull: 900 + defenceLvl * 250,
    maxShield: 500 + defenceLvl * 250,
  };
}

export function getOrCreateStationVitals(
  state: Pick<UniverseState, 'stationVitals' | 'stationDecks' | 'homeBase'>,
  sectorQ: number,
  sectorR: number,
): StationVitals {
  const key = sectorKey(sectorQ, sectorR);
  const caps = getStationMaxVitals(state, sectorQ, sectorR);
  const existing = state.stationVitals?.[key];
  if (!existing) {
    return {
      hull: caps.maxHull,
      maxHull: caps.maxHull,
      shield: caps.maxShield,
      maxShield: caps.maxShield,
      shieldRegenCooldown: 0,
      isCritical: false,
    };
  }
  const hull = Math.max(0, Math.min(caps.maxHull, existing.hull));
  const shield = Math.max(0, Math.min(caps.maxShield, existing.shield));
  return {
    ...existing,
    hull,
    maxHull: caps.maxHull,
    shield,
    maxShield: caps.maxShield,
    isCritical: hull <= 0,
  };
}

export function getStationRepairCost(vitals: StationVitals): RepairCost {
  const missingFraction =
    vitals.maxHull > 0
      ? Math.max(0.15, Math.min(1, (vitals.maxHull - vitals.hull) / vitals.maxHull))
      : 0.5;
  const scale = vitals.isCritical ? 1.0 : missingFraction;
  return {
    credits: Math.max(150, Math.round(900 * scale)),
    materials: [
      { itemId: 'structural_plating', quantity: Math.max(1, Math.round(6 * scale)) },
      { itemId: 'reinforced_alloy', quantity: Math.max(1, Math.round(3 * scale)) },
    ],
  };
}

export function canRepairStationVitals(
  state: UniverseState,
  sectorQ: number,
  sectorR: number,
): DefencePlatformActionCheck & { cost: RepairCost | null; vitals: StationVitals } {
  const vitals = getOrCreateStationVitals(state, sectorQ, sectorR);
  if (vitals.hull >= vitals.maxHull && vitals.shield >= vitals.maxShield) {
    return {
      allowed: false,
      reason: 'Station is at full integrity.',
      cost: null,
      vitals,
      hasEnoughCredits: true,
      hasEnoughMaterials: true,
    };
  }
  const cost = getStationRepairCost(vitals);
  const hasEnoughCredits = state.credits >= cost.credits;
  const hasEnoughMaterials = cost.materials.every(
    (m) => getAvailableStationItemCount(state, m.itemId) >= m.quantity,
  );
  if (!state.ship.isDocked) {
    return {
      allowed: false,
      reason: 'Dock at the outpost to run station repairs.',
      cost,
      vitals,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughCredits) {
    return {
      allowed: false,
      reason: 'Insufficient Credits.',
      cost,
      vitals,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  if (!hasEnoughMaterials) {
    return {
      allowed: false,
      reason: 'Insufficient materials in Cargo Hold & Warehouse.',
      cost,
      vitals,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }
  return {
    allowed: true,
    reason: null,
    cost,
    vitals,
    hasEnoughCredits,
    hasEnoughMaterials,
  };
}

export function repairStationVitals(
  state: UniverseState,
  sectorQ: number,
  sectorR: number,
): {
  nextState: UniverseState;
  vitals: StationVitals | null;
  reason: string | null;
} {
  const check = canRepairStationVitals(state, sectorQ, sectorR);
  if (!check.allowed || !check.cost) {
    return { nextState: state, vitals: null, reason: check.reason };
  }
  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    check.cost.materials.map((m) => ({ itemId: m.itemId, quantity: m.quantity })),
  );
  const key = sectorKey(sectorQ, sectorR);
  const restored: StationVitals = {
    hull: check.vitals.maxHull,
    maxHull: check.vitals.maxHull,
    shield: check.vitals.maxShield,
    maxShield: check.vitals.maxShield,
    shieldRegenCooldown: 0,
    isCritical: false,
  };
  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      credits: state.credits - check.cost.credits,
      stationVitals: {
        ...(state.stationVitals ?? {}),
        [key]: restored,
      },
    },
    vitals: restored,
    reason: null,
  };
}

export function tickStationVitals(
  stationVitals: Record<string, StationVitals> | undefined,
  dt: number,
): Record<string, StationVitals> {
  if (!stationVitals || dt <= 0) {
    return stationVitals ? { ...stationVitals } : {};
  }
  let changed = false;
  const next: Record<string, StationVitals> = {};
  for (const [key, v] of Object.entries(stationVitals)) {
    if (v.isCritical || v.hull <= 0) {
      next[key] = v;
      continue;
    }
    const nextCooldown = Math.max(0, v.shieldRegenCooldown - dt);
    let nextShield = v.shield;
    if (nextCooldown <= 0 && nextShield < v.maxShield) {
      nextShield = Math.min(
        v.maxShield,
        nextShield + v.maxShield * STATION_SHIELD_REGEN_RATE * dt,
      );
    }
    if (nextCooldown !== v.shieldRegenCooldown || nextShield !== v.shield) {
      changed = true;
      next[key] = { ...v, shield: nextShield, shieldRegenCooldown: nextCooldown };
    } else {
      next[key] = v;
    }
  }
  return changed ? next : stationVitals;
}

export function sanitizeStationVitals(
  raw: unknown,
): Record<string, StationVitals> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, StationVitals> = {};
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const maxHull =
      typeof obj.maxHull === 'number' && Number.isFinite(obj.maxHull) && obj.maxHull > 0
        ? obj.maxHull
        : 1200;
    const hull =
      typeof obj.hull === 'number' && Number.isFinite(obj.hull)
        ? Math.max(0, Math.min(maxHull, obj.hull))
        : maxHull;
    const maxShield =
      typeof obj.maxShield === 'number' && Number.isFinite(obj.maxShield) && obj.maxShield > 0
        ? obj.maxShield
        : 800;
    const shield =
      typeof obj.shield === 'number' && Number.isFinite(obj.shield)
        ? Math.max(0, Math.min(maxShield, obj.shield))
        : maxShield;
    const shieldRegenCooldown =
      typeof obj.shieldRegenCooldown === 'number' &&
      Number.isFinite(obj.shieldRegenCooldown)
        ? Math.max(0, obj.shieldRegenCooldown)
        : 0;
    out[key] = {
      hull,
      maxHull,
      shield,
      maxShield,
      shieldRegenCooldown,
      isCritical: hull <= 0,
    };
  }
  return out;
}

export function sanitizeDefencePlatforms(raw: unknown): DefencePlatform[] {
  if (!Array.isArray(raw)) return [];
  const out: DefencePlatform[] = [];
  const seenKey = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    if (typeof obj.id !== 'string') continue;
    const sectorQ =
      typeof obj.sectorQ === 'number' && Number.isFinite(obj.sectorQ)
        ? Math.trunc(obj.sectorQ)
        : null;
    const sectorR =
      typeof obj.sectorR === 'number' && Number.isFinite(obj.sectorR)
        ? Math.trunc(obj.sectorR)
        : null;
    const slotIndex =
      typeof obj.slotIndex === 'number' && Number.isFinite(obj.slotIndex)
        ? Math.max(0, Math.min(MAX_DEFENCE_PLATFORM_SLOTS - 1, Math.trunc(obj.slotIndex)))
        : null;
    if (sectorQ === null || sectorR === null || slotIndex === null) continue;
    const slotKey = `${sectorQ},${sectorR}:${slotIndex}`;
    if (seenKey.has(slotKey)) continue;
    seenKey.add(slotKey);

    const level: DefencePlatformLevel =
      obj.level === 3 ? 3 : obj.level === 2 ? 2 : 1;
    const spec = DEFENCE_PLATFORM_TIERS[level];
    const maxHull =
      typeof obj.maxHull === 'number' && Number.isFinite(obj.maxHull) && obj.maxHull > 0
        ? obj.maxHull
        : spec.maxHull;
    const hull =
      typeof obj.hull === 'number' && Number.isFinite(obj.hull)
        ? Math.max(0, Math.min(maxHull, obj.hull))
        : maxHull;
    const maxShield =
      typeof obj.maxShield === 'number' && Number.isFinite(obj.maxShield) && obj.maxShield > 0
        ? obj.maxShield
        : spec.maxShield;
    const shield =
      typeof obj.shield === 'number' && Number.isFinite(obj.shield)
        ? Math.max(0, Math.min(maxShield, obj.shield))
        : maxShield;
    const buildTotalSeconds =
      typeof obj.buildTotalSeconds === 'number' &&
      Number.isFinite(obj.buildTotalSeconds) &&
      obj.buildTotalSeconds > 0
        ? obj.buildTotalSeconds
        : DEFENCE_PLATFORM_TIERS[1].buildDurationSeconds;
    const buildRemainingSeconds =
      typeof obj.buildRemainingSeconds === 'number' &&
      Number.isFinite(obj.buildRemainingSeconds)
        ? Math.max(0, Math.min(buildTotalSeconds, obj.buildRemainingSeconds))
        : 0;
    const orbitAngle =
      typeof obj.orbitAngle === 'number' && Number.isFinite(obj.orbitAngle)
        ? obj.orbitAngle
        : (slotIndex * Math.PI * 2) / MAX_DEFENCE_PLATFORM_SLOTS;

    const platform: DefencePlatform = {
      id: obj.id,
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim()
          : `Aegis-${slotIndex + 1}`,
      sectorQ,
      sectorR,
      slotIndex,
      level,
      hull,
      maxHull,
      shield,
      maxShield,
      shieldRegenCooldown:
        typeof obj.shieldRegenCooldown === 'number' &&
        Number.isFinite(obj.shieldRegenCooldown)
          ? Math.max(0, obj.shieldRegenCooldown)
          : 0,
      orbitAngle,
      buildRemainingSeconds,
      buildTotalSeconds,
    };

    if (
      (obj.upgradeTargetLevel === 2 || obj.upgradeTargetLevel === 3) &&
      obj.upgradeTargetLevel > level &&
      typeof obj.upgradeRemainingSeconds === 'number' &&
      Number.isFinite(obj.upgradeRemainingSeconds) &&
      obj.upgradeRemainingSeconds > 0
    ) {
      const upSpec = DEFENCE_PLATFORM_TIERS[obj.upgradeTargetLevel];
      const upTotal =
        typeof obj.upgradeTotalSeconds === 'number' &&
        Number.isFinite(obj.upgradeTotalSeconds) &&
        obj.upgradeTotalSeconds > 0
          ? obj.upgradeTotalSeconds
          : upSpec.buildDurationSeconds;
      platform.upgradeTargetLevel = obj.upgradeTargetLevel;
      platform.upgradeTotalSeconds = upTotal;
      platform.upgradeRemainingSeconds = Math.max(
        0,
        Math.min(upTotal, obj.upgradeRemainingSeconds),
      );
    }

    out.push(platform);
  }
  return out;
}
