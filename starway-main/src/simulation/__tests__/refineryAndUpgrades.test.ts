import { describe, expect, it } from 'vitest';
import { createUniverseState } from '../engine';
import { getShipCargoCapacity } from '../inventory';
import {
  cancelRefineryJob,
  getMaxRefinableBatches,
  getRefineryRecipeById,
  queueRefineryJob,
  tickRefineryJobs,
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
    stationDecks: {
      ...base.stationDecks,
      REFINERY: 1 as const,
      SHIPYARD: 1 as const,
    },
    ship: {
      ...base.ship,
      isDocked: true,
      dockedStationName: 'Frontier Outpost',
    },
  };
}

describe('Timed Refinery & Ship Upgrades Simulation', () => {
  it('queues timed refining pulling from warehouse first and spilling into ship cargo, depositing as each batch finishes', () => {
    const base = createDockedState();
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    // Structural Plating requires 4 iron_ore + 2 aluminium_ore per batch (4s per batch).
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
    expect(recipe.processDurationSeconds).toBe(5);
    expect(getMaxRefinableBatches(state, recipe)).toBe(2);

    const res = queueRefineryJob(state, recipe.id, 2);
    expect(res.queued).toBe(true);
    expect(res.batchesQueued).toBe(2);
    expect(res.totalDurationSeconds).toBe(10);
    expect(res.nextState.refineryJobs).toHaveLength(1);
    expect(res.nextState.outpostWarehouse.structural_plating).toBeUndefined();

    // Advance 2s: still in progress on batch 1, nothing deposited yet
    const tick1 = tickRefineryJobs(
      res.nextState.refineryJobs,
      res.nextState.outpostWarehouse,
      2,
    );
    expect(tick1.completedBatchesCount).toBe(0);
    expect(tick1.nextJobs).toHaveLength(1);
    expect(tick1.nextJobs[0].elapsedInBatch).toBe(2);
    expect(tick1.nextWarehouse.structural_plating).toBeUndefined();

    // Advance 3.5s (total 5.5s): batch 1 completes & deposits, batch 2 has 0.5s elapsed
    const tick2 = tickRefineryJobs(tick1.nextJobs, tick1.nextWarehouse, 3.5);
    expect(tick2.completedBatchesCount).toBe(1);
    expect(tick2.nextWarehouse.structural_plating).toBe(1);
    expect(tick2.nextJobs).toHaveLength(1);
    expect(tick2.nextJobs[0].completedBatches).toBe(1);
    expect(tick2.nextJobs[0].elapsedInBatch).toBeCloseTo(0.5, 5);

    // Advance 5s: batch 2 completes, job clears from queue
    const tick3 = tickRefineryJobs(tick2.nextJobs, tick2.nextWarehouse, 5);
    expect(tick3.completedBatchesCount).toBe(1);
    expect(tick3.nextWarehouse.structural_plating).toBe(2);
    expect(tick3.nextJobs).toHaveLength(0);
  });

  it('uses distinct processing times across material tiers and refunds uncompleted batches on cancel', () => {
    const plating = getRefineryRecipeById('refine-structural-plating')!;
    const alloy = getRefineryRecipeById('refine-reinforced-alloy')!;
    const matrix = getRefineryRecipeById('refine-quantum-matrix')!;
    expect(plating.processDurationSeconds).toBeLessThan(
      alloy.processDurationSeconds,
    );
    expect(alloy.processDurationSeconds).toBeLessThan(
      matrix.processDurationSeconds,
    );

    const base = createDockedState();
    const state = {
      ...base,
      outpostWarehouse: {
        iron_ore: 12,
        aluminium_ore: 6,
      },
    };

    const queued = queueRefineryJob(state, plating.id, 3).nextState;
    expect(queued.outpostWarehouse.iron_ore).toBeUndefined();

    // Complete 1 of 3 batches, then cancel the remaining 2
    const afterOne = tickRefineryJobs(
      queued.refineryJobs,
      queued.outpostWarehouse,
      plating.processDurationSeconds + 0.2,
    );
    const midState = {
      ...queued,
      refineryJobs: afterOne.nextJobs,
      outpostWarehouse: afterOne.nextWarehouse,
    };

    const cancelRes = cancelRefineryJob(midState, midState.refineryJobs[0].id);
    expect(cancelRes.cancelled).toBe(true);
    expect(cancelRes.refundedBatches).toBe(2);
    expect(cancelRes.nextState.refineryJobs).toHaveLength(0);
    expect(cancelRes.nextState.outpostWarehouse.structural_plating).toBe(1);
    expect(cancelRes.nextState.outpostWarehouse.iron_ore).toBe(8);
    expect(cancelRes.nextState.outpostWarehouse.aluminium_ore).toBe(4);
  });

  it('blocks queuing refinery jobs while undocked', () => {
    const base = createUniverseState('REFINERY-UNDOCKED');
    const state = {
      ...base,
      ship: { ...base.ship, isDocked: false },
      outpostWarehouse: { iron_ore: 20, aluminium_ore: 20 },
    };

    const res = queueRefineryJob(state, 'refine-structural-plating', 1);
    expect(res.queued).toBe(false);
    expect(res.nextState.refineryJobs).toHaveLength(0);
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

  it('persists refined materials, active refinery jobs, and ship upgrades across save/load', () => {
    const base = createDockedState();
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    const seeded = {
      ...base,
      outpostWarehouse: {
        iron_ore: 8,
        aluminium_ore: 4,
        structural_plating: 10,
        conduit_coil: 10,
        quantum_matrix: 4,
      },
    };

    const withJob = queueRefineryJob(
      seeded,
      'refine-structural-plating',
      2,
    ).nextState;
    const upgraded = installShipUpgrade(withJob, activeShip.id, 'HULL_PLATING')
      .nextState;
    const upgraded2 = installShipUpgrade(
      upgraded,
      activeShip.id,
      'CARGO_EXPANSION',
    ).nextState;

    const save = serializeSaveData(upgraded2, DEFAULT_SAVED_OPTIONS);
    const hydrated = hydrateSaveData(save);

    expect(hydrated.state.outpostWarehouse.quantum_matrix).toBe(4);
    expect(hydrated.state.refineryJobs).toHaveLength(1);
    expect(hydrated.state.refineryJobs[0].totalBatches).toBe(2);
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
