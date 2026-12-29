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
import {
  applyUpgradesToShipSpec,
  getShipUpgradeLevel,
  MAX_SHIP_UPGRADE_TIER,
} from './shipUpgradeMath';

export {
  applyUpgradesToShipSpec,
  getShipUpgradeLevel,
  MAX_SHIP_UPGRADE_TIER,
};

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
      'Overcharges primary weapon emitters and thermal sinks for higher bolt damage, faster cyclic fire rate, and cooler bursts across both Standard and Overcharge Round fire.',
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
