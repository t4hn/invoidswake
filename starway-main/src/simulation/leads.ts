import {
  DiscoveryState,
  GalacticRoute,
  GalaxyConfig,
  ResourceId,
  SalvageCompletionEvent,
  SalvageLead,
  SalvageLeadEvent,
  SalvageLeadKind,
  SalvagePoiKind,
  SectorData,
  UniverseState,
} from '../types/universe';
import { hexDistance } from './hexMath';
import { sectorKey } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { buildGalacticRoute } from './routing';
import { isSalvagePoiKind } from './salvageCatalog';
import {
  formatBioSpeciesName,
  formatPhenomenonKindName,
  generateSector,
} from './worldGen';

export const MAX_UNRESOLVED_SALVAGE_LEADS = 6;
export const MAX_STORED_SALVAGE_LEADS = 12;

const HIGH_VALUE_RESOURCES = new Set<ResourceId>([
  'uranium_ore',
  'platinum_ore',
  'gold_ore',
  'quantum_crystal',
  'void_matter',
]);

export function formatSalvageLeadKindLabel(kind: SalvageLeadKind): string {
  switch (kind) {
    case 'ANOMALY_SIGNAL':
      return 'Anomaly Telemetry';
    case 'WRECK_FIELD':
      return 'Wreckage Beacon';
    case 'RICH_PROSPECT':
      return 'Rich Seam Survey';
  }
}

/**
 * Determines whether a completed salvage recovery carries a decodable navigation transponder
 * or black box coordinate cache.
 * - Any Signal Cache or Encrypted Black Box recovery ALWAYS decodes a lead.
 * - Derelict Wrecks & Survey Probes decode leads deterministically based on seed + hazard risk.
 */
export function shouldSalvageDecodeLead(
  event: Pick<SalvageCompletionEvent, 'poiId' | 'poiKind' | 'hazardKind' | 'itemsAwarded'>,
  globalSeed: string,
): boolean {
  const hasBlackBox = event.itemsAwarded.some(
    (item) => item.itemId === 'encrypted_black_box',
  );
  if (hasBlackBox || event.poiKind === 'SIGNAL_CACHE') {
    return true;
  }

  const hasTransponderPart = event.itemsAwarded.some(
    (item) =>
      item.itemId === 'damaged_avionics' || item.itemId === 'fused_power_core',
  );
  if (!hasTransponderPart) return false;

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::LEAD_CHANCE::${event.poiId}`),
  );
  const hazardous = event.hazardKind !== 'INTACT';
  if (event.poiKind === 'DERELICT_WRECK') {
    return rng.chance(hazardous ? 0.88 : 0.62);
  }
  return rng.chance(hazardous ? 0.72 : 0.45);
}

interface CandidateLeadEval {
  q: number;
  r: number;
  sector: SectorData;
  kind: SalvageLeadKind;
  score: number;
  title: string;
  signalDetail: string;
  hops: number;
}

function evaluateSectorAsLead(
  sector: SectorData,
  hops: number,
  preferredKind: SalvageLeadKind,
): CandidateLeadEval | null {
  let bestKind: SalvageLeadKind | null = null;
  let bestScore = 0;
  let title = '';
  let signalDetail = '';

  // 1. Check Anomaly / Exotic Remnant score
  const hasExoticStar = sector.stars.some(
    (s) => s.objectKind !== 'MAIN_SEQUENCE',
  );
  if (sector.phenomena.length > 0 || hasExoticStar) {
    let score = 55;
    const details: string[] = [];
    if (sector.phenomena.length > 0) {
      score += 40;
      details.push(formatPhenomenonKindName(sector.phenomena[0].kind));
    }
    if (hasExoticStar) {
      const ex = sector.stars.find((s) => s.objectKind !== 'MAIN_SEQUENCE')!;
      score += ex.objectKind === 'BLACK_HOLE' ? 42 : ex.objectKind === 'NEUTRON_STAR' ? 36 : 24;
      details.push(
        ex.objectKind === 'BLACK_HOLE'
          ? 'Stellar Singularity'
          : ex.objectKind === 'NEUTRON_STAR'
            ? 'Neutron Star Pulsar'
            : 'White Dwarf Remnant',
      );
    }
    if (preferredKind === 'ANOMALY_SIGNAL') score += 20;
    if (score > bestScore) {
      bestScore = score;
      bestKind = 'ANOMALY_SIGNAL';
      title =
        sector.phenomena.length > 0
          ? `Anomaly Signal · ${formatPhenomenonKindName(sector.phenomena[0].kind)}`
          : `Exotic Telemetry · ${sector.name}`;
      signalDetail = `${details.join(' & ')} detected ${hops} hops away`;
    }
  }

  // 2. Check Wreck Field / Salvage cluster score
  const salvagePois = sector.pois.filter((p) => isSalvagePoiKind(p.kind));
  if (salvagePois.length > 0) {
    const hasCache = salvagePois.some((p) => p.kind === 'SIGNAL_CACHE');
    const hasWreck = salvagePois.some((p) => p.kind === 'DERELICT_WRECK');
    const hasHazard = salvagePois.some(
      (p) => p.salvageHazard && p.salvageHazard !== 'INTACT',
    );
    let score = 38 + salvagePois.length * 22 + (hasCache ? 28 : 0) + (hasHazard ? 14 : 0);
    if (preferredKind === 'WRECK_FIELD') score += 24;
    if (score > bestScore) {
      bestScore = score;
      bestKind = 'WRECK_FIELD';
      title = hasCache
        ? `Encrypted Beacon · ${sector.name}`
        : salvagePois.length >= 2
          ? `Derelict Wreck Field · ${sector.name}`
          : `Distress Transponder · ${sector.name}`;
      signalDetail = hasCache
        ? `Signal Cache & ${salvagePois.length} salvage signature${salvagePois.length === 1 ? '' : 's'}`
        : hasWreck
          ? `${salvagePois.length} drifting wreck${salvagePois.length === 1 ? '' : 's'} & salvage beacons`
          : `${salvagePois.length} abandoned telemetry probe${salvagePois.length === 1 ? '' : 's'}`;
    }
  }

  // 3. Check Ultra-Rich Deposit / Rare Bio Prospect score
  let richRareCount = 0;
  let richTotalCount = 0;
  const rareNames = new Set<string>();
  const inspectDeposits = (
    deposits?: readonly { resourceId: ResourceId; richness: string }[],
  ) => {
    if (!deposits) return;
    for (const d of deposits) {
      if (d.richness === 'RICH') {
        richTotalCount += 1;
        if (HIGH_VALUE_RESOURCES.has(d.resourceId)) {
          richRareCount += 1;
          rareNames.add(d.resourceId.replace(/_ore$/i, '').replace(/_/g, ' '));
        }
      }
    }
  };
  for (const p of sector.planets) {
    inspectDeposits(p.deposits);
    for (const m of p.moons) inspectDeposits(m.deposits);
  }
  for (const b of sector.asteroidBelts) inspectDeposits(b.deposits);
  for (const poi of sector.pois) inspectDeposits(poi.deposits);

  if (richRareCount > 0 || sector.bioSpawns.length > 0 || richTotalCount >= 2) {
    let score =
      36 +
      richRareCount * 24 +
      Math.min(20, richTotalCount * 6) +
      sector.bioSpawns.length * 26;
    if (preferredKind === 'RICH_PROSPECT') score += 22;
    if (score > bestScore) {
      bestScore = score;
      bestKind = 'RICH_PROSPECT';
      if (sector.bioSpawns.length > 0 && richRareCount === 0) {
        const spName = formatBioSpeciesName(sector.bioSpawns[0].species);
        title = `Bio-Acoustic Lead · ${sector.name}`;
        signalDetail = `${spName} migration signature tracked ${hops} hops out`;
      } else {
        const topList = Array.from(rareNames).slice(0, 2);
        const prettyList =
          topList.length > 0
            ? topList
                .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
                .join(' & ')
            : 'High-Yield Mineral';
        title = `Rich Prospect · ${sector.name}`;
        signalDetail = `Rich ${prettyList} seams logged in uncharted system`;
      }
    }
  }

  if (!bestKind) return null;
  // Slightly prefer medium-range multi-hop journeys (3-5 hops) for exciting exploration pacing
  const hopFitBonus = hops >= 3 && hops <= 5 ? 10 : hops === 2 ? 4 : 6;
  return {
    q: sector.gridX,
    r: sector.gridY,
    sector,
    kind: bestKind,
    score: bestScore + hopFitBonus,
    title,
    signalDetail,
    hops,
  };
}

/**
 * Generates axial coordinates on hex ring of exact `radius` around `(centerQ, centerR)`.
 */
function getHexRingCoords(
  centerQ: number,
  centerR: number,
  radius: number,
): Array<{ q: number; r: number }> {
  if (radius <= 0) return [{ q: centerQ, r: centerR }];
  // Standard axial ring walk starting from SW corner * radius
  const dirs = [
    { dq: 1, dr: 0 },
    { dq: 1, dr: -1 },
    { dq: 0, dr: -1 },
    { dq: -1, dr: 0 },
    { dq: -1, dr: 1 },
    { dq: 0, dr: 1 },
  ];
  let q = centerQ - radius;
  let r = centerR + radius;
  const coords: Array<{ q: number; r: number }> = [];
  for (let side = 0; side < 6; side++) {
    const dir = dirs[side];
    for (let step = 0; step < radius; step++) {
      coords.push({ q, r });
      q += dir.dq;
      r += dir.dr;
    }
  }
  return coords;
}

/**
 * Deterministically searches nearby unvisited hexes (2..6 hops away) for an authentic
 * anomaly, wreck field, or ultra-rich sector to serve as a Salvage-Triggered Lead.
 */
export function findNearbySalvageLeadTarget(params: {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  originQ: number;
  originR: number;
  discovery: Record<string, DiscoveryState>;
  existingLeads: readonly SalvageLead[];
  poiId: string;
  poiKind: SalvagePoiKind;
}): CandidateLeadEval | null {
  const {
    globalSeed,
    galaxyConfig,
    originQ,
    originR,
    discovery,
    existingLeads,
    poiId,
    poiKind,
  } = params;

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::LEAD_SEARCH::${poiId}::${originQ},${originR}`),
  );
  const existingTargetKeys = new Set(existingLeads.map((l) => l.targetSectorKey));
  const preferredKind: SalvageLeadKind =
    poiKind === 'SIGNAL_CACHE'
      ? 'ANOMALY_SIGNAL'
      : poiKind === 'DERELICT_WRECK'
        ? 'WRECK_FIELD'
        : 'RICH_PROSPECT';

  let best: CandidateLeadEval | null = null;
  let inspected = 0;
  const MAX_INSPECT = 84;

  for (let radius = 2; radius <= 6 && inspected < MAX_INSPECT; radius++) {
    const ring = getHexRingCoords(originQ, originR, radius);
    const startOffset = rng.int(0, Math.max(0, ring.length - 1));
    for (let i = 0; i < ring.length && inspected < MAX_INSPECT; i++) {
      const coord = ring[(startOffset + i) % ring.length];
      const key = sectorKey(coord.q, coord.r);
      if (discovery[key] === 'VISITED') continue;
      if (existingTargetKeys.has(key)) continue;

      inspected += 1;
      const candidateSector = generateSector(
        globalSeed,
        coord.q,
        coord.r,
        galaxyConfig,
      );
      const evalRes = evaluateSectorAsLead(
        candidateSector,
        radius,
        preferredKind,
      );
      if (!evalRes) continue;
      if (!best || evalRes.score > best.score) {
        best = evalRes;
      }
      // Early exit if we found an extraordinary anomaly or rich cache sector
      if (best.score >= 115 && radius >= 3) {
        return best;
      }
    }
  }

  return best;
}

/**
 * Attempts to decode a multi-hop Salvage Lead from a completed salvage recovery event.
 * Auto-plots the Galactic Route via routing.ts if no route is currently active.
 */
export function tryDecodeSalvageLead(params: {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  currentGridX: number;
  currentGridY: number;
  discovery: Record<string, DiscoveryState>;
  salvageLeads: readonly SalvageLead[];
  galacticRoute: GalacticRoute | null;
  salvageEvent: SalvageCompletionEvent;
  worldTime: number;
  eventCounter: number;
}): {
  nextSalvageLeads: SalvageLead[];
  nextGalacticRoute: GalacticRoute | null;
  nextEventCounter: number;
  leadEvent: SalvageLeadEvent | null;
} {
  const {
    globalSeed,
    galaxyConfig,
    currentGridX,
    currentGridY,
    discovery,
    salvageLeads,
    galacticRoute,
    salvageEvent,
    worldTime,
    eventCounter,
  } = params;

  const unresolvedCount = salvageLeads.filter((l) => !l.resolved).length;
  if (unresolvedCount >= MAX_UNRESOLVED_SALVAGE_LEADS) {
    return {
      nextSalvageLeads: salvageLeads as SalvageLead[],
      nextGalacticRoute: galacticRoute,
      nextEventCounter: eventCounter,
      leadEvent: null,
    };
  }
  if (salvageLeads.some((l) => l.sourcePoiId === salvageEvent.poiId)) {
    return {
      nextSalvageLeads: salvageLeads as SalvageLead[],
      nextGalacticRoute: galacticRoute,
      nextEventCounter: eventCounter,
      leadEvent: null,
    };
  }
  if (!shouldSalvageDecodeLead(salvageEvent, globalSeed)) {
    return {
      nextSalvageLeads: salvageLeads as SalvageLead[],
      nextGalacticRoute: galacticRoute,
      nextEventCounter: eventCounter,
      leadEvent: null,
    };
  }

  const target = findNearbySalvageLeadTarget({
    globalSeed,
    galaxyConfig,
    originQ: currentGridX,
    originR: currentGridY,
    discovery,
    existingLeads: salvageLeads,
    poiId: salvageEvent.poiId,
    poiKind: salvageEvent.poiKind,
  });

  if (!target) {
    return {
      nextSalvageLeads: salvageLeads as SalvageLead[],
      nextGalacticRoute: galacticRoute,
      nextEventCounter: eventCounter,
      leadEvent: null,
    };
  }

  const bonusCredits =
    Math.round(
      (275 +
        target.hops * 65 +
        (target.kind === 'ANOMALY_SIGNAL'
          ? 150
          : target.kind === 'WRECK_FIELD'
            ? 100
            : 75)) /
        25,
    ) * 25;

  const nextEventCounter = eventCounter + 1;
  const leadId = `lead-${salvageEvent.poiId}-${nextEventCounter}`;
  const newLead: SalvageLead = {
    id: leadId,
    kind: target.kind,
    title: target.title,
    sourcePoiId: salvageEvent.poiId,
    sourcePoiName: salvageEvent.poiName,
    sourceSectorKey: sectorKey(currentGridX, currentGridY),
    targetQ: target.q,
    targetR: target.r,
    targetSectorKey: target.sector.key,
    targetSectorName: target.sector.name,
    signalDetail: target.signalDetail,
    bonusCredits,
    discoveredAt: worldTime,
    resolved: false,
  };

  // Auto-plot a multi-hop route via routing.ts if no active route is currently plotted
  let nextGalacticRoute = galacticRoute;
  let autoPlotted = false;
  if (!galacticRoute) {
    const plotted = buildGalacticRoute(
      currentGridX,
      currentGridY,
      target.q,
      target.r,
      `Lead: ${target.sector.name}`,
    );
    if (plotted) {
      nextGalacticRoute = plotted;
      autoPlotted = true;
    }
  }

  const nextSalvageLeads = [newLead, ...salvageLeads].slice(
    0,
    MAX_STORED_SALVAGE_LEADS,
  );

  return {
    nextSalvageLeads,
    nextGalacticRoute,
    nextEventCounter,
    leadEvent: {
      id: nextEventCounter,
      kind: 'DECODED',
      leadId,
      title: newLead.title,
      targetQ: newLead.targetQ,
      targetR: newLead.targetR,
      targetSectorName: newLead.targetSectorName,
      signalDetail: newLead.signalDetail,
      bonusCredits,
      autoPlotted,
    },
  };
}

/**
 * Resolves any active Salvage Lead matching `(arrivedQ, arrivedR)` when the player warps there,
 * granting its Credits exploration bonus and emitting an arrival event.
 */
export function resolveSalvageLeadsOnArrival(params: {
  salvageLeads: readonly SalvageLead[];
  arrivedQ: number;
  arrivedR: number;
  credits: number;
  eventCounter: number;
}): {
  nextSalvageLeads: SalvageLead[];
  nextCredits: number;
  nextEventCounter: number;
  arrivedEvent: SalvageLeadEvent | null;
} {
  const { salvageLeads, arrivedQ, arrivedR, credits, eventCounter } = params;
  const matching = salvageLeads.filter(
    (l) => !l.resolved && l.targetQ === arrivedQ && l.targetR === arrivedR,
  );
  if (matching.length === 0) {
    return {
      nextSalvageLeads: salvageLeads as SalvageLead[],
      nextCredits: credits,
      nextEventCounter: eventCounter,
      arrivedEvent: null,
    };
  }

  let totalBonus = 0;
  for (const lead of matching) {
    totalBonus += Math.max(0, Math.floor(lead.bonusCredits));
  }
  const primary = matching[0];
  const nextEventCounter = eventCounter + 1;

  return {
    nextSalvageLeads: salvageLeads.map((l) =>
      !l.resolved && l.targetQ === arrivedQ && l.targetR === arrivedR
        ? { ...l, resolved: true }
        : l,
    ),
    nextCredits: Math.max(0, Math.floor(credits)) + totalBonus,
    nextEventCounter,
    arrivedEvent: {
      id: nextEventCounter,
      kind: 'ARRIVED',
      leadId: primary.id,
      title: primary.title,
      targetQ: primary.targetQ,
      targetR: primary.targetR,
      targetSectorName: primary.targetSectorName,
      signalDetail: primary.signalDetail,
      bonusCredits: totalBonus,
    },
  };
}

export function dismissSalvageLead(
  state: UniverseState,
  leadId: string,
): UniverseState {
  if (!state.salvageLeads.some((l) => l.id === leadId)) return state;
  return {
    ...state,
    salvageLeads: state.salvageLeads.filter((l) => l.id !== leadId),
  };
}

export function getLeadHopsFrom(
  lead: Pick<SalvageLead, 'targetQ' | 'targetR'>,
  fromQ: number,
  fromR: number,
): number {
  return hexDistance(fromQ, fromR, lead.targetQ, lead.targetR);
}

const VALID_LEAD_KINDS = new Set<SalvageLeadKind>([
  'ANOMALY_SIGNAL',
  'WRECK_FIELD',
  'RICH_PROSPECT',
]);

export function sanitizeSalvageLeads(raw: unknown): SalvageLead[] {
  if (!Array.isArray(raw)) return [];
  const out: SalvageLead[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 80) : '';
    const targetQ = rec.targetQ;
    const targetR = rec.targetR;
    if (
      !id ||
      seen.has(id) ||
      typeof targetQ !== 'number' ||
      !Number.isInteger(targetQ) ||
      typeof targetR !== 'number' ||
      !Number.isInteger(targetR)
    ) {
      continue;
    }

    const kind: SalvageLeadKind =
      typeof rec.kind === 'string' &&
      VALID_LEAD_KINDS.has(rec.kind as SalvageLeadKind)
        ? (rec.kind as SalvageLeadKind)
        : 'ANOMALY_SIGNAL';
    const targetSecKey = sectorKey(targetQ, targetR);
    const targetSectorName =
      typeof rec.targetSectorName === 'string' && rec.targetSectorName.trim()
        ? rec.targetSectorName.trim().slice(0, 64)
        : `Sector (${targetQ}, ${targetR})`;
    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title.trim().slice(0, 72)
        : `Decoded Signal · ${targetSectorName}`;
    const sourcePoiId =
      typeof rec.sourcePoiId === 'string'
        ? rec.sourcePoiId.trim().slice(0, 80)
        : id;
    const sourcePoiName =
      typeof rec.sourcePoiName === 'string' && rec.sourcePoiName.trim()
        ? rec.sourcePoiName.trim().slice(0, 64)
        : 'Derelict Transponder';
    const sourceSectorKey =
      typeof rec.sourceSectorKey === 'string'
        ? rec.sourceSectorKey.trim().slice(0, 32)
        : targetSecKey;
    const signalDetail =
      typeof rec.signalDetail === 'string' && rec.signalDetail.trim()
        ? rec.signalDetail.trim().slice(0, 140)
        : 'Uncharted deep-space coordinates';
    const bonusCredits =
      typeof rec.bonusCredits === 'number' && Number.isFinite(rec.bonusCredits)
        ? Math.max(0, Math.min(50_000, Math.floor(rec.bonusCredits)))
        : 350;
    const discoveredAt =
      typeof rec.discoveredAt === 'number' && Number.isFinite(rec.discoveredAt)
        ? Math.max(0, rec.discoveredAt)
        : 0;

    seen.add(id);
    out.push({
      id,
      kind,
      title,
      sourcePoiId,
      sourcePoiName,
      sourceSectorKey,
      targetQ,
      targetR,
      targetSectorKey: targetSecKey,
      targetSectorName,
      signalDetail,
      bonusCredits,
      discoveredAt,
      resolved: Boolean(rec.resolved),
    });
    if (out.length >= MAX_STORED_SALVAGE_LEADS) break;
  }

  return out;
}
