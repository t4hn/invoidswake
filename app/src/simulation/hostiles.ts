import {
  ClaimedTerritory,
  DefencePlatform,
  ExhaustParticle,
  FaunaColorVariantSpec,
  HomeBaseConfig,
  HostileArchetypeId,
  HostileArchetypeSpec,
  HostileDestroyedEvent,
  HostileShip,
  LocalSystemVessel,
  MiningPickupReadout,
  NpcFaction,
  OwnedShip,
  RefinedMaterialId,
  SalvagePoiResolution,
  SectorData,
  StationVitals,
  Vec2,
  WeaponImpactEffect,
  WeaponProjectile,
} from '../types/universe';
import {
  DEFENCE_PLATFORM_HIT_RADIUS,
  DEFENCE_PLATFORM_REGEN_DELAY_SECONDS,
  DEFENCE_PLATFORM_TIERS,
  getDefencePlatformPosition,
  isDefencePlatformActive,
  STATION_HIT_RADIUS,
  STATION_REGEN_DELAY_SECONDS,
} from './defence';
import { applyShipDamage } from './health';
import { hexDistance } from './hexMath';
import { addItemToShipHold, getInventoryItemDef } from './inventory';
import { normalizeAngleDiff } from './mining';
import {
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  NPC_OUTPOST_HAIL_RANGE,
} from './npcFactions';
import { START_GRID_X, START_GRID_Y } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { isSalvagePoi } from './salvageCatalog';
import { WEAPON_IMPACT_EFFECT_DURATION } from './weapons';

/** Percentage chance an unresolved salvage/derelict POI in Ring 2+ spawns Sentinel Defense Drones. */
export const SENTINEL_DRONE_POI_CHANCE = 0.35;
/** Rare chance an unclaimed Ring 2–3 sector hosts a Frontier Raider patrol. */
export const RAIDER_PATROL_BASE_CHANCE = 0.12;
/** Slightly elevated (still uncommon) chance in deep outer frontier (Ring 4+ or Class II–III). */
export const RAIDER_PATROL_DEEP_CHANCE = 0.18;
/** Uncommon chance an eligible unclaimed sector spawns aggressive space fauna. */
export const FAUNA_BASE_CHANCE = 0.16;
/** Elevated chance in matching niche habitats (voids, belt clusters, bio sanctuaries, ion storms). */
export const FAUNA_NICHE_CHANCE = 0.28;
/** Brief telegraph duration before an alerted hostile opens fire. */
export const HOSTILE_ALERT_TELEGRAPH_SECONDS = 0.85;
/** Defensive range around player PATROL corvettes for intercepting nearby hostiles. */
export const ALLY_PATROL_ENGAGE_RANGE = 760;

export const HOSTILE_ARCHETYPE_CATALOG: Readonly<
  Record<HostileArchetypeId, HostileArchetypeSpec>
> = {
  SENTINEL_DRONE: {
    id: 'SENTINEL_DRONE',
    factionId: 'DERELICT_AUTOMATA',
    name: 'Sentinel Defense Drone',
    shortLabel: 'Sentinel Drone',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 65,
    maxShield: 45,
    shieldRegenRate: 6,
    shieldRegenDelay: 4.8,
    maxSpeed: 175,
    turnSpeed: 5.4,
    collisionRadius: 15,
    aggroRange: 660,
    disengageRange: 1220,
    preferredCombatRange: 300,
    weaponDamage: 7,
    weaponFireRate: 1.35,
    weaponSpeed: 920,
    weaponRange: 680,
    salvoBarrels: 1,
    bountyCredits: 75,
    accentColor: '#EF4444',
    coreColor: '#FEE2E2',
    drawWidth: 28,
  },
  ANCIENT_DEFENCE_DRONE: {
    id: 'ANCIENT_DEFENCE_DRONE',
    factionId: 'DERELICT_AUTOMATA',
    name: 'Ancient Defence Drone',
    shortLabel: 'Ancient Drone',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 175,
    maxShield: 165,
    shieldRegenRate: 14,
    shieldRegenDelay: 4.0,
    maxSpeed: 245,
    turnSpeed: 6.0,
    collisionRadius: 17,
    aggroRange: 860,
    disengageRange: 1750,
    preferredCombatRange: 340,
    weaponDamage: 11,
    weaponFireRate: 1.45,
    weaponSpeed: 1060,
    weaponRange: 820,
    salvoBarrels: 2,
    bountyCredits: 320,
    accentColor: '#38BDF8',
    coreColor: '#E0F2FE',
    drawWidth: 36,
  },
  RAIDER_INTERCEPTOR: {
    id: 'RAIDER_INTERCEPTOR',
    factionId: 'FRONTIER_RAIDERS',
    name: 'Frontier Raider Interceptor',
    shortLabel: 'Interceptor',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 55,
    maxShield: 35,
    shieldRegenRate: 6,
    shieldRegenDelay: 4.2,
    maxSpeed: 365,
    turnSpeed: 7.4,
    collisionRadius: 13,
    aggroRange: 940,
    disengageRange: 1800,
    preferredCombatRange: 290,
    weaponDamage: 6,
    weaponFireRate: 2.55,
    weaponSpeed: 1140,
    weaponRange: 760,
    salvoBarrels: 1,
    bountyCredits: 90,
    accentColor: '#FB7185',
    coreColor: '#FFF1F2',
    drawWidth: 26,
  },
  RAIDER_SCOUT: {
    id: 'RAIDER_SCOUT',
    factionId: 'FRONTIER_RAIDERS',
    name: 'Frontier Raider Scout',
    shortLabel: 'Raider Scout',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 95,
    maxShield: 70,
    shieldRegenRate: 8,
    shieldRegenDelay: 4.5,
    maxSpeed: 315,
    turnSpeed: 6.2,
    collisionRadius: 17,
    aggroRange: 960,
    disengageRange: 1850,
    preferredCombatRange: 360,
    weaponDamage: 9,
    weaponFireRate: 2.0,
    weaponSpeed: 1080,
    weaponRange: 820,
    salvoBarrels: 1,
    bountyCredits: 130,
    accentColor: '#F43F5E',
    coreColor: '#FFE4E6',
    drawWidth: 36,
  },
  RAIDER_CORVETTE: {
    id: 'RAIDER_CORVETTE',
    factionId: 'FRONTIER_RAIDERS',
    name: 'Frontier Raider Corvette',
    shortLabel: 'Raider Corvette',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 210,
    maxShield: 160,
    shieldRegenRate: 13,
    shieldRegenDelay: 4.8,
    maxSpeed: 235,
    turnSpeed: 3.6,
    collisionRadius: 23,
    aggroRange: 1120,
    disengageRange: 2100,
    preferredCombatRange: 440,
    weaponDamage: 12,
    weaponFireRate: 1.55,
    weaponSpeed: 1020,
    weaponRange: 920,
    salvoBarrels: 2,
    bountyCredits: 260,
    accentColor: '#DC2626',
    coreColor: '#FECACA',
    drawWidth: 44,
  },
  RAIDER_FRIGATE: {
    id: 'RAIDER_FRIGATE',
    factionId: 'FRONTIER_RAIDERS',
    name: 'Frontier Raider Frigate',
    shortLabel: 'Raider Frigate',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 360,
    maxShield: 240,
    shieldRegenRate: 15,
    shieldRegenDelay: 5.2,
    maxSpeed: 135,
    turnSpeed: 2.1,
    collisionRadius: 31,
    aggroRange: 1140,
    disengageRange: 2200,
    preferredCombatRange: 480,
    weaponDamage: 14,
    weaponFireRate: 0.95,
    weaponSpeed: 810,
    weaponRange: 960,
    salvoBarrels: 3,
    bountyCredits: 420,
    accentColor: '#EA580C',
    coreColor: '#FFEDD5',
    drawWidth: 62,
  },
  RAIDER_DREADNOUGHT: {
    id: 'RAIDER_DREADNOUGHT',
    factionId: 'FRONTIER_RAIDERS',
    name: 'Frontier Raider Dreadnought',
    shortLabel: 'Dreadnought',
    behaviorKind: 'ORBIT_SHOOT',
    maxHull: 620,
    maxShield: 420,
    shieldRegenRate: 20,
    shieldRegenDelay: 5.6,
    maxSpeed: 95,
    turnSpeed: 1.35,
    collisionRadius: 42,
    aggroRange: 1240,
    disengageRange: 2350,
    preferredCombatRange: 520,
    weaponDamage: 18,
    weaponFireRate: 0.78,
    weaponSpeed: 760,
    weaponRange: 1020,
    salvoBarrels: 4,
    bountyCredits: 780,
    accentColor: '#B91C1C',
    coreColor: '#FEF08A',
    drawWidth: 84,
  },
  VOID_MITE: {
    id: 'VOID_MITE',
    factionId: 'VOID_FAUNA',
    name: 'Void Mite',
    shortLabel: 'Void Mite',
    behaviorKind: 'RAM_LUNGE',
    temperament: 'TERRITORIAL',
    sizeClass: 'SWARMER',
    maxHull: 36,
    maxShield: 16,
    shieldRegenRate: 4,
    shieldRegenDelay: 4.5,
    maxSpeed: 370,
    turnSpeed: 9.2,
    collisionRadius: 10,
    aggroRange: 760,
    disengageRange: 1450,
    preferredCombatRange: 155,
    weaponDamage: 4,
    weaponFireRate: 1.4,
    weaponSpeed: 840,
    weaponRange: 440,
    salvoBarrels: 1,
    lungeSpeed: 620,
    lungeDamage: 9,
    lungeCooldown: 2.2,
    bountyCredits: 65,
    accentColor: '#84CC16',
    coreColor: '#ECFCCB',
    drawWidth: 20,
  },
  PLASMA_WASP: {
    id: 'PLASMA_WASP',
    factionId: 'VOID_FAUNA',
    name: 'Plasma Wasp',
    shortLabel: 'Plasma Wasp',
    behaviorKind: 'ORBIT_SHOOT',
    temperament: 'TERRITORIAL',
    sizeClass: 'SMALL',
    maxHull: 62,
    maxShield: 36,
    shieldRegenRate: 7,
    shieldRegenDelay: 4.2,
    maxSpeed: 330,
    turnSpeed: 7.8,
    collisionRadius: 13,
    aggroRange: 880,
    disengageRange: 1680,
    preferredCombatRange: 255,
    weaponDamage: 6,
    weaponFireRate: 1.75,
    weaponSpeed: 980,
    weaponRange: 640,
    salvoBarrels: 2,
    bountyCredits: 105,
    accentColor: '#F59E0B',
    coreColor: '#FEF3C7',
    drawWidth: 28,
  },
  RIFT_STALKER: {
    id: 'RIFT_STALKER',
    factionId: 'VOID_FAUNA',
    name: 'Rift Stalker',
    shortLabel: 'Rift Stalker',
    behaviorKind: 'RAM_LUNGE',
    temperament: 'TERRITORIAL',
    sizeClass: 'MEDIUM',
    maxHull: 88,
    maxShield: 44,
    shieldRegenRate: 6,
    shieldRegenDelay: 5.0,
    maxSpeed: 295,
    turnSpeed: 7.0,
    collisionRadius: 20,
    aggroRange: 920,
    disengageRange: 1750,
    preferredCombatRange: 215,
    weaponDamage: 6,
    weaponFireRate: 0.78,
    weaponSpeed: 780,
    weaponRange: 540,
    salvoBarrels: 1,
    lungeSpeed: 545,
    lungeDamage: 16,
    lungeCooldown: 3.1,
    bountyCredits: 145,
    accentColor: '#2DD4BF',
    coreColor: '#CCFBF1',
    drawWidth: 48,
  },
  CRAG_LEECH: {
    id: 'CRAG_LEECH',
    factionId: 'VOID_FAUNA',
    name: 'Ore Leech',
    shortLabel: 'Ore Leech',
    behaviorKind: 'AMBUSHER',
    temperament: 'TERRITORIAL',
    sizeClass: 'MEDIUM',
    maxHull: 125,
    maxShield: 32,
    shieldRegenRate: 4,
    shieldRegenDelay: 5.5,
    maxSpeed: 245,
    turnSpeed: 5.8,
    collisionRadius: 18,
    aggroRange: 580,
    disengageRange: 1380,
    preferredCombatRange: 230,
    weaponDamage: 6,
    weaponFireRate: 1.05,
    weaponSpeed: 720,
    weaponRange: 540,
    salvoBarrels: 3,
    lungeSpeed: 420,
    lungeDamage: 14,
    lungeCooldown: 3.8,
    bountyCredits: 155,
    accentColor: '#A3E635',
    coreColor: '#ECFCCB',
    drawWidth: 40,
  },
  SPORE_MEDUSA: {
    id: 'SPORE_MEDUSA',
    factionId: 'VOID_FAUNA',
    name: 'Spore Medusa',
    shortLabel: 'Spore Medusa',
    behaviorKind: 'PULSE_AOE',
    temperament: 'TERRITORIAL',
    sizeClass: 'LARGE',
    maxHull: 220,
    maxShield: 165,
    shieldRegenRate: 14,
    shieldRegenDelay: 4.4,
    maxSpeed: 135,
    turnSpeed: 3.4,
    collisionRadius: 34,
    aggroRange: 820,
    disengageRange: 1660,
    preferredCombatRange: 295,
    weaponDamage: 12,
    weaponFireRate: 1.1,
    weaponSpeed: 680,
    weaponRange: 720,
    salvoBarrels: 1,
    pulseRadius: 330,
    pulseDamage: 28,
    pulseCooldown: 3.6,
    bountyCredits: 285,
    accentColor: '#E879F9',
    coreColor: '#FAE8FF',
    drawWidth: 76,
  },
  ABYSSAL_HYDRA: {
    id: 'ABYSSAL_HYDRA',
    factionId: 'VOID_FAUNA',
    name: 'Abyssal Hydra',
    shortLabel: 'Abyssal Hydra',
    behaviorKind: 'RAM_LUNGE',
    temperament: 'APEX_HOSTILE',
    sizeClass: 'LARGE',
    maxHull: 360,
    maxShield: 220,
    shieldRegenRate: 16,
    shieldRegenDelay: 4.8,
    maxSpeed: 165,
    turnSpeed: 3.2,
    collisionRadius: 40,
    aggroRange: 1020,
    disengageRange: 1960,
    preferredCombatRange: 340,
    weaponDamage: 13,
    weaponFireRate: 1.05,
    weaponSpeed: 820,
    weaponRange: 820,
    salvoBarrels: 3,
    lungeSpeed: 460,
    lungeDamage: 28,
    lungeCooldown: 4.2,
    bountyCredits: 480,
    accentColor: '#A855F7',
    coreColor: '#F3E8FF',
    drawWidth: 96,
  },
  SOLAR_BEHEMOTH: {
    id: 'SOLAR_BEHEMOTH',
    factionId: 'VOID_FAUNA',
    name: 'Solar Behemoth',
    shortLabel: 'Solar Behemoth',
    behaviorKind: 'PULSE_AOE',
    temperament: 'APEX_HOSTILE',
    sizeClass: 'COLOSSAL',
    maxHull: 640,
    maxShield: 380,
    shieldRegenRate: 22,
    shieldRegenDelay: 5.2,
    maxSpeed: 102,
    turnSpeed: 1.75,
    collisionRadius: 54,
    aggroRange: 1180,
    disengageRange: 2250,
    preferredCombatRange: 420,
    weaponDamage: 16,
    weaponFireRate: 0.85,
    weaponSpeed: 760,
    weaponRange: 940,
    salvoBarrels: 4,
    pulseRadius: 410,
    pulseDamage: 36,
    pulseCooldown: 4.4,
    bountyCredits: 840,
    accentColor: '#F97316',
    coreColor: '#FFEDD5',
    drawWidth: 136,
  },
};

export function getHostileSpec(
  archetypeId: HostileArchetypeId,
): HostileArchetypeSpec {
  return HOSTILE_ARCHETYPE_CATALOG[archetypeId];
}

import { FAUNA_COLOR_VARIANTS } from './colorVariants';

export { FAUNA_COLOR_VARIANTS };

/**
 * Selects a weighted random colour variant for a VOID_FAUNA archetype.
 */
export function pickFaunaColorVariant(
  archetypeId: HostileArchetypeId,
  rng: SeededRng,
): FaunaColorVariantSpec | null {
  const pool = FAUNA_COLOR_VARIANTS[archetypeId];
  if (!pool || pool.length === 0) return null;
  let totalWeight = 0;
  for (let i = 0; i < pool.length; i++) {
    totalWeight += pool[i].weight;
  }
  if (totalWeight <= 0) return pool[0];
  let roll = rng.range(0, totalWeight);
  for (let i = 0; i < pool.length; i++) {
    roll -= pool[i].weight;
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function getHostileColorVariant(
  archetypeId: HostileArchetypeId,
  variantId?: string,
): FaunaColorVariantSpec | null {
  if (!variantId) return null;
  const pool = FAUNA_COLOR_VARIANTS[archetypeId];
  if (!pool) return null;
  return pool.find((v) => v.id === variantId) ?? null;
}

export function isSectorEligibleForRaiders(params: {
  sector: Pick<SectorData, 'gridX' | 'gridY' | 'key'>;
  npcFactions?: readonly NpcFaction[];
  homeBase?: HomeBaseConfig | null;
  claimedTerritories?: Record<string, ClaimedTerritory>;
}): boolean {
  const { sector, npcFactions, homeBase, claimedTerritories } = params;
  const dist = hexDistance(
    START_GRID_X,
    START_GRID_Y,
    sector.gridX,
    sector.gridY,
  );
  if (dist < 2) return false;

  // Raiders never enter NPC Faction claimed space
  if (getNpcFactionClaimAt(npcFactions, sector.gridX, sector.gridY)) {
    return false;
  }

  // Raiders never spawn in player Home Base or player-claimed frontier sectors
  if (homeBase && homeBase.q === sector.gridX && homeBase.r === sector.gridY) {
    return false;
  }
  if (claimedTerritories && claimedTerritories[sector.key]) {
    return false;
  }

  return true;
}

export interface CreateSectorHostilesParams {
  globalSeed: string;
  sector: SectorData;
  npcFactions?: readonly NpcFaction[];
  homeBase?: HomeBaseConfig | null;
  claimedTerritories?: Record<string, ClaimedTerritory>;
  salvageStates?: Record<string, Record<string, SalvagePoiResolution>>;
  salvagedVoidgateWrecks?: Record<string, boolean>;
}

function buildHostileInstance(
  id: string,
  archetypeId: HostileArchetypeId,
  anchorX: number,
  anchorY: number,
  orbitRadius: number,
  initialAngle: number,
  orbitDirection: 1 | -1,
  anchorPoiId?: string | null,
  colorVariantId?: string,
): HostileShip {
  const spec = getHostileSpec(archetypeId);
  const variant = getHostileColorVariant(archetypeId, colorVariantId);
  const x = anchorX + Math.cos(initialAngle) * orbitRadius;
  const y = anchorY + Math.sin(initialAngle) * orbitRadius;
  const tangentAngle = initialAngle + (Math.PI / 2) * orbitDirection;
  const displayName =
    variant && variant.rarity !== 'COMMON'
      ? `${variant.label} ${spec.name}`
      : spec.name;
  return {
    id,
    archetypeId,
    factionId: spec.factionId,
    name: displayName,
    colorVariantId: variant?.id,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: tangentAngle,
    hull: spec.maxHull,
    maxHull: spec.maxHull,
    shield: spec.maxShield,
    maxShield: spec.maxShield,
    shieldRegenCooldown: 0,
    shieldHitFlash: 0,
    hullHitFlash: 0,
    aiState: 'PATROL',
    alertTimer: 0,
    weaponCooldown: 0.4,
    lungeTimer: 0,
    lungeCooldown: 0.6,
    pulseCooldown: 1.2,
    pulseCharge: 0,
    hitCooldown: 0,
    anchorX,
    anchorY,
    orbitRadius,
    orbitDirection,
    anchorPoiId: anchorPoiId ?? null,
  };
}

/**
 * Deterministically populates optional frontier hostiles for a sector:
 * - Ring 0–1: always 100% safe.
 * - Ring 2+ unresolved salvage/derelict POIs: 35% chance to spawn 1–2 Sentinel Defense Drones.
 * - Ring 2+ UNCLAIMED sectors only (never NPC faction or player-claimed space):
 *   rare 12%–18% chance to spawn a small Frontier Raider patrol (1–2 ships),
 *   and uncommon habitat-driven aggressive VOID_FAUNA packs (Rift Stalkers, Ore Leeches, Spore Medusas).
 */
export function createSectorHostiles(
  params: CreateSectorHostilesParams,
): HostileShip[] {
  const {
    globalSeed,
    sector,
    npcFactions,
    homeBase,
    claimedTerritories,
    salvageStates,
    salvagedVoidgateWrecks,
  } = params;

  const hostiles: HostileShip[] = [];

  // 0. Ancient Defence Drones (4-6 powerful precursor drones guarding unsalvaged Fallen Voidgate Wrecks)
  if (
    sector.fallenVoidgateWreck &&
    !salvagedVoidgateWrecks?.[sector.key]
  ) {
    const wreck = sector.fallenVoidgateWreck;
    const guardRng = new SeededRng(
      hashStringToSeed(`${globalSeed}::VOIDGATE_GUARD::${sector.key}::${wreck.id}`),
    );
    const guardCount = guardRng.int(4, 6);
    const baseAngle = guardRng.range(0, Math.PI * 2);
    const dir: 1 | -1 = guardRng.chance(0.5) ? 1 : -1;
    for (let i = 0; i < guardCount; i++) {
      const orbitAngle =
        baseAngle + (i * Math.PI * 2) / guardCount + guardRng.range(-0.18, 0.18);
      const orbitRadius = wreck.radius + guardRng.range(135, 225);
      hostiles.push(
        buildHostileInstance(
          `${sector.key}-ancient-drone-${i}`,
          'ANCIENT_DEFENCE_DRONE',
          wreck.x,
          wreck.y,
          orbitRadius,
          orbitAngle,
          dir,
          wreck.id,
        ),
      );
    }
  }

  const dist = hexDistance(
    START_GRID_X,
    START_GRID_Y,
    sector.gridX,
    sector.gridY,
  );
  if (dist < 2) return hostiles;

  const sectorSalvage = salvageStates?.[sector.key];

  // 1. Sentinel Defense Drones (percentage chance on unresolved salvage/derelict POIs)
  for (let i = 0; i < sector.pois.length; i++) {
    const poi = sector.pois[i];
    if (!isSalvagePoi(poi)) continue;
    if (sectorSalvage && sectorSalvage[poi.id]) continue;

    const poiRng = new SeededRng(
      hashStringToSeed(`${globalSeed}::SENTINEL::${sector.key}::${poi.id}`),
    );
    if (!poiRng.chance(SENTINEL_DRONE_POI_CHANCE)) continue;

    const droneCount =
      sector.hazardClass >= 2 && poiRng.chance(0.35) ? 2 : 1;
    const baseAngle = poiRng.range(0, Math.PI * 2);
    const orbitDir: 1 | -1 = poiRng.chance(0.5) ? 1 : -1;
    const orbitR = Math.max(85, poi.radius + 78);

    for (let d = 0; d < droneCount; d++) {
      const a = baseAngle + (d * Math.PI * 2) / droneCount;
      hostiles.push(
        buildHostileInstance(
          `sentinel-${sector.key}-${poi.id}-${d}`,
          'SENTINEL_DRONE',
          poi.x,
          poi.y,
          orbitR,
          a,
          orbitDir,
          poi.id,
        ),
      );
    }
  }

  // 2. Rare Frontier Raider Patrols & aggressive VOID_FAUNA (strictly unclaimed frontier sectors)
  if (
    isSectorEligibleForRaiders({
      sector,
      npcFactions,
      homeBase,
      claimedTerritories,
    })
  ) {
    const raiderRng = new SeededRng(
      hashStringToSeed(`${globalSeed}::RAIDERS::${sector.key}`),
    );
    const spawnChance =
      dist >= 4 || sector.hazardClass >= 2
        ? RAIDER_PATROL_DEEP_CHANCE
        : RAIDER_PATROL_BASE_CHANCE;

    if (raiderRng.chance(spawnChance)) {
      // Pick an anchor near an outer asteroid belt or open frontier coordinate
      let anchorX = 0;
      let anchorY = 0;
      if (sector.asteroidBelts.length > 0) {
        const belt = raiderRng.pick(sector.asteroidBelts);
        const r = (belt.innerRadius + belt.outerRadius) * 0.5;
        const theta = raiderRng.range(0, Math.PI * 2);
        anchorX = Math.cos(theta) * r;
        anchorY = Math.sin(theta) * r;
      } else {
        const r = raiderRng.range(1800, 3800);
        const theta = raiderRng.range(0, Math.PI * 2);
        anchorX = Math.cos(theta) * r;
        anchorY = Math.sin(theta) * r;
      }

      const baseAngle = raiderRng.range(0, Math.PI * 2);
      const orbitDir: 1 | -1 = raiderRng.chance(0.5) ? 1 : -1;

      let fleet: HostileArchetypeId[];
      if (
        (dist >= 5 || sector.hazardClass >= 3) &&
        raiderRng.chance(0.22)
      ) {
        // Rare Dreadnought Fleet flagship + escorts
        fleet = [
          'RAIDER_DREADNOUGHT',
          'RAIDER_CORVETTE',
          'RAIDER_SCOUT',
          'RAIDER_INTERCEPTOR',
        ];
      } else if (
        (dist >= 4 || sector.hazardClass >= 2) &&
        raiderRng.chance(0.38)
      ) {
        // Heavy Blockade tank frigate + escorts
        fleet = [
          'RAIDER_FRIGATE',
          'RAIDER_CORVETTE',
          'RAIDER_INTERCEPTOR',
          ...(raiderRng.chance(0.5) ? (['RAIDER_INTERCEPTOR'] as const) : []),
        ];
      } else if (
        (dist >= 3 || sector.hazardClass >= 2) &&
        raiderRng.chance(0.55)
      ) {
        // Raiding Pack corvette + wingmen
        fleet = [
          'RAIDER_CORVETTE',
          raiderRng.chance(0.5) ? 'RAIDER_SCOUT' : 'RAIDER_INTERCEPTOR',
          'RAIDER_INTERCEPTOR',
        ];
      } else {
        // Light Scout Wing
        fleet = raiderRng.chance(0.5)
          ? ['RAIDER_SCOUT', 'RAIDER_INTERCEPTOR', 'RAIDER_INTERCEPTOR']
          : ['RAIDER_SCOUT', 'RAIDER_SCOUT'];
      }

      for (let f = 0; f < fleet.length; f++) {
        const arch = fleet[f];
        const isCapital =
          arch === 'RAIDER_DREADNOUGHT' || arch === 'RAIDER_FRIGATE';
        const orbitR = isCapital
          ? 165
          : arch === 'RAIDER_CORVETTE'
            ? 235
            : 280 + f * 35;
        const a = baseAngle + (f * Math.PI * 2) / Math.max(1, fleet.length);
        hostiles.push(
          buildHostileInstance(
            `raider-${arch.toLowerCase()}-${sector.key}-${f}`,
            arch,
            anchorX,
            anchorY,
            orbitR,
            a,
            orbitDir,
          ),
        );
      }
    }

    // 3. Aggressive Space Fauna (VOID_FAUNA) tied to sector habitats & clear scale hierarchy
    const faunaRng = new SeededRng(
      hashStringToSeed(`${globalSeed}::FAUNA::${sector.key}`),
    );
    const hasIonStorm = sector.phenomena.some((p) => p.kind === 'ION_STORM');
    const hasNebulaTag = sector.tags.includes('NEBULA_CLOUD');
    const hasLuminousStar = sector.stars.some(
      (s) =>
        s.objectKind === 'MAIN_SEQUENCE' &&
        (s.spectralClass === 'O' ||
          s.spectralClass === 'B' ||
          s.spectralClass === 'A' ||
          s.spectralClass === 'F'),
    );
    const isMedusaHabitat =
      sector.archetype === 'BIO_SANCTUARY' ||
      sector.kind === 'EXOTIC_SYSTEM' ||
      hasIonStorm ||
      hasNebulaTag;
    const isLeechHabitat =
      sector.asteroidBelts.length > 0 &&
      (sector.archetype === 'BELT_CLUSTER' ||
        sector.archetype === 'FORGE_SYSTEM');
    const isStalkerHabitat =
      sector.regionKind === 'GALACTIC_VOID' ||
      sector.kind === 'DEEP_SPACE' ||
      dist >= 4;
    const isMiteHabitat =
      sector.asteroidBelts.length > 0 ||
      sector.archetype === 'SHIP_GRAVEYARD' ||
      sector.regionKind === 'GALACTIC_VOID';
    const isWaspHabitat =
      sector.archetype === 'FORGE_SYSTEM' ||
      hasLuminousStar ||
      sector.tags.includes('HIGH_LUMINOSITY');
    const isHydraHabitat =
      (dist >= 3 || sector.hazardClass >= 2) &&
      (sector.regionKind === 'GALACTIC_VOID' ||
        sector.archetype === 'RELIC_ANOMALY' ||
        sector.kind === 'DEEP_SPACE' ||
        hasNebulaTag);
    const isBehemothHabitat =
      (dist >= 4 || sector.hazardClass >= 2) &&
      (sector.archetype === 'FORGE_SYSTEM' ||
        sector.archetype === 'BIO_SANCTUARY' ||
        sector.kind === 'EXOTIC_SYSTEM' ||
        sector.tags.includes('HIGH_LUMINOSITY'));

    const faunaChance =
      isMedusaHabitat ||
      isLeechHabitat ||
      isStalkerHabitat ||
      isWaspHabitat ||
      isMiteHabitat
        ? FAUNA_NICHE_CHANCE
        : FAUNA_BASE_CHANCE;

    if (faunaRng.chance(faunaChance)) {
      const candidates: HostileArchetypeId[] = [];
      if (isMiteHabitat) candidates.push('VOID_MITE');
      if (isWaspHabitat) candidates.push('PLASMA_WASP');
      if (isStalkerHabitat) candidates.push('RIFT_STALKER');
      if (sector.asteroidBelts.length > 0) {
        candidates.push('CRAG_LEECH');
        if (isLeechHabitat) candidates.push('CRAG_LEECH');
      }
      if (isMedusaHabitat) candidates.push('SPORE_MEDUSA');
      if (isHydraHabitat) candidates.push('ABYSSAL_HYDRA');
      if (isBehemothHabitat) candidates.push('SOLAR_BEHEMOTH');
      if (candidates.length === 0) candidates.push('RIFT_STALKER');

      const chosen = faunaRng.pick(candidates);
      const orbitDir: 1 | -1 = faunaRng.chance(0.5) ? 1 : -1;
      const baseAngle = faunaRng.range(0, Math.PI * 2);

      if (chosen === 'VOID_MITE') {
        // Fast-darting swarmer brood (4–6 tiny mites)
        let ax = 0;
        let ay = 0;
        if (sector.asteroidBelts.length > 0) {
          const belt = faunaRng.pick(sector.asteroidBelts);
          const r = (belt.innerRadius + belt.outerRadius) * 0.5;
          const theta = faunaRng.range(0, Math.PI * 2);
          ax = Math.cos(theta) * r;
          ay = Math.sin(theta) * r;
        } else {
          const r = faunaRng.range(1700, 3800);
          const theta = faunaRng.range(0, Math.PI * 2);
          ax = Math.cos(theta) * r;
          ay = Math.sin(theta) * r;
        }
        const swarmCount = faunaRng.int(4, 6);
        for (let k = 0; k < swarmCount; k++) {
          const variant = pickFaunaColorVariant('VOID_MITE', faunaRng);
          hostiles.push(
            buildHostileInstance(
              `fauna-mite-${sector.key}-${k}`,
              'VOID_MITE',
              ax,
              ay,
              120 + (k % 3) * 45,
              baseAngle + (k * Math.PI * 2) / swarmCount,
              orbitDir,
              null,
              variant?.id,
            ),
          );
        }
      } else if (chosen === 'PLASMA_WASP') {
        // Agile solar stinger flight (3–4 wasps)
        const r = faunaRng.range(1450, 3200);
        const theta = faunaRng.range(0, Math.PI * 2);
        const ax = Math.cos(theta) * r;
        const ay = Math.sin(theta) * r;
        const count = faunaRng.int(3, 4);
        for (let k = 0; k < count; k++) {
          const variant = pickFaunaColorVariant('PLASMA_WASP', faunaRng);
          hostiles.push(
            buildHostileInstance(
              `fauna-wasp-${sector.key}-${k}`,
              'PLASMA_WASP',
              ax,
              ay,
              170 + k * 42,
              baseAngle + (k * Math.PI * 2) / count,
              orbitDir,
              null,
              variant?.id,
            ),
          );
        }
      } else if (chosen === 'CRAG_LEECH' && sector.asteroidBelts.length > 0) {
        const belt = faunaRng.pick(sector.asteroidBelts);
        const r = (belt.innerRadius + belt.outerRadius) * 0.5;
        const theta = faunaRng.range(0, Math.PI * 2);
        const ax = Math.cos(theta) * r;
        const ay = Math.sin(theta) * r;
        const count =
          sector.hazardClass >= 2 || faunaRng.chance(0.45) ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const variant = pickFaunaColorVariant('CRAG_LEECH', faunaRng);
          hostiles.push(
            buildHostileInstance(
              `fauna-leech-${sector.key}-${k}`,
              'CRAG_LEECH',
              ax,
              ay,
              185 + k * 55,
              baseAngle + (k * Math.PI) / count,
              orbitDir,
              null,
              variant?.id,
            ),
          );
        }
      } else if (chosen === 'SPORE_MEDUSA') {
        const r = faunaRng.range(1600, 3600);
        const theta = faunaRng.range(0, Math.PI * 2);
        const ax = Math.cos(theta) * r;
        const ay = Math.sin(theta) * r;
        const count =
          dist >= 4 && faunaRng.chance(0.4) ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const variant = pickFaunaColorVariant('SPORE_MEDUSA', faunaRng);
          hostiles.push(
            buildHostileInstance(
              `fauna-medusa-${sector.key}-${k}`,
              'SPORE_MEDUSA',
              ax,
              ay,
              210 + k * 85,
              baseAngle + k * 2.1,
              orbitDir,
              null,
              variant?.id,
            ),
          );
        }
      } else if (chosen === 'ABYSSAL_HYDRA') {
        // Solo apex predator + optional 2 Void Mite symbiotes
        const r = faunaRng.range(2100, 4200);
        const theta = faunaRng.range(0, Math.PI * 2);
        const ax = Math.cos(theta) * r;
        const ay = Math.sin(theta) * r;
        const variant = pickFaunaColorVariant('ABYSSAL_HYDRA', faunaRng);
        hostiles.push(
          buildHostileInstance(
            `fauna-hydra-${sector.key}-0`,
            'ABYSSAL_HYDRA',
            ax,
            ay,
            195,
            baseAngle,
            orbitDir,
            null,
            variant?.id,
          ),
        );
        if (faunaRng.chance(0.55)) {
          for (let m = 0; m < 2; m++) {
            const miteVar = pickFaunaColorVariant('VOID_MITE', faunaRng);
            hostiles.push(
              buildHostileInstance(
                `fauna-hydra-mite-${sector.key}-${m}`,
                'VOID_MITE',
                ax,
                ay,
                275,
                baseAngle + (m + 1) * 2.1,
                orbitDir,
                null,
                miteVar?.id,
              ),
            );
          }
        }
      } else if (chosen === 'SOLAR_BEHEMOTH') {
        // Massive colossal apex predator + optional Plasma Wasp escorts
        const r = faunaRng.range(1900, 3900);
        const theta = faunaRng.range(0, Math.PI * 2);
        const ax = Math.cos(theta) * r;
        const ay = Math.sin(theta) * r;
        const variant = pickFaunaColorVariant('SOLAR_BEHEMOTH', faunaRng);
        hostiles.push(
          buildHostileInstance(
            `fauna-behemoth-${sector.key}-0`,
            'SOLAR_BEHEMOTH',
            ax,
            ay,
            180,
            baseAngle,
            orbitDir,
            null,
            variant?.id,
          ),
        );
        if (faunaRng.chance(0.5)) {
          for (let w = 0; w < 2; w++) {
            const waspVar = pickFaunaColorVariant('PLASMA_WASP', faunaRng);
            hostiles.push(
              buildHostileInstance(
                `fauna-behemoth-wasp-${sector.key}-${w}`,
                'PLASMA_WASP',
                ax,
                ay,
                290,
                baseAngle + (w + 1) * 2.1,
                orbitDir,
                null,
                waspVar?.id,
              ),
            );
          }
        }
      } else {
        // RIFT_STALKER pack (2–3 agile void predators)
        const r = faunaRng.range(1900, 4100);
        const theta = faunaRng.range(0, Math.PI * 2);
        const ax = Math.cos(theta) * r;
        const ay = Math.sin(theta) * r;
        const packSize =
          dist >= 4 && faunaRng.chance(0.35) ? 3 : 2;
        for (let k = 0; k < packSize; k++) {
          const variant = pickFaunaColorVariant('RIFT_STALKER', faunaRng);
          hostiles.push(
            buildHostileInstance(
              `fauna-stalker-${sector.key}-${k}`,
              'RIFT_STALKER',
              ax,
              ay,
              240 + k * 55,
              baseAngle + (k * Math.PI * 2) / packSize,
              orbitDir,
              null,
              variant?.id,
            ),
          );
        }
      }
    }
  }

  return hostiles;
}

export interface PlayerHostileHit {
  damage: number;
  shieldMultiplier: number;
  hullMultiplier: number;
}

export interface StepHostilesParams {
  globalSeed: string;
  sector: SectorData;
  hostiles: readonly HostileShip[] | undefined;
  projectiles: readonly WeaponProjectile[];
  impacts: readonly WeaponImpactEffect[];
  particles: readonly ExhaustParticle[];
  hangarShips: readonly OwnedShip[];
  activeShipId: string;
  activeCargoSlots: number;
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerCollisionRadius: number;
  isDocked: boolean;
  isDestroyed: boolean;
  npcFactions?: readonly NpcFaction[];
  playerSystemVessels?: readonly LocalSystemVessel[];
  defencePlatforms?: readonly DefencePlatform[];
  outpostPos?: Vec2 | null;
  stationVitals?: StationVitals | null;
  worldTime: number;
  dt: number;
  nextEventId: number;
}

export interface StepHostilesResult {
  nextHostiles: HostileShip[];
  nextProjectiles: WeaponProjectile[];
  nextImpacts: WeaponImpactEffect[];
  nextParticles: ExhaustParticle[];
  nextHangarShips: OwnedShip[];
  nextDefencePlatforms?: DefencePlatform[];
  nextStationVitals?: StationVitals | null;
  creditsEarned: number;
  alertCount: number;
  hostileFireCount: number;
  destroyedCount: number;
  lastDestroyedEvent: HostileDestroyedEvent | null;
  pickupReadouts: MiningPickupReadout[];
  playerHits: PlayerHostileHit[];
  nextEventId: number;
}

const LOOT_POOL_LIGHT: readonly RefinedMaterialId[] = [
  'structural_plating',
  'conduit_coil',
  'cryo_coolant',
];
const LOOT_POOL_HEAVY: readonly RefinedMaterialId[] = [
  'reinforced_alloy',
  'flux_cell',
  'avionics_core',
];

/**
 * Pure simulation step for sector hostiles:
 * - Updates hostile AI (PATROL -> ALERT -> ENGAGE -> DISENGAGE) & safe-haven breakoff.
 * - Fires hostile projectiles and allows nearby player PATROL corvettes to defend.
 * - Resolves player/ally projectiles striking hostiles (shield + hull damage, destruction, bounties & loot).
 * - Resolves hostile projectiles striking the player ship.
 */
export function stepHostilesSimulation(
  params: StepHostilesParams,
): StepHostilesResult {
  const {
    globalSeed,
    sector,
    playerX,
    playerY,
    playerVx,
    playerVy,
    playerCollisionRadius,
    isDocked,
    isDestroyed,
    npcFactions,
    playerSystemVessels,
    defencePlatforms,
    outpostPos,
    stationVitals,
    worldTime,
    dt,
  } = params;

  const prevHostiles = params.hostiles ?? [];
  let eventId = params.nextEventId;
  const workingDefencePlatforms = defencePlatforms
    ? defencePlatforms.map((p) => ({ ...p }))
    : undefined;
  let workingStationVitals: StationVitals | null | undefined = stationVitals
    ? { ...stationVitals }
    : stationVitals;

  if (
    prevHostiles.length === 0 &&
    !params.projectiles.some((p) => p.owner === 'HOSTILE')
  ) {
    return {
      nextHostiles: [],
      nextProjectiles: params.projectiles as WeaponProjectile[],
      nextImpacts: params.impacts as WeaponImpactEffect[],
      nextParticles: params.particles as ExhaustParticle[],
      nextHangarShips: params.hangarShips as OwnedShip[],
      nextDefencePlatforms: workingDefencePlatforms,
      nextStationVitals: workingStationVitals,
      creditsEarned: 0,
      alertCount: 0,
      hostileFireCount: 0,
      destroyedCount: 0,
      lastDestroyedEvent: null,
      pickupReadouts: [],
      playerHits: [],
      nextEventId: eventId,
    };
  }

  let workingProjectiles = [...params.projectiles];
  const nextImpacts = [...params.impacts];
  const nextParticles = [...params.particles];
  let nextHangarShips = [...params.hangarShips];
  let creditsEarned = 0;
  let alertCount = 0;
  let hostileFireCount = 0;
  let destroyedCount = 0;
  let lastDestroyedEvent: HostileDestroyedEvent | null = null;
  const pickupReadouts: MiningPickupReadout[] = [];
  const playerHits: PlayerHostileHit[] = [];

  // Check if player is sheltered inside an NPC Enclave Outpost perimeter
  let playerInSafeHaven = isDocked || isDestroyed;
  if (!playerInSafeHaven) {
    const npcCap = getNpcCapitalFactionAt(
      npcFactions,
      sector.gridX,
      sector.gridY,
    );
    if (npcCap) {
      const opPos = getNpcOutpostPosition(npcCap, sector, worldTime);
      if (Math.hypot(playerX - opPos.x, playerY - opPos.y) <= NPC_OUTPOST_HAIL_RANGE) {
        playerInSafeHaven = true;
      }
    }
  }

  // 1. Update hostile AI, movement, shield regen, and weapon firing
  const updatedHostiles: HostileShip[] = [];
  for (let i = 0; i < prevHostiles.length; i++) {
    const h = prevHostiles[i];
    const spec = getHostileSpec(h.archetypeId);
    const variant = getHostileColorVariant(h.archetypeId, h.colorVariantId);
    const accentColor = variant?.accentColor ?? spec.accentColor;
    const coreColor = variant?.coreColor ?? spec.coreColor;
    const damageMultiplier = variant?.damageMultiplier ?? 1.0;

    let hull = h.hull;
    let shield = h.shield;
    let shieldRegenCooldown = Math.max(0, h.shieldRegenCooldown - dt);
    const shieldHitFlash = Math.max(0, h.shieldHitFlash - dt * 4.2);
    const hullHitFlash = Math.max(0, h.hullHitFlash - dt * 3.8);
    let weaponCooldown = Math.max(0, h.weaponCooldown - dt);
    let lungeTimer = Math.max(0, (h.lungeTimer ?? 0) - dt);
    let lungeCooldown = Math.max(0, (h.lungeCooldown ?? 0) - dt);
    let pulseCooldown = Math.max(0, (h.pulseCooldown ?? 0) - dt);
    let pulseCharge = h.pulseCharge ?? 0;
    let hitCooldown = Math.max(0, (h.hitCooldown ?? 0) - dt);
    let aiState = h.aiState;
    let alertTimer = Math.max(0, h.alertTimer - dt);
    const behavior = spec.behaviorKind ?? 'ORBIT_SHOOT';

    const hostileInCombat =
      h.aiState === 'ALERT' || h.aiState === 'ENGAGE';
    if (hostileInCombat) {
      shieldRegenCooldown = Math.max(
        shieldRegenCooldown,
        spec.shieldRegenDelay,
      );
    } else if (shieldRegenCooldown <= 0 && shield < h.maxShield && dt > 0) {
      shield = Math.min(h.maxShield, shield + spec.shieldRegenRate * dt);
    }

    const dxToPlayer = playerX - h.x;
    const dyToPlayer = playerY - h.y;
    const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer);
    const distFromAnchor = Math.hypot(h.x - h.anchorX, h.y - h.anchorY);

    // Choose structure target: active defence platforms take priority; station is only targeted once no active platforms remain in range.
    let targetIsStructure = false;
    let combatTargetX = playerX;
    let combatTargetY = playerY;
    let combatTargetVx = playerVx;
    let combatTargetVy = playerVy;
    let distToTarget = distToPlayer;

    if (outpostPos) {
      let bestPlatPos: Vec2 | null = null;
      let bestPlatDist = spec.aggroRange;
      if (workingDefencePlatforms && workingDefencePlatforms.length > 0) {
        for (let dpi = 0; dpi < workingDefencePlatforms.length; dpi++) {
          const plat = workingDefencePlatforms[dpi];
          if (
            plat.sectorQ !== sector.gridX ||
            plat.sectorR !== sector.gridY ||
            !isDefencePlatformActive(plat)
          ) {
            continue;
          }
          const pPos = getDefencePlatformPosition(plat, outpostPos, worldTime);
          const pd = Math.hypot(pPos.x - h.x, pPos.y - h.y);
          if (pd < bestPlatDist) {
            bestPlatDist = pd;
            bestPlatPos = pPos;
          }
        }
      }

      if (bestPlatPos && (playerInSafeHaven || bestPlatDist <= distToPlayer)) {
        targetIsStructure = true;
        combatTargetX = bestPlatPos.x;
        combatTargetY = bestPlatPos.y;
        combatTargetVx = 0;
        combatTargetVy = 0;
        distToTarget = bestPlatDist;
      } else if (
        !bestPlatPos &&
        workingStationVitals &&
        !workingStationVitals.isCritical
      ) {
        const stationDist = Math.hypot(outpostPos.x - h.x, outpostPos.y - h.y);
        if (
          stationDist <= spec.aggroRange &&
          (playerInSafeHaven || stationDist <= distToPlayer)
        ) {
          targetIsStructure = true;
          combatTargetX = outpostPos.x;
          combatTargetY = outpostPos.y;
          combatTargetVx = 0;
          combatTargetVy = 0;
          distToTarget = stationDist;
        }
      }
    }

    // State transitions
    if (playerInSafeHaven && !targetIsStructure) {
      if (aiState === 'ENGAGE' || aiState === 'ALERT') {
        aiState = 'DISENGAGE';
      }
      pulseCharge = Math.max(0, pulseCharge - dt * 1.5);
    } else if (aiState === 'PATROL') {
      if (distToTarget <= spec.aggroRange) {
        aiState = 'ALERT';
        const fleetStagger =
          h.factionId === 'FRONTIER_RAIDERS'
            ? (i % 4) * 0.18 +
              (h.archetypeId === 'RAIDER_DREADNOUGHT'
                ? 0.35
                : h.archetypeId === 'RAIDER_FRIGATE'
                  ? 0.2
                  : 0)
            : 0;
        alertTimer = HOSTILE_ALERT_TELEGRAPH_SECONDS + fleetStagger;
        if (fleetStagger > 0) {
          weaponCooldown = Math.max(weaponCooldown, 0.15 + fleetStagger * 0.5);
        }
        alertCount += 1;
      }
      pulseCharge = Math.max(0, pulseCharge - dt * 1.5);
    } else if (aiState === 'ALERT') {
      if (distToTarget > spec.disengageRange) {
        aiState = 'DISENGAGE';
      } else if (alertTimer <= 0) {
        aiState = 'ENGAGE';
      }
    } else if (aiState === 'ENGAGE') {
      const leashLimit =
        h.archetypeId === 'SENTINEL_DRONE'
          ? 1400
          : h.archetypeId === 'CRAG_LEECH'
            ? 1450
            : h.factionId === 'VOID_FAUNA'
              ? 2100
              : 2800;
      if (distToTarget > spec.disengageRange || distFromAnchor > leashLimit) {
        aiState = 'DISENGAGE';
        pulseCharge = Math.max(0, pulseCharge - dt * 1.5);
      }
    } else if (aiState === 'DISENGAGE') {
      if (distFromAnchor <= h.orbitRadius + 140) {
        aiState = 'PATROL';
      } else if (
        (!playerInSafeHaven || targetIsStructure) &&
        distToTarget <= spec.aggroRange * 0.65
      ) {
        aiState = 'ENGAGE';
      }
      pulseCharge = Math.max(0, pulseCharge - dt * 1.5);
    }

    // Desired heading & velocity
    let desiredAngle = h.angle;
    let targetSpeed = spec.maxSpeed * 0.48;

    if (aiState === 'PATROL' || aiState === 'DISENGAGE') {
      const relX = h.x - h.anchorX;
      const relY = h.y - h.anchorY;
      const anchorDist = Math.hypot(relX, relY);
      if (anchorDist > h.orbitRadius + 90) {
        desiredAngle = Math.atan2(h.anchorY - h.y, h.anchorX - h.x);
        targetSpeed = spec.maxSpeed * (aiState === 'DISENGAGE' ? 0.78 : 0.55);
      } else {
        const radialAngle =
          anchorDist > 1 ? Math.atan2(relY, relX) : 0;
        const tangent = radialAngle + (Math.PI / 2) * h.orbitDirection;
        const radialPull = (anchorDist - h.orbitRadius) * 0.004;
        desiredAngle = tangent - radialPull * h.orbitDirection;
        targetSpeed = spec.maxSpeed * 0.45;
      }
    } else {
      // ALERT or ENGAGE: face/lead active target (platform, station, or player)
      const leadTime = Math.min(0.65, distToTarget / Math.max(200, spec.weaponSpeed));
      const aimX = combatTargetX + combatTargetVx * leadTime * 0.65;
      const aimY = combatTargetY + combatTargetVy * leadTime * 0.65;
      const angleToAim = Math.atan2(aimY - h.y, aimX - h.x);

      // Lunge / Ram dash trigger for aggressive predators (Rift Stalker, Ore Leech)
      if (
        !targetIsStructure &&
        (behavior === 'RAM_LUNGE' || behavior === 'AMBUSHER') &&
        aiState === 'ENGAGE' &&
        lungeTimer <= 0 &&
        lungeCooldown <= 0 &&
        distToPlayer <= 440 &&
        distToPlayer > spec.collisionRadius + playerCollisionRadius + 16
      ) {
        lungeTimer = 0.55;
        lungeCooldown = spec.lungeCooldown ?? 3.4;
      }

      if (lungeTimer > 0) {
        desiredAngle = Math.atan2(dyToPlayer, dxToPlayer);
        targetSpeed = spec.lungeSpeed ?? spec.maxSpeed * 1.75;
      } else if (distToTarget > spec.preferredCombatRange * 1.18) {
        desiredAngle = angleToAim;
        targetSpeed = spec.maxSpeed * (aiState === 'ALERT' ? 0.65 : 0.96);
      } else if (distToPlayer < spec.preferredCombatRange * 0.72) {
        desiredAngle = angleToAim + Math.PI * 0.68 * h.orbitDirection;
        targetSpeed = spec.maxSpeed * 0.78;
      } else {
        // Strafe smoothly around player while keeping nose mostly toward target
        desiredAngle = angleToAim;
        targetSpeed = spec.maxSpeed * 0.62;
      }

      // Direct bite/ram collision damage during active lunge or very close aggressive contact
      if (
        (behavior === 'RAM_LUNGE' || behavior === 'AMBUSHER') &&
        aiState === 'ENGAGE' &&
        !isDocked &&
        !isDestroyed &&
        hitCooldown <= 0 &&
        distToPlayer <= spec.collisionRadius + playerCollisionRadius + 10
      ) {
        hitCooldown = 0.95;
        lungeTimer = 0;
        playerHits.push({
          damage: Math.round((spec.lungeDamage ?? 14) * damageMultiplier),
          shieldMultiplier: 1.15,
          hullMultiplier: 1.1,
        });
        eventId += 1;
        nextImpacts.push({
          id: eventId,
          x: (h.x + playerX) * 0.5,
          y: (h.y + playerY) * 0.5,
          normalAngle: Math.atan2(dyToPlayer, dxToPlayer),
          age: 0,
          duration: WEAPON_IMPACT_EFFECT_DURATION + 0.12,
          accentColor,
          coreColor,
          radius: 18,
        });
      }

      // Bio-electric AoE pulse charge & discharge (Spore Medusa)
      if (behavior === 'PULSE_AOE' && aiState === 'ENGAGE') {
        const pulseRadius = spec.pulseRadius ?? 270;
        if (pulseCooldown <= 0 && distToPlayer <= pulseRadius * 1.18) {
          pulseCharge = Math.min(1, pulseCharge + dt / 0.95);
          if (pulseCharge >= 1) {
            pulseCharge = 0;
            pulseCooldown = spec.pulseCooldown ?? 4.2;
            hostileFireCount += 1;

            eventId += 1;
            nextImpacts.push({
              id: eventId,
              x: h.x,
              y: h.y,
              normalAngle: 0,
              age: 0,
              duration: 0.62,
              accentColor,
              coreColor,
              radius: pulseRadius * 0.85,
            });

            if (!isDocked && !isDestroyed && distToPlayer <= pulseRadius) {
              playerHits.push({
                damage: Math.round((spec.pulseDamage ?? 18) * damageMultiplier),
                shieldMultiplier: 1.25,
                hullMultiplier: 0.85,
              });
            }
          }
        } else {
          pulseCharge = Math.max(0, pulseCharge - dt * 1.2);
        }
      }

      // Open fire during ENGAGE when roughly aligned and in range
      const aimDiff = Math.abs(normalizeAngleDiff(angleToAim, h.angle));
      if (
        aiState === 'ENGAGE' &&
        lungeTimer <= 0 &&
        weaponCooldown <= 0 &&
        distToTarget <= spec.weaponRange &&
        aimDiff <= 0.34
      ) {
        const barrels = spec.salvoBarrels;
        const maxAge = spec.weaponRange / Math.max(100, spec.weaponSpeed);
        const isScatter = h.factionId === 'VOID_FAUNA' && barrels >= 3;
        const isHeavyTank =
          h.archetypeId === 'RAIDER_FRIGATE' ||
          h.archetypeId === 'RAIDER_DREADNOUGHT';

        for (let b = 0; b < barrels; b++) {
          const spreadOffset = isScatter
            ? (b - (barrels - 1) * 0.5) * 0.22
            : isHeavyTank
              ? (b - (barrels - 1) * 0.5) * 0.06
              : 0;
          const fireAngle = h.angle + spreadOffset;
          const cosF = Math.cos(fireAngle);
          const sinF = Math.sin(fireAngle);
          const lateral =
            barrels === 1
              ? 0
              : barrels === 2
                ? b === 0
                  ? -9.5
                  : 9.5
                : isHeavyTank
                  ? (b - (barrels - 1) * 0.5) * 14
                  : 0;
          const wx = h.x + cosF * (spec.collisionRadius + 4) - sinF * lateral;
          const wy = h.y + sinF * (spec.collisionRadius + 4) + cosF * lateral;
          eventId += 1;
          workingProjectiles.push({
            id: eventId,
            owner: 'HOSTILE',
            weaponKind:
              isHeavyTank || h.archetypeId === 'RAIDER_CORVETTE'
                ? 'TWIN_AUTOCANNON'
                : 'PULSE_LASER',
            x: wx,
            y: wy,
            vx: cosF * spec.weaponSpeed,
            vy: sinF * spec.weaponSpeed,
            angle: fireAngle,
            damage: Math.round(spec.weaponDamage * damageMultiplier),
            shieldMultiplier: h.factionId === 'VOID_FAUNA' ? 1.15 : 1.0,
            hullMultiplier: 1.0,
            age: 0,
            maxAge,
            accentColor,
            coreColor,
            boltLength:
              h.archetypeId === 'RAIDER_DREADNOUGHT'
                ? 30
                : h.archetypeId === 'RAIDER_FRIGATE'
                  ? 26
                  : h.archetypeId === 'RAIDER_CORVETTE'
                    ? 22
                    : h.archetypeId === 'RAIDER_INTERCEPTOR'
                      ? 14
                      : h.factionId === 'VOID_FAUNA'
                        ? 13
                        : 16,
            boltWidth:
              h.archetypeId === 'RAIDER_DREADNOUGHT'
                ? 4.6
                : h.archetypeId === 'RAIDER_FRIGATE'
                  ? 3.8
                  : h.archetypeId === 'RAIDER_CORVETTE'
                    ? 3.0
                    : h.archetypeId === 'RAIDER_INTERCEPTOR'
                      ? 1.9
                      : h.factionId === 'VOID_FAUNA'
                        ? 3.2
                        : 2.3,
          });
        }
        weaponCooldown = 1 / Math.max(0.25, spec.weaponFireRate);
        hostileFireCount += 1;
      }
    }

    // Smooth turn & velocity steering (stasis tether dampens speed while beam-locked)
    const nextStasisSlowTimer = Math.max(0, (h.stasisSlowTimer ?? 0) - dt);
    const nextContainmentProgress =
      nextStasisSlowTimer > 0
        ? h.containmentProgress ?? 0
        : Math.max(0, (h.containmentProgress ?? 0) - dt * 0.22);
    const stasisSpeedScale = nextStasisSlowTimer > 0 ? 0.52 : 1.0;

    const angleDiff = normalizeAngleDiff(desiredAngle, h.angle);
    const maxTurn = (lungeTimer > 0 ? spec.turnSpeed * 0.65 : spec.turnSpeed) * dt;
    const nextAngle =
      Math.abs(angleDiff) <= maxTurn
        ? desiredAngle
        : h.angle + Math.sign(angleDiff) * maxTurn;

    const desiredVx = Math.cos(nextAngle) * targetSpeed * stasisSpeedScale;
    const desiredVy = Math.sin(nextAngle) * targetSpeed * stasisSpeedScale;
    const blend = 1 - Math.exp(-(lungeTimer > 0 ? 7.5 : 3.4) * dt);
    const nextVx = h.vx + (desiredVx - h.vx) * blend;
    const nextVy = h.vy + (desiredVy - h.vy) * blend;
    const nextX = h.x + nextVx * dt;
    const nextY = h.y + nextVy * dt;

    updatedHostiles.push({
      ...h,
      x: nextX,
      y: nextY,
      vx: nextVx,
      vy: nextVy,
      angle: nextAngle,
      hull,
      shield,
      shieldRegenCooldown,
      shieldHitFlash,
      hullHitFlash,
      aiState,
      alertTimer,
      weaponCooldown,
      lungeTimer,
      lungeCooldown,
      pulseCooldown,
      pulseCharge,
      hitCooldown,
      stasisSlowTimer: nextStasisSlowTimer,
      containmentProgress: nextContainmentProgress,
    });
  }

  // 2. Player PATROL System Security Corvettes intercept nearby hostiles
  if (
    updatedHostiles.length > 0 &&
    playerSystemVessels &&
    playerSystemVessels.length > 0 &&
    dt > 0
  ) {
    // Deterministic staggered cadence per patrol vessel (~1.25 shots/sec)
    for (let v = 0; v < playerSystemVessels.length; v++) {
      const vessel = playerSystemVessels[v];
      if (
        vessel.role !== 'PATROL' ||
        vessel.sectorQ !== sector.gridX ||
        vessel.sectorR !== sector.gridY
      ) {
        continue;
      }
      const phase = (v * 0.37) % 1;
      const prevTick = Math.floor((worldTime - dt) * 1.25 + phase);
      const currTick = Math.floor(worldTime * 1.25 + phase);
      if (currTick <= prevTick) continue;

      let nearest: HostileShip | null = null;
      let nearestDistSq = ALLY_PATROL_ENGAGE_RANGE * ALLY_PATROL_ENGAGE_RANGE;
      for (let hi = 0; hi < updatedHostiles.length; hi++) {
        const h = updatedHostiles[hi];
        const dx = h.x - vessel.x;
        const dy = h.y - vessel.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearest = h;
        }
      }
      if (nearest) {
        const aim = Math.atan2(nearest.y - vessel.y, nearest.x - vessel.x);
        eventId += 1;
        workingProjectiles.push({
          id: eventId,
          owner: 'ALLY',
          weaponKind: 'PULSE_LASER',
          x: vessel.x + Math.cos(aim) * 20,
          y: vessel.y + Math.sin(aim) * 20,
          vx: Math.cos(aim) * 1240,
          vy: Math.sin(aim) * 1240,
          angle: aim,
          damage: 14,
          shieldMultiplier: 1.05,
          hullMultiplier: 1.05,
          age: 0,
          maxAge: 0.72,
          accentColor: '#34D399',
          coreColor: '#ECFDF5',
          boltLength: 20,
          boltWidth: 2.5,
        });
      }
    }
  }

  // 2c. Orbital Defence Platform interception fire (separate from station hull)
  if (defencePlatforms && defencePlatforms.length > 0 && outpostPos && updatedHostiles.length > 0) {
    for (let pi = 0; pi < defencePlatforms.length; pi++) {
      const plat = defencePlatforms[pi];
      if (
        plat.sectorQ !== sector.gridX ||
        plat.sectorR !== sector.gridY ||
        !isDefencePlatformActive(plat)
      ) {
        continue;
      }
      const spec = DEFENCE_PLATFORM_TIERS[plat.level];
      const phase = (plat.slotIndex * 0.31 + pi * 0.17) % 1;
      const prevTick = Math.floor((worldTime - dt) * spec.weaponFireRate + phase);
      const currTick = Math.floor(worldTime * spec.weaponFireRate + phase);
      if (currTick <= prevTick) continue;

      const pPos = getDefencePlatformPosition(plat, outpostPos, worldTime);
      let nearest: HostileShip | null = null;
      let nearestDistSq = spec.engageRange * spec.engageRange;
      for (let hi = 0; hi < updatedHostiles.length; hi++) {
        const h = updatedHostiles[hi];
        if (h.hull <= 0) continue;
        const dx = h.x - pPos.x;
        const dy = h.y - pPos.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearest = h;
        }
      }
      if (!nearest) continue;

      const aim = Math.atan2(nearest.y - pPos.y, nearest.x - pPos.x);
      const barrels = spec.salvoBarrels;
      for (let b = 0; b < barrels; b++) {
        const spread = barrels === 1 ? 0 : (b - (barrels - 1) * 0.5) * 0.055;
        const shotAngle = aim + spread;
        const lateralOffset = barrels === 1 ? 0 : (b - (barrels - 1) * 0.5) * 8;
        eventId += 1;
        workingProjectiles.push({
          id: eventId,
          owner: 'ALLY',
          weaponKind: 'PULSE_LASER',
          x: pPos.x + Math.cos(aim) * 18 - Math.sin(aim) * lateralOffset,
          y: pPos.y + Math.sin(aim) * 18 + Math.cos(aim) * lateralOffset,
          vx: Math.cos(shotAngle) * spec.weaponSpeed,
          vy: Math.sin(shotAngle) * spec.weaponSpeed,
          angle: shotAngle,
          damage: spec.weaponDamage,
          shieldMultiplier: 1.05,
          hullMultiplier: 1.1,
          age: 0,
          maxAge: (spec.engageRange + 140) / spec.weaponSpeed,
          accentColor: spec.accentColor,
          coreColor: '#F8FAFC',
          boltLength: 22 + plat.level * 4,
          boltWidth: 2.4 + plat.level * 0.4,
        });
      }
    }
  }

  // 3. Resolve projectile collisions (PLAYER/ALLY -> Hostiles, HOSTILE -> Player)
  const survivingProjectiles: WeaponProjectile[] = [];
  for (let pi = 0; pi < workingProjectiles.length; pi++) {
    const p = workingProjectiles[pi];
    let consumed = false;

    if (p.owner === 'PLAYER' || p.owner === 'ALLY') {
      for (let hi = 0; hi < updatedHostiles.length; hi++) {
        const h = updatedHostiles[hi];
        if (h.hull <= 0) continue;
        const spec = getHostileSpec(h.archetypeId);
        const dx = p.x - h.x;
        const dy = p.y - h.y;
        const hitR = spec.collisionRadius + 6;
        if (dx * dx + dy * dy <= hitR * hitR) {
          consumed = true;
          const dmgRes = applyShipDamage(
            h.hull,
            h.shield,
            spec.shieldRegenDelay,
            p.damage,
            {
              shieldMultiplier: p.shieldMultiplier,
              hullMultiplier: p.hullMultiplier,
            },
          );
          h.hull = dmgRes.hull;
          h.shield = dmgRes.shield;
          if (dmgRes.shieldRegenCooldown > 0) {
            h.shieldRegenCooldown = Math.max(
              h.shieldRegenCooldown,
              dmgRes.shieldRegenCooldown,
            );
          }
          if (dmgRes.shieldDamageDealt > 0) {
            h.shieldHitFlash = 1.0;
          }
          if (dmgRes.hullDamageDealt > 0) {
            h.hullHitFlash = 1.0;
          }
          // Getting shot provokes engagement unless the player is sheltered in a safe haven
          if (
            !playerInSafeHaven &&
            (h.aiState === 'PATROL' || h.aiState === 'DISENGAGE')
          ) {
            h.aiState = 'ENGAGE';
          }

          eventId += 1;
          nextImpacts.push({
            id: eventId,
            x: p.x,
            y: p.y,
            normalAngle: Math.atan2(dy, dx),
            age: 0,
            duration: WEAPON_IMPACT_EFFECT_DURATION,
            accentColor: dmgRes.shieldDamageDealt > 0 ? '#38BDF8' : p.accentColor,
            coreColor: p.coreColor,
            radius: Math.max(10, p.boltWidth * 4.5),
          });
          break;
        }
      }
    } else if (p.owner === 'HOSTILE') {
      // 3a. Active orbital defence platforms absorb hostile fire first
      if (workingDefencePlatforms && workingDefencePlatforms.length > 0 && outpostPos) {
        for (let dpi = 0; dpi < workingDefencePlatforms.length; dpi++) {
          const plat = workingDefencePlatforms[dpi];
          if (
            plat.sectorQ !== sector.gridX ||
            plat.sectorR !== sector.gridY ||
            !isDefencePlatformActive(plat)
          ) {
            continue;
          }
          const pPos = getDefencePlatformPosition(plat, outpostPos, worldTime);
          const dx = p.x - pPos.x;
          const dy = p.y - pPos.y;
          const hitR = DEFENCE_PLATFORM_HIT_RADIUS + 4;
          if (dx * dx + dy * dy <= hitR * hitR) {
            consumed = true;
            const dmgRes = applyShipDamage(
              plat.hull,
              plat.shield,
              DEFENCE_PLATFORM_REGEN_DELAY_SECONDS,
              p.damage,
              {
                shieldMultiplier: p.shieldMultiplier,
                hullMultiplier: p.hullMultiplier,
              },
            );
            plat.hull = dmgRes.hull;
            plat.shield = dmgRes.shield;
            plat.shieldRegenCooldown = DEFENCE_PLATFORM_REGEN_DELAY_SECONDS;
            eventId += 1;
            nextImpacts.push({
              id: eventId,
              x: p.x,
              y: p.y,
              normalAngle: Math.atan2(dy, dx),
              age: 0,
              duration: WEAPON_IMPACT_EFFECT_DURATION,
              accentColor:
                dmgRes.shieldDamageDealt > 0 ? '#38BDF8' : p.accentColor,
              coreColor: p.coreColor,
              radius: 14,
            });
            break;
          }
        }
      }

      // 3b. Station / outpost hull & shield (if unblocked by a platform hit)
      if (
        !consumed &&
        outpostPos &&
        workingStationVitals &&
        !workingStationVitals.isCritical
      ) {
        const dx = p.x - outpostPos.x;
        const dy = p.y - outpostPos.y;
        const hitR = STATION_HIT_RADIUS;
        if (dx * dx + dy * dy <= hitR * hitR) {
          consumed = true;
          const dmgRes = applyShipDamage(
            workingStationVitals.hull,
            workingStationVitals.shield,
            STATION_REGEN_DELAY_SECONDS,
            p.damage,
            {
              shieldMultiplier: p.shieldMultiplier,
              hullMultiplier: p.hullMultiplier,
            },
          );
          workingStationVitals = {
            ...workingStationVitals,
            hull: dmgRes.hull,
            shield: dmgRes.shield,
            shieldRegenCooldown: STATION_REGEN_DELAY_SECONDS,
            isCritical: dmgRes.hull <= 0,
          };
          eventId += 1;
          nextImpacts.push({
            id: eventId,
            x: p.x,
            y: p.y,
            normalAngle: Math.atan2(dy, dx),
            age: 0,
            duration: WEAPON_IMPACT_EFFECT_DURATION,
            accentColor:
              dmgRes.shieldDamageDealt > 0 ? '#38BDF8' : p.accentColor,
            coreColor: p.coreColor,
            radius: 18,
          });
        }
      }

      // 3c. Player ship
      if (!consumed && !isDocked && !isDestroyed) {
        const dx = p.x - playerX;
        const dy = p.y - playerY;
        const hitR = playerCollisionRadius + 5;
        if (dx * dx + dy * dy <= hitR * hitR) {
          consumed = true;
          playerHits.push({
            damage: p.damage,
            shieldMultiplier: p.shieldMultiplier,
            hullMultiplier: p.hullMultiplier,
          });
          eventId += 1;
          nextImpacts.push({
            id: eventId,
            x: p.x,
            y: p.y,
            normalAngle: Math.atan2(dy, dx),
            age: 0,
            duration: WEAPON_IMPACT_EFFECT_DURATION,
            accentColor: p.accentColor,
            coreColor: p.coreColor,
            radius: 12,
          });
        }
      }
    }

    if (!consumed) {
      survivingProjectiles.push(p);
    }
  }

  // 4. Process destroyed hostiles: explosion bursts, bounty credits, and salvage/component drops
  const survivingHostiles: HostileShip[] = [];
  for (let hi = 0; hi < updatedHostiles.length; hi++) {
    const h = updatedHostiles[hi];
    if (h.hull > 0) {
      survivingHostiles.push(h);
      continue;
    }

    const spec = getHostileSpec(h.archetypeId);
    const variant = getHostileColorVariant(h.archetypeId, h.colorVariantId);
    const killBounty = Math.round(
      spec.bountyCredits * (variant?.bountyMultiplier ?? 1),
    );
    const blastAccent = variant?.accentColor ?? spec.accentColor;
    destroyedCount += 1;
    creditsEarned += killBounty;

    // Explosion sparks
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + (k % 3) * 0.2;
      const spd = 75 + (k % 4) * 55;
      nextParticles.push({
        x: h.x,
        y: h.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0,
        maxLife: 0.55 + (k % 3) * 0.2,
        size: 2.8 + (k % 3) * 1.6,
        cruise: false,
        tint: k % 2 === 0 ? 'AMBER' : 'CYAN',
        kind: 'SPARK',
      });
    }

    // Expanding fiery blast impact ring
    eventId += 1;
    nextImpacts.push({
      id: eventId,
      x: h.x,
      y: h.y,
      normalAngle: 0,
      age: 0,
      duration: 0.48,
      accentColor: blastAccent,
      coreColor: '#FEF3C7',
      radius: spec.collisionRadius * 2.4,
    });

    // Optional salvage/component drop (~55% scouts/drones, ~72% fauna, 100% corvettes/medusas/apex)
    const lootRng = new SeededRng(
      hashStringToSeed(`${globalSeed}::LOOT::${h.id}::${eventId}`),
    );
    let lootItemId: string | null = null;
    let lootItemName: string | null = null;
    let lootQuantity = 0;

    const guaranteedLoot =
      h.archetypeId === 'RAIDER_CORVETTE' ||
      h.archetypeId === 'RAIDER_FRIGATE' ||
      h.archetypeId === 'RAIDER_DREADNOUGHT' ||
      h.archetypeId === 'SPORE_MEDUSA' ||
      variant?.rarity === 'APEX';
    const dropChance = h.factionId === 'VOID_FAUNA' ? 0.72 : 0.55;
    if (guaranteedLoot || lootRng.chance(dropChance)) {
      const pool = guaranteedLoot ? LOOT_POOL_HEAVY : LOOT_POOL_LIGHT;
      const pickedId = lootRng.pick(pool);
      const qty =
        h.archetypeId === 'RAIDER_DREADNOUGHT'
          ? 3
          : h.archetypeId === 'RAIDER_CORVETTE' ||
              h.archetypeId === 'RAIDER_FRIGATE' ||
              variant?.rarity === 'APEX'
            ? 2
            : 1;
      const activeIdx = nextHangarShips.findIndex(
        (s) => s.id === params.activeShipId,
      );
      if (activeIdx >= 0) {
        const added = addItemToShipHold(
          nextHangarShips[activeIdx].cargo,
          params.activeCargoSlots,
          pickedId,
          qty,
        );
        if (added.added > 0) {
          nextHangarShips = nextHangarShips.map((ship, idx) =>
            idx === activeIdx ? { ...ship, cargo: added.nextCargo } : ship,
          );
          const def = getInventoryItemDef(pickedId);
          lootItemId = pickedId;
          lootItemName = def?.name ?? pickedId;
          lootQuantity = added.added;
        }
      }
    }

    eventId += 1;
    lastDestroyedEvent = {
      id: eventId,
      hostileId: h.id,
      archetypeId: h.archetypeId,
      name: h.name,
      colorVariantId: variant?.id ?? h.colorVariantId,
      variantRarity: variant?.rarity,
      bountyCredits: killBounty,
      lootItemId,
      lootItemName,
      lootQuantity,
      x: h.x,
      y: h.y,
    };

    eventId += 1;
    pickupReadouts.push({
      id: eventId,
      x: h.x,
      y: h.y - 16,
      text: lootItemName
        ? `+${killBounty} Cr · +${lootQuantity} ${lootItemName}`
        : `+${killBounty} Cr Bounty`,
      accentColor: variant && variant.rarity !== 'COMMON' ? blastAccent : '#FBBF24',
      age: 0,
      maxAge: 2.2,
    });
  }

  return {
    nextHostiles: survivingHostiles,
    nextProjectiles: survivingProjectiles,
    nextImpacts: nextImpacts.slice(-48),
    nextParticles: nextParticles.slice(-72),
    nextHangarShips,
    nextDefencePlatforms: workingDefencePlatforms,
    nextStationVitals: workingStationVitals,
    creditsEarned,
    alertCount,
    hostileFireCount,
    destroyedCount,
    lastDestroyedEvent,
    pickupReadouts,
    playerHits,
    nextEventId: eventId,
  };
}
