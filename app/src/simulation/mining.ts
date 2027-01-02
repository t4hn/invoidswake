import {
  AsteroidBeltData,
  AsteroidNodeRuntimeState,
  HostileShip,
  MiningBeamHitKind,
  MiningBeamState,
  MiningExtractionStatus,
  NavigationWaypoint,
  PhysicalAsteroidData,
  ResourceDeposit,
  SectorData,
  SectorEcologyState,
  ShipHullType,
} from '../types/universe';
import { hashStringToSeed, SeededRng } from './prng';
import {
  getAsteroidTransform,
  getMoonPosition,
  getPlanetPosition,
  getSectorSystemCenter,
} from './orbitalMath';
import { getHostileColorVariant, getHostileSpec } from './hostiles';
import { BIO_SPECIES_PROFILES } from './xenobiology';

export const MINING_BEAM_MAX_RANGE = 380;
export const MINING_BEAM_GIMBAL_HALF_ARC = (32 * Math.PI) / 180;
export const MINING_EXTRACTION_CYCLE_DURATION = 1.8;
export const ASTEROID_NODE_REGEN_DURATION = 90;
export const MAX_MINING_PICKUPS = 12;

export function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function createIdleMiningBeamState(): MiningBeamState {
  return {
    active: false,
    intensity: 0,
    originX: 0,
    originY: 0,
    endX: 0,
    endY: 0,
    length: 0,
    beamAngle: 0,
    hasImpact: false,
    impactKind: null,
    impactColor: null,
    impactNormalAngle: 0,
    isGimbalLocked: false,
    targetId: null,
    targetName: null,
    extractionProgress: 0,
    extractionStatus: 'IDLE',
    lockedTargetCyclesRemaining: null,
    lockedTargetMaxCycles: null,
    beamMode: 'MINING',
    wildlifeTarget: null,
  };
}

export function isAsteroidNodeDepleted(
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  asteroidId: string,
  worldTime: number,
): boolean {
  const entry = asteroidNodes[asteroidId];
  return Boolean(
    entry &&
      entry.depletedAtWorldTime !== null &&
      worldTime - entry.depletedAtWorldTime < ASTEROID_NODE_REGEN_DURATION,
  );
}

export function findPhysicalAsteroidInSector(
  sector: SectorData,
  asteroidId: string,
): { asteroid: PhysicalAsteroidData; belt: AsteroidBeltData } | null {
  for (const belt of sector.asteroidBelts) {
    for (const ast of belt.asteroids) {
      if (ast.id === asteroidId) {
        return { asteroid: ast, belt };
      }
    }
  }
  return null;
}

export interface ResolvedMiningTarget {
  mineable: boolean;
  status: MiningExtractionStatus;
  deposits: ResourceDeposit[];
  targetName: string;
  isAsteroidNode: boolean;
  maxCycles: number | null;
  remainingCycles: number | null;
}

export function resolveMiningTargetInfo(
  sector: SectorData,
  targetId: string | null,
  impactKind: MiningBeamHitKind | null,
  scannedSet: Set<string>,
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  worldTime: number,
  isFallenVoidgateSalvagedFlag: boolean = false,
): ResolvedMiningTarget {
  if (!targetId || !impactKind) {
    return {
      mineable: false,
      status: 'IDLE',
      deposits: [],
      targetName: '',
      isAsteroidNode: false,
      maxCycles: null,
      remainingCycles: null,
    };
  }

  if (impactKind === 'FALLEN_VOIDGATE') {
    const wreck = sector.fallenVoidgateWreck;
    if (!wreck || wreck.id !== targetId) {
      return {
        mineable: false,
        status: 'NON_MINEABLE',
        deposits: [],
        targetName: 'Fallen Voidgate',
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }
    if (isFallenVoidgateSalvagedFlag) {
      return {
        mineable: false,
        status: 'DEPLETED',
        deposits: [],
        targetName: wreck.name,
        isAsteroidNode: false,
        maxCycles: 1,
        remainingCycles: 0,
      };
    }
    if (!scannedSet.has(wreck.id)) {
      return {
        mineable: false,
        status: 'SCAN_REQUIRED',
        deposits: [],
        targetName: wreck.name,
        isAsteroidNode: false,
        maxCycles: 1,
        remainingCycles: 1,
      };
    }
    return {
      mineable: true,
      status: 'EXTRACTING',
      deposits: [],
      targetName: wreck.name,
      isAsteroidNode: false,
      maxCycles: 1,
      remainingCycles: 1,
    };
  }

  if (impactKind === 'ASTEROID') {
    const found = findPhysicalAsteroidInSector(sector, targetId);
    const ast = found?.asteroid;
    const isBioNest = Boolean(ast?.isBioNest);
    const isMineral = Boolean(
      ast?.isMineralNode && ast.deposits && ast.deposits.length > 0,
    );
    if (!ast || (!isMineral && !isBioNest)) {
      return {
        mineable: false,
        status: 'NON_MINEABLE',
        deposits: [],
        targetName: 'Asteroid',
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }
    const resolvedDeposits: ResourceDeposit[] = isBioNest
      ? [{ resourceId: 'hive_resin', richness: 'MODERATE' }]
      : ast.deposits!;
    const maxCycles = ast.maxCycles ?? (isBioNest ? 3 : 4);
    if (isAsteroidNodeDepleted(asteroidNodes, ast.id, worldTime)) {
      return {
        mineable: false,
        status: 'DEPLETED',
        deposits: resolvedDeposits,
        targetName: isBioNest ? 'Depleted Bio-Nest' : 'Depleted Asteroid',
        isAsteroidNode: true,
        maxCycles,
        remainingCycles: 0,
      };
    }
    const runtime = asteroidNodes[ast.id];
    const remainingCycles =
      runtime && runtime.depletedAtWorldTime === null
        ? Math.max(1, runtime.remainingCycles)
        : maxCycles;
    return {
      mineable: true,
      status: 'EXTRACTING',
      deposits: resolvedDeposits,
      targetName: isBioNest ? 'Swarmer Bio-Nest' : 'Mineral Asteroid',
      isAsteroidNode: true,
      maxCycles,
      remainingCycles,
    };
  }

  if (impactKind === 'PLANET') {
    const planet = sector.planets.find((p) => p.id === targetId);
    if (planet) {
      const deposits = planet.deposits ?? [];
      if (deposits.length === 0) {
        return {
          mineable: false,
          status: 'NON_MINEABLE',
          deposits: [],
          targetName: planet.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      if (!scannedSet.has(planet.id)) {
        return {
          mineable: false,
          status: 'SCAN_REQUIRED',
          deposits,
          targetName: planet.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      return {
        mineable: true,
        status: 'EXTRACTING',
        deposits,
        targetName: planet.name,
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }

    const rogue = sector.pois.find(
      (poi) => poi.id === targetId && poi.kind === 'ROGUE_PLANET',
    );
    if (rogue) {
      const deposits = rogue.deposits ?? [];
      if (deposits.length === 0) {
        return {
          mineable: false,
          status: 'NON_MINEABLE',
          deposits: [],
          targetName: rogue.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      if (!scannedSet.has(rogue.id)) {
        return {
          mineable: false,
          status: 'SCAN_REQUIRED',
          deposits,
          targetName: rogue.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      return {
        mineable: true,
        status: 'EXTRACTING',
        deposits,
        targetName: rogue.name,
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }
  }

  if (impactKind === 'MOON') {
    for (const planet of sector.planets) {
      const moon = planet.moons.find((m) => m.id === targetId);
      if (moon) {
        const deposits = moon.deposits ?? [];
        if (deposits.length === 0) {
          return {
            mineable: false,
            status: 'NON_MINEABLE',
            deposits: [],
            targetName: moon.name,
            isAsteroidNode: false,
            maxCycles: null,
            remainingCycles: null,
          };
        }
        if (!scannedSet.has(moon.id)) {
          return {
            mineable: false,
            status: 'SCAN_REQUIRED',
            deposits,
            targetName: moon.name,
            isAsteroidNode: false,
            maxCycles: null,
            remainingCycles: null,
          };
        }
        return {
          mineable: true,
          status: 'EXTRACTING',
          deposits,
          targetName: moon.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
    }
  }

  return {
    mineable: false,
    status: 'NON_MINEABLE',
    deposits: [],
    targetName: 'Asteroid Belt',
    isAsteroidNode: false,
    maxCycles: null,
    remainingCycles: null,
  };
}

function getDepositWeight(richness: ResourceDeposit['richness']): number {
  switch (richness) {
    case 'RICH':
      return 5;
    case 'MODERATE':
      return 2.5;
    case 'TRACE':
    default:
      return 1;
  }
}

export function rollRichnessWeightedDeposit(
  deposits: ResourceDeposit[],
  cycleCounter: number,
  targetId: string,
): { deposit: ResourceDeposit; quantity: number } {
  const rng = new SeededRng(
    (hashStringToSeed(targetId) ^ Math.imul(cycleCounter + 1, 0x9e3779b1)) >>> 0,
  );
  let totalWeight = 0;
  for (const dep of deposits) {
    totalWeight += getDepositWeight(dep.richness);
  }
  let roll = rng.next() * totalWeight;
  let chosen = deposits[0];
  for (const dep of deposits) {
    roll -= getDepositWeight(dep.richness);
    if (roll <= 0) {
      chosen = dep;
      break;
    }
  }
  const quantity =
    chosen.richness === 'RICH'
      ? rng.int(4, 6)
      : chosen.richness === 'MODERATE'
        ? rng.int(2, 4)
        : rng.int(1, 2);
  return { deposit: chosen, quantity };
}

function getShipNoseOffset(hullType: ShipHullType): number {
  switch (hullType) {
    case 'VANGUARD_DART':
      return 25;
    case 'COURIER_FREIGHTER':
      return 30;
    case 'VESTA_MINER':
      return 28;
    case 'MAGPIE_SKIFF':
      return 26;
    case 'ATLAS_FREIGHTER':
      return 32;
    case 'MERIDIAN_CORVETTE':
      return 43;
    case 'AEGIS_CARTOGRAPHER':
      return 27;
    case 'TITAN_HAULER':
      return 52;
    case 'VANGUARD_ESCORT':
      return 42;
    case 'VIPER_INTERCEPTOR':
      return 34;
    case 'SHADE_INTERCEPTOR':
      return 35;
    case 'HEAVY_CRUISER':
      return 42;
    case 'HELIOS_SURVEYOR':
    default:
      return 25;
  }
}

/**
 * Closest positive ray-circle intersection distance t in [0, maxRange], or null if no hit.
 */
function intersectRayCircle(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  radius: number,
  maxRange: number,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) * 0.5;
  if (t1 >= 0 && t1 <= maxRange) return t1;
  // If beam emitter started just inside the outer radius, clamp to a tiny forward contact
  const t2 = (-b + sqrtDisc) * 0.5;
  if (t1 < 0 && t2 > 0) return 4;
  return null;
}

interface MiningGimbalCandidate {
  id: string;
  name: string;
  kind: MiningBeamHitKind;
  color: string;
  aimAngle: number;
  hitDistance: number;
  priorityTier: number;
}

interface BeamWildlifeTarget {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  kind: 'WILDLIFE_DOCILE' | 'WILDLIFE_HOSTILE';
  color: string;
}

function collectBeamWildlifeTargets(
  ecology?: SectorEcologyState,
  hostiles?: readonly HostileShip[],
  sectorKey?: string,
): BeamWildlifeTarget[] {
  const out: BeamWildlifeTarget[] = [];

  if (hostiles && hostiles.length > 0) {
    for (const h of hostiles) {
      if (h.factionId !== 'VOID_FAUNA') continue;
      const spec = getHostileSpec(h.archetypeId);
      const variant = getHostileColorVariant(h.archetypeId, h.colorVariantId);
      out.push({
        id: h.id,
        name: h.name,
        x: h.x,
        y: h.y,
        radius: Math.max(16, spec.collisionRadius + 6),
        kind: 'WILDLIFE_HOSTILE',
        color: variant?.accentColor ?? spec.accentColor,
      });
    }
  }

  if (ecology && (!sectorKey || ecology.sectorKey === sectorKey)) {
    for (const lev of ecology.leviathans) {
      out.push({
        id: lev.id,
        name: lev.variantLabel ? `${lev.variantLabel} Void Leviathan` : 'Void Leviathan',
        x: lev.x,
        y: lev.y,
        radius: BIO_SPECIES_PROFILES.VOID_LEVIATHAN.captureHitRadius * lev.scale,
        kind: 'WILDLIFE_DOCILE',
        color: lev.accentColor || '#2DD4BF',
      });
    }
    for (const manta of ecology.mantas) {
      out.push({
        id: manta.id,
        name: manta.variantLabel ? `${manta.variantLabel} Corona Manta` : 'Corona Manta',
        x: manta.x,
        y: manta.y,
        radius: BIO_SPECIES_PROFILES.CORONA_MANTA.captureHitRadius * manta.scale,
        kind: 'WILDLIFE_DOCILE',
        color: manta.wingColor || '#FBBF24',
      });
    }
    for (const cluster of ecology.swarmerClusters) {
      let cx = cluster.nestX;
      let cy = cluster.nestY;
      if (cluster.boids.length > 0) {
        let bx = 0;
        let by = 0;
        for (const b of cluster.boids) {
          bx += b.x;
          by += b.y;
        }
        cx = bx / cluster.boids.length;
        cy = by / cluster.boids.length;
      }
      out.push({
        id: cluster.id,
        name: cluster.variantLabel ? `${cluster.variantLabel} Asteroid Swarmer` : 'Asteroid Swarmer',
        x: cx,
        y: cy,
        radius: BIO_SPECIES_PROFILES.ASTEROID_SWARMER.captureHitRadius,
        kind: 'WILDLIFE_DOCILE',
        color: cluster.glowColor || '#A3E635',
      });
    }
    for (const jelly of ecology.jellies) {
      out.push({
        id: jelly.id,
        name: jelly.variantLabel ? `${jelly.variantLabel} Aether Jelly` : 'Aether Jelly',
        x: jelly.x,
        y: jelly.y,
        radius: BIO_SPECIES_PROFILES.AETHER_JELLY.captureHitRadius * jelly.scale,
        kind: 'WILDLIFE_DOCILE',
        color: jelly.filamentColor || '#C084FC',
      });
    }
    for (const naut of ecology.nautiluses ?? []) {
      out.push({
        id: naut.id,
        name: naut.variantLabel ? `${naut.variantLabel} Glacial Nautilus` : 'Glacial Nautilus',
        x: naut.x,
        y: naut.y,
        radius: BIO_SPECIES_PROFILES.GLACIAL_NAUTILUS.captureHitRadius * naut.scale,
        kind: 'WILDLIFE_DOCILE',
        color: naut.ciliaColor || '#38BDF8',
      });
    }
    for (const strider of ecology.striders ?? []) {
      out.push({
        id: strider.id,
        name: strider.variantLabel ? `${strider.variantLabel} Prism Strider` : 'Prism Strider',
        x: strider.x,
        y: strider.y,
        radius: BIO_SPECIES_PROFILES.PRISM_STRIDER.captureHitRadius * strider.scale,
        kind: 'WILDLIFE_DOCILE',
        color: strider.prismColor || '#818CF8',
      });
    }
    for (const drifter of ecology.drifters ?? []) {
      out.push({
        id: drifter.id,
        name: drifter.variantLabel ? `${drifter.variantLabel} Solar Drifter` : 'Solar Drifter',
        x: drifter.x,
        y: drifter.y,
        radius: BIO_SPECIES_PROFILES.SOLAR_DRIFTER.captureHitRadius * drifter.scale,
        kind: 'WILDLIFE_DOCILE',
        color: drifter.sailColor || '#FB923C',
      });
    }
  }

  return out;
}

/**
 * Evaluates a ray along `rayAngle` from `(originX, originY)` against all valid celestial
 * targets and live wildlife in the sector.
 */
function raycastMiningBeam(
  originX: number,
  originY: number,
  rayAngle: number,
  sector: SectorData,
  worldTime: number,
  maxRange: number = MINING_BEAM_MAX_RANGE,
  wildlifeTargets: readonly BeamWildlifeTarget[] = [],
): {
  length: number;
  hasImpact: boolean;
  impactKind: MiningBeamHitKind | null;
  impactColor: string | null;
  impactNormalAngle: number;
  targetId: string | null;
  targetName: string | null;
} {
  const dx = Math.cos(rayAngle);
  const dy = Math.sin(rayAngle);
  let bestT = maxRange;
  let hasImpact = false;
  let impactKind: MiningBeamHitKind | null = null;
  let impactColor: string | null = null;
  let impactNormalAngle = rayAngle + Math.PI;
  let targetId: string | null = null;
  let targetName: string | null = null;

  const tryCircleHit = (
    id: string,
    name: string,
    cx: number,
    cy: number,
    radius: number,
    kind: MiningBeamHitKind,
    color: string,
  ) => {
    const t = intersectRayCircle(
      originX,
      originY,
      dx,
      dy,
      cx,
      cy,
      radius,
      bestT,
    );
    if (t !== null && t < bestT) {
      bestT = t;
      hasImpact = true;
      impactKind = kind;
      impactColor = color;
      targetId = id;
      targetName = name;
      const hx = originX + dx * t;
      const hy = originY + dy * t;
      impactNormalAngle = Math.atan2(hy - cy, hx - cx);
    }
  };

  // 0. Live Spaceborne Wildlife (Hostile VOID_FAUNA & Non-lethal Ecology)
  for (const w of wildlifeTargets) {
    tryCircleHit(w.id, w.name, w.x, w.y, w.radius, w.kind, w.color);
  }

  // 1. Planets & Moons
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    tryCircleHit(
      planet.id,
      planet.name,
      pPos.x,
      pPos.y,
      planet.radius,
      'PLANET',
      planet.color,
    );

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pPos, worldTime);
      tryCircleHit(
        moon.id,
        moon.name,
        mPos.x,
        mPos.y,
        moon.radius,
        'MOON',
        moon.color,
      );
    }
  }

  // 2. Rogue Planet POIs
  for (const poi of sector.pois) {
    if (poi.kind === 'ROGUE_PLANET') {
      tryCircleHit(
        poi.id,
        poi.name,
        poi.x,
        poi.y,
        poi.radius,
        'PLANET',
        poi.color,
      );
    }
  }

  // 3. Physical Asteroids inside Asteroid Belts
  for (const belt of sector.asteroidBelts) {
    for (const ast of belt.asteroids) {
      const tf = getAsteroidTransform(ast, worldTime);
      tryCircleHit(
        ast.id,
        ast.isBioNest
          ? 'Swarmer Bio-Nest'
          : ast.isMineralNode
            ? 'Mineral Asteroid'
            : 'Asteroid',
        tf.x,
        tf.y,
        ast.radius,
        'ASTEROID',
        (ast.isBioNest ? '#A3E635' : ast.isMineralNode ? ast.veinColor : undefined) ||
          ast.color ||
          belt.color,
      );
    }
  }

  // 3b. Fallen Voidgate Wreck (ancient shattered stargate)
  if (sector.fallenVoidgateWreck) {
    const wreck = sector.fallenVoidgateWreck;
    tryCircleHit(
      wreck.id,
      wreck.name,
      wreck.x,
      wreck.y,
      wreck.radius,
      'FALLEN_VOIDGATE',
      '#38BDF8',
    );
  }

  // 4. Asteroid Belt Ring annulus fallback when aiming into dense belt rubble between rocks
  if (!hasImpact && sector.asteroidBelts.length > 0) {
    const sysCenter = getSectorSystemCenter(sector);
    const relX = originX - sysCenter.x;
    const relY = originY - sysCenter.y;
    const originR = Math.hypot(relX, relY);
    for (const belt of sector.asteroidBelts) {
      if (originR >= belt.innerRadius && originR <= belt.outerRadius) {
        const beltHitT = Math.min(bestT, 165);
        if (beltHitT < bestT) {
          bestT = beltHitT;
          hasImpact = true;
          impactKind = 'BELT_RING';
          impactColor = belt.color;
          targetId = belt.id;
          targetName = 'Asteroid Belt';
          impactNormalAngle = rayAngle + Math.PI;
        }
      } else if (originR < belt.innerRadius) {
        const b = 2 * (relX * dx + relY * dy);
        const c =
          relX * relX +
          relY * relY -
          belt.innerRadius * belt.innerRadius;
        const disc = b * b - 4 * c;
        const tRim = disc >= 0 ? (-b + Math.sqrt(disc)) * 0.5 : null;
        if (tRim !== null && tRim >= 0 && tRim <= bestT) {
          const hitT = Math.min(bestT, tRim + 14);
          bestT = hitT;
          hasImpact = true;
          impactKind = 'BELT_RING';
          impactColor = belt.color;
          targetId = belt.id;
          targetName = 'Asteroid Belt';
          impactNormalAngle = rayAngle + Math.PI;
        }
      } else {
        const tOuter = intersectRayCircle(
          originX,
          originY,
          dx,
          dy,
          sysCenter.x,
          sysCenter.y,
          belt.outerRadius,
          bestT,
        );
        if (tOuter !== null && tOuter < bestT) {
          const hitT = Math.min(bestT, tOuter + 14);
          bestT = hitT;
          hasImpact = true;
          impactKind = 'BELT_RING';
          impactColor = belt.color;
          targetId = belt.id;
          targetName = 'Asteroid Belt';
          impactNormalAngle = rayAngle + Math.PI;
        }
      }
    }
  }

  return {
    length: bestT,
    hasImpact,
    impactKind,
    impactColor,
    impactNormalAngle,
    targetId,
    targetName,
  };
}

/**
 * Computes deterministic world-space Mining / Containment Beam state with a ±32° forward turret gimbal
 * that automatically articulates onto the nearest valid celestial target or spaceborne creature
 * (automatically shifting into Containment Capture mode on wildlife).
 */
export function computeMiningBeamState(
  prevBeam: MiningBeamState,
  active: boolean,
  shipX: number,
  shipY: number,
  angle: number,
  hullType: ShipHullType,
  sector: SectorData,
  activeWaypoint: NavigationWaypoint | null,
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  scannedSet: Set<string>,
  worldTime: number,
  dt: number,
  maxRange: number = MINING_BEAM_MAX_RANGE,
  ecology?: SectorEcologyState,
  hostiles?: readonly HostileShip[],
): MiningBeamState {
  const noseOffset = getShipNoseOffset(hullType);
  const noseDx = Math.cos(angle);
  const noseDy = Math.sin(angle);
  const originX = shipX + noseDx * noseOffset;
  const originY = shipY + noseDy * noseOffset;

  const nextIntensity = active
    ? Math.min(1, prevBeam.intensity + dt * 11)
    : Math.max(0, prevBeam.intensity - dt * 9.5);

  if (!active && nextIntensity <= 0.005) {
    return {
      ...createIdleMiningBeamState(),
      originX,
      originY,
      endX: originX,
      endY: originY,
      beamAngle: angle,
    };
  }

  const sectorWaypoint =
    activeWaypoint && activeWaypoint.sectorKey === sector.key
      ? activeWaypoint
      : null;

  const wildlifeTargets = collectBeamWildlifeTargets(
    ecology,
    hostiles,
    sector.key,
  );

  let bestCandidate: MiningGimbalCandidate | null = null;

  const isBetterCandidate = (
    next: MiningGimbalCandidate,
    current: MiningGimbalCandidate | null,
  ): boolean => {
    if (!current) return true;
    // Lower priorityTier wins (0: Waypoint / Active Wildlife, 1: Active Mineable, 2: Unscanned Body, 3: Barren/Depleted Rock, 4: Belt Rubble)
    if (next.priorityTier !== current.priorityTier) {
      return next.priorityTier < current.priorityTier;
    }
    return next.hitDistance < current.hitDistance;
  };

  const considerCircleTarget = (
    id: string,
    name: string,
    cx: number,
    cy: number,
    radius: number,
    kind: MiningBeamHitKind,
    color: string,
    priorityTier: number,
  ) => {
    const vx = cx - originX;
    const vy = cy - originY;
    const centerDist = Math.hypot(vx, vy);
    const minSurfaceDist = Math.max(0, centerDist - radius);
    if (minSurfaceDist > maxRange) return;

    const toCenterAngle = centerDist > 0.001 ? Math.atan2(vy, vx) : angle;
    const centerOffset = normalizeAngleDiff(toCenterAngle, angle);
    const angularRadius =
      centerDist > radius
        ? Math.asin(Math.min(1, radius / centerDist))
        : Math.PI;

    // Target must intersect the forward ±32° turret gimbal cone
    if (Math.abs(centerOffset) > MINING_BEAM_GIMBAL_HALF_ARC + angularRadius) {
      return;
    }

    // Aim cleanly toward the body center when inside ±32°, or clamp at the ±32° gimbal stop
    const clampedOffset = Math.max(
      -MINING_BEAM_GIMBAL_HALF_ARC,
      Math.min(MINING_BEAM_GIMBAL_HALF_ARC, centerOffset),
    );
    const aimAngle = angle + clampedOffset;
    const t = intersectRayCircle(
      originX,
      originY,
      Math.cos(aimAngle),
      Math.sin(aimAngle),
      cx,
      cy,
      radius,
      maxRange,
    );
    if (t === null || t > maxRange) return;

    const candidate: MiningGimbalCandidate = {
      id,
      name,
      kind,
      color,
      aimAngle,
      hitDistance: t,
      priorityTier,
    };
    if (isBetterCandidate(candidate, bestCandidate)) {
      bestCandidate = candidate;
    }
  };

  // 0. Live Spaceborne Wildlife (Hostile VOID_FAUNA & Non-lethal Ecology) — Tier 1 (or Tier 0 if already locked)
  for (const w of wildlifeTargets) {
    const alreadyLocked = prevBeam.active && prevBeam.targetId === w.id;
    considerCircleTarget(
      w.id,
      w.name,
      w.x,
      w.y,
      w.radius,
      w.kind,
      w.color,
      alreadyLocked ? 0 : 1,
    );
  }

  // 1. Planets & Moons
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    const isWaypoint =
      sectorWaypoint?.targetKind === 'PLANET' &&
      sectorWaypoint.targetId === planet.id;
    const isScanned = scannedSet.has(planet.id);
    const planetTier = isWaypoint ? 0 : isScanned ? 1 : 2;
    considerCircleTarget(
      planet.id,
      planet.name,
      pPos.x,
      pPos.y,
      planet.radius,
      'PLANET',
      planet.color,
      planetTier,
    );

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pPos, worldTime);
      const isMoonWaypoint =
        sectorWaypoint?.targetKind === 'MOON' &&
        sectorWaypoint.targetId === moon.id;
      const isMoonScanned = scannedSet.has(moon.id);
      const moonTier = isMoonWaypoint ? 0 : isMoonScanned ? 1 : 2;
      considerCircleTarget(
        moon.id,
        moon.name,
        mPos.x,
        mPos.y,
        moon.radius,
        'MOON',
        moon.color,
        moonTier,
      );
    }
  }

  // 2. Rogue Planet POIs
  for (const poi of sector.pois) {
    if (poi.kind === 'ROGUE_PLANET') {
      const isWaypoint =
        sectorWaypoint?.targetKind === 'POI' &&
        sectorWaypoint.targetId === poi.id;
      const isScanned = scannedSet.has(poi.id);
      const poiTier = isWaypoint ? 0 : isScanned ? 1 : 2;
      considerCircleTarget(
        poi.id,
        poi.name,
        poi.x,
        poi.y,
        poi.radius,
        'PLANET',
        poi.color,
        poiTier,
      );
    }
  }

  // 3. Physical Asteroids inside Asteroid Belts (active mineral asteroids get Tier 1; depleted/barren get Tier 3)
  for (const belt of sector.asteroidBelts) {
    for (const ast of belt.asteroids) {
      const tf = getAsteroidTransform(ast, worldTime);
      const isActiveMineral =
        Boolean(ast.isMineralNode || ast.isBioNest) &&
        !isAsteroidNodeDepleted(asteroidNodes, ast.id, worldTime);
      considerCircleTarget(
        ast.id,
        ast.isBioNest
          ? 'Swarmer Bio-Nest'
          : isActiveMineral
            ? 'Mineral Asteroid'
            : 'Asteroid',
        tf.x,
        tf.y,
        ast.radius,
        'ASTEROID',
        (ast.isBioNest
          ? '#A3E635'
          : isActiveMineral
            ? ast.veinColor
            : undefined) ||
          ast.color ||
          belt.color,
        isActiveMineral ? 1 : 3,
      );
    }
  }

  // 3b. Fallen Voidgate Wreck gimbal target (Tier 1 when scanned, Tier 2 when unscanned)
  if (sector.fallenVoidgateWreck) {
    const wreck = sector.fallenVoidgateWreck;
    const isWaypoint =
      sectorWaypoint?.targetKind === 'FALLEN_VOIDGATE' &&
      sectorWaypoint.targetId === wreck.id;
    const isScanned = scannedSet.has(wreck.id);
    const wreckTier = isWaypoint ? 0 : isScanned ? 1 : 2;
    considerCircleTarget(
      wreck.id,
      wreck.name,
      wreck.x,
      wreck.y,
      wreck.radius,
      'FALLEN_VOIDGATE',
      '#38BDF8',
      wreckTier,
    );
  }

  // 4. Asteroid Belt Ring annulus candidates when within range and ±32° forward cone
  if (sector.asteroidBelts.length > 0) {
    const sysCenter = getSectorSystemCenter(sector);
    const relX = originX - sysCenter.x;
    const relY = originY - sysCenter.y;
    const originR = Math.hypot(relX, relY);
    for (const belt of sector.asteroidBelts) {
      if (originR >= belt.innerRadius && originR <= belt.outerRadius) {
        const candidate: MiningGimbalCandidate = {
          id: belt.id,
          name: 'Asteroid Belt',
          kind: 'BELT_RING',
          color: belt.color,
          aimAngle: angle,
          hitDistance: 165,
          priorityTier: 4,
        };
        if (isBetterCandidate(candidate, bestCandidate)) {
          bestCandidate = candidate;
        }
      } else if (originR < belt.innerRadius) {
        const outwardAngle =
          originR > 0.001 ? Math.atan2(relY, relX) : angle;
        const radialOffset = normalizeAngleDiff(outwardAngle, angle);
        const clampedOffset = Math.max(
          -MINING_BEAM_GIMBAL_HALF_ARC,
          Math.min(MINING_BEAM_GIMBAL_HALF_ARC, radialOffset),
        );
        const aimAngle = angle + clampedOffset;
        const rdx = Math.cos(aimAngle);
        const rdy = Math.sin(aimAngle);
        const b = 2 * (relX * rdx + relY * rdy);
        const c =
          relX * relX +
          relY * relY -
          belt.innerRadius * belt.innerRadius;
        const disc = b * b - 4 * c;
        const tRim = disc >= 0 ? (-b + Math.sqrt(disc)) * 0.5 : null;
        if (tRim !== null && tRim >= 0 && tRim <= maxRange) {
          const candidate: MiningGimbalCandidate = {
            id: belt.id,
            name: 'Asteroid Belt',
            kind: 'BELT_RING',
            color: belt.color,
            aimAngle,
            hitDistance: Math.min(maxRange, tRim + 14),
            priorityTier: 4,
          };
          if (isBetterCandidate(candidate, bestCandidate)) {
            bestCandidate = candidate;
          }
        }
      } else {
        const inwardAngle = Math.atan2(-relY, -relX);
        const radialOffset = normalizeAngleDiff(inwardAngle, angle);
        const clampedOffset = Math.max(
          -MINING_BEAM_GIMBAL_HALF_ARC,
          Math.min(MINING_BEAM_GIMBAL_HALF_ARC, radialOffset),
        );
        const aimAngle = angle + clampedOffset;
        const tOuter = intersectRayCircle(
          originX,
          originY,
          Math.cos(aimAngle),
          Math.sin(aimAngle),
          sysCenter.x,
          sysCenter.y,
          belt.outerRadius,
          maxRange,
        );
        if (tOuter !== null && tOuter <= maxRange) {
          const candidate: MiningGimbalCandidate = {
            id: belt.id,
            name: 'Asteroid Belt',
            kind: 'BELT_RING',
            color: belt.color,
            aimAngle,
            hitDistance: Math.min(maxRange, tOuter + 14),
            priorityTier: 4,
          };
          if (isBetterCandidate(candidate, bestCandidate)) {
            bestCandidate = candidate;
          }
        }
      }
    }
  }

  const lockedCandidate: MiningGimbalCandidate | null = bestCandidate;
  const desiredBeamAngle = lockedCandidate ? lockedCandidate.aimAngle : angle;

  // Smoothly slew turret gimbal while firing (snap immediately on first ignition frame)
  let beamAngle = desiredBeamAngle;
  if (prevBeam.intensity > 0.05 && dt > 0) {
    const diff = normalizeAngleDiff(desiredBeamAngle, prevBeam.beamAngle);
    const slewAlpha = 1 - Math.exp(-26 * dt);
    beamAngle =
      Math.abs(diff) < 0.015
        ? desiredBeamAngle
        : prevBeam.beamAngle + diff * slewAlpha;
    // Enforce hard ±32° mechanical gimbal limit relative to current ship heading
    const relOffset = normalizeAngleDiff(beamAngle, angle);
    if (Math.abs(relOffset) > MINING_BEAM_GIMBAL_HALF_ARC) {
      beamAngle = angle + Math.sign(relOffset) * MINING_BEAM_GIMBAL_HALF_ARC;
    }
  }

  const hit = raycastMiningBeam(
    originX,
    originY,
    beamAngle,
    sector,
    worldTime,
    maxRange,
    wildlifeTargets,
  );
  const dx = Math.cos(beamAngle);
  const dy = Math.sin(beamAngle);
  const isWildlifeHit =
    hit.impactKind === 'WILDLIFE_DOCILE' ||
    hit.impactKind === 'WILDLIFE_HOSTILE';

  return {
    active,
    intensity: nextIntensity,
    originX,
    originY,
    endX: originX + dx * hit.length,
    endY: originY + dy * hit.length,
    length: hit.length,
    beamAngle,
    hasImpact: hit.hasImpact,
    impactKind: hit.impactKind,
    impactColor: hit.impactColor,
    impactNormalAngle: hit.impactNormalAngle,
    isGimbalLocked: Boolean(lockedCandidate) && hit.hasImpact,
    targetId: hit.targetId,
    targetName: hit.targetName,
    extractionProgress: 0,
    extractionStatus: 'IDLE',
    lockedTargetCyclesRemaining: null,
    lockedTargetMaxCycles: null,
    beamMode: isWildlifeHit ? 'CONTAINMENT' : 'MINING',
    wildlifeTarget: null,
  };
}
