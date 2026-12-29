import { describe, expect, it } from 'vitest';
import {
  applyHazardDepositScaling,
  canShipEnterHazardClass,
  evaluateAmbientSectorHazard,
  evaluateSurgeShelter,
  getEffectiveHazardRating,
} from '../hazards';
import { getPlanetPosition } from '../orbitalMath';
import { analyzeRouteHazards } from '../routing';
import { createUniverseState, undockShip, updateSimulation } from '../engine';
import { generateSector, START_GRID_X, START_GRID_Y } from '../worldGen';
import { getHexNeighborInDirection, SECTOR_HEX_RADIUS } from '../hexMath';
import { sectorKey } from '../orbitalMath';
import {
  COMMANDER_LEVEL_XP_THRESHOLDS,
  WARP_DRIVE_UNLOCK_LEVEL,
} from '../progression';
import { getEffectiveShipSpec } from '../ships';
import type { SimulationInput } from '../../types/universe';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

describe('Sector Hazard Classes & Ship Hazard Ratings', () => {
  it('keeps starter sector and immediate ring (dist <= 1) safe (Class 0)', () => {
    const seed = 'HAZARD-TEST-ALPHA';
    const origin = generateSector(seed, START_GRID_X, START_GRID_Y);
    expect(origin.hazardClass).toBe(0);
    expect(origin.hazardProfile).toBe('NONE');

    for (const dir of ['N', 'NE', 'SE', 'S', 'SW', 'NW'] as const) {
      const n = getHexNeighborInDirection(START_GRID_X, START_GRID_Y, dir);
      const neighbor = generateSector(seed, n.q, n.r);
      expect(neighbor.hazardClass).toBe(0);
    }
  });

  it('computes base and upgraded ship hazard ratings accurately', () => {
    expect(getEffectiveHazardRating('VANGUARD_DART')).toBe(1);
    expect(getEffectiveHazardRating('HELIOS_SURVEYOR')).toBe(1);
    expect(getEffectiveHazardRating('ATLAS_FREIGHTER')).toBe(2);
    expect(getEffectiveHazardRating('MERIDIAN_CORVETTE')).toBe(2);
    expect(getEffectiveHazardRating('AEGIS_CARTOGRAPHER')).toBe(2);
    expect(getEffectiveHazardRating('TITAN_HAULER')).toBe(3);
    expect(getEffectiveHazardRating('HEAVY_CRUISER')).toBe(3);

    // Mk III Hull + Shield grants +1 rating (capped at 3)
    expect(
      getEffectiveHazardRating('HELIOS_SURVEYOR', {
        HULL_PLATING: 3,
        SHIELD_CAPACITOR: 3,
      }),
    ).toBe(2);
    expect(
      getEffectiveHazardRating('ATLAS_FREIGHTER', {
        HULL_PLATING: 3,
        SHIELD_CAPACITOR: 3,
      }),
    ).toBe(3);
    expect(
      getEffectiveHazardRating('HEAVY_CRUISER', {
        HULL_PLATING: 3,
        SHIELD_CAPACITOR: 3,
      }),
    ).toBe(3);

    // Partial Mk III does not grant bonus
    expect(
      getEffectiveHazardRating('HELIOS_SURVEYOR', {
        HULL_PLATING: 3,
        SHIELD_CAPACITOR: 2,
      }),
    ).toBe(1);

    expect(canShipEnterHazardClass(1, 0)).toBe(true);
    expect(canShipEnterHazardClass(1, 1)).toBe(true);
    expect(canShipEnterHazardClass(1, 2)).toBe(false);
    expect(canShipEnterHazardClass(2, 2)).toBe(true);
    expect(canShipEnterHazardClass(2, 3)).toBe(false);
    expect(canShipEnterHazardClass(3, 3)).toBe(true);
  });

  it('scales deposit richness upward in Class II and Class III sectors', () => {
    const base = [
      { resourceId: 'iron_ore' as const, richness: 'TRACE' as const },
      { resourceId: 'platinum_ore' as const, richness: 'MODERATE' as const },
    ];
    const class2 = applyHazardDepositScaling(base, 2)!;
    expect(class2[0].richness).toBe('MODERATE');
    expect(class2[1].richness).toBe('RICH');

    const class3 = applyHazardDepositScaling(base, 3)!;
    expect(class3[0].richness).toBe('RICH');
    expect(class3[1].richness).toBe('RICH');
  });

  it('blocks under-rated ships at the hex boundary with Warp Safety Interlock', () => {
    let state = undockShip(createUniverseState('INTERLOCK-SEED-1'));
    const activeShip = state.hangarShips.find(
      (s) => s.id === state.activeShipId,
    )!;
    expect(getEffectiveShipSpec(activeShip).hazardRating).toBe(1);

    // Place a synthetic Class II sector directly North of the current sector
    const northCoord = getHexNeighborInDirection(
      state.currentGridX,
      state.currentGridY,
      'N',
    );
    const northKey = sectorKey(northCoord.q, northCoord.r);
    const northSector = {
      ...generateSector(state.globalSeed, northCoord.q, northCoord.r),
      hazardClass: 2 as const,
      hazardProfile: 'RADIATION_STORM' as const,
    };

    state = {
      ...state,
      progression: {
        ...state.progression!,
        totalXp: COMMANDER_LEVEL_XP_THRESHOLDS[WARP_DRIVE_UNLOCK_LEVEL - 1],
      },
      sectors: {
        ...state.sectors,
        [northKey]: northSector,
      },
      ship: {
        ...state.ship,
        x: 0,
        y: -(SECTOR_HEX_RADIUS + 200),
        vx: 0,
        vy: -400,
      },
    };

    const next = updateSimulation(state, 0.05, { ...IDLE_INPUT, moveY: -1 });
    expect(next.currentGridX).toBe(state.currentGridX);
    expect(next.currentGridY).toBe(state.currentGridY);
    expect(next.warpFlashBlocked).toBe(true);
    expect(next.lastWarpInterlockEvent).not.toBeNull();
    expect(next.lastWarpInterlockEvent?.requiredClass).toBe(2);
    expect(next.lastWarpInterlockEvent?.shipRating).toBe(1);
    expect(Math.abs(next.ship.y)).toBeLessThan(SECTOR_HEX_RADIUS);
  });

  it('evaluates periodic ambient surges only in Class II–III sectors', () => {
    const safe = evaluateAmbientSectorHazard(
      { hazardClass: 1, hazardProfile: 'RADIATION_STORM', seed: 123 },
      5,
    );
    expect(safe.surgeActive).toBe(false);
    expect(safe.damagePerSecond).toBe(0);

    let sawWarning = false;
    let sawActive = false;
    for (let t = 0; t < 30; t += 0.5) {
      const res = evaluateAmbientSectorHazard(
        { hazardClass: 3, hazardProfile: 'RADIATION_STORM', seed: 42 },
        t,
      );
      if (res.surgeWarning) sawWarning = true;
      if (res.surgeActive && res.damagePerSecond > 0) sawActive = true;
    }
    expect(sawWarning).toBe(true);
    expect(sawActive).toBe(true);
  });

  it('detects blocked Class II–III hops along a planned galactic route', () => {
    let state = createUniverseState('ROUTE-HAZ-CHECK-1');
    const northCoord = getHexNeighborInDirection(
      state.currentGridX,
      state.currentGridY,
      'N',
    );
    const northKey = sectorKey(northCoord.q, northCoord.r);
    state = {
      ...state,
      sectors: {
        ...state.sectors,
        [northKey]: {
          ...generateSector(state.globalSeed, northCoord.q, northCoord.r),
          hazardClass: 2 as const,
          hazardProfile: 'RADIATION_STORM' as const,
        },
      },
    };

    const analysis = analyzeRouteHazards(state, northCoord.q, northCoord.r);
    expect(analysis.shipHazardRating).toBe(1);
    expect(analysis.maxHazardClass).toBe(2);
    expect(analysis.blockedHopCount).toBe(1);
  });

  it('shelters ships from ambient surges inside a planet magnetosphere or when docked', () => {
    const sector = generateSector('SHELTER-TEST-1', START_GRID_X, START_GRID_Y);
    expect(sector.planets.length).toBeGreaterThan(0);
    const planet = sector.planets[0];
    const pPos = getPlanetPosition(planet, 0);

    const openSpace = evaluateSurgeShelter(sector, 99999, 99999, false, 0);
    expect(openSpace.sheltered).toBe(false);

    const nearPlanet = evaluateSurgeShelter(
      sector,
      pPos.x + planet.radius + 20,
      pPos.y,
      false,
      0,
    );
    expect(nearPlanet.sheltered).toBe(true);
    expect(nearPlanet.shelterName).toContain(planet.name);

    const docked = evaluateSurgeShelter(sector, 99999, 99999, true, 0);
    expect(docked.sheltered).toBe(true);
  });

  it('pulls a stationary ship inward during an unsheltered GRAVITY_WELL surge at 60 FPS', () => {
    let state = undockShip(createUniverseState('GRAV-SURGE-PULL-1'));
    const key = sectorKey(state.currentGridX, state.currentGridY);
    const baseSector = state.sectors[key];
    // Find a worldTime where the Class III surge is actively near peak
    let activeTime = 0;
    for (let t = 0; t < 25; t += 0.25) {
      const h = evaluateAmbientSectorHazard(
        { hazardClass: 3, hazardProfile: 'GRAVITY_WELL', seed: baseSector.seed },
        t,
      );
      if (h.surgeActive && h.surgeIntensity > 0.8) {
        activeTime = t;
        break;
      }
    }

    const startX = 6500;
    const startY = 0;
    state = {
      ...state,
      worldTime: activeTime,
      sectors: {
        ...state.sectors,
        [key]: {
          ...baseSector,
          hazardClass: 3,
          hazardProfile: 'GRAVITY_WELL',
          planets: [],
          stars: [],
        },
      },
      ship: {
        ...state.ship,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        isDocked: false,
      },
    };

    const initialShield = state.ship.shield;
    for (let i = 0; i < 60; i++) {
      state = updateSimulation(state, 1 / 60, IDLE_INPUT);
    }

    expect(state.ship.x).toBeLessThan(startX - 5);
    expect(state.ship.shield).toBeLessThan(initialShield);
    expect(state.ship.gravityPullIntensity).toBeGreaterThan(0);
  });

  it('deals shield damage, stalls shield regen, and applies turbulence during an EXOTIC_RIFT surge', () => {
    let state = undockShip(createUniverseState('RIFT-SURGE-FX-1'));
    const key = sectorKey(state.currentGridX, state.currentGridY);
    const baseSector = state.sectors[key];
    let activeTime = 0;
    for (let t = 0; t < 25; t += 0.25) {
      const h = evaluateAmbientSectorHazard(
        { hazardClass: 3, hazardProfile: 'EXOTIC_RIFT', seed: baseSector.seed },
        t,
      );
      if (h.surgeActive && h.surgeIntensity > 0.8) {
        activeTime = t;
        break;
      }
    }

    const startX = 6500;
    const startY = 6500;
    state = {
      ...state,
      worldTime: activeTime,
      sectors: {
        ...state.sectors,
        [key]: {
          ...baseSector,
          hazardClass: 3,
          hazardProfile: 'EXOTIC_RIFT',
          planets: [],
          stars: [],
        },
      },
      ship: {
        ...state.ship,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        isDocked: false,
        shieldRegenCooldown: 0,
      },
    };

    const initialShield = state.ship.shield;
    for (let i = 0; i < 60; i++) {
      state = updateSimulation(state, 1 / 60, IDLE_INPUT);
    }

    expect(state.ship.shield).toBeLessThan(initialShield);
    expect(state.ship.shieldRegenCooldown).toBeGreaterThan(0);
    expect(Math.hypot(state.ship.x - startX, state.ship.y - startY)).toBeGreaterThan(1);
    expect(state.cameraShake).toBeGreaterThan(0);
  });
});

