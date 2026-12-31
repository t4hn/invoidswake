import { describe, expect, it } from 'vitest';
import {
  buildDefencePlatform,
  canBuildDefencePlatform,
  canUpgradeDefencePlatform,
  DEFENCE_PLATFORM_REGEN_DELAY_SECONDS,
  DEFENCE_PLATFORM_TIERS,
  getDefencePlatformPosition,
  getDefencePlatformsInSector,
  getDefencePlatformSlotCount,
  getOrCreateStationVitals,
  isDefencePlatformActive,
  isDefencePlatformDisabled,
  isDefencePlatformOperational,
  isDefencePlatformUpgrading,
  repairDefencePlatform,
  repairStationVitals,
  sanitizeDefencePlatforms,
  sanitizeStationVitals,
  tickDefencePlatforms,
  tickStationVitals,
  upgradeDefencePlatform,
} from '../defence';
import { createUniverseState, updateSimulation } from '../engine';
import { stepStationAndFleet } from '../engine/stationAndFleetTick';
import { stepHostilesSimulation } from '../hostiles';
import {
  canCommissionSystemVessel,
  commissionPlayerSystemVessel,
  getMaxPlayerPatrolVesselsPerSector,
} from '../systemFleet';

function makeRichDockedState(defenceLevel: 0 | 1 | 2 | 3) {
  const state = createUniverseState('DEFENCE-TEST');
  state.ship.isDocked = true;
  state.credits = 50000;
  state.stationDecks.REFINERY = 1;
  state.stationDecks.SHIPYARD = 1;
  state.stationDecks.DEFENCE = defenceLevel;
  state.outpostWarehouse = {
    structural_plating: 100,
    reinforced_alloy: 100,
    conduit_coil: 100,
    flux_cell: 100,
    avionics_core: 100,
    quantum_matrix: 100,
    fused_power_core: 100,
  };
  return state;
}

describe('Defence Deck & Orbital Defence Platforms', () => {
  it('scales platform slots and patrol cap with Defence Deck level (1/2/3)', () => {
    for (const lvl of [0, 1, 2, 3] as const) {
      const state = makeRichDockedState(lvl);
      expect(getDefencePlatformSlotCount(state)).toBe(lvl);
      expect(getMaxPlayerPatrolVesselsPerSector(state)).toBe(lvl);
    }
  });

  it('requires Defence Deck Mk I to build platforms and blocks slots above deck level', () => {
    const locked = makeRichDockedState(0);
    expect(canBuildDefencePlatform(locked, 16, 16, 0).allowed).toBe(false);

    const mk1 = makeRichDockedState(1);
    expect(canBuildDefencePlatform(mk1, 16, 16, 0).allowed).toBe(true);
    expect(canBuildDefencePlatform(mk1, 16, 16, 1).allowed).toBe(false);
  });

  it('builds a timed LVL 1 platform, completes construction, and allows timed LVL 2/3 upgrades', () => {
    const initial = makeRichDockedState(2);
    const built = buildDefencePlatform(initial, 16, 16, 0);
    expect(built.platform).not.toBeNull();
    expect(built.nextState.credits).toBe(
      initial.credits - DEFENCE_PLATFORM_TIERS[1].credits,
    );
    expect(isDefencePlatformOperational(built.platform!)).toBe(false);

    // Cannot upgrade while still constructing
    expect(
      canUpgradeDefencePlatform(built.nextState, built.platform!.id).allowed,
    ).toBe(false);

    // Advance construction to completion
    const completed = tickDefencePlatforms(
      built.nextState.defencePlatforms,
      DEFENCE_PLATFORM_TIERS[1].buildDurationSeconds + 1,
    );
    expect(isDefencePlatformOperational(completed[0])).toBe(true);

    // Queue timed upgrade to LVL 2
    const stateReady = { ...built.nextState, defencePlatforms: completed };
    const up2 = upgradeDefencePlatform(stateReady, completed[0].id);
    expect(up2.platform).not.toBeNull();
    expect(isDefencePlatformUpgrading(up2.platform!)).toBe(true);

    const finished2 = tickDefencePlatforms(
      up2.nextState.defencePlatforms,
      DEFENCE_PLATFORM_TIERS[2].buildDurationSeconds + 1,
    );
    expect(finished2[0].level).toBe(2);
    expect(finished2[0].maxHull).toBe(DEFENCE_PLATFORM_TIERS[2].maxHull);
    expect(isDefencePlatformUpgrading(finished2[0])).toBe(false);
  });

  it('tracks platform slots per sector independently', () => {
    const mk1 = makeRichDockedState(1);
    const s1 = buildDefencePlatform(mk1, 16, 16, 0);
    expect(s1.platform).not.toBeNull();
    const s2 = buildDefencePlatform(s1.nextState, 17, 16, 0);
    expect(s2.platform).not.toBeNull();
    expect(
      getDefencePlatformsInSector(s2.nextState.defencePlatforms, 16, 16),
    ).toHaveLength(1);
    expect(
      getDefencePlatformsInSector(s2.nextState.defencePlatforms, 17, 16),
    ).toHaveLength(1);
  });

  it('caps autonomous PATROL vessels to Defence Deck level separately from Shipyard utility vessels', () => {
    const locked = makeRichDockedState(0);
    expect(canCommissionSystemVessel(locked, 'PATROL', 16, 16).reason).toBe(
      'DEFENCE_DECK_REQUIRED',
    );
    expect(canCommissionSystemVessel(locked, 'MINER', 16, 16).allowed).toBe(
      true,
    );

    const mk1 = makeRichDockedState(1);
    const p1 = commissionPlayerSystemVessel(mk1, 'PATROL', 16, 16);
    expect(p1.vessel).not.toBeNull();
    expect(
      canCommissionSystemVessel(p1.nextState, 'PATROL', 16, 16).reason,
    ).toBe('CAP_REACHED');
    // Utility vessels remain unaffected by patrol cap
    expect(
      canCommissionSystemVessel(p1.nextState, 'MINER', 16, 16).allowed,
    ).toBe(true);
  });

  it('fires ALLY projectiles from operational platforms at nearby hostiles', () => {
    const state = makeRichDockedState(1);
    const built = buildDefencePlatform(state, 16, 16, 0);
    const operational = tickDefencePlatforms(
      built.nextState.defencePlatforms,
      DEFENCE_PLATFORM_TIERS[1].buildDurationSeconds + 1,
    );
    const sector = state.sectors['16,16'];
    const result = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles: [
        {
          id: 'h1',
          archetypeId: 'RAIDER_INTERCEPTOR',
          factionId: 'FRONTIER_RAIDERS',
          name: 'Frontier Raider Interceptor',
          x: 100,
          y: 1200,
          vx: 0,
          vy: 0,
          angle: 0,
          hull: 100,
          maxHull: 100,
          shield: 0,
          maxShield: 0,
          shieldRegenCooldown: 0,
          shieldHitFlash: 0,
          hullHitFlash: 0,
          aiState: 'PATROL',
          alertTimer: 0,
          weaponCooldown: 99,
          anchorX: 100,
          anchorY: 1200,
          orbitRadius: 50,
          orbitDirection: 1,
        },
      ],
      projectiles: [],
      impacts: [],
      particles: [],
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      activeCargoSlots: 12,
      playerX: 0,
      playerY: 1200,
      playerVx: 0,
      playerVy: 0,
      playerCollisionRadius: 18,
      isDocked: true,
      isDestroyed: false,
      defencePlatforms: operational,
      outpostPos: { x: 0, y: 1200 },
      worldTime: 10,
      dt: 1.0,
      nextEventId: 1,
    });
    expect(result.nextProjectiles.some((p) => p.owner === 'ALLY')).toBe(true);
  });

  it('sanitizes saved defence platforms and rejects invalid or duplicate slots', () => {
    const cleaned = sanitizeDefencePlatforms([
      {
        id: 'p1',
        name: 'Aegis-1',
        sectorQ: 16,
        sectorR: 16,
        slotIndex: 0,
        level: 2,
        hull: 99999,
        maxHull: 540,
        shield: 360,
        maxShield: 360,
        orbitAngle: 0,
        buildRemainingSeconds: 0,
        buildTotalSeconds: 180,
      },
      {
        id: 'dup',
        sectorQ: 16,
        sectorR: 16,
        slotIndex: 0,
        level: 1,
      },
      null,
    ]);
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].hull).toBe(540);
    expect(cleaned[0].level).toBe(2);
  });

  it('slowly regenerates platform shield & hull ONLY out of combat and never when disabled', () => {
    const state = makeRichDockedState(1);
    const built = buildDefencePlatform(state, 16, 16, 0);
    const damaged = [
      {
        ...built.nextState.defencePlatforms![0],
        buildRemainingSeconds: 0,
        hull: 100,
        shield: 40,
        shieldRegenCooldown: DEFENCE_PLATFORM_REGEN_DELAY_SECONDS,
      },
    ];

    // While in combat cooldown, no regeneration occurs
    const duringCombat = tickDefencePlatforms(damaged, 3);
    expect(duringCombat[0].hull).toBe(100);
    expect(duringCombat[0].shield).toBe(40);
    expect(duringCombat[0].shieldRegenCooldown).toBeCloseTo(
      DEFENCE_PLATFORM_REGEN_DELAY_SECONDS - 3,
      5,
    );

    // Once cooldown expires, slow regen starts
    const afterCooldown = tickDefencePlatforms(duringCombat, 10);
    expect(afterCooldown[0].shield).toBeGreaterThan(40);
    expect(afterCooldown[0].hull).toBeGreaterThan(100);

    // Disabled platforms do NOT self-regenerate
    const disabled = [{ ...damaged[0], hull: 0, shield: 0, shieldRegenCooldown: 0 }];
    const tickedDisabled = tickDefencePlatforms(disabled, 30);
    expect(tickedDisabled[0].hull).toBe(0);
    expect(tickedDisabled[0].shield).toBe(0);
    expect(isDefencePlatformDisabled(tickedDisabled[0])).toBe(true);
    expect(isDefencePlatformActive(tickedDisabled[0])).toBe(false);
  });

  it('disables a platform on lethal hostile hit, blocks firing, and allows repair', () => {
    const state = makeRichDockedState(1);
    const built = buildDefencePlatform(state, 16, 16, 0);
    const operational = tickDefencePlatforms(
      built.nextState.defencePlatforms,
      DEFENCE_PLATFORM_TIERS[1].buildDurationSeconds + 1,
    );
    const outpostPos = { x: 0, y: 1200 };
    const pPos = getDefencePlatformPosition(operational[0], outpostPos, 10);
    const sector = state.sectors['16,16'];

    const hitRes = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles: [],
      projectiles: [
        {
          id: 99,
          owner: 'HOSTILE',
          weaponKind: 'PULSE_LASER',
          x: pPos.x,
          y: pPos.y,
          vx: 0,
          vy: 0,
          angle: 0,
          damage: 9999,
          shieldMultiplier: 1,
          hullMultiplier: 1,
          age: 0,
          maxAge: 1,
          accentColor: '#EF4444',
          coreColor: '#FFFFFF',
          boltLength: 14,
          boltWidth: 2,
        },
      ],
      impacts: [],
      particles: [],
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      activeCargoSlots: 12,
      playerX: 0,
      playerY: 1200,
      playerVx: 0,
      playerVy: 0,
      playerCollisionRadius: 18,
      isDocked: true,
      isDestroyed: false,
      defencePlatforms: operational,
      outpostPos,
      worldTime: 10,
      dt: 0.016,
      nextEventId: 100,
    });

    const disabledPlat = hitRes.nextDefencePlatforms![0];
    expect(disabledPlat.hull).toBe(0);
    expect(isDefencePlatformDisabled(disabledPlat)).toBe(true);

    const repairRes = repairDefencePlatform(
      { ...built.nextState, defencePlatforms: hitRes.nextDefencePlatforms },
      disabledPlat.id,
    );
    expect(repairRes.platform).not.toBeNull();
    expect(repairRes.platform!.hull).toBe(disabledPlat.maxHull);
    expect(repairRes.platform!.shield).toBe(disabledPlat.maxShield);
  });

  it('damages station vitals into Critical Lockdown, pauses home production, and repairs', () => {
    const state = makeRichDockedState(1);
    const outpostPos = { x: 0, y: 1200 };
    const initialVitals = getOrCreateStationVitals(state, 16, 16);
    const sector = state.sectors['16,16'];

    const hitRes = stepHostilesSimulation({
      globalSeed: state.globalSeed,
      sector,
      hostiles: [],
      projectiles: [
        {
          id: 1,
          owner: 'HOSTILE',
          weaponKind: 'PULSE_LASER',
          x: outpostPos.x,
          y: outpostPos.y,
          vx: 0,
          vy: 0,
          angle: 0,
          damage: initialVitals.maxShield + initialVitals.maxHull + 50,
          shieldMultiplier: 1,
          hullMultiplier: 1,
          age: 0,
          maxAge: 1,
          accentColor: '#EF4444',
          coreColor: '#FFFFFF',
          boltLength: 16,
          boltWidth: 3,
        },
      ],
      impacts: [],
      particles: [],
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      activeCargoSlots: 12,
      playerX: 0,
      playerY: 1200,
      playerVx: 0,
      playerVy: 0,
      playerCollisionRadius: 18,
      isDocked: true,
      isDestroyed: false,
      defencePlatforms: [],
      outpostPos,
      stationVitals: initialVitals,
      worldTime: 10,
      dt: 0.016,
      nextEventId: 10,
    });

    expect(hitRes.nextStationVitals?.isCritical).toBe(true);
    expect(hitRes.nextStationVitals?.hull).toBe(0);

    // Home production timers pause while station is critical
    const stateWithJob = {
      ...state,
      stationBuildJobs: [
        {
          id: 'job-1',
          deckId: 'OBSERVATORY' as const,
          targetLevel: 1 as const,
          totalDurationSeconds: 120,
          elapsedSeconds: 10,
          creditsSpent: 650,
          materialsSpent: [],
        },
      ],
      stationVitals: { '16,16': hitRes.nextStationVitals! },
    };
    const ticked = stepStationAndFleet({
      state: stateWithJob,
      dt: 20,
      worldTime: 30,
      didWarp: false,
      currentGridX: 16,
      currentGridY: 16,
      x: 0,
      y: 1200,
      isDocked: true,
      currentBeamSector: sector,
      sectors: state.sectors,
      hangarShips: state.hangarShips,
      credits: state.credits,
      eventCounter: 1,
      hull: 100,
      maxHull: 100,
      hullChanged: false,
      refinerySpeedMilestoneMultiplier: 1,
      stationVitals: stateWithJob.stationVitals,
    });
    expect(ticked.stationBuildJobs[0].elapsedSeconds).toBe(10);

    // Out-of-combat shield regen does not revive a critical station
    const regenCritical = tickStationVitals(stateWithJob.stationVitals, 60);
    expect(regenCritical['16,16'].shield).toBe(0);

    // Repair restores station hull, shield, and clears lockdown
    const repaired = repairStationVitals(stateWithJob, 16, 16);
    expect(repaired.vitals?.isCritical).toBe(false);
    expect(repaired.vitals?.hull).toBe(initialVitals.maxHull);

    // Sanitizer handles stationVitals cleanly
    const cleanedVitals = sanitizeStationVitals({
      '16,16': { hull: -5, maxHull: 2000, shield: 9999, maxShield: 1000 },
    });
    expect(cleanedVitals['16,16'].hull).toBe(0);
    expect(cleanedVitals['16,16'].shield).toBe(1000);
    expect(cleanedVitals['16,16'].isCritical).toBe(true);
  });

  it('persists stationVitals regeneration across updateSimulation ticks', () => {
    const base = makeRichDockedState(1);
    const initialVitals = getOrCreateStationVitals(base, 16, 16);
    const damagedVitals = {
      ...initialVitals,
      shield: Math.max(0, initialVitals.maxShield - 200),
      lastDamagedAt: -100,
    };
    const state = {
      ...base,
      worldTime: 100,
      stationVitals: { '16,16': damagedVitals },
    };

    const stepped = updateSimulation(state, 1, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: false,
    });

    expect(stepped.stationVitals?.['16,16'].shield).toBeGreaterThan(
      damagedVitals.shield,
    );
  });
});
