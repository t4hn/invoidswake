import {
  OwnedShip,
  RefinedMaterialId,
  ResourceId,
  ShipSpec,
  ShipUpgrades,
  ShipUpgradeSlotId,
  UniverseState,
} from '../types/universe';
import { getEffectiveHazardRating } from './hazards';
import { awardProgressionXp } from './progression';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getShipSpec } from './ships';

export const MAX_SHIP_UPGRADE_TIER = 3;

export const SHIP_UPGRADE_ORDER: readonly ShipUpgradeSlotId[] = [
  'HULL_PLATING',
  'SHIELD_CAPACITOR',
  'THRUSTER_DRIVE',
  'CARGO_EXPANSION',
  'SENSOR_ARRAY',
  'MINING_BEAM',
  'WEAPONS_ARRAY',
];

export interface ShipUpgradeCostItem {
  itemId: RefinedMaterialId | ResourceId;
  quantity: number;
}

export interface ShipUpgradeTierSpec {
  tier: 1 | 2 | 3;
  label: string;
  effectSummary: string;
  costs: readonly ShipUpgradeCostItem[];
}

export interface ShipUpgradeTrackSpec {
  id: ShipUpgradeSlotId;
  name: string;
  shortName: string;
  accentColor: string;
  description: string;
  tiers: readonly [
    ShipUpgradeTierSpec,
    ShipUpgradeTierSpec,
    ShipUpgradeTierSpec,
  ];
}

export interface ShipUpgradeInstallResult {
  nextState: UniverseState;
  installed: boolean;
  slotId: ShipUpgradeSlotId;
  newTier: number;
  shipName: string;
}

export const SHIP_UPGRADE_CATALOG: Readonly<
  Record<ShipUpgradeSlotId, ShipUpgradeTrackSpec>
> = {
  HULL_PLATING: {
    id: 'HULL_PLATING',
    name: 'Hull Plating',
    shortName: 'Hull Armor',
    accentColor: '#10B981',
    description:
      'Reinforces structural bulkheads to increase maximum hull integrity against impacts and hazards.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+20% Max Hull',
        costs: [{ itemId: 'structural_plating', quantity: 4 }],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+45% Max Hull',
        costs: [
          { itemId: 'reinforced_alloy', quantity: 4 },
          { itemId: 'structural_plating', quantity: 3 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+75% Max Hull',
        costs: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'bio_catalyst', quantity: 3 },
        ],
      },
    ],
  },
  SHIELD_CAPACITOR: {
    id: 'SHIELD_CAPACITOR',
    name: 'Shield Capacitor',
    shortName: 'Shields',
    accentColor: '#38BDF8',
    description:
      'Expands deflector shield capacity, boosts recharge throughput, and trims recharge delay.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+20% Shield · +15% Regen · -10% Delay',
        costs: [{ itemId: 'conduit_coil', quantity: 4 }],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+45% Shield · +35% Regen · -20% Delay',
        costs: [
          { itemId: 'conduit_coil', quantity: 4 },
          { itemId: 'flux_cell', quantity: 3 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+75% Shield · +60% Regen · -30% Delay',
        costs: [
          { itemId: 'flux_cell', quantity: 5 },
          { itemId: 'quantum_matrix', quantity: 3 },
        ],
      },
    ],
  },
  THRUSTER_DRIVE: {
    id: 'THRUSTER_DRIVE',
    name: 'Thruster Drive',
    shortName: 'Engines',
    accentColor: '#22D3EE',
    description:
      'Overclocks maneuver and supercruise nacelles for faster sector crossings and crisper handling.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+10% Speed · +12% Accel & Turn',
        costs: [
          { itemId: 'conduit_coil', quantity: 3 },
          { itemId: 'cryo_coolant', quantity: 3 },
        ],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+20% Speed · +25% Accel & Turn',
        costs: [
          { itemId: 'reinforced_alloy', quantity: 4 },
          { itemId: 'flux_cell', quantity: 3 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+32% Speed · +40% Accel & Turn',
        costs: [
          { itemId: 'flux_cell', quantity: 5 },
          { itemId: 'quantum_matrix', quantity: 3 },
        ],
      },
    ],
  },
  CARGO_EXPANSION: {
    id: 'CARGO_EXPANSION',
    name: 'Cargo Expansion',
    shortName: 'Cargo Bay',
    accentColor: '#F59E0B',
    description:
      'Installs modular pressurized cargo racks to carry more ore, ice, gas, and specimen stacks per sortie.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+2 Cargo Slots',
        costs: [
          { itemId: 'structural_plating', quantity: 4 },
          { itemId: 'conduit_coil', quantity: 2 },
        ],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+4 Cargo Slots',
        costs: [
          { itemId: 'structural_plating', quantity: 4 },
          { itemId: 'reinforced_alloy', quantity: 4 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+6 Cargo Slots',
        costs: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'quantum_matrix', quantity: 3 },
        ],
      },
    ],
  },
  SENSOR_ARRAY: {
    id: 'SENSOR_ARRAY',
    name: 'Deep Sensor Array',
    shortName: 'Sensors',
    accentColor: '#34D399',
    description:
      'Amplifies Minimap Radar dish reach, active Sensor Pulse sweep radius, and proximity sighting range.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+15% Radar, Scanner & Sighting Range',
        costs: [
          { itemId: 'conduit_coil', quantity: 3 },
          { itemId: 'avionics_core', quantity: 2 },
        ],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+35% Radar, Scanner & Sighting Range',
        costs: [
          { itemId: 'avionics_core', quantity: 4 },
          { itemId: 'cryo_coolant', quantity: 3 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+60% Radar, Scanner & Sighting Range',
        costs: [
          { itemId: 'avionics_core', quantity: 5 },
          { itemId: 'bio_catalyst', quantity: 3 },
          { itemId: 'quantum_matrix', quantity: 2 },
        ],
      },
    ],
  },
  MINING_BEAM: {
    id: 'MINING_BEAM',
    name: 'Mining & Scoop Rig',
    shortName: 'Extraction',
    accentColor: '#FBBF24',
    description:
      'Focuses industrial laser optics and intake manifolds for longer beam reach and faster harvesting.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+18% Beam Range · +20% Harvest Speed',
        costs: [
          { itemId: 'structural_plating', quantity: 3 },
          { itemId: 'cryo_coolant', quantity: 3 },
        ],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+38% Beam Range · +40% Harvest Speed',
        costs: [
          { itemId: 'avionics_core', quantity: 3 },
          { itemId: 'cryo_coolant', quantity: 4 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+60% Beam Range · +65% Harvest Speed',
        costs: [
          { itemId: 'flux_cell', quantity: 4 },
          { itemId: 'bio_catalyst', quantity: 3 },
          { itemId: 'quantum_matrix', quantity: 2 },
        ],
      },
    ],
  },
  WEAPONS_ARRAY: {
    id: 'WEAPONS_ARRAY',
    name: 'Weapons Capacitor',
    shortName: 'Weapons',
    accentColor: '#FB7185',
    description:
      'Overcharges primary weapon emitters and thermal sinks for higher bolt damage, faster cyclic fire rate, and longer sustained bursts.',
    tiers: [
      {
        tier: 1,
        label: 'Mk I',
        effectSummary: '+20% Damage · +12% Fire Rate · +15% Cooling',
        costs: [
          { itemId: 'conduit_coil', quantity: 3 },
          { itemId: 'structural_plating', quantity: 3 },
        ],
      },
      {
        tier: 2,
        label: 'Mk II',
        effectSummary: '+45% Damage · +25% Fire Rate · +30% Cooling',
        costs: [
          { itemId: 'reinforced_alloy', quantity: 4 },
          { itemId: 'flux_cell', quantity: 3 },
          { itemId: 'cryo_coolant', quantity: 3 },
        ],
      },
      {
        tier: 3,
        label: 'Mk III',
        effectSummary: '+75% Damage · +40% Fire Rate · +50% Cooling',
        costs: [
          { itemId: 'flux_cell', quantity: 5 },
          { itemId: 'quantum_matrix', quantity: 3 },
          { itemId: 'cryo_coolant', quantity: 4 },
        ],
      },
    ],
  },
};

export function isValidShipUpgradeSlotId(
  value: unknown,
): value is ShipUpgradeSlotId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(SHIP_UPGRADE_CATALOG, value)
  );
}

export function getShipUpgradeLevel(
  ship: Pick<OwnedShip, 'upgrades'>,
  slotId: ShipUpgradeSlotId,
): number {
  const raw = ship.upgrades?.[slotId];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(MAX_SHIP_UPGRADE_TIER, Math.floor(raw)));
}

export function getTotalInstalledUpgradeTiers(
  ship: Pick<OwnedShip, 'upgrades'>,
): number {
  let total = 0;
  for (const slotId of SHIP_UPGRADE_ORDER) {
    total += getShipUpgradeLevel(ship, slotId);
  }
  return total;
}

export function getMaxPossibleUpgradeTiers(): number {
  return SHIP_UPGRADE_ORDER.length * MAX_SHIP_UPGRADE_TIER;
}

export function getNextUpgradeTier(
  ship: Pick<OwnedShip, 'upgrades'>,
  slotId: ShipUpgradeSlotId,
): ShipUpgradeTierSpec | null {
  const current = getShipUpgradeLevel(ship, slotId);
  if (current >= MAX_SHIP_UPGRADE_TIER) return null;
  return SHIP_UPGRADE_CATALOG[slotId].tiers[current] ?? null;
}

export function sanitizeShipUpgrades(raw: unknown): ShipUpgrades {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const out: ShipUpgrades = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidShipUpgradeSlotId(key)) continue;
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const clamped = Math.max(0, Math.min(MAX_SHIP_UPGRADE_TIER, Math.floor(val)));
    if (clamped > 0) {
      out[key] = clamped;
    }
  }
  return out;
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
    ((baseSpec.miningRangeMultiplier ?? 1) * MINING_RANGE_MULTS[miningTier]).toFixed(
      3,
    ),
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

export function canAffordShipUpgrade(
  state: UniverseState,
  shipId: string,
  slotId: ShipUpgradeSlotId,
): boolean {
  if (!state.ship.isDocked) return false;
  const ship = state.hangarShips.find((s) => s.id === shipId);
  if (!ship) return false;
  const nextTier = getNextUpgradeTier(ship, slotId);
  if (!nextTier) return false;
  return nextTier.costs.every(
    (cost) => getAvailableStationItemCount(state, cost.itemId) >= cost.quantity,
  );
}

export function countAffordableUpgrades(
  state: UniverseState,
  shipId: string,
): number {
  if (!state.ship.isDocked) return 0;
  let count = 0;
  for (const slotId of SHIP_UPGRADE_ORDER) {
    if (canAffordShipUpgrade(state, shipId, slotId)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Installs the next tier of `slotId` on `shipId` while docked at the Home Outpost.
 * Deducts refined/raw costs from Outpost Warehouse first, then spills over into active ship cargo.
 * If Hull Plating or Shield Capacitor is upgraded, increases current hull/shield by the newly added capacity.
 */
export function installShipUpgrade(
  state: UniverseState,
  shipId: string,
  slotId: ShipUpgradeSlotId,
): ShipUpgradeInstallResult {
  const targetIndex = state.hangarShips.findIndex((s) => s.id === shipId);
  if (!state.ship.isDocked || targetIndex < 0) {
    return {
      nextState: state,
      installed: false,
      slotId,
      newTier: 0,
      shipName: '',
    };
  }

  const targetShip = state.hangarShips[targetIndex];
  const nextTier = getNextUpgradeTier(targetShip, slotId);
  if (!nextTier) {
    return {
      nextState: state,
      installed: false,
      slotId,
      newTier: getShipUpgradeLevel(targetShip, slotId),
      shipName: targetShip.customName,
    };
  }

  for (const cost of nextTier.costs) {
    if (getAvailableStationItemCount(state, cost.itemId) < cost.quantity) {
      return {
        nextState: state,
        installed: false,
        slotId,
        newTier: getShipUpgradeLevel(targetShip, slotId),
        shipName: targetShip.customName,
      };
    }
  }

  const oldSpec = applyUpgradesToShipSpec(
    getShipSpec(targetShip.hullType),
    targetShip.upgrades,
  );
  const nextUpgrades: ShipUpgrades = {
    ...(targetShip.upgrades ?? {}),
    [slotId]: nextTier.tier,
  };
  const newSpec = applyUpgradesToShipSpec(
    getShipSpec(targetShip.hullType),
    nextUpgrades,
  );

  const hullGain = Math.max(0, newSpec.maxHull - oldSpec.maxHull);
  const shieldGain = Math.max(0, newSpec.maxShield - oldSpec.maxShield);

  const { nextWarehouse, nextHangarShips: afterDeduct } =
    deductStationResources(state, nextTier.costs);

  const nextHangarShips = afterDeduct.map((ship, idx) => {
    if (idx !== targetIndex) return ship;
    const nextCurrentHull = Math.min(
      newSpec.maxHull,
      Math.max(1, (ship.currentHull ?? oldSpec.maxHull) + hullGain),
    );
    return {
      ...ship,
      currentHull: nextCurrentHull,
      upgrades: nextUpgrades,
    };
  });

  const isUpgradingActiveShip = targetShip.id === state.activeShipId;
  const nextShipState = isUpgradingActiveShip
    ? {
        ...state.ship,
        maxHull: newSpec.maxHull,
        hull: Math.min(newSpec.maxHull, state.ship.hull + hullGain),
        maxShield: newSpec.maxShield,
        shield: Math.min(newSpec.maxShield, state.ship.shield + shieldGain),
      }
    : state.ship;

  const xpProg = awardProgressionXp({
    progression: state.progression,
    skillId: 'ENGINEERING',
    amount: 15 + nextTier.tier * 10,
    eventCounter: state.eventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  return {
    nextState: {
      ...state,
      progression: xpProg.progression,
      eventCounter: xpProg.eventCounter,
      lastLevelUpEvent: xpProg.lastLevelUpEvent,
      hangarShips: nextHangarShips,
      outpostWarehouse: nextWarehouse,
      ship: nextShipState,
    },
    installed: true,
    slotId,
    newTier: nextTier.tier,
    shipName: targetShip.customName,
  };
}
