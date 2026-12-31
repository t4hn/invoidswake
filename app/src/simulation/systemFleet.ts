import {
  LocalSystemVessel,
  NpcFaction,
  RefinedMaterialId,
  ResourceId,
  SectorData,
  SystemVesselRole,
  UniverseState,
  Vec2,
  WarehouseInventory,
} from '../types/universe';
import {
  getNpcOutpostPosition,
  getNpcSecondaryInfrastructure,
  getNpcSectorRoleAt,
} from './npcFactions';
import {
  getAsteroidTransform,
  getOutpostPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorOutpost,
  getSectorSystemCenter,
  sectorKey,
} from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { getStationDeckLevel } from './stationModifiers';
import {
  getResolvedOutpostPosition,
  resolveActiveSectorOutpost,
} from './territory';

export interface SystemVesselBlueprint {
  role: SystemVesselRole;
  name: string;
  shortLabel: string;
  hullType: 'ATLAS_FREIGHTER' | 'HELIOS_SURVEYOR' | 'MERIDIAN_CORVETTE';
  accentColor: string;
  description: string;
  creditsCost: number;
  buildDurationSeconds: number;
  materials: ReadonlyArray<{ itemId: RefinedMaterialId; quantity: number }>;
}

export const SYSTEM_VESSEL_ORDER: readonly SystemVesselRole[] = [
  'MINER',
  'SURVEYOR',
  'PATROL',
];

export const SYSTEM_VESSEL_CATALOG: Readonly<
  Record<SystemVesselRole, SystemVesselBlueprint>
> = {
  MINER: {
    role: 'MINER',
    name: 'Autonomous Mining Barge',
    shortLabel: 'Miner',
    hullType: 'ATLAS_FREIGHTER',
    accentColor: '#F59E0B',
    description:
      'Shuttles between your outpost and local asteroid belts, extracting local ore directly into the Warehouse.',
    creditsCost: 450,
    buildDurationSeconds: 90,
    materials: [
      { itemId: 'structural_plating', quantity: 2 },
      { itemId: 'conduit_coil', quantity: 2 },
    ],
  },
  SURVEYOR: {
    role: 'SURVEYOR',
    name: 'Autonomous Survey Cutter',
    shortLabel: 'Surveyor',
    hullType: 'HELIOS_SURVEYOR',
    accentColor: '#38BDF8',
    description:
      'Investigates local planets, moons, and deep-space anomalies, transmitting passive survey telemetry for Credits.',
    creditsCost: 400,
    buildDurationSeconds: 75,
    materials: [
      { itemId: 'structural_plating', quantity: 2 },
      { itemId: 'avionics_core', quantity: 1 },
    ],
  },
  PATROL: {
    role: 'PATROL',
    name: 'System Security Corvette',
    shortLabel: 'Patrol',
    hullType: 'MERIDIAN_CORVETTE',
    accentColor: '#34D399',
    description:
      'Holds medium-range defensive patrol orbits around your station perimeter.',
    creditsCost: 600,
    buildDurationSeconds: 120,
    materials: [
      { itemId: 'structural_plating', quantity: 3 },
      { itemId: 'reinforced_alloy', quantity: 2 },
    ],
  },
};

export const SYSTEM_VESSEL_SPEED: Readonly<Record<SystemVesselRole, number>> = {
  MINER: 240,
  SURVEYOR: 310,
  PATROL: 290,
};

export const MINER_WORK_DURATION_SECONDS = 12;
export const SURVEYOR_WORK_DURATION_SECONDS = 10;
export const OFF_SECTOR_MINER_CYCLE_SECONDS = 28;
export const OFF_SECTOR_SURVEYOR_CYCLE_SECONDS = 24;
export const SURVEYOR_CYCLE_CREDIT_REWARD = 35;

export function getMaxPlayerSystemVesselsPerSector(
  state: Pick<UniverseState, 'stationDecks'>,
): number {
  const shipyardLvl = getStationDeckLevel(state, 'SHIPYARD');
  return Math.max(2, Math.min(4, 1 + shipyardLvl));
}

export function getMaxPlayerPatrolVesselsPerSector(
  state: Pick<UniverseState, 'stationDecks'>,
): number {
  const defenceLvl = getStationDeckLevel(state, 'DEFENCE');
  return Math.max(0, Math.min(3, defenceLvl));
}

export function getPlayerSystemVesselsInSector(
  vessels: readonly LocalSystemVessel[] | undefined,
  q: number,
  r: number,
): LocalSystemVessel[] {
  if (!vessels) return [];
  return vessels.filter((v) => v.sectorQ === q && v.sectorR === r);
}

export function canCommissionSystemVessel(
  state: UniverseState,
  role: SystemVesselRole,
  sectorQ: number,
  sectorR: number,
): {
  allowed: boolean;
  reason?:
    | 'CAP_REACHED'
    | 'DEFENCE_DECK_REQUIRED'
    | 'INSUFFICIENT_CREDITS'
    | 'INSUFFICIENT_MATERIALS';
} {
  const existing = getPlayerSystemVesselsInSector(
    state.playerSystemVessels,
    sectorQ,
    sectorR,
  );
  if (role === 'PATROL') {
    const patrolCap = getMaxPlayerPatrolVesselsPerSector(state);
    if (patrolCap <= 0) {
      return { allowed: false, reason: 'DEFENCE_DECK_REQUIRED' };
    }
    const existingPatrols = existing.filter((v) => v.role === 'PATROL');
    if (existingPatrols.length >= patrolCap) {
      return { allowed: false, reason: 'CAP_REACHED' };
    }
  } else {
    const cap = getMaxPlayerSystemVesselsPerSector(state);
    const existingUtility = existing.filter((v) => v.role !== 'PATROL');
    if (existingUtility.length >= cap) {
      return { allowed: false, reason: 'CAP_REACHED' };
    }
  }
  const bp = SYSTEM_VESSEL_CATALOG[role];
  if (state.credits < bp.creditsCost) {
    return { allowed: false, reason: 'INSUFFICIENT_CREDITS' };
  }
  for (const mat of bp.materials) {
    if (getAvailableStationItemCount(state, mat.itemId) < mat.quantity) {
      return { allowed: false, reason: 'INSUFFICIENT_MATERIALS' };
    }
  }
  return { allowed: true };
}

function getPlayerAnchorPosition(
  state: Pick<
    UniverseState,
    'homeBase' | 'claimedTerritories' | 'worldTime'
  >,
  sector: SectorData,
): Vec2 {
  const resolved = resolveActiveSectorOutpost(
    sector,
    state.homeBase,
    state.claimedTerritories,
  );
  if (resolved) {
    return getResolvedOutpostPosition(resolved, state.worldTime);
  }
  if (state.homeBase) {
    const outpost = getSectorOutpost(sector, state.homeBase);
    const planet = sector.planets[state.homeBase.planetIndex];
    if (outpost && planet) {
      return getOutpostPosition(outpost, planet, state.worldTime);
    }
  }
  return { x: 0, y: 1200 };
}

function pickLocalWorkTarget(
  role: SystemVesselRole,
  sector: SectorData,
  anchor: Vec2,
  worldTime: number,
  seedKey: string,
): Vec2 {
  const rng = new SeededRng(hashStringToSeed(seedKey));

  if (role === 'MINER') {
    const mineralRocks: Vec2[] = [];
    for (const belt of sector.asteroidBelts) {
      for (const ast of belt.asteroids) {
        if (ast.isMineralNode) {
          const tf = getAsteroidTransform(ast, worldTime);
          mineralRocks.push({ x: tf.x, y: tf.y });
        }
      }
    }
    if (mineralRocks.length > 0) {
      return rng.pick(mineralRocks);
    }
    if (sector.asteroidBelts.length > 0) {
      const belt = rng.pick(sector.asteroidBelts);
      const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
      const a = rng.range(0, Math.PI * 2);
      const center = getSectorSystemCenter(sector);
      return {
        x: center.x + Math.cos(a) * midR,
        y: center.y + Math.sin(a) * midR,
      };
    }
  }

  if (role === 'SURVEYOR') {
    const candidates: Vec2[] = [];
    for (const p of sector.planets) {
      const pos = getPlanetPosition(p, worldTime);
      const a = rng.range(0, Math.PI * 2);
      candidates.push({
        x: pos.x + Math.cos(a) * (p.radius + 140),
        y: pos.y + Math.sin(a) * (p.radius + 140),
      });
    }
    for (const poi of sector.pois) {
      const poiPos = getPoiPosition(poi, worldTime);
      candidates.push({ x: poiPos.x + 120, y: poiPos.y - 90 });
    }
    if (candidates.length > 0) {
      return rng.pick(candidates);
    }
  }

  const angle = rng.range(0, Math.PI * 2);
  const dist = rng.range(800, 1800);
  return {
    x: anchor.x + Math.cos(angle) * dist,
    y: anchor.y + Math.sin(angle) * dist,
  };
}

function pickLocalSectorOre(sector: SectorData, seedKey: string): ResourceId {
  const pool: ResourceId[] = [];
  for (const belt of sector.asteroidBelts) {
    for (const dep of belt.deposits ?? []) {
      pool.push(dep.resourceId);
    }
  }
  if (pool.length === 0) {
    return 'iron_ore';
  }
  const rng = new SeededRng(hashStringToSeed(seedKey));
  return rng.pick(pool);
}

/**
 * Commissions a new autonomous player local system vessel anchored at (sectorQ, sectorR).
 */
export function commissionPlayerSystemVessel(
  state: UniverseState,
  role: SystemVesselRole,
  sectorQ: number,
  sectorR: number,
): { nextState: UniverseState; vessel: LocalSystemVessel | null; reason?: string } {
  const check = canCommissionSystemVessel(state, role, sectorQ, sectorR);
  if (!check.allowed) {
    return { nextState: state, vessel: null, reason: check.reason };
  }

  const bp = SYSTEM_VESSEL_CATALOG[role];
  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    bp.materials.map((m) => ({ itemId: m.itemId, quantity: m.quantity })),
  );

  const sector = state.sectors[sectorKey(sectorQ, sectorR)];
  const anchor = sector
    ? getPlayerAnchorPosition(state, sector)
    : { x: 0, y: 1200 };
  const existingCount = (state.playerSystemVessels ?? []).length;
  const id = `sys-${role.toLowerCase()}-${existingCount + 1}-${Math.round(state.worldTime)}`;
  const shortNum =
    getPlayerSystemVesselsInSector(state.playerSystemVessels, sectorQ, sectorR)
      .filter((v) => v.role === role).length + 1;

  const target = sector
    ? pickLocalWorkTarget(
        role,
        sector,
        anchor,
        state.worldTime,
        `${state.globalSeed}::SYS_TARGET::${id}`,
      )
    : { x: anchor.x + 900, y: anchor.y };

  const patrolAngle = (existingCount * 1.9) % (Math.PI * 2);

  const vessel: LocalSystemVessel = {
    id,
    name: `${bp.shortLabel}-${shortNum}`,
    role,
    ownerKind: 'PLAYER',
    ownerFactionId: null,
    hullType: bp.hullType,
    accentColor: bp.accentColor,
    sectorQ,
    sectorR,
    x: anchor.x + Math.cos(patrolAngle) * 140,
    y: anchor.y + Math.sin(patrolAngle) * 140,
    vx: 0,
    vy: 0,
    angle: patrolAngle,
    activity: 'BUILDING',
    targetX: target.x,
    targetY: target.y,
    workTimer: 0,
    effectActive: false,
    beamTargetX: target.x,
    beamTargetY: target.y,
    cyclesCompleted: 0,
    patrolOrbitAngle: patrolAngle,
    buildRemainingSeconds: bp.buildDurationSeconds,
    buildTotalSeconds: bp.buildDurationSeconds,
  };

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      hangarShips: nextHangarShips,
      credits: state.credits - bp.creditsCost,
      playerSystemVessels: [...(state.playerSystemVessels ?? []), vessel],
    },
    vessel,
  };
}

/**
 * Generates ambient local NPC enclave ships (miners, surveyors, patrol corvettes)
 * when the player occupies an NPC-claimed sector.
 */
export function createAmbientNpcVesselsForSector(
  faction: NpcFaction,
  sector: SectorData,
  worldTime: number,
): LocalSystemVessel[] {
  const role =
    getNpcSectorRoleAt(faction, sector.gridX, sector.gridY) ?? 'BORDER';
  const infra =
    role !== 'CAPITAL'
      ? getNpcSecondaryInfrastructure(faction, sector, worldTime)
      : null;
  const anchor =
    role === 'CAPITAL'
      ? getNpcOutpostPosition(faction, sector, worldTime)
      : infra
        ? infra.position
        : getSectorSystemCenter(sector);

  const vesselRoles: SystemVesselRole[] = [];
  const personality = faction.personality;
  if (role === 'CAPITAL') {
    vesselRoles.push('PATROL', 'SURVEYOR');
    if (personality === 'MILITANT_WARDEN') {
      vesselRoles.push('PATROL');
    } else if (personality === 'RESEARCH_CONCLAVE') {
      vesselRoles.push('SURVEYOR');
    }
    if (sector.asteroidBelts.length > 0) {
      vesselRoles.push('MINER');
      if (
        sector.asteroidBelts.length > 1 ||
        personality === 'MINING_SYNDICATE'
      ) {
        vesselRoles.push('MINER');
      }
    }
  } else if (role === 'CORE') {
    if (sector.asteroidBelts.length > 0) {
      vesselRoles.push('MINER');
      if (
        sector.asteroidBelts[0].asteroids.length >= 6 ||
        personality === 'MINING_SYNDICATE'
      ) {
        vesselRoles.push('MINER');
      }
    }
    vesselRoles.push('SURVEYOR');
    if (personality === 'RESEARCH_CONCLAVE') {
      vesselRoles.push('SURVEYOR');
    } else if (personality === 'MILITANT_WARDEN') {
      vesselRoles.push('PATROL');
    }
  } else {
    // BORDER: single frontier patrol cutter or recon surveyor near the claim beacon
    if (personality === 'MILITANT_WARDEN') {
      vesselRoles.push('PATROL');
    } else if (personality === 'RESEARCH_CONCLAVE') {
      vesselRoles.push('SURVEYOR');
    } else {
      const borderRng = new SeededRng(
        hashStringToSeed(`${sector.seed}::BORDER_SHIP::${faction.id}`),
      );
      vesselRoles.push(borderRng.chance(0.55) ? 'PATROL' : 'SURVEYOR');
    }
  }

  return vesselRoles.map((vRole, idx) => {
    const bp = SYSTEM_VESSEL_CATALOG[vRole];
    const id = `npc-sys-${faction.id}-${sector.key}-${vRole.toLowerCase()}-${idx + 1}`;
    const target = pickLocalWorkTarget(
      vRole,
      sector,
      anchor,
      worldTime,
      `${sector.seed}::${id}`,
    );
    const orbitAngle = idx * 2.1;
    const patrolStartRadius = role === 'BORDER' ? 380 : 540;
    const startX =
      vRole === 'PATROL'
        ? anchor.x + Math.cos(orbitAngle) * patrolStartRadius
        : (anchor.x + target.x) * 0.5;
    const startY =
      vRole === 'PATROL'
        ? anchor.y + Math.sin(orbitAngle) * patrolStartRadius
        : (anchor.y + target.y) * 0.5;

    return {
      id,
      name: `${faction.shortCode} ${bp.shortLabel}-${idx + 1}`,
      role: vRole,
      ownerKind: 'NPC_FACTION',
      ownerFactionId: faction.id,
      hullType: bp.hullType,
      liveryId: faction.liveryId,
      accentColor: faction.colorHex,
      sectorQ: sector.gridX,
      sectorR: sector.gridY,
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      angle: Math.atan2(target.y - startY, target.x - startX),
      activity: vRole === 'PATROL' ? 'ORBITING' : 'OUTBOUND',
      targetX: target.x,
      targetY: target.y,
      workTimer: 0,
      effectActive: false,
      beamTargetX: target.x,
      beamTargetY: target.y,
      cyclesCompleted: 0,
      patrolOrbitAngle: orbitAngle,
    };
  });
}

export function sanitizePlayerSystemVessels(raw: unknown): LocalSystemVessel[] {
  if (!Array.isArray(raw)) return [];
  const out: LocalSystemVessel[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Partial<LocalSystemVessel>;
    if (
      typeof v.id !== 'string' ||
      typeof v.name !== 'string' ||
      (v.role !== 'MINER' && v.role !== 'SURVEYOR' && v.role !== 'PATROL') ||
      typeof v.sectorQ !== 'number' ||
      typeof v.sectorR !== 'number'
    ) {
      continue;
    }
    const bp = SYSTEM_VESSEL_CATALOG[v.role];
    out.push({
      id: v.id,
      name: v.name,
      role: v.role,
      ownerKind: 'PLAYER',
      ownerFactionId: null,
      hullType: bp.hullType,
      accentColor:
        typeof v.accentColor === 'string' ? v.accentColor : bp.accentColor,
      sectorQ: Math.round(v.sectorQ),
      sectorR: Math.round(v.sectorR),
      x: Number.isFinite(v.x) ? (v.x as number) : 0,
      y: Number.isFinite(v.y) ? (v.y as number) : 0,
      vx: Number.isFinite(v.vx) ? (v.vx as number) : 0,
      vy: Number.isFinite(v.vy) ? (v.vy as number) : 0,
      angle: Number.isFinite(v.angle) ? (v.angle as number) : 0,
      activity:
        v.activity === 'BUILDING' ||
        v.activity === 'OUTBOUND' ||
        v.activity === 'WORKING' ||
        v.activity === 'RETURNING' ||
        v.activity === 'ORBITING'
          ? v.activity
          : v.role === 'PATROL'
            ? 'ORBITING'
            : 'OUTBOUND',
      targetX: Number.isFinite(v.targetX) ? (v.targetX as number) : 0,
      targetY: Number.isFinite(v.targetY) ? (v.targetY as number) : 0,
      workTimer: Number.isFinite(v.workTimer)
        ? Math.max(0, v.workTimer as number)
        : 0,
      effectActive: Boolean(v.effectActive),
      beamTargetX: Number.isFinite(v.beamTargetX) ? (v.beamTargetX as number) : 0,
      beamTargetY: Number.isFinite(v.beamTargetY) ? (v.beamTargetY as number) : 0,
      cyclesCompleted: Number.isFinite(v.cyclesCompleted)
        ? Math.max(0, Math.round(v.cyclesCompleted as number))
        : 0,
      patrolOrbitAngle: Number.isFinite(v.patrolOrbitAngle)
        ? (v.patrolOrbitAngle as number)
        : 0,
      ...(Number.isFinite(v.buildRemainingSeconds) &&
      (v.buildRemainingSeconds as number) > 0
        ? {
            buildRemainingSeconds: Math.max(0, v.buildRemainingSeconds as number),
            buildTotalSeconds:
              Number.isFinite(v.buildTotalSeconds) &&
              (v.buildTotalSeconds as number) > 0
                ? (v.buildTotalSeconds as number)
                : bp.buildDurationSeconds,
          }
        : {}),
    });
  }
  return out;
}

export interface TickSystemVesselsResult {
  vessels: LocalSystemVessel[];
  warehouseAdditions: Array<{ itemId: ResourceId; quantity: number }>;
  creditsEarned: number;
}

/**
 * Advances local autonomous system vessels (both player-owned and NPC enclave ambient traffic).
 */
export function tickLocalSystemVessels(
  vessels: readonly LocalSystemVessel[],
  sector: SectorData,
  anchor: Vec2,
  worldTime: number,
  globalSeed: string,
  dt: number,
  allSectors?: Record<string, SectorData>,
): TickSystemVesselsResult {
  if (vessels.length === 0 || dt <= 0) {
    return {
      vessels: vessels as LocalSystemVessel[],
      warehouseAdditions: [],
      creditsEarned: 0,
    };
  }

  const warehouseAdditions: Array<{ itemId: ResourceId; quantity: number }> = [];
  let creditsEarned = 0;

  const nextVessels = vessels.map((v) => {
    // Drydock assembly countdown (ticks regardless of which sector the player is in)
    if (v.activity === 'BUILDING' || (v.buildRemainingSeconds ?? 0) > 0) {
      const remaining = Math.max(0, (v.buildRemainingSeconds ?? 0) - dt);
      const inCurrentSector =
        v.sectorQ === sector.gridX && v.sectorR === sector.gridY;
      if (remaining > 0) {
        return {
          ...v,
          activity: 'BUILDING' as const,
          buildRemainingSeconds: remaining,
          effectActive: false,
          ...(inCurrentSector
            ? {
                x: anchor.x + Math.cos(v.patrolOrbitAngle) * 140,
                y: anchor.y + Math.sin(v.patrolOrbitAngle) * 140,
                vx: 0,
                vy: 0,
              }
            : {}),
        };
      }
      return {
        ...v,
        activity: v.role === 'PATROL' ? ('ORBITING' as const) : ('OUTBOUND' as const),
        buildRemainingSeconds: 0,
        effectActive: false,
        ...(inCurrentSector
          ? {
              x: anchor.x + Math.cos(v.patrolOrbitAngle) * 140,
              y: anchor.y + Math.sin(v.patrolOrbitAngle) * 140,
              vx: 0,
              vy: 0,
            }
          : {}),
      };
    }

    // Off-sector passive simulation for player-owned MINER & SURVEYOR vessels
    if (v.sectorQ !== sector.gridX || v.sectorR !== sector.gridY) {
      if (v.ownerKind !== 'PLAYER' || v.role === 'PATROL') {
        return v;
      }
      const cycleDur =
        v.role === 'MINER'
          ? OFF_SECTOR_MINER_CYCLE_SECONDS
          : OFF_SECTOR_SURVEYOR_CYCLE_SECONDS;
      const elapsed = v.workTimer + dt;
      if (elapsed < cycleDur) {
        return { ...v, workTimer: elapsed, effectActive: false };
      }
      const completed = Math.floor(elapsed / cycleDur);
      const nextCycles = v.cyclesCompleted + completed;
      if (v.role === 'MINER') {
        const homeSec = allSectors?.[sectorKey(v.sectorQ, v.sectorR)];
        const oreId = homeSec
          ? pickLocalSectorOre(
              homeSec,
              `${globalSeed}::OFF_MINE::${v.id}::${nextCycles}`,
            )
          : 'iron_ore';
        warehouseAdditions.push({ itemId: oreId, quantity: 3 * completed });
      } else if (v.role === 'SURVEYOR') {
        creditsEarned += SURVEYOR_CYCLE_CREDIT_REWARD * completed;
      }
      return {
        ...v,
        workTimer: elapsed % cycleDur,
        cyclesCompleted: nextCycles,
        effectActive: false,
      };
    }

    // PATROL: smooth medium-range defensive orbit around the outpost anchor
    if (v.role === 'PATROL') {
      const orbitRadius = 560;
      const angularSpeed = 0.28;
      const nextAngle = v.patrolOrbitAngle + angularSpeed * dt;
      const desiredX = anchor.x + Math.cos(nextAngle) * orbitRadius;
      const desiredY = anchor.y + Math.sin(nextAngle) * orbitRadius;
      const dxToOrbit = desiredX - v.x;
      const dyToOrbit = desiredY - v.y;
      const distToOrbit = Math.hypot(dxToOrbit, dyToOrbit);
      const vx = dxToOrbit / Math.max(0.016, dt);
      const vy = dyToOrbit / Math.max(0.016, dt);
      const speed = Math.hypot(vx, vy);
      const maxS = SYSTEM_VESSEL_SPEED.PATROL * 1.4;
      const clampedVx = speed > maxS ? (vx / speed) * maxS : vx;
      const clampedVy = speed > maxS ? (vy / speed) * maxS : vy;
      const heading =
        distToOrbit > 40 && speed > 10
          ? Math.atan2(clampedVy, clampedVx)
          : nextAngle + Math.PI / 2;
      return {
        ...v,
        x: v.x + clampedVx * dt,
        y: v.y + clampedVy * dt,
        vx: clampedVx,
        vy: clampedVy,
        angle: heading,
        activity: 'ORBITING' as const,
        effectActive: false,
        patrolOrbitAngle: nextAngle,
      };
    }

    const speed = SYSTEM_VESSEL_SPEED[v.role];

    if (v.activity === 'WORKING') {
      const nextTimer = v.workTimer - dt;
      const damp = Math.exp(-4 * dt);
      const vx = v.vx * damp;
      const vy = v.vy * damp;
      const angle = Math.atan2(v.beamTargetY - v.y, v.beamTargetX - v.x);

      if (nextTimer > 0) {
        return {
          ...v,
          x: v.x + vx * dt,
          y: v.y + vy * dt,
          vx,
          vy,
          angle,
          workTimer: nextTimer,
          effectActive: true,
        };
      }

      // Finished working!
      if (v.role === 'MINER') {
        // Return to outpost to unload ore
        return {
          ...v,
          vx,
          vy,
          activity: 'RETURNING' as const,
          targetX: anchor.x,
          targetY: anchor.y,
          workTimer: 0,
          effectActive: false,
        };
      }

      // SURVEYOR: award telemetry credits (if player-owned) and pick next target
      const nextCycles = v.cyclesCompleted + 1;
      if (v.ownerKind === 'PLAYER') {
        creditsEarned += SURVEYOR_CYCLE_CREDIT_REWARD;
      }
      const nextTarget = pickLocalWorkTarget(
        'SURVEYOR',
        sector,
        anchor,
        worldTime,
        `${globalSeed}::SURV::${v.id}::${nextCycles}`,
      );
      return {
        ...v,
        vx,
        vy,
        activity: 'OUTBOUND' as const,
        targetX: nextTarget.x,
        targetY: nextTarget.y,
        workTimer: 0,
        effectActive: false,
        cyclesCompleted: nextCycles,
      };
    }

    // OUTBOUND or RETURNING steering
    const destX = v.activity === 'RETURNING' ? anchor.x : v.targetX;
    const destY = v.activity === 'RETURNING' ? anchor.y : v.targetY;
    const dx = destX - v.x;
    const dy = destY - v.y;
    const dist = Math.hypot(dx, dy);
    const arriveDist = v.role === 'MINER' && v.activity === 'OUTBOUND' ? 140 : 120;

    if (dist <= arriveDist) {
      if (v.activity === 'OUTBOUND') {
        return {
          ...v,
          activity: 'WORKING' as const,
          workTimer:
            v.role === 'MINER'
              ? MINER_WORK_DURATION_SECONDS
              : SURVEYOR_WORK_DURATION_SECONDS,
          effectActive: true,
          beamTargetX: destX,
          beamTargetY: destY,
        };
      }

      // MINER returned to outpost -> deposit local ore into warehouse!
      const nextCycles = v.cyclesCompleted + 1;
      if (v.ownerKind === 'PLAYER' && v.role === 'MINER') {
        const oreId = pickLocalSectorOre(
          sector,
          `${globalSeed}::MINE_YIELD::${v.id}::${nextCycles}`,
        );
        warehouseAdditions.push({ itemId: oreId, quantity: 3 });
      }
      const nextTarget = pickLocalWorkTarget(
        v.role,
        sector,
        anchor,
        worldTime,
        `${globalSeed}::MINE_NEXT::${v.id}::${nextCycles}`,
      );
      return {
        ...v,
        activity: 'OUTBOUND' as const,
        targetX: nextTarget.x,
        targetY: nextTarget.y,
        workTimer: 0,
        effectActive: false,
        cyclesCompleted: nextCycles,
      };
    }

    const dirX = dx / dist;
    const dirY = dy / dist;
    const blend = Math.min(1, dt * 2.8);
    const vx = v.vx + (dirX * speed - v.vx) * blend;
    const vy = v.vy + (dirY * speed - v.vy) * blend;
    return {
      ...v,
      x: v.x + vx * dt,
      y: v.y + vy * dt,
      vx,
      vy,
      angle: Math.atan2(vy, vx),
      effectActive: false,
    };
  });

  return {
    vessels: nextVessels,
    warehouseAdditions,
    creditsEarned,
  };
}

export function applyWarehouseAdditions(
  warehouse: WarehouseInventory,
  additions: ReadonlyArray<{ itemId: ResourceId; quantity: number }>,
): WarehouseInventory {
  if (additions.length === 0) return warehouse;
  const next = { ...warehouse };
  for (const add of additions) {
    next[add.itemId] = (next[add.itemId] ?? 0) + add.quantity;
  }
  return next;
}
