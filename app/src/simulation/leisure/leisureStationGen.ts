import type {
  GalacticRegionKind,
  HomeBaseConfig,
  LeisureStationData,
  LeisureStationThemeId,
  LeisureStationThemeSpec,
  NpcFaction,
  PlanetData,
  SectorData,
  SectorHazardClass,
  SectorKind,
  StarData,
  Vec2,
  VoidgateData,
} from '../../types/universe';
import { clampPointToHex, SECTOR_HEX_APOTHEM } from '../hexMath';
import {
  getPlanetPosition,
  START_GRID_X,
  START_GRID_Y,
} from '../orbitalMath';
import { SeededRng } from '../prng';

export const LEISURE_STATION_DOCKING_RING_RADIUS = 220;
export const LEISURE_STATION_RADIUS = 68;

export const LEISURE_STATION_THEMES: Readonly<
  Record<LeisureStationThemeId, LeisureStationThemeSpec>
> = {
  VELVET_NEBULA: {
    id: 'VELVET_NEBULA',
    label: 'Velvet Nebula Resort',
    tagline: 'Orbital lounge, high-stakes promenade & starlight amphitheater',
    accentHex: '#F472B6',
    accentRgb: '244, 114, 182',
    secondaryHex: '#FBBF24',
    secondaryRgb: '251, 191, 36',
  },
  GOLDEN_PROMENADE: {
    id: 'GOLDEN_PROMENADE',
    label: 'Golden Promenade',
    tagline: 'Gilded trade-lane pleasure ring & grand concourse',
    accentHex: '#E879F9',
    accentRgb: '232, 121, 249',
    secondaryHex: '#F59E0B',
    secondaryRgb: '245, 158, 11',
  },
  STARLIGHT_CASINO: {
    id: 'STARLIGHT_CASINO',
    label: 'Starlight Casino Ring',
    tagline: 'Neon-gilded gaming decks & zero-G spectator gallery',
    accentHex: '#EC4899',
    accentRgb: '236, 72, 153',
    secondaryHex: '#FDE047',
    secondaryRgb: '253, 224, 71',
  },
  AETHER_PAVILION: {
    id: 'AETHER_PAVILION',
    label: 'Aether Pavilion',
    tagline: 'Exclusive frontier sanctuary for captains & void-racers',
    accentHex: '#D946EF',
    accentRgb: '217, 70, 239',
    secondaryHex: '#FCD34D',
    secondaryRgb: '252, 211, 77',
  },
};

const THEME_IDS: readonly LeisureStationThemeId[] = [
  'VELVET_NEBULA',
  'GOLDEN_PROMENADE',
  'STARLIGHT_CASINO',
  'AETHER_PAVILION',
];

const LEISURE_NAME_PREFIXES = [
  'Aurelia',
  'Velvet',
  'Saffron',
  'Celeste',
  'Mirage',
  'Solstice',
  'Vesper',
  'Opaline',
  'Gilded',
  'Lumina',
  'Lyra',
  'Marquee',
  'Calypso',
  'Seraphim',
  'Elysian',
  'Rosette',
] as const;

const LEISURE_NAME_SUFFIXES = [
  'Promenade',
  'Pavilion',
  'Grand Ring',
  'Carousel',
  'Spire',
  'Atrium',
  'Oasis',
  'Palace',
  'Rotunda',
  'Belvedere',
] as const;

const HOSTILE_PLANET_CATEGORIES = new Set([
  'MAGMA_OCEAN',
  'VOLCANIC',
  'SCORCHED',
  'TOXIC',
  'HOT_JUPITER',
]);

export function getLeisureStationThemeSpec(
  theme: LeisureStationThemeId,
): LeisureStationThemeSpec {
  return LEISURE_STATION_THEMES[theme] ?? LEISURE_STATION_THEMES.VELVET_NEBULA;
}

export interface RollLeisureStationParams {
  sectorSeed: number;
  sectorKey: string;
  gridX: number;
  gridY: number;
  kind: SectorKind;
  regionKind: GalacticRegionKind;
  hazardClass: SectorHazardClass;
  stars: readonly StarData[];
  planets: readonly PlanetData[];
  systemCenter: Vec2;
  voidgate?: VoidgateData | null;
}

/**
 * Deterministically rolls whether a star-system sector hosts an uncommon NPC Leisure Station.
 * - ~2–4% of star-system sectors overall, weighted toward STAR_CLUSTER and GALACTIC_ARM trade corridors.
 * - Never spawns in DEEP_SPACE, the starter Home Outpost sector (0,0), or Class III extreme hazards.
 */
export function rollSectorLeisureStation(
  params: RollLeisureStationParams,
): LeisureStationData | null {
  const {
    sectorSeed,
    sectorKey: secKey,
    gridX,
    gridY,
    kind,
    regionKind,
    hazardClass,
    stars,
    planets,
    systemCenter,
    voidgate,
  } = params;

  // Never collide with the starter Home Outpost sector
  if (gridX === START_GRID_X && gridY === START_GRID_Y) {
    return null;
  }

  // Star-system sectors only (no deep-space voids or black-hole/extreme hazards)
  if (kind === 'DEEP_SPACE' || stars.length === 0) {
    return null;
  }
  if (hazardClass >= 3) {
    return null;
  }
  if (
    stars.some(
      (s) => s.objectKind === 'BLACK_HOLE' || s.objectKind === 'NEUTRON_STAR',
    )
  ) {
    return null;
  }

  // Isolated deterministic PRNG stream so existing worldGen rolls are untouched
  const rng = new SeededRng((sectorSeed ^ 0x4c454953) >>> 0);

  // Weighted toward STAR_CLUSTER and GALACTIC_ARM trade corridors (~2–4% overall across star systems)
  let spawnChance =
    regionKind === 'STAR_CLUSTER'
      ? 0.044
      : regionKind === 'GALACTIC_ARM'
        ? 0.036
        : 0.015; // GALACTIC_VOID

  if (hazardClass === 2) {
    spawnChance *= 0.45;
  }

  if (rng.next() >= spawnChance) {
    return null;
  }

  const theme = rng.pick(THEME_IDS);
  const themeSpec = getLeisureStationThemeSpec(theme);
  const name = `${rng.pick(LEISURE_NAME_PREFIXES)} ${rng.pick(LEISURE_NAME_SUFFIXES)}`;

  // Prefer orbiting a scenic, non-hostile planet if one exists
  let chosenPlanetIndex: number | null = null;
  const scenicCandidates: number[] = [];
  const fallbackCandidates: number[] = [];
  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    if (!HOSTILE_PLANET_CATEGORIES.has(p.category)) {
      scenicCandidates.push(i);
    } else {
      fallbackCandidates.push(i);
    }
  }
  if (scenicCandidates.length > 0) {
    chosenPlanetIndex = rng.pick(scenicCandidates);
  } else if (fallbackCandidates.length > 0 && rng.next() < 0.5) {
    chosenPlanetIndex = rng.pick(fallbackCandidates);
  }

  let anchorX = systemCenter.x;
  let anchorY = systemCenter.y;
  let orbitRadius = 0;
  let orbitSpeed = 0;
  const initialAngle = rng.range(0, Math.PI * 2);

  if (chosenPlanetIndex !== null && planets[chosenPlanetIndex]) {
    const hostPlanet = planets[chosenPlanetIndex];
    const outerMoonClearance = hostPlanet.moons.reduce(
      (maxR, m) => Math.max(maxR, m.orbitRadius + m.radius),
      0,
    );
    const ringClearance = hostPlanet.hasRings ? hostPlanet.radius * 2.35 : 0;
    orbitRadius = Math.max(
      hostPlanet.radius + 190,
      ringClearance + 110,
      outerMoonClearance + 125,
    );
    orbitSpeed = rng.range(0.032, 0.052) * (rng.next() < 0.5 ? 1 : -1);
  } else {
    // Anchor in scenic mid/outer system orbit clear of stars and voidgates
    const maxSafeApothem = Math.max(2400, SECTOR_HEX_APOTHEM - 1800);
    const primaryStarRadius = stars[0]?.radius ?? 140;
    const minDist = Math.max(primaryStarRadius * 4.2 + 850, 1900);
    const maxDist = Math.min(6800, maxSafeApothem);
    let placed = false;

    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = rng.range(0, Math.PI * 2);
      const dist = rng.range(minDist, Math.max(minDist + 300, maxDist));
      const candidate = clampPointToHex(
        systemCenter.x + Math.cos(ang) * dist,
        systemCenter.y + Math.sin(ang) * dist,
        maxSafeApothem,
      );

      let clear = true;
      for (const star of stars) {
        const sx = star.centerX ?? systemCenter.x;
        const sy = star.centerY ?? systemCenter.y;
        if (
          Math.hypot(candidate.x - sx, candidate.y - sy) <
          star.radius + star.orbitRadius + 650
        ) {
          clear = false;
          break;
        }
      }
      if (clear && voidgate) {
        if (
          Math.hypot(candidate.x - voidgate.x, candidate.y - voidgate.y) < 900
        ) {
          clear = false;
        }
      }
      if (clear) {
        anchorX = Math.round(candidate.x);
        anchorY = Math.round(candidate.y);
        placed = true;
        break;
      }
    }

    if (!placed) {
      const fallback = clampPointToHex(
        systemCenter.x + Math.cos(initialAngle) * (minDist + 400),
        systemCenter.y + Math.sin(initialAngle) * (minDist + 400),
        maxSafeApothem,
      );
      anchorX = Math.round(fallback.x);
      anchorY = Math.round(fallback.y);
    }
  }

  return {
    id: `leisure-${secKey}`,
    name,
    theme,
    tagline: themeSpec.tagline,
    sectorKey: secKey,
    q: gridX,
    r: gridY,
    planetIndex: chosenPlanetIndex,
    anchorX,
    anchorY,
    orbitRadius,
    orbitSpeed,
    initialAngle,
    dockingRingRadius: LEISURE_STATION_DOCKING_RING_RADIUS,
    stationRadius: LEISURE_STATION_RADIUS,
    accentColor: themeSpec.accentHex,
    secondaryColor: themeSpec.secondaryHex,
  };
}

/**
 * Resolves the active Leisure Station in a sector while guaranteeing it never collides
 * with the player's Home Outpost or any rival NPC faction capital.
 */
export function resolveActiveSectorLeisureStation(
  sector: SectorData | undefined | null,
  homeBase: HomeBaseConfig | null | undefined,
  npcFactions: readonly NpcFaction[] | undefined,
): LeisureStationData | null {
  if (!sector || !sector.leisureStation) return null;

  // Never collide with Home Outpost
  if (homeBase && homeBase.q === sector.gridX && homeBase.r === sector.gridY) {
    return null;
  }

  // Never collide with rival NPC faction capitals
  if (npcFactions && npcFactions.length > 0) {
    for (const faction of npcFactions) {
      if (
        faction.capitalQ === sector.gridX &&
        faction.capitalR === sector.gridY
      ) {
        return null;
      }
    }
  }

  return sector.leisureStation;
}

/**
 * Computes the deterministic world-space position of a Leisure Station at worldTime.
 */
export function getLeisureStationPosition(
  station: LeisureStationData,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  if (
    station.planetIndex !== null &&
    sector.planets[station.planetIndex]
  ) {
    const planet = sector.planets[station.planetIndex];
    const pPos = getPlanetPosition(planet, worldTime);
    const angle = station.initialAngle + station.orbitSpeed * worldTime;
    return {
      x: pPos.x + Math.cos(angle) * station.orbitRadius,
      y: pPos.y + Math.sin(angle) * station.orbitRadius,
    };
  }
  return { x: station.anchorX, y: station.anchorY };
}

/**
 * Computes the instantaneous orbital velocity of a Leisure Station relative to the sector frame.
 */
export function getLeisureStationVelocity(
  station: LeisureStationData,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  if (
    station.planetIndex !== null &&
    sector.planets[station.planetIndex]
  ) {
    const planet = sector.planets[station.planetIndex];
    const pAngle = planet.initialAngle + planet.orbitSpeed * worldTime;
    const pVx = -Math.sin(pAngle) * planet.orbitRadius * planet.orbitSpeed;
    const pVy = Math.cos(pAngle) * planet.orbitRadius * planet.orbitSpeed;
    const angle = station.initialAngle + station.orbitSpeed * worldTime;
    const relVx = -Math.sin(angle) * station.orbitRadius * station.orbitSpeed;
    const relVy = Math.cos(angle) * station.orbitRadius * station.orbitSpeed;
    return {
      x: pVx + relVx,
      y: pVy + relVy,
    };
  }
  return { x: 0, y: 0 };
}

/**
 * Computes the orbital velocity of a Leisure Station relative to its host planet's co-moving frame
 * (or sector frame when anchored in open space), matching player outpost docking physics.
 */
export function getLeisureStationRelativeVelocity(
  station: LeisureStationData,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  if (
    station.planetIndex !== null &&
    sector.planets[station.planetIndex]
  ) {
    const angle = station.initialAngle + station.orbitSpeed * worldTime;
    return {
      x: -Math.sin(angle) * station.orbitRadius * station.orbitSpeed,
      y: Math.cos(angle) * station.orbitRadius * station.orbitSpeed,
    };
  }
  return { x: 0, y: 0 };
}
