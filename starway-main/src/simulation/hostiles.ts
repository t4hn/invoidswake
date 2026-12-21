import {
  ClaimedTerritory,
  ExhaustParticle,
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
  WeaponImpactEffect,
  WeaponProjectile,
} from '../types/universe';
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
  RAIDER_SCOUT: {
    id: 'RAIDER_SCOUT',
    factionId: 'FRONTIER_RAIDERS',
    name: 'Frontier Raider Scout',
    shortLabel: 'Raider Scout',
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
};

export function getHostileSpec(
  archetypeId: HostileArchetypeId,
): HostileArchetypeSpec {
  return HOSTILE_ARCHETYPE_CATALOG[archetypeId];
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
): HostileShip {
  const spec = getHostileSpec(archetypeId);
  const x = anchorX + Math.cos(initialAngle) * orbitRadius;
  const y = anchorY + Math.sin(initialAngle) * orbitRadius;
  const tangentAngle = initialAngle + (Math.PI / 2) * orbitDirection;
  return {
    id,
    archetypeId,
    factionId: spec.factionId,
    name: spec.name,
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
 *   rare 12%–18% chance to spawn a small Frontier Raider patrol (1–2 ships).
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
  } = params;

  const dist = hexDistance(
    START_GRID_X,
    START_GRID_Y,
    sector.gridX,
    sector.gridY,
  );
  if (dist < 2) return [];

  const hostiles: HostileShip[] = [];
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

  // 2. Rare Frontier Raider Patrols (strictly unclaimed frontier sectors)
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

      const includeCorvette =
        (dist >= 4 || sector.hazardClass >= 2) && raiderRng.chance(0.35);
      const wingmanCount = includeCorvette
        ? 1
        : raiderRng.chance(0.45)
          ? 2
          : 1;
      const baseAngle = raiderRng.range(0, Math.PI * 2);
      const orbitDir: 1 | -1 = raiderRng.chance(0.5) ? 1 : -1;

      if (includeCorvette) {
        hostiles.push(
          buildHostileInstance(
            `raider-corvette-${sector.key}-0`,
            'RAIDER_CORVETTE',
            anchorX,
            anchorY,
            210,
            baseAngle,
            orbitDir,
          ),
        );
      }

      for (let s = 0; s < wingmanCount; s++) {
        const a = baseAngle + Math.PI * 0.75 + s * 1.1;
        hostiles.push(
          buildHostileInstance(
            `raider-scout-${sector.key}-${s}`,
            'RAIDER_SCOUT',
            anchorX,
            anchorY,
            260 + s * 45,
            a,
            orbitDir,
          ),
        );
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
    worldTime,
    dt,
  } = params;

  const prevHostiles = params.hostiles ?? [];
  let eventId = params.nextEventId;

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

    let hull = h.hull;
    let shield = h.shield;
    let shieldRegenCooldown = Math.max(0, h.shieldRegenCooldown - dt);
    const shieldHitFlash = Math.max(0, h.shieldHitFlash - dt * 4.2);
    const hullHitFlash = Math.max(0, h.hullHitFlash - dt * 3.8);
    let weaponCooldown = Math.max(0, h.weaponCooldown - dt);
    let aiState = h.aiState;
    let alertTimer = Math.max(0, h.alertTimer - dt);

    if (shieldRegenCooldown <= 0 && shield < h.maxShield && dt > 0) {
      shield = Math.min(h.maxShield, shield + spec.shieldRegenRate * dt);
    }

    const dxToPlayer = playerX - h.x;
    const dyToPlayer = playerY - h.y;
    const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer);
    const distFromAnchor = Math.hypot(h.x - h.anchorX, h.y - h.anchorY);

    // State transitions
    if (playerInSafeHaven) {
      if (aiState === 'ENGAGE' || aiState === 'ALERT') {
        aiState = 'DISENGAGE';
      }
    } else if (aiState === 'PATROL') {
      if (distToPlayer <= spec.aggroRange) {
        aiState = 'ALERT';
        alertTimer = HOSTILE_ALERT_TELEGRAPH_SECONDS;
        alertCount += 1;
      }
    } else if (aiState === 'ALERT') {
      if (distToPlayer > spec.disengageRange) {
        aiState = 'DISENGAGE';
      } else if (alertTimer <= 0) {
        aiState = 'ENGAGE';
      }
    } else if (aiState === 'ENGAGE') {
      const leashLimit =
        h.archetypeId === 'SENTINEL_DRONE' ? 1400 : 2800;
      if (distToPlayer > spec.disengageRange || distFromAnchor > leashLimit) {
        aiState = 'DISENGAGE';
      }
    } else if (aiState === 'DISENGAGE') {
      if (distFromAnchor <= h.orbitRadius + 140) {
        aiState = 'PATROL';
      } else if (!playerInSafeHaven && distToPlayer <= spec.aggroRange * 0.65) {
        aiState = 'ENGAGE';
      }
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
      // ALERT or ENGAGE: face/lead player & orbit at preferred combat range
      const leadTime = Math.min(0.65, distToPlayer / Math.max(200, spec.weaponSpeed));
      const aimX = playerX + playerVx * leadTime * 0.65;
      const aimY = playerY + playerVy * leadTime * 0.65;
      const angleToAim = Math.atan2(aimY - h.y, aimX - h.x);

      if (distToPlayer > spec.preferredCombatRange * 1.18) {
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

      // Open fire during ENGAGE when roughly aligned and in range
      const aimDiff = Math.abs(normalizeAngleDiff(angleToAim, h.angle));
      if (
        aiState === 'ENGAGE' &&
        weaponCooldown <= 0 &&
        distToPlayer <= spec.weaponRange &&
        aimDiff <= 0.34
      ) {
        const cosA = Math.cos(h.angle);
        const sinA = Math.sin(h.angle);
        const barrels = spec.salvoBarrels;
        const maxAge = spec.weaponRange / Math.max(100, spec.weaponSpeed);

        for (let b = 0; b < barrels; b++) {
          const lateral =
            barrels === 1 ? 0 : (b === 0 ? -9.5 : 9.5);
          const wx = h.x + cosA * (spec.collisionRadius + 4) - sinA * lateral;
          const wy = h.y + sinA * (spec.collisionRadius + 4) + cosA * lateral;
          eventId += 1;
          workingProjectiles.push({
            id: eventId,
            owner: 'HOSTILE',
            weaponKind:
              h.archetypeId === 'RAIDER_CORVETTE'
                ? 'TWIN_AUTOCANNON'
                : 'PULSE_LASER',
            x: wx,
            y: wy,
            vx: cosA * spec.weaponSpeed,
            vy: sinA * spec.weaponSpeed,
            angle: h.angle,
            damage: spec.weaponDamage,
            shieldMultiplier: 1.0,
            hullMultiplier: 1.0,
            age: 0,
            maxAge,
            accentColor: spec.accentColor,
            coreColor: spec.coreColor,
            boltLength: h.archetypeId === 'RAIDER_CORVETTE' ? 22 : 16,
            boltWidth: h.archetypeId === 'RAIDER_CORVETTE' ? 3.0 : 2.3,
          });
        }
        weaponCooldown = 1 / Math.max(0.25, spec.weaponFireRate);
        hostileFireCount += 1;
      }
    }

    // Smooth turn & velocity steering
    const angleDiff = normalizeAngleDiff(desiredAngle, h.angle);
    const maxTurn = spec.turnSpeed * dt;
    const nextAngle =
      Math.abs(angleDiff) <= maxTurn
        ? desiredAngle
        : h.angle + Math.sign(angleDiff) * maxTurn;

    const desiredVx = Math.cos(nextAngle) * targetSpeed;
    const desiredVy = Math.sin(nextAngle) * targetSpeed;
    const blend = 1 - Math.exp(-3.4 * dt);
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
    } else if (p.owner === 'HOSTILE' && !isDocked && !isDestroyed) {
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
    destroyedCount += 1;
    creditsEarned += spec.bountyCredits;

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
      accentColor: spec.accentColor,
      coreColor: '#FEF3C7',
      radius: spec.collisionRadius * 2.4,
    });

    // Optional salvage/component drop (~55% chance on scouts/drones, 100% on corvettes)
    const lootRng = new SeededRng(
      hashStringToSeed(`${globalSeed}::LOOT::${h.id}::${eventId}`),
    );
    let lootItemId: string | null = null;
    let lootItemName: string | null = null;
    let lootQuantity = 0;

    if (h.archetypeId === 'RAIDER_CORVETTE' || lootRng.chance(0.55)) {
      const pool =
        h.archetypeId === 'RAIDER_CORVETTE' ? LOOT_POOL_HEAVY : LOOT_POOL_LIGHT;
      const pickedId = lootRng.pick(pool);
      const qty = h.archetypeId === 'RAIDER_CORVETTE' ? 2 : 1;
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
      name: spec.name,
      bountyCredits: spec.bountyCredits,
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
        ? `+${spec.bountyCredits} Cr · +${lootQuantity} ${lootItemName}`
        : `+${spec.bountyCredits} Cr Bounty`,
      accentColor: '#FBBF24',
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
