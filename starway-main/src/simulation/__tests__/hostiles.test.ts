import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  createSectorHostiles,
  getHostileSpec,
  isSectorEligibleForRaiders,
  stepHostilesSimulation,
} from '../hostiles';
import { START_GRID_X, START_GRID_Y } from '../orbitalMath';
import { getShipSpec } from '../ships';
import { createIdleWeaponRuntimeState, stepShipWeapons } from '../weapons';
import { generateSector } from '../worldGen';
import type { HostileShip } from '../../types/universe';

describe('Phase 2: Frontier Hostiles, Territory Rules & Combat Loop', () => {
  it('keeps Ring 0–1 safe and never spawns raiders inside NPC faction or player-claimed sectors', () => {
    const state = createUniverseState('HOSTILES-SAFE-01');

    // Ring 0 & Ring 1 must always be 100% hostile-free
    for (const [dq, dr] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, -1],
      [-1, 1],
    ]) {
      const sec = generateSector(
        state.globalSeed,
        START_GRID_X + dq,
        START_GRID_Y + dr,
        state.galaxyConfig,
      );
      const spawned = createSectorHostiles({
        globalSeed: state.globalSeed,
        sector: sec,
        npcFactions: state.npcFactions,
        homeBase: state.homeBase,
        claimedTerritories: state.claimedTerritories,
      });
      expect(spawned).toHaveLength(0);
    }

    // NPC Faction claimed sectors must NEVER spawn Frontier Raiders
    for (const faction of state.npcFactions) {
      for (const coord of faction.claimedCoords) {
        const sec = generateSector(
          state.globalSeed,
          coord.q,
          coord.r,
          state.galaxyConfig,
        );
        expect(
          isSectorEligibleForRaiders({
            sector: sec,
            npcFactions: state.npcFactions,
            homeBase: state.homeBase,
            claimedTerritories: state.claimedTerritories,
          }),
        ).toBe(false);

        const spawned = createSectorHostiles({
          globalSeed: state.globalSeed,
          sector: sec,
          npcFactions: state.npcFactions,
          homeBase: state.homeBase,
          claimedTerritories: state.claimedTerritories,
        });
        expect(
          spawned.filter((h) => h.factionId === 'FRONTIER_RAIDERS'),
        ).toHaveLength(0);
      }
    }

    // Player-claimed frontier territory must also NEVER spawn Raiders
    const unclaimedSec = generateSector(
      state.globalSeed,
      START_GRID_X + 3,
      START_GRID_Y,
      state.galaxyConfig,
    );
    const claimedMap = {
      [unclaimedSec.key]: {
        sectorKey: unclaimedSec.key,
        q: unclaimedSec.gridX,
        r: unclaimedSec.gridY,
        sectorName: unclaimedSec.name,
        outpostName: 'Test Outpost',
        planetIndex: 0,
        claimedAtWorldTime: 0,
      },
    };
    expect(
      isSectorEligibleForRaiders({
        sector: unclaimedSec,
        npcFactions: state.npcFactions,
        homeBase: state.homeBase,
        claimedTerritories: claimedMap,
      }),
    ).toBe(false);
  });

  it('spawns Sentinel Drones by percentage chance and keeps Raider Patrols genuinely rare across outer sectors', () => {
    const state = createUniverseState('HOSTILES-DIST-01');
    let eligibleSectors = 0;
    let sectorsWithRaiders = 0;
    let totalSentinelDrones = 0;

    for (let dq = -5; dq <= 5; dq++) {
      for (let dr = -5; dr <= 5; dr++) {
        const q = START_GRID_X + dq;
        const r = START_GRID_Y + dr;
        const sec = generateSector(
          state.globalSeed,
          q,
          r,
          state.galaxyConfig,
        );
        if (
          !isSectorEligibleForRaiders({
            sector: sec,
            npcFactions: state.npcFactions,
            homeBase: state.homeBase,
            claimedTerritories: state.claimedTerritories,
          })
        ) {
          continue;
        }
        eligibleSectors += 1;
        const spawned = createSectorHostiles({
          globalSeed: state.globalSeed,
          sector: sec,
          npcFactions: state.npcFactions,
          homeBase: state.homeBase,
          claimedTerritories: state.claimedTerritories,
        });
        if (spawned.some((h) => h.factionId === 'FRONTIER_RAIDERS')) {
          sectorsWithRaiders += 1;
        }
        totalSentinelDrones += spawned.filter(
          (h) => h.archetypeId === 'SENTINEL_DRONE',
        ).length;
      }
    }

    expect(eligibleSectors).toBeGreaterThan(40);
    // Raiders should exist, but stay rare (< 32% of eligible outer sectors)
    expect(sectorsWithRaiders).toBeGreaterThan(0);
    expect(sectorsWithRaiders / eligibleSectors).toBeLessThan(0.32);
    expect(totalSentinelDrones).toBeGreaterThan(0);
  });

  it('supports 360-degree turret tracking on haulers and destroys hostiles with bounty rewards', () => {
    const state = createUniverseState('HOSTILES-COMBAT-01');
    const sector = getCurrentSector(state);
    const atlasSpec = getShipSpec('ATLAS_FREIGHTER');
    const droneSpec = getHostileSpec('SENTINEL_DRONE');

    // Place a Sentinel Drone behind the Atlas Freighter (angle PI) to verify 360° turret lock
    let hostiles: HostileShip[] = [
      {
        id: 'test-drone-1',
        archetypeId: 'SENTINEL_DRONE',
        factionId: 'DERELICT_AUTOMATA',
        name: droneSpec.name,
        x: 4720,
        y: 5000,
        vx: 0,
        vy: 0,
        angle: 0,
        hull: 20, // Low hull so a couple turret volleys destroy it
        maxHull: droneSpec.maxHull,
        shield: 10,
        maxShield: droneSpec.maxShield,
        shieldRegenCooldown: 0,
        shieldHitFlash: 0,
        hullHitFlash: 0,
        aiState: 'PATROL',
        alertTimer: 0,
        weaponCooldown: 0.2,
        anchorX: 4720,
        anchorY: 5000,
        orbitRadius: 90,
        orbitDirection: 1,
      },
    ];

    let weaponRuntime = createIdleWeaponRuntimeState();
    let projectiles = state.weaponProjectiles ?? [];
    let impacts = state.weaponImpacts ?? [];
    let particles = state.particles;
    let hangarShips = state.hangarShips;
    let totalCredits = 0;
    let destroyedCount = 0;
    let eventId = 10;

    // Atlas is facing +X (angle 0) while drone is directly behind (-X, 280u away)
    for (let step = 0; step < 30; step++) {
      const wRes = stepShipWeapons({
        weaponSpec: atlasSpec.weapon,
        runtime: weaponRuntime,
        projectiles,
        impacts,
        hostiles,
        sector,
        worldTime: step * 0.05,
        shipX: 5000,
        shipY: 5000,
        shipVx: 0,
        shipVy: 0,
        shipAngle: 0,
        isDocked: false,
        isDestroyed: false,
        fireHeld: true,
        dt: 0.05,
        nextEventId: eventId,
      });
      if (step === 0) {
        expect(wRes.nextRuntime.lockedTargetId).toBe('test-drone-1');
      }
      weaponRuntime = wRes.nextRuntime;
      eventId = wRes.nextEventId;

      const hRes = stepHostilesSimulation({
        globalSeed: state.globalSeed,
        sector,
        hostiles,
        projectiles: wRes.nextProjectiles,
        impacts: wRes.nextImpacts,
        particles,
        hangarShips,
        activeShipId: state.activeShipId,
        activeCargoSlots: atlasSpec.cargoSlots,
        playerX: 5000,
        playerY: 5000,
        playerVx: 0,
        playerVy: 0,
        playerCollisionRadius: atlasSpec.collisionRadius,
        isDocked: false,
        isDestroyed: false,
        worldTime: step * 0.05,
        dt: 0.05,
        nextEventId: eventId,
      });
      hostiles = hRes.nextHostiles;
      projectiles = hRes.nextProjectiles;
      impacts = hRes.nextImpacts;
      particles = hRes.nextParticles;
      hangarShips = hRes.nextHangarShips;
      totalCredits += hRes.creditsEarned;
      destroyedCount += hRes.destroyedCount;
      eventId = hRes.nextEventId;

      if (destroyedCount > 0) break;
    }

    expect(destroyedCount).toBe(1);
    expect(hostiles).toHaveLength(0);
    expect(totalCredits).toBe(droneSpec.bountyCredits);
  });

  it('transitions hostiles from PATROL -> ALERT -> ENGAGE and disengages when player docks', () => {
    const state = createUniverseState('HOSTILES-AI-01');
    const sector = getCurrentSector(state);
    const scoutSpec = getHostileSpec('RAIDER_SCOUT');

    let hostiles: HostileShip[] = [
      {
        id: 'test-scout-1',
        archetypeId: 'RAIDER_SCOUT',
        factionId: 'FRONTIER_RAIDERS',
        name: scoutSpec.name,
        x: 5300,
        y: 5000,
        vx: 0,
        vy: 0,
        angle: Math.PI,
        hull: scoutSpec.maxHull,
        maxHull: scoutSpec.maxHull,
        shield: scoutSpec.maxShield,
        maxShield: scoutSpec.maxShield,
        shieldRegenCooldown: 0,
        shieldHitFlash: 0,
        hullHitFlash: 0,
        aiState: 'PATROL',
        alertTimer: 0,
        weaponCooldown: 0,
        anchorX: 5300,
        anchorY: 5000,
        orbitRadius: 150,
        orbitDirection: 1,
      },
    ];

    // Step 1: player within aggroRange triggers ALERT
    const alertRes = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles,
      projectiles: [],
      impacts: [],
      particles: [],
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      activeCargoSlots: 6,
      playerX: 5000,
      playerY: 5000,
      playerVx: 0,
      playerVy: 0,
      playerCollisionRadius: 17,
      isDocked: false,
      isDestroyed: false,
      worldTime: 1,
      dt: 0.05,
      nextEventId: 1,
    });
    expect(alertRes.alertCount).toBe(1);
    expect(alertRes.nextHostiles[0].aiState).toBe('ALERT');

    // Step past telegraph timer -> ENGAGE
    hostiles = alertRes.nextHostiles;
    let engaged = false;
    for (let i = 0; i < 25; i++) {
      const res = stepHostilesSimulation({
        globalSeed: state.globalSeed,
        sector,
        hostiles,
        projectiles: [],
        impacts: [],
        particles: [],
        hangarShips: state.hangarShips,
        activeShipId: state.activeShipId,
        activeCargoSlots: 6,
        playerX: 5000,
        playerY: 5000,
        playerVx: 0,
        playerVy: 0,
        playerCollisionRadius: 17,
        isDocked: false,
        isDestroyed: false,
        worldTime: 1.1 + i * 0.05,
        dt: 0.05,
        nextEventId: 10 + i,
      });
      hostiles = res.nextHostiles;
      if (hostiles[0].aiState === 'ENGAGE') {
        engaged = true;
        break;
      }
    }
    expect(engaged).toBe(true);

    // Docking immediately causes hostile to DISENGAGE
    const dockRes = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles,
      projectiles: [],
      impacts: [],
      particles: [],
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      activeCargoSlots: 6,
      playerX: 5000,
      playerY: 5000,
      playerVx: 0,
      playerVy: 0,
      playerCollisionRadius: 17,
      isDocked: true,
      isDestroyed: false,
      worldTime: 5,
      dt: 0.05,
      nextEventId: 50,
    });
    expect(dockRes.nextHostiles[0].aiState).toBe('DISENGAGE');
  });
});
