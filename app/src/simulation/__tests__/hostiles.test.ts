import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  createSectorHostiles,
  getHostileColorVariant,
  getHostileSpec,
  isSectorEligibleForRaiders,
  pickFaunaColorVariant,
  stepHostilesSimulation,
} from '../hostiles';
import { START_GRID_X, START_GRID_Y } from '../orbitalMath';
import { SeededRng } from '../prng';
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
        outpostName: 'Test Outpost',
        planetIndex: 0,
        claimedAt: 0,
        specialization: 'STANDARD' as const,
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

  it('spawns aggressive VOID_FAUNA only in eligible unclaimed sectors and runs distinct attack behaviors', () => {
    const state = createUniverseState('HOSTILES-FAUNA-01');
    const sector = getCurrentSector(state);

    // 1. Verify VOID_FAUNA spawn in eligible outer frontier sectors and never inside NPC territory
    let faunaCount = 0;
    for (let dq = -5; dq <= 5; dq++) {
      for (let dr = -5; dr <= 5; dr++) {
        const sec = generateSector(
          state.globalSeed,
          START_GRID_X + dq,
          START_GRID_Y + dr,
          state.galaxyConfig,
        );
        const eligible = isSectorEligibleForRaiders({
          sector: sec,
          npcFactions: state.npcFactions,
          homeBase: state.homeBase,
          claimedTerritories: state.claimedTerritories,
        });
        const spawned = createSectorHostiles({
          globalSeed: state.globalSeed,
          sector: sec,
          npcFactions: state.npcFactions,
          homeBase: state.homeBase,
          claimedTerritories: state.claimedTerritories,
        });
        const fauna = spawned.filter((h) => h.factionId === 'VOID_FAUNA');
        if (!eligible) {
          expect(fauna).toHaveLength(0);
        } else {
          faunaCount += fauna.length;
        }
      }
    }
    expect(faunaCount).toBeGreaterThan(0);

    // 2. Rift Stalker performs a high-speed lunge dash and deals direct bite damage
    const stalkerSpec = getHostileSpec('RIFT_STALKER');
    let stalker: HostileShip[] = [
      {
        id: 'test-stalker-1',
        archetypeId: 'RIFT_STALKER',
        factionId: 'VOID_FAUNA',
        name: stalkerSpec.name,
        x: 5260,
        y: 5000,
        vx: 0,
        vy: 0,
        angle: Math.PI,
        hull: stalkerSpec.maxHull,
        maxHull: stalkerSpec.maxHull,
        shield: stalkerSpec.maxShield,
        maxShield: stalkerSpec.maxShield,
        shieldRegenCooldown: 0,
        shieldHitFlash: 0,
        hullHitFlash: 0,
        aiState: 'ENGAGE',
        alertTimer: 0,
        weaponCooldown: 5,
        lungeTimer: 0,
        lungeCooldown: 0,
        hitCooldown: 0,
        anchorX: 5260,
        anchorY: 5000,
        orbitRadius: 200,
        orbitDirection: 1,
      },
    ];
    let sawLunge = false;
    let biteHits = 0;
    let eventId = 100;
    for (let i = 0; i < 30; i++) {
      const res = stepHostilesSimulation({
        globalSeed: state.globalSeed,
        sector,
        hostiles: stalker,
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
        worldTime: 10 + i * 0.05,
        dt: 0.05,
        nextEventId: eventId,
      });
      stalker = res.nextHostiles;
      eventId = res.nextEventId;
      if ((stalker[0]?.lungeTimer ?? 0) > 0) sawLunge = true;
      biteHits += res.playerHits.length;
    }
    expect(sawLunge).toBe(true);
    expect(biteHits).toBeGreaterThan(0);

    // 3. Ore Leech fires a 3-barb scatter fan
    const leechSpec = getHostileSpec('CRAG_LEECH');
    const leechRes = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles: [
        {
          id: 'test-leech-1',
          archetypeId: 'CRAG_LEECH',
          factionId: 'VOID_FAUNA',
          name: leechSpec.name,
          x: 5260,
          y: 5000,
          vx: 0,
          vy: 0,
          angle: Math.PI,
          hull: leechSpec.maxHull,
          maxHull: leechSpec.maxHull,
          shield: leechSpec.maxShield,
          maxShield: leechSpec.maxShield,
          shieldRegenCooldown: 0,
          shieldHitFlash: 0,
          hullHitFlash: 0,
          aiState: 'ENGAGE',
          alertTimer: 0,
          weaponCooldown: 0,
          lungeTimer: 0,
          lungeCooldown: 5,
          anchorX: 5260,
          anchorY: 5000,
          orbitRadius: 180,
          orbitDirection: 1,
        },
      ],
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
      worldTime: 20,
      dt: 0.05,
      nextEventId: 200,
    });
    expect(leechRes.nextProjectiles.filter((p) => p.owner === 'HOSTILE')).toHaveLength(3);

    // 4. Spore Medusa charges and unleashes an AoE bio-electric pulse hitting nearby player
    const medusaSpec = getHostileSpec('SPORE_MEDUSA');
    let medusa: HostileShip[] = [
      {
        id: 'test-medusa-1',
        archetypeId: 'SPORE_MEDUSA',
        factionId: 'VOID_FAUNA',
        name: medusaSpec.name,
        x: 5200,
        y: 5000,
        vx: 0,
        vy: 0,
        angle: Math.PI,
        hull: medusaSpec.maxHull,
        maxHull: medusaSpec.maxHull,
        shield: medusaSpec.maxShield,
        maxShield: medusaSpec.maxShield,
        shieldRegenCooldown: 0,
        shieldHitFlash: 0,
        hullHitFlash: 0,
        aiState: 'ENGAGE',
        alertTimer: 0,
        weaponCooldown: 5,
        pulseCooldown: 0,
        pulseCharge: 0,
        anchorX: 5200,
        anchorY: 5000,
        orbitRadius: 200,
        orbitDirection: 1,
      },
    ];
    let pulseHits = 0;
    for (let i = 0; i < 25; i++) {
      const res = stepHostilesSimulation({
        globalSeed: state.globalSeed,
        sector,
        hostiles: medusa,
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
        worldTime: 30 + i * 0.05,
        dt: 0.05,
        nextEventId: 300 + i,
      });
      medusa = res.nextHostiles;
      pulseHits += res.playerHits.length;
    }
    expect(pulseHits).toBeGreaterThan(0);
  });

  it('assigns weighted colour variants to VOID_FAUNA and applies bounty multipliers on kill', () => {
    const rng = new SeededRng(424242);
    const counts = { COMMON: 0, UNCOMMON: 0, RARE: 0, APEX: 0 };
    for (let i = 0; i < 2000; i++) {
      const v = pickFaunaColorVariant('RIFT_STALKER', rng);
      expect(v).not.toBeNull();
      counts[v!.rarity] += 1;
    }
    expect(counts.COMMON).toBeGreaterThan(counts.UNCOMMON);
    expect(counts.UNCOMMON).toBeGreaterThan(counts.RARE);
    expect(counts.RARE).toBeGreaterThan(counts.APEX);
    expect(counts.APEX).toBeGreaterThan(0);

    // Verify APEX variant pays 2.5x bounty and reports its variant display name
    const state = createUniverseState('HOSTILES-VARIANT-01');
    const sector = getCurrentSector(state);
    const spec = getHostileSpec('RIFT_STALKER');
    const apex = getHostileColorVariant('RIFT_STALKER', 'RIFT_SPECTRAL')!;
    const res = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles: [
        {
          id: 'test-apex-1',
          archetypeId: 'RIFT_STALKER',
          factionId: 'VOID_FAUNA',
          name: `${apex.label} ${spec.name}`,
          colorVariantId: apex.id,
          x: 5100,
          y: 5000,
          vx: 0,
          vy: 0,
          angle: 0,
          hull: 1,
          maxHull: spec.maxHull,
          shield: 0,
          maxShield: spec.maxShield,
          shieldRegenCooldown: 0,
          shieldHitFlash: 0,
          hullHitFlash: 0,
          aiState: 'ENGAGE',
          alertTimer: 0,
          weaponCooldown: 5,
          anchorX: 5100,
          anchorY: 5000,
          orbitRadius: 150,
          orbitDirection: 1,
        },
      ],
      projectiles: [
        {
          id: 99,
          owner: 'PLAYER',
          weaponKind: 'PULSE_LASER',
          x: 5100,
          y: 5000,
          vx: 0,
          vy: 0,
          angle: 0,
          damage: 10,
          shieldMultiplier: 1,
          hullMultiplier: 1,
          age: 0,
          maxAge: 1,
          accentColor: '#38BDF8',
          coreColor: '#FFFFFF',
          boltLength: 14,
          boltWidth: 2,
        },
      ],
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
      worldTime: 10,
      dt: 0.05,
      nextEventId: 500,
    });
    expect(res.destroyedCount).toBe(1);
    expect(res.creditsEarned).toBe(Math.round(spec.bountyCredits * apex.bountyMultiplier));
    expect(res.lastDestroyedEvent?.name).toBe(`Spectral Rift Stalker`);
    expect(res.lastDestroyedEvent?.colorVariantId).toBe(apex.id);
    expect(res.lastDestroyedEvent?.variantRarity).toBe('APEX');

    // Verify rarity-scaled damage (APEX Spore Medusa AoE pulse = 1.85x base)
    const medusaSpec = getHostileSpec('SPORE_MEDUSA');
    const medusaApex = getHostileColorVariant('SPORE_MEDUSA', 'MEDUSA_SOLARIS')!;
    let medusa: HostileShip[] = [
      {
        id: 'test-medusa-apex',
        archetypeId: 'SPORE_MEDUSA',
        factionId: 'VOID_FAUNA',
        name: `${medusaApex.label} ${medusaSpec.name}`,
        colorVariantId: medusaApex.id,
        x: 5200,
        y: 5000,
        vx: 0,
        vy: 0,
        angle: Math.PI,
        hull: medusaSpec.maxHull,
        maxHull: medusaSpec.maxHull,
        shield: medusaSpec.maxShield,
        maxShield: medusaSpec.maxShield,
        shieldRegenCooldown: 0,
        shieldHitFlash: 0,
        hullHitFlash: 0,
        aiState: 'ENGAGE',
        alertTimer: 0,
        weaponCooldown: 5,
        pulseCooldown: 0,
        pulseCharge: 0,
        anchorX: 5200,
        anchorY: 5000,
        orbitRadius: 200,
        orbitDirection: 1,
      },
    ];
    let apexPulseDamage = 0;
    for (let i = 0; i < 25; i++) {
      const mRes = stepHostilesSimulation({
        globalSeed: state.globalSeed,
        sector,
        hostiles: medusa,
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
        worldTime: 40 + i * 0.05,
        dt: 0.05,
        nextEventId: 600 + i,
      });
      medusa = mRes.nextHostiles;
      if (mRes.playerHits.length > 0) {
        apexPulseDamage = mRes.playerHits[0].damage;
        break;
      }
    }
    expect(apexPulseDamage).toBe(Math.round((medusaSpec.pulseDamage ?? 28) * medusaApex.damageMultiplier));
  });
});
