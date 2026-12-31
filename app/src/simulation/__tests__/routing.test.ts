import { describe, expect, it } from 'vitest';
import {
  clearGalacticRoute,
  createUniverseState,
  getRouteGuidance,
  plotGalacticRoute,
  reconcileRouteAfterWarp,
  updateSimulation,
} from '../engine';
import {
  computeHexRouteSteps,
  getHexDirectionToNeighbor,
  hexDistance,
} from '../hexMath';
import {
  COMMANDER_LEVEL_XP_THRESHOLDS,
  WARP_DRIVE_UNLOCK_LEVEL,
} from '../progression';
import {
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  serializeSaveData,
} from '../storage';

describe('Multi-Sector Galactic Route Plotting', () => {
  it('computes exact shortest adjacent-step axial hex routes across arbitrary coordinates', () => {
    const steps = computeHexRouteSteps(16, 16, 21, 13);
    const expectedDist = hexDistance(16, 16, 21, 13);

    expect(steps[0]).toEqual({ q: 16, r: 16 });
    expect(steps[steps.length - 1]).toEqual({ q: 21, r: 13 });
    expect(steps.length - 1).toBe(expectedDist);

    // Every consecutive pair must be a valid direct hex neighbor
    for (let i = 0; i < steps.length - 1; i++) {
      const dir = getHexDirectionToNeighbor(
        steps[i].q,
        steps[i].r,
        steps[i + 1].q,
        steps[i + 1].r,
      );
      expect(dir).not.toBeNull();
    }
  });

  it('plots, guides, reroutes on detour, and clears upon arrival', () => {
    const base = createUniverseState('ROUTE-TEST-01');
    const targetQ = base.currentGridX;
    const targetR = base.currentGridY - 3; // 3 hops straight North

    const plotted = plotGalacticRoute(base, targetQ, targetR, 'Northern Beacon');
    expect(plotted.galacticRoute).not.toBeNull();

    const g1 = getRouteGuidance(
      plotted.galacticRoute,
      plotted.currentGridX,
      plotted.currentGridY,
    );
    expect(g1).not.toBeNull();
    expect(g1!.nextDir).toBe('N');
    expect(g1!.hopsRemaining).toBe(3);
    expect(g1!.targetLabel).toBe('Northern Beacon');

    // Simulate a detour East: route should smoothly recalculate from the new sector
    const detour = reconcileRouteAfterWarp(
      plotted.galacticRoute,
      base.currentGridX + 1,
      base.currentGridY,
    );
    expect(detour.arrived).toBe(false);
    expect(detour.nextRoute).not.toBeNull();
    expect(detour.nextRoute!.steps[0]).toEqual({
      q: base.currentGridX + 1,
      r: base.currentGridY,
    });

    // Simulate arrival at destination
    const arrival = reconcileRouteAfterWarp(
      detour.nextRoute,
      targetQ,
      targetR,
    );
    expect(arrival.arrived).toBe(true);
    expect(arrival.nextRoute).toBeNull();

    // Clearing removes route cleanly
    expect(clearGalacticRoute(plotted).galacticRoute).toBeNull();
  });

  it('emits lastRouteArrivalEvent when warping into the final route sector', () => {
    let state = createUniverseState('ROUTE-ARRIVAL-01');
    const targetQ = state.currentGridX;
    const targetR = state.currentGridY - 1; // 1 hop North

    state = plotGalacticRoute(state, targetQ, targetR, 'Next Sector');
    state = {
      ...state,
      progression: {
        ...state.progression!,
        totalXp: COMMANDER_LEVEL_XP_THRESHOLDS[WARP_DRIVE_UNLOCK_LEVEL - 1],
      },
      ship: {
        ...state.ship,
        x: 0,
        y: -(state.sectorApothem - 4),
        vx: 0,
        vy: -900,
        angle: -Math.PI / 2,
      },
    };

    state = updateSimulation(state, 0.05, {
      moveX: 0,
      moveY: -1,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
    });

    expect(state.currentGridX).toBe(targetQ);
    expect(state.currentGridY).toBe(targetR);
    expect(state.galacticRoute).toBeNull();
    expect(state.lastRouteArrivalEvent).not.toBeNull();
    expect(state.lastRouteArrivalEvent?.targetQ).toBe(targetQ);
    expect(state.lastRouteArrivalEvent?.targetR).toBe(targetR);
  });

  it('persists active galactic routes across save serialization and hydration', () => {
    const base = createUniverseState('ROUTE-SAVE-01');
    const plotted = plotGalacticRoute(
      base,
      base.currentGridX + 4,
      base.currentGridY - 2,
      'Titanium Belt',
    );

    const save = serializeSaveData(plotted, DEFAULT_SAVED_OPTIONS);
    const hydrated = hydrateSaveData(save);

    expect(hydrated.state.galacticRoute).not.toBeNull();
    expect(hydrated.state.galacticRoute?.targetQ).toBe(base.currentGridX + 4);
    expect(hydrated.state.galacticRoute?.targetR).toBe(base.currentGridY - 2);
    expect(hydrated.state.galacticRoute?.targetLabel).toBe('Titanium Belt');
  });
});
