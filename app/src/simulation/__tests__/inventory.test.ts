import { describe, expect, it } from 'vitest';
import { createUniverseState } from '../engine';
import {
  addItemToShipHold,
  getItemMaxStackSize,
  getShipFreeCapacityForItem,
  jettisonShipCargoSlot,
  offloadAllShipCargoToWarehouse,
  transferShipSlotToWarehouse,
  transferWarehouseToShip,
} from '../inventory';
import { getActiveOwnedShip } from '../ships';

describe('inventory', () => {
  it('tops up partial stacks first and spills into empty slots up to maxSlots', () => {
    const ironCap = getItemMaxStackSize('iron_ore');
    expect(ironCap).toBe(100);

    // 2-slot hold with 60 iron in slot 0 -> free capacity for iron is 40 + 100 = 140
    const initial = [{ itemId: 'iron_ore', quantity: 60 }];
    expect(getShipFreeCapacityForItem(initial, 2, 'iron_ore')).toBe(140);

    const added = addItemToShipHold(initial, 2, 'iron_ore', 165);
    expect(added.added).toBe(140);
    expect(added.remainder).toBe(25);
    expect(added.nextCargo).toEqual([
      { itemId: 'iron_ore', quantity: 100 },
      { itemId: 'iron_ore', quantity: 100 },
    ]);
  });

  it('rejects warehouse transfers while undocked and transfers atomically while docked', () => {
    const base = createUniverseState('HELIOS-265X');
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    // Seed active ship with 2 cargo stacks
    const seededCargo = [
      { itemId: 'iron_ore', quantity: 35 },
      { itemId: 'water_ice', quantity: 20 },
    ];
    const undockedState = {
      ...base,
      ship: { ...base.ship, isDocked: false },
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: seededCargo } : s,
      ),
    };

    // Undocked transfer must be a no-op
    const blocked = transferShipSlotToWarehouse(undockedState, 0, 'ALL');
    expect(blocked.moved).toBe(0);
    expect(blocked.nextState).toBe(undockedState);

    // Docked partial transfer (10 iron)
    const dockedState = {
      ...undockedState,
      ship: { ...undockedState.ship, isDocked: true },
    };
    const partial = transferShipSlotToWarehouse(dockedState, 0, 10, 'iron_ore');
    expect(partial.moved).toBe(10);
    expect(partial.newWarehouseQuantity).toBe(10);
    expect(
      getActiveOwnedShip(partial.nextState.hangarShips, partial.nextState.activeShipId)
        .cargo[0],
    ).toEqual({ itemId: 'iron_ore', quantity: 25 });

    // Offload all remaining cargo to warehouse
    const offloaded = offloadAllShipCargoToWarehouse(partial.nextState);
    expect(offloaded.totalMovedUnits).toBe(45);
    expect(offloaded.slotsCleared).toBe(2);
    expect(offloaded.nextState.outpostWarehouse).toEqual({
      iron_ore: 35,
      water_ice: 20,
    });
    expect(
      getActiveOwnedShip(
        offloaded.nextState.hangarShips,
        offloaded.nextState.activeShipId,
      ).cargo,
    ).toEqual([]);

    // Transfer back from warehouse to ship
    const loaded = transferWarehouseToShip(offloaded.nextState, 'iron_ore', 15);
    expect(loaded.moved).toBe(15);
    expect(loaded.holdFull).toBe(false);
    expect(loaded.remainingWarehouseQuantity).toBe(20);
    expect(
      getActiveOwnedShip(loaded.nextState.hangarShips, loaded.nextState.activeShipId)
        .cargo,
    ).toEqual([{ itemId: 'iron_ore', quantity: 15 }]);
  });

  it('jettisons a specific cargo slot cleanly', () => {
    const base = createUniverseState('HELIOS-265X');
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);
    const stateWithCargo = {
      ...base,
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeShip.id
          ? {
              ...s,
              cargo: [
                { itemId: 'iron_ore', quantity: 12 },
                { itemId: 'gold_ore', quantity: 5 },
              ],
            }
          : s,
      ),
    };

    const res = jettisonShipCargoSlot(stateWithCargo, 0);
    expect(res.droppedItemId).toBe('iron_ore');
    expect(res.droppedQuantity).toBe(12);
    expect(
      getActiveOwnedShip(res.nextState.hangarShips, res.nextState.activeShipId).cargo,
    ).toEqual([{ itemId: 'gold_ore', quantity: 5 }]);
  });
});
