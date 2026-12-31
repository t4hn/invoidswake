import { describe, expect, it } from 'vitest';
import { createUniverseState, updateSimulation } from '../engine';
import {
  applyShipDamage,
  calculateHullRepairCost,
  canAffordHullRepair,
  computeAsteroidImpactDamage,
  repairHangarShip,
  respawnShipAtHomeBase,
  SHIP_RESPAWN_DELAY_SECONDS,
  triggerShipDestruction,
} from '../health';
import { getActiveOwnedShip, getShipSpec, SHIP_HULL_CATALOG } from '../ships';
import { DEFAULT_SAVED_OPTIONS, exportSaveJson, importSaveJson } from '../storage';

describe('ship health, hazards, respawn, and paid repairs', () => {
  it('places a starter Home Base at spawn and configures Valkyrie Heavy Cruiser as Admin/OP', () => {
    const state = createUniverseState('HELIOS-265X');
    expect(state.homeBase).not.toBeNull();
    expect(state.homeBase?.q).toBe(state.currentGridX);
    expect(state.homeBase?.r).toBe(state.currentGridY);

    const activeSpec = getShipSpec(
      getActiveOwnedShip(state.hangarShips, state.activeShipId).hullType,
    );
    expect(state.ship.hull).toBe(activeSpec.maxHull);
    expect(state.ship.shield).toBe(activeSpec.maxShield);

    const valkyrie = SHIP_HULL_CATALOG.HEAVY_CRUISER;
    expect(valkyrie.isAdminTestShip).toBe(true);
    expect(valkyrie.maxHull).toBe(2500);
    expect(valkyrie.maxShield).toBe(2500);
    expect(valkyrie.cargoSlots).toBeGreaterThanOrEqual(24);
  });

  it('routes damage to shields first, overflows to hull, and handles EM shield shredding', () => {
    // Pure shield hit
    const hit1 = applyShipDamage(160, 100, 4.0, 40);
    expect(hit1.shield).toBe(60);
    expect(hit1.hull).toBe(160);
    expect(hit1.shieldDepleted).toBe(false);
    expect(hit1.shieldRegenCooldown).toBe(4.0);

    // Overflow hit breaking shields into hull
    const hit2 = applyShipDamage(160, 30, 4.0, 50);
    expect(hit2.shield).toBe(0);
    expect(hit2.hull).toBeCloseTo(140, 4);
    expect(hit2.shieldDepleted).toBe(true);
    expect(hit2.destroyed).toBe(false);

    // EM storm shreds shields faster (1.75x) with minimal hull bleed (0.16x)
    const emHit = applyShipDamage(160, 100, 4.0, 40, {
      shieldMultiplier: 1.75,
      hullMultiplier: 0.16,
    });
    expect(emHit.shield).toBeCloseTo(30, 4);
    expect(emHit.hull).toBe(160);
  });

  it('scales asteroid impact damage so all impacts hurt and fast impacts hurt more', () => {
    const gentle = computeAsteroidImpactDamage(0);
    const medium = computeAsteroidImpactDamage(400);
    const cruise = computeAsteroidImpactDamage(1600);
    expect(gentle).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(gentle);
    expect(cruise).toBeGreaterThan(medium);
  });

  it('destroys the ship, wipes onboard cargo while preserving warehouse, and respawns docked at Home Base', () => {
    const base = createUniverseState('HELIOS-265X');
    const activeOwned = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    const loaded = {
      ...base,
      currentGridX: 17,
      currentGridY: 16,
      outpostWarehouse: { iron_ore: 90, quantum_crystal: 4 },
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeOwned.id
          ? {
              ...s,
              cargo: [
                { itemId: 'iron_ore', quantity: 25 },
                { itemId: 'titanium_ore', quantity: 10 },
              ],
            }
          : s,
      ),
    };

    const destroyed = triggerShipDestruction(loaded, 'SOLAR_CORONA');
    expect(destroyed.ship.isDestroyed).toBe(true);
    expect(destroyed.ship.hull).toBe(0);
    expect(destroyed.ship.respawnTimer).toBe(SHIP_RESPAWN_DELAY_SECONDS);
    expect(destroyed.lastShipDeathEvent?.lostCargoUnits).toBe(35);
    expect(destroyed.lastShipDeathEvent?.cause).toBe('SOLAR_CORONA');

    // Advance simulation past the respawn delay
    let cur = destroyed;
    const idleInput = {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
    };
    for (let i = 0; i < 45; i++) {
      cur = updateSimulation(cur, 0.05, idleInput);
    }

    expect(cur.ship.isDestroyed).toBe(false);
    expect(cur.ship.isDocked).toBe(true);
    expect(cur.currentGridX).toBe(base.homeBase?.q);
    expect(cur.currentGridY).toBe(base.homeBase?.r);
    expect(cur.ship.hull).toBe(cur.ship.maxHull);
    expect(cur.ship.shield).toBe(cur.ship.maxShield);

    const recoveredShip = getActiveOwnedShip(cur.hangarShips, cur.activeShipId);
    expect(recoveredShip.cargo).toEqual([]);
    // Warehouse must stay untouched
    expect(cur.outpostWarehouse).toEqual({ iron_ore: 90, quantum_crystal: 4 });
  });

  it('charges balanced resources from warehouse + ship cargo to repair hull while docked', () => {
    const base = respawnShipAtHomeBase(createUniverseState('HELIOS-265X'));
    const activeOwned = getActiveOwnedShip(base.hangarShips, base.activeShipId);
    const spec = getShipSpec(activeOwned.hullType);

    // Damage the ship to 40% hull
    const damagedHull = Math.floor(spec.maxHull * 0.4);
    const damagedState = {
      ...base,
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeOwned.id ? { ...s, currentHull: damagedHull } : s,
      ),
      ship: {
        ...base.ship,
        hull: damagedHull,
      },
    };

    const quote = calculateHullRepairCost(
      getActiveOwnedShip(damagedState.hangarShips, damagedState.activeShipId),
    );
    expect(quote.missingHull).toBeGreaterThan(0);
    expect(quote.costs.length).toBeGreaterThanOrEqual(2);
    expect(canAffordHullRepair(damagedState, activeOwned.id)).toBe(false);

    // Provide resources split across warehouse and onboard cargo
    const fundedState = {
      ...damagedState,
      outpostWarehouse: {
        iron_ore: 5,
        aluminium_ore: 10,
        copper_ore: 10,
      },
      hangarShips: damagedState.hangarShips.map((s) =>
        s.id === activeOwned.id
          ? { ...s, cargo: [{ itemId: 'iron_ore', quantity: 20 }] }
          : s,
      ),
    };

    expect(canAffordHullRepair(fundedState, activeOwned.id)).toBe(true);
    const result = repairHangarShip(fundedState, activeOwned.id);
    expect(result.repaired).toBe(true);
    expect(result.nextState.ship.hull).toBe(spec.maxHull);
    const repairedOwned = getActiveOwnedShip(
      result.nextState.hangarShips,
      result.nextState.activeShipId,
    );
    expect(repairedOwned.currentHull).toBe(spec.maxHull);
    // Warehouse iron_ore (5) should be depleted first, then remainder from ship cargo
    expect(result.nextState.outpostWarehouse.iron_ore).toBeUndefined();
    const remainingShipIron =
      repairedOwned.cargo.find((c) => c.itemId === 'iron_ore')?.quantity ?? 0;
    const ironCost = quote.costs.find((c) => c.itemId === 'iron_ore')?.quantity ?? 0;
    expect(remainingShipIron).toBe(25 - ironCost);
  });

  it('persists damaged currentHull cleanly across save export and import', () => {
    const base = createUniverseState('VEGA-404K');
    const activeOwned = getActiveOwnedShip(base.hangarShips, base.activeShipId);
    const damaged = {
      ...base,
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeOwned.id ? { ...s, currentHull: 73 } : s,
      ),
      ship: { ...base.ship, hull: 73 },
    };

    const json = exportSaveJson(damaged, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restoredOwned = getActiveOwnedShip(
      imported.data.state.hangarShips,
      imported.data.state.activeShipId,
    );
    expect(restoredOwned.currentHull).toBe(73);
    expect(imported.data.state.ship.hull).toBe(73);
  });

  it('scales hull repair cost monotonically by hull tier including Atlas Freighter', () => {
    const totalCostAtHalfHull = (hullType: keyof typeof SHIP_HULL_CATALOG) => {
      const spec = getShipSpec(hullType);
      const quote = calculateHullRepairCost({
        id: `test-${hullType}`,
        hullType,
        customName: spec.defaultName,
        cargo: [],
        currentHull: spec.maxHull * 0.5,
        totalDistanceFlown: 0,
      });
      return quote.costs.reduce((sum, item) => sum + item.quantity, 0);
    };

    const dart = totalCostAtHalfHull('VANGUARD_DART');
    const surveyor = totalCostAtHalfHull('HELIOS_SURVEYOR');
    const atlas = totalCostAtHalfHull('ATLAS_FREIGHTER');
    const aegis = totalCostAtHalfHull('AEGIS_CARTOGRAPHER');
    const valkyrie = totalCostAtHalfHull('HEAVY_CRUISER');

    expect(dart).toBeLessThan(surveyor);
    expect(surveyor).toBeLessThan(atlas);
    expect(atlas).toBeLessThan(aegis);
    expect(aegis).toBeLessThan(valkyrie);
  });

  it('pauses player shield regeneration while in combat and resumes out of combat after delay', () => {
    const base = createUniverseState('SHIELD-OOC-01');
    const spec = getShipSpec('HELIOS_SURVEYOR');
    const idleInput = {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
    };

    // Place ship in open space with depleted shields and an ENGAGE hostile nearby
    let inCombatState: typeof base = {
      ...base,
      ship: {
        ...base.ship,
        x: 0,
        y: 9000,
        vx: 0,
        vy: 0,
        isDocked: false,
        shield: 40,
        shieldRegenCooldown: 0,
      },
      hostiles: [
        {
          id: 'test-raider-ooc',
          archetypeId: 'RAIDER_SCOUT',
          factionId: 'FRONTIER_RAIDERS',
          name: 'Test Raider',
          x: 600,
          y: 9000,
          vx: 0,
          vy: 0,
          angle: Math.PI,
          anchorX: 600,
          anchorY: 9000,
          orbitRadius: 240,
          orbitDirection: 1,
          hull: 60,
          maxHull: 60,
          shield: 20,
          maxShield: 40,
          shieldRegenCooldown: 0,
          shieldHitFlash: 0,
          hullHitFlash: 0,
          aiState: 'ENGAGE',
          alertTimer: 0,
          weaponCooldown: 99,
        },
      ],
    };

    inCombatState = updateSimulation(inCombatState, 0.5, idleInput);
    expect(inCombatState.ship.shield).toBe(40);
    expect(inCombatState.ship.shieldRegenCooldown).toBeGreaterThanOrEqual(
      spec.shieldRegenDelay,
    );

    // Clear combat threat: shield waits out shieldRegenDelay then regenerates
    let outOfCombatState: typeof base = { ...inCombatState, hostiles: [] };
    outOfCombatState = updateSimulation(outOfCombatState, 0.5, idleInput);
    expect(outOfCombatState.ship.shield).toBe(40);

    for (let i = 0; i < 160; i++) {
      outOfCombatState = updateSimulation(outOfCombatState, 0.05, idleInput);
    }
    expect(outOfCombatState.ship.shield).toBeGreaterThan(40);
  });
});
