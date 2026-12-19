import { describe, expect, it } from 'vitest';
import {
  boardHangarShip,
  createUniverseState,
  getCurrentSector,
  getDiscoveryState,
  undockShip,
  updateSimulation,
} from '../engine';
import { getOutpostPosition, getSectorOutpost } from '../orbitalMath';
import { createOwnedShipFromHull, getActiveOwnedShip } from '../ships';
import type { SimulationInput } from '../../types/universe';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

describe('Core Flight, Docking & Hex Warp Simulation Engine', () => {
  it('accelerates smoothly under thrust and engages Cruise mode on toggle', () => {
    let state = createUniverseState('ENGINE-FLIGHT-01');
    // Move away from any planet gravity wells so movement is isolated
    state = {
      ...state,
      ship: { ...state.ship, x: 0, y: 5200, vx: 0, vy: 0 },
    };

    for (let i = 0; i < 20; i++) {
      state = updateSimulation(state, 0.05, {
        ...IDLE_INPUT,
        moveX: 1,
      });
    }
    const maneuverSpeed = state.ship.speed;
    expect(maneuverSpeed).toBeGreaterThan(100);
    expect(state.ship.cruiseToggled).toBe(false);

    // Engage cruise toggle
    state = updateSimulation(state, 0.05, {
      ...IDLE_INPUT,
      moveX: 1,
      cruiseToggleJustPressed: true,
    });
    expect(state.ship.cruiseToggled).toBe(true);
    expect(state.ship.cruiseActive).toBe(true);

    for (let i = 0; i < 30; i++) {
      state = updateSimulation(state, 0.05, {
        ...IDLE_INPUT,
        moveX: 1,
      });
    }
    expect(state.ship.speed).toBeGreaterThan(maneuverSpeed * 1.5);
  });

  it('seamlessly warps to adjacent hex sector and marks destination VISITED', () => {
    let state = createUniverseState('ENGINE-WARP-01');
    const startX = state.currentGridX;
    const startY = state.currentGridY;

    // Place ship right at the Northern hex boundary heading North (-Y)
    state = {
      ...state,
      ship: {
        ...state.ship,
        x: 0,
        y: -(state.sectorApothem - 5),
        vx: 0,
        vy: -900,
        angle: -Math.PI / 2,
      },
    };

    state = updateSimulation(state, 0.05, {
      ...IDLE_INPUT,
      moveY: -1,
    });

    expect(state.lastWarpEvent).not.toBeNull();
    expect(state.lastWarpEvent?.blocked).toBe(false);
    expect(
      state.currentGridX !== startX || state.currentGridY !== startY,
    ).toBe(true);
    expect(
      getDiscoveryState(state.discovery, state.currentGridX, state.currentGridY),
    ).toBe('VISITED');
  });

  it('docks inside Home Outpost ring at low relative speed, allows ship swap, and undocks cleanly', () => {
    let state = createUniverseState('ENGINE-DOCK-01');
    const sector = getCurrentSector(state);
    const outpost = getSectorOutpost(sector, state.homeBase);
    expect(outpost).not.toBeNull();
    const hostPlanet = sector.planets[outpost!.planetIndex];
    const oPos = getOutpostPosition(outpost!, hostPlanet, state.worldTime);

    // Place ship calmly inside docking ring
    state = {
      ...state,
      ship: {
        ...state.ship,
        x: oPos.x + 88,
        y: oPos.y,
        vx: 0,
        vy: 0,
        cruiseToggled: false,
        cruiseActive: false,
      },
    };

    state = updateSimulation(state, 0.05, IDLE_INPUT);
    expect(state.ship.isDocked).toBe(true);
    expect(state.ship.dockedStationName).toBe(outpost!.stationName);

    // Swap to a constructed Vanguard Dart while docked
    const dart = createOwnedShipFromHull('VANGUARD_DART');
    state = {
      ...state,
      hangarShips: [...state.hangarShips, dart],
    };
    state = boardHangarShip(state, dart.id);
    expect(getActiveOwnedShip(state.hangarShips, state.activeShipId).id).toBe(
      dart.id,
    );

    // Undock cleanly with recapture cooldown
    state = undockShip(state);
    expect(state.ship.isDocked).toBe(false);
    expect(state.ship.dockingCooldown).toBeGreaterThan(0);
  });
});
