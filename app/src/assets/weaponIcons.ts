import heavyPlasmaArraySrc from './weapons/heavy-plasma-array.webp';
import pointDefenseTurretSrc from './weapons/point-defense-turret.webp';
import pulseLaserSrc from './weapons/pulse-laser.webp';
import twinAutocannonSrc from './weapons/twin-autocannon.webp';
import type { WeaponKind } from '../types/universe';

export const WEAPON_ICON_SOURCES: Readonly<Record<WeaponKind, string>> = {
  PULSE_LASER: pulseLaserSrc,
  TWIN_AUTOCANNON: twinAutocannonSrc,
  POINT_DEFENSE_TURRET: pointDefenseTurretSrc,
  HEAVY_PLASMA_ARRAY: heavyPlasmaArraySrc,
};
