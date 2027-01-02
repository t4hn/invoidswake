import { describe, expect, it } from 'vitest';
import type { StasisSpecimenMetadata } from '../../types/universe';
import { adminTeleportHomeDocked } from '../admin';
import { createUniverseState } from '../engine';
import { setHangarShipLivery } from '../hangar';
import { isShipLiveryUnlocked } from '../liveries';
import { getActiveOwnedShip } from '../ships';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import {
  activatePheromoneLure,
  applyBioNutrientConcentrate,
  calibrateTerrariumHabitat,
  canHouseSpecimenAtTerrariumLevel,
  collectAllTerrariumHarvests,
  collectTerrariumHarvest,
  enrichTerrariumSpecimen,
  feedTerrariumSpecimen,
  getBioStimCooldownRemaining,
  getRequiredTerrariumLevelForSpecimen,
  getSpecimenDietSpec,
  getSpecimenHarvestItemId,
  getSpecimenHarvestRateMultiplier,
  getTerrariumCapacityForLevel,
  getTerrariumMoodStatus,
  houseSpecimenInTerrarium,
  isPrimeSpecimen,
  PHEROMONE_LURE_DURATION_SEC,
  PHEROMONE_LURE_RARE_MORPH_MULTIPLIER,
  renameTerrariumSpecimen,
  repodTerrariumSpecimen,
  synthesizeTerrariumRecipe,
  TERRARIUM_BIO_STIM_COOLDOWN_SEC,
  TERRARIUM_CONCENTRATE_BOND_GAIN,
  TERRARIUM_DORMANT_FLOOR,
  TERRARIUM_FEED_BOND_GAIN,
  TERRARIUM_PREFERRED_FEED_BOND_GAIN,
  TERRARIUM_PRIME_BOND_THRESHOLD,
  TERRARIUM_PRIME_HARVEST_BONUS,
  tickPheromoneLure,
  tickTerrariumState,
} from '../terrarium';
import {
  BIO_NUTRIENT_CONCENTRATE_ITEM_ID,
  formatSpecimenDisplayName,
  getSpecimenBehaviorLore,
  PHEROMONE_LURE_ITEM_ID,
  STASIS_SPECIMEN_POD_ITEM_ID,
} from '../xenobiology';

const SMALL_BIOLUM_SPECIMEN: StasisSpecimenMetadata = {
  specimenId: 'spec-nautilus-biolum-1',
  speciesId: 'GLACIAL_NAUTILUS',
  speciesName: 'Glacial Nautilus',
  category: 'DOCILE_ECOLOGY',
  temperament: 'DOCILE',
  sizeClass: 'SMALL',
  colorMorphId: 'NAUTILUS_BIOLUM',
  colorMorphLabel: 'Bioluminescent',
  variantRarity: 'UNCOMMON',
  accentColor: '#22D3EE',
  capturedAtWorldTime: 100,
  capturedSectorKey: '16,16',
  capturedSectorName: 'Origin Sector',
};

const AETHER_JELLY_SPECIMEN: StasisSpecimenMetadata = {
  specimenId: 'spec-jelly-std-2',
  speciesId: 'AETHER_JELLY',
  speciesName: 'Aether Jelly',
  category: 'DOCILE_ECOLOGY',
  temperament: 'DOCILE',
  sizeClass: 'MEDIUM',
  colorMorphId: 'JELLY_STANDARD',
  colorMorphLabel: 'Standard',
  variantRarity: 'COMMON',
  accentColor: '#C084FC',
  capturedAtWorldTime: 110,
  capturedSectorKey: '16,16',
  capturedSectorName: 'Origin Sector',
};

const MEDIUM_SOLAR_SPECIMEN: StasisSpecimenMetadata = {
  specimenId: 'spec-manta-solar-3',
  speciesId: 'CORONA_MANTA',
  speciesName: 'Corona Manta',
  category: 'DOCILE_ECOLOGY',
  temperament: 'DOCILE',
  sizeClass: 'MEDIUM',
  colorMorphId: 'MANTA_SOLAR',
  colorMorphLabel: 'Solar Gold',
  variantRarity: 'RARE',
  accentColor: '#FBBF24',
  capturedAtWorldTime: 150,
  capturedSectorKey: '17,15',
  capturedSectorName: 'Helios Corona',
};

const APEX_COLOSSAL_SPECIMEN: StasisSpecimenMetadata = {
  specimenId: 'spec-behemoth-apex-4',
  speciesId: 'SOLAR_BEHEMOTH',
  speciesName: 'Solar Behemoth',
  category: 'HOSTILE_FAUNA',
  temperament: 'APEX_HOSTILE',
  sizeClass: 'COLOSSAL',
  colorMorphId: 'BEHEMOTH_ABYSSAL',
  colorMorphLabel: 'Abyssal Albino',
  variantRarity: 'APEX',
  accentColor: '#F8FAFC',
  capturedAtWorldTime: 220,
  capturedSectorKey: '18,14',
  capturedSectorName: 'Solar Crucible',
};

function makeDockedWithTerrarium(level: 0 | 1 | 2 | 3) {
  let state = createUniverseState('TERRARIUM-TEST-01');
  state = adminTeleportHomeDocked(state);
  return {
    ...state,
    stationDecks: {
      ...state.stationDecks,
      BIO_TERRARIUM: level,
    },
  };
}

describe('Xenobiology Pass 2: Bio Terrarium Deck, Care Loop, Bio-Harvests & Bio-Liveries', () => {
  it('scales enclosure capacity (3/6/9) and enforces size/temperament tier gating by deck level', () => {
    expect(getTerrariumCapacityForLevel(0)).toBe(0);
    expect(getTerrariumCapacityForLevel(1)).toBe(3);
    expect(getTerrariumCapacityForLevel(2)).toBe(6);
    expect(getTerrariumCapacityForLevel(3)).toBe(9);

    // Level 1: Swarmer/Small + Aether Jelly
    expect(getRequiredTerrariumLevelForSpecimen(SMALL_BIOLUM_SPECIMEN)).toBe(1);
    expect(getRequiredTerrariumLevelForSpecimen(AETHER_JELLY_SPECIMEN)).toBe(1);
    expect(canHouseSpecimenAtTerrariumLevel(SMALL_BIOLUM_SPECIMEN, 1)).toBe(true);
    expect(canHouseSpecimenAtTerrariumLevel(AETHER_JELLY_SPECIMEN, 1)).toBe(true);

    // Level 2: Medium/Large non-apex
    expect(getRequiredTerrariumLevelForSpecimen(MEDIUM_SOLAR_SPECIMEN)).toBe(2);
    expect(canHouseSpecimenAtTerrariumLevel(MEDIUM_SOLAR_SPECIMEN, 1)).toBe(false);
    expect(canHouseSpecimenAtTerrariumLevel(MEDIUM_SOLAR_SPECIMEN, 2)).toBe(true);

    // Level 3: Apex Hostile / Colossal
    expect(getRequiredTerrariumLevelForSpecimen(APEX_COLOSSAL_SPECIMEN)).toBe(3);
    expect(canHouseSpecimenAtTerrariumLevel(APEX_COLOSSAL_SPECIMEN, 2)).toBe(false);
    expect(canHouseSpecimenAtTerrariumLevel(APEX_COLOSSAL_SPECIMEN, 3)).toBe(true);
  });

  it('transfers Stasis Pods from Ship Cargo and Stasis Vault into enclosures, enforces tier limits, and re-pods cleanly', () => {
    let state = makeDockedWithTerrarium(1);
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

    // Put SMALL specimen in Ship Cargo and MEDIUM specimen in Stasis Vault
    state = {
      ...state,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id
          ? {
              ...s,
              cargo: [
                {
                  itemId: STASIS_SPECIMEN_POD_ITEM_ID,
                  quantity: 1,
                  specimen: SMALL_BIOLUM_SPECIMEN,
                },
              ],
            }
          : s,
      ),
      storedSpecimens: [MEDIUM_SOLAR_SPECIMEN],
    };

    // Medium specimen rejected at Level 1
    const blocked = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    });
    expect(blocked.housed).toBe(false);
    expect(blocked.reason).toBe('TIER_TOO_LOW');
    expect(blocked.requiredLevel).toBe(2);

    // Small specimen housed from Ship Cargo at Level 1
    const housed = houseSpecimenInTerrarium(state, {
      source: 'SHIP_CARGO',
      cargoSlotIndex: 0,
    });
    expect(housed.housed).toBe(true);
    expect(housed.slotIndex).toBe(0);
    state = housed.nextState;
    expect(
      getActiveOwnedShip(state.hangarShips, state.activeShipId).cargo,
    ).toHaveLength(0);
    expect(state.terrariumState?.enclosures).toHaveLength(1);

    // Upgrade to Level 2 -> Medium specimen now houses from Stasis Vault
    state = {
      ...state,
      stationDecks: { ...state.stationDecks, BIO_TERRARIUM: 2 },
    };
    const housed2 = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    });
    expect(housed2.housed).toBe(true);
    state = housed2.nextState;
    expect(state.storedSpecimens).toHaveLength(0);
    expect(state.terrariumState?.enclosures).toHaveLength(2);

    // Re-pod specimen back to Ship Cargo
    const repod = repodTerrariumSpecimen(state, 0, 'SHIP_CARGO');
    expect(repod.repodded).toBe(true);
    state = repod.nextState;
    expect(state.terrariumState?.enclosures).toHaveLength(1);
    const cargoAfter = getActiveOwnedShip(
      state.hangarShips,
      state.activeShipId,
    ).cargo;
    expect(cargoAfter).toHaveLength(1);
    expect(cargoAfter[0].specimen?.specimenId).toBe(
      SMALL_BIOLUM_SPECIMEN.specimenId,
    );
  });

  it('decays care stats gently to dormant floor without killing, and restores via species-appropriate feeding & habitat calibration', () => {
    let state = makeDockedWithTerrarium(2);
    state = {
      ...state,
      storedSpecimens: [MEDIUM_SOLAR_SPECIMEN],
      outpostWarehouse: {
        ...state.outpostWarehouse,
        hydrogen: 5,
      },
    };

    const housed = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    });
    state = housed.nextState;

    // Simulate long neglect (3 hours = 10,800 seconds) -> clamps cleanly at TERRARIUM_DORMANT_FLOOR, never dies
    const neglected = tickTerrariumState(state.terrariumState, 10800, 2);
    const encAfterNeglect = neglected.nextState.enclosures[0];
    expect(encAfterNeglect).toBeDefined();
    expect(encAfterNeglect.satiation).toBe(TERRARIUM_DORMANT_FLOOR);
    expect(encAfterNeglect.environmentStability).toBe(TERRARIUM_DORMANT_FLOOR);
    expect(encAfterNeglect.vitality).toBe(TERRARIUM_DORMANT_FLOOR);
    expect(getTerrariumMoodStatus(encAfterNeglect.vitality)).toBe('DORMANT');

    state = { ...state, terrariumState: neglected.nextState };

    // Feed consumes 1 Hydrogen (solar diet) and raises Satiation + Vitality
    expect(getSpecimenDietSpec(MEDIUM_SOLAR_SPECIMEN).primaryItemId).toBe(
      'hydrogen',
    );
    const fed = feedTerrariumSpecimen(state, 0);
    expect(fed.fed).toBe(true);
    expect(fed.consumedItemId).toBe('hydrogen');
    state = fed.nextState;
    expect(state.outpostWarehouse.hydrogen).toBe(4);
    expect(state.terrariumState!.enclosures[0].satiation).toBeGreaterThan(
      TERRARIUM_DORMANT_FLOOR,
    );
    expect(state.terrariumState!.enclosures[0].vitality).toBeGreaterThan(
      TERRARIUM_DORMANT_FLOOR,
    );

    // Calibrate Habitat restores Environment Stability + Vitality without consuming resources
    const cal = calibrateTerrariumHabitat(state, 0);
    expect(cal.calibrated).toBe(true);
    state = cal.nextState;
    expect(
      state.terrariumState!.enclosures[0].environmentStability,
    ).toBeGreaterThan(TERRARIUM_DORMANT_FLOOR);
  });

  it('accumulates passive bio-harvests when thriving (Vitality >= 70) and deposits collected compounds into Warehouse', () => {
    let state = makeDockedWithTerrarium(3);
    state = {
      ...state,
      storedSpecimens: [AETHER_JELLY_SPECIMEN, APEX_COLOSSAL_SPECIMEN],
    };

    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: AETHER_JELLY_SPECIMEN.specimenId,
    }).nextState;
    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: APEX_COLOSSAL_SPECIMEN.specimenId,
    }).nextState;

    // Tick 120 seconds while both specimens are thriving (initial vitality = 82 >= 70)
    const ticked = tickTerrariumState(state.terrariumState, 120, 3);
    state = { ...state, terrariumState: ticked.nextState };

    const jellyEnc = state.terrariumState!.enclosures[0];
    const apexEnc = state.terrariumState!.enclosures[1];
    expect(jellyEnc.pendingHarvestQuantity).toBeGreaterThanOrEqual(1);
    // Colossal Apex yields faster than Common Small/Medium
    expect(apexEnc.pendingHarvestQuantity).toBeGreaterThan(
      jellyEnc.pendingHarvestQuantity,
    );

    const expectedJellyItem = getSpecimenHarvestItemId(AETHER_JELLY_SPECIMEN);
    const expectedApexItem = getSpecimenHarvestItemId(APEX_COLOSSAL_SPECIMEN);

    // Collect single enclosure
    const col1 = collectTerrariumHarvest(state, 0, 'WAREHOUSE');
    expect(col1.collected).toBe(jellyEnc.pendingHarvestQuantity);
    expect(col1.itemId).toBe(expectedJellyItem);
    state = col1.nextState;
    expect(state.outpostWarehouse[expectedJellyItem]).toBeGreaterThanOrEqual(
      col1.collected,
    );

    // Collect remaining via collectAllTerrariumHarvests
    const colAll = collectAllTerrariumHarvests(state);
    expect(colAll.totalCollected).toBe(apexEnc.pendingHarvestQuantity);
    state = colAll.nextState;
    expect(state.outpostWarehouse[expectedApexItem]).toBeGreaterThanOrEqual(
      colAll.totalCollected,
    );
    expect(
      state.terrariumState!.enclosures.every(
        (e) => e.pendingHarvestQuantity === 0,
      ),
    ).toBe(true);
  });

  it('unlocks Bio-Luminescent Ship Liveries from thriving morphs and allows equipping them in the Shipyard', () => {
    let state = makeDockedWithTerrarium(3);
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

    // Initially locked
    expect(
      isShipLiveryUnlocked(
        'BIOLUME_CYAN',
        state.logbook,
        state.terrariumState?.unlockedBioLiveries,
      ),
    ).toBe(false);
    expect(
      setHangarShipLivery(state, activeShip.id, 'BIOLUME_CYAN'),
    ).toBe(state);

    // House Bioluminescent, Solar Gold, and Abyssal Apex specimens -> unlocks all 3 bio-liveries
    state = {
      ...state,
      storedSpecimens: [
        SMALL_BIOLUM_SPECIMEN,
        MEDIUM_SOLAR_SPECIMEN,
        APEX_COLOSSAL_SPECIMEN,
      ],
    };

    const h1 = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: SMALL_BIOLUM_SPECIMEN.specimenId,
    });
    expect(h1.newlyUnlockedLivery).toBe('BIOLUME_CYAN');
    state = h1.nextState;

    const h2 = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    });
    expect(h2.newlyUnlockedLivery).toBe('SOLAR_AUREATE');
    state = h2.nextState;

    const h3 = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: APEX_COLOSSAL_SPECIMEN.specimenId,
    });
    expect(h3.newlyUnlockedLivery).toBe('ABYSSAL_ALBINO');
    state = h3.nextState;

    expect(state.terrariumState?.unlockedBioLiveries).toEqual([
      'BIOLUME_CYAN',
      'SOLAR_AUREATE',
      'ABYSSAL_ALBINO',
    ]);

    // Equip ABYSSAL_ALBINO on active ship
    const painted = setHangarShipLivery(state, activeShip.id, 'ABYSSAL_ALBINO');
    expect(
      getActiveOwnedShip(painted.hangarShips, painted.activeShipId).liveryId,
    ).toBe('ABYSSAL_ALBINO');
  });

  it('persists Bio Terrarium state in saves and migrates v19 saves cleanly', () => {
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(20);

    let state = makeDockedWithTerrarium(3);
    state = {
      ...state,
      storedSpecimens: [SMALL_BIOLUM_SPECIMEN],
    };
    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: SMALL_BIOLUM_SPECIMEN.specimenId,
    }).nextState;
    state = {
      ...state,
      terrariumState: tickTerrariumState(state.terrariumState, 120, 3)
        .nextState,
    };

    const json = exportSaveJson(state, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    expect(restored.stationDecks.BIO_TERRARIUM).toBe(3);
    expect(restored.terrariumState?.enclosures).toHaveLength(1);
    expect(restored.terrariumState?.enclosures[0].specimen).toEqual(
      SMALL_BIOLUM_SPECIMEN,
    );
    expect(
      restored.terrariumState?.enclosures[0].pendingHarvestQuantity,
    ).toBeGreaterThanOrEqual(1);
    expect(restored.terrariumState?.unlockedBioLiveries).toContain(
      'BIOLUME_CYAN',
    );

    // Backward-compatible migration from a v19 save without terrariumState or BIO_TERRARIUM deck
    const rawV19 = JSON.parse(
      exportSaveJson(createUniverseState('TERRARIUM-V19-MIGRATE'), DEFAULT_SAVED_OPTIONS),
    ) as Record<string, unknown>;
    rawV19.saveVersion = 19;
    delete rawV19.terrariumState;
    if (rawV19.stationDecks && typeof rawV19.stationDecks === 'object') {
      delete (rawV19.stationDecks as Record<string, unknown>).BIO_TERRARIUM;
    }

    const migrated = importSaveJson(JSON.stringify(rawV19));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.data.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.data.state.stationDecks.BIO_TERRARIUM).toBe(0);
    expect(migrated.data.state.terrariumState).toEqual({
      enclosures: [],
      unlockedBioLiveries: [],
      totalBioHarvests: 0,
      totalCareActions: 0,
    });
  });
});

describe('Xenobiology Pass 3: Preferred Diets, Bond & Prime Specimen, Bio-Stim, Nicknaming, Bio-Synthesis & v21 Saves', () => {
  it('grants bonus Vitality, Satiation, and Bond when feeding a specimen its preferred diet vs generic fallback', () => {
    let base = makeDockedWithTerrarium(2);
    base = {
      ...base,
      storedSpecimens: [MEDIUM_SOLAR_SPECIMEN],
      outpostWarehouse: {
        ...base.outpostWarehouse,
        hydrogen: 3,
        helium: 3,
      },
    };
    base = houseSpecimenInTerrarium(base, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    }).nextState;
    // Lower stats to observe exact delta without capping at 100
    base = {
      ...base,
      terrariumState: {
        ...base.terrariumState!,
        enclosures: base.terrariumState!.enclosures.map((e) => ({
          ...e,
          satiation: 30,
          vitality: 40,
          bond: 0,
        })),
      },
    };

    // Generic acceptable fallback (helium)
    const fallbackRes = feedTerrariumSpecimen(base, 0, 'helium');
    expect(fallbackRes.fed).toBe(true);
    expect(fallbackRes.usedPreferredDiet).toBe(false);
    expect(fallbackRes.bondGain).toBe(TERRARIUM_FEED_BOND_GAIN);

    // Preferred diet (hydrogen for Corona Manta)
    const preferredRes = feedTerrariumSpecimen(base, 0, 'hydrogen');
    expect(preferredRes.fed).toBe(true);
    expect(preferredRes.usedPreferredDiet).toBe(true);
    expect(preferredRes.bondGain).toBe(TERRARIUM_PREFERRED_FEED_BOND_GAIN);

    const encFallback = fallbackRes.nextState.terrariumState!.enclosures[0];
    const encPreferred = preferredRes.nextState.terrariumState!.enclosures[0];
    expect(encPreferred.satiation).toBeGreaterThan(encFallback.satiation);
    expect(encPreferred.vitality).toBeGreaterThan(encFallback.vitality);
    expect(encPreferred.bond).toBeGreaterThan(encFallback.bond);
  });

  it('supports Bio-Stim Enrichment with cooldown enforcement and advances Bond to Prime Specimen (+25% yield)', () => {
    let state = makeDockedWithTerrarium(2);
    state = {
      ...state,
      worldTime: 1000,
      storedSpecimens: [MEDIUM_SOLAR_SPECIMEN],
    };
    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    }).nextState;

    // First Bio-Stim succeeds
    const stim1 = enrichTerrariumSpecimen(state, 0);
    expect(stim1.enriched).toBe(true);
    state = stim1.nextState;
    expect(state.terrariumState!.enclosures[0].bond).toBe(10);
    expect(
      getBioStimCooldownRemaining(
        state.terrariumState!.enclosures[0],
        state.worldTime,
      ),
    ).toBe(TERRARIUM_BIO_STIM_COOLDOWN_SEC);

    // Immediate second Bio-Stim blocked by cooldown
    const stimBlocked = enrichTerrariumSpecimen(state, 0);
    expect(stimBlocked.enriched).toBe(false);
    expect(stimBlocked.reason).toBe('COOLDOWN');
    expect(stimBlocked.cooldownRemaining).toBeGreaterThan(0);

    // After cooldown expires, Bio-Stim succeeds again
    const stimAfter = enrichTerrariumSpecimen(
      { ...state, worldTime: 1000 + TERRARIUM_BIO_STIM_COOLDOWN_SEC },
      0,
    );
    expect(stimAfter.enriched).toBe(true);
    expect(stimAfter.nextState.terrariumState!.enclosures[0].bond).toBe(20);

    // Prime Specimen multiplier math (+25% over non-prime)
    const normalMult = getSpecimenHarvestRateMultiplier(
      MEDIUM_SOLAR_SPECIMEN,
      false,
    );
    const primeMult = getSpecimenHarvestRateMultiplier(
      MEDIUM_SOLAR_SPECIMEN,
      true,
    );
    expect(primeMult).toBeCloseTo(
      normalMult * (1 + TERRARIUM_PRIME_HARVEST_BONUS),
      6,
    );

    // Compare passive harvest progress between Bond=0 and Bond=100 (Prime Specimen)
    const baseEnc = state.terrariumState!.enclosures[0];
    const nonPrimeState = {
      ...state.terrariumState!,
      enclosures: [
        { ...baseEnc, vitality: 90, satiation: 90, environmentStability: 90, bond: 0, harvestProgress: 0, pendingHarvestQuantity: 0 },
      ],
    };
    const primeState = {
      ...state.terrariumState!,
      enclosures: [
        {
          ...baseEnc,
          vitality: 90,
          satiation: 90,
          environmentStability: 90,
          bond: TERRARIUM_PRIME_BOND_THRESHOLD,
          harvestProgress: 0,
          pendingHarvestQuantity: 0,
        },
      ],
    };
    expect(isPrimeSpecimen(nonPrimeState.enclosures[0])).toBe(false);
    expect(isPrimeSpecimen(primeState.enclosures[0])).toBe(true);

    const tickedNormal = tickTerrariumState(nonPrimeState, 30, 2).nextState
      .enclosures[0];
    const tickedPrime = tickTerrariumState(primeState, 30, 2).nextState
      .enclosures[0];

    const normalTotalProgress =
      tickedNormal.pendingHarvestQuantity + tickedNormal.harvestProgress;
    const primeTotalProgress =
      tickedPrime.pendingHarvestQuantity + tickedPrime.harvestProgress;
    expect(primeTotalProgress).toBeCloseTo(normalTotalProgress * 1.25, 3);
    expect(tickedNormal.bond).toBeGreaterThan(0);
  });

  it('persists custom specimen nicknames across Terrarium, Inspector lore, and re-podding', () => {
    let state = makeDockedWithTerrarium(1);
    state = {
      ...state,
      storedSpecimens: [SMALL_BIOLUM_SPECIMEN],
    };
    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: SMALL_BIOLUM_SPECIMEN.specimenId,
    }).nextState;

    const renamed = renameTerrariumSpecimen(state, 0, '  Nautie Prime  ');
    expect(renamed.renamed).toBe(true);
    expect(renamed.nickname).toBe('Nautie Prime');
    state = renamed.nextState;

    const housedSpec = state.terrariumState!.enclosures[0].specimen;
    expect(formatSpecimenDisplayName(housedSpec)).toBe('Nautie Prime');
    expect(getSpecimenBehaviorLore(housedSpec.speciesId).length).toBeGreaterThan(
      20,
    );

    // Re-pod back to Stasis Vault preserves nickname
    const repod = repodTerrariumSpecimen(state, 0, 'STASIS_VAULT');
    expect(repod.repodded).toBe(true);
    expect(repod.nextState.storedSpecimens?.[0]?.nickname).toBe('Nautie Prime');
  });

  it('synthesizes Bio-Nutrient Concentrate, Pheromone Stasis Lure, and exotic Bio-Luminescent Liveries', () => {
    let state = makeDockedWithTerrarium(2);
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    state = {
      ...state,
      storedSpecimens: [MEDIUM_SOLAR_SPECIMEN],
      outpostWarehouse: {
        ...state.outpostWarehouse,
        aether_gel: 10,
        hive_resin: 10,
        manta_scale: 10,
        leviathan_spores: 10,
      },
    };
    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    }).nextState;

    // 1) Synthesize & apply Bio-Nutrient Concentrate
    const synthConc = synthesizeTerrariumRecipe(
      state,
      'bio_nutrient_concentrate',
    );
    expect(synthConc.synthesized).toBe(true);
    expect(synthConc.depositedTo).toBe('WAREHOUSE');
    state = synthConc.nextState;
    expect(state.outpostWarehouse[BIO_NUTRIENT_CONCENTRATE_ITEM_ID]).toBe(1);

    state = {
      ...state,
      terrariumState: {
        ...state.terrariumState!,
        enclosures: state.terrariumState!.enclosures.map((e) => ({
          ...e,
          satiation: 25,
          vitality: 30,
          bond: 12,
        })),
      },
    };
    const applied = applyBioNutrientConcentrate(state, 0);
    expect(applied.applied).toBe(true);
    state = applied.nextState;
    expect(state.outpostWarehouse[BIO_NUTRIENT_CONCENTRATE_ITEM_ID]).toBeUndefined();
    expect(state.terrariumState!.enclosures[0].satiation).toBe(100);
    expect(state.terrariumState!.enclosures[0].vitality).toBe(100);
    expect(state.terrariumState!.enclosures[0].bond).toBe(
      12 + TERRARIUM_CONCENTRATE_BOND_GAIN,
    );

    // 2) Synthesize & activate Pheromone Stasis Lure
    const synthLure = synthesizeTerrariumRecipe(state, 'pheromone_lure');
    expect(synthLure.synthesized).toBe(true);
    expect(synthLure.depositedTo).toBe('SHIP_CARGO');
    state = synthLure.nextState;
    const shipWithLure = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    expect(
      shipWithLure.cargo.some((s) => s.itemId === PHEROMONE_LURE_ITEM_ID),
    ).toBe(true);

    const wildlifeCountBefore =
      state.ecology.jellies.length +
      state.ecology.mantas.length +
      state.ecology.nautiluses.length +
      state.ecology.striders.length +
      state.ecology.drifters.length +
      state.ecology.leviathans.length;
    const activated = activatePheromoneLure(state);
    expect(activated.activated).toBe(true);
    expect(activated.attractedCount).toBeGreaterThanOrEqual(1);
    state = activated.nextState;
    expect(state.activePheromoneLure).not.toBeNull();
    expect(state.activePheromoneLure?.durationSeconds).toBe(
      PHEROMONE_LURE_DURATION_SEC,
    );
    expect(state.activePheromoneLure?.rareMorphMultiplier).toBe(
      PHEROMONE_LURE_RARE_MORPH_MULTIPLIER,
    );
    const wildlifeCountAfter =
      state.ecology.jellies.length +
      state.ecology.mantas.length +
      state.ecology.nautiluses.length +
      state.ecology.striders.length +
      state.ecology.drifters.length +
      state.ecology.leviathans.length;
    expect(wildlifeCountAfter).toBeGreaterThan(wildlifeCountBefore);

    // Tick pheromone lure countdown and expiry
    const halfway = tickPheromoneLure(state.activePheromoneLure ?? null, 60);
    expect(halfway?.remainingSeconds).toBeCloseTo(
      PHEROMONE_LURE_DURATION_SEC - 60,
      3,
    );
    const expired = tickPheromoneLure(
      halfway,
      PHEROMONE_LURE_DURATION_SEC + 10,
    );
    expect(expired).toBeNull();

    // 3) Synthesize exotic Bio-Luminescent Ship Liveries & equip in Shipyard
    const synthPrism = synthesizeTerrariumRecipe(state, 'livery_nebula_prism');
    expect(synthPrism.synthesized).toBe(true);
    expect(synthPrism.depositedTo).toBe('LIVERY');
    state = synthPrism.nextState;
    expect(state.terrariumState?.unlockedBioLiveries).toContain('NEBULA_PRISM');

    // Duplicate livery synthesis rejected
    const dupPrism = synthesizeTerrariumRecipe(state, 'livery_nebula_prism');
    expect(dupPrism.synthesized).toBe(false);
    expect(dupPrism.reason).toBe('ALREADY_UNLOCKED');

    const synthEmerald = synthesizeTerrariumRecipe(state, 'livery_void_emerald');
    expect(synthEmerald.synthesized).toBe(true);
    state = synthEmerald.nextState;
    expect(state.terrariumState?.unlockedBioLiveries).toContain('VOID_EMERALD');

    const equipped = setHangarShipLivery(state, activeShip.id, 'NEBULA_PRISM');
    expect(
      getActiveOwnedShip(equipped.hangarShips, equipped.activeShipId).liveryId,
    ).toBe('NEBULA_PRISM');
  });

  it('persists Pass 3 nicknames, bond, active pheromone lure, and synthesized liveries in v21 saves and migrates v20 cleanly', () => {
    expect(CURRENT_SAVE_VERSION).toBe(21);

    let state = makeDockedWithTerrarium(3);
    state = {
      ...state,
      worldTime: 500,
      storedSpecimens: [MEDIUM_SOLAR_SPECIMEN],
      outpostWarehouse: {
        ...state.outpostWarehouse,
        leviathan_spores: 6,
        aether_gel: 6,
        manta_scale: 6,
        hive_resin: 6,
      },
    };
    state = houseSpecimenInTerrarium(state, {
      source: 'STASIS_VAULT',
      specimenId: MEDIUM_SOLAR_SPECIMEN.specimenId,
    }).nextState;
    state = renameTerrariumSpecimen(state, 0, 'Solstice').nextState;
    state = enrichTerrariumSpecimen(state, 0).nextState;
    state = synthesizeTerrariumRecipe(state, 'livery_nebula_prism').nextState;
    state = synthesizeTerrariumRecipe(state, 'pheromone_lure').nextState;
    state = activatePheromoneLure(state).nextState;

    const json = exportSaveJson(state, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    expect(restored.terrariumState?.enclosures[0].specimen.nickname).toBe(
      'Solstice',
    );
    expect(restored.terrariumState?.enclosures[0].bond).toBe(10);
    expect(restored.terrariumState?.enclosures[0].lastBioStimAtWorldTime).toBe(
      500,
    );
    expect(restored.terrariumState?.unlockedBioLiveries).toContain(
      'NEBULA_PRISM',
    );
    expect(restored.activePheromoneLure?.rareMorphMultiplier).toBe(
      PHEROMONE_LURE_RARE_MORPH_MULTIPLIER,
    );

    // Backward-compatible migration from a v20 save lacking bond/nickname/activePheromoneLure
    const rawV20 = JSON.parse(json) as Record<string, unknown>;
    rawV20.saveVersion = 20;
    delete rawV20.activePheromoneLure;
    const rawTerrarium = rawV20.terrariumState as {
      enclosures: Array<Record<string, unknown>>;
    };
    if (rawTerrarium?.enclosures?.[0]) {
      delete rawTerrarium.enclosures[0].bond;
      delete rawTerrarium.enclosures[0].lastBioStimAtWorldTime;
      const rawSpec = rawTerrarium.enclosures[0].specimen as Record<
        string,
        unknown
      >;
      delete rawSpec.nickname;
    }

    const migrated = importSaveJson(JSON.stringify(rawV20));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.data.saveVersion).toBe(21);
    expect(migrated.data.state.terrariumState?.enclosures[0].bond).toBe(0);
    expect(
      migrated.data.state.terrariumState?.enclosures[0].specimen.nickname,
    ).toBeUndefined();
    expect(migrated.data.state.activePheromoneLure).toBeNull();
  });
});
