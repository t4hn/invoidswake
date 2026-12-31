import type {
  ShipHullType,
  ShipLiveryId,
  StationDeckState,
  StationTrafficState,
  StationVisitorShip,
  Vec2,
} from '../types/universe';
import {
  checkHexBoundaryCross,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
} from './hexMath';
import { getShipLiverySpec } from './liveries';
import { normalizeAngleDiff } from './mining';
import { hashStringToSeed, SeededRng } from './prng';
import { getShipSpec } from './ships';
import { getStationDeckLevel } from './stationModifiers';
import {
  getResolvedOutpostPosition,
  ResolvedSectorOutpost,
} from './territory';

/** Tier 1 civilian / contractor hulls available starting at Repair & Upgrade Bay Level 2. */
export const STATION_TRAFFIC_TIER_1_HULLS: readonly ShipHullType[] = [
  'HELIOS_SURVEYOR',
  'VANGUARD_DART',
  'COURIER_FREIGHTER',
  'VESTA_MINER',
  'MAGPIE_SKIFF',
] as const;

/** Tier 2 specialist hulls added at Repair & Upgrade Bay Level 3+. */
export const STATION_TRAFFIC_TIER_2_HULLS: readonly ShipHullType[] = [
  'ATLAS_FREIGHTER',
  'CERES_PROSPECTOR',
  'MERIDIAN_CORVETTE',
] as const;

/** Tier 3 deep-space hulls included occasionally at Repair & Upgrade Bay Level 3+. */
export const STATION_TRAFFIC_TIER_3_HULLS: readonly ShipHullType[] = [
  'AEGIS_CARTOGRAPHER',
  'TITAN_HAULER',
  'SOLARIS_FRIGATE',
  'VANGUARD_ESCORT',
  'VIPER_INTERCEPTOR',
] as const;

/** Varied civilian & contractor paint liveries applied to ambient station visitors. */
export const CIVILIAN_TRAFFIC_LIVERIES: readonly ShipLiveryId[] = [
  'STANDARD',
  'POLAR_SURVEY',
  'SOLAR_VANGUARD',
  'DEEP_COBALT',
  'VIRIDIAN_RECON',
  'FOUNDRY_HAZARD',
  'CARTOGRAPHER_INDIGO',
  'PROSPECTOR_FORGE',
  'CRIMSON_CORSAIR',
  'BIOLUME_DRIFT',
] as const;

const CALLSIGN_PREFIXES = [
  'CIV',
  'MV',
  'SV',
  'IND',
  'CTR',
  'FRT',
  'HLV',
  'EXV',
] as const;

const CALLSIGN_ROOTS = [
  'ALTAIR',
  'VEGA',
  'LYRA',
  'ORION',
  'CYGNUS',
  'RIGEL',
  'DENEB',
  'DRACO',
  'VESTA',
  'PALLAS',
  'CERES',
  'JUNO',
  'KESTREL',
  'HERON',
  'SWIFT',
  'AURORA',
  'SOLSTICE',
  'MERIDIAN',
  'BOREALIS',
  'CALYPSO',
  'PERSEUS',
  'ANTARES',
  'SIRIUS',
  'TALON',
] as const;

export const STATION_TRAFFIC_SPAWN_RADIUS = SECTOR_HEX_APOTHEM - 180;
export const STATION_TRAFFIC_DESPAWN_RADIUS = SECTOR_HEX_RADIUS + 260;
export const STATION_TRAFFIC_HOLD_MIN_SECONDS = 48;
export const STATION_TRAFFIC_HOLD_MAX_SECONDS = 72;

export interface StationTrafficTierConfig {
  enabled: boolean;
  maxVisitors: number;
  minSpawnInterval: number;
  maxSpawnInterval: number;
  initialSpawnDelayMin: number;
  initialSpawnDelayMax: number;
  allowHigherTiers: boolean;
}

export function createEmptyStationTrafficState(): StationTrafficState {
  return {
    sectorKey: null,
    visitors: [],
    spawnCooldown: 0,
    spawnCounter: 0,
  };
}

export function getStationTrafficConfigForBayLevel(
  repairBayLevel: number,
): StationTrafficTierConfig {
  if (repairBayLevel >= 3) {
    return {
      enabled: true,
      maxVisitors: 4,
      minSpawnInterval: 14,
      maxSpawnInterval: 26,
      initialSpawnDelayMin: 3,
      initialSpawnDelayMax: 7,
      allowHigherTiers: true,
    };
  }
  if (repairBayLevel >= 2) {
    return {
      enabled: true,
      maxVisitors: 2,
      minSpawnInterval: 22,
      maxSpawnInterval: 38,
      initialSpawnDelayMin: 4,
      initialSpawnDelayMax: 9,
      allowHigherTiers: false,
    };
  }
  return {
    enabled: false,
    maxVisitors: 0,
    minSpawnInterval: 0,
    maxSpawnInterval: 0,
    initialSpawnDelayMin: 0,
    initialSpawnDelayMax: 0,
    allowHigherTiers: false,
  };
}

export function pickVisitorHullType(
  rng: SeededRng,
  allowHigherTiers: boolean,
): ShipHullType {
  if (!allowHigherTiers) {
    return rng.pick(STATION_TRAFFIC_TIER_1_HULLS);
  }
  const roll = rng.next();
  if (roll < 0.48) {
    return rng.pick(STATION_TRAFFIC_TIER_1_HULLS);
  }
  if (roll < 0.84) {
    return rng.pick(STATION_TRAFFIC_TIER_2_HULLS);
  }
  return rng.pick(STATION_TRAFFIC_TIER_3_HULLS);
}

export function generateVisitorCallsign(rng: SeededRng): string {
  const prefix = rng.pick(CALLSIGN_PREFIXES);
  const root = rng.pick(CALLSIGN_ROOTS);
  const num = String(rng.int(1, 99)).padStart(2, '0');
  return `${prefix} ${root}-${num}`;
}

function pickSpacedBerthAngle(
  rng: SeededRng,
  existingVisitors: readonly StationVisitorShip[],
): number {
  if (existingVisitors.length === 0) {
    return rng.range(0, Math.PI * 2);
  }
  let bestAngle = rng.range(0, Math.PI * 2);
  let bestMinGap = -1;
  for (let i = 0; i < 8; i++) {
    const candidate = rng.range(0, Math.PI * 2);
    let minGap = Math.PI;
    for (const v of existingVisitors) {
      const gap = Math.abs(normalizeAngleDiff(candidate, v.berthAngle));
      if (gap < minGap) minGap = gap;
    }
    if (minGap > bestMinGap) {
      bestMinGap = minGap;
      bestAngle = candidate;
    }
  }
  return bestAngle;
}

function steerAngle(
  current: number,
  target: number,
  maxTurnRate: number,
  dt: number,
): number {
  const diff = normalizeAngleDiff(target, current);
  const maxStep = maxTurnRate * dt;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

function accelerateVelocity(
  vx: number,
  vy: number,
  desVx: number,
  desVy: number,
  maxAccel: number,
  dt: number,
): Vec2 {
  const dvx = desVx - vx;
  const dvy = desVy - vy;
  const dvLen = Math.hypot(dvx, dvy);
  const maxStep = maxAccel * dt;
  if (dvLen <= maxStep || dvLen < 1e-6) {
    return { x: desVx, y: desVy };
  }
  const scale = maxStep / dvLen;
  return {
    x: vx + dvx * scale,
    y: vy + dvy * scale,
  };
}

function spawnStationVisitor(params: {
  globalSeed: string;
  sectorKey: string;
  spawnIndex: number;
  allowHigherTiers: boolean;
  stationPos: Vec2;
  dockingRingRadius: number;
  existingVisitors: readonly StationVisitorShip[];
}): StationVisitorShip {
  const {
    globalSeed,
    sectorKey,
    spawnIndex,
    allowHigherTiers,
    stationPos,
    dockingRingRadius,
    existingVisitors,
  } = params;

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::STATION_TRAFFIC::${sectorKey}::${spawnIndex}`),
  );

  const hullType = pickVisitorHullType(rng, allowHigherTiers);
  const spec = getShipSpec(hullType);
  const liveryId = rng.pick(CIVILIAN_TRAFFIC_LIVERIES);
  const liverySpec = getShipLiverySpec(liveryId);
  const callsign = generateVisitorCallsign(rng);

  const berthAngle = pickSpacedBerthAngle(rng, existingVisitors);
  const berthRadius = dockingRingRadius * rng.range(0.86, 1.14);
  const berthX = stationPos.x + Math.cos(berthAngle) * berthRadius;
  const berthY = stationPos.y + Math.sin(berthAngle) * berthRadius;

  // Enter from outer sector perimeter biased toward the open side of the berth
  const entryAngle = berthAngle + rng.range(-1.35, 1.35);
  const spawnX = Math.cos(entryAngle) * STATION_TRAFFIC_SPAWN_RADIUS;
  const spawnY = Math.sin(entryAngle) * STATION_TRAFFIC_SPAWN_RADIUS;

  const inboundHeading = Math.atan2(berthY - spawnY, berthX - spawnX);
  const cruiseSpeed = Math.min(1650, Math.max(1050, spec.cruiseMaxSpeed * 0.92));
  const initialSpeed = cruiseSpeed * 0.92;

  const clearanceAngle = berthAngle + rng.range(-0.22, 0.22);
  const clearanceDistance = Math.max(
    dockingRingRadius * 1.95,
    berthRadius + 165,
  );
  const outboundAngle = clearanceAngle + rng.range(-0.85, 0.85);

  return {
    id: `civ-${sectorKey}-${spawnIndex}`,
    callsign,
    hullType,
    liveryId,
    accentColor: liverySpec.swatchAccent || spec.accentColor,
    sectorKey,
    phase: 'INBOUND_CRUISE',
    x: spawnX,
    y: spawnY,
    vx: Math.cos(inboundHeading) * initialSpeed,
    vy: Math.sin(inboundHeading) * initialSpeed,
    angle: inboundHeading,
    thrustLevel: 0.95,
    cruiseActive: true,
    berthAngle,
    berthRadius,
    holdDuration: rng.range(
      STATION_TRAFFIC_HOLD_MIN_SECONDS,
      STATION_TRAFFIC_HOLD_MAX_SECONDS,
    ),
    holdElapsed: 0,
    clearanceAngle,
    clearanceDistance,
    outboundAngle,
    phaseElapsed: 0,
    navLightPhase: rng.range(0, 2.4),
  };
}

function stepVisitor(
  v: StationVisitorShip,
  stationPos: Vec2,
  stationVel: Vec2,
  dt: number,
): StationVisitorShip | null {
  const spec = getShipSpec(v.hullType);
  const cruiseSpeed = Math.min(1680, Math.max(1050, spec.cruiseMaxSpeed * 0.92));
  const berthX = stationPos.x + Math.cos(v.berthAngle) * v.berthRadius;
  const berthY = stationPos.y + Math.sin(v.berthAngle) * v.berthRadius;

  if (v.phase === 'INBOUND_CRUISE') {
    const dx = berthX - v.x;
    const dy = berthY - v.y;
    const dist = Math.hypot(dx, dy);

    const decelDist = 2600;
    const t = Math.max(0, Math.min(1, dist / decelDist));
    // Linear near berth (dist * 0.7) blending smoothly up to cruiseSpeed so speed approaches 0 cleanly
    const desiredApproachSpeed =
      dist >= decelDist
        ? cruiseSpeed
        : Math.min(cruiseSpeed, dist * 0.72 + cruiseSpeed * t * t * 0.65);

    const dirX = dist > 1e-4 ? dx / dist : Math.cos(v.angle);
    const dirY = dist > 1e-4 ? dy / dist : Math.sin(v.angle);
    const desVx = stationVel.x + dirX * desiredApproachSpeed;
    const desVy = stationVel.y + dirY * desiredApproachSpeed;

    const maxAccel = Math.max(700, spec.cruiseAccel * 0.72);
    const nextVel = accelerateVelocity(v.vx, v.vy, desVx, desVy, maxAccel, dt);
    const nextX = v.x + nextVel.x * dt;
    const nextY = v.y + nextVel.y * dt;

    const relVx = nextVel.x - stationVel.x;
    const relVy = nextVel.y - stationVel.y;
    const relSpeed = Math.hypot(relVx, relVy);

    const targetAngle =
      dist > 36
        ? Math.atan2(dy, dx)
        : relSpeed > 12
          ? Math.atan2(relVy, relVx)
          : v.angle;
    const nextAngle = steerAngle(
      v.angle,
      targetAngle,
      Math.max(3.2, spec.cruiseTurnSpeed * 0.65),
      dt,
    );

    const nextDist = Math.hypot(berthX - nextX, berthY - nextY);
    if ((nextDist <= 28 && relSpeed <= 65) || nextDist <= 14) {
      return {
        ...v,
        phase: 'HOLDING',
        x: berthX,
        y: berthY,
        vx: stationVel.x,
        vy: stationVel.y,
        angle: nextAngle,
        thrustLevel: 0,
        cruiseActive: false,
        holdElapsed: 0,
        phaseElapsed: 0,
      };
    }

    const cruiseActive = nextDist > 720 && relSpeed > 520;
    const thrustLevel = cruiseActive
      ? 0.86 + 0.14 * Math.min(1, relSpeed / cruiseSpeed)
      : Math.min(0.6, relSpeed / 520);

    return {
      ...v,
      x: nextX,
      y: nextY,
      vx: nextVel.x,
      vy: nextVel.y,
      angle: nextAngle,
      thrustLevel,
      cruiseActive,
      phaseElapsed: v.phaseElapsed + dt,
    };
  }

  if (v.phase === 'HOLDING') {
    const blend = 1 - Math.exp(-6 * dt);
    const nextX = v.x + (berthX - v.x) * blend;
    const nextY = v.y + (berthY - v.y) * blend;
    const nextHoldElapsed = v.holdElapsed + dt;

    if (nextHoldElapsed >= v.holdDuration) {
      return {
        ...v,
        phase: 'DEPARTURE_CLEARANCE',
        x: berthX,
        y: berthY,
        vx: stationVel.x,
        vy: stationVel.y,
        thrustLevel: 0.22,
        cruiseActive: false,
        holdElapsed: nextHoldElapsed,
        phaseElapsed: 0,
      };
    }

    return {
      ...v,
      x: nextX,
      y: nextY,
      vx: stationVel.x,
      vy: stationVel.y,
      thrustLevel: 0,
      cruiseActive: false,
      holdElapsed: nextHoldElapsed,
      phaseElapsed: v.phaseElapsed + dt,
    };
  }

  if (v.phase === 'DEPARTURE_CLEARANCE') {
    const nextPhaseElapsed = v.phaseElapsed + dt;
    const nextAngle = steerAngle(
      v.angle,
      v.clearanceAngle,
      Math.max(1.8, spec.maneuverTurnSpeed * 0.34),
      dt,
    );

    const ramp = Math.min(1, nextPhaseElapsed / 2.2);
    const clearSpeed =
      Math.min(175, Math.max(95, spec.maneuverMaxSpeed * 0.34)) * ramp;
    const desVx = stationVel.x + Math.cos(v.clearanceAngle) * clearSpeed;
    const desVy = stationVel.y + Math.sin(v.clearanceAngle) * clearSpeed;

    const maxAccel = Math.max(200, spec.maneuverAccel * 0.28);
    const nextVel = accelerateVelocity(v.vx, v.vy, desVx, desVy, maxAccel, dt);
    const nextX = v.x + nextVel.x * dt;
    const nextY = v.y + nextVel.y * dt;

    const distFromStation = Math.hypot(
      nextX - stationPos.x,
      nextY - stationPos.y,
    );
    if (distFromStation >= v.clearanceDistance && nextPhaseElapsed >= 1.5) {
      return {
        ...v,
        phase: 'OUTBOUND_CRUISE',
        x: nextX,
        y: nextY,
        vx: nextVel.x,
        vy: nextVel.y,
        angle: nextAngle,
        thrustLevel: 0.42,
        cruiseActive: false,
        phaseElapsed: 0,
      };
    }

    return {
      ...v,
      x: nextX,
      y: nextY,
      vx: nextVel.x,
      vy: nextVel.y,
      angle: nextAngle,
      thrustLevel: 0.22 + 0.26 * ramp,
      cruiseActive: false,
      phaseElapsed: nextPhaseElapsed,
    };
  }

  // OUTBOUND_CRUISE
  const nextPhaseElapsed = v.phaseElapsed + dt;
  const nextAngle = steerAngle(
    v.angle,
    v.outboundAngle,
    Math.max(2.4, spec.cruiseTurnSpeed * 0.5),
    dt,
  );
  const angleErr = Math.abs(normalizeAngleDiff(v.outboundAngle, nextAngle));
  const alignedForCruise = angleErr < 0.42;

  const targetSpeed = alignedForCruise
    ? cruiseSpeed
    : Math.min(240, Math.max(130, spec.maneuverMaxSpeed * 0.48));
  const desVx = Math.cos(nextAngle) * targetSpeed;
  const desVy = Math.sin(nextAngle) * targetSpeed;

  const maxAccel = alignedForCruise
    ? Math.max(760, spec.cruiseAccel * 0.74)
    : Math.max(260, spec.maneuverAccel * 0.35);
  const nextVel = accelerateVelocity(v.vx, v.vy, desVx, desVy, maxAccel, dt);
  const nextX = v.x + nextVel.x * dt;
  const nextY = v.y + nextVel.y * dt;

  // Despawn cleanly once past the outer sector perimeter
  if (
    checkHexBoundaryCross(nextX, nextY, STATION_TRAFFIC_DESPAWN_RADIUS) !==
      null ||
    Math.hypot(nextX, nextY) > STATION_TRAFFIC_DESPAWN_RADIUS + 80
  ) {
    return null;
  }

  const speed = Math.hypot(nextVel.x, nextVel.y);
  const cruiseActive = alignedForCruise && speed > 420;
  const thrustLevel = alignedForCruise
    ? Math.min(1, 0.72 + (speed / cruiseSpeed) * 0.28)
    : 0.38;

  return {
    ...v,
    x: nextX,
    y: nextY,
    vx: nextVel.x,
    vy: nextVel.y,
    angle: nextAngle,
    thrustLevel,
    cruiseActive,
    phaseElapsed: nextPhaseElapsed,
  };
}

export interface TickStationTrafficParams {
  traffic: StationTrafficState | undefined;
  didWarp: boolean;
  sectorKey: string;
  globalSeed: string;
  stationDecks: StationDeckState;
  resolvedOutpost: ResolvedSectorOutpost | null;
  worldTime: number;
  dt: number;
}

/**
 * Advances ephemeral ambient civilian traffic for the currently occupied player-station sector.
 * - Cleared immediately on sector exit or when no player station is present.
 * - Strictly gated by Repair & Upgrade Bay Level >= 2 (Lv 2: Tier 1; Lv 3+: higher cap/rate + Tier 2+).
 */
export function tickStationTraffic(
  params: TickStationTrafficParams,
): StationTrafficState {
  const {
    traffic,
    didWarp,
    sectorKey,
    globalSeed,
    stationDecks,
    resolvedOutpost,
    worldTime,
    dt,
  } = params;

  const repairBayLevel = getStationDeckLevel({ stationDecks }, 'REPAIR_UPGRADE');
  const config = getStationTrafficConfigForBayLevel(repairBayLevel);

  // If no player station in this sector or Repair & Upgrade Bay < Level 2, keep traffic empty
  if (!resolvedOutpost || !config.enabled) {
    if (
      !traffic ||
      traffic.visitors.length > 0 ||
      traffic.sectorKey !== null
    ) {
      return createEmptyStationTrafficState();
    }
    return traffic;
  }

  const stationPos = getResolvedOutpostPosition(resolvedOutpost, worldTime);
  const velSampleDt = 0.1;
  const prevStationPos = getResolvedOutpostPosition(
    resolvedOutpost,
    worldTime - velSampleDt,
  );
  const stationVel: Vec2 = {
    x: (stationPos.x - prevStationPos.x) / velSampleDt,
    y: (stationPos.y - prevStationPos.y) / velSampleDt,
  };
  const dockingRingRadius = resolvedOutpost.outpost.dockingRingRadius;

  // Reset ephemeral visitors whenever the player enters a new sector (or first initializes)
  let current: StationTrafficState =
    didWarp || !traffic || traffic.sectorKey !== sectorKey
      ? (() => {
          const initRng = new SeededRng(
            hashStringToSeed(
              `${globalSeed}::STATION_TRAFFIC_INIT::${sectorKey}::${Math.floor(worldTime)}`,
            ),
          );
          return {
            sectorKey,
            visitors: [],
            spawnCooldown: initRng.range(
              config.initialSpawnDelayMin,
              config.initialSpawnDelayMax,
            ),
            spawnCounter: (traffic?.spawnCounter ?? 0) + 1,
          };
        })()
      : traffic;

  if (dt <= 0) {
    return current;
  }

  // Step active visitors
  const nextVisitors: StationVisitorShip[] = [];
  for (const v of current.visitors) {
    const stepped = stepVisitor(v, stationPos, stationVel, dt);
    if (stepped) {
      nextVisitors.push(stepped);
    }
  }

  // Advance spawn timer and spawn a new visitor when below cap
  let spawnCooldown = current.spawnCooldown - dt;
  let spawnCounter = current.spawnCounter;

  if (nextVisitors.length < config.maxVisitors && spawnCooldown <= 0) {
    spawnCounter += 1;
    const spawned = spawnStationVisitor({
      globalSeed,
      sectorKey,
      spawnIndex: spawnCounter,
      allowHigherTiers: config.allowHigherTiers,
      stationPos,
      dockingRingRadius,
      existingVisitors: nextVisitors,
    });
    nextVisitors.push(spawned);

    const cdRng = new SeededRng(
      hashStringToSeed(
        `${globalSeed}::STATION_TRAFFIC_CD::${sectorKey}::${spawnCounter}`,
      ),
    );
    spawnCooldown = cdRng.range(
      config.minSpawnInterval,
      config.maxSpawnInterval,
    );
  } else if (nextVisitors.length >= config.maxVisitors && spawnCooldown < 4) {
    // Keep a short breathing delay after a berth frees up
    spawnCooldown = 4;
  }

  return {
    sectorKey,
    visitors: nextVisitors,
    spawnCooldown,
    spawnCounter,
  };
}
