import { describe, expect, it } from 'vitest';
import {
  adminAdvanceWorldTime,
  adminCompleteAllJobs,
  adminGrantFarmingXp,
  adminMaxAllStationDecks,
  adminMaxFarmingLevel,
  adminStockWarehouse,
} from '../admin';
import { createUniverseState } from '../engine';
import { getItemBaseTradeValue } from '../freeTraders';
import {
  getFarmingLevelInfo,
  getHydroponicsItemId,
  getHydroponicsOdds,
  harvestAllReadyHydroponicsBeds,
  harvestHydroponicsBed,
  HYDROPONICS_CROP_MAP,
  isHydroponicsBedReady,
  plantHydroponicsCrop,
  tickHydroponicsState,
  uprootHydroponicsBed,
} from '../hydroponics';
import { getInventoryItemDef } from '../inventory';
import { generatePlanetDeposits, RESOURCE_REGISTRY } from '../resources';
import { getStationModifiers } from '../stationModifiers';
import {
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  serializeSaveData,
} from '../storage';

function makeDockedHydroState(deckLevel: 0 | 1 | 2 | 3 = 1) {
  let state = createUniverseState('HYDRO-TEST-SEED');
  state = {
    ...state,
    ship: {
      ...state.ship,
      isDocked: true,
    },
    stationDecks: {
      ...state.stationDecks,
      HYDROPONICS: deckLevel,
    },
    outpostWarehouse: {
      water_ice: 50,
      verdant_spores: 20,
      copper_ore: 20,
      ammonia_ice: 20,
      helium: 20,
      quantum_crystal: 10,
      bio_catalyst: 10,
    },
  };
  return state;
}

describe('Hydroponics Deck & Verdant Spores', () => {
  it('registers verdant_spores as a rare habitable-planet organic resource on biosphere worlds only', () => {
    expect(RESOURCE_REGISTRY.verdant_spores).toBeDefined();
    expect(RESOURCE_REGISTRY.verdant_spores.rarity).toBe('RARE');

    let foundOnHabitable = false;
    let foundOnVerdant = false;
    let foundOnNonHabitable = false;

    for (let i = 0; i < 80; i++) {
      const terran = generatePlanetDeposits('SEED-BIO', {
        id: `t-${i}`,
        category: 'TERRAN',
        seed: 1000 + i,
      });
      const oceanic = generatePlanetDeposits('SEED-BIO', {
        id: `o-${i}`,
        category: 'OCEANIC',
        seed: 2000 + i,
      });
      const verdant = generatePlanetDeposits('SEED-BIO', {
        id: `v-${i}`,
        category: 'VERDANT',
        seed: 2500 + i,
      });
      if (
        terran.some((d) => d.resourceId === 'verdant_spores') ||
        oceanic.some((d) => d.resourceId === 'verdant_spores')
      ) {
        foundOnHabitable = true;
      }
      if (verdant.some((d) => d.resourceId === 'verdant_spores')) {
        foundOnVerdant = true;
      }

      for (const cat of [
        'MAGMA_OCEAN',
        'VOLCANIC',
        'SCORCHED',
        'ASH',
        'SHATTERED',
        'CARBON',
        'TOXIC',
        'ARID',
        'ALKALI',
        'TUNDRA',
        'GLACIAL',
        'HYDROCARBON',
        'HOT_JUPITER',
        'GAS_GIANT',
        'STORM_GIANT',
        'HAZE_GIANT',
        'PALE_GIANT',
        'ICE_GIANT',
        'RINGED_DWARF',
        'CRYSTALLINE',
        'FROZEN',
      ] as const) {
        const deposits = generatePlanetDeposits('SEED-BIO', {
          id: `${cat}-${i}`,
          category: cat,
          seed: 3000 + i,
        });
        if (deposits.some((d) => d.resourceId === 'verdant_spores')) {
          foundOnNonHabitable = true;
        }
      }
    }

    expect(foundOnVerdant).toBe(true);

    expect(foundOnHabitable).toBe(true);
    expect(foundOnNonHabitable).toBe(false);
  });

  it('scales bed count, crop tier, speed, and quality bonuses across Mk I–III', () => {
    const mk1 = getStationModifiers(makeDockedHydroState(1));
    const mk2 = getStationModifiers(makeDockedHydroState(2));
    const mk3 = getStationModifiers(makeDockedHydroState(3));

    expect(mk1.hydroponicsBedCount).toBe(2);
    expect(mk1.hydroponicsMaxCropTier).toBe(1);
    expect(mk2.hydroponicsBedCount).toBe(4);
    expect(mk2.hydroponicsMaxCropTier).toBe(2);
    expect(mk2.hydroponicsSpeedMultiplier).toBeGreaterThan(mk1.hydroponicsSpeedMultiplier);
    expect(mk3.hydroponicsBedCount).toBe(6);
    expect(mk3.hydroponicsMaxCropTier).toBe(3);
    expect(mk3.hydroponicsRareBonus).toBeGreaterThan(mk2.hydroponicsRareBonus);
    expect(mk3.hydroponicsGoldenBonus).toBeGreaterThan(mk2.hydroponicsGoldenBonus);
  });

  it('plants with zero credit cost, deducts inputs, enforces tier/bed gates, and refunds on uproot', () => {
    const state = makeDockedHydroState(1);
    const startCredits = state.credits;

    // Tier 2 crop blocked on Mk I
    const blocked = plantHydroponicsCrop(state, 0, 'cinder_mint');
    expect(blocked.planted).toBe(false);

    // Bed index 2 blocked on Mk I (only 2 beds: 0 and 1)
    const blockedBed = plantHydroponicsCrop(state, 2, 'lumen_kelp');
    expect(blockedBed.planted).toBe(false);

    // Valid Tier 1 plant
    const planted = plantHydroponicsCrop(state, 0, 'lumen_kelp');
    expect(planted.planted).toBe(true);
    expect(planted.nextState.credits).toBe(startCredits); // No credit cost
    expect(planted.nextState.outpostWarehouse.water_ice).toBe(48);
    expect(planted.nextState.outpostWarehouse.verdant_spores).toBe(19);
    expect(planted.nextState.hydroponicsState.beds).toHaveLength(1);

    // Uproot refunds inputs
    const uprooted = uprootHydroponicsBed(planted.nextState, 0);
    expect(uprooted.uprooted).toBe(true);
    expect(uprooted.nextState.outpostWarehouse.water_ice).toBe(50);
    expect(uprooted.nextState.outpostWarehouse.verdant_spores).toBe(20);
    expect(uprooted.nextState.hydroponicsState.beds).toHaveLength(0);
  });

  it('grows in real time, harvests into warehouse with XP, and prices Standard/Rare/Golden variants for trade', () => {
    let state = makeDockedHydroState(3);
    state = plantHydroponicsCrop(state, 0, 'lumen_kelp').nextState;
    state = plantHydroponicsCrop(state, 1, 'void_lotus').nextState;

    // Tick enough to complete lumen_kelp (45s) but not void_lotus (240s)
    const tick1 = tickHydroponicsState(state.hydroponicsState, 50, 1);
    state = { ...state, hydroponicsState: tick1.nextState };
    expect(isHydroponicsBedReady(state.hydroponicsState.beds[0])).toBe(true);
    expect(isHydroponicsBedReady(state.hydroponicsState.beds[1])).toBe(false);

    // Harvest bed 0
    const harvest1 = harvestHydroponicsBed(state, 0);
    expect(harvest1.harvested).toHaveLength(1);
    expect(harvest1.totalXpGained).toBeGreaterThanOrEqual(
      HYDROPONICS_CROP_MAP.lumen_kelp.xpReward,
    );
    const harvestedItem = harvest1.harvested[0];
    expect(harvest1.nextState.outpostWarehouse[harvestedItem.itemId]).toBeGreaterThanOrEqual(1);
    expect(getInventoryItemDef(harvestedItem.itemId)?.category).toBe('HYDROPONICS');

    // Trade pricing hierarchy: Golden > Rare > Standard
    const stdVal = getItemBaseTradeValue(getHydroponicsItemId('void_lotus', 'STANDARD'));
    const rareVal = getItemBaseTradeValue(getHydroponicsItemId('void_lotus', 'RARE'));
    const goldVal = getItemBaseTradeValue(getHydroponicsItemId('void_lotus', 'GOLDEN'));
    expect(rareVal).toBeGreaterThan(stdVal);
    expect(goldVal).toBeGreaterThan(rareVal);
  });

  it('improves Rare and Golden odds as Farming Level increases and supports Admin Console controls', () => {
    let state = makeDockedHydroState(3);
    const lowOdds = getHydroponicsOdds(state);

    state = adminGrantFarmingXp(state, 250);
    expect(getFarmingLevelInfo(state.hydroponicsState.farmingXp).level).toBeGreaterThan(1);

    state = adminMaxFarmingLevel(state);
    const maxLvl = getFarmingLevelInfo(state.hydroponicsState.farmingXp);
    expect(maxLvl.level).toBe(10);
    expect(maxLvl.doubleYieldChance).toBeGreaterThan(0);

    const highOdds = getHydroponicsOdds(state);
    expect(highOdds.rareChance).toBeGreaterThan(lowOdds.rareChance);
    expect(highOdds.goldenChance).toBeGreaterThan(lowOdds.goldenChance);

    // Admin complete all jobs finishes planted beds; adminAdvanceWorldTime ticks them
    state = plantHydroponicsCrop(state, 0, 'astral_orchid').nextState;
    state = adminAdvanceWorldTime(state, 30);
    expect(state.hydroponicsState.beds[0].elapsedSeconds).toBe(30);

    state = adminCompleteAllJobs(state);
    expect(isHydroponicsBedReady(state.hydroponicsState.beds[0])).toBe(true);

    const batchHarvest = harvestAllReadyHydroponicsBeds(state);
    expect(batchHarvest.harvested).toHaveLength(1);

    // Admin stock warehouse includes verdant_spores and max decks includes HYDROPONICS
    const stocked = adminStockWarehouse(createUniverseState('ADMIN-HYDRO'), 10);
    expect(stocked.outpostWarehouse.verdant_spores).toBe(10);
    const maxed = adminMaxAllStationDecks(stocked);
    expect(maxed.stationDecks.HYDROPONICS).toBe(3);
  });

  it('persists and hydrates hydroponicsState cleanly across save/load', () => {
    let state = makeDockedHydroState(2);
    state = adminGrantFarmingXp(state, 400);
    state = plantHydroponicsCrop(state, 0, 'sunberry_cluster').nextState;
    state = adminAdvanceWorldTime(state, 20);

    const save = serializeSaveData(state, DEFAULT_SAVED_OPTIONS);
    const hydrated = hydrateSaveData(save);

    expect(hydrated.state.stationDecks.HYDROPONICS).toBe(2);
    expect(hydrated.state.hydroponicsState.farmingXp).toBe(400);
    expect(hydrated.state.hydroponicsState.beds).toHaveLength(1);
    expect(hydrated.state.hydroponicsState.beds[0].cropId).toBe('sunberry_cluster');
    expect(hydrated.state.hydroponicsState.beds[0].elapsedSeconds).toBe(20);
  });
});
