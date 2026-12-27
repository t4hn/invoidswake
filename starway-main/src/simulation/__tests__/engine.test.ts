import { describe, expect, it } from 'vitest';
import {
  boardHangarShip,
  computeCruiseSafeModeCap,
  createUniverseState,
  getCurrentSector,
  getDiscoveryState,
  undockShip,
  updateSimulation,
} from '../engine';
import {
  getOutpostPosition,
  getSectorOutpost,
  getSectorSystemCenter,
  getStarPosition,
} from '../orbitalMath';
import {
  createOwnedShipFromHull,
  getActiveOwnedShip,
  getShipSpec,
} from '../ships';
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

  it('caps Cruise speed in Safe-Mode near stars, inside asteroid belts, and at low integrity, mitigated by upgrades and hull tier', () => {
    const state = createUniverseState('ENGINE-SAFE-CRUISE-01');
    const sector = getCurrentSector(state);
    const starterSpec = getShipSpec('HELIOS_SURVEYOR');
    const viperSpec = getShipSpec('VIPER_INTERCEPTOR');

    // Starter hulls have modest base cruise speeds below Tier II/III jumps
    expect(starterSpec.cruiseMaxSpeed).toBe(1280);
    expect(getShipSpec('VANGUARD_DART').cruiseMaxSpeed).toBe(1180);
    expect(getShipSpec('ATLAS_FREIGHTER').cruiseMaxSpeed).toBe(1080);
    expect(getShipSpec('CERES_PROSPECTOR').cruiseMaxSpeed).toBe(1380);
    expect(viperSpec.cruiseMaxSpeed).toBeGreaterThan(starterSpec.cruiseMaxSpeed * 1.5);

    // Open space & healthy hull -> unrestricted (safely outside all asteroid belts & stars)
    const sysCenter = getSectorSystemCenter(sector);
    const maxBeltOuter = sector.asteroidBelts.reduce(
      (max, b) => Math.max(max, b.outerRadius),
      4000,
    );
    const openY = sysCenter.y + maxBeltOuter + 250;
    const openCap = computeCruiseSafeModeCap({
      x: sysCenter.x,
      y: openY,
      worldTime: state.worldTime,
      sector,
      spec: starterSpec,
      hull: starterSpec.maxHull,
      maxHull: starterSpec.maxHull,
      shield: starterSpec.maxShield,
      maxShield: starterSpec.maxShield,
    });
    expect(openCap.multiplier).toBe(1);
    expect(openCap.reason).toBe('NONE');

    // Star proximity -> capped with STAR_PROXIMITY
    const star = sector.stars[0];
    const sPos = getStarPosition(star, state.worldTime);
    const starCap = computeCruiseSafeModeCap({
      x: sPos.x + star.radius * 1.8,
      y: sPos.y,
      worldTime: state.worldTime,
      sector,
      spec: starterSpec,
      hull: starterSpec.maxHull,
      maxHull: starterSpec.maxHull,
      shield: starterSpec.maxShield,
      maxShield: starterSpec.maxShield,
    });
    expect(starCap.reason).toBe('STAR_PROXIMITY');
    expect(starCap.multiplier).toBeLessThan(0.85);

    // Higher-tier hull + upgraded sensors/thrusters soften the star proximity cap
    const upgradedStarCap = computeCruiseSafeModeCap({
      x: sPos.x + star.radius * 1.8,
      y: sPos.y,
      worldTime: state.worldTime,
      sector,
      spec: viperSpec,
      hull: viperSpec.maxHull,
      maxHull: viperSpec.maxHull,
      shield: viperSpec.maxShield,
      maxShield: viperSpec.maxShield,
      sensorUpgradeTier: 3,
      thrusterUpgradeTier: 3,
    });
    expect(upgradedStarCap.multiplier).toBeGreaterThan(starCap.multiplier);

    // Asteroid belt safe-passage cap
    const belt = sector.asteroidBelts[0];
    if (belt) {
      const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
      const beltCap = computeCruiseSafeModeCap({
        x: sysCenter.x + midR,
        y: sysCenter.y,
        worldTime: state.worldTime,
        sector,
        spec: starterSpec,
        hull: starterSpec.maxHull,
        maxHull: starterSpec.maxHull,
        shield: starterSpec.maxShield,
        maxShield: starterSpec.maxShield,
      });
      expect(beltCap.reason).toBe('ASTEROID_BELT');
      expect(beltCap.multiplier).toBeLessThan(0.8);
    }

    // Critical integrity -> capped with LOW_INTEGRITY
    const damagedCap = computeCruiseSafeModeCap({
      x: sysCenter.x,
      y: openY,
      worldTime: state.worldTime,
      sector,
      spec: starterSpec,
      hull: starterSpec.maxHull * 0.2,
      maxHull: starterSpec.maxHull,
      shield: 0,
      maxShield: starterSpec.maxShield,
    });
    expect(damagedCap.reason).toBe('LOW_INTEGRITY');
    expect(damagedCap.multiplier).toBeLessThan(0.8);
  });
});
