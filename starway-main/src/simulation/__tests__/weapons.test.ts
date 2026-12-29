import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  getCurrentSector,
  updateSimulation,
} from '../engine';
import { getAsteroidTransform } from '../orbitalMath';
import { getShipSpec, SHIP_HULL_ORDER } from '../ships';
import { generateSector } from '../worldGen';
import {
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  serializeSaveData,
} from '../storage';
import {
  applyUpgradesToShipSpec,
  installShipUpgrade,
  SHIP_UPGRADE_ORDER,
} from '../upgrades';
import { getCargoItemCount } from '../fuel';
import {
  getRefineryRecipeById,
  queueRefineryJob,
  tickRefineryJobs,
} from '../refinery';
import {
  createIdleWeaponRuntimeState,
  getWeaponSustainedDps,
  OVERCHARGE_DAMAGE_MULTIPLIER,
  OVERCHARGE_HEAT_MULTIPLIER,
  stepShipWeapons,
  toggleWeaponAmmoMode,
  WEAPON_AMMO_ITEM_ID,
  WEAPON_OVERHEAT_RECOVERY_THRESHOLD,
} from '../weapons';

describe('Ship Weapons Loop & Weapons Capacitor Upgrades', () => {
  it('outfits every playable hull with a distinct baseline weapon spec and valid hardpoints', () => {
    for (const hull of SHIP_HULL_ORDER) {
      const spec = getShipSpec(hull);
      expect(spec.weapon).toBeDefined();
      expect(spec.weapon.hardpoints.length).toBeGreaterThanOrEqual(2);
      expect(spec.weapon.damagePerShot).toBeGreaterThan(0);
      expect(spec.weapon.fireRatePerSec).toBeGreaterThan(0);
      expect(getWeaponSustainedDps(spec.weapon)).toBeGreaterThan(0);
    }

    // Starter & lower-level ships use forward-facing fixed mounts; haulers use defensive turrets
    expect(getShipSpec('HELIOS_SURVEYOR').weapon.mountMode).toBe('FORWARD_FIXED');
    expect(getShipSpec('VANGUARD_DART').weapon.mountMode).toBe('FORWARD_FIXED');
    expect(getShipSpec('ATLAS_FREIGHTER').weapon.mountMode).toBe('TURRET');
    expect(getShipSpec('TITAN_HAULER').weapon.mountMode).toBe('TURRET');
    expect(getShipSpec('MERIDIAN_CORVETTE').weapon.mountMode).toBe('FORWARD_GIMBAL');
  });

  it('spawns bolts from hardpoints while firing, blocks while docked, and resolves thermal overheat + cooling', () => {
    let state = createUniverseState('WEAPONS-TEST-01');
    // Position in clear open space away from spawn planet/belts
    state = {
      ...state,
      ship: { ...state.ship, x: 5200, y: 5200, angle: 0 },
    };
    const baseSpec = getShipSpec('HELIOS_SURVEYOR');

    // Undocked fire triggers a volley from all hardpoints
    state = updateSimulation(state, 0.05, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: true,
    });

    expect(state.weaponFireCounter).toBe(1);
    expect(state.weaponProjectiles?.length).toBe(
      baseSpec.weapon.hardpoints.length,
    );
    expect(state.ship.weapons?.firing).toBe(true);
    expect(state.ship.weapons?.heat).toBeGreaterThan(0);
    expect(state.ship.weapons?.muzzleFlash).toBeGreaterThan(0.5);

    // Sustained fire pushes heat to overheat lockout
    let overheatedSeen = false;
    for (let i = 0; i < 160; i++) {
      state = updateSimulation(state, 0.05, {
        moveX: 0,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
        weaponFireHeld: true,
      });
      if (state.ship.weapons?.overheated) {
        overheatedSeen = true;
        break;
      }
    }
    expect(overheatedSeen).toBe(true);
    expect(state.weaponOverheatCounter).toBeGreaterThanOrEqual(1);

    const firesAtOverheat = state.weaponFireCounter ?? 0;
    // Holding fire while overheated does not fire again until cooled below threshold
    state = updateSimulation(state, 0.1, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: true,
    });
    expect(state.weaponFireCounter).toBe(firesAtOverheat);

    // Release trigger and cool down past threshold
    for (let i = 0; i < 60; i++) {
      state = updateSimulation(state, 0.05, {
        moveX: 0,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
        weaponFireHeld: false,
      });
    }
    expect(state.ship.weapons?.overheated).toBe(false);
    expect(state.ship.weapons?.heat ?? 1).toBeLessThanOrEqual(
      WEAPON_OVERHEAT_RECOVERY_THRESHOLD,
    );

    // Docked ship cannot fire
    const dockedState = {
      ...state,
      ship: { ...state.ship, isDocked: true },
    };
    const afterDockedFire = updateSimulation(dockedState, 0.05, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: true,
    });
    expect(afterDockedFire.weaponFireCounter).toBe(dockedState.weaponFireCounter);
  });

  it('detonates projectiles against physical asteroids and spawns impact effects', () => {
    const state = createUniverseState('WEAPONS-IMPACT-01');
    let sector = getCurrentSector(state);
    let firstAst = sector.asteroidBelts
      .flatMap((b) => b.asteroids)
      .find((a) => a.radius >= 8);
    for (let dx = -3; dx <= 3 && !firstAst; dx++) {
      for (let dy = -3; dy <= 3 && !firstAst; dy++) {
        if (dx === 0 && dy === 0) continue;
        const candidate = generateSector(
          state.globalSeed,
          state.currentGridX + dx,
          state.currentGridY + dy,
          state.galaxyConfig,
        );
        const found = candidate.asteroidBelts
          .flatMap((b) => b.asteroids)
          .find((a) => a.radius >= 8);
        if (found) {
          sector = candidate;
          firstAst = found;
        }
      }
    }
    expect(firstAst).toBeDefined();

    const astPos = getAsteroidTransform(firstAst!, state.worldTime);
    const shipX = astPos.x - 120;
    const shipY = astPos.y;
    const spec = getShipSpec('HELIOS_SURVEYOR');

    let runtime = createIdleWeaponRuntimeState();
    let projectiles = state.weaponProjectiles ?? [];
    let impacts = state.weaponImpacts ?? [];
    let totalImpacts = 0;
    let peakActiveImpacts = 0;
    let eventId = 1;

    for (let step = 0; step < 20; step++) {
      const res = stepShipWeapons({
        weaponSpec: spec.weapon,
        runtime,
        projectiles,
        impacts,
        sector,
        worldTime: state.worldTime,
        shipX,
        shipY,
        shipVx: 0,
        shipVy: 0,
        shipAngle: 0, // Aiming +X directly at the asteroid
        isDocked: false,
        isDestroyed: false,
        fireHeld: step === 0,
        dt: 0.02,
        nextEventId: eventId,
      });
      runtime = res.nextRuntime;
      projectiles = res.nextProjectiles;
      impacts = res.nextImpacts;
      totalImpacts += res.impactCount;
      peakActiveImpacts = Math.max(peakActiveImpacts, impacts.length);
      eventId = res.nextEventId;
    }

    expect(totalImpacts).toBeGreaterThanOrEqual(1);
    expect(peakActiveImpacts).toBeGreaterThanOrEqual(1);
  });

  it('scales weapon DPS, fire rate, and thermal cooling via WEAPONS_ARRAY Mk I–III upgrades and persists across save/load', () => {
    expect(SHIP_UPGRADE_ORDER).toContain('WEAPONS_ARRAY');
    const baseSpec = getShipSpec('HELIOS_SURVEYOR');
    const mk3Spec = applyUpgradesToShipSpec(baseSpec, { WEAPONS_ARRAY: 3 });

    expect(mk3Spec.weapon.damagePerShot).toBeGreaterThan(
      baseSpec.weapon.damagePerShot,
    );
    expect(mk3Spec.weapon.fireRatePerSec).toBeGreaterThan(
      baseSpec.weapon.fireRatePerSec,
    );
    expect(mk3Spec.weapon.coolRatePerSec).toBeGreaterThan(
      baseSpec.weapon.coolRatePerSec,
    );
    expect(mk3Spec.weapon.heatPerShot).toBeLessThan(baseSpec.weapon.heatPerShot);
    expect(getWeaponSustainedDps(mk3Spec.weapon)).toBeGreaterThan(
      getWeaponSustainedDps(baseSpec.weapon) * 2,
    );

    // Install Mk I while docked and verify save/load round-trip
    let state = createUniverseState('WEAPONS-UPGRADE-01');
    state = {
      ...state,
      ship: { ...state.ship, isDocked: true },
      outpostWarehouse: {
        ...state.outpostWarehouse,
        conduit_coil: 10,
        structural_plating: 10,
      },
    };
    const installRes = installShipUpgrade(
      state,
      state.activeShipId,
      'WEAPONS_ARRAY',
    );
    expect(installRes.installed).toBe(true);
    expect(installRes.newTier).toBe(1);

    const saved = serializeSaveData(
      installRes.nextState,
      DEFAULT_SAVED_OPTIONS,
    );
    const hydrated = hydrateSaveData(saved);
    const activeShip = hydrated.state.hangarShips.find(
      (s) => s.id === hydrated.state.activeShipId,
    );
    expect(activeShip?.upgrades?.WEAPONS_ARRAY).toBe(1);
  });

  it('crafts Overcharge Rounds at the refinery from mined ores and fires boosted bolts that auto-revert when empty', () => {
    // 1. Craft Overcharge Rounds at the refinery from mined ores
    const recipe = getRefineryRecipeById('refine-overcharge-rounds');
    expect(recipe).not.toBeNull();
    expect(recipe?.outputItemId).toBe(WEAPON_AMMO_ITEM_ID);
    expect(recipe?.outputQuantity).toBe(25);

    let state = createUniverseState('WEAPONS-AMMO-01');
    state = {
      ...state,
      stationDecks: { ...state.stationDecks, REFINERY: 1 },
      ship: { ...state.ship, isDocked: true },
      outpostWarehouse: {
        ...state.outpostWarehouse,
        iron_ore: 6,
        copper_ore: 4,
      },
    };
    const queued = queueRefineryJob(state, 'refine-overcharge-rounds', 1);
    expect(queued.queued).toBe(true);
    const ticked = tickRefineryJobs(
      queued.nextState.refineryJobs,
      queued.nextState.outpostWarehouse,
      recipe!.processDurationSeconds + 1,
    );
    expect(ticked.nextWarehouse[WEAPON_AMMO_ITEM_ID]).toBe(25);

    // 2. Toggle fails cleanly when cargo has 0 rounds
    const emptyToggle = toggleWeaponAmmoMode(createIdleWeaponRuntimeState(), 0);
    expect(emptyToggle.changed).toBe(false);
    expect(emptyToggle.reason).toBe('NO_AMMO');
    expect(emptyToggle.nextMode).toBe('STANDARD');

    // 3. Load 2 rounds into active ship cargo, arm Overcharge, and fire
    const loadedToggle = toggleWeaponAmmoMode(createIdleWeaponRuntimeState(), 2);
    expect(loadedToggle.changed).toBe(true);
    expect(loadedToggle.nextMode).toBe('OVERCHARGE');

    const baseSpec = getShipSpec('HELIOS_SURVEYOR');
    let combatState = createUniverseState('WEAPONS-AMMO-COMBAT-01');
    combatState = {
      ...combatState,
      ship: {
        ...combatState.ship,
        isDocked: false,
        x: 5200,
        y: 5200,
        angle: 0,
        weapons: loadedToggle.nextRuntime,
      },
      hangarShips: combatState.hangarShips.map((ship) =>
        ship.id === combatState.activeShipId
          ? { ...ship, cargo: [{ itemId: WEAPON_AMMO_ITEM_ID, quantity: 2 }] }
          : ship,
      ),
    };

    // First Overcharge volley consumes 1 round, deals +40% damage, and builds -35% heat
    combatState = updateSimulation(combatState, 0.05, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: true,
    });
    expect(combatState.weaponFireCounter).toBe(1);
    expect(combatState.weaponProjectiles?.[0]?.damage).toBe(
      Math.round(baseSpec.weapon.damagePerShot * OVERCHARGE_DAMAGE_MULTIPLIER),
    );
    expect(combatState.weaponProjectiles?.[0]?.isOvercharged).toBe(true);
    expect(combatState.ship.weapons?.heat).toBeCloseTo(
      baseSpec.weapon.heatPerShot * OVERCHARGE_HEAT_MULTIPLIER,
      4,
    );
    expect(combatState.ship.weapons?.ammoMode).toBe('OVERCHARGE');
    const activeAfterShot1 = combatState.hangarShips.find(
      (s) => s.id === combatState.activeShipId,
    )!;
    expect(getCargoItemCount(activeAfterShot1.cargo, WEAPON_AMMO_ITEM_ID)).toBe(1);

    // Wait out cooldown and fire the final round -> auto-reverts to unlimited STANDARD mode
    for (let i = 0; i < 10; i++) {
      combatState = updateSimulation(combatState, 0.05, {
        moveX: 0,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
        weaponFireHeld: false,
      });
    }
    combatState = updateSimulation(combatState, 0.05, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: true,
    });
    const activeAfterShot2 = combatState.hangarShips.find(
      (s) => s.id === combatState.activeShipId,
    )!;
    expect(getCargoItemCount(activeAfterShot2.cargo, WEAPON_AMMO_ITEM_ID)).toBe(0);
    expect(combatState.ship.weapons?.ammoMode).toBe('STANDARD');

    // Subsequent shot fires seamlessly in unlimited STANDARD mode
    for (let i = 0; i < 10; i++) {
      combatState = updateSimulation(combatState, 0.05, {
        moveX: 0,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
        weaponFireHeld: false,
      });
    }
    combatState = updateSimulation(combatState, 0.05, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: true,
    });
    const latestProjectile =
      combatState.weaponProjectiles?.[combatState.weaponProjectiles.length - 1];
    expect(latestProjectile?.damage).toBe(baseSpec.weapon.damagePerShot);
    expect(latestProjectile?.isOvercharged).toBeUndefined();
  });
});
