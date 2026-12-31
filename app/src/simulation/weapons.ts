import {
  HostileShip,
  SectorData,
  ShipWeaponRuntimeState,
  ShipWeaponSpec,
  WeaponAmmoMode,
  WeaponImpactEffect,
  WeaponMountMode,
  WeaponProjectile,
} from '../types/universe';
import { normalizeAngleDiff } from './mining';
import {
  getAsteroidTransform,
  getMoonPosition,
  getPlanetPosition,
  getSectorSystemCenter,
} from './orbitalMath';
import { SpatialHash2D } from './spatialHash';

export const MAX_ACTIVE_WEAPON_PROJECTILES = 96;
export const MAX_ACTIVE_WEAPON_IMPACTS = 40;
export const WEAPON_OVERHEAT_RECOVERY_THRESHOLD = 0.35;
export const WEAPON_IMPACT_EFFECT_DURATION = 0.28;
export const WEAPON_GIMBAL_HALF_ARC_RAD = (22 * Math.PI) / 180;

export const WEAPON_AMMO_ITEM_ID = 'overcharge_rounds' as const;
export const OVERCHARGE_DAMAGE_MULTIPLIER = 1.4;
export const OVERCHARGE_HEAT_MULTIPLIER = 0.65;
export const OVERCHARGE_SHIELD_BONUS = 1.1;
export const OVERCHARGE_HULL_BONUS = 1.15;
export const OVERCHARGE_SPEED_MULTIPLIER = 1.12;
export const OVERCHARGE_ACCENT_COLOR = '#FB923C';
export const OVERCHARGE_CORE_COLOR = '#FEF3C7';

export function createIdleWeaponRuntimeState(): ShipWeaponRuntimeState {
  return {
    firing: false,
    cooldown: 0,
    heat: 0,
    overheated: false,
    muzzleFlash: 0,
    salvoIndex: 0,
    ammoMode: 'STANDARD',
    lockedTargetId: null,
    aimAngle: 0,
  };
}

export function formatWeaponMountModeLabel(mode: WeaponMountMode): string {
  switch (mode) {
    case 'FORWARD_FIXED':
      return 'Forward-Fixed';
    case 'FORWARD_GIMBAL':
      return 'Forward Gimbal';
    case 'TURRET':
      return 'Defensive Turret';
  }
}

export function getWeaponSustainedDps(weapon: ShipWeaponSpec): number {
  return Math.round(
    weapon.damagePerShot *
      Math.max(1, weapon.hardpoints.length) *
      weapon.fireRatePerSec,
  );
}

export interface StepShipWeaponsParams {
  weaponSpec: ShipWeaponSpec;
  runtime: ShipWeaponRuntimeState | undefined;
  projectiles: readonly WeaponProjectile[] | undefined;
  impacts: readonly WeaponImpactEffect[] | undefined;
  hostiles?: readonly HostileShip[];
  sector: SectorData;
  worldTime: number;
  shipX: number;
  shipY: number;
  shipVx: number;
  shipVy: number;
  shipAngle: number;
  isDocked: boolean;
  isDestroyed: boolean;
  fireHeld: boolean;
  /** Number of craftable Overcharge Rounds currently available in active ship cargo. */
  availableAmmo?: number;
  dt: number;
  nextEventId: number;
}

export interface StepShipWeaponsResult {
  nextRuntime: ShipWeaponRuntimeState;
  nextProjectiles: WeaponProjectile[];
  nextImpacts: WeaponImpactEffect[];
  firedCount: number;
  impactCount: number;
  overheatedTriggered: boolean;
  /** Units of Overcharge Rounds consumed during this step (0 or 1 per volley). */
  ammoConsumed: number;
  /** True when Overcharge mode automatically reverted to unlimited Standard fire due to 0 ammo. */
  ammoDepletedFallback: boolean;
  nextEventId: number;
}

interface SolidCircleTarget {
  x: number;
  y: number;
  radius: number;
}

function findProjectileWorldImpact(
  px: number,
  py: number,
  sector: SectorData,
  worldTime: number,
  cachedPlanets: readonly SolidCircleTarget[],
  cachedMoons: readonly SolidCircleTarget[],
  beltHashes: (SpatialHash2D<SolidCircleTarget> | null)[],
): { hitX: number; hitY: number; normalAngle: number } | null {
  for (let i = 0; i < cachedPlanets.length; i++) {
    const p = cachedPlanets[i];
    const dx = px - p.x;
    const dy = py - p.y;
    if (dx * dx + dy * dy <= p.radius * p.radius) {
      const normalAngle = Math.atan2(dy, dx);
      return {
        hitX: p.x + Math.cos(normalAngle) * p.radius,
        hitY: p.y + Math.sin(normalAngle) * p.radius,
        normalAngle,
      };
    }
  }

  for (let i = 0; i < cachedMoons.length; i++) {
    const m = cachedMoons[i];
    const dx = px - m.x;
    const dy = py - m.y;
    if (dx * dx + dy * dy <= m.radius * m.radius) {
      const normalAngle = Math.atan2(dy, dx);
      return {
        hitX: m.x + Math.cos(normalAngle) * m.radius,
        hitY: m.y + Math.sin(normalAngle) * m.radius,
        normalAngle,
      };
    }
  }

  const sysCenter = getSectorSystemCenter(sector);
  const pr = Math.hypot(px - sysCenter.x, py - sysCenter.y);
  for (let b = 0; b < sector.asteroidBelts.length; b++) {
    const belt = sector.asteroidBelts[b];
    if (pr < belt.innerRadius - 80 || pr > belt.outerRadius + 80) continue;
    let hash = beltHashes[b];
    if (!hash) {
      hash = new SpatialHash2D<SolidCircleTarget>(180);
      for (let a = 0; a < belt.asteroids.length; a++) {
        const ast = belt.asteroids[a];
        const pos = getAsteroidTransform(ast, worldTime);
        hash.insertCircle(
          { x: pos.x, y: pos.y, radius: ast.radius },
          pos.x,
          pos.y,
          ast.radius + 3,
        );
      }
      beltHashes[b] = hash;
    }
    const candidates = hash.queryPoint(px, py);
    if (!candidates) continue;
    for (let a = 0; a < candidates.length; a++) {
      const ast = candidates[a];
      const dx = px - ast.x;
      const dy = py - ast.y;
      const hitR = ast.radius + 3;
      if (dx * dx + dy * dy <= hitR * hitR) {
        const normalAngle = Math.atan2(dy, dx);
        return {
          hitX: ast.x + Math.cos(normalAngle) * ast.radius,
          hitY: ast.y + Math.sin(normalAngle) * ast.radius,
          normalAngle,
        };
      }
    }
  }

  return null;
}

/**
 * Pure simulation step for player ship primary weapons:
 * - Manages trigger fire rate, thermal capacitor heat, and overheat recovery lockout.
 * - Spawns bolts from each hull hardpoint with forward velocity inheritance.
 * - Advances projectiles and resolves solid surface impacts (asteroids, moons, planets)
 *   with an extensible structure ready for future hostile entity hit checks.
 */
export function stepShipWeapons(
  params: StepShipWeaponsParams,
): StepShipWeaponsResult {
  const {
    weaponSpec,
    sector,
    worldTime,
    shipX,
    shipY,
    shipVx,
    shipVy,
    shipAngle,
    isDocked,
    isDestroyed,
    fireHeld,
    dt,
  } = params;

  const prev = params.runtime ?? createIdleWeaponRuntimeState();
  let cooldown = Math.max(0, prev.cooldown - dt);
  let heat = prev.heat;
  let overheated = prev.overheated;
  let muzzleFlash = Math.max(0, prev.muzzleFlash - dt * 7.5);
  let salvoIndex = prev.salvoIndex;
  let ammoMode: WeaponAmmoMode = prev.ammoMode ?? 'STANDARD';
  let eventId = params.nextEventId;
  let firedCount = 0;
  let impactCount = 0;
  let overheatedTriggered = false;
  let ammoConsumed = 0;
  let ammoDepletedFallback = false;

  const availableAmmo = Math.max(0, Math.floor(params.availableAmmo ?? 0));
  if (ammoMode === 'OVERCHARGE' && availableAmmo <= 0) {
    ammoMode = 'STANDARD';
    ammoDepletedFallback = true;
  }

  const canFire = fireHeld && !isDocked && !isDestroyed;

  // Thermal dissipation
  if (heat > 0 && dt > 0) {
    const coolMult = overheated ? 1.15 : canFire ? 0.3 : 1.0;
    heat = Math.max(0, heat - weaponSpec.coolRatePerSec * coolMult * dt);
  }
  if (overheated && heat <= WEAPON_OVERHEAT_RECOVERY_THRESHOLD) {
    overheated = false;
  }

  // Age existing impact bursts
  const nextImpacts: WeaponImpactEffect[] = [];
  const existingImpacts = params.impacts ?? [];
  for (let i = 0; i < existingImpacts.length; i++) {
    const imp = existingImpacts[i];
    const age = imp.age + dt;
    if (age < imp.duration) {
      nextImpacts.push({ ...imp, age });
    }
  }

  const workingProjectiles: WeaponProjectile[] = [
    ...(params.projectiles ?? []),
  ];

  // Resolve gimbal / turret target tracking against live hostiles
  const effectiveProjectileSpeed =
    ammoMode === 'OVERCHARGE'
      ? weaponSpec.projectileSpeed * OVERCHARGE_SPEED_MULTIPLIER
      : weaponSpec.projectileSpeed;

  let aimAngle = shipAngle;
  let lockedTargetId: string | null = null;
  const hostiles = params.hostiles;
  if (
    !isDocked &&
    !isDestroyed &&
    hostiles &&
    hostiles.length > 0 &&
    weaponSpec.mountMode !== 'FORWARD_FIXED'
  ) {
    let bestTarget: HostileShip | null = null;
    let bestDist = weaponSpec.projectileRange * 1.05;
    for (let i = 0; i < hostiles.length; i++) {
      const h = hostiles[i];
      if (h.hull <= 0) continue;
      const dx = h.x - shipX;
      const dy = h.y - shipY;
      const dist = Math.hypot(dx, dy);
      if (dist > bestDist) continue;
      const bearing = Math.atan2(dy, dx);
      if (weaponSpec.mountMode === 'FORWARD_GIMBAL') {
        if (Math.abs(normalizeAngleDiff(bearing, shipAngle)) > WEAPON_GIMBAL_HALF_ARC_RAD) {
          continue;
        }
      }
      bestDist = dist;
      bestTarget = h;
    }

    if (bestTarget) {
      lockedTargetId = bestTarget.id;
      const leadT = Math.min(
        0.55,
        bestDist / Math.max(250, effectiveProjectileSpeed),
      );
      const leadX = bestTarget.x + bestTarget.vx * leadT * 0.7;
      const leadY = bestTarget.y + bestTarget.vy * leadT * 0.7;
      aimAngle = Math.atan2(leadY - shipY, leadX - shipX);
    }
  }

  // Trigger volley from hardpoints
  if (canFire && !overheated && cooldown <= 0) {
    const useOvercharge = ammoMode === 'OVERCHARGE' && availableAmmo > 0;
    const shotDamage = useOvercharge
      ? Math.round(weaponSpec.damagePerShot * OVERCHARGE_DAMAGE_MULTIPLIER)
      : weaponSpec.damagePerShot;
    const shotShieldMult = useOvercharge
      ? Number((weaponSpec.shieldMultiplier * OVERCHARGE_SHIELD_BONUS).toFixed(2))
      : weaponSpec.shieldMultiplier;
    const shotHullMult = useOvercharge
      ? Number((weaponSpec.hullMultiplier * OVERCHARGE_HULL_BONUS).toFixed(2))
      : weaponSpec.hullMultiplier;
    const shotHeat = useOvercharge
      ? weaponSpec.heatPerShot * OVERCHARGE_HEAT_MULTIPLIER
      : weaponSpec.heatPerShot;
    const shotSpeed = useOvercharge
      ? weaponSpec.projectileSpeed * OVERCHARGE_SPEED_MULTIPLIER
      : weaponSpec.projectileSpeed;
    const shotAccentColor = useOvercharge
      ? OVERCHARGE_ACCENT_COLOR
      : weaponSpec.accentColor;
    const shotCoreColor = useOvercharge
      ? OVERCHARGE_CORE_COLOR
      : weaponSpec.coreColor;
    const shotBoltLength = useOvercharge
      ? Math.round(weaponSpec.boltLength * 1.18)
      : weaponSpec.boltLength;
    const shotBoltWidth = useOvercharge
      ? Number((weaponSpec.boltWidth * 1.25).toFixed(2))
      : weaponSpec.boltWidth;

    const shipCos = Math.cos(shipAngle);
    const shipSin = Math.sin(shipAngle);
    const aimCos = Math.cos(aimAngle);
    const aimSin = Math.sin(aimAngle);
    const forwardShipSpeed = Math.max(0, shipVx * aimCos + shipVy * aimSin);
    const lateralShipSpeed = -shipVx * aimSin + shipVy * aimCos;
    const muzzleSpeed = shotSpeed + forwardShipSpeed;
    const vx = aimCos * muzzleSpeed - aimSin * lateralShipSpeed * 0.22;
    const vy = aimSin * muzzleSpeed + aimCos * lateralShipSpeed * 0.22;
    const maxAge =
      weaponSpec.projectileRange / Math.max(100, shotSpeed);

    const hardpoints =
      weaponSpec.hardpoints.length > 0
        ? weaponSpec.hardpoints
        : [{ x: 20, y: 0 }];

    for (let h = 0; h < hardpoints.length; h++) {
      const hp = hardpoints[h];
      const wx = shipX + hp.x * shipCos - hp.y * shipSin;
      const wy = shipY + hp.x * shipSin + hp.y * shipCos;
      eventId += 1;
      workingProjectiles.push({
        id: eventId,
        owner: 'PLAYER',
        weaponKind: weaponSpec.kind,
        x: wx,
        y: wy,
        vx,
        vy,
        angle: aimAngle,
        damage: shotDamage,
        shieldMultiplier: shotShieldMult,
        hullMultiplier: shotHullMult,
        age: 0,
        maxAge,
        accentColor: shotAccentColor,
        coreColor: shotCoreColor,
        boltLength: shotBoltLength,
        boltWidth: shotBoltWidth,
        isOvercharged: useOvercharge || undefined,
      });
    }

    if (useOvercharge) {
      ammoConsumed = 1;
      if (availableAmmo - ammoConsumed <= 0) {
        ammoMode = 'STANDARD';
        ammoDepletedFallback = true;
      }
    }

    cooldown = 1 / Math.max(0.25, weaponSpec.fireRatePerSec);
    muzzleFlash = 1.0;
    salvoIndex += 1;
    firedCount += 1;
    heat = Math.min(1, heat + shotHeat);
    if (heat >= 0.999) {
      heat = 1;
      overheated = true;
      overheatedTriggered = true;
    }
  }

  // Advance projectiles & resolve solid collisions (only compute planet/moon positions if needed)
  const nextProjectiles: WeaponProjectile[] = [];
  if (workingProjectiles.length > 0) {
    const cachedPlanets: SolidCircleTarget[] = [];
    const cachedMoons: SolidCircleTarget[] = [];
    for (let i = 0; i < sector.planets.length; i++) {
      const planet = sector.planets[i];
      const pPos = getPlanetPosition(planet, worldTime);
      cachedPlanets.push({ x: pPos.x, y: pPos.y, radius: planet.radius });
      for (let m = 0; m < planet.moons.length; m++) {
        const moon = planet.moons[m];
        const mPos = getMoonPosition(moon, pPos, worldTime);
        cachedMoons.push({ x: mPos.x, y: mPos.y, radius: moon.radius });
      }
    }

    const beltHashes: (SpatialHash2D<SolidCircleTarget> | null)[] = new Array(
      sector.asteroidBelts.length,
    ).fill(null);

    for (let i = 0; i < workingProjectiles.length; i++) {
      const p = workingProjectiles[i];
      const nextAge = p.age + dt;
      if (nextAge >= p.maxAge) continue;

      const nextX = p.x + p.vx * dt;
      const nextY = p.y + p.vy * dt;

      const impact = findProjectileWorldImpact(
        nextX,
        nextY,
        sector,
        worldTime,
        cachedPlanets,
        cachedMoons,
        beltHashes,
      );
      if (impact) {
        eventId += 1;
        impactCount += 1;
        nextImpacts.push({
          id: eventId,
          x: impact.hitX,
          y: impact.hitY,
          normalAngle: impact.normalAngle,
          age: 0,
          duration: WEAPON_IMPACT_EFFECT_DURATION,
          accentColor: p.accentColor,
          coreColor: p.coreColor,
          radius: Math.max(8, p.boltWidth * 4.2),
        });
        continue;
      }

      nextProjectiles.push({
        ...p,
        x: nextX,
        y: nextY,
        age: nextAge,
      });
    }
  }

  return {
    nextRuntime: {
      firing: canFire && !overheated,
      cooldown,
      heat,
      overheated,
      muzzleFlash,
      salvoIndex,
      ammoMode,
      lockedTargetId,
      aimAngle,
    },
    nextProjectiles:
      nextProjectiles.length > MAX_ACTIVE_WEAPON_PROJECTILES
        ? nextProjectiles.slice(-MAX_ACTIVE_WEAPON_PROJECTILES)
        : nextProjectiles,
    nextImpacts:
      nextImpacts.length > MAX_ACTIVE_WEAPON_IMPACTS
        ? nextImpacts.slice(-MAX_ACTIVE_WEAPON_IMPACTS)
        : nextImpacts,
    firedCount,
    impactCount,
    overheatedTriggered,
    ammoConsumed,
    ammoDepletedFallback,
    nextEventId: eventId,
  };
}

/**
 * Deducts `amount` units of `WEAPON_AMMO_ITEM_ID` from the active ship's cargo hold,
 * dropping any slot whose quantity reaches 0.
 */
export function consumeAmmoFromCargo(
  cargo: readonly { itemId: string; quantity: number }[],
  amount: number,
  itemId: string = WEAPON_AMMO_ITEM_ID,
): { itemId: string; quantity: number }[] {
  let remaining = Math.max(0, Math.floor(amount));
  if (remaining <= 0) {
    return cargo.map((slot) => ({ ...slot }));
  }
  const nextCargo: { itemId: string; quantity: number }[] = [];
  for (let i = 0; i < cargo.length; i++) {
    const slot = cargo[i];
    if (slot.itemId === itemId && remaining > 0) {
      const take = Math.min(slot.quantity, remaining);
      remaining -= take;
      const left = slot.quantity - take;
      if (left > 0) {
        nextCargo.push({ itemId: slot.itemId, quantity: left });
      }
    } else {
      nextCargo.push({ itemId: slot.itemId, quantity: slot.quantity });
    }
  }
  return nextCargo;
}

export interface ToggleWeaponAmmoModeResult {
  nextRuntime: ShipWeaponRuntimeState;
  nextMode: WeaponAmmoMode;
  changed: boolean;
  reason?: 'NO_AMMO';
}

/**
 * Toggles the active ship's weapon ammo mode between unlimited STANDARD fire
 * and ammo-fed OVERCHARGE fire (requires at least 1 Overcharge Round in cargo).
 */
export function toggleWeaponAmmoMode(
  runtime: ShipWeaponRuntimeState | undefined,
  availableAmmo: number,
): ToggleWeaponAmmoModeResult {
  const cur = runtime ?? createIdleWeaponRuntimeState();
  const curMode: WeaponAmmoMode = cur.ammoMode ?? 'STANDARD';
  if (curMode === 'OVERCHARGE') {
    return {
      nextRuntime: { ...cur, ammoMode: 'STANDARD' },
      nextMode: 'STANDARD',
      changed: true,
    };
  }
  if (Math.floor(availableAmmo) <= 0) {
    return {
      nextRuntime: { ...cur, ammoMode: 'STANDARD' },
      nextMode: 'STANDARD',
      changed: false,
      reason: 'NO_AMMO',
    };
  }
  return {
    nextRuntime: { ...cur, ammoMode: 'OVERCHARGE' },
    nextMode: 'OVERCHARGE',
    changed: true,
  };
}
