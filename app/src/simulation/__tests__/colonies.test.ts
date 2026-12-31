import { describe, expect, it } from 'vitest';
import {
  canEstablishColony,
  canUpgradeColony,
  COLONY_FOUNDING_DURATION_SECONDS,
  COLONY_SHUTTLE_TIER1_HULLS,
  deliverManualColonySupply,
  establishColony,
  getColonyKey,
  getManualColonyDeliveryOffer,
  isColonyEstablishing,
  renameColony,
  setColonySupplySettings,
  tickColoniesAndShuttles,
  tickColonyFoundingTimers,
  upgradeColony,
} from '../colonies';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  hydrateSaveData,
  loadFallbackOptions,
  migrateSaveData,
  serializeSaveData,
} from '../storage';
import type { PlanetData, UniverseState } from '../../types/universe';

function makeHabitablePlanet(
  overrides: Partial<PlanetData> = {},
): PlanetData {
  return {
    id: 'planet-hab-1',
    name: 'Aurelia IV',
    seed: 123456,
    category: 'VERDANT',
    radius: 64,
    gravitySphereRadius: 240,
    orbitRadius: 900,
    orbitSpeed: 0.002,
    initialAngle: 0.4,
    color: '#22C55E',
    secondaryColor: '#15803D',
    atmosphereColor: '#34D399',
    hasRings: false,
    ringBands: [],
    ringTilt: 0,
    moons: [],
    ...overrides,
  };
}

function makeColonizableState(): {
  state: UniverseState;
  planet: PlanetData;
  q: number;
  r: number;
} {
  let state = createUniverseState('COLONY-TEST-SEED');
  const q = state.currentGridX;
  const r = state.currentGridY;
  const sector = getCurrentSector(state);
  const planet = makeHabitablePlanet();
  const nextSector = {
    ...sector,
    planets: [planet],
  };

  state = {
    ...state,
    credits: 5000,
    homeBase: {
      q,
      r,
      stationName: 'Helios Anchorage',
      planetIndex: 0,
    },
    sectors: {
      ...state.sectors,
      [sector.key]: nextSector,
    },
    scannedBodies: {
      ...state.scannedBodies,
      [sector.key]: [planet.id],
    },
    stationDecks: {
      ...state.stationDecks,
      HYDROPONICS: 1,
    },
    outpostWarehouse: {
      structural_plating: 10,
      reinforced_alloy: 10,
      conduit_coil: 10,
      avionics_core: 10,
      quantum_crystal: 10,
      water_ice: 20,
      lumen_kelp: 5,
      cinder_mint: 5,
      astral_orchid: 5,
    },
  };

  return { state, planet, q, r };
}

describe('Planetary Colonies & Crop-Driven Supply Shuttles', () => {
  it('requires Hydroponics Deck, claimed sector, scanned habitable planet, and crops to establish', () => {
    const { state, planet, q, r } = makeColonizableState();

    // Non-habitable planet blocked
    const barren = makeHabitablePlanet({ id: 'barren-1', category: 'VOLCANIC' });
    expect(canEstablishColony(state, q, r, barren).reason).toBe('NOT_HABITABLE');

    // Hydroponics Deck required
    const noHydro: UniverseState = {
      ...state,
      stationDecks: { ...state.stationDecks, HYDROPONICS: 0 },
    };
    expect(canEstablishColony(noHydro, q, r, planet).reason).toBe(
      'HYDROPONICS_REQUIRED',
    );

    // Unscanned planet blocked
    const unscanned: UniverseState = { ...state, scannedBodies: {} };
    expect(canEstablishColony(unscanned, q, r, planet).reason).toBe(
      'PLANET_UNSCANNED',
    );

    // Missing crops blocked
    const noCrops: UniverseState = {
      ...state,
      outpostWarehouse: {
        ...state.outpostWarehouse,
        lumen_kelp: 0,
        cinder_mint: 0,
        astral_orchid: 0,
      },
    };
    expect(canEstablishColony(noCrops, q, r, planet).reason).toBe(
      'INSUFFICIENT_CROPS',
    );

    // Valid state succeeds
    expect(canEstablishColony(state, q, r, planet).ok).toBe(true);
  });

  it('establishes a Tier I colony with a founding timegate and free Tier I cargo shuttle', () => {
    const { state, planet, q, r } = makeColonizableState();
    const res = establishColony(state, q, r, planet, 'Greenhaven');
    const cKey = getColonyKey(q, r, planet.id);

    expect(res.established).toBe(true);
    expect(res.colony).not.toBeNull();
    expect(res.colony!.name).toBe('Greenhaven');
    expect(res.colony!.tier).toBe(1);
    expect(res.colony!.biomeRole).toBe('AGRARIAN');
    expect(isColonyEstablishing(res.colony!)).toBe(true);
    expect(res.colony!.foundingRemainingSeconds).toBe(
      COLONY_FOUNDING_DURATION_SECONDS,
    );
    expect(res.colony!.thrivingRemainingSeconds).toBe(0);
    expect(COLONY_SHUTTLE_TIER1_HULLS).toContain(res.colony!.shuttleHullType);

    // Upgrades are blocked while establishing
    expect(canUpgradeColony(res.nextState, cKey).reason).toBe('ESTABLISHING');

    // Deducted 1 standard lumen_kelp and credits
    expect(res.nextState.outpostWarehouse.lumen_kelp).toBe(4);
    expect(res.nextState.credits).toBe(state.credits - 350);

    // Completing the founding timer activates Thriving
    const completedColonies = tickColonyFoundingTimers(
      res.nextState.planetaryColonies,
      COLONY_FOUNDING_DURATION_SECONDS,
    )!;
    expect(isColonyEstablishing(completedColonies[cKey])).toBe(false);
    expect(completedColonies[cKey].thrivingRemainingSeconds).toBeGreaterThan(0);
  });

  it('does NOT launch supply shuttles when Station Warehouse has no crops, and launches when crops are stocked', () => {
    const { state, planet, q, r } = makeColonizableState();
    const est = establishColony(state, q, r, planet);
    const cKey = getColonyKey(q, r, planet.id);
    const sector = getCurrentSector(est.nextState);

    // Mark founding complete, drain Thriving timer, and empty all crops from Warehouse
    const hungryColony = {
      ...est.nextState.planetaryColonies![cKey],
      foundingRemainingSeconds: 0,
      thrivingRemainingSeconds: 0,
    };

    const emptyCropTick = tickColoniesAndShuttles({
      colonies: { [cKey]: hungryColony },
      shuttles: [],
      warehouse: {},
      credits: est.nextState.credits,
      currentSector: sector,
      homeBase: est.nextState.homeBase,
      claimedTerritories: est.nextState.claimedTerritories,
      worldTime: 100,
      dt: 1.0,
      didWarp: false,
    });

    // No crops in warehouse -> no shuttle launches!
    expect(emptyCropTick.shuttles).toHaveLength(0);
    expect(emptyCropTick.colonies[cKey].thrivingRemainingSeconds).toBe(0);

    // Protect Rare/Golden crops by default (allowPremiumCrops === false)
    const rareOnlyTick = tickColoniesAndShuttles({
      colonies: { [cKey]: hungryColony },
      shuttles: [],
      warehouse: { lumen_kelp_golden: 2 },
      credits: est.nextState.credits,
      currentSector: sector,
      homeBase: est.nextState.homeBase,
      claimedTerritories: est.nextState.claimedTerritories,
      worldTime: 101,
      dt: 1.0,
      didWarp: false,
    });
    expect(rareOnlyTick.shuttles).toHaveLength(0);
    expect(rareOnlyTick.warehouse.lumen_kelp_golden).toBe(2);

    // Now stock a STANDARD crop in Warehouse -> shuttle launches and deducts 1 crop!
    let tickRes = tickColoniesAndShuttles({
      colonies: { [cKey]: hungryColony },
      shuttles: [],
      warehouse: { lumen_kelp: 2 },
      credits: est.nextState.credits,
      currentSector: sector,
      homeBase: est.nextState.homeBase,
      claimedTerritories: est.nextState.claimedTerritories,
      worldTime: 102,
      dt: 0.5,
      didWarp: false,
    });

    expect(tickRes.shuttles).toHaveLength(1);
    expect(tickRes.shuttles[0].phase).toBe('TO_PLANET');
    expect(tickRes.shuttles[0].carriedCropItemId).toBe('lumen_kelp');
    expect(tickRes.warehouse.lumen_kelp).toBe(1);

    // Simulate shuttle completing transit -> unloading -> returning to station
    let t = 102.5;
    for (let i = 0; i < 60; i++) {
      t += 0.5;
      tickRes = tickColoniesAndShuttles({
        colonies: tickRes.colonies,
        shuttles: tickRes.shuttles,
        warehouse: tickRes.warehouse,
        credits: tickRes.credits,
        currentSector: sector,
        homeBase: est.nextState.homeBase,
        claimedTerritories: est.nextState.claimedTerritories,
        worldTime: t,
        dt: 0.5,
        didWarp: false,
      });
    }

    // Colony should now be Thriving and have recorded the delivery
    expect(tickRes.colonies[cKey].thrivingRemainingSeconds).toBeGreaterThan(0);
    expect(tickRes.colonies[cKey].totalDeliveries).toBeGreaterThanOrEqual(2);
  });

  it('supports manual crop deliveries from ship cargo while orbit-synced (only after founding completes)', () => {
    const { state, planet, q, r } = makeColonizableState();
    const est = establishColony(state, q, r, planet);
    const cKey = getColonyKey(q, r, planet.id);

    // Place ship in orbit sync with the colonized planet carrying 2 lumen_kelp
    const activeShip = est.nextState.hangarShips.find(
      (s) => s.id === est.nextState.activeShipId,
    )!;
    const establishingOrbitState: UniverseState = {
      ...est.nextState,
      ship: {
        ...est.nextState.ship,
        isDocked: false,
        orbitSyncPlanetId: planet.id,
        orbitSyncPlanetName: planet.name,
      },
      hangarShips: est.nextState.hangarShips.map((s) =>
        s.id === activeShip.id
          ? { ...s, cargo: [{ itemId: 'lumen_kelp', quantity: 2 }] }
          : s,
      ),
    };

    // Blocked while establishing (no speed-ups)
    expect(getManualColonyDeliveryOffer(establishingOrbitState)).toBeNull();

    // Once established, manual delivery offer appears
    const inOrbitState: UniverseState = {
      ...establishingOrbitState,
      planetaryColonies: {
        ...establishingOrbitState.planetaryColonies,
        [cKey]: {
          ...establishingOrbitState.planetaryColonies![cKey],
          foundingRemainingSeconds: 0,
          thrivingRemainingSeconds: 0,
        },
      },
    };

    const offer = getManualColonyDeliveryOffer(inOrbitState);
    expect(offer).not.toBeNull();
    expect(offer!.colonyKey).toBe(cKey);
    expect(offer!.cropItemId).toBe('lumen_kelp');

    const delivered = deliverManualColonySupply(inOrbitState, cKey);
    expect(delivered.delivered).toBe(true);
    expect(delivered.nextState.credits).toBe(
      inOrbitState.credits + offer!.bonusCredits,
    );
    expect(
      delivered.nextState.planetaryColonies![cKey].thrivingRemainingSeconds,
    ).toBeGreaterThan(0);
    const updatedShip = delivered.nextState.hangarShips.find(
      (s) => s.id === activeShip.id,
    )!;
    expect(updatedShip.cargo[0].quantity).toBe(1);
  });

  it('upgrades colonies through Tier II and III, renames, toggles settings, and persists in saves', () => {
    const { state, planet, q, r } = makeColonizableState();
    const est = establishColony(state, q, r, planet);
    const cKey = getColonyKey(q, r, planet.id);

    // Finish founding before upgrading
    const establishedState: UniverseState = {
      ...est.nextState,
      planetaryColonies: tickColonyFoundingTimers(
        est.nextState.planetaryColonies,
        COLONY_FOUNDING_DURATION_SECONDS,
      ),
    };

    const up2 = upgradeColony(establishedState, cKey);
    expect(up2.upgraded).toBe(true);
    expect(up2.colony!.tier).toBe(2);

    const up3 = upgradeColony(up2.nextState, cKey);
    expect(up3.upgraded).toBe(true);
    expect(up3.colony!.tier).toBe(3);

    let finalState = renameColony(up3.nextState, cKey, 'New Eden');
    finalState = setColonySupplySettings(finalState, cKey, {
      autoSupply: false,
      allowPremiumCrops: true,
    });

    const saved = serializeSaveData(finalState, loadFallbackOptions());
    const migrated = migrateSaveData(saved);
    expect(migrated).not.toBeNull();
    const { state: restored } = hydrateSaveData(migrated!);

    expect(restored.planetaryColonies?.[cKey]).toBeDefined();
    expect(restored.planetaryColonies![cKey].name).toBe('New Eden');
    expect(restored.planetaryColonies![cKey].tier).toBe(3);
    expect(restored.planetaryColonies![cKey].autoSupply).toBe(false);
    expect(restored.planetaryColonies![cKey].allowPremiumCrops).toBe(true);
  });
});
