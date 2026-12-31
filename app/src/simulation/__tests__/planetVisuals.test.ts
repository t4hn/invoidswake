import { describe, expect, it } from 'vitest';
import {
  getPlanetAtmosphereProfile,
  getPlanetCityLightClusters,
  getPlanetRingletSystem,
} from '../../canvas/planetTextures';
import { computeCelestialProximityZoomScale } from '../engine';
import {
  getSectorOutpost,
  OUTPOST_DOCKING_RING_RADIUS,
} from '../orbitalMath';
import {
  formatRoguePlanetCategory,
  generateSector,
  getStarPosition,
} from '../worldGen';
import { generatePoiDeposits } from '../resources';
import {
  PlanetCategory,
  PlanetData,
  RoguePlanetCategory,
} from '../../types/universe';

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
      'ARCHIPELAGO',
      'VERDANT',
      'BOG',
      'BIOLUMINESCENT',
      'OCEANIC',
      'SAVANNA',
      'TUNDRA',
      'GLACIAL',
      'EYEBALL',
      'ALKALI',
      'HYDROCARBON',
      'TOXIC',
      'HOT_JUPITER',
      'GAS_GIANT',
      'STORM_GIANT',
      'HAZE_GIANT',
      'PALE_GIANT',
      'ICE_GIANT',
      'RINGED_DWARF',
      'CRYSTALLINE',
      'FROZEN',
      'ARID',
      'MAGMA_OCEAN',
      'VOLCANIC',
      'SCORCHED',
      'ASH',
      'SHATTERED',
      'CARBON',
    ];

    for (const cat of categories) {
      const profile = getPlanetAtmosphereProfile(cat);
      expect(profile.twilightRgb).toHaveLength(3);
      expect(profile.fresnelRgb).toHaveLength(3);
    }

    // Terran/Verdant/Oceanic/Tundra/Crystalline/Giants carry auroras & strong Fresnel rims
    expect(getPlanetAtmosphereProfile('TERRAN').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('VERDANT').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('TUNDRA').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('SAVANNA').hasAurora).toBe(false);
    expect(getPlanetAtmosphereProfile('HOT_JUPITER').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('GAS_GIANT').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('HAZE_GIANT').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('ICE_GIANT').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('CRYSTALLINE').hasAurora).toBe(true);
    expect(getPlanetAtmosphereProfile('RINGED_DWARF').hasAtmosphere).toBe(false);
    expect(getPlanetAtmosphereProfile('TERRAN').fresnelOpacity).toBeGreaterThan(
      getPlanetAtmosphereProfile('SCORCHED').fresnelOpacity,
    );
    expect(getPlanetAtmosphereProfile('TOXIC').hasAtmosphere).toBe(true);
    expect(getPlanetAtmosphereProfile('TOXIC').hasAurora).toBe(false);
    expect(getPlanetAtmosphereProfile('TOXIC').fresnelOpacity).toBeGreaterThan(
      getPlanetAtmosphereProfile('ARID').fresnelOpacity,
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

  it('scales stars, planets, moons, inner orbits, and outpost clearances cleanly with proximity zoom-out', () => {
    const sector = generateSector('MONUMENTAL-SCALE-1', 16, 16);
    expect(sector.stars.length).toBeGreaterThanOrEqual(1);
    const primary = sector.stars[0];
    if (primary.objectKind === 'MAIN_SEQUENCE') {
      expect(primary.radius).toBeGreaterThanOrEqual(240);
    }

    // Every planet clears the star's outer thermal corona (2.7x radius)
    const maxCorona = sector.stars.reduce(
      (m, s) => Math.max(m, s.orbitRadius + s.radius * 2.7),
      0,
    );
    for (const p of sector.planets) {
      expect(p.radius).toBeGreaterThanOrEqual(79);
      expect(p.orbitRadius).toBeGreaterThan(maxCorona);
      for (const moon of p.moons) {
        expect(moon.radius).toBeGreaterThanOrEqual(26);
        expect(moon.radius).toBeLessThanOrEqual(46);
        expect([
          'REGOLITH',
          'ICY',
          'SULFUR',
          'HAZY',
          'CAPTURED_ASTEROID',
        ]).toContain(moon.category);
        expect(moon.seed).toBeGreaterThan(0);
      }
    }

    // Ringed Gas Giant outpost orbit clears outer rings + docking ring radius
    const ringedGiant = makePlanet({
      id: 'ringed-giant-1',
      category: 'GAS_GIANT',
      radius: 190,
      gravitySphereRadius: 950,
      hasRings: true,
      ringBands: [
        { innerScale: 1.45, outerScale: 1.8, color: '#E2E8F0', opacity: 0.45 },
        { innerScale: 1.9, outerScale: 2.2, color: '#CBD5E1', opacity: 0.38 },
      ],
    });
    const giantSector = { ...sector, planets: [ringedGiant] };
    const outpost = getSectorOutpost(giantSector, {
      q: giantSector.gridX,
      r: giantSector.gridY,
      planetIndex: 0,
      stationName: 'Titan Anchorage',
    });
    expect(outpost).not.toBeNull();
    const outerRingR = ringedGiant.radius * 2.2;
    expect(outpost!.orbitRadius).toBeGreaterThan(
      outerRingR + OUTPOST_DOCKING_RING_RADIUS,
    );

    // Proximity camera zoom-out eases smoothly near monumental stars & giants
    const starPos = getStarPosition(primary, 0);
    const farZoom = computeCelestialProximityZoomScale(
      starPos.x + 9500,
      starPos.y,
      sector,
      0,
    );
    const nearStarZoom = computeCelestialProximityZoomScale(
      starPos.x + primary.radius * 1.6,
      starPos.y,
      sector,
      0,
    );
    expect(farZoom).toBe(1);
    expect(nearStarZoom).toBeLessThan(0.88);
    expect(nearStarZoom).toBeGreaterThanOrEqual(0.64);
  });

  it('spawns all 8 RoguePlanetCategory types with valid geometry, rings, labels, and deposits', () => {
    const seen = new Set<RoguePlanetCategory>();
    const expected: RoguePlanetCategory[] = [
      'FROZEN_ORPHAN',
      'GEOTHERMAL_ROGUE',
      'ROGUE_GIANT',
      'RINGED_ROGUE',
      'CARBON_ROGUE',
      'ABYSSAL_ROGUE',
      'CORE_REMNANT',
      'CRYSTALLINE_ROGUE',
    ];

    for (let q = -16; q <= 16; q++) {
      for (let r = -16; r <= 16; r++) {
        const sector = generateSector('ROGUE-POOL-SEED', q, r);
        for (const poi of sector.pois) {
          if (poi.kind !== 'ROGUE_PLANET') continue;
          expect(poi.rogueCategory).toBeDefined();
          const cat = poi.rogueCategory!;
          seen.add(cat);
          expect(poi.radius).toBeGreaterThanOrEqual(82);
          expect(formatRoguePlanetCategory(cat).length).toBeGreaterThan(0);

          if (cat === 'RINGED_ROGUE') {
            expect(poi.hasRings).toBe(true);
            expect(poi.ringBands && poi.ringBands.length).toBeGreaterThan(0);
          }

          const deposits = generatePoiDeposits('ROGUE-POOL-SEED', poi);
          expect(deposits.length).toBeGreaterThan(0);
        }
      }
    }

    for (const cat of expected) {
      expect(seen.has(cat)).toBe(true);
    }
  });
});
