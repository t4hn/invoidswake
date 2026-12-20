import { describe, expect, it } from 'vitest';
import {
  getPlanetAtmosphereProfile,
  getPlanetCityLightClusters,
  getPlanetRingletSystem,
} from '../../canvas/planetTextures';
import { PlanetCategory, PlanetData } from '../../types/universe';

function makePlanet(overrides: Partial<PlanetData> = {}): PlanetData {
  return {
    id: 'planet-test-1',
    name: 'Aurelia IV',
    seed: 123456,
    category: 'TERRAN',
    radius: 92,
    gravitySphereRadius: 240,
    orbitRadius: 1400,
    orbitSpeed: 0.02,
    initialAngle: 0.4,
    color: '#1D4ED8',
    secondaryColor: '#22C55E',
    atmosphereColor: 'rgba(125, 211, 252, 0.35)',
    hasRings: false,
    ringBands: [],
    ringTilt: 0.2,
    moons: [],
    ...overrides,
  };
}

describe('Procedural Planet Textures, Atmospheres, Ringlets & Living World Details', () => {
  it('provides atmospheric twilight scatter, Fresnel rim, and polar aurora profiles across all planet categories', () => {
    const categories: PlanetCategory[] = [
      'TERRAN',
      'OCEANIC',
      'GAS_GIANT',
      'ICE_GIANT',
      'FROZEN',
      'ARID',
      'VOLCANIC',
      'SCORCHED',
    ];

    for (const cat of categories) {
      const profile = getPlanetAtmosphereProfile(cat);
      expect(profile.twilightRgb).toHaveLength(3);
      expect(profile.fresnelRgb).toHaveLength(3);
    }

    // Terran/Oceanic/Giants carry auroras & strong Fresnel rims
    expect(getPlanetAtmosphereProfile('TERRAN').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('GAS_GIANT').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('ICE_GIANT').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('TERRAN').fresnelOpacity).toBeGreaterThan(
      getPlanetAtmosphereProfile('SCORCHED').fresnelOpacity,
    );
    expect(getPlanetAtmosphereProfile('ARID').hasAurora).toBe(false);
  });

  it('expands coarse ringBands into fine multi-ringlet icy systems deterministically', () => {
    const ringed = makePlanet({
      seed: 987654,
      category: 'GAS_GIANT',
      hasRings: true,
      ringBands: [
        { innerScale: 1.35, outerScale: 1.72, color: '#E2E8F0', opacity: 0.52 },
        { innerScale: 1.84, outerScale: 2.24, color: '#CBD5E1', opacity: 0.44 },
      ],
    });

    const ringletsA = getPlanetRingletSystem(ringed);
    const ringletsB = getPlanetRingletSystem(ringed);
    expect(ringletsA).toBe(ringletsB); // cached
    expect(ringletsA.length).toBeGreaterThanOrEqual(12);
    for (const rl of ringletsA) {
      expect(rl.scale).toBeGreaterThan(1.3);
      expect(rl.scale).toBeLessThan(2.3);
      expect(rl.widthScale).toBeGreaterThan(0);
      expect(rl.alpha).toBeGreaterThan(0);
    }
  });

  it('generates deterministic warm colony city-light clusters for the Home Base planet', () => {
    const homeTerran = makePlanet({ seed: 424242, category: 'TERRAN' });
    const dots = getPlanetCityLightClusters(homeTerran);
    expect(dots.length).toBeGreaterThan(10);
    expect(dots.some((d) => d.isHub)).toBe(true);
    for (const d of dots) {
      // All settlements sit safely within the visible planet disk
      expect(Math.hypot(d.xNorm, d.yNorm)).toBeLessThan(0.9);
      expect(d.radiusNorm).toBeGreaterThan(0);
    }
  });
});
