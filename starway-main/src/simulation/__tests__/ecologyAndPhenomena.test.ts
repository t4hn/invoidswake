import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  createSectorEcology,
  spawnDebugBioNearShip,
  updateSectorEcology,
} from '../ecology';
import {
  createSectorPhenomenaState,
  spawnDebugPhenomenaNearShip,
  updateSectorPhenomena,
} from '../phenomena';

describe('Spaceborne Ecology & Cosmic Phenomena Simulation', () => {
  it('spawns deterministic sector ecology and logs proximity sightings near ship', () => {
    const base = createUniverseState('ECOLOGY-TEST-01');
    const sector = getCurrentSector(base);

    const ecoA = createSectorEcology(sector, 0);
    const ecoB = createSectorEcology(sector, 0);
    expect(ecoA.leviathans.length).toBe(ecoB.leviathans.length);
    expect(ecoA.mantas.length).toBe(ecoB.mantas.length);

    // Spawn debug lifeforms right near the ship and step ecology to trigger sighting
    const spawnedEco = spawnDebugBioNearShip(
      base.ecology,
      sector,
      base.ship,
      base.worldTime,
    );
    expect(
      spawnedEco.leviathans.length +
        spawnedEco.mantas.length +
        spawnedEco.swarmerClusters.length +
        spawnedEco.jellies.length,
    ).toBeGreaterThan(0);

    const tick = updateSectorEcology(
      spawnedEco,
      sector,
      base.ship,
      base.worldTime,
      0.05,
      1.0,
    );
    expect(tick.nextEcology.sectorKey).toBe(sector.key);
    expect(tick.newlySightedSpecies.length).toBeGreaterThan(0);
  });

  it('spawns cosmic phenomena and comets, evaluates live orbits, and detects proximity sightings', () => {
    const base = createUniverseState('PHENOMENA-TEST-01');
    const sector = getCurrentSector(base);

    const phenA = createSectorPhenomenaState(sector, 0);
    const phenB = createSectorPhenomenaState(sector, 0);
    expect(phenA.activePhenomena.length).toBe(phenB.activePhenomena.length);

    const { nextState, spawnedLabel } = spawnDebugPhenomenaNearShip(base);
    expect(spawnedLabel.length).toBeGreaterThan(0);
    expect(nextState.phenomenaState.activePhenomena.length).toBeGreaterThan(0);
    expect(nextState.phenomenaState.activeComets.length).toBeGreaterThan(0);

    const spawnedPhen = nextState.phenomenaState.activePhenomena[0];
    // Move ship within scanRadius of the spawned phenomenon to verify proximity sighting
    const nearShip = {
      ...nextState.ship,
      x: spawnedPhen.x + 120,
      y: spawnedPhen.y,
    };
    const tick = updateSectorPhenomena(
      nextState.phenomenaState,
      getCurrentSector(nextState),
      nearShip,
      nextState.worldTime + 1,
      0.05,
      false,
      1.0,
    );

    expect(tick.nextState.liveComets.length).toBeGreaterThan(0);
    expect(tick.newlySightedPhenomena.length).toBeGreaterThan(0);
    expect(tick.newlySightedPhenomena[0].kind).toBe(spawnedPhen.kind);
  });
});
