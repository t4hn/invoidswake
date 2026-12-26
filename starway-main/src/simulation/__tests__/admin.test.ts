import { describe, expect, it } from 'vitest';
import {
  adminAdvanceWorldTime,
  adminApplyTestDamage,
  adminClearActiveCargo,
  adminClearWarehouse,
  adminCompleteActiveContracts,
  adminCompleteAllJobs,
  adminFindAndTeleportToArchetype,
  adminFullRestoreShip,
  adminGrantCredits,
  adminMaxAllStationDecks,
  adminRevealHexRadius,
  adminSetGodMode,
  adminSetTimeScale,
  adminSpawnFaunaNearShip,
  adminSpawnSalvageNearShip,
  adminStockWarehouse,
  adminTeleportHomeDocked,
  adminTeleportToSector,
  adminUnlockAllHulls,
  adminUnlockAllLogbook,
  getAdminDiagnostics,
} from '../admin';
import { acceptSurveyContract } from '../contracts';
import {
  createUniverseState,
  getCurrentSector,
  queueRefineryJob,
  queueStationBuildJob,
  REFINED_MATERIAL_REGISTRY,
  REFINERY_RECIPES,
  STATION_DECK_CATALOG,
  updateSimulation,
} from '../engine';
import { LOGBOOK_CATALOG } from '../logbook';
import { RESOURCE_LIST } from '../resources';
import { SALVAGE_ITEM_REGISTRY } from '../salvageCatalog';
import { MAX_STATION_DECK_LEVEL } from '../stationDecks';

describe('admin simulation helpers', () => {
  it('grants credits, stocks warehouse with all item registries, and clears inventory', () => {
    let state = createUniverseState('ADMIN-TEST-SEED');
    state = adminGrantCredits(state, 12500);
    expect(state.credits).toBe(12500);

    state = adminGrantCredits(state, -999999);
    expect(state.credits).toBe(0);

    state = adminStockWarehouse(state, 25);
    for (const res of RESOURCE_LIST) {
      expect(state.outpostWarehouse[res.id]).toBe(25);
    }
    for (const id of Object.keys(REFINED_MATERIAL_REGISTRY)) {
      expect(state.outpostWarehouse[id]).toBe(25);
    }
    for (const id of Object.keys(SALVAGE_ITEM_REGISTRY)) {
      expect(state.outpostWarehouse[id]).toBe(25);
    }

    state = adminClearWarehouse(state);
    expect(Object.keys(state.outpostWarehouse).length).toBe(0);

    state = adminClearActiveCargo(state);
    const activeShip = state.hangarShips.find((s) => s.id === state.activeShipId)!;
    expect(activeShip.cargo).toEqual([]);
  });

  it('completes active refinery and station build jobs instantly and advances world time', () => {
    let state = createUniverseState('ADMIN-JOBS-SEED');
    state = adminTeleportHomeDocked(state);
    state = adminGrantCredits(state, 50000);
    state = adminStockWarehouse(state, 50);

    const buildRes = queueStationBuildJob(state, 'REFINERY');
    expect(buildRes.queued).toBe(true);
    state = buildRes.nextState;
    expect(state.stationBuildJobs.length).toBe(1);

    state = adminCompleteAllJobs(state);
    expect(state.stationBuildJobs.length).toBe(0);
    expect(state.stationDecks.REFINERY).toBe(1);

    const refRes = queueRefineryJob(state, REFINERY_RECIPES[0].id, 2);
    expect(refRes.queued).toBe(true);
    state = refRes.nextState;
    expect(state.refineryJobs.length).toBe(1);

    state = adminAdvanceWorldTime(state, 120);
    expect(state.worldTime).toBeGreaterThanOrEqual(120);
    expect(state.refineryJobs.length).toBe(0);
  });

  it('teleports to arbitrary coordinates, finds archetypes, reveals hex radius, and docks at home base', () => {
    let state = createUniverseState('ADMIN-NAV-SEED');

    const jump = adminTeleportToSector(state, 22, 19);
    expect(jump.found).toBe(true);
    expect(jump.nextState.currentGridX).toBe(22);
    expect(jump.nextState.currentGridY).toBe(19);
    expect(jump.nextState.discovery['22,19']).toBe('VISITED');
    state = jump.nextState;

    const archJump = adminFindAndTeleportToArchetype(state, 'BELT_CLUSTER', 24);
    expect(archJump.found).toBe(true);
    expect(archJump.sector.archetype).toBe('BELT_CLUSTER');
    state = archJump.nextState;

    state = adminRevealHexRadius(state, 2);
    expect(Object.keys(state.discovery).length).toBeGreaterThan(10);

    state = adminTeleportHomeDocked(state);
    expect(state.ship.isDocked).toBe(true);
    expect(state.currentGridX).toBe(state.homeBase?.q);
    expect(state.currentGridY).toBe(state.homeBase?.r);
  });

  it('spawns salvage POIs, applies test damage, restores ship, and enforces god mode in simulation', () => {
    let state = createUniverseState('ADMIN-COMBAT-SEED');
    const initialPoiCount = getCurrentSector(state).pois.length;

    state = adminSpawnSalvageNearShip(state, 'DERELICT_WRECK', 'ARMED_SCUTTLE');
    const sector = getCurrentSector(state);
    expect(sector.pois.length).toBe(initialPoiCount + 1);
    const spawned = sector.pois[sector.pois.length - 1];
    expect(spawned.kind).toBe('DERELICT_WRECK');
    expect(spawned.salvageHazard).toBe('ARMED_SCUTTLE');

    const maxHull = state.ship.maxHull;
    state = adminApplyTestDamage(state, 0.3);
    expect(state.ship.hull).toBeLessThan(maxHull);

    state = adminFullRestoreShip(state);
    expect(state.ship.hull).toBe(maxHull);
    expect(state.ship.shield).toBe(state.ship.maxShield);

    // Enable god mode and step simulation
    state = adminSetGodMode(state, true);
    expect(state.adminGodMode).toBe(true);
    state = adminSetTimeScale(state, 5);
    expect(state.adminTimeScale).toBe(5);
    const ticked = updateSimulation(state, 0.016, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
    });
    expect(ticked.ship.hull).toBe(maxHull);
  });

  it('unlocks all hulls, maxes all station decks, completes contracts, unlocks logbook, and reports diagnostics', () => {
    let state = createUniverseState('ADMIN-PROG-SEED');

    state = adminUnlockAllHulls(state);
    expect(state.hangarShips.length).toBeGreaterThanOrEqual(4);

    state = adminMaxAllStationDecks(state);
    for (const deckId of Object.keys(STATION_DECK_CATALOG) as Array<keyof typeof STATION_DECK_CATALOG>) {
      expect(state.stationDecks[deckId]).toBe(MAX_STATION_DECK_LEVEL);
    }

    state = adminTeleportHomeDocked(state);
    if (state.offeredContracts.length > 0) {
      const acceptRes = acceptSurveyContract(state, state.offeredContracts[0].id);
      expect(acceptRes.accepted).toBe(true);
      state = acceptRes.nextState;
      state = adminCompleteActiveContracts(state);
      expect(state.activeContracts[0].status).toBe('COMPLETED');
      expect(state.activeContracts[0].progress).toBe(state.activeContracts[0].target);
    }

    state = adminUnlockAllLogbook(state);
    expect(Object.keys(state.logbook).length).toBe(LOGBOOK_CATALOG.length);
    expect(state.logbook.BIO_RIFT_STALKER).toBeDefined();
    expect(state.logbook.BIO_CRAG_LEECH).toBeDefined();
    expect(state.logbook.BIO_SPORE_MEDUSA).toBeDefined();

    state = adminSpawnFaunaNearShip(state, 'RIFT_STALKER');
    expect(state.hostiles?.some((h) => h.archetypeId === 'RIFT_STALKER')).toBe(true);
    const beforeAll = state.hostiles?.length ?? 0;
    state = adminSpawnFaunaNearShip(state, 'ALL');
    expect((state.hostiles?.length ?? 0) - beforeAll).toBe(3);

    const diag = getAdminDiagnostics(state);
    expect(diag.sectorKey).toBe(`${state.currentGridX},${state.currentGridY}`);
    expect(diag.visitedSectors).toBeGreaterThanOrEqual(1);
    expect(diag.timeScale).toBe(1);
  });
});
