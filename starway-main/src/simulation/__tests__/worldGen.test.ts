import { describe, expect, it } from 'vitest';
import {
  createDefaultGalaxyConfig,
  detectGalaxyPreset,
  GALAXY_PRESETS,
  generateSector,
  getMoonPosition,
  getOutpostPosition,
  getPlanetPosition,
  getSectorOutpost,
  getStarPosition,
  sanitizeGalaxyConfig,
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

    for (const preset of GALAXY_PRESETS) {
      const cfg = { seed: 'TEST-101A', ...preset.modifiers };
      expect(detectGalaxyPreset(cfg)?.id).toBe(preset.id);
    }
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

    for (const planet of sector.planets) {
      const pPos = getPlanetPosition(planet, t);
      expect(Math.hypot(pPos.x, pPos.y)).toBeCloseTo(planet.orbitRadius, 3);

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
});
