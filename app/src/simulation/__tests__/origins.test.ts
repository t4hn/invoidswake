import { describe, expect, it } from 'vitest';
import { createUniverseState, DEFAULT_SEED } from '../engine';
import { hexDistance } from '../hexMath';
import { getInventoryItemDef } from '../inventory';
import { PLAYER_ORIGIN_CATALOG, randomizePlayerIdentity } from '../identity';
import {
  applyOriginInitialScanRadius,
  createOriginWarehouseInventory,
  DARK_CORE_TIER_3_4_HULLS,
  getOriginLoadoutSpec,
  ORIGIN_LOADOUT_CATALOG,
  resolveOriginStartingHull,
} from '../origins';
import { getCommanderLevelInfo, isWarpDriveUnlocked } from '../progression';
import { getActiveOwnedShip, SHIP_HULL_CATALOG } from '../ships';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import { START_GRID_X, START_GRID_Y } from '../orbitalMath';

describe('player origins & starting archetypes', () => {
  it('defines valid catalog loadouts aligned with PLAYER_ORIGIN_CATALOG and inventory/ship registries', () => {
    expect(ORIGIN_LOADOUT_CATALOG.map((o) => o.id)).toEqual(
      PLAYER_ORIGIN_CATALOG.map((o) => o.id),
    );
    expect(ORIGIN_LOADOUT_CATALOG.map((o) => o.name)).toEqual([
      'Starway Charter',
      'Recon Vanguard',
      'Belt Syndicate',
      'Free Haulers',
      'Void Salvagers',
      'Dark Core',
    ]);

    for (const spec of ORIGIN_LOADOUT_CATALOG) {
      expect(SHIP_HULL_CATALOG[spec.startingHull]).toBeDefined();
      expect(spec.startingCredits).toBeGreaterThanOrEqual(0);
      expect(spec.highlights.length).toBeGreaterThan(0);

      for (const [itemId, qty] of Object.entries(spec.warehouseBundle)) {
        expect(getInventoryItemDef(itemId)).not.toBeNull();
        expect(qty).toBeGreaterThan(0);
      }

      expect(getOriginLoadoutSpec(spec.id)).toBe(spec);
    }

    // Mutating returned warehouse copy never mutates catalog
    const copy = createOriginWarehouseInventory('BELT_SYNDICATE');
    copy.iron_ore = 9999;
    expect(
      getOriginLoadoutSpec('BELT_SYNDICATE').warehouseBundle.iron_ore,
    ).not.toBe(9999);
  });

  it('preserves exact baseline defaults for Starway Charter', () => {
    const state = createUniverseState(DEFAULT_SEED);
    expect(state.playerIdentity.originId).toBe('STARWAY_CHARTER');
    expect(state.activeShipId).toBe('ship-helios-surveyor');
    expect(state.hangarShips).toHaveLength(1);
    expect(state.hangarShips[0].hullType).toBe('HELIOS_SURVEYOR');
    expect(state.credits).toBe(0);
    expect(state.outpostWarehouse).toEqual({});
    expect(state.salvageLeads).toEqual([]);
    // 1 visited + 6 ring-1 scanned neighbors = 7 total discovery entries
    expect(Object.keys(state.discovery)).toHaveLength(7);
  });

  it('starts Recon Vanguard in Vanguard Dart with stipend and 2-ring initial star chart', () => {
    const state = createUniverseState('RECON-TEST-01', {
      playerIdentity: { originId: 'RECON_VANGUARD' },
    });
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

    expect(activeShip.hullType).toBe('VANGUARD_DART');
    expect(state.ship.maxHull).toBe(SHIP_HULL_CATALOG.VANGUARD_DART.maxHull);
    expect(state.ship.maxShield).toBe(SHIP_HULL_CATALOG.VANGUARD_DART.maxShield);
    expect(state.credits).toBe(350);
    expect(state.outpostWarehouse).toEqual({
      cryo_coolant: 2,
      conduit_coil: 2,
    });

    // 1 visited + 6 ring-1 + 12 ring-2 = 19 discovered sectors
    expect(Object.keys(state.discovery)).toHaveLength(19);
    expect(state.discovery[`${START_GRID_X},${START_GRID_Y}`]).toBe('VISITED');
    let ring2ScannedCount = 0;
    for (const [key, disc] of Object.entries(state.discovery)) {
      const [q, r] = key.split(',').map(Number);
      const d = hexDistance(START_GRID_X, START_GRID_Y, q, r);
      if (d === 2) {
        expect(disc).toBe('SCANNED');
        ring2ScannedCount += 1;
      }
    }
    expect(ring2ScannedCount).toBe(12);

    // applyOriginInitialScanRadius does not downgrade existing VISITED hexes
    const preserved = applyOriginInitialScanRadius(
      { '16,16': 'VISITED', '17,16': 'VISITED' },
      16,
      16,
      2,
    );
    expect(preserved['16,16']).toBe('VISITED');
    expect(preserved['17,16']).toBe('VISITED');
  });

  it('starts Belt Syndicate in Vesta Light Miner with industrial ore and alloy bundle', () => {
    const state = createUniverseState('BELT-TEST-02', {
      playerIdentity: {
        originId: 'BELT_SYNDICATE',
        starterLiveryId: 'FOUNDRY_HAZARD',
      },
    });
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

    expect(activeShip.hullType).toBe('VESTA_MINER');
    expect(activeShip.liveryId).toBe('FOUNDRY_HAZARD');
    expect(state.ship.maxHull).toBe(SHIP_HULL_CATALOG.VESTA_MINER.maxHull);
    expect(state.credits).toBe(150);
    expect(state.outpostWarehouse.iron_ore).toBe(24);
    expect(state.outpostWarehouse.titanium_ore).toBe(12);
    expect(state.outpostWarehouse.reinforced_alloy).toBe(2);
  });

  it('starts Free Haulers in Courier Light Freighter with trade capital and supplies, and persists across save/load', () => {
    const state = createUniverseState('HAULER-TEST-03', {
      playerIdentity: {
        empireName: 'Solstice Free Haulers',
        shortCode: 'SFH',
        originId: 'FREE_HAULERS',
        starterLiveryId: 'SOLAR_VANGUARD',
        flagshipName: 'MSV Amber Drift',
      },
    });
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

    expect(activeShip.hullType).toBe('COURIER_FREIGHTER');
    expect(activeShip.customName).toBe('MSV Amber Drift');
    expect(state.credits).toBe(500);
    expect(state.outpostWarehouse.structural_plating).toBe(4);
    expect(state.outpostWarehouse.helium).toBe(10);

    // Verify full save/load round-trip preserves non-Helios active starter ship & origin loadout
    const json = exportSaveJson(state, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    const restoredShip = getActiveOwnedShip(
      restored.hangarShips,
      restored.activeShipId,
    );
    expect(restored.playerIdentity.originId).toBe('FREE_HAULERS');
    expect(restoredShip.hullType).toBe('COURIER_FREIGHTER');
    expect(restoredShip.customName).toBe('MSV Amber Drift');
    expect(restored.credits).toBe(500);
    expect(restored.outpostWarehouse.helium).toBe(10);
  });

  it('starts Void Salvagers with salvage cache and a deterministic queued Salvage Lead', () => {
    const stateA = createUniverseState('SALVAGER-TEST-04', {
      playerIdentity: { originId: 'VOID_SALVAGERS' },
    });
    const stateB = createUniverseState('SALVAGER-TEST-04', {
      playerIdentity: { originId: 'VOID_SALVAGERS' },
    });

    expect(stateA.credits).toBe(200);
    expect(stateA.outpostWarehouse).toEqual({
      hull_scrap: 12,
      damaged_avionics: 6,
      fused_power_core: 2,
    });
    expect(stateA.salvageLeads).toHaveLength(1);
    expect(stateA.salvageLeads[0]).toEqual(stateB.salvageLeads[0]);
    expect(stateA.salvageLeads[0].resolved).toBe(false);
    expect(stateA.salvageLeads[0].bonusCredits).toBeGreaterThan(0);
    expect(
      hexDistance(
        START_GRID_X,
        START_GRID_Y,
        stateA.salvageLeads[0].targetQ,
        stateA.salvageLeads[0].targetR,
      ),
    ).toBeGreaterThanOrEqual(2);
  });

  it('starts Dark Core with a deterministic Tier III-IV hull, Commander Lv 5, and normal galaxy gen', () => {
    const seenHulls = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const hull = resolveOriginStartingHull('DARK_CORE', `DARK-CORE-POOL-${i}`);
      expect(DARK_CORE_TIER_3_4_HULLS).toContain(hull);
      seenHulls.add(hull);
    }
    // Across 40 seeds, the pool should distribute across multiple Tier III-IV hulls
    expect(seenHulls.size).toBeGreaterThanOrEqual(3);

    const stateA = createUniverseState('DARK-CORE-TEST-01', {
      playerIdentity: { originId: 'DARK_CORE' },
    });
    const stateB = createUniverseState('DARK-CORE-TEST-01', {
      playerIdentity: { originId: 'DARK_CORE' },
    });

    const activeShipA = getActiveOwnedShip(
      stateA.hangarShips,
      stateA.activeShipId,
    );
    const activeShipB = getActiveOwnedShip(
      stateB.hangarShips,
      stateB.activeShipId,
    );

    expect(DARK_CORE_TIER_3_4_HULLS).toContain(activeShipA.hullType);
    expect(activeShipA.hullType).toBe(activeShipB.hullType);
    expect(stateA.ship.maxHull).toBe(
      SHIP_HULL_CATALOG[activeShipA.hullType].maxHull,
    );
    expect(stateA.ship.maxShield).toBe(
      SHIP_HULL_CATALOG[activeShipA.hullType].maxShield,
    );

    // Starts Commander at Level 5 with Warp Drive unlocked
    expect(getCommanderLevelInfo(stateA.progression.totalXp).level).toBe(5);
    expect(isWarpDriveUnlocked(stateA.progression)).toBe(true);

    // Galaxy gen as normal (default 7 discovered hexes, 0 credits, empty warehouse, no lead)
    expect(Object.keys(stateA.discovery)).toHaveLength(7);
    expect(stateA.credits).toBe(0);
    expect(stateA.outpostWarehouse).toEqual({});
    expect(stateA.salvageLeads).toEqual([]);
    expect(getOriginLoadoutSpec('DARK_CORE').recommendedStartingTheme).toBe(
      'BALANCED',
    );

    // Normal randomizer skips admin/testing Dark Core origin
    for (let i = 0; i < 40; i++) {
      expect(randomizePlayerIdentity(`RAND-ORIGIN-${i}`).originId).not.toBe(
        'DARK_CORE',
      );
    }

    // Round-trips cleanly through save export/import
    const json = exportSaveJson(stateA, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    const restoredShip = getActiveOwnedShip(
      restored.hangarShips,
      restored.activeShipId,
    );
    expect(restored.playerIdentity.originId).toBe('DARK_CORE');
    expect(restoredShip.hullType).toBe(activeShipA.hullType);
    expect(getCommanderLevelInfo(restored.progression.totalXp).level).toBe(5);
    expect(isWarpDriveUnlocked(restored.progression)).toBe(true);
  });
});
