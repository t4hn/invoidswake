import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  DEFAULT_SEED,
  DEFAULT_SHIP_LIVERY_ID,
  isShipLiveryUnlocked,
  setHangarShipLivery,
  SHIP_LIVERY_CATALOG,
  updateSimulation,
} from '../engine';
import { LOGBOOK_CATALOG } from '../logbook';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import { LogbookEntry, SimulationInput } from '../../types/universe';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

function buildMockLogbook(count: number): Record<string, LogbookEntry> {
  const entries: Record<string, LogbookEntry> = {};
  for (let i = 0; i < Math.min(count, LOGBOOK_CATALOG.length); i++) {
    const spec = LOGBOOK_CATALOG[i];
    entries[spec.id] = {
      archetypeId: spec.id,
      category: spec.category,
      firstDiscoveredAt: i + 1,
      firstSectorKey: '0,0',
      firstGridX: 0,
      firstGridY: 0,
      firstSectorName: 'Test Sector',
      firstBodyName: spec.title,
      scanCount: 1,
      prospectedSites: [],
    };
  }
  return entries;
}

describe('Ship Liveries & Living Hull FX', () => {
  it('allows applying standard liveries and enforces Logbook Milestone locks for special liveries', () => {
    const state = createUniverseState(DEFAULT_SEED);
    const activeId = state.activeShipId;

    // Standard livery should apply immediately
    expect(isShipLiveryUnlocked('CRIMSON_CORSAIR', state.logbook)).toBe(true);
    const painted = setHangarShipLivery(state, activeId, 'CRIMSON_CORSAIR');
    expect(
      painted.hangarShips.find((s) => s.id === activeId)?.liveryId,
    ).toBe('CRIMSON_CORSAIR');

    // Milestone livery should be blocked when logbook is empty
    expect(isShipLiveryUnlocked('CARTOGRAPHER_INDIGO', state.logbook)).toBe(
      false,
    );
    const blocked = setHangarShipLivery(painted, activeId, 'CARTOGRAPHER_INDIGO');
    expect(blocked).toBe(painted);

    // After cataloging 4 discoveries (Initiate Cartographer), CARTOGRAPHER_INDIGO unlocks
    const withFourDiscoveries = {
      ...painted,
      logbook: buildMockLogbook(4),
    };
    expect(
      isShipLiveryUnlocked('CARTOGRAPHER_INDIGO', withFourDiscoveries.logbook),
    ).toBe(true);
    const milestonePainted = setHangarShipLivery(
      withFourDiscoveries,
      activeId,
      'CARTOGRAPHER_INDIGO',
    );
    expect(
      milestonePainted.hangarShips.find((s) => s.id === activeId)?.liveryId,
    ).toBe('CARTOGRAPHER_INDIGO');

    // Resetting to STANDARD clears liveryId cleanly
    const reset = setHangarShipLivery(
      milestonePainted,
      activeId,
      DEFAULT_SHIP_LIVERY_ID,
    );
    expect(
      reset.hangarShips.find((s) => s.id === activeId)?.liveryId,
    ).toBeUndefined();
    expect(SHIP_LIVERY_CATALOG.length).toBeGreaterThanOrEqual(10);
  });

  it('persists ship liveryId across save export and import', () => {
    const base = createUniverseState(DEFAULT_SEED);
    const painted = setHangarShipLivery(base, base.activeShipId, 'SOLAR_VANGUARD');
    const json = exportSaveJson(painted, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(
        imported.data.state.hangarShips.find(
          (s) => s.id === imported.data.state.activeShipId,
        )?.liveryId,
      ).toBe('SOLAR_VANGUARD');
    }
  });

  it('computes angularVelocity and emits cold-gas RCS puffs during sharp turns', () => {
    let state = createUniverseState(DEFAULT_SEED);
    state = {
      ...state,
      ship: {
        ...state.ship,
        isDocked: false,
        angle: 0,
        vx: 160,
        vy: 0,
        speed: 160,
      },
    };

    let sawRcs = false;
    let sawTurnRate = false;
    for (let i = 0; i < 20; i++) {
      state = updateSimulation(state, 1 / 60, {
        ...IDLE_INPUT,
        moveX: 0,
        moveY: 1, // Sharp 90-degree turn
      });
      if (Math.abs(state.ship.angularVelocity ?? 0) > 1.8) {
        sawTurnRate = true;
      }
      if (state.particles.some((p) => p.kind === 'RCS')) {
        sawRcs = true;
      }
    }

    expect(sawTurnRate).toBe(true);
    expect(sawRcs).toBe(true);
  });

  it('emits venting smoke wisps and sparks when hull drops below 50% / 25%', () => {
    let healthy = createUniverseState(DEFAULT_SEED);
    healthy = {
      ...healthy,
      ship: { ...healthy.ship, isDocked: false },
    };
    for (let i = 0; i < 30; i++) {
      healthy = updateSimulation(healthy, 1 / 60, IDLE_INPUT);
    }
    expect(healthy.particles.some((p) => p.kind === 'SMOKE')).toBe(false);
    expect(healthy.particles.some((p) => p.kind === 'SPARK')).toBe(false);

    let damaged = createUniverseState(DEFAULT_SEED);
    const criticalHull = Math.max(1, Math.round(damaged.ship.maxHull * 0.2));
    damaged = {
      ...damaged,
      ship: {
        ...damaged.ship,
        isDocked: false,
        hull: criticalHull,
      },
    };
    let sawSmoke = false;
    let sawSpark = false;
    for (let i = 0; i < 60; i++) {
      damaged = updateSimulation(damaged, 1 / 60, IDLE_INPUT);
      if (damaged.particles.some((p) => p.kind === 'SMOKE')) sawSmoke = true;
      if (damaged.particles.some((p) => p.kind === 'SPARK')) sawSpark = true;
    }
    expect(sawSmoke).toBe(true);
    expect(sawSpark).toBe(true);
  });
});
