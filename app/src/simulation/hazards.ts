import {
  DepositRichness,
  GalacticRegionKind,
  NpcFaction,
  ResourceDeposit,
  SectorData,
  SectorHazardClass,
  SectorHazardProfile,
  SectorKind,
  SectorPhenomenonData,
  ShipHazardRating,
  ShipHullType,
  ShipUpgrades,
  StarData,
  SystemArchetype,
} from '../types/universe';
import { hexDistance } from './hexMath';
import {
  getNpcCapitalFactionAt,
  getNpcOutpostPosition,
  NPC_OUTPOST_HAIL_RANGE,
} from './npcOutpostMath';
import { getPlanetPosition, START_GRID_X, START_GRID_Y } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';

export const BASE_HULL_HAZARD_RATING: Readonly<
  Record<ShipHullType, ShipHazardRating>
> = {
  VANGUARD_DART: 1,
  HELIOS_SURVEYOR: 1,
  COURIER_FREIGHTER: 1,
  VESTA_MINER: 1,
  MAGPIE_SKIFF: 1,
  ATLAS_FREIGHTER: 2,
  CERES_PROSPECTOR: 2,
  MERIDIAN_CORVETTE: 2,
  AEGIS_CARTOGRAPHER: 2,
  TITAN_HAULER: 3,
  SOLARIS_FRIGATE: 2,
  VANGUARD_ESCORT: 3,
  VIPER_INTERCEPTOR: 3,
  SHADE_INTERCEPTOR: 3,
  HEAVY_CRUISER: 3,
};

/**
 * Returns the ship's effective environmental Hazard Rating (1–3).
 * Reaching Mk III in both Hull Plating and Shield Capacitor grants +1 rating (capped at 3),
 * allowing heavily upgraded light/medium hulls to push one hazard tier higher.
 */
export function getEffectiveHazardRating(
  hullType: ShipHullType,
  upgrades?: ShipUpgrades,
): ShipHazardRating {
  const base = BASE_HULL_HAZARD_RATING[hullType] ?? 1;
  const hullTier = upgrades?.HULL_PLATING ?? 0;
  const shieldTier = upgrades?.SHIELD_CAPACITOR ?? 0;
  const upgradeBonus = hullTier >= 3 && shieldTier >= 3 ? 1 : 0;
  return Math.min(3, base + upgradeBonus) as ShipHazardRating;
}

export function canShipEnterHazardClass(
  shipRating: ShipHazardRating,
  sectorHazardClass: SectorHazardClass,
): boolean {
  return sectorHazardClass <= shipRating;
}

export function formatHazardClassLabel(hazardClass: SectorHazardClass): string {
  switch (hazardClass) {
    case 0:
      return 'Safe';
    case 1:
      return 'Class I';
    case 2:
      return 'Class II';
    case 3:
      return 'Class III';
  }
}

export function formatHazardProfileLabel(
  profile: SectorHazardProfile,
): string {
  switch (profile) {
    case 'NONE':
      return 'Clear Space';
    case 'RADIATION_STORM':
      return 'Radiation Storm';
    case 'GRAVITY_WELL':
      return 'Gravity Well';
    case 'EM_MAELSTROM':
      return 'EM Maelstrom';
    case 'EXOTIC_RIFT':
      return 'Exotic Rift';
  }
}

export function getHazardClassColor(hazardClass: SectorHazardClass): string {
  switch (hazardClass) {
    case 0:
      return '#94A3B8';
    case 1:
      return '#38BDF8';
    case 2:
      return '#F59E0B';
    case 3:
      return '#EF4444';
  }
}

export interface ComputeSectorHazardInput {
  globalSeed: string;
  gridX: number;
  gridY: number;
  kind: SectorKind;
  archetype: SystemArchetype;
  regionKind: GalacticRegionKind;
  stars: StarData[];
  phenomena: SectorPhenomenonData[];
}

export interface ComputedSectorHazard {
  hazardClass: SectorHazardClass;
  hazardProfile: SectorHazardProfile;
}

/**
 * Deterministically assigns an environmental Hazard Class (0–3) and Hazard Profile
 * based on distance from the starter origin, stellar remnants, archetype, and phenomena.
 *
 * - Origin & immediate ring (dist <= 1): always Safe (Class 0).
 * - Ring 2: at most Class I (accessible to starter ships).
 * - Ring 3–4: eligible for Class II (mid-game gate: Atlas / Meridian / Aegis or Mk III starter).
 * - Ring 5+: eligible for Class III (late-game gate: Titan / Heavy Cruiser or Mk III medium).
 */
export function computeSectorHazard(
  input: ComputeSectorHazardInput,
): ComputedSectorHazard {
  const {
    globalSeed,
    gridX,
    gridY,
    kind,
    archetype,
    regionKind,
    stars,
    phenomena,
  } = input;

  const dist = hexDistance(START_GRID_X, START_GRID_Y, gridX, gridY);
  if (dist <= 1) {
    return { hazardClass: 0, hazardProfile: 'NONE' };
  }

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::HAZARD::${gridX},${gridY}`),
  );

  const hasBlackHole = stars.some((s) => s.objectKind === 'BLACK_HOLE');
  const hasNeutronStar = stars.some((s) => s.objectKind === 'NEUTRON_STAR');
  const hasHotStar = stars.some(
    (s) => s.spectralClass === 'O' || s.spectralClass === 'B',
  );
  const hasEmStorm = phenomena.some((p) => p.kind === 'ION_STORM');
  const hasAnyPhenomenon = phenomena.length > 0;

  let hazardClass: SectorHazardClass = 0;

  if (dist === 2) {
    if (
      hasBlackHole ||
      hasNeutronStar ||
      hasHotStar ||
      hasEmStorm ||
      archetype === 'FORGE_SYSTEM' ||
      archetype === 'RELIC_ANOMALY' ||
      rng.chance(0.28)
    ) {
      hazardClass = 1;
    }
  } else if (dist <= 4) {
    if (
      hasBlackHole ||
      hasNeutronStar ||
      archetype === 'RELIC_ANOMALY' ||
      (archetype === 'FORGE_SYSTEM' && rng.chance(0.7)) ||
      (hasEmStorm && rng.chance(0.65)) ||
      (kind === 'EXOTIC_SYSTEM' && rng.chance(0.75)) ||
      rng.chance(0.18)
    ) {
      hazardClass = 2;
    } else if (hasHotStar || hasAnyPhenomenon || rng.chance(0.4)) {
      hazardClass = 1;
    }
  } else {
    // Outer frontier (dist >= 5): Class III gates appear around extreme remnants & deep voids
    if (
      hasBlackHole ||
      (hasNeutronStar && rng.chance(0.75)) ||
      (archetype === 'RELIC_ANOMALY' && rng.chance(0.65)) ||
      (regionKind === 'GALACTIC_VOID' && hasAnyPhenomenon && rng.chance(0.6)) ||
      (dist >= 7 && kind === 'EXOTIC_SYSTEM' && rng.chance(0.7)) ||
      (dist >= 8 && rng.chance(0.16))
    ) {
      hazardClass = 3;
    } else if (
      hasHotStar ||
      hasEmStorm ||
      archetype === 'FORGE_SYSTEM' ||
      kind === 'EXOTIC_SYSTEM' ||
      rng.chance(0.32)
    ) {
      hazardClass = 2;
    } else if (hasAnyPhenomenon || rng.chance(0.45)) {
      hazardClass = 1;
    }
  }

  const hasSupermassiveBlackHole = stars.some(
    (s) =>
      s.objectKind === 'BLACK_HOLE' && s.singularityClass === 'SUPERMASSIVE',
  );
  if (hasSupermassiveBlackHole && hazardClass > 0 && hazardClass < 3) {
    hazardClass = (hazardClass + 1) as SectorHazardClass;
  }

  if (hazardClass === 0) {
    return { hazardClass: 0, hazardProfile: 'NONE' };
  }

  let hazardProfile: SectorHazardProfile;
  if (hasBlackHole) {
    hazardProfile = 'GRAVITY_WELL';
  } else if (hasNeutronStar || archetype === 'RELIC_ANOMALY') {
    hazardProfile = rng.chance(0.55) ? 'EXOTIC_RIFT' : 'GRAVITY_WELL';
  } else if (hasEmStorm) {
    hazardProfile = 'EM_MAELSTROM';
  } else if (hasHotStar || archetype === 'FORGE_SYSTEM') {
    hazardProfile = 'RADIATION_STORM';
  } else {
    const profiles: readonly SectorHazardProfile[] = [
      'RADIATION_STORM',
      'EM_MAELSTROM',
      'GRAVITY_WELL',
      'EXOTIC_RIFT',
    ];
    hazardProfile = rng.pick(profiles);
  }

  return { hazardClass, hazardProfile };
}

function boostRichness(
  richness: DepositRichness,
  steps: number,
): DepositRichness {
  const order: readonly DepositRichness[] = ['TRACE', 'MODERATE', 'RICH'];
  const idx = order.indexOf(richness);
  if (idx < 0) return richness;
  return order[Math.min(order.length - 1, idx + steps)];
}

/**
 * Scales deposit richness upward in Class II–III hazardous sectors so braving
 * gated systems yields tangibly better ore and exotic returns.
 */
export function applyHazardDepositScaling(
  deposits: ResourceDeposit[] | undefined,
  hazardClass: SectorHazardClass,
): ResourceDeposit[] | undefined {
  if (!deposits || deposits.length === 0 || hazardClass < 2) {
    return deposits;
  }
  const boostSteps = hazardClass >= 3 ? 2 : 1;
  return deposits.map((dep) => ({
    ...dep,
    richness: boostRichness(dep.richness, boostSteps),
  }));
}

/**
 * Computes periodic ambient environmental surge damage for Class II–III sectors.
 * Returns raw damage per second during active surge pulses (0 between pulses).
 */
export function evaluateAmbientSectorHazard(
  sector: Pick<SectorData, 'hazardClass' | 'hazardProfile' | 'seed'>,
  worldTime: number,
): {
  surgeActive: boolean;
  surgeWarning: boolean;
  surgeIntensity: number;
  damagePerSecond: number;
  shieldMultiplier: number;
  hullMultiplier: number;
} {
  if (sector.hazardClass < 2 || sector.hazardProfile === 'NONE') {
    return {
      surgeActive: false,
      surgeWarning: false,
      surgeIntensity: 0,
      damagePerSecond: 0,
      shieldMultiplier: 1,
      hullMultiplier: 1,
    };
  }

  // Deterministic cycle: ~26s for Class II, ~20s for Class III
  const cycleSeconds = sector.hazardClass >= 3 ? 20 : 26;
  const warningDuration = 3.5;
  const activeDuration = sector.hazardClass >= 3 ? 5.0 : 4.0;
  const phaseOffset = (sector.seed % 1000) / 1000 * cycleSeconds;
  const phase = (worldTime + phaseOffset) % cycleSeconds;

  const surgeWarning = phase >= cycleSeconds - warningDuration;
  const surgeActive = phase < activeDuration;

  if (!surgeActive) {
    return {
      surgeActive: false,
      surgeWarning,
      surgeIntensity: surgeWarning
        ? (phase - (cycleSeconds - warningDuration)) / warningDuration
        : 0,
      damagePerSecond: 0,
      shieldMultiplier: 1,
      hullMultiplier: 1,
    };
  }

  // Smooth bell-curve intensity over the active surge window
  const norm = phase / activeDuration;
  const surgeIntensity = Math.sin(norm * Math.PI);
  const baseDps = sector.hazardClass >= 3 ? 19.0 : 11.0;

  let shieldMultiplier = 1.0;
  let hullMultiplier = 1.0;
  if (sector.hazardProfile === 'EM_MAELSTROM') {
    shieldMultiplier = 1.65;
    hullMultiplier = 0.45;
  } else if (sector.hazardProfile === 'RADIATION_STORM') {
    shieldMultiplier = 1.15;
    hullMultiplier = 1.25;
  } else if (sector.hazardProfile === 'EXOTIC_RIFT') {
    shieldMultiplier = 1.3;
    hullMultiplier = 1.15;
  } else if (sector.hazardProfile === 'GRAVITY_WELL') {
    shieldMultiplier = 0.9;
    hullMultiplier = 1.25;
  }

  return {
    surgeActive: true,
    surgeWarning: false,
    surgeIntensity,
    damagePerSecond: baseDps * (0.45 + 0.55 * surgeIntensity),
    shieldMultiplier,
    hullMultiplier,
  };
}

export interface SurgeShelterStatus {
  sheltered: boolean;
  shelterName: string | null;
}

/**
 * Checks whether the player ship is currently sheltered from Class II–III ambient
 * sector surges by docking, sitting inside a planet's magnetosphere/gravity sphere,
 * or holding within an NPC Enclave Outpost's shield perimeter.
 */
export function evaluateSurgeShelter(
  sector: SectorData,
  shipX: number,
  shipY: number,
  isDocked: boolean,
  worldTime: number,
  npcFactions?: readonly NpcFaction[],
): SurgeShelterStatus {
  if (isDocked) {
    return { sheltered: true, shelterName: 'Docked Outpost' };
  }

  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    const dist = Math.hypot(shipX - pPos.x, shipY - pPos.y);
    if (dist <= planet.gravitySphereRadius) {
      return { sheltered: true, shelterName: `${planet.name} Magnetosphere` };
    }
  }

  const npcCap = getNpcCapitalFactionAt(
    npcFactions,
    sector.gridX,
    sector.gridY,
  );
  if (npcCap) {
    const opPos = getNpcOutpostPosition(npcCap, sector, worldTime);
    const dist = Math.hypot(shipX - opPos.x, shipY - opPos.y);
    if (dist <= NPC_OUTPOST_HAIL_RANGE) {
      return {
        sheltered: true,
        shelterName: `${npcCap.outpost.stationName} Shield`,
      };
    }
  }

  return { sheltered: false, shelterName: null };
}
