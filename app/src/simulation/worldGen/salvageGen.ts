import type {
  AsteroidBeltData,
  DeepSpacePoiData,
  GalacticRegionKind,
  NebulaRegionInfo,
  SalvageHazardKind,
  SalvagePoiKind,
  SectorBioSpawn,
  SectorKind,
  SectorPhenomenonData,
  StarData,
  SystemArchetype,
  Vec2,
} from '../../types/universe';
import { clampPointToHex, SECTOR_HEX_APOTHEM } from '../hexMath';
import { SeededRng, hashStringToSeed } from '../prng';

export function stemCode(rng: SeededRng): string {
  const letter = String.fromCharCode(65 + rng.int(0, 25));
  return `${letter}-${rng.int(10, 99)}`;
}

const PROBE_PREFIXES = [
  'Helios Probe',
  'Relay Drone',
  'Survey Beacon',
  'Cartography Probe',
  'Drift Sensor',
];

const WRECK_PREFIXES = [
  'Derelict Freighter',
  'Stranded Corvette',
  'Hulk Remnant',
  'Drifting Cutter',
  'Shattered Hauler',
];

const CACHE_PREFIXES = [
  'Signal Cache',
  'Dead-Drop Vault',
  'Encrypted Pod',
  'Smuggler Cache',
  'Distress Vault',
];

/**
 * Deterministically spawns interactive Salvage POIs (Survey Probes, Derelict Wrecks, Signal Caches)
 * using an isolated seed stream so existing star/planet/belt/natural-POI RNG stays bit-identical.
 */
export function rollSalvagePois(
  globalSeed: string,
  key: string,
  isStarterSector: boolean,
  kind: SectorKind,
  archetype: SystemArchetype,
  regionKind: GalacticRegionKind,
  stars: StarData[],
  asteroidBelts: AsteroidBeltData[],
  bioSpawns: SectorBioSpawn[],
  phenomena: SectorPhenomenonData[],
  existingPois: DeepSpacePoiData[],
  nebula: NebulaRegionInfo,
  salvageFrequency = 1.0,
  systemCenter: Vec2 = { x: 0, y: 0 },
): DeepSpacePoiData[] {
  if (salvageFrequency <= 0.001) return [];

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::SALVAGE_POIS::${key}`),
  );
  const spawned: DeepSpacePoiData[] = [];

  const maxSafeRadius = SECTOR_HEX_APOTHEM * 0.82;
  const minStarClearance =
    stars.reduce((maxR, s) => Math.max(maxR, s.orbitRadius + s.radius + 520), 0) ||
    900;

  const isPositionClear = (
    px: number,
    py: number,
    minSalvageSpacing = 900,
  ): boolean => {
    const distFromOrigin = Math.hypot(px, py);
    if (distFromOrigin > maxSafeRadius) return false;
    const distFromSystem = Math.hypot(
      px - systemCenter.x,
      py - systemCenter.y,
    );
    if (
      stars.length > 0 &&
      distFromSystem < Math.max(850, minStarClearance * 0.72)
    ) {
      return false;
    }
    for (const other of existingPois) {
      if (Math.hypot(px - other.x, py - other.y) < other.radius + 320) {
        return false;
      }
    }
    for (const other of spawned) {
      if (Math.hypot(px - other.x, py - other.y) < minSalvageSpacing) {
        return false;
      }
    }
    return true;
  };

  const rollHazardForKind = (
    poiKind: SalvagePoiKind,
    forceSafe: boolean,
    forceHazardous = false,
  ): SalvageHazardKind => {
    if (forceSafe) return 'INTACT';
    if (forceHazardous) {
      if (poiKind === 'SIGNAL_CACHE') {
        return rng.chance(0.65) ? 'ARMED_SCUTTLE' : 'UNSTABLE_CORE';
      }
      return rng.chance(0.55) ? 'UNSTABLE_CORE' : 'ARMED_SCUTTLE';
    }
    const dangerBoost =
      regionKind === 'GALACTIC_VOID' || kind === 'EXOTIC_SYSTEM' ? 0.03 : 0;
    const roll = rng.next();
    if (poiKind === 'SURVEY_PROBE') {
      if (roll < 0.06 + dangerBoost * 0.5) return 'UNSTABLE_CORE';
      if (roll < 0.08 + dangerBoost) return 'ARMED_SCUTTLE';
      return 'INTACT';
    }
    if (poiKind === 'DERELICT_WRECK') {
      if (roll < 0.1 + dangerBoost * 0.7) return 'UNSTABLE_CORE';
      if (roll < 0.13 + dangerBoost) return 'ARMED_SCUTTLE';
      return 'INTACT';
    }
    // SIGNAL_CACHE leans toward booby-trapped scuttle charges
    if (roll < 0.1 + dangerBoost * 0.7) return 'ARMED_SCUTTLE';
    if (roll < 0.14 + dangerBoost) return 'UNSTABLE_CORE';
    return 'INTACT';
  };

  const buildSalvagePoi = (
    index: number,
    poiKind: SalvagePoiKind,
    x: number,
    y: number,
    forceSafe: boolean,
    salvageContext?: string,
    forceHazardous = false,
  ): DeepSpacePoiData => {
    const poiSeed = rng.int(1, 0x7fffffff);
    const hazard = rollHazardForKind(poiKind, forceSafe, forceHazardous);
    const isVolatile = hazard !== 'INTACT';

    let name: string;
    let radius: number;
    let color: string;
    let secondaryColor: string;
    let blastRadius: number | undefined;
    let blastDamage: number | undefined;
    let fuseDuration: number | undefined;

    if (poiKind === 'SURVEY_PROBE') {
      name = `${rng.pick(PROBE_PREFIXES)} ${stemCode(rng)}`;
      radius = rng.range(24, 30);
      color = '#38BDF8';
      secondaryColor = '#BAE6FD';
      if (isVolatile) {
        blastRadius = 275;
        blastDamage = 48;
        fuseDuration = rng.range(3.3, 3.8);
      }
    } else if (poiKind === 'DERELICT_WRECK') {
      name = `${rng.pick(WRECK_PREFIXES)} ${stemCode(rng)}`;
      radius = rng.range(38, 50);
      color = '#F59E0B';
      secondaryColor = '#FDE68A';
      if (isVolatile) {
        blastRadius = 320;
        blastDamage = 78;
        fuseDuration = rng.range(3.2, 3.7);
      }
    } else {
      name = `${rng.pick(CACHE_PREFIXES)} ${stemCode(rng)}`;
      radius = rng.range(26, 33);
      color = '#C084FC';
      secondaryColor = '#F3E8FF';
      if (isVolatile) {
        blastRadius = 335;
        blastDamage = 92;
        fuseDuration = rng.range(2.95, 3.4);
      }
    }

    return {
      id: `${key}-salvage-${index}`,
      name,
      kind: poiKind,
      x,
      y,
      radius,
      seed: poiSeed,
      pulseSpeed: rng.range(1.2, 2.2),
      pulseOffset: rng.range(0, Math.PI * 2),
      color,
      secondaryColor,
      deposits: [],
      salvageHazard: hazard,
      blastRadius,
      blastDamage,
      fuseDuration,
      salvageContext,
    };
  };

  // Starter system always gets 1 guaranteed safe Survey Probe to introduce salvage cleanly
  if (isStarterSector) {
    const angle = rng.range(-Math.PI, Math.PI);
    const dist = rng.range(2200, 3200);
    const relayPos = clampPointToHex(
      systemCenter.x + Math.cos(angle) * dist,
      systemCenter.y + Math.sin(angle) * dist,
      maxSafeRadius,
    );
    spawned.push(
      buildSalvagePoi(
        0,
        'SURVEY_PROBE',
        relayPos.x,
        relayPos.y,
        true,
        'Home Sector Relay',
      ),
    );
    return spawned;
  }

  // SHIP_GRAVEYARD: 3-5 clustered salvage POIs (with at least 1 armed/volatile wreck)
  if (archetype === 'SHIP_GRAVEYARD') {
    const targetCount = rng.int(3, 5);
    const clusterAngle = rng.range(0, Math.PI * 2);
    const clusterDist =
      stars.length === 0
        ? rng.range(1100, 3600)
        : rng.range(Math.max(2400, minStarClearance + 900), 5600);
    const clampedCluster = clampPointToHex(
      systemCenter.x + Math.cos(clusterAngle) * clusterDist,
      systemCenter.y + Math.sin(clusterAngle) * clusterDist,
      maxSafeRadius - 900,
    );
    const clusterX = clampedCluster.x;
    const clusterY = clampedCluster.y;
    const graveyardContexts = [
      'Graveyard Drift',
      'Battlefield Hulk',
      'Fractured Convoy',
      'Debris Shoal',
    ];

    for (let i = 0; i < targetCount; i++) {
      const r = rng.next();
      const chosenKind: SalvagePoiKind =
        i === 0
          ? 'DERELICT_WRECK'
          : r < 0.62
            ? 'DERELICT_WRECK'
            : r < 0.86
              ? 'SIGNAL_CACHE'
              : 'SURVEY_PROBE';
      const context = rng.pick(graveyardContexts);
      let px = clusterX;
      let py = clusterY;
      let placed = false;

      for (let attempt = 0; attempt < 18; attempt++) {
        const ringSpread =
          attempt < 12 ? rng.range(380, 1450) : rng.range(1200, 2600);
        const a =
          (i * Math.PI * 2) / targetCount +
          rng.range(-0.55, 0.55) +
          attempt * 0.41;
        const candX = clusterX + Math.cos(a) * ringSpread;
        const candY = clusterY + Math.sin(a) * ringSpread;
        if (isPositionClear(candX, candY, 440)) {
          px = candX;
          py = candY;
          placed = true;
          break;
        }
      }

      if (placed) {
        // Guarantee one volatile/armed wreck per graveyard; keep the rest intact so overall hazard rate stays modest
        const forceHazardous = i === 0;
        const forceSafe = i > 0;
        spawned.push(
          buildSalvagePoi(
            i,
            chosenKind,
            px,
            py,
            forceSafe,
            context,
            forceHazardous,
          ),
        );
      }
    }
    return spawned;
  }

  let targetCount = 0;
  if (archetype === 'RELIC_ANOMALY') {
    const relicAny = Math.min(0.95, 0.55 * salvageFrequency);
    const relicSecond = Math.min(0.75, 0.25 * salvageFrequency);
    targetCount = rng.chance(relicAny) ? (rng.chance(relicSecond) ? 2 : 1) : 0;
  } else if (archetype === 'BELT_CLUSTER') {
    targetCount = rng.chance(Math.min(0.85, 0.3 * salvageFrequency)) ? 1 : 0;
  } else if (kind === 'DEEP_SPACE') {
    const r = rng.next();
    const deepTwo = Math.min(0.45, 0.08 * salvageFrequency);
    const deepAny = Math.min(0.9, 0.36 * salvageFrequency);
    targetCount = r < deepTwo ? 2 : r < deepAny ? 1 : 0;
  } else if (kind === 'EXOTIC_SYSTEM' || phenomena.length > 0) {
    targetCount = rng.chance(Math.min(0.85, 0.32 * salvageFrequency)) ? 1 : 0;
  } else {
    targetCount = rng.chance(Math.min(0.75, 0.2 * salvageFrequency)) ? 1 : 0;
  }

  if (targetCount === 0) return spawned;

  const swarmerSpawn = bioSpawns.find(
    (b) => b.species === 'ASTEROID_SWARMER' && b.hostBeltId,
  );
  const swarmerBelt = swarmerSpawn
    ? asteroidBelts.find((b) => b.id === swarmerSpawn.hostBeltId)
    : undefined;
  const freePhenomenon = phenomena.find((p) => !p.hostStarId);
  const ruinsPoi = existingPois.find((p) => p.kind === 'ANCIENT_RUINS');

  for (let i = 0; i < targetCount; i++) {
    let chosenKind: SalvagePoiKind;
    let px = 0;
    let py = 0;
    let context: string | undefined;
    let placed = false;

    // 0. RELIC_ANOMALY: place high-value Signal Cache near Ancient Ruins
    if (archetype === 'RELIC_ANOMALY' && ruinsPoi && i === 0) {
      chosenKind = 'SIGNAL_CACHE';
      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = rng.range(0, Math.PI * 2);
        const dist = ruinsPoi.radius + rng.range(420, 950);
        const candX = ruinsPoi.x + Math.cos(angle) * dist;
        const candY = ruinsPoi.y + Math.sin(angle) * dist;
        if (isPositionClear(candX, candY)) {
          px = candX;
          py = candY;
          context = 'Relic Perimeter';
          placed = true;
          break;
        }
      }
    }

    // 1. Contextual placement near Asteroid Swarmer Nest (Derelict Wreck)
    if (!placed && i === 0 && swarmerBelt && rng.chance(0.65)) {
      chosenKind = 'DERELICT_WRECK';
      const angle = rng.range(0, Math.PI * 2);
      const dist = swarmerBelt.outerRadius + rng.range(160, 380);
      px = systemCenter.x + Math.cos(angle) * dist;
      py = systemCenter.y + Math.sin(angle) * dist;
      if (isPositionClear(px, py)) {
        context = 'Swarmer Nest Fringe';
        placed = true;
      }
    }

    // 2. Contextual placement near a Cosmic Phenomenon (Signal Cache or Survey Probe)
    if (!placed && i === 0 && freePhenomenon && rng.chance(0.58)) {
      chosenKind = rng.chance(0.6) ? 'SIGNAL_CACHE' : 'SURVEY_PROBE';
      const angle = rng.range(0, Math.PI * 2);
      const dist = freePhenomenon.outerRadius + rng.range(180, 420);
      px = freePhenomenon.x + Math.cos(angle) * dist;
      py = freePhenomenon.y + Math.sin(angle) * dist;
      if (isPositionClear(px, py)) {
        context = 'Anomaly Fringe';
        placed = true;
      }
    }

    // 3. Contextual placement near a Dense Nebula Pocket in Deep Space (Signal Cache)
    if (!placed && kind === 'DEEP_SPACE') {
      const pocket = existingPois.find((p) => p.kind === 'DENSE_NEBULA_POCKET');
      if (pocket && i === 0 && rng.chance(0.5)) {
        chosenKind = 'SIGNAL_CACHE';
        const angle = rng.range(0, Math.PI * 2);
        const dist = pocket.radius + rng.range(240, 520);
        px = pocket.x + Math.cos(angle) * dist;
        py = pocket.y + Math.sin(angle) * dist;
        if (isPositionClear(px, py)) {
          context = 'Nebula Concealment';
          placed = true;
        }
      }
    }

    // 4. Contextual placement near an Asteroid Belt (Derelict Wreck)
    if (!placed && asteroidBelts.length > 0 && rng.chance(0.32)) {
      const belt = asteroidBelts[rng.int(0, asteroidBelts.length - 1)];
      chosenKind = 'DERELICT_WRECK';
      const angle = rng.range(0, Math.PI * 2);
      const dist = belt.outerRadius + rng.range(180, 460);
      px = systemCenter.x + Math.cos(angle) * dist;
      py = systemCenter.y + Math.sin(angle) * dist;
      if (isPositionClear(px, py)) {
        context =
          archetype === 'BELT_CLUSTER' ? 'Prospector Claim' : 'Belt Perimeter';
        placed = true;
      }
    }

    // 5. General Deep Space / Outer System placement
    if (!placed) {
      const r = rng.next();
      if (archetype === 'RELIC_ANOMALY') {
        chosenKind = r < 0.72 ? 'SIGNAL_CACHE' : 'SURVEY_PROBE';
      } else if (kind === 'DEEP_SPACE') {
        chosenKind =
          r < 0.4
            ? 'SURVEY_PROBE'
            : r < 0.75
              ? 'SIGNAL_CACHE'
              : 'DERELICT_WRECK';
      } else {
        chosenKind =
          r < 0.45
            ? 'SURVEY_PROBE'
            : r < 0.78
              ? 'DERELICT_WRECK'
              : 'SIGNAL_CACHE';
      }
      context =
        archetype === 'RELIC_ANOMALY'
          ? 'Relic Signal Fringe'
          : kind === 'DEEP_SPACE'
            ? nebula.isNebula
              ? 'Nebula Drift'
              : 'Deep Void'
            : 'Outer Orbit';

      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = rng.range(0, Math.PI * 2) + i * 2.1;
        const minD =
          kind === 'DEEP_SPACE' ? 1200 : Math.max(1800, minStarClearance);
        const maxD = Math.max(minD + 600, maxSafeRadius);
        const dist = rng.range(minD, maxD);
        const candX = Math.cos(angle) * dist;
        const candY = Math.sin(angle) * dist;
        if (isPositionClear(candX, candY)) {
          px = candX;
          py = candY;
          placed = true;
          break;
        }
      }
    }

    if (placed) {
      spawned.push(buildSalvagePoi(i, chosenKind!, px, py, false, context));
    }
  }

  return spawned;
}
