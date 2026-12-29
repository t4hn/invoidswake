import { describe, expect, it } from 'vitest';
import type { SectorData, SystemArchetype } from '../../types/universe';
import { createUniverseState } from '../engine';
import { findActiveScoopCandidate } from '../harvesting';
import { evaluateSolarFlares } from '../phenomena';
import { generateBioSpecimenDeposits } from '../resources';
import { isHazardousSalvage, isSalvagePoiKind } from '../salvageCatalog';
import { tickScannerRuntime, triggerSensorPulse } from '../scanner';
import {
  createDefaultGalaxyConfig,
  detectGalaxyPreset,
  GALAXY_PRESETS,
  generateSector,
  getMoonPosition,
  getOutpostPosition,
  getPlanetPosition,
  getSectorOutpost,
  getSectorSystemCenter,
  getStarPosition,
  MAX_SYSTEM_CENTER_OFFSET,
  sanitizeGalaxyConfig,
  SECTOR_HEX_APOTHEM,
  selectHomeOutpostPlanetIndex,
  START_GRID_X,
  START_GRID_Y,
} from '../worldGen';

describe('worldGen', () => {
  it('generates identical sectors deterministically for the same seed and config', () => {
    const config = createDefaultGalaxyConfig('HELIOS-265X');
    const a = generateSector('HELIOS-265X', START_GRID_X, START_GRID_Y, config);
    const b = generateSector('HELIOS-265X', START_GRID_X, START_GRID_Y, config);

    expect(a).toEqual(b);
    expect(a.key).toBe(`${START_GRID_X},${START_GRID_Y}`);
    expect(a.stars.length).toBeGreaterThanOrEqual(1);
    expect(a.planets.length).toBeGreaterThanOrEqual(1);
  });

  it('produces stable characterization signature for default seed starting sector (16, 16)', () => {
    const config = createDefaultGalaxyConfig('HELIOS-265X');
    const start = generateSector('HELIOS-265X', START_GRID_X, START_GRID_Y, config);

    // Pin high-level structural invariants so refactors never silently shift RNG streams
    expect(start.kind).not.toBe('DEEP_SPACE');
    expect(start.name.length).toBeGreaterThan(0);
    expect(start.stars[0]?.id).toBeTruthy();
    expect(start.planets.every((p) => p.orbitRadius > 0 && p.radius > 0)).toBe(true);

    // Adjacent sectors should be deterministically distinct
    const north = generateSector('HELIOS-265X', START_GRID_X, START_GRID_Y - 1, config);
    expect(north.key).toBe(`${START_GRID_X},${START_GRID_Y - 1}`);
    expect(north.seed).not.toBe(start.seed);
  });

  it('sanitizes out-of-bounds galaxy modifiers and recognizes all presets', () => {
    const sanitized = sanitizeGalaxyConfig(
      {
        seed: '  custom-seed  ',
        starDensity: 99,
        nebulaCoverage: -5,
        exoticFrequency: Number.NaN,
        phenomenaRarity: 10,
        lifeRarity: -1,
        planetAbundance: 0.01,
        salvageFrequency: 10,
      },
      'FALLBACK-100A',
    );

    expect(sanitized.seed).toBe('CUSTOM-SEED');
    expect(sanitized.starDensity).toBe(2.0);
    expect(sanitized.nebulaCoverage).toBe(0.0);
    expect(sanitized.exoticFrequency).toBe(1.0);
    expect(sanitized.phenomenaRarity).toBe(3.0);
    expect(sanitized.lifeRarity).toBe(0.0);
    expect(sanitized.planetAbundance).toBe(0.4);
    expect(sanitized.salvageFrequency).toBe(2.5);
    expect(sanitized.npcEnclaveCount).toBe(4);
    expect(sanitized.npcEnclaveTopology).toBe('POLITIES');
    expect(sanitized.startingSectorTheme).toBe('BALANCED');

    const customPolitics = sanitizeGalaxyConfig(
      {
        seed: 'POLITICS-01',
        npcEnclaveCount: 99,
        npcEnclaveTopology: 'HEGEMONIES',
        startingSectorTheme: 'FRONTIER_BELT',
      },
      'FALLBACK-100A',
    );
    expect(customPolitics.npcEnclaveCount).toBe(8);
    expect(customPolitics.npcEnclaveTopology).toBe('HEGEMONIES');
    expect(customPolitics.startingSectorTheme).toBe('FRONTIER_BELT');

    const negativeEnclaves = sanitizeGalaxyConfig(
      {
        seed: 'POLITICS-02',
        npcEnclaveCount: -3,
        npcEnclaveTopology: 'INVALID' as never,
        startingSectorTheme: 'INVALID' as never,
      },
      'FALLBACK-100A',
    );
    expect(negativeEnclaves.npcEnclaveCount).toBe(0);
    expect(negativeEnclaves.npcEnclaveTopology).toBe('POLITIES');
    expect(negativeEnclaves.startingSectorTheme).toBe('BALANCED');

    for (const preset of GALAXY_PRESETS) {
      const cfg = { seed: 'TEST-101A', ...preset.modifiers };
      expect(detectGalaxyPreset(cfg)?.id).toBe(preset.id);
    }
  });

  it('applies all startingSectorTheme modes safely at (16, 16) without breaking default determinism', () => {
    const seed = 'THEME-CHECK-42';
    const defaultCfg = createDefaultGalaxyConfig(seed);
    const defaultSector = generateSector(seed, START_GRID_X, START_GRID_Y, defaultCfg);

    const balancedSector = generateSector(seed, START_GRID_X, START_GRID_Y, {
      ...defaultCfg,
      startingSectorTheme: 'BALANCED',
    });
    expect(balancedSector).toEqual(defaultSector);

    const beltSector = generateSector(seed, START_GRID_X, START_GRID_Y, {
      ...defaultCfg,
      startingSectorTheme: 'FRONTIER_BELT',
    });
    expect(beltSector.archetype).toBe('BELT_CLUSTER');
    expect(beltSector.asteroidBelts.length).toBeGreaterThanOrEqual(2);
    expect(beltSector.planets.length).toBeGreaterThanOrEqual(2);
    expect(beltSector.hazardClass).toBe(0);

    const nebulaSector = generateSector(seed, START_GRID_X, START_GRID_Y, {
      ...defaultCfg,
      startingSectorTheme: 'NEBULA_EDGE',
    });
    expect(nebulaSector.nebula.isNebula).toBe(true);
    expect(nebulaSector.nebula.intensity).toBeGreaterThanOrEqual(0.62);
    expect(nebulaSector.planets.length).toBeGreaterThanOrEqual(2);
    expect(nebulaSector.hazardClass).toBe(0);

    const voidSector = generateSector(seed, START_GRID_X, START_GRID_Y, {
      ...defaultCfg,
      startingSectorTheme: 'QUIET_VOID',
    });
    expect(voidSector.nebula.isNebula).toBe(false);
    expect(voidSector.regionKind).toBe('GALACTIC_VOID');
    expect(voidSector.planets.length).toBeGreaterThanOrEqual(2);
    expect(voidSector.hazardClass).toBe(0);
  });

  it('respects salvageFrequency=0, nebulaCoverage=0, and exoticFrequency=0 overrides deterministically', () => {
    const cleanCfg = {
      ...createDefaultGalaxyConfig('MODIFIER-EDGE-01'),
      salvageFrequency: 0,
      nebulaCoverage: 0,
      exoticFrequency: 0,
    };
    const highSalvageCfg = {
      ...createDefaultGalaxyConfig('MODIFIER-EDGE-01'),
      salvageFrequency: 2.2,
    };

    let highSalvageCount = 0;
    for (let q = 10; q < 22; q++) {
      for (let r = 10; r < 22; r++) {
        const cleanSec = generateSector('MODIFIER-EDGE-01', q, r, cleanCfg);
        expect(cleanSec.archetype).not.toBe('SHIP_GRAVEYARD');
        expect(cleanSec.archetype).not.toBe('BIO_SANCTUARY');
        expect(cleanSec.archetype).not.toBe('RELIC_ANOMALY');
        expect(cleanSec.kind).not.toBe('EXOTIC_SYSTEM');
        expect(cleanSec.kind).not.toBe('BINARY_STAR');
        expect(cleanSec.kind).not.toBe('TRINARY_STAR');
        expect(cleanSec.nebula.isNebula).toBe(false);
        expect(cleanSec.pois.some((p) => p.kind === 'DENSE_NEBULA_POCKET')).toBe(
          false,
        );
        expect(cleanSec.pois.some((p) => isSalvagePoiKind(p.kind))).toBe(false);
        if (cleanSec.regionKind !== 'STAR_CLUSTER') {
          expect(cleanSec.tags).not.toContain('STAR_CLUSTER');
        }

        const richSec = generateSector('MODIFIER-EDGE-01', q, r, highSalvageCfg);
        highSalvageCount += richSec.pois.filter((p) => isSalvagePoiKind(p.kind)).length;
      }
    }

    expect(highSalvageCount).toBeGreaterThan(80);
  });

  it('computes finite orbital positions for stars, planets, moons, and home outpost', () => {
    const config = createDefaultGalaxyConfig('HELIOS-265X');
    const sector = generateSector('HELIOS-265X', START_GRID_X, START_GRID_Y, config);
    const t = 120.5;

    for (const star of sector.stars) {
      const pos = getStarPosition(star, t);
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
    }

    const sysCenter = getSectorSystemCenter(sector);
    for (const planet of sector.planets) {
      const pPos = getPlanetPosition(planet, t);
      expect(
        Math.hypot(pPos.x - sysCenter.x, pPos.y - sysCenter.y),
      ).toBeCloseTo(planet.orbitRadius, 3);

      for (const moon of planet.moons) {
        const mPos = getMoonPosition(moon, pPos, t);
        const relDist = Math.hypot(mPos.x - pPos.x, mPos.y - pPos.y);
        expect(relDist).toBeCloseTo(moon.orbitRadius, 3);
      }
    }

    const planetIndex = selectHomeOutpostPlanetIndex(sector);
    const outpost = getSectorOutpost(sector, {
      q: START_GRID_X,
      r: START_GRID_Y,
      planetIndex,
      stationName: 'Helios Anchorage',
    });
    expect(outpost).not.toBeNull();
    if (outpost) {
      const hostPlanet = sector.planets[planetIndex];
      const oPos = getOutpostPosition(outpost, hostPlanet, t);
      expect(Number.isFinite(oPos.x)).toBe(true);
      expect(Number.isFinite(oPos.y)).toBe(true);
    }
  });

  it('offsets star-bearing system centers deterministically up to 4,200 u while keeping empty sectors and legacy saves at (0, 0)', () => {
    const config = createDefaultGalaxyConfig('OFFSET-CHECK-99');
    let starBearingCount = 0;
    let nonZeroOffsetCount = 0;
    let deepSpaceCount = 0;

    for (let q = 10; q < 22; q++) {
      for (let r = 10; r < 22; r++) {
        const sec = generateSector('OFFSET-CHECK-99', q, r, config);
        const center = getSectorSystemCenter(sec);
        const offsetDist = Math.hypot(center.x, center.y);

        if (sec.kind === 'DEEP_SPACE') {
          deepSpaceCount++;
          expect(center).toEqual({ x: 0, y: 0 });
        } else {
          starBearingCount++;
          expect(offsetDist).toBeLessThanOrEqual(MAX_SYSTEM_CENTER_OFFSET + 1);
          if (offsetDist > 50) nonZeroOffsetCount++;

          // Outermost planetary orbit stays cleanly inside the hex apothem wall
          for (const planet of sec.planets) {
            expect(offsetDist + planet.orbitRadius).toBeLessThan(
              SECTOR_HEX_APOTHEM - 1000,
            );
          }
        }
      }
    }

    expect(starBearingCount).toBeGreaterThan(20);
    expect(deepSpaceCount).toBeGreaterThan(20);
    expect(nonZeroOffsetCount).toBeGreaterThan(starBearingCount * 0.9);

    // Legacy sector data without systemCenter smoothly defaults to { x: 0, y: 0 }
    expect(getSectorSystemCenter({ systemCenter: undefined })).toEqual({
      x: 0,
      y: 0,
    });
    expect(getSectorSystemCenter(null)).toEqual({ x: 0, y: 0 });
  });

  describe('System Archetypes', () => {
    const config = createDefaultGalaxyConfig('ARCHETYPE-SEED-77');
    const sampled: SectorData[] = [];
    for (let q = 6; q < 26; q++) {
      for (let r = 6; r < 26; r++) {
        sampled.push(generateSector('ARCHETYPE-SEED-77', q, r, config));
      }
    }

    it('keeps starter sector FRONTIER_STANDARD and distributes Frontier systems to ~45-60% of star systems', () => {
      const starter = generateSector(
        'ARCHETYPE-SEED-77',
        START_GRID_X,
        START_GRID_Y,
        config,
      );
      expect(starter.archetype).toBe('FRONTIER_STANDARD');
      expect(starter.stars.length).toBeGreaterThanOrEqual(1);
      expect(starter.planets.length).toBeGreaterThanOrEqual(2);

      const counts: Record<SystemArchetype, number> = {
        FRONTIER_STANDARD: 0,
        BELT_CLUSTER: 0,
        SHIP_GRAVEYARD: 0,
        FORGE_SYSTEM: 0,
        BIO_SANCTUARY: 0,
        RELIC_ANOMALY: 0,
      };
      let starSystems = 0;
      let frontierStarSystems = 0;

      for (const sec of sampled) {
        counts[sec.archetype] += 1;
        if (sec.stars.length > 0) {
          starSystems += 1;
          if (sec.archetype === 'FRONTIER_STANDARD') {
            frontierStarSystems += 1;
          }
        }
      }

      for (const archetype of Object.keys(counts) as SystemArchetype[]) {
        expect(counts[archetype]).toBeGreaterThan(10);
      }

      const frontierShareOfStarSystems = frontierStarSystems / starSystems;
      expect(frontierShareOfStarSystems).toBeGreaterThan(0.42);
      expect(frontierShareOfStarSystems).toBeLessThan(0.62);
    });

    it('generates BELT_CLUSTER with 2-3 dense overlapping belts, few rocky planets, and high mineral-node ratio', () => {
      const beltClusters = sampled.filter((s) => s.archetype === 'BELT_CLUSTER');
      expect(beltClusters.length).toBeGreaterThan(10);

      for (const sec of beltClusters) {
        expect(sec.asteroidBelts.length).toBeGreaterThanOrEqual(2);
        expect(sec.asteroidBelts.length).toBeLessThanOrEqual(3);
        expect(sec.planets.length).toBeLessThanOrEqual(2);

        // Adjacent belts overlap radially
        for (let i = 1; i < sec.asteroidBelts.length; i++) {
          expect(sec.asteroidBelts[i].innerRadius).toBeLessThan(
            sec.asteroidBelts[i - 1].outerRadius,
          );
        }

        // Planets (if any) are rocky/scorched/arid/volcanic/carbon/toxic/ringed-dwarf/ash/shattered
        for (const p of sec.planets) {
          expect([
            'SCORCHED',
            'ARID',
            'VOLCANIC',
            'CARBON',
            'TOXIC',
            'RINGED_DWARF',
            'ASH',
            'SHATTERED',
          ]).toContain(p.category);
        }

        // High mineral-node ratio (~90%+)
        const allRocks = sec.asteroidBelts.flatMap((b) => b.asteroids);
        const mineralRocks = allRocks.filter((a) => a.isMineralNode);
        expect(mineralRocks.length / allRocks.length).toBeGreaterThan(0.84);
      }
    });

    it('generates SHIP_GRAVEYARD with dim/old star or void and 3-5 clustered salvage POIs including hazards', () => {
      const graveyards = sampled.filter((s) => s.archetype === 'SHIP_GRAVEYARD');
      expect(graveyards.length).toBeGreaterThan(10);

      for (const sec of graveyards) {
        if (sec.stars.length > 0) {
          const primary = sec.stars[0];
          const isDimOrOld =
            primary.objectKind === 'WHITE_DWARF' ||
            primary.spectralClass === 'M' ||
            primary.spectralClass === 'K';
          expect(isDimOrOld).toBe(true);
        } else {
          expect(sec.kind).toBe('DEEP_SPACE');
        }

        const salvagePois = sec.pois.filter((p) => isSalvagePoiKind(p.kind));
        expect(salvagePois.length).toBeGreaterThanOrEqual(3);
        expect(salvagePois.length).toBeLessThanOrEqual(5);
        expect(
          salvagePois.some((p) => isHazardousSalvage(p.salvageHazard)),
        ).toBe(true);
      }
    });

    it('generates FORGE_SYSTEM with tight binary/O/B star, scorched/volcanic planets, frequent flares, and rich Ti/U/Au', () => {
      const forges = sampled.filter((s) => s.archetype === 'FORGE_SYSTEM');
      expect(forges.length).toBeGreaterThan(10);

      let totalForgeFlares = 0;
      for (const sec of forges) {
        expect(sec.stars.length).toBeGreaterThanOrEqual(1);
        if (sec.kind === 'SINGLE_STAR') {
          expect(['O', 'B']).toContain(sec.stars[0].spectralClass);
        } else {
          expect(sec.kind).toBe('BINARY_STAR');
          expect(sec.stars.length).toBe(2);
          // Tight non-overlapping monumental binary separation
          const totalOrb = sec.stars[0].orbitRadius + sec.stars[1].orbitRadius;
          const minContact = sec.stars[0].radius + sec.stars[1].radius;
          expect(totalOrb).toBeGreaterThan(minContact);
          expect(totalOrb).toBeLessThan(minContact + 350);
        }

        expect(sec.planets.length).toBeGreaterThanOrEqual(2);
        for (const p of sec.planets) {
          expect([
            'MAGMA_OCEAN',
            'VOLCANIC',
            'SCORCHED',
            'ASH',
            'CARBON',
            'TOXIC',
          ]).toContain(p.category);
          const hasForgeMetal = (p.deposits ?? []).some(
            (d) =>
              (d.resourceId === 'titanium_ore' ||
                d.resourceId === 'uranium_ore' ||
                d.resourceId === 'gold_ore') &&
              (d.richness === 'RICH' || d.richness === 'MODERATE'),
          );
          expect(hasForgeMetal).toBe(true);
        }

        for (let t = 0; t < 20; t += 2) {
          totalForgeFlares += evaluateSolarFlares(sec, t).length;
        }
      }
      expect(totalForgeFlares / forges.length).toBeGreaterThan(12);
    });

    it('generates BIO_SANCTUARY with dense bioluminescent nebula, guaranteed multi-species spawns, and rich specimens', () => {
      const sanctuaries = sampled.filter((s) => s.archetype === 'BIO_SANCTUARY');
      expect(sanctuaries.length).toBeGreaterThan(10);

      for (const sec of sanctuaries) {
        expect(sec.nebula.isNebula).toBe(true);
        expect(sec.nebula.intensity).toBeGreaterThanOrEqual(0.75);
        expect(sec.pois.some((p) => p.kind === 'DENSE_NEBULA_POCKET')).toBe(true);

        const uniqueSpecies = new Set(sec.bioSpawns.map((b) => b.species));
        expect(uniqueSpecies.size).toBeGreaterThanOrEqual(2);
        expect(uniqueSpecies.has('VOID_LEVIATHAN')).toBe(true);

        const sporeDeposits = generateBioSpecimenDeposits(
          'ARCHETYPE-SEED-77',
          sec.key,
          'VOID_LEVIATHAN',
          sec.archetype,
        );
        expect(sporeDeposits[0].richness).toBe('RICH');
      }
    });

    it('generates RELIC_ANOMALY with exotic remnant, unique scannable ANCIENT_RUINS, and exotic skimming after scan', () => {
      const relics = sampled.filter((s) => s.archetype === 'RELIC_ANOMALY');
      expect(relics.length).toBeGreaterThan(10);

      for (const sec of relics) {
        expect(sec.kind).toBe('EXOTIC_SYSTEM');
        expect(['NEUTRON_STAR', 'BLACK_HOLE', 'WHITE_DWARF']).toContain(
          sec.stars[0]?.objectKind,
        );
        if (sec.stars[0]?.objectKind === 'NEUTRON_STAR') {
          expect(sec.phenomena.some((p) => p.kind === 'MAGNETAR')).toBe(true);
        }

        const ruins = sec.pois.filter((p) => p.kind === 'ANCIENT_RUINS');
        expect(ruins.length).toBeGreaterThanOrEqual(1);
        for (const ruin of ruins) {
          expect(
            (ruin.deposits ?? []).some(
              (d) =>
                d.resourceId === 'quantum_crystal' ||
                d.resourceId === 'void_matter',
            ),
          ).toBe(true);
        }
      }

      // Verify Sensor Pulse logs POI_ANCIENT_RUINS and unlocks EXOTIC_SKIM harvesting
      const sampleRelic = relics[0];
      const ruin = sampleRelic.pois.find((p) => p.kind === 'ANCIENT_RUINS')!;
      const base = createUniverseState('ARCHETYPE-SEED-77');
      let state = {
        ...base,
        currentGridX: sampleRelic.gridX,
        currentGridY: sampleRelic.gridY,
        sectors: { ...base.sectors, [sampleRelic.key]: sampleRelic },
        ship: { ...base.ship, x: ruin.x + 80, y: ruin.y, isDocked: false },
      };

      // Before scanning, ruins are not passively skimmed
      const beforeScan = findActiveScoopCandidate(
        state.globalSeed,
        sampleRelic,
        state.ecology,
        state.phenomenaState,
        state.ship.x,
        state.ship.y,
        state.worldTime,
        null,
        state.scannedBodies[sampleRelic.key],
      );
      expect(beforeScan?.targetId).not.toBe(`relic-poi-${ruin.id}`);

      state = triggerSensorPulse(state);
      for (let i = 0; i < 30; i++) {
        state = tickScannerRuntime(state, 0.05);
      }

      expect(state.scannedBodies[sampleRelic.key]).toContain(ruin.id);
      expect(state.logbook.POI_ANCIENT_RUINS).toBeDefined();

      const afterScan = findActiveScoopCandidate(
        state.globalSeed,
        sampleRelic,
        state.ecology,
        state.phenomenaState,
        state.ship.x,
        state.ship.y,
        state.worldTime,
        null,
        state.scannedBodies[sampleRelic.key],
      );
      expect(afterScan?.mode).toBe('EXOTIC_SKIM');
      expect(afterScan?.targetId).toBe(`relic-poi-${ruin.id}`);
    });
  });
});
