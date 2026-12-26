import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  BIO_COLOR_VARIANTS,
  createSectorEcology,
  pickBioColorVariant,
  spawnDebugBioNearShip,
  updateSectorEcology,
} from '../ecology';
import { findActiveScoopCandidate } from '../harvesting';
import {
  createSectorPhenomenaState,
  spawnDebugPhenomenaNearShip,
  updateSectorPhenomena,
} from '../phenomena';
import { SeededRng } from '../prng';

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

  it('assigns weighted colour variants to non-hostile life and boosts rare/apex harvest yields', () => {
    const rng = new SeededRng(1337);
    const counts = { COMMON: 0, UNCOMMON: 0, RARE: 0, APEX: 0 };
    for (let i = 0; i < 2000; i++) {
      const v = pickBioColorVariant('VOID_LEVIATHAN', rng);
      counts[v.rarity] += 1;
    }
    expect(counts.COMMON).toBeGreaterThan(counts.UNCOMMON);
    expect(counts.UNCOMMON).toBeGreaterThan(counts.RARE);
    expect(counts.RARE).toBeGreaterThan(counts.APEX);
    expect(counts.APEX).toBeGreaterThan(0);

    // Ensure APEX Void Leviathan surfaces its label, colour, and 2.5x yieldMultiplier in harvesting
    const base = createUniverseState('BIO-VARIANT-HARVEST-01');
    const sector = getCurrentSector(base);
    const apex = BIO_COLOR_VARIANTS.VOID_LEVIATHAN.find((v) => v.rarity === 'APEX')!;
    const eco = spawnDebugBioNearShip(base.ecology, sector, base.ship, base.worldTime);
    const lev = {
      ...eco.leviathans[0],
      colorVariantId: apex.id,
      variantLabel: apex.label,
      variantRarity: apex.rarity,
      primaryColor: apex.primaryColor,
      accentColor: apex.accentColor,
    };
    const cand = findActiveScoopCandidate(
      base.globalSeed,
      sector,
      { ...eco, leviathans: [lev] },
      base.phenomenaState,
      lev.x,
      lev.y,
      base.worldTime,
    );
    expect(cand).not.toBeNull();
    expect(cand?.sourceName).toContain('Astral');
    expect(cand?.accentColor).toBe(apex.accentColor);
    expect(cand?.yieldMultiplier).toBe(apex.yieldMultiplier);
  });
});
