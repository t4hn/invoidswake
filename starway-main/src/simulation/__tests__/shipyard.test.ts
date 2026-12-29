import { describe, expect, it } from 'vitest';
import {
  boardHangarShip,
  createUniverseState,
  setAdminTestCruiserEnabled,
  updateSimulation,
} from '../engine';
import { getShipCargoCapacity } from '../inventory';
import {
  getActiveOwnedShip,
  getEffectiveShipSpec,
  getShipExtractionSpeedMultiplier,
  getShipSpec,
  SHIP_HULL_CATALOG,
} from '../ships';
import {
  cancelShipyardJob,
  canQueueShipConstruction,
  countBuildableShipBlueprints,
  getShipBlueprint,
  isHullOwned,
  queueShipConstruction,
  SHIPYARD_BLUEPRINTS,
  tickShipyardJobs,
} from '../shipyard';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import { installShipUpgrade } from '../upgrades';

function createDockedState(seed = 'SHIPYARD-TEST-01') {
  const base = createUniverseState(seed);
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

const IDLE_INPUT = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

describe('Earned Ship Progression, Timed Shipyard Construction & Atlas Freighter', () => {
  it('starts new galaxies with Helios Surveyor only unless Admin Test Cruiser is enabled', () => {
    const standard = createUniverseState('FRESH-GALAXY-01');
    expect(standard.hangarShips).toHaveLength(1);
    expect(standard.hangarShips[0].hullType).toBe('HELIOS_SURVEYOR');
    expect(isHullOwned(standard.hangarShips, 'HEAVY_CRUISER')).toBe(false);
    expect(isHullOwned(standard.hangarShips, 'ATLAS_FREIGHTER')).toBe(false);

    const withAdmin = createUniverseState('FRESH-GALAXY-02', {
      includeAdminTestCruiser: true,
    });
    expect(withAdmin.hangarShips).toHaveLength(2);
    expect(isHullOwned(withAdmin.hangarShips, 'HELIOS_SURVEYOR')).toBe(true);
    expect(isHullOwned(withAdmin.hangarShips, 'HEAVY_CRUISER')).toBe(true);
  });

  it('defines Atlas Freighter as a slow, tanky, 16-slot hauler with +15% mining speed stacking with upgrades', () => {
    const freighter = SHIP_HULL_CATALOG.ATLAS_FREIGHTER;
    const surveyor = SHIP_HULL_CATALOG.HELIOS_SURVEYOR;
    const aegis = SHIP_HULL_CATALOG.AEGIS_CARTOGRAPHER;

    expect(freighter.cargoSlots).toBe(16);
    expect(freighter.maxHull).toBeGreaterThan(aegis.maxHull);
    expect(freighter.maxShield).toBeGreaterThan(aegis.maxShield);
    expect(freighter.maneuverMaxSpeed).toBeLessThan(surveyor.maneuverMaxSpeed);
    expect(freighter.cruiseMaxSpeed).toBeLessThan(surveyor.cruiseMaxSpeed);
    expect(freighter.maneuverTurnSpeed).toBeLessThan(aegis.maneuverTurnSpeed);
    expect(getShipExtractionSpeedMultiplier(freighter)).toBeCloseTo(1.15, 4);

    // Ensure Mining Beam upgrade multiplies on top of the Freighter's innate +15% mining bonus
    const base = createDockedState('FREIGHTER-UPGRADE-01');
    const withFreighter = {
      ...base,
      hangarShips: [
        ...base.hangarShips,
        {
          id: 'ship-atlas-freighter',
          hullType: 'ATLAS_FREIGHTER' as const,
          customName: 'Atlas Freighter',
          totalDistanceFlown: 0,
          currentHull: freighter.maxHull,
          cargo: [],
        },
      ],
      outpostWarehouse: {
        structural_plating: 10,
        cryo_coolant: 10,
        conduit_coil: 10,
      },
    };

    const upg = installShipUpgrade(
      withFreighter,
      'ship-atlas-freighter',
      'MINING_BEAM',
    );
    expect(upg.installed).toBe(true);
    const upgradedFreighter = upg.nextState.hangarShips.find(
      (s) => s.id === 'ship-atlas-freighter',
    )!;
    const effective = getEffectiveShipSpec(upgradedFreighter);
    expect(getShipExtractionSpeedMultiplier(effective)).toBeCloseTo(
      1.15 * 1.2,
      3,
    );
    expect(getShipCargoCapacity(upgradedFreighter)).toBe(16);
  });

  it('queues timed vessel construction pulling from warehouse + ship cargo, blocks duplicates, and berths completed ship', () => {
    const base = createDockedState('SHIPYARD-BUILD-01');
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);
    const dartBp = getShipBlueprint('VANGUARD_DART')!;

    expect(SHIPYARD_BLUEPRINTS.map((bp) => bp.hullType)).toEqual([
      'HELIOS_SURVEYOR',
      'VANGUARD_DART',
      'COURIER_FREIGHTER',
      'VESTA_MINER',
      'MAGPIE_SKIFF',
      'ATLAS_FREIGHTER',
      'CERES_PROSPECTOR',
      'MERIDIAN_CORVETTE',
      'AEGIS_CARTOGRAPHER',
      'TITAN_HAULER',
      'SOLARIS_FRIGATE',
      'VANGUARD_ESCORT',
      'VIPER_INTERCEPTOR',
      'SHADE_INTERCEPTOR',
      'HEAVY_CRUISER',
    ]);
    expect(canQueueShipConstruction(base, 'VANGUARD_DART')).toBe(false);
    expect(canQueueShipConstruction(base, 'HELIOS_SURVEYOR')).toBe(false);
    expect(countBuildableShipBlueprints(base)).toBe(0);

    // Split costs across Outpost Warehouse and active docked ship hold
    const funded = {
      ...base,
      outpostWarehouse: {
        structural_plating: 4,
        conduit_coil: 4,
        cryo_coolant: 3,
      },
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeShip.id
          ? { ...s, cargo: [{ itemId: 'structural_plating', quantity: 2 }] }
          : s,
      ),
    };

    expect(canQueueShipConstruction(funded, 'VANGUARD_DART')).toBe(true);
    expect(countBuildableShipBlueprints(funded)).toBe(1);

    const startRes = queueShipConstruction(funded, 'VANGUARD_DART');
    expect(startRes.queued).toBe(true);
    expect(startRes.totalDurationSeconds).toBe(dartBp.buildDurationSeconds);
    expect(startRes.nextState.shipyardJobs).toHaveLength(1);
    expect(startRes.nextState.outpostWarehouse.structural_plating).toBeUndefined();
    expect(
      getActiveOwnedShip(
        startRes.nextState.hangarShips,
        startRes.nextState.activeShipId,
      ).cargo,
    ).toEqual([]);

    // Cannot queue the same hull class again while already building
    const duplicateTry = queueShipConstruction(
      {
        ...startRes.nextState,
        outpostWarehouse: {
          structural_plating: 20,
          conduit_coil: 20,
          cryo_coolant: 20,
        },
      },
      'VANGUARD_DART',
    );
    expect(duplicateTry.queued).toBe(false);

    // Mid-build tick: still assembling
    const mid = tickShipyardJobs(
      startRes.nextState.shipyardJobs,
      startRes.nextState.hangarShips,
      startRes.nextState.eventCounter,
      dartBp.buildDurationSeconds / 2,
    );
    expect(mid.completedCount).toBe(0);
    expect(mid.nextJobs).toHaveLength(1);
    expect(isHullOwned(mid.nextHangarShips, 'VANGUARD_DART')).toBe(false);

    // Final tick: completes and berths ship in hangar
    const done = tickShipyardJobs(
      mid.nextJobs,
      mid.nextHangarShips,
      mid.nextEventCounter,
      dartBp.buildDurationSeconds,
    );
    expect(done.completedCount).toBe(1);
    expect(done.nextJobs).toHaveLength(0);
    expect(isHullOwned(done.nextHangarShips, 'VANGUARD_DART')).toBe(true);
    expect(done.lastCompletedEvent?.hullType).toBe('VANGUARD_DART');

    const completedState = {
      ...startRes.nextState,
      hangarShips: done.nextHangarShips,
      shipyardJobs: done.nextJobs,
    };
    // Cannot build a second copy once owned (1 per hull class)
    expect(
      canQueueShipConstruction(
        {
          ...completedState,
          outpostWarehouse: {
            structural_plating: 50,
            conduit_coil: 50,
            cryo_coolant: 50,
          },
        },
        'VANGUARD_DART',
      ),
    ).toBe(false);

    // Player can immediately board the newly built ship while docked
    const newDart = completedState.hangarShips.find(
      (s) => s.hullType === 'VANGUARD_DART',
    )!;
    const boarded = boardHangarShip(completedState, newDart.id);
    expect(boarded.activeShipId).toBe(newDart.id);
    expect(boarded.ship.maxHull).toBe(getShipSpec('VANGUARD_DART').maxHull);
  });

  it('refunds 100% of blueprint components on cancel and blocks construction when undocked', () => {
    const undocked = {
      ...createUniverseState('SHIPYARD-UNDOCKED'),
      outpostWarehouse: {
        structural_plating: 30,
        reinforced_alloy: 30,
        conduit_coil: 30,
        cryo_coolant: 30,
        flux_cell: 10,
      },
    };
    expect(queueShipConstruction(undocked, 'ATLAS_FREIGHTER').queued).toBe(false);

    const docked = {
      ...undocked,
      stationDecks: {
        ...undocked.stationDecks,
        REFINERY: 1 as const,
        SHIPYARD: 1 as const,
      },
      ship: { ...undocked.ship, isDocked: true },
    };
    const started = queueShipConstruction(docked, 'ATLAS_FREIGHTER');
    expect(started.queued).toBe(true);
    expect(started.nextState.outpostWarehouse.structural_plating).toBe(20);
    expect(started.nextState.outpostWarehouse.reinforced_alloy).toBe(22);

    const jobId = started.nextState.shipyardJobs[0].id;
    const cancelled = cancelShipyardJob(started.nextState, jobId);
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.nextState.shipyardJobs).toHaveLength(0);
    expect(cancelled.nextState.outpostWarehouse.structural_plating).toBe(30);
    expect(cancelled.nextState.outpostWarehouse.reinforced_alloy).toBe(30);
    expect(cancelled.nextState.outpostWarehouse.flux_cell).toBe(10);
  });

  it('ticks active shipyard jobs inside updateSimulation and persists earned fleet + drydock jobs across save/load', () => {
    const base = createDockedState('SHIPYARD-SAVE-01');
    const funded = {
      ...base,
      outpostWarehouse: {
        structural_plating: 20,
        reinforced_alloy: 20,
        conduit_coil: 20,
        cryo_coolant: 20,
        flux_cell: 10,
      },
    };

    const queued = queueShipConstruction(funded, 'ATLAS_FREIGHTER').nextState;
    // Step simulation 1 second via updateSimulation
    let stepped = queued;
    for (let i = 0; i < 20; i++) {
      stepped = updateSimulation(stepped, 0.05, IDLE_INPUT);
    }
    expect(stepped.shipyardJobs).toHaveLength(1);
    expect(stepped.shipyardJobs[0].elapsedSeconds).toBeCloseTo(1.0, 2);

    // Round-trip save export / import preserves both starter-only fleet and in-progress drydock job
    const json = exportSaveJson(stepped, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.state.hangarShips).toHaveLength(1);
    expect(imported.data.state.shipyardJobs).toHaveLength(1);
    expect(imported.data.state.shipyardJobs[0].hullType).toBe('ATLAS_FREIGHTER');
    expect(imported.data.state.shipyardJobs[0].elapsedSeconds).toBeCloseTo(
      1.0,
      2,
    );
  });

  it('toggles Admin Test Cruiser cleanly, rescuing onboard cargo to warehouse when disabled while boarded', () => {
    const base = createDockedState('ADMIN-CRUISER-TOGGLE');
    expect(isHullOwned(base.hangarShips, 'HEAVY_CRUISER')).toBe(false);

    const enabled = setAdminTestCruiserEnabled(base, true);
    expect(isHullOwned(enabled.hangarShips, 'HEAVY_CRUISER')).toBe(true);

    const cruiser = enabled.hangarShips.find(
      (s) => s.hullType === 'HEAVY_CRUISER',
    )!;
    const boarded = boardHangarShip(enabled, cruiser.id);
    const withCargo = {
      ...boarded,
      hangarShips: boarded.hangarShips.map((s) =>
        s.id === cruiser.id
          ? { ...s, cargo: [{ itemId: 'quantum_crystal', quantity: 5 }] }
          : s,
      ),
    };

    const disabled = setAdminTestCruiserEnabled(withCargo, false);
    expect(isHullOwned(disabled.hangarShips, 'HEAVY_CRUISER')).toBe(false);
    expect(
      getActiveOwnedShip(disabled.hangarShips, disabled.activeShipId).hullType,
    ).toBe('HELIOS_SURVEYOR');
    expect(disabled.outpostWarehouse.quantum_crystal).toBe(5);
    expect(disabled.ship.maxHull).toBe(getShipSpec('HELIOS_SURVEYOR').maxHull);
  });
});
