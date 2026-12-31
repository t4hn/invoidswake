import {
  OwnedShip,
  ShipSpec,
  ShipUpgrades,
  ShipUpgradeSlotId,
} from '../types/universe';
import { getEffectiveHazardRating } from './hazards';

export const MAX_SHIP_UPGRADE_TIER = 3;

export function getShipUpgradeLevel(
  ship: Pick<OwnedShip, 'upgrades'>,
  slotId: ShipUpgradeSlotId,
): number {
  const raw = ship.upgrades?.[slotId];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(MAX_SHIP_UPGRADE_TIER, Math.floor(raw)));
}

const HULL_MULTS = [1, 1.2, 1.45, 1.75] as const;
const SHIELD_MULTS = [1, 1.2, 1.45, 1.75] as const;
const SHIELD_REGEN_MULTS = [1, 1.15, 1.35, 1.6] as const;
const SHIELD_DELAY_MULTS = [1, 0.9, 0.8, 0.7] as const;
const SPEED_MULTS = [1, 1.1, 1.2, 1.32] as const;
const ACCEL_TURN_MULTS = [1, 1.12, 1.25, 1.4] as const;
const CARGO_BONUS_SLOTS = [0, 2, 4, 6] as const;
const SENSOR_MULTS = [1, 1.15, 1.35, 1.6] as const;
const MINING_RANGE_MULTS = [1, 1.18, 1.38, 1.6] as const;
const EXTRACTION_SPEED_MULTS = [1, 1.2, 1.4, 1.65] as const;
const WEAPON_DAMAGE_MULTS = [1, 1.2, 1.45, 1.75] as const;
const WEAPON_FIRE_RATE_MULTS = [1, 1.12, 1.25, 1.4] as const;
const WEAPON_COOL_MULTS = [1, 1.15, 1.3, 1.5] as const;
const WEAPON_HEAT_REDUCTION_MULTS = [1, 0.92, 0.84, 0.75] as const;

/**
 * Applies a vessel's installed crafted upgrades on top of its immutable hull base spec.
 */
export function applyUpgradesToShipSpec(
  baseSpec: ShipSpec,
  upgrades?: ShipUpgrades,
): ShipSpec {
  if (!upgrades) {
    return {
      ...baseSpec,
      miningRangeMultiplier: baseSpec.miningRangeMultiplier ?? 1,
      extractionSpeedMultiplier: baseSpec.extractionSpeedMultiplier ?? 1,
    };
  }

  const hullTier = getShipUpgradeLevel({ upgrades }, 'HULL_PLATING');
  const shieldTier = getShipUpgradeLevel({ upgrades }, 'SHIELD_CAPACITOR');
  const thrusterTier = getShipUpgradeLevel({ upgrades }, 'THRUSTER_DRIVE');
  const cargoTier = getShipUpgradeLevel({ upgrades }, 'CARGO_EXPANSION');
  const sensorTier = getShipUpgradeLevel({ upgrades }, 'SENSOR_ARRAY');
  const miningTier = getShipUpgradeLevel({ upgrades }, 'MINING_BEAM');
  const weaponsTier = getShipUpgradeLevel({ upgrades }, 'WEAPONS_ARRAY');

  const maxHull = Math.round(baseSpec.maxHull * HULL_MULTS[hullTier]);
  const maxShield = Math.round(baseSpec.maxShield * SHIELD_MULTS[shieldTier]);
  const shieldRegenRate = Number(
    (baseSpec.shieldRegenRate * SHIELD_REGEN_MULTS[shieldTier]).toFixed(1),
  );
  const shieldRegenDelay = Number(
    Math.max(
      0.8,
      baseSpec.shieldRegenDelay * SHIELD_DELAY_MULTS[shieldTier],
    ).toFixed(2),
  );

  const speedMult = SPEED_MULTS[thrusterTier];
  const handlingMult = ACCEL_TURN_MULTS[thrusterTier];
  const maneuverMaxSpeed = Math.round(baseSpec.maneuverMaxSpeed * speedMult);
  const cruiseMaxSpeed = Math.round(baseSpec.cruiseMaxSpeed * speedMult);
  const maneuverAccel = Math.round(baseSpec.maneuverAccel * handlingMult);
  const cruiseAccel = Math.round(baseSpec.cruiseAccel * handlingMult);
  const maneuverTurnSpeed = Number(
    (baseSpec.maneuverTurnSpeed * handlingMult).toFixed(2),
  );
  const cruiseTurnSpeed = Number(
    (baseSpec.cruiseTurnSpeed * handlingMult).toFixed(2),
  );

  const cargoSlots = baseSpec.cargoSlots + CARGO_BONUS_SLOTS[cargoTier];
  const sensorMult = SENSOR_MULTS[sensorTier];
  const radarRangeMultiplier = Number(
    (baseSpec.radarRangeMultiplier * sensorMult).toFixed(3),
  );
  const sightingRangeMultiplier = Number(
    (baseSpec.sightingRangeMultiplier * sensorMult).toFixed(3),
  );

  const miningRangeMultiplier = Number(
    (
      (baseSpec.miningRangeMultiplier ?? 1) *
      MINING_RANGE_MULTS[miningTier]
    ).toFixed(3),
  );
  const extractionSpeedMultiplier = Number(
    (
      (baseSpec.extractionSpeedMultiplier ?? 1) *
      EXTRACTION_SPEED_MULTS[miningTier]
    ).toFixed(3),
  );

  const durabilityBonus = hullTier * 8 + shieldTier * 6;
  const maneuverBonus = thrusterTier * 7;
  const cruiseBonus = thrusterTier * 8;
  const sensorBonus = sensorTier * 10;
  const cargoBonus = cargoTier * 9;
  const firepowerBonus = weaponsTier * 9;

  const upgradedWeapon = {
    ...baseSpec.weapon,
    damagePerShot: Math.round(
      baseSpec.weapon.damagePerShot * WEAPON_DAMAGE_MULTS[weaponsTier],
    ),
    fireRatePerSec: Number(
      (
        baseSpec.weapon.fireRatePerSec * WEAPON_FIRE_RATE_MULTS[weaponsTier]
      ).toFixed(2),
    ),
    heatPerShot: Number(
      (
        baseSpec.weapon.heatPerShot * WEAPON_HEAT_REDUCTION_MULTS[weaponsTier]
      ).toFixed(4),
    ),
    coolRatePerSec: Number(
      (
        baseSpec.weapon.coolRatePerSec * WEAPON_COOL_MULTS[weaponsTier]
      ).toFixed(3),
    ),
  };

  const hazardRating = getEffectiveHazardRating(baseSpec.hullType, upgrades);

  return {
    ...baseSpec,
    maxHull,
    maxShield,
    hazardRating,
    shieldRegenRate,
    shieldRegenDelay,
    maneuverMaxSpeed,
    cruiseMaxSpeed,
    maneuverAccel,
    cruiseAccel,
    maneuverTurnSpeed,
    cruiseTurnSpeed,
    cargoSlots,
    radarRangeMultiplier,
    sightingRangeMultiplier,
    miningRangeMultiplier,
    extractionSpeedMultiplier,
    weapon: upgradedWeapon,
    statRatings: {
      durability: Math.min(100, baseSpec.statRatings.durability + durabilityBonus),
      maneuverability: Math.min(
        100,
        baseSpec.statRatings.maneuverability + maneuverBonus,
      ),
      cruiseSpeed: Math.min(100, baseSpec.statRatings.cruiseSpeed + cruiseBonus),
      sensorRange: Math.min(100, baseSpec.statRatings.sensorRange + sensorBonus),
      cargoCapacity: Math.min(
        100,
        baseSpec.statRatings.cargoCapacity + cargoBonus,
      ),
      firepower: Math.min(
        100,
        (baseSpec.statRatings.firepower ?? 50) + firepowerBonus,
      ),
    },
  };
}
