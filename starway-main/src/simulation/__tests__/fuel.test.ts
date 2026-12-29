import { describe, expect, it } from 'vitest';
import {
  boardHangarShip,
  createUniverseState,
  CRUISE_FUEL_CELL_GAIN,
  CRUISE_FUEL_PER_HEX,
  CRUISE_HEX_CROSSING_DISTANCE,
  getRefineryRecipeById,
  queueRefineryJob,
  RAW_HELIUM_FUEL_GAIN,
  RAW_HYDROGEN_FUEL_GAIN,
  refuelActiveShipFromCargo,
  tickRefineryJobs,
  updateSimulation,
} from '../engine';
import { getInventoryItemDef } from '../inventory';
import {
  createOwnedShipFromHull,
  getActiveOwnedShip,
  getShipSpec,
  SHIP_HULL_CATALOG,
  SHIP_HULL_ORDER,
} from '../ships';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import { hasBespokeInventoryIcon } from '../../components/shared/InventoryCategoryIcon';

describe('Cruise Fuel & Cruise Fuel Cell System', () => {
  it('assigns hull-scaled Cruise Fuel capacities across all hulls (8–12 hex range)', () => {
    for (const hull of SHIP_HULL_ORDER) {
      const spec = SHIP_HULL_CATALOG[hull];
      expect(spec.maxCruiseFuel).toBeGreaterThanOrEqual(80);
      if (!spec.isAdminTestShip) {
        expect(spec.maxCruiseFuel).toBeLessThanOrEqual(120);
      }
    }

    expect(SHIP_HULL_CATALOG.VANGUARD_DART.maxCruiseFuel).toBe(80);
    expect(SHIP_HULL_CATALOG.HELIOS_SURVEYOR.maxCruiseFuel).toBe(100);
    expect(SHIP_HULL_CATALOG.ATLAS_FREIGHTER.maxCruiseFuel).toBe(115);
    expect(SHIP_HULL_CATALOG.AEGIS_CARTOGRAPHER.maxCruiseFuel).toBe(120);
    expect(SHIP_HULL_CATALOG.TITAN_HAULER.maxCruiseFuel).toBe(120);
    expect(SHIP_HULL_CATALOG.HEAVY_CRUISER.maxCruiseFuel).toBe(200);
  });

  it('registers Cruise Fuel Cell as a stackable refined item with bespoke icon and 4x Hydrogen recipe', () => {
    const def = getInventoryItemDef('cruise_fuel_cell');
    expect(def).not.toBeNull();
    expect(def?.name).toBe('Cruise Fuel Cell');
    expect(def?.category).toBe('REFINED_MATERIAL');
    expect(def?.maxStackSize).toBeGreaterThan(1);
    expect(hasBespokeInventoryIcon('cruise_fuel_cell')).toBe(true);

    const recipe = getRefineryRecipeById('refine-cruise-fuel-cell');
    expect(recipe).not.toBeNull();
    expect(recipe?.outputItemId).toBe('cruise_fuel_cell');
    expect(recipe?.outputQuantity).toBe(1);
    expect(recipe?.inputs).toEqual([{ itemId: 'hydrogen', quantity: 4 }]);
  });

  it('refines 4x Hydrogen into 1x Cruise Fuel Cell on the Refinery deck', () => {
    let state = createUniverseState('FUEL-REFINE-TEST');
    state = {
      ...state,
      stationDecks: { ...state.stationDecks, REFINERY: 1 },
      ship: { ...state.ship, isDocked: true },
      outpostWarehouse: { ...state.outpostWarehouse, hydrogen: 8 },
    };

    const queued = queueRefineryJob(state, 'refine-cruise-fuel-cell', 2);
    expect(queued.queued).toBe(true);
    expect(queued.batchesQueued).toBe(2);
    expect(queued.nextState.outpostWarehouse.hydrogen ?? 0).toBe(0);

    const ticked = tickRefineryJobs(
      queued.nextState.refineryJobs,
      queued.nextState.outpostWarehouse,
      queued.totalDurationSeconds + 1,
    );
    expect(ticked.completedBatchesCount).toBe(2);
    expect(ticked.nextWarehouse.cruise_fuel_cell).toBe(2);
  });

  it('drains Cruise fuel continuously during Cruise (~10 u per hex) and never drains in sub-light', () => {
    let state = createUniverseState('FUEL-DRAIN-TEST');
    const startFuel = state.ship.cruiseFuel;
    expect(startFuel).toBe(getShipSpec('HELIOS_SURVEYOR').maxCruiseFuel);

    // 1. Sub-light travel never drains Cruise fuel
    for (let i = 0; i < 60; i++) {
      state = updateSimulation(state, 0.05, {
        moveX: 1,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
      });
    }
    expect(state.ship.cruiseFuel).toBe(startFuel);

    // 2. Cruise travel drains fuel proportional to distance (~10 u per hex)
    const distBefore = getActiveOwnedShip(
      state.hangarShips,
      state.activeShipId,
    ).totalDistanceFlown;

    state = updateSimulation(state, 0.05, {
      moveX: 1,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: true,
      miningBeamHeld: false,
    });
    expect(state.ship.cruiseActive).toBe(true);

    for (let i = 0; i < 60; i++) {
      state = updateSimulation(state, 0.05, {
        moveX: 1,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
      });
    }

    const distAfter = getActiveOwnedShip(
      state.hangarShips,
      state.activeShipId,
    ).totalDistanceFlown;
    const cruiseDist = distAfter - distBefore;
    const fuelUsed = startFuel - state.ship.cruiseFuel;
    expect(fuelUsed).toBeGreaterThan(0);

    const expectedFuelUsed =
      (cruiseDist / CRUISE_HEX_CROSSING_DISTANCE) * CRUISE_FUEL_PER_HEX;
    expect(fuelUsed).toBeCloseTo(expectedFuelUsed, 2);
  });

  it('auto-disengages Cruise and increments depletion counter at 0 fuel while sub-light stays active', () => {
    let state = createUniverseState('FUEL-EMPTY-TEST');
    state = {
      ...state,
      ship: {
        ...state.ship,
        vx: 1200,
        vy: 0,
        speed: 1200,
        cruiseActive: true,
        cruiseToggled: true,
        cruiseFuel: 0.01,
      },
    };

    const depleted = updateSimulation(state, 0.05, {
      moveX: 1,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
    });

    expect(depleted.ship.cruiseFuel).toBe(0);
    expect(depleted.ship.cruiseActive).toBe(false);
    expect(depleted.ship.cruiseToggled).toBe(false);
    expect(depleted.cruiseFuelDepletedCounter).toBe(1);

    // Sub-light thrusters still move the ship when fuel is 0
    const xBefore = depleted.ship.x;
    const sublight = updateSimulation(depleted, 0.05, {
      moveX: 1,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
    });
    expect(sublight.ship.cruiseActive).toBe(false);
    expect(sublight.ship.x).toBeGreaterThan(xBefore);

    // Attempting to toggle Cruise while empty stays off and increments alert counter
    const retry = updateSimulation(sublight, 0.05, {
      moveX: 1,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: true,
      miningBeamHeld: false,
    });
    expect(retry.ship.cruiseActive).toBe(false);
    expect(retry.ship.cruiseToggled).toBe(false);
    expect(retry.cruiseFuelDepletedCounter).toBe(2);
  });

  it('refuels in flight from Cargo with raw Hydrogen (+10 u), Helium (+20 u), and Cruise Fuel Cells (+100 u, capped at max)', () => {
    let state = createUniverseState('FUEL-REFUEL-TEST');
    const active = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const maxFuel = getShipSpec(active.hullType).maxCruiseFuel; // 100 u

    state = {
      ...state,
      hangarShips: state.hangarShips.map((s) =>
        s.id === active.id
          ? {
              ...s,
              cruiseFuel: 10,
              cargo: [
                { itemId: 'hydrogen', quantity: 2 },
                { itemId: 'helium', quantity: 1 },
                { itemId: 'cruise_fuel_cell', quantity: 1 },
              ],
            }
          : s,
      ),
      ship: { ...state.ship, cruiseFuel: 10, maxCruiseFuel: maxFuel },
    };

    // Burn 1x raw Hydrogen -> +10 u (10 -> 20)
    const hydroRes = refuelActiveShipFromCargo(state, 'hydrogen');
    expect(hydroRes.refueled).toBe(true);
    expect(hydroRes.fuelAdded).toBe(RAW_HYDROGEN_FUEL_GAIN);
    expect(hydroRes.fuelAdded).toBe(10);
    expect(hydroRes.newFuel).toBe(20);
    expect(hydroRes.nextState.ship.cruiseFuel).toBe(20);
    expect(
      getActiveOwnedShip(
        hydroRes.nextState.hangarShips,
        hydroRes.nextState.activeShipId,
      ).cargo.find((c) => c.itemId === 'hydrogen')?.quantity,
    ).toBe(1);

    // Burn 1x raw Helium -> +20 u (20 -> 40)
    const heliumRes = refuelActiveShipFromCargo(hydroRes.nextState, 'helium');
    expect(heliumRes.refueled).toBe(true);
    expect(heliumRes.fuelAdded).toBe(RAW_HELIUM_FUEL_GAIN);
    expect(heliumRes.fuelAdded).toBe(20);
    expect(heliumRes.newFuel).toBe(40);
    expect(heliumRes.nextState.ship.cruiseFuel).toBe(40);
    expect(
      getActiveOwnedShip(
        heliumRes.nextState.hangarShips,
        heliumRes.nextState.activeShipId,
      ).cargo.find((c) => c.itemId === 'helium'),
    ).toBeUndefined();

    // Use 1x Cruise Fuel Cell -> +100 u capped at max (40 -> 100, +60 u actual gain)
    const cellRes = refuelActiveShipFromCargo(
      heliumRes.nextState,
      'cruise_fuel_cell',
    );
    expect(cellRes.refueled).toBe(true);
    expect(cellRes.newFuel).toBe(maxFuel);
    expect(cellRes.fuelAdded).toBe(60);
    expect(CRUISE_FUEL_CELL_GAIN).toBe(100);
    expect(
      getActiveOwnedShip(
        cellRes.nextState.hangarShips,
        cellRes.nextState.activeShipId,
      ).cargo.find((c) => c.itemId === 'cruise_fuel_cell'),
    ).toBeUndefined();

    // Tank full rejects further refueling without consuming Hydrogen
    const fullRes = refuelActiveShipFromCargo(cellRes.nextState, 'hydrogen');
    expect(fullRes.refueled).toBe(false);
    expect(fullRes.reason).toBe('TANK_FULL');
    expect(
      getActiveOwnedShip(
        fullRes.nextState.hangarShips,
        fullRes.nextState.activeShipId,
      ).cargo.find((c) => c.itemId === 'hydrogen')?.quantity,
    ).toBe(1);
  });

  it('persists per-ship Cruise fuel across save/load and ship swaps', () => {
    let state = createUniverseState('FUEL-PERSIST-TEST');
    const dart = createOwnedShipFromHull('VANGUARD_DART');
    dart.cruiseFuel = 42.5;
    state = {
      ...state,
      hangarShips: [
        ...state.hangarShips.map((s) =>
          s.id === state.activeShipId ? { ...s, cruiseFuel: 77.5 } : s,
        ),
        dart,
      ],
      ship: {
        ...state.ship,
        isDocked: true,
        cruiseFuel: 77.5,
      },
    };

    // Board Vanguard Dart -> ship.cruiseFuel updates to 42.5 / 80
    const swapped = boardHangarShip(state, dart.id);
    expect(swapped.ship.cruiseFuel).toBe(42.5);
    expect(swapped.ship.maxCruiseFuel).toBe(80);

    // Save & restore preserves both ships' fuel reserves
    const json = exportSaveJson(swapped, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    const restored = imported.data.state;

    expect(restored.ship.cruiseFuel).toBe(42.5);
    expect(restored.ship.maxCruiseFuel).toBe(80);
    const restoredHelios = restored.hangarShips.find(
      (s) => s.hullType === 'HELIOS_SURVEYOR',
    );
    expect(restoredHelios?.cruiseFuel).toBe(77.5);
  });
});
