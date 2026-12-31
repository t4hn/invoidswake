import { recordTreasuryTransaction } from './treasury';
import {
  BioSpeciesKind,
  CommanderSkillId,
  ContractCategory,
  ContractEvent,
  ContractObjective,
  ContractTier,
  LogbookEntry,
  MiningHarvestEvent,
  PlanetCategory,
  ResourceId,
  SalvageCompletionEvent,
  SalvagePoiKind,
  ScanTargetKind,
  SectorData,
  SurveyContract,
  SurveySectorFilter,
  UniverseState,
} from '../types/universe';
import { getLogbookMilestoneBonuses } from './logbook';
import { hashStringToSeed, SeededRng } from './prng';
import { awardProgressionXp } from './progression';
import { getStationModifiers } from './stationModifiers';

export const MAX_ACTIVE_CONTRACTS = 3;
export const CONTRACT_BOARD_SIZE = 4;

interface ContractTemplate {
  templateKey: string;
  tier: ContractTier;
  category: ContractCategory;
  title: string;
  description: string;
  fieldHint: string;
  objective: ContractObjective;
  minTarget: number;
  maxTarget: number;
  baseCredits: number;
  creditsPerUnit: number;
}

const CONTRACT_TEMPLATES: readonly ContractTemplate[] = [
  // ================= TIER I · FRONTIER =================
  {
    templateKey: 't1-belt-ore',
    tier: 1,
    category: 'MINING',
    title: 'Asteroid Belt Ore Extraction',
    description:
      'Extract raw Iron or Copper Ore from mineral-veined Asteroid Belts.',
    fieldHint: 'Mine glowing veined rocks inside any star system Asteroid Belt.',
    objective: {
      kind: 'HARVEST_RESOURCE',
      resourceIds: ['iron_ore', 'copper_ore'],
      requireAsteroidBelt: true,
    },
    minTarget: 8,
    maxTarget: 14,
    baseCredits: 260,
    creditsPerUnit: 24,
  },
  {
    templateKey: 't1-cryo-ice',
    tier: 1,
    category: 'MINING',
    title: 'Cryogenic Ice Harvest',
    description:
      'Harvest Water Ice, Methane Ice, or Ammonia Ice via mining, orbital probes, or comet scooping.',
    fieldHint: 'Scan Frozen Worlds, Ice Giants, Moons, or Eccentric Comets.',
    objective: {
      kind: 'HARVEST_RESOURCE',
      resourceIds: ['water_ice', 'methane_ice', 'ammonia_ice'],
    },
    minTarget: 8,
    maxTarget: 12,
    baseCredits: 280,
    creditsPerUnit: 25,
  },
  {
    templateKey: 't1-gas-scoop',
    tier: 1,
    category: 'SCOOPING',
    title: 'Atmospheric Gas Skimming',
    description:
      'Scoop Hydrogen or Helium from Gas Giants, Dense Nebula Pockets, or Star Coronas.',
    fieldHint: 'Fly close to a Gas Giant upper atmosphere or star corona out of Cruise.',
    objective: {
      kind: 'SCOOP_RESOURCE',
      resourceIds: ['hydrogen', 'helium'],
    },
    minTarget: 8,
    maxTarget: 12,
    baseCredits: 300,
    creditsPerUnit: 26,
  },
  {
    templateKey: 't1-survey-unvisited',
    tier: 1,
    category: 'SURVEY',
    title: 'Frontier Sector Charting',
    description: 'Warp into uncharted sectors to expand frontier navigation charts.',
    fieldHint: 'Cross hex sector boundaries into unexplored space.',
    objective: {
      kind: 'SURVEY_SECTORS',
      sectorFilter: 'ANY_UNVISITED',
    },
    minTarget: 2,
    maxTarget: 4,
    baseCredits: 240,
    creditsPerUnit: 110,
  },
  {
    templateKey: 't1-scan-bodies',
    tier: 1,
    category: 'SURVEY',
    title: 'Planetary Telemetry Sweep',
    description: 'Fire Sensor Pulses to scan uncharted celestial bodies and belts.',
    fieldHint: 'Approach unscanned planets, moons, or stars and pulse the Scanner.',
    objective: {
      kind: 'SCAN_TARGETS',
      targetFilter: 'ANY',
    },
    minTarget: 3,
    maxTarget: 5,
    baseCredits: 220,
    creditsPerUnit: 75,
  },
  {
    templateKey: 't1-salvage-any',
    tier: 1,
    category: 'SALVAGE',
    title: 'Derelict Transponder Recovery',
    description:
      'Engage your salvage tether on drifting Survey Probes, Wrecks, or Signal Caches.',
    fieldHint: 'Watch Deep Space, asteroid fringes, and outer orbits for salvage beacons.',
    objective: {
      kind: 'SALVAGE_POI',
      poiKind: 'ANY',
      requireHazardous: false,
    },
    minTarget: 1,
    maxTarget: 2,
    baseCredits: 320,
    creditsPerUnit: 220,
  },
  {
    templateKey: 't1-titanium-nickel',
    tier: 1,
    category: 'MINING',
    title: 'Aerospace Ore Requisition',
    description: 'Extract Titanium Ore or Nickel Ore for Outpost bulkhead stocks.',
    fieldHint: 'Check Scorched, Volcanic, or Arid Worlds and metallic Asteroid Belts.',
    objective: {
      kind: 'HARVEST_RESOURCE',
      resourceIds: ['titanium_ore', 'nickel_ore'],
    },
    minTarget: 8,
    maxTarget: 12,
    baseCredits: 310,
    creditsPerUnit: 28,
  },

  // ================= TIER II · EXPEDITION =================
  {
    templateKey: 't2-volcanic-uranium',
    tier: 2,
    category: 'MINING',
    title: 'Volcanic Uranium Extraction',
    description:
      'Extract Uranium Ore directly from a scanned Volcanic World via mining or orbital probes.',
    fieldHint: 'Scan an inner-orbit Volcanic World, then mine or orbit-sync to deploy probes.',
    objective: {
      kind: 'HARVEST_RESOURCE',
      resourceIds: ['uranium_ore'],
      requiredPlanetCategory: 'VOLCANIC',
    },
    minTarget: 8,
    maxTarget: 15,
    baseCredits: 620,
    creditsPerUnit: 58,
  },
  {
    templateKey: 't2-precious-metals',
    tier: 2,
    category: 'MINING',
    title: 'Precious Metal Prospecting',
    description: 'Extract rare Gold Ore or Platinum Ore from rocky worlds or belts.',
    fieldHint: 'Prospect Volcanic, Scorched, Frozen, or Rogue worlds in your Logbook.',
    objective: {
      kind: 'HARVEST_RESOURCE',
      resourceIds: ['gold_ore', 'platinum_ore'],
    },
    minTarget: 8,
    maxTarget: 12,
    baseCredits: 580,
    creditsPerUnit: 52,
  },
  {
    templateKey: 't2-hazardous-salvage',
    tier: 2,
    category: 'SALVAGE',
    title: 'Hazardous Derelict Extraction',
    description:
      'Complete salvage recovery on unstable-core or armed-scuttle derelicts before detonation.',
    fieldHint: 'Scan salvage contacts first to spot Unstable Core or Armed Scuttle hazards.',
    objective: {
      kind: 'SALVAGE_POI',
      poiKind: 'ANY',
      requireHazardous: true,
    },
    minTarget: 2,
    maxTarget: 2,
    baseCredits: 600,
    creditsPerUnit: 350,
  },
  {
    templateKey: 't2-nebula-survey',
    tier: 2,
    category: 'SURVEY',
    title: 'Nebula Corridor Reconnaissance',
    description: 'Chart unvisited sectors situated within dense Nebula Regions.',
    fieldHint: 'Look for tinted nebula clouds on the Star Chart and warp into uncharted hexes.',
    objective: {
      kind: 'SURVEY_SECTORS',
      sectorFilter: 'NEBULA',
    },
    minTarget: 2,
    maxTarget: 3,
    baseCredits: 540,
    creditsPerUnit: 260,
  },
  {
    templateKey: 't2-bio-leviathan',
    tier: 2,
    category: 'BIO_SAMPLING',
    title: 'Void Leviathan Spore Sampling',
    description:
      'Collect bioluminescent Leviathan Spores by skimming a Void Leviathan wake in Nebula space.',
    fieldHint: 'Track bio-radar pips inside Nebula Regions and fly gently through spore wakes.',
    objective: {
      kind: 'SAMPLE_BIO',
      species: 'VOID_LEVIATHAN',
      resourceId: 'leviathan_spores',
    },
    minTarget: 2,
    maxTarget: 4,
    baseCredits: 660,
    creditsPerUnit: 170,
  },
  {
    templateKey: 't2-bio-manta',
    tier: 2,
    category: 'BIO_SAMPLING',
    title: 'Corona Manta Flock Sampling',
    description:
      'Gather Solar Manta Scales by flying alongside Corona Mantas near warm F, G, or K stars.',
    fieldHint: 'Search inner orbits of warm yellow-orange stars with Bio-Radar active.',
    objective: {
      kind: 'SAMPLE_BIO',
      species: 'CORONA_MANTA',
      resourceId: 'manta_scale',
    },
    minTarget: 2,
    maxTarget: 4,
    baseCredits: 660,
    creditsPerUnit: 170,
  },
  {
    templateKey: 't2-bio-swarmer',
    tier: 2,
    category: 'BIO_SAMPLING',
    title: 'Swarmer Nest Resin Harvest',
    description:
      'Harvest Hive Resin from glowing Asteroid Swarmer host rocks inside Asteroid Belts.',
    fieldHint: 'Scan Asteroid Belts for bioluminescent nests and brace shields against Swarmers.',
    objective: {
      kind: 'SAMPLE_BIO',
      species: 'ASTEROID_SWARMER',
      resourceId: 'hive_resin',
    },
    minTarget: 2,
    maxTarget: 4,
    baseCredits: 640,
    creditsPerUnit: 165,
  },

  // ================= TIER III · DEEP VOID =================
  {
    templateKey: 't3-aether-jelly-void',
    tier: 3,
    category: 'BIO_SAMPLING',
    title: 'Deep Void Aether Jelly Sampling',
    description:
      'Sample Aether Gel from an Aether Jelly encountered inside a Galactic Void sector.',
    fieldHint: 'Venture into sparse Galactic Voids and approach pulsating violet bio-contacts.',
    objective: {
      kind: 'SAMPLE_BIO',
      species: 'AETHER_JELLY',
      resourceId: 'aether_gel',
      requireDeepVoid: true,
    },
    minTarget: 2,
    maxTarget: 3,
    baseCredits: 1350,
    creditsPerUnit: 420,
  },
  {
    templateKey: 't3-exotic-survey',
    tier: 3,
    category: 'SURVEY',
    title: 'Exotic Remnant Expedition',
    description:
      'Survey unvisited Neutron Star, White Dwarf, or Black Hole remnant sectors.',
    fieldHint: 'Seek amber Exotic Remnant signatures on the Star Chart or follow Salvage Leads.',
    objective: {
      kind: 'SURVEY_SECTORS',
      sectorFilter: 'EXOTIC_REMNANT',
    },
    minTarget: 2,
    maxTarget: 3,
    baseCredits: 1200,
    creditsPerUnit: 550,
  },
  {
    templateKey: 't3-exotic-skim',
    tier: 3,
    category: 'SCOOPING',
    title: 'Exotic Singularity Skimming',
    description:
      'Skim Quantum Crystal or Void Matter from Stellar Remnants, Magnetars, or Supernovae.',
    fieldHint: 'Approach Neutron Stars, Black Holes, or Supernova Remnants out of Cruise.',
    objective: {
      kind: 'SCOOP_RESOURCE',
      resourceIds: ['quantum_crystal', 'void_matter'],
      requireExoticSkim: true,
    },
    minTarget: 3,
    maxTarget: 6,
    baseCredits: 1300,
    creditsPerUnit: 260,
  },
  {
    templateKey: 't3-signal-caches',
    tier: 3,
    category: 'SALVAGE',
    title: 'Encrypted Signal Cache Sweep',
    description:
      'Recover encrypted Signal Caches hidden across Deep Space voids and anomaly fringes.',
    fieldHint: 'Signal Caches carry Encrypted Black Boxes and often decode new multi-hop Leads.',
    objective: {
      kind: 'SALVAGE_POI',
      poiKind: 'SIGNAL_CACHE',
      requireHazardous: false,
    },
    minTarget: 2,
    maxTarget: 3,
    baseCredits: 1250,
    creditsPerUnit: 480,
  },
  {
    templateKey: 't3-hazardous-sweep',
    tier: 3,
    category: 'SALVAGE',
    title: 'Critical-Core Salvage Sweep',
    description:
      'Recover 3 volatile or booby-trapped derelicts across the frontier without losing hull.',
    fieldHint: 'Use fast thrusters or heavy shields to clear the blast radius after extraction.',
    objective: {
      kind: 'SALVAGE_POI',
      poiKind: 'ANY',
      requireHazardous: true,
    },
    minTarget: 3,
    maxTarget: 3,
    baseCredits: 1150,
    creditsPerUnit: 450,
  },
];

export function formatCredits(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  return `${safe.toLocaleString('en-US')} CR`;
}

export function formatContractTierLabel(tier: ContractTier): string {
  switch (tier) {
    case 1:
      return 'Tier I · Frontier';
    case 2:
      return 'Tier II · Expedition';
    case 3:
      return 'Tier III · Deep Void';
  }
}

export function formatContractCategoryLabel(category: ContractCategory): string {
  switch (category) {
    case 'MINING':
      return 'Mining';
    case 'SCOOPING':
      return 'Scooping';
    case 'BIO_SAMPLING':
      return 'Xenobiology';
    case 'SALVAGE':
      return 'Salvage';
    case 'SURVEY':
      return 'Survey';
  }
}

export function getUnlockedContractMaxTier(
  completedContractsCount: number,
  logbookDiscoveredCount: number,
): ContractTier {
  if (completedContractsCount >= 3 || logbookDiscoveredCount >= 10) {
    return 3;
  }
  if (completedContractsCount >= 1 || logbookDiscoveredCount >= 4) {
    return 2;
  }
  return 1;
}

export function getEffectiveContractRewardCredits(
  contract: Pick<SurveyContract, 'baseRewardCredits'>,
  logbook: Record<string, LogbookEntry> | undefined,
  stationPayoutMultiplier = 1.0,
): number {
  const bonuses = getLogbookMilestoneBonuses(logbook);
  return Math.max(
    50,
    Math.round(
      (contract.baseRewardCredits *
        bonuses.contractPayoutMultiplier *
        stationPayoutMultiplier) /
        10,
    ) * 10,
  );
}

function getTemplateKeyFromId(contractId: string): string {
  const idx = contractId.indexOf('::');
  return idx > 0 ? contractId.slice(0, idx) : contractId;
}

/**
 * Deterministically generates a balanced Command Bridge board of procedural Survey Contracts
 * tailored to the player's current unlocked tier while avoiding duplicates with active contracts.
 */
export function generateContractBoard(params: {
  globalSeed: string;
  revision: number;
  completedContractsCount: number;
  logbook: Record<string, LogbookEntry>;
  activeContracts: readonly SurveyContract[];
  boardSize?: number;
}): SurveyContract[] {
  const {
    globalSeed,
    revision,
    completedContractsCount,
    logbook,
    activeContracts,
    boardSize = CONTRACT_BOARD_SIZE,
  } = params;
  const resolvedBoardSize = Math.max(1, Math.min(8, Math.trunc(boardSize)));
  const logbookCount = Object.keys(logbook).length;
  const maxTier = getUnlockedContractMaxTier(
    completedContractsCount,
    logbookCount,
  );

  const rng = new SeededRng(
    hashStringToSeed(
      `${globalSeed}::CONTRACTS::R${revision}::C${completedContractsCount}::T${maxTier}`,
    ),
  );

  const activeTemplateKeys = new Set(
    activeContracts.map((c) => getTemplateKeyFromId(c.id)),
  );
  const eligible = CONTRACT_TEMPLATES.filter(
    (tpl) => tpl.tier <= maxTier && !activeTemplateKeys.has(tpl.templateKey),
  );

  const pool =
    eligible.length >= resolvedBoardSize
      ? [...eligible]
      : CONTRACT_TEMPLATES.filter((tpl) => tpl.tier <= maxTier);

  // Build tier slots so higher-tier players always see a mix of quick Frontier ops + top-tier expeditions
  const baseTiers: ContractTier[] =
    maxTier === 1
      ? [1, 1, 1, 1]
      : maxTier === 2
        ? [1, 2, 2, 1]
        : [1, 2, 3, 3];
  const desiredTiers: ContractTier[] = [];
  for (let i = 0; i < resolvedBoardSize; i++) {
    desiredTiers.push(baseTiers[i % baseTiers.length]);
  }

  const chosen: ContractTemplate[] = [];
  const usedKeys = new Set<string>();
  const usedCategories = new Set<ContractCategory>();

  for (const desiredTier of desiredTiers) {
    const tierCandidates = pool.filter(
      (tpl) => tpl.tier === desiredTier && !usedKeys.has(tpl.templateKey),
    );
    const freshCategoryCandidates = tierCandidates.filter(
      (tpl) => !usedCategories.has(tpl.category),
    );
    const pickPool =
      freshCategoryCandidates.length > 0
        ? freshCategoryCandidates
        : tierCandidates.length > 0
          ? tierCandidates
          : pool.filter((tpl) => !usedKeys.has(tpl.templateKey));

    if (pickPool.length === 0) break;
    const picked = rng.pick(pickPool);
    chosen.push(picked);
    usedKeys.add(picked.templateKey);
    usedCategories.add(picked.category);
  }

  return chosen.map((tpl, idx) => {
    const target = rng.int(tpl.minTarget, tpl.maxTarget);
    const rawCredits = tpl.baseCredits + target * tpl.creditsPerUnit;
    const baseRewardCredits = Math.round(rawCredits / 25) * 25;
    return {
      id: `${tpl.templateKey}::r${revision}-c${completedContractsCount}-${idx}`,
      tier: tpl.tier,
      category: tpl.category,
      title: tpl.title,
      description: formatDynamicContractDescription(tpl, target),
      fieldHint: tpl.fieldHint,
      objective: cloneObjective(tpl.objective),
      progress: 0,
      target,
      baseRewardCredits,
      status: 'OFFERED',
    };
  });
}

function cloneObjective(obj: ContractObjective): ContractObjective {
  switch (obj.kind) {
    case 'HARVEST_RESOURCE':
      return { ...obj, resourceIds: [...obj.resourceIds] };
    case 'SCOOP_RESOURCE':
      return { ...obj, resourceIds: [...obj.resourceIds] };
    default:
      return { ...obj };
  }
}

function formatDynamicContractDescription(
  tpl: ContractTemplate,
  target: number,
): string {
  switch (tpl.templateKey) {
    case 't1-belt-ore':
      return `Extract ${target} units of Iron or Copper Ore from Asteroid Belts.`;
    case 't1-cryo-ice':
      return `Harvest ${target} units of Water, Methane, or Ammonia Ice.`;
    case 't1-gas-scoop':
      return `Scoop ${target} units of Hydrogen or Helium from Gas Giants, Nebulae, or Coronas.`;
    case 't1-survey-unvisited':
      return `Explore and chart ${target} previously unvisited sectors.`;
    case 't1-scan-bodies':
      return `Scan ${target} uncharted celestial bodies or asteroid belts with your Sensor Pulse.`;
    case 't1-salvage-any':
      return `Complete salvage recovery on ${target} drifting ${target === 1 ? 'derelict or probe' : 'derelicts or probes'}.`;
    case 't1-titanium-nickel':
      return `Extract ${target} units of Titanium or Nickel Ore for station stocks.`;
    case 't2-volcanic-uranium':
      return `Extract ${target} units of Uranium Ore from a Volcanic World.`;
    case 't2-precious-metals':
      return `Extract ${target} units of Gold or Platinum Ore across the frontier.`;
    case 't2-hazardous-salvage':
      return `Salvage ${target} Unstable Core or Armed Scuttle derelicts.`;
    case 't2-nebula-survey':
      return `Survey ${target} unvisited Nebula sectors.`;
    case 't2-bio-leviathan':
      return `Sample ${target} units of Leviathan Spores from a Void Leviathan.`;
    case 't2-bio-manta':
      return `Sample ${target} units of Solar Manta Scales from Corona Mantas.`;
    case 't2-bio-swarmer':
      return `Harvest ${target} units of Hive Resin from Asteroid Swarmer nests.`;
    case 't3-aether-jelly-void':
      return `Sample ${target} units of Aether Gel from an Aether Jelly in a Galactic Void.`;
    case 't3-exotic-survey':
      return `Survey ${target} unvisited Neutron Star, White Dwarf, or Black Hole sectors.`;
    case 't3-exotic-skim':
      return `Skim ${target} units of Quantum Crystal or Void Matter from Exotic Remnants.`;
    case 't3-signal-caches':
      return `Recover ${target} encrypted Signal Caches across deep space.`;
    case 't3-hazardous-sweep':
      return `Salvage ${target} Unstable Core or Armed Scuttle derelicts.`;
    default:
      return tpl.description;
  }
}

function advanceMatchingContracts(
  activeContracts: readonly SurveyContract[],
  eventCounter: number,
  worldTime: number,
  matcher: (contract: SurveyContract) => number,
): {
  nextActiveContracts: SurveyContract[];
  nextEventCounter: number;
  completedEvent: ContractEvent | null;
  anyChanged: boolean;
} {
  if (activeContracts.length === 0) {
    return {
      nextActiveContracts: activeContracts as SurveyContract[],
      nextEventCounter: eventCounter,
      completedEvent: null,
      anyChanged: false,
    };
  }

  let anyChanged = false;
  let nextEventCounter = eventCounter;
  let completedEvent: ContractEvent | null = null;

  const nextActiveContracts = activeContracts.map((contract) => {
    if (contract.status !== 'ACTIVE') return contract;
    const delta = matcher(contract);
    if (delta <= 0) return contract;

    anyChanged = true;
    const nextProgress = Math.min(contract.target, contract.progress + delta);
    const reachedTarget = nextProgress >= contract.target;
    if (reachedTarget) {
      nextEventCounter += 1;
      completedEvent = {
        id: nextEventCounter,
        kind: 'COMPLETED',
        contractId: contract.id,
        title: contract.title,
      };
    }

    return {
      ...contract,
      progress: nextProgress,
      status: reachedTarget ? ('COMPLETED' as const) : ('ACTIVE' as const),
      ...(reachedTarget ? { completedAt: worldTime } : {}),
    };
  });

  return {
    nextActiveContracts: anyChanged
      ? nextActiveContracts
      : (activeContracts as SurveyContract[]),
    nextEventCounter,
    completedEvent,
    anyChanged,
  };
}

export function advanceContractsOnHarvest(
  activeContracts: readonly SurveyContract[],
  harvestEvent: MiningHarvestEvent,
  eventCounter: number,
  worldTime: number,
) {
  const ctx = harvestEvent.context;
  const itemId = harvestEvent.itemId as ResourceId;
  const qty = Math.max(0, Math.floor(harvestEvent.quantity));

  return advanceMatchingContracts(
    activeContracts,
    eventCounter,
    worldTime,
    (contract) => {
      const obj = contract.objective;
      if (obj.kind === 'HARVEST_RESOURCE') {
        if (!obj.resourceIds.includes(itemId)) return 0;
        if (
          obj.requiredPlanetCategory &&
          ctx?.planetCategory !== obj.requiredPlanetCategory
        ) {
          return 0;
        }
        if (obj.requireAsteroidBelt && ctx?.sourceKind !== 'ASTEROID_BELT') {
          return 0;
        }
        return qty;
      }

      if (obj.kind === 'SCOOP_RESOURCE') {
        if (!obj.resourceIds.includes(itemId)) return 0;
        if (obj.requireExoticSkim && ctx?.scoopMode !== 'EXOTIC_SKIM') {
          return 0;
        }
        if (
          !obj.requireExoticSkim &&
          ctx?.scoopMode !== 'GAS_SCOOP' &&
          ctx?.scoopMode !== 'EXOTIC_SKIM' &&
          ctx?.scoopMode !== 'COMET_SCOOP'
        ) {
          return 0;
        }
        return qty;
      }

      if (obj.kind === 'SAMPLE_BIO') {
        if (itemId !== obj.resourceId) return 0;
        if (obj.requireDeepVoid && ctx?.regionKind !== 'GALACTIC_VOID') {
          return 0;
        }
        return qty;
      }

      return 0;
    },
  );
}

export function advanceContractsOnSalvage(
  activeContracts: readonly SurveyContract[],
  salvageEvent: SalvageCompletionEvent,
  eventCounter: number,
  worldTime: number,
) {
  const isHazardous = salvageEvent.hazardKind !== 'INTACT';
  return advanceMatchingContracts(
    activeContracts,
    eventCounter,
    worldTime,
    (contract) => {
      const obj = contract.objective;
      if (obj.kind !== 'SALVAGE_POI') return 0;
      if (obj.poiKind !== 'ANY' && obj.poiKind !== salvageEvent.poiKind) {
        return 0;
      }
      if (obj.requireHazardous && !isHazardous) {
        return 0;
      }
      return 1;
    },
  );
}

export function advanceContractsOnSectorVisit(
  activeContracts: readonly SurveyContract[],
  enteredSector: SectorData,
  newlyDiscovered: boolean,
  eventCounter: number,
  worldTime: number,
) {
  if (!newlyDiscovered) {
    return {
      nextActiveContracts: activeContracts as SurveyContract[],
      nextEventCounter: eventCounter,
      completedEvent: null,
      anyChanged: false,
    };
  }

  return advanceMatchingContracts(
    activeContracts,
    eventCounter,
    worldTime,
    (contract) => {
      const obj = contract.objective;
      if (obj.kind !== 'SURVEY_SECTORS') return 0;
      switch (obj.sectorFilter) {
        case 'ANY_UNVISITED':
          return 1;
        case 'NEBULA':
          return enteredSector.nebula.isNebula ? 1 : 0;
        case 'EXOTIC_REMNANT':
          return enteredSector.kind === 'EXOTIC_SYSTEM' ||
            enteredSector.stars.some((s) => s.objectKind !== 'MAIN_SEQUENCE')
            ? 1
            : 0;
        case 'DEEP_SPACE':
          return enteredSector.kind === 'DEEP_SPACE' ? 1 : 0;
      }
    },
  );
}

export function advanceContractsOnScan(
  activeContracts: readonly SurveyContract[],
  targetKind: ScanTargetKind,
  isFirstScan: boolean,
  eventCounter: number,
  worldTime: number,
) {
  if (!isFirstScan) {
    return {
      nextActiveContracts: activeContracts as SurveyContract[],
      nextEventCounter: eventCounter,
      completedEvent: null,
      anyChanged: false,
    };
  }

  return advanceMatchingContracts(
    activeContracts,
    eventCounter,
    worldTime,
    (contract) => {
      const obj = contract.objective;
      if (obj.kind !== 'SCAN_TARGETS') return 0;
      if (obj.targetFilter === 'ANY') return 1;
      if (obj.targetFilter === 'PLANET' && targetKind === 'PLANET') return 1;
      if (obj.targetFilter === 'PHENOMENON' && targetKind === 'PHENOMENON') {
        return 1;
      }
      if (obj.targetFilter === 'BIO' && targetKind === 'BIO') return 1;
      return 0;
    },
  );
}

// ================= COMMAND BRIDGE CONTRACT ACTIONS =================

export function acceptSurveyContract(
  state: UniverseState,
  contractId: string,
): { nextState: UniverseState; accepted: boolean; contract: SurveyContract | null } {
  if (!state.ship.isDocked) {
    return { nextState: state, accepted: false, contract: null };
  }
  const mods = getStationModifiers(state);
  if (state.activeContracts.length >= mods.maxActiveContracts) {
    return { nextState: state, accepted: false, contract: null };
  }
  const offer = state.offeredContracts.find((c) => c.id === contractId);
  if (!offer) {
    return { nextState: state, accepted: false, contract: null };
  }

  const hasPinned = state.activeContracts.some((c) => c.pinned);
  const acceptedContract: SurveyContract = {
    ...offer,
    status: 'ACTIVE',
    progress: 0,
    acceptedAt: state.worldTime,
    pinned: !hasPinned,
  };

  return {
    nextState: {
      ...state,
      offeredContracts: state.offeredContracts.filter((c) => c.id !== contractId),
      activeContracts: [...state.activeContracts, acceptedContract],
    },
    accepted: true,
    contract: acceptedContract,
  };
}

export function abandonSurveyContract(
  state: UniverseState,
  contractId: string,
): { nextState: UniverseState; abandoned: boolean; title: string } {
  const existing = state.activeContracts.find((c) => c.id === contractId);
  if (!existing) {
    return { nextState: state, abandoned: false, title: '' };
  }
  const remaining = state.activeContracts.filter((c) => c.id !== contractId);
  if (existing.pinned && remaining.length > 0 && !remaining.some((c) => c.pinned)) {
    remaining[0] = { ...remaining[0], pinned: true };
  }
  return {
    nextState: {
      ...state,
      activeContracts: remaining,
    },
    abandoned: true,
    title: existing.title,
  };
}

export function togglePinSurveyContract(
  state: UniverseState,
  contractId: string,
): UniverseState {
  const target = state.activeContracts.find((c) => c.id === contractId);
  if (!target) return state;
  const nextPinned = !target.pinned;
  return {
    ...state,
    activeContracts: state.activeContracts.map((c) => ({
      ...c,
      pinned: c.id === contractId ? nextPinned : false,
    })),
  };
}

export function claimSurveyContract(
  state: UniverseState,
  contractId: string,
): {
  nextState: UniverseState;
  claimed: boolean;
  creditsAwarded: number;
  title: string;
} {
  if (!state.ship.isDocked) {
    return { nextState: state, claimed: false, creditsAwarded: 0, title: '' };
  }
  const target = state.activeContracts.find(
    (c) => c.id === contractId && c.status === 'COMPLETED',
  );
  if (!target) {
    return { nextState: state, claimed: false, creditsAwarded: 0, title: '' };
  }

  const mods = getStationModifiers(state);
  const creditsAwarded = getEffectiveContractRewardCredits(
    target,
    state.logbook,
    mods.contractPayoutMultiplier,
  );
  const nextCompletedCount = state.completedContractsCount + 1;
  const nextActive = state.activeContracts.filter((c) => c.id !== contractId);
  if (target.pinned && nextActive.length > 0 && !nextActive.some((c) => c.pinned)) {
    nextActive[0] = { ...nextActive[0], pinned: true };
  }
  const nextRevision = state.contractBoardRevision + 1;
  const nextOffered = generateContractBoard({
    globalSeed: state.globalSeed,
    revision: nextRevision,
    completedContractsCount: nextCompletedCount,
    logbook: state.logbook,
    activeContracts: nextActive,
    boardSize: mods.contractBoardSize,
  });
  const nextEventCounter = state.eventCounter + 1;
  const contractSkill: CommanderSkillId =
    target.category === 'MINING' || target.category === 'SCOOPING'
      ? 'MINING'
      : target.category === 'SALVAGE'
        ? 'SALVAGE'
        : 'EXPLORATION';
  const contractXp = 25 + target.tier * 20;
  const xpProg = awardProgressionXp({
    progression: state.progression,
    skillId: contractSkill,
    amount: contractXp,
    eventCounter: nextEventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  const nextState = recordTreasuryTransaction(
    {
      ...state,
      progression: xpProg.progression,
      lastLevelUpEvent: xpProg.lastLevelUpEvent,
      credits: Math.max(0, Math.floor(state.credits)) + creditsAwarded,
      activeContracts: nextActive,
      offeredContracts: nextOffered,
      completedContractsCount: nextCompletedCount,
      contractBoardRevision: nextRevision,
      eventCounter: xpProg.eventCounter,
      lastContractEvent: {
        id: nextEventCounter,
        kind: 'CLAIMED',
        contractId: target.id,
        title: target.title,
        creditsAwarded,
      },
    },
    {
      category: 'MISSION_REWARD',
      amount: creditsAwarded,
      description: `Contract payout: ${target.title}`,
    },
  );

  return {
    nextState,
    claimed: true,
    creditsAwarded,
    title: target.title,
  };
}

export function refreshContractBoard(state: UniverseState): UniverseState {
  if (!state.ship.isDocked) return state;
  const mods = getStationModifiers(state);
  const nextRevision = state.contractBoardRevision + 1;
  const nextOffered = generateContractBoard({
    globalSeed: state.globalSeed,
    revision: nextRevision,
    completedContractsCount: state.completedContractsCount,
    logbook: state.logbook,
    activeContracts: state.activeContracts,
    boardSize: mods.contractBoardSize,
  });
  return {
    ...state,
    contractBoardRevision: nextRevision,
    offeredContracts: nextOffered,
  };
}

export function getPinnedOrFirstActiveContract(
  activeContracts: readonly SurveyContract[],
): SurveyContract | null {
  if (activeContracts.length === 0) return null;
  const completed = activeContracts.find((c) => c.status === 'COMPLETED');
  if (completed) return completed;
  return activeContracts.find((c) => c.pinned) ?? activeContracts[0];
}

// ================= PERSISTENCE SANITIZERS =================

const VALID_CATEGORIES = new Set<ContractCategory>([
  'MINING',
  'SCOOPING',
  'BIO_SAMPLING',
  'SALVAGE',
  'SURVEY',
]);

const VALID_SURVEY_FILTERS = new Set<SurveySectorFilter>([
  'ANY_UNVISITED',
  'NEBULA',
  'EXOTIC_REMNANT',
  'DEEP_SPACE',
]);

const VALID_PLANET_CATEGORIES = new Set<PlanetCategory>([
  'MAGMA_OCEAN',
  'VOLCANIC',
  'SCORCHED',
  'ASH',
  'SHATTERED',
  'CARBON',
  'TOXIC',
  'ARID',
  'ALKALI',
  'SAVANNA',
  'EYEBALL',
  'TERRAN',
  'ARCHIPELAGO',
  'VERDANT',
  'BOG',
  'BIOLUMINESCENT',
  'OCEANIC',
  'TUNDRA',
  'GLACIAL',
  'HYDROCARBON',
  'HOT_JUPITER',
  'GAS_GIANT',
  'STORM_GIANT',
  'HAZE_GIANT',
  'PALE_GIANT',
  'ICE_GIANT',
  'RINGED_DWARF',
  'CRYSTALLINE',
  'FROZEN',
]);

const VALID_SPECIES = new Set<BioSpeciesKind>([
  'VOID_LEVIATHAN',
  'CORONA_MANTA',
  'ASTEROID_SWARMER',
  'AETHER_JELLY',
]);

const VALID_SALVAGE_KINDS = new Set<SalvagePoiKind | 'ANY'>([
  'ANY',
  'SURVEY_PROBE',
  'DERELICT_WRECK',
  'SIGNAL_CACHE',
]);

export function sanitizeCredits(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(999_999_999, Math.floor(raw)));
}

function sanitizeObjective(raw: unknown): ContractObjective | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const rec = raw as Record<string, unknown>;
  switch (rec.kind) {
    case 'HARVEST_RESOURCE': {
      if (!Array.isArray(rec.resourceIds) || rec.resourceIds.length === 0) {
        return null;
      }
      const ids = rec.resourceIds.filter(
        (id): id is ResourceId => typeof id === 'string' && id.length > 0,
      );
      if (ids.length === 0) return null;
      const reqPlanet =
        typeof rec.requiredPlanetCategory === 'string' &&
        VALID_PLANET_CATEGORIES.has(rec.requiredPlanetCategory as PlanetCategory)
          ? (rec.requiredPlanetCategory as PlanetCategory)
          : undefined;
      return {
        kind: 'HARVEST_RESOURCE',
        resourceIds: ids,
        ...(reqPlanet ? { requiredPlanetCategory: reqPlanet } : {}),
        ...(rec.requireAsteroidBelt ? { requireAsteroidBelt: true } : {}),
      };
    }
    case 'SCOOP_RESOURCE': {
      if (!Array.isArray(rec.resourceIds) || rec.resourceIds.length === 0) {
        return null;
      }
      const ids = rec.resourceIds.filter(
        (id): id is ResourceId => typeof id === 'string' && id.length > 0,
      );
      if (ids.length === 0) return null;
      return {
        kind: 'SCOOP_RESOURCE',
        resourceIds: ids,
        ...(rec.requireExoticSkim ? { requireExoticSkim: true } : {}),
      };
    }
    case 'SAMPLE_BIO': {
      if (
        typeof rec.species !== 'string' ||
        !VALID_SPECIES.has(rec.species as BioSpeciesKind) ||
        typeof rec.resourceId !== 'string' ||
        !rec.resourceId
      ) {
        return null;
      }
      return {
        kind: 'SAMPLE_BIO',
        species: rec.species as BioSpeciesKind,
        resourceId: rec.resourceId as ResourceId,
        ...(rec.requireDeepVoid ? { requireDeepVoid: true } : {}),
      };
    }
    case 'SALVAGE_POI': {
      const poiKind =
        typeof rec.poiKind === 'string' &&
        VALID_SALVAGE_KINDS.has(rec.poiKind as SalvagePoiKind | 'ANY')
          ? (rec.poiKind as SalvagePoiKind | 'ANY')
          : 'ANY';
      return {
        kind: 'SALVAGE_POI',
        poiKind,
        ...(rec.requireHazardous ? { requireHazardous: true } : {}),
      };
    }
    case 'SURVEY_SECTORS': {
      if (
        typeof rec.sectorFilter !== 'string' ||
        !VALID_SURVEY_FILTERS.has(rec.sectorFilter as SurveySectorFilter)
      ) {
        return null;
      }
      return {
        kind: 'SURVEY_SECTORS',
        sectorFilter: rec.sectorFilter as SurveySectorFilter,
      };
    }
    case 'SCAN_TARGETS': {
      const tf =
        rec.targetFilter === 'PLANET' ||
        rec.targetFilter === 'PHENOMENON' ||
        rec.targetFilter === 'BIO'
          ? rec.targetFilter
          : 'ANY';
      return {
        kind: 'SCAN_TARGETS',
        targetFilter: tf,
      };
    }
    default:
      return null;
  }
}

export function sanitizeSurveyContracts(
  raw: unknown,
  mode: 'OFFERED' | 'ACTIVE',
): SurveyContract[] {
  if (!Array.isArray(raw)) return [];
  const limit = mode === 'ACTIVE' ? MAX_ACTIVE_CONTRACTS : CONTRACT_BOARD_SIZE;
  const out: SurveyContract[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 80) : '';
    if (!id || seen.has(id)) continue;

    const objective = sanitizeObjective(rec.objective);
    if (!objective) continue;

    const tier: ContractTier =
      rec.tier === 3 ? 3 : rec.tier === 2 ? 2 : 1;
    const category: ContractCategory =
      typeof rec.category === 'string' &&
      VALID_CATEGORIES.has(rec.category as ContractCategory)
        ? (rec.category as ContractCategory)
        : 'SURVEY';
    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title.trim().slice(0, 64)
        : 'Frontier Survey Contract';
    const description =
      typeof rec.description === 'string' && rec.description.trim()
        ? rec.description.trim().slice(0, 180)
        : title;
    const fieldHint =
      typeof rec.fieldHint === 'string' ? rec.fieldHint.trim().slice(0, 160) : '';
    const target =
      typeof rec.target === 'number' && Number.isFinite(rec.target)
        ? Math.max(1, Math.min(500, Math.floor(rec.target)))
        : 1;
    const rawProgress =
      typeof rec.progress === 'number' && Number.isFinite(rec.progress)
        ? Math.max(0, Math.min(target, Math.floor(rec.progress)))
        : 0;
    const baseRewardCredits =
      typeof rec.baseRewardCredits === 'number' &&
      Number.isFinite(rec.baseRewardCredits)
        ? Math.max(50, Math.min(100_000, Math.floor(rec.baseRewardCredits)))
        : 300;

    const status =
      mode === 'OFFERED'
        ? 'OFFERED'
        : rawProgress >= target || rec.status === 'COMPLETED'
          ? 'COMPLETED'
          : 'ACTIVE';

    seen.add(id);
    out.push({
      id,
      tier,
      category,
      title,
      description,
      fieldHint,
      objective,
      progress: status === 'COMPLETED' ? target : rawProgress,
      target,
      baseRewardCredits,
      status,
      ...(typeof rec.acceptedAt === 'number' && Number.isFinite(rec.acceptedAt)
        ? { acceptedAt: Math.max(0, rec.acceptedAt) }
        : {}),
      ...(typeof rec.completedAt === 'number' && Number.isFinite(rec.completedAt)
        ? { completedAt: Math.max(0, rec.completedAt) }
        : {}),
      ...(rec.pinned === true ? { pinned: true } : {}),
    });

    if (out.length >= limit) break;
  }

  return out;
}
