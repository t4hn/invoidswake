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
  calibrateTerrariumHabitat,
  canHouseSpecimenAtTerrariumLevel,
  collectAllTerrariumHarvests,
  collectTerrariumHarvest,
  feedTerrariumSpecimen,
  getRequiredTerrariumLevelForSpecimen,
  getSpecimenDietSpec,
  getSpecimenHarvestItemId,
  getTerrariumCapacityForLevel,
  getTerrariumMoodStatus,
  houseSpecimenInTerrarium,
  repodTerrariumSpecimen,
  TERRARIUM_DORMANT_FLOOR,
  tickTerrariumState,
} from '../terrarium';
import { STASIS_SPECIMEN_POD_ITEM_ID } from '../xenobiology';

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

  it('persists Bio Terrarium state in v20 saves and migrates v19 saves cleanly', () => {
    expect(CURRENT_SAVE_VERSION).toBe(20);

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
