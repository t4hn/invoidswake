import {
  DeepSpacePoiData,
  EccentricCometData,
  HomeBaseConfig,
  MoonData,
  NavigationWaypoint,
  OrbitalOutpostData,
  PhysicalAsteroidData,
  PlanetCategory,
  PlanetData,
  SectorData,
  SectorPhenomenaState,
  SectorPhenomenonData,
  StarData,
  Vec2,
} from '../types/universe';
import { SECTOR_HEX_APOTHEM, SECTOR_HEX_RADIUS } from './hexMath';
import { SeededRng } from './prng';

export { SECTOR_HEX_APOTHEM, SECTOR_HEX_RADIUS };

export const START_GRID_X = 16;
export const START_GRID_Y = 16;
export const SECTOR_SIZE = SECTOR_HEX_RADIUS * 2;
export const HALF_SECTOR = SECTOR_HEX_RADIUS;

export const DEFAULT_STATION_NAME = 'Helios Anchorage';
export const OUTPOST_DOCKING_RING_RADIUS = 220;
export const OUTPOST_STATION_RADIUS = 44;

export function sectorKey(gridX: number, gridY: number): string {
  return `${gridX},${gridY}`;
}

/**
 * Returns the sector's internal system barycenter offset, safely defaulting to `{ x: 0, y: 0 }`
 * for empty deep-space sectors or older saves without `systemCenter`.
 */
export function getSectorSystemCenter(
  sector?: Pick<SectorData, 'systemCenter'> | null,
): Vec2 {
  const sc = sector?.systemCenter;
  if (sc && Number.isFinite(sc.x) && Number.isFinite(sc.y)) {
    return sc;
  }
  return { x: 0, y: 0 };
}

/**
 * Deterministic star world position at worldTime.
 */
export function getStarPosition(star: StarData, worldTime: number): Vec2 {
  const cx = star.centerX ?? 0;
  const cy = star.centerY ?? 0;
  if (star.orbitRadius === 0) {
    return { x: cx, y: cy };
  }
  const angle = star.initialAngle + worldTime * star.orbitSpeed;
  return {
    x: cx + Math.cos(angle) * star.orbitRadius,
    y: cy + Math.sin(angle) * star.orbitRadius,
  };
}

/**
 * Deterministic planet world position at worldTime.
 */
export function getPlanetPosition(planet: PlanetData, worldTime: number): Vec2 {
  const cx = planet.centerX ?? 0;
  const cy = planet.centerY ?? 0;
  const angle = planet.initialAngle + worldTime * planet.orbitSpeed;
  return {
    x: cx + Math.cos(angle) * planet.orbitRadius,
    y: cy + Math.sin(angle) * planet.orbitRadius,
  };
}

/**
 * Deterministic moon world position around its parent planet at worldTime.
 */
export function getMoonPosition(
  moon: MoonData,
  planetPos: Vec2,
  worldTime: number,
): Vec2 {
  const angle = moon.initialAngle + worldTime * moon.orbitSpeed;
  return {
    x: planetPos.x + Math.cos(angle) * moon.orbitRadius,
    y: planetPos.y + Math.sin(angle) * moon.orbitRadius,
  };
}

/**
 * Deterministic physical asteroid position & rotation at worldTime.
 */
export function getAsteroidTransform(
  asteroid: PhysicalAsteroidData,
  worldTime: number,
): { x: number; y: number; rotation: number } {
  const cx = asteroid.centerX ?? 0;
  const cy = asteroid.centerY ?? 0;
  const angle = asteroid.initialAngle + worldTime * asteroid.orbitSpeed;
  return {
    x: cx + Math.cos(angle) * asteroid.orbitRadius,
    y: cy + Math.sin(angle) * asteroid.orbitRadius,
    rotation: asteroid.initialRotation + worldTime * asteroid.rotationSpeed,
  };
}

/**
 * Deterministic Keplerian elliptical position for an eccentric comet at worldTime.
 * The primary star (or sector barycenter) occupies the near focus of the ellipse.
 */
export function getCometPosition(
  comet: EccentricCometData,
  focusPos: Vec2,
  worldTime: number,
): Vec2 {
  const meanMotion = (Math.PI * 2) / Math.max(12, comet.orbitalPeriod);
  let meanAnomaly =
    (comet.initialMeanAnomaly +
      comet.orbitDirection * worldTime * meanMotion) %
    (Math.PI * 2);
  if (meanAnomaly < 0) meanAnomaly += Math.PI * 2;

  // Solve Kepler's equation M = E - e * sin(E) via 5 Newton-Raphson iterations
  const e = comet.eccentricity;
  let E = meanAnomaly + e * Math.sin(meanAnomaly);
  for (let i = 0; i < 5; i++) {
    const f = E - e * Math.sin(E) - meanAnomaly;
    const fp = 1 - e * Math.cos(E);
    E -= f / Math.max(0.05, fp);
  }

  const a = comet.semiMajorAxis;
  const b = a * Math.sqrt(Math.max(0.01, 1 - e * e));
  const localX = a * (Math.cos(E) - e);
  const localY = b * Math.sin(E);

  const cosW = Math.cos(comet.periapsisAngle);
  const sinW = Math.sin(comet.periapsisAngle);
  return {
    x: focusPos.x + localX * cosW - localY * sinW,
    y: focusPos.y + localX * sinW + localY * cosW,
  };
}

/**
 * Resolves the world center of a SectorPhenomenonData (follows host star if star-anchored).
 */
export function getPhenomenonPosition(
  phenomenon: SectorPhenomenonData,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  if (phenomenon.hostStarId) {
    const hostStar = sector.stars.find((s) => s.id === phenomenon.hostStarId);
    if (hostStar) {
      return getStarPosition(hostStar, worldTime);
    }
  }
  return { x: phenomenon.x, y: phenomenon.y };
}

export interface CometClusterMotion {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  speed: number;
}

/**
 * Deterministic deep-space drift trajectory for a COMET_CLUSTER POI at worldTime.
 * Sweeps smoothly along a wide, gently eccentric closed arc through (poi.x, poi.y) at t = 0,
 * keeping the swarm well inside the sector boundary while providing exact analytical velocity
 * so visual comet streaming and tail orientation stay physically aligned with the swarm's drift.
 */
export function getCometClusterMotion(
  poi: Pick<DeepSpacePoiData, 'x' | 'y' | 'seed'>,
  worldTime: number,
): CometClusterMotion {
  const seed = Math.abs(Math.floor(poi.seed)) || 1;
  const dir = (seed & 1) === 0 ? 1 : -1;
  const targetLinearSpeed = 26 + ((seed >>> 1) % 17); // 26..42 world units/sec
  const baseRadius = Math.hypot(poi.x, poi.y);

  if (baseRadius < 500) {
    // Fallback loop anchored through (poi.x, poi.y) at t = 0 if spawned near sector origin
    const loopR = 900;
    const cx = poi.x - loopR;
    const cy = poi.y;
    const omega = dir * (targetLinearSpeed / loopR);
    const theta = worldTime * omega;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const vx = -loopR * omega * sinT;
    const vy = loopR * omega * cosT;
    return {
      x: cx + cosT * loopR,
      y: cy + sinT * loopR,
      vx,
      vy,
      heading: Math.atan2(vy, vx),
      speed: Math.hypot(vx, vy),
    };
  }

  const baseAngle = Math.atan2(poi.y, poi.x);
  const rawEcc = 0.14 + (((seed >>> 5) % 11) / 100); // 0.14..0.24
  // Clamp radial excursion so the swarm stays comfortably within [900, 9200]
  const maxSafeEcc = Math.min(
    rawEcc,
    Math.max(0, (9200 - baseRadius) / baseRadius),
    Math.max(0, (baseRadius - 900) / baseRadius),
  );
  const omega = dir * (targetLinearSpeed / baseRadius);
  const phase = worldTime * omega;
  const theta = baseAngle + phase;
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  const r = baseRadius * (1 + maxSafeEcc * sinP);
  const drDt = baseRadius * maxSafeEcc * omega * cosP;
  const vx = drDt * cosT - r * omega * sinT;
  const vy = drDt * sinT + r * omega * cosT;

  return {
    x: r * cosT,
    y: r * sinT,
    vx,
    vy,
    heading: Math.atan2(vy, vx),
    speed: Math.hypot(vx, vy),
  };
}

/**
 * Deterministic world position for any Deep Space POI at worldTime.
 * COMET_CLUSTER swarms drift smoothly through deep space; all other POIs remain anchored.
 */
export function getPoiPosition(
  poi: Pick<DeepSpacePoiData, 'kind' | 'x' | 'y' | 'seed'>,
  worldTime: number,
): Vec2 {
  if (poi.kind === 'COMET_CLUSTER') {
    const m = getCometClusterMotion(poi, worldTime);
    return { x: m.x, y: m.y };
  }
  return { x: poi.x, y: poi.y };
}

const PLANET_HABITABILITY_SCORE: Record<PlanetCategory, number> = {
  TERRAN: 100,
  ARCHIPELAGO: 96,
  VERDANT: 95,
  BIOLUMINESCENT: 92,
  OCEANIC: 90,
  SAVANNA: 84,
  BOG: 82,
  TUNDRA: 78,
  GLACIAL: 76,
  EYEBALL: 74,
  ARID: 72,
  ALKALI: 66,
  FROZEN: 52,
  HYDROCARBON: 48,
  RINGED_DWARF: 46,
  CRYSTALLINE: 44,
  SCORCHED: 40,
  CARBON: 38,
  ASH: 36,
  TOXIC: 34,
  VOLCANIC: 30,
  SHATTERED: 28,
  MAGMA_OCEAN: 26,
  ICE_GIANT: 24,
  HAZE_GIANT: 22,
  PALE_GIANT: 20,
  GAS_GIANT: 18,
  STORM_GIANT: 16,
  HOT_JUPITER: 14,
};

/**
 * Deterministically picks the most habitable / primary planet index in a star system
 * to anchor the player's Frontier Outpost. Returns -1 if the sector has no planets.
 */
export function selectHomeOutpostPlanetIndex(sector: SectorData): number {
  if (sector.planets.length === 0) return -1;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < sector.planets.length; i++) {
    const p = sector.planets[i];
    // Favor most habitable category; gentle tie-break toward inner/primary planets
    const score = PLANET_HABITABILITY_SCORE[p.category] - i * 0.05;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Sanitizes a player-chosen Frontier Outpost name.
 */
export function sanitizeStationName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_STATION_NAME;
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 32);
  return trimmed.length > 0 ? trimmed : DEFAULT_STATION_NAME;
}

/**
 * Deterministically derives the player's Orbital Outpost descriptor for a sector
 * when that sector is designated as the Home System.
 */
export function getSectorOutpost(
  sector: SectorData,
  homeBase: HomeBaseConfig | null,
): OrbitalOutpostData | null {
  if (!homeBase) return null;
  if (homeBase.q !== sector.gridX || homeBase.r !== sector.gridY) return null;
  if (sector.planets.length === 0) return null;

  const clampedIdx =
    Number.isInteger(homeBase.planetIndex) &&
    homeBase.planetIndex >= 0 &&
    homeBase.planetIndex < sector.planets.length
      ? homeBase.planetIndex
      : selectHomeOutpostPlanetIndex(sector);

  const planet = sector.planets[clampedIdx];
  if (!planet) return null;

  const outerRingRadius =
    planet.hasRings && planet.ringBands.length > 0
      ? planet.radius *
        planet.ringBands[planet.ringBands.length - 1].outerScale
      : planet.radius;

  let farthestMoonOrbit = 0;
  for (const moon of planet.moons) {
    if (moon.orbitRadius > farthestMoonOrbit) {
      farthestMoonOrbit = moon.orbitRadius;
    }
  }

  // Stable high orbit clear of atmosphere, rings, docking ring overlap, and moons
  // while staying comfortably inside the planet's co-moving gravity sphere
  const minSurfaceClearance = planet.radius + OUTPOST_DOCKING_RING_RADIUS + 36;
  const minRingClearance =
    planet.hasRings && planet.ringBands.length > 0
      ? outerRingRadius + OUTPOST_DOCKING_RING_RADIUS + 48
      : 0;
  const desiredOrbit = Math.max(
    planet.radius * 2.65,
    minSurfaceClearance,
    minRingClearance,
    farthestMoonOrbit > 0 ? farthestMoonOrbit + 110 : 0,
  );
  const maxSafeOrbit = Math.max(
    minSurfaceClearance,
    minRingClearance,
    planet.gravitySphereRadius - 48,
  );
  const orbitRadius = Math.min(desiredOrbit, maxSafeOrbit);

  const rng = new SeededRng((planet.seed ^ 0x484f4d45) >>> 0);
  const initialAngle = rng.range(0, Math.PI * 2);
  // Gentle circular orbital angular velocity around the planet (~24-30 u/s tangential speed)
  const orbitSpeed = 24 / Math.max(180, orbitRadius);

  return {
    id: `${sector.key}-home-outpost`,
    sectorKey: sector.key,
    q: sector.gridX,
    r: sector.gridY,
    planetId: planet.id,
    planetIndex: clampedIdx,
    stationName: sanitizeStationName(homeBase.stationName),
    orbitRadius,
    orbitSpeed,
    initialAngle,
    dockingRingRadius: OUTPOST_DOCKING_RING_RADIUS,
    stationRadius: OUTPOST_STATION_RADIUS,
  };
}

/**
 * Deterministic world position of the player's Frontier Outpost orbiting its host planet.
 */
export function getOutpostPosition(
  outpost: OrbitalOutpostData,
  planet: PlanetData,
  worldTime: number,
): Vec2 {
  const planetPos = getPlanetPosition(planet, worldTime);
  const angle = outpost.initialAngle + worldTime * outpost.orbitSpeed;
  return {
    x: planetPos.x + Math.cos(angle) * outpost.orbitRadius,
    y: planetPos.y + Math.sin(angle) * outpost.orbitRadius,
  };
}

/**
 * Orbital velocity of the Frontier Outpost relative to its host planet's co-moving frame.
 */
export function getOutpostRelativeVelocity(
  outpost: OrbitalOutpostData,
  worldTime: number,
): Vec2 {
  const angle = outpost.initialAngle + worldTime * outpost.orbitSpeed;
  const tangential = outpost.orbitRadius * outpost.orbitSpeed;
  return {
    x: -Math.sin(angle) * tangential,
    y: Math.cos(angle) * tangential,
  };
}

/**
 * Resolves the live world position & radius of an active NavigationWaypoint in a sector.
 */
export function resolveWaypointTarget(
  sector: SectorData,
  waypoint: NavigationWaypoint | null,
  worldTime: number,
  phenomenaState?: SectorPhenomenaState,
  homeBase?: HomeBaseConfig | null,
): { pos: Vec2; radius: number } | null {
  if (!waypoint || waypoint.sectorKey !== sector.key) return null;

  if (waypoint.targetKind === 'OUTPOST') {
    const outpost = getSectorOutpost(sector, homeBase ?? null);
    if (!outpost || outpost.id !== waypoint.targetId) return null;
    const planet = sector.planets[outpost.planetIndex];
    if (!planet) return null;
    return {
      pos: getOutpostPosition(outpost, planet, worldTime),
      radius: outpost.dockingRingRadius * 0.55,
    };
  }

  if (waypoint.targetKind === 'STAR') {
    const star = sector.stars.find((s) => s.id === waypoint.targetId);
    if (!star) return null;
    return { pos: getStarPosition(star, worldTime), radius: star.radius };
  }

  if (waypoint.targetKind === 'PLANET') {
    const planet = sector.planets.find((p) => p.id === waypoint.targetId);
    if (!planet) return null;
    return { pos: getPlanetPosition(planet, worldTime), radius: planet.radius };
  }

  if (waypoint.targetKind === 'MOON') {
    for (const planet of sector.planets) {
      const moon = planet.moons.find((m) => m.id === waypoint.targetId);
      if (moon) {
        const pPos = getPlanetPosition(planet, worldTime);
        return {
          pos: getMoonPosition(moon, pPos, worldTime),
          radius: moon.radius,
        };
      }
    }
    return null;
  }

  if (waypoint.targetKind === 'POI') {
    const poi = sector.pois.find((p) => p.id === waypoint.targetId);
    if (!poi) return null;
    return { pos: getPoiPosition(poi, worldTime), radius: poi.radius };
  }

  if (waypoint.targetKind === 'COMET') {
    const liveMatch = phenomenaState?.liveComets.find(
      (c) => c.data.id === waypoint.targetId,
    );
    if (liveMatch) {
      return {
        pos: { x: liveMatch.x, y: liveMatch.y },
        radius: liveMatch.data.nucleusRadius * 3.5,
      };
    }
    const pool = phenomenaState?.activeComets ?? sector.comets;
    const comet = pool.find((c) => c.id === waypoint.targetId);
    if (!comet) return null;
    const focus =
      sector.stars.length === 1
        ? getStarPosition(sector.stars[0], worldTime)
        : getSectorSystemCenter(sector);
    return {
      pos: getCometPosition(comet, focus, worldTime),
      radius: comet.nucleusRadius * 3.5,
    };
  }

  if (waypoint.targetKind === 'PHENOMENON') {
    const pool = phenomenaState?.activePhenomena ?? sector.phenomena;
    const phen = pool.find((p) => p.id === waypoint.targetId);
    if (!phen) return null;
    return {
      pos: getPhenomenonPosition(phen, sector, worldTime),
      radius: Math.min(phen.outerRadius * 0.45, 420),
    };
  }

  if (waypoint.targetKind === 'VOIDGATE') {
    const gate = sector.voidgate;
    if (!gate || gate.id !== waypoint.targetId) return null;
    return {
      pos: { x: gate.x, y: gate.y },
      radius: gate.radius,
    };
  }

  if (waypoint.targetKind === 'FALLEN_VOIDGATE') {
    const wreck = sector.fallenVoidgateWreck;
    if (!wreck || wreck.id !== waypoint.targetId) return null;
    return {
      pos: { x: wreck.x, y: wreck.y },
      radius: wreck.radius,
    };
  }

  return null;
}
