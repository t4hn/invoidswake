import { describe, expect, it } from 'vitest';
import { createUniverseState } from '../engine';
import { getShipCargoCapacity } from '../inventory';
import {
  getMaxRefinableBatches,
  getRefineryRecipeById,
  refineMaterial,
} from '../refinery';
import {
  getActiveOwnedShip,
  getEffectiveShipSpec,
  getShipExtractionSpeedMultiplier,
  getShipMiningBeamRange,
  getShipScannerRange,
  getShipSpec,
} from '../ships';
import {
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  serializeSaveData,
} from '../storage';
import {
  canAffordShipUpgrade,
  getShipUpgradeLevel,
  installShipUpgrade,
} from '../upgrades';

function createDockedState() {
  const base = createUniverseState('REFINERY-TEST-01');
  return {
    ...base,
    ship: {
      ...base.ship,
      isDocked: true,
      dockedStationName: 'Frontier Outpost',
    },
  };
}

describe('Refinery & Ship Upgrades Simulation', () => {
  it('refines raw ores pulling from warehouse first and spilling over into active ship cargo', () => {
    const base = createDockedState();
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    // Structural Plating requires 4 iron_ore + 2 aluminium_ore per batch.
    // Put 6 iron + 2 aluminium in warehouse, and 2 iron + 2 aluminium in ship cargo => 2 batches affordable.
    const state = {
      ...base,
      outpostWarehouse: {
        iron_ore: 6,
        aluminium_ore: 2,
      },
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeShip.id
          ? {
              ...s,
              cargo: [
                { itemId: 'iron_ore', quantity: 2 },
                { itemId: 'aluminium_ore', quantity: 2 },
              ],
            }
          : s,
      ),
    };

    const recipe = getRefineryRecipeById('refine-structural-plating')!;
    expect(getMaxRefinableBatches(state, recipe)).toBe(2);

    const res = refineMaterial(state, recipe.id, 2);
    expect(res.refined).toBe(true);
    expect(res.batchesCompleted).toBe(2);
    expect(res.outputQuantity).toBe(2);
    expect(res.nextState.outpostWarehouse.structural_plating).toBe(2);
    expect(res.nextState.outpostWarehouse.iron_ore).toBeUndefined();
    expect(res.nextState.outpostWarehouse.aluminium_ore).toBeUndefined();

    const updatedShip = getActiveOwnedShip(
      res.nextState.hangarShips,
      res.nextState.activeShipId,
    );
    expect(updatedShip.cargo).toHaveLength(0);
  });

  it('blocks refining while undocked', () => {
    const base = createUniverseState('REFINERY-UNDOCKED');
    const state = {
      ...base,
      ship: { ...base.ship, isDocked: false },
      outpostWarehouse: { iron_ore: 20, aluminium_ore: 20 },
    };

    const res = refineMaterial(state, 'refine-structural-plating', 1);
    expect(res.refined).toBe(false);
    expect(res.nextState.outpostWarehouse.structural_plating).toBeUndefined();
  });

  it('installs crafted upgrades, scales effective stats, and updates live hull/shield on active ship', () => {
    const base = createDockedState();
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);
    const stockSpec = getShipSpec(activeShip.hullType);

    const state = {
      ...base,
      outpostWarehouse: {
        structural_plating: 20,
        conduit_coil: 20,
        cryo_coolant: 20,
        avionics_core: 20,
      },
    };

    expect(canAffordShipUpgrade(state, activeShip.id, 'HULL_PLATING')).toBe(
      true,
    );

    const hullRes = installShipUpgrade(state, activeShip.id, 'HULL_PLATING');
    expect(hullRes.installed).toBe(true);
    expect(hullRes.newTier).toBe(1);

    const upgradedHullShip = getActiveOwnedShip(
      hullRes.nextState.hangarShips,
      hullRes.nextState.activeShipId,
    );
    const hullSpec = getEffectiveShipSpec(upgradedHullShip);
    expect(hullSpec.maxHull).toBeGreaterThan(stockSpec.maxHull);
    expect(hullRes.nextState.ship.maxHull).toBe(hullSpec.maxHull);
    expect(hullRes.nextState.ship.hull).toBe(hullSpec.maxHull);

    // Install Cargo Expansion, Sensor Array, and Mining Beam Mk I
    const cargoRes = installShipUpgrade(
      hullRes.nextState,
      activeShip.id,
      'CARGO_EXPANSION',
    );
    const sensorRes = installShipUpgrade(
      cargoRes.nextState,
      activeShip.id,
      'SENSOR_ARRAY',
    );
    const miningRes = installShipUpgrade(
      sensorRes.nextState,
      activeShip.id,
      'MINING_BEAM',
    );

    const finalShip = getActiveOwnedShip(
      miningRes.nextState.hangarShips,
      miningRes.nextState.activeShipId,
    );
    const finalSpec = getEffectiveShipSpec(finalShip);

    expect(getShipUpgradeLevel(finalShip, 'CARGO_EXPANSION')).toBe(1);
    expect(getShipCargoCapacity(finalShip)).toBe(stockSpec.cargoSlots + 2);
    expect(getShipScannerRange(finalSpec)).toBeGreaterThan(
      getShipScannerRange(stockSpec),
    );
    expect(getShipMiningBeamRange(finalSpec)).toBeGreaterThan(
      getShipMiningBeamRange(stockSpec),
    );
    expect(getShipExtractionSpeedMultiplier(finalSpec)).toBeGreaterThan(1);
  });

  it('persists refined materials and ship upgrades across save serialization and hydration', () => {
    const base = createDockedState();
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    const seeded = {
      ...base,
      outpostWarehouse: {
        structural_plating: 10,
        conduit_coil: 10,
        quantum_matrix: 4,
      },
    };

    const upgraded = installShipUpgrade(seeded, activeShip.id, 'HULL_PLATING')
      .nextState;
    const upgraded2 = installShipUpgrade(
      upgraded,
      activeShip.id,
      'CARGO_EXPANSION',
    ).nextState;

    const save = serializeSaveData(upgraded2, DEFAULT_SAVED_OPTIONS);
    const hydrated = hydrateSaveData(save);

    expect(hydrated.state.outpostWarehouse.quantum_matrix).toBe(4);
    const restoredShip = getActiveOwnedShip(
      hydrated.state.hangarShips,
      hydrated.state.activeShipId,
    );
    expect(getShipUpgradeLevel(restoredShip, 'HULL_PLATING')).toBe(1);
    expect(getShipUpgradeLevel(restoredShip, 'CARGO_EXPANSION')).toBe(1);
    expect(hydrated.state.ship.maxHull).toBe(
      getEffectiveShipSpec(restoredShip).maxHull,
    );
  });
});
