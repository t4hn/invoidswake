import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  getCurrentSector,
  updateSimulation,
} from '../engine';
import { getInventoryItemDef } from '../inventory';
import {
  getMaxRefinableBatches,
  getRefineryRecipeById,
  queueRefineryJob,
  tickRefineryJobs,
} from '../refinery';
import { computeSalvageBlastDamage } from '../salvage';
import {
  isHazardousSalvage,
  isSalvagePoiKind,
  rollSalvageLoot,
  SALVAGE_ITEM_REGISTRY,
} from '../salvageCatalog';
import {
  collectSectorScanContacts,
  tickScannerRuntime,
  triggerSensorPulse,
} from '../scanner';
import { getActiveOwnedShip } from '../ships';
import {
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  serializeSaveData,
} from '../storage';
import {
  createDefaultGalaxyConfig,
  generateSector,
  START_GRID_X,
  START_GRID_Y,
} from '../worldGen';
import { DeepSpacePoiData, SimulationInput } from '../../types/universe';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

describe('Interactive Derelicts & Salvage POIs', () => {
  it('spawns a safe starter Survey Probe and deterministically generates all 3 archetypes with low hazard rates', () => {
    const config = createDefaultGalaxyConfig('SALVAGE-SEED-01');
    const starter = generateSector(
      'SALVAGE-SEED-01',
      START_GRID_X,
      START_GRID_Y,
      config,
    );
    const starterSalvage = starter.pois.filter((p) => isSalvagePoiKind(p.kind));
    expect(starterSalvage).toHaveLength(1);
    expect(starterSalvage[0].kind).toBe('SURVEY_PROBE');
    expect(starterSalvage[0].salvageHazard).toBe('INTACT');

    const counts = {
      SURVEY_PROBE: 0,
      DERELICT_WRECK: 0,
      SIGNAL_CACHE: 0,
      INTACT: 0,
      HAZARDOUS: 0,
    };

    for (let q = 8; q < 24; q++) {
      for (let r = 8; r < 24; r++) {
        if (q === START_GRID_X && r === START_GRID_Y) continue;
        const sec = generateSector('SALVAGE-SEED-01', q, r, config);
        for (const poi of sec.pois) {
          if (!isSalvagePoiKind(poi.kind)) continue;
          counts[poi.kind] += 1;
          if (isHazardousSalvage(poi.salvageHazard)) {
            counts.HAZARDOUS += 1;
          } else {
            counts.INTACT += 1;
          }
        }
      }
    }

    expect(counts.SURVEY_PROBE).toBeGreaterThan(0);
    expect(counts.DERELICT_WRECK).toBeGreaterThan(0);
    expect(counts.SIGNAL_CACHE).toBeGreaterThan(0);

    const total = counts.INTACT + counts.HAZARDOUS;
    expect(total).toBeGreaterThan(40);
    const hazardRatio = counts.HAZARDOUS / total;
    // Low percentage: expect roughly 5% - 22% hazardous across 255 sectors
    expect(hazardRatio).toBeGreaterThan(0.03);
    expect(hazardRatio).toBeLessThan(0.24);
  });

  it('registers SALVAGE items in the unified inventory catalog and supports Refinery reprocessing', () => {
    for (const itemId of Object.keys(SALVAGE_ITEM_REGISTRY)) {
      const def = getInventoryItemDef(itemId);
      expect(def).not.toBeNull();
      expect(def?.category).toBe('SALVAGE');
    }

    const base = createUniverseState('SALVAGE-REFINE-02');
    const docked = {
      ...base,
      stationDecks: {
        ...base.stationDecks,
        REFINERY: 1 as const,
      },
      ship: { ...base.ship, isDocked: true, dockedStationName: 'Frontier Outpost' },
      outpostWarehouse: {
        hull_scrap: 6,
        encrypted_black_box: 2,
      },
    };

    const scrapRecipe = getRefineryRecipeById('reprocess-hull-scrap')!;
    expect(scrapRecipe.group).toBe('SALVAGE');
    expect(getMaxRefinableBatches(docked, scrapRecipe)).toBe(2);

    const queued = queueRefineryJob(docked, scrapRecipe.id, 1);
    expect(queued.queued).toBe(true);
    const done = tickRefineryJobs(
      queued.nextState.refineryJobs,
      queued.nextState.outpostWarehouse,
      scrapRecipe.processDurationSeconds + 0.5,
    );
    expect(done.nextWarehouse.structural_plating).toBe(1);
    expect(done.nextWarehouse.hull_scrap).toBe(3);

    const blackBoxRecipe = getRefineryRecipeById('reprocess-black-box')!;
    const qBox = queueRefineryJob(docked, blackBoxRecipe.id, 1);
    expect(qBox.queued).toBe(true);
    const doneBox = tickRefineryJobs(
      qBox.nextState.refineryJobs,
      qBox.nextState.outpostWarehouse,
      blackBoxRecipe.processDurationSeconds + 0.5,
    );
    expect(doneBox.nextWarehouse.quantum_matrix).toBe(1);
  });

  it('engages salvage tether on an intact POI, awards salvage cargo, and marks it LOOTED', () => {
    const base = createUniverseState('SALVAGE-TETHER-03');
    const sector = getCurrentSector(base);
    const probe = sector.pois.find((p) => p.kind === 'SURVEY_PROBE')!;
    expect(probe).toBeDefined();

    let state = {
      ...base,
      ship: {
        ...base.ship,
        x: probe.x + 40,
        y: probe.y,
        vx: 0,
        vy: 0,
        isDocked: false,
      },
    };

    // Mid-way through tether
    for (let i = 0; i < 20; i++) {
      state = updateSimulation(state, 0.05, IDLE_INPUT);
    }
    expect(state.ship.scoop.active).toBe(true);
    expect(state.ship.scoop.mode).toBe('SALVAGE_TETHER');
    expect(state.ship.scoop.progress).toBeGreaterThan(0.2);

    // Finish extraction
    for (let i = 0; i < 40; i++) {
      state = updateSimulation(state, 0.05, IDLE_INPUT);
    }

    expect(state.salvageStates[sector.key]?.[probe.id]).toBe('LOOTED');
    expect(state.lastSalvageEvent?.poiId).toBe(probe.id);
    expect(state.activeSalvageFuses).toHaveLength(0);

    const ship = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    expect(ship.cargo.length).toBeGreaterThan(0);

    // Staying nearby after looting should not re-engage salvage tether
    state = updateSimulation(state, 0.05, IDLE_INPUT);
    expect(state.ship.scoop.mode).not.toBe('SALVAGE_TETHER');
  });

  it('ignites a telegraphed fuse on hazardous wrecks: allows escaping unscathed OR tanking falloff blast damage', () => {
    const base = createUniverseState('SALVAGE-TRAP-04');
    const sector = getCurrentSector(base);

    const volatileWreck: DeepSpacePoiData = {
      id: `${sector.key}-salvage-test-volatile`,
      name: 'Derelict Freighter Z-99',
      kind: 'DERELICT_WRECK',
      x: 3600,
      y: 0,
      radius: 44,
      seed: 123456,
      pulseSpeed: 1.5,
      pulseOffset: 0,
      color: '#F59E0B',
      secondaryColor: '#FDE68A',
      deposits: [],
      salvageHazard: 'UNSTABLE_CORE',
      blastRadius: 320,
      blastDamage: 80,
      fuseDuration: 3.4,
    };

    const stateWithWreck = {
      ...base,
      sectors: {
        ...base.sectors,
        [sector.key]: {
          ...sector,
          pois: [...sector.pois, volatileWreck],
        },
      },
      ship: {
        ...base.ship,
        x: volatileWreck.x + 50,
        y: volatileWreck.y,
        vx: 0,
        vy: 0,
        isDocked: false,
      },
    };

    // Volatile loot should contain upgraded drops (more total items/refined bonus)
    const loot = rollSalvageLoot(volatileWreck, stateWithWreck.globalSeed);
    expect(
      loot.some((l) => l.itemId === 'flux_cell' || l.itemId === 'reinforced_alloy'),
    ).toBe(true);

    // Step until fuse ignites (~0.3s)
    let fused = stateWithWreck;
    for (let i = 0; i < 8; i++) {
      fused = updateSimulation(fused, 0.05, IDLE_INPUT);
    }
    expect(fused.activeSalvageFuses).toHaveLength(1);
    expect(fused.salvageFuseAlarmCounter).toBe(1);

    // Branch A: Bail out outside blastRadius before detonation -> 0 damage
    let escaped = {
      ...fused,
      ship: {
        ...fused.ship,
        x: volatileWreck.x + volatileWreck.blastRadius! + 80,
        y: volatileWreck.y,
      },
    };
    const shieldBeforeEscape = escaped.ship.shield;
    const hullBeforeEscape = escaped.ship.hull;
    for (let i = 0; i < 75; i++) {
      escaped = updateSimulation(escaped, 0.05, IDLE_INPUT);
    }
    expect(escaped.salvageStates[sector.key]?.[volatileWreck.id]).toBe('DETONATED');
    expect(escaped.lastSalvageDetonationEvent?.shipHit).toBe(false);
    expect(escaped.ship.shield).toBe(shieldBeforeEscape);
    expect(escaped.ship.hull).toBe(hullBeforeEscape);

    // Branch B: Stay on target -> grab loot at ~2.4s, then tank blast at 3.4s
    let tanked = fused;
    const shieldBeforeBlast = tanked.ship.shield;
    for (let i = 0; i < 75; i++) {
      tanked = updateSimulation(tanked, 0.05, IDLE_INPUT);
    }
    expect(tanked.lastSalvageEvent?.poiId).toBe(volatileWreck.id);
    expect(tanked.salvageStates[sector.key]?.[volatileWreck.id]).toBe('DETONATED');
    expect(tanked.lastSalvageDetonationEvent?.shipHit).toBe(true);
    expect(tanked.lastSalvageDetonationEvent?.damageDealt).toBeGreaterThan(40);
    expect(tanked.ship.shield).toBeLessThan(shieldBeforeBlast);
    expect(tanked.salvageBlastEffects.length).toBeGreaterThan(0);

    // Pure falloff sanity check
    expect(computeSalvageBlastDamage(0, 320, 80)).toBeCloseTo(80, 3);
    expect(computeSalvageBlastDamage(320, 320, 80)).toBeCloseTo(20, 3);
    expect(computeSalvageBlastDamage(321, 320, 80)).toBe(0);
  });

  it('reveals salvage hazards via Sensor Pulse and persists salvageStates & SALVAGE cargo across save/load', () => {
    const base = createUniverseState('SALVAGE-SAVE-05');
    const sector = getCurrentSector(base);
    const armedCache: DeepSpacePoiData = {
      id: `${sector.key}-salvage-test-cache`,
      name: 'Signal Cache K-42',
      kind: 'SIGNAL_CACHE',
      x: 2400,
      y: 400,
      radius: 30,
      seed: 98765,
      pulseSpeed: 1.8,
      pulseOffset: 0,
      color: '#C084FC',
      secondaryColor: '#F3E8FF',
      deposits: [],
      salvageHazard: 'ARMED_SCUTTLE',
      blastRadius: 335,
      blastDamage: 92,
      fuseDuration: 3.1,
    };

    let state = {
      ...base,
      sectors: {
        ...base.sectors,
        [sector.key]: {
          ...sector,
          pois: [...sector.pois, armedCache],
        },
      },
      ship: {
        ...base.ship,
        x: armedCache.x + 120,
        y: armedCache.y,
      },
    };

    state = triggerSensorPulse(state);
    for (let i = 0; i < 30; i++) {
      state = tickScannerRuntime(state, 0.05);
    }

    expect(state.scannedBodies[sector.key]).toContain(armedCache.id);
    expect(state.logbook.POI_SIGNAL_CACHE).toBeDefined();

    const contacts = collectSectorScanContacts(state);
    const cacheContact = contacts.find((c) => c.targetId === armedCache.id);
    expect(cacheContact?.isSalvagePoi).toBe(true);
    expect(cacheContact?.salvageHazard).toBe('ARMED_SCUTTLE');
    expect(cacheContact?.salvageLootPreview).toBeTruthy();

    // Mark starter probe as LOOTED and add salvage items to warehouse + cargo
    const starterProbe = sector.pois.find((p) => p.kind === 'SURVEY_PROBE')!;
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const withPersisted = {
      ...state,
      salvageStates: {
        [sector.key]: {
          [starterProbe.id]: 'LOOTED' as const,
          [armedCache.id]: 'DETONATED' as const,
        },
      },
      outpostWarehouse: {
        hull_scrap: 12,
        encrypted_black_box: 3,
      },
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id
          ? { ...s, cargo: [{ itemId: 'fused_power_core', quantity: 4 }] }
          : s,
      ),
    };

    const serialized = serializeSaveData(withPersisted, DEFAULT_SAVED_OPTIONS);
    const hydrated = hydrateSaveData(serialized);

    expect(hydrated.state.salvageStates[sector.key]?.[starterProbe.id]).toBe(
      'LOOTED',
    );
    expect(hydrated.state.salvageStates[sector.key]?.[armedCache.id]).toBe(
      'DETONATED',
    );
    expect(hydrated.state.outpostWarehouse.hull_scrap).toBe(12);
    expect(hydrated.state.outpostWarehouse.encrypted_black_box).toBe(3);
    const restoredShip = getActiveOwnedShip(
      hydrated.state.hangarShips,
      hydrated.state.activeShipId,
    );
    expect(restoredShip.cargo).toEqual([
      { itemId: 'fused_power_core', quantity: 4 },
    ]);
  });
});
