import {
  CargoSlotStack,
  OwnedShip,
  ShipSpec,
  UniverseState,
} from '../types/universe';
import { SECTOR_HEX_APOTHEM } from './hexMath';
import { getActiveOwnedShip, getEffectiveShipSpec } from './ships';

/** Calibrated Cruise fuel units consumed per full hex crossing (~100 u ≈ 10 hexes). */
export const CRUISE_FUEL_PER_HEX = 10;

/** Center-to-center distance across one flat-top hexagonal sector (~34,641 u). */
export const CRUISE_HEX_CROSSING_DISTANCE = 2 * SECTOR_HEX_APOTHEM;

/** Fuel units consumed per world unit traveled while Cruise Drive is engaged. */
export const CRUISE_FUEL_PER_WORLD_UNIT =
  CRUISE_FUEL_PER_HEX / CRUISE_HEX_CROSSING_DISTANCE;

/** Inefficient emergency Cruise fuel restored by burning 1× raw Hydrogen from cargo. */
export const RAW_HYDROGEN_FUEL_GAIN = 10;

/** Mid-tier raw Cruise fuel restored by burning 1× raw Helium from cargo. */
export const RAW_HELIUM_FUEL_GAIN = 20;

/** High-efficiency Cruise fuel restored by consuming 1× refined Cruise Fuel Cell from cargo. */
export const CRUISE_FUEL_CELL_GAIN = 100;

/** Fuel fraction below which HUD highlights low-fuel warning & quick-refuel prompt. */
export const LOW_CRUISE_FUEL_RATIO = 0.25;

export type RefuelItemId = 'hydrogen' | 'helium' | 'cruise_fuel_cell';

export interface RefuelShipResult {
  nextState: UniverseState;
  refueled: boolean;
  reason?: 'TANK_FULL' | 'NO_FUEL_ITEM';
  itemId: RefuelItemId;
  fuelAdded: number;
  newFuel: number;
  maxFuel: number;
}

export function isRefuelItemId(itemId: string): itemId is RefuelItemId {
  return (
    itemId === 'hydrogen' ||
    itemId === 'helium' ||
    itemId === 'cruise_fuel_cell'
  );
}

export function getFuelGainForItem(itemId: string): number {
  if (itemId === 'cruise_fuel_cell') return CRUISE_FUEL_CELL_GAIN;
  if (itemId === 'helium') return RAW_HELIUM_FUEL_GAIN;
  if (itemId === 'hydrogen') return RAW_HYDROGEN_FUEL_GAIN;
  return 0;
}

export function getShipCruiseFuel(
  ship: OwnedShip,
  spec?: ShipSpec,
): number {
  const maxFuel = (spec ?? getEffectiveShipSpec(ship)).maxCruiseFuel;
  const raw =
    typeof ship.cruiseFuel === 'number' && Number.isFinite(ship.cruiseFuel)
      ? ship.cruiseFuel
      : maxFuel;
  return Math.max(0, Math.min(maxFuel, raw));
}

export function getCargoItemCount(
  cargo: readonly CargoSlotStack[],
  itemId: string,
): number {
  let total = 0;
  for (const slot of cargo) {
    if (slot.itemId === itemId && slot.quantity > 0) {
      total += slot.quantity;
    }
  }
  return total;
}

export function estimateCruiseHexRange(fuelUnits: number): number {
  return Math.max(0, fuelUnits) / CRUISE_FUEL_PER_HEX;
}

/**
 * Consumes 1× Hydrogen (+15 u) or 1× Cruise Fuel Cell (+100 u) from the active ship's
 * onboard cargo hold to replenish its Cruise Drive fuel tank (capped at hull maxCruiseFuel).
 */
export function refuelActiveShipFromCargo(
  state: UniverseState,
  itemId: RefuelItemId,
): RefuelShipResult {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const spec = getEffectiveShipSpec(activeShip);
  const maxFuel = spec.maxCruiseFuel;
  const currentFuel = Math.max(
    0,
    Math.min(maxFuel, state.ship.cruiseFuel ?? getShipCruiseFuel(activeShip, spec)),
  );

  if (currentFuel >= maxFuel - 0.05) {
    return {
      nextState: state,
      refueled: false,
      reason: 'TANK_FULL',
      itemId,
      fuelAdded: 0,
      newFuel: maxFuel,
      maxFuel,
    };
  }

  // Locate a slot containing this fuel item (prefer the last matching slot so partial stacks drain cleanly)
  let targetSlotIdx = -1;
  for (let i = activeShip.cargo.length - 1; i >= 0; i--) {
    if (activeShip.cargo[i].itemId === itemId && activeShip.cargo[i].quantity > 0) {
      targetSlotIdx = i;
      break;
    }
  }

  if (targetSlotIdx < 0) {
    return {
      nextState: state,
      refueled: false,
      reason: 'NO_FUEL_ITEM',
      itemId,
      fuelAdded: 0,
      newFuel: currentFuel,
      maxFuel,
    };
  }

  const nextCargo: CargoSlotStack[] = [];
  for (let i = 0; i < activeShip.cargo.length; i++) {
    const slot = activeShip.cargo[i];
    if (i === targetSlotIdx) {
      const remaining = slot.quantity - 1;
      if (remaining > 0) {
        nextCargo.push({ itemId: slot.itemId, quantity: remaining });
      }
    } else {
      nextCargo.push({ itemId: slot.itemId, quantity: slot.quantity });
    }
  }

  const gain = getFuelGainForItem(itemId);
  const newFuel = Math.min(maxFuel, Math.round((currentFuel + gain) * 100) / 100);
  const fuelAdded = Math.max(0, Math.round((newFuel - currentFuel) * 10) / 10);

  const nextHangarShips = state.hangarShips.map((s) =>
    s.id === activeShip.id
      ? {
          ...s,
          cargo: nextCargo,
          cruiseFuel: newFuel,
        }
      : s,
  );

  return {
    nextState: {
      ...state,
      hangarShips: nextHangarShips,
      ship: {
        ...state.ship,
        cruiseFuel: newFuel,
        maxCruiseFuel: maxFuel,
      },
    },
    refueled: true,
    itemId,
    fuelAdded,
    newFuel,
    maxFuel,
  };
}
