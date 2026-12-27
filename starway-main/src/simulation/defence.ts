import type {
  DefencePlatform,
  DefencePlatformLevel,
  StationBuildCostItem,
  UniverseState,
  Vec2,
} from '../types/universe';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getStationDeckLevel } from './stationModifiers';

export const DEFENCE_PLATFORM_ORBIT_RADIUS = 310;
export const DEFENCE_PLATFORM_ORBIT_SPEED = 0.085;
export const MAX_DEFENCE_PLATFORM_SLOTS = 3;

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
          upgradeTargetLevel: undefined,
          upgradeRemainingSeconds: undefined,
          upgradeTotalSeconds: undefined,
        };
      }
      return { ...p, upgradeRemainingSeconds: nextRem };
    }
    return p;
  });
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
