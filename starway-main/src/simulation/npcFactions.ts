import {
  CargoSlotStack,
  FreeTraderStockItem,
  FreeTraderTradeResult,
  GalaxyConfig,
  HexDirection,
  NpcEnclaveContract,
  NpcFaction,
  NpcFactionCoord,
  NpcFactionPersonality,
  NpcSectorRole,
  NpcStandingTier,
  SectorData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getHexNeighborInDirection, hexDistance } from './hexMath';
import {
  getNpcEnclaveTopologySpec,
  resolveNpcEnclaveCount,
  resolveNpcEnclaveTopology,
} from './galaxyConfig';
import { getItemBaseTradeValue } from './freeTraders';
import {
  addItemToShipHold,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
} from './inventory';
import {
  getPlanetPosition,
  getSectorSystemCenter,
  START_GRID_X,
  START_GRID_Y,
} from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { getActiveOwnedShip } from './ships';
import { generateSector, sampleGalacticFields } from './worldGen';
import {
  getNpcCapitalFactionAt,
  getNpcOutpostPosition,
  NPC_OUTPOST_HAIL_RANGE,
} from './npcOutpostMath';

export {
  getNpcCapitalFactionAt,
  getNpcOutpostPosition,
  NPC_OUTPOST_HAIL_RANGE,
};

export const NPC_CORE_RADIUS = 50;
export const NPC_HOME_BUFFER_RADIUS = 5;
export const NPC_NEAR_NEIGHBOR_MIN_RING = 7;
export const NPC_NEAR_NEIGHBOR_MAX_RING = 13;
export const NPC_SAMPLE_STRIDE = 3;
export const NPC_TOP_CANDIDATES_LIMIT = 30;
export const NPC_MACRO_REGION_SIZE = 64;
export const NPC_OUTPOST_RADIUS = 44;
export const NPC_RELAY_RADIUS = 26;
export const NPC_BEACON_RADIUS = 18;
export const NPC_HAIL_COOLDOWN_SECONDS = 25;

const ALL_HEX_DIRS: readonly HexDirection[] = ['N', 'NE', 'SE', 'S', 'SW', 'NW'];

const STELLARIS_ROOTS = [
  'Vaelor',
  'Oryn',
  'Keth',
  'Syra',
  'Tahr',
  'Velari',
  'Caelis',
  'Noryn',
  'Drakon',
  'Solen',
  'Xylar',
  'Corvus',
  'Thule',
  'Zephira',
  'Icaris',
  'Halcyon',
  'Riven',
  'Talos',
  'Nyxar',
  'Pelor',
  'Aurelia',
  'Khoris',
  'Myra',
  'Sable',
] as const;

const STELLARIS_NAME_TEMPLATES: readonly ((root: string) => string)[] = [
  (r) => `Sovereignty of ${r}`,
  (r) => `${r} Concordat`,
  (r) => `Commonwealth of ${r}`,
  (r) => `${r} Directorate`,
  (r) => `Free Mandate of ${r}`,
  (r) => `${r} Assembly`,
  (r) => `United ${r} Compact`,
  (r) => `Principality of ${r}`,
  (r) => `${r} League`,
  (r) => `Star Coalition of ${r}`,
  (r) => `${r} Enclave`,
  (r) => `Dominion of ${r}`,
];

const OUTPOST_SUFFIXES = [
  'Bastion',
  'Anchorage',
  'Citadel',
  'Relay',
  'Spire',
  'Station',
  'Watch',
  'Hold',
] as const;

const ENCLAVE_DESIGNATIONS = [
  'Independent Polity',
  'Autonomous Enclave',
  'Frontier Compact',
  'Sovereign Protectorate',
  'Outer-Rim Mandate',
  'Free Star Assembly',
] as const;

export interface NpcPersonalitySpec {
  id: NpcFactionPersonality;
  label: string;
  shortTag: string;
  summary: string;
  supplyPool: readonly string[];
  supplyCount: number;
  buyMarkupRange: readonly [number, number];
  wantedItemIds: readonly string[];
  baseSellMultiplier: number;
  wantedSellMultiplier: number;
  greetings: readonly string[];
  borderHailSubtitle: (empireName: string, role: NpcSectorRole) => string;
}

export const NPC_PERSONALITY_ORDER: readonly NpcFactionPersonality[] = [
  'MINING_SYNDICATE',
  'RESEARCH_CONCLAVE',
  'MERCHANT_LEAGUE',
  'MILITANT_WARDEN',
];

export const NPC_PERSONALITY_SPECS: Readonly<
  Record<NpcFactionPersonality, NpcPersonalitySpec>
> = {
  MINING_SYNDICATE: {
    id: 'MINING_SYNDICATE',
    label: 'Mining Syndicate',
    shortTag: 'Syndicate',
    summary:
      'Heavy belt extractors trading raw ores & alloys; pays top rates for avionics and coolant.',
    supplyPool: [
      'titanium_ore',
      'iron_ore',
      'copper_ore',
      'structural_plating',
      'reinforced_alloy',
      'conduit_coil',
    ],
    supplyCount: 4,
    buyMarkupRange: [1.08, 1.2],
    wantedItemIds: ['avionics_core', 'cryo_coolant', 'flux_cell', 'conduit_coil'],
    baseSellMultiplier: 0.9,
    wantedSellMultiplier: 1.25,
    greetings: [
      'Transponder [{shortCode}] logged, Cmdr. {commanderName}. Keep your lasers off our seams and our smelters will buy your tech.',
      'Welcome to the foundry docks, {empireName}. Belt claims are strictly syndicate-only, {commanderCallsign}, but our exchange is open.',
    ],
    borderHailSubtitle: (empireName, role) =>
      role === 'CAPITAL'
        ? `${empireName} cleared for foundry docking. Belt claims strictly enforced.`
        : `Syndicate extraction quota active. Unauthorized mining beams prohibited.`,
  },
  RESEARCH_CONCLAVE: {
    id: 'RESEARCH_CONCLAVE',
    label: 'Research Conclave',
    shortTag: 'Conclave',
    summary:
      'Scientific enclave supplying precision cores; pays premium rates for volatiles and rare ores.',
    supplyPool: [
      'avionics_core',
      'flux_cell',
      'cryo_coolant',
      'conduit_coil',
      'water_ice',
      'helium',
    ],
    supplyCount: 4,
    buyMarkupRange: [1.1, 1.24],
    wantedItemIds: [
      'helium',
      'water_ice',
      'platinum_ore',
      'cobalt_ore',
      'verdant_spores',
    ],
    baseSellMultiplier: 0.9,
    wantedSellMultiplier: 1.25,
    greetings: [
      'Subspace handshake verified, Cmdr. {commanderName}. Our telemetry arrays are active—refrain from disturbing local bodies.',
      'Greetings, {empireName}. We welcome rare volatiles and survey specimens at our orbital labs, {commanderCallsign}.',
    ],
    borderHailSubtitle: (empireName, role) =>
      role === 'CAPITAL'
        ? `${empireName} telemetry logged. Research bay open; local bodies protected.`
        : `Conclave observation zone. Automated extraction restrictions active.`,
  },
  MERCHANT_LEAGUE: {
    id: 'MERCHANT_LEAGUE',
    label: 'Merchant League',
    shortTag: 'Merchants',
    summary:
      'Cosmopolitan trade hub with wider stock, sharper prices, and higher payouts on refined cargo.',
    supplyPool: [
      'structural_plating',
      'conduit_coil',
      'cryo_coolant',
      'reinforced_alloy',
      'avionics_core',
      'flux_cell',
      'titanium_ore',
      'water_ice',
      'helium',
    ],
    supplyCount: 5,
    buyMarkupRange: [1.05, 1.16],
    wantedItemIds: [
      'structural_plating',
      'reinforced_alloy',
      'conduit_coil',
      'avionics_core',
    ],
    baseSellMultiplier: 0.95,
    wantedSellMultiplier: 1.25,
    greetings: [
      'Docking vector cleared for Cmdr. {commanderName} ("{commanderCallsign}"). Best exchange rates in this arm—welcome, {empireName}!',
      'Transponder [{shortCode}] recognized! Our trade floor is open for {empireName}—just keep extraction beams stowed in our lanes.',
    ],
    borderHailSubtitle: (empireName, role) =>
      role === 'CAPITAL'
        ? `Welcome ${empireName}! Free-port trade floor open; local mining restricted.`
        : `Merchant League trade corridor. Extraction restricted; capital exchange open.`,
  },
  MILITANT_WARDEN: {
    id: 'MILITANT_WARDEN',
    label: 'Militant Warden',
    shortTag: 'Wardens',
    summary:
      'Heavily patrolled sovereign reach trading armor & power cells; pays premiums for raw metals and fuel.',
    supplyPool: [
      'reinforced_alloy',
      'structural_plating',
      'flux_cell',
      'cryo_coolant',
      'conduit_coil',
    ],
    supplyCount: 4,
    buyMarkupRange: [1.12, 1.26],
    wantedItemIds: ['titanium_ore', 'iron_ore', 'helium', 'cobalt_ore'],
    baseSellMultiplier: 0.88,
    wantedSellMultiplier: 1.25,
    greetings: [
      'Identify confirmed, [{shortCode}]. Weapons cold and mining beams offline inside our perimeter, Cmdr. {commanderName}.',
      'You are entering Warden jurisdiction, {empireName}. Maintain passive posture, {commanderCallsign}, and our repair bays remain open.',
    ],
    borderHailSubtitle: (empireName, role) =>
      role === 'CAPITAL'
        ? `${empireName} transponder cleared. Patrols active; strict extraction ban.`
        : `Warden security perimeter. Patrols on station; mining strictly prohibited.`,
  },
};

export function isValidNpcPersonality(
  value: unknown,
): value is NpcFactionPersonality {
  return (
    value === 'MINING_SYNDICATE' ||
    value === 'RESEARCH_CONCLAVE' ||
    value === 'MERCHANT_LEAGUE' ||
    value === 'MILITANT_WARDEN'
  );
}

export function getNpcPersonalitySpec(
  personality?: NpcFactionPersonality,
): NpcPersonalitySpec {
  return (
    (personality ? NPC_PERSONALITY_SPECS[personality] : undefined) ??
    NPC_PERSONALITY_SPECS.MERCHANT_LEAGUE
  );
}

export function isNpcOutpostWantedItem(
  faction: Pick<NpcFaction, 'personality'>,
  itemId: string,
): boolean {
  const spec = getNpcPersonalitySpec(faction.personality);
  return spec.wantedItemIds.includes(itemId);
}

export const NPC_STANDING_MIN = -100;
export const NPC_STANDING_MAX = 100;

export interface NpcStandingTierSpec {
  tier: NpcStandingTier;
  label: string;
  minStanding: number;
  colorHex: string;
  repairMultiplier: number;
  buyPriceMultiplier: number;
  sellPriceMultiplier: number;
  allowDockingServices: boolean;
  allowMiningPermit: boolean;
  perkSummary: string;
}

export const NPC_STANDING_TIER_SPECS: Readonly<
  Record<NpcStandingTier, NpcStandingTierSpec>
> = {
  HOSTILE: {
    tier: 'HOSTILE',
    label: 'Hostile',
    minStanding: -100,
    colorHex: '#F43F5E',
    repairMultiplier: 1.5,
    buyPriceMultiplier: 1.5,
    sellPriceMultiplier: 0.5,
    allowDockingServices: false,
    allowMiningPermit: false,
    perkSummary: 'Docking services & trade revoked',
  },
  NEUTRAL: {
    tier: 'NEUTRAL',
    label: 'Neutral',
    minStanding: -25,
    colorHex: '#94A3B8',
    repairMultiplier: 1.0,
    buyPriceMultiplier: 1.0,
    sellPriceMultiplier: 1.0,
    allowDockingServices: true,
    allowMiningPermit: false,
    perkSummary: 'Standard rates · Mining restricted',
  },
  FRIENDLY: {
    tier: 'FRIENDLY',
    label: 'Friendly',
    minStanding: 25,
    colorHex: '#38BDF8',
    repairMultiplier: 0.85,
    buyPriceMultiplier: 0.92,
    sellPriceMultiplier: 1.08,
    allowDockingServices: true,
    allowMiningPermit: false,
    perkSummary: '-15% Repairs · -8% Supplies · +8% Cargo Sale',
  },
  ALLIED: {
    tier: 'ALLIED',
    label: 'Allied',
    minStanding: 60,
    colorHex: '#34D399',
    repairMultiplier: 0.7,
    buyPriceMultiplier: 0.85,
    sellPriceMultiplier: 1.15,
    allowDockingServices: true,
    allowMiningPermit: true,
    perkSummary: '-30% Repairs · -15% Supplies · +15% Sale · Mining Permit',
  },
};

export function clampNpcStanding(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(
    NPC_STANDING_MIN,
    Math.min(NPC_STANDING_MAX, Math.round(value)),
  );
}

export function getNpcStandingTier(standing: number): NpcStandingTier {
  const s = clampNpcStanding(standing);
  if (s < -25) return 'HOSTILE';
  if (s < 25) return 'NEUTRAL';
  if (s < 60) return 'FRIENDLY';
  return 'ALLIED';
}

export function getNpcStandingTierSpec(standing: number): NpcStandingTierSpec {
  return NPC_STANDING_TIER_SPECS[getNpcStandingTier(standing)];
}

export function adjustNpcFactionStanding(
  factions: readonly NpcFaction[] | undefined,
  factionId: string,
  delta: number,
): NpcFaction[] {
  if (!factions || factions.length === 0 || delta === 0) {
    return (factions ?? []) as NpcFaction[];
  }
  return factions.map((f) =>
    f.id === factionId
      ? { ...f, standing: clampNpcStanding((f.standing ?? 0) + delta) }
      : f,
  );
}

export function canPlayerMineInNpcSector(
  faction: Pick<NpcFaction, 'standing'>,
): boolean {
  return getNpcStandingTierSpec(faction.standing ?? 0).allowMiningPermit;
}

export function getNpcOutpostBuyPrice(
  faction: Pick<NpcFaction, 'standing'>,
  baseUnitPrice: number,
): number {
  const tierSpec = getNpcStandingTierSpec(faction.standing ?? 0);
  return Math.max(5, Math.round(baseUnitPrice * tierSpec.buyPriceMultiplier));
}

export function getNpcOutpostSellPrice(
  faction: Pick<NpcFaction, 'personality' | 'standing'>,
  itemId: string,
): { unitPrice: number; isWanted: boolean } {
  const spec = getNpcPersonalitySpec(faction.personality);
  const tierSpec = getNpcStandingTierSpec(faction.standing ?? 0);
  const isWanted = spec.wantedItemIds.includes(itemId);
  const mult =
    (isWanted ? spec.wantedSellMultiplier : spec.baseSellMultiplier) *
    tierSpec.sellPriceMultiplier;
  const unitPrice = Math.max(10, Math.round(getItemBaseTradeValue(itemId) * mult));
  return { unitPrice, isWanted };
}

const FACTION_PALETTES = [
  { colorHex: '#A855F7', colorRgb: '168, 85, 247', liveryId: 'CARTOGRAPHER_INDIGO' as const }, // Violet
  { colorHex: '#F43F5E', colorRgb: '244, 63, 94', liveryId: 'CRIMSON_CORSAIR' as const }, // Rose
  { colorHex: '#06B6D4', colorRgb: '6, 182, 212', liveryId: 'POLAR_SURVEY' as const }, // Cyan
  { colorHex: '#F97316', colorRgb: '249, 115, 22', liveryId: 'SOLAR_VANGUARD' as const }, // Orange
  { colorHex: '#EC4899', colorRgb: '236, 72, 153', liveryId: 'BIOLUME_DRIFT' as const }, // Magenta
  { colorHex: '#84CC16', colorRgb: '132, 204, 22', liveryId: 'VIRIDIAN_RECON' as const }, // Lime
  { colorHex: '#14B8A6', colorRgb: '20, 184, 166', liveryId: 'POLAR_SURVEY' as const }, // Teal
  { colorHex: '#EAB308', colorRgb: '234, 179, 8', liveryId: 'SOLAR_VANGUARD' as const }, // Gold
] as const;

function buildOutpostSupplies(
  globalSeed: string,
  factionId: string,
  personality: NpcFactionPersonality,
): FreeTraderStockItem[] {
  const spec = getNpcPersonalitySpec(personality);
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::NPC_SUPPLIES::${factionId}`),
  );
  const chosen = new Set<string>();
  const supplies: FreeTraderStockItem[] = [];

  // Every NPC enclave outpost reliably stocks Cruise Fuel Cells for travelers
  chosen.add('cruise_fuel_cell');
  supplies.push({
    itemId: 'cruise_fuel_cell',
    quantity: rng.int(4, 9),
    unitPrice: Math.round(
      getItemBaseTradeValue('cruise_fuel_cell') *
        rng.range(spec.buyMarkupRange[0], spec.buyMarkupRange[1]),
    ),
  });

  for (
    let attempt = 0;
    attempt < 24 && supplies.length < spec.supplyCount;
    attempt++
  ) {
    const itemId = rng.pick(spec.supplyPool);
    if (chosen.has(itemId)) continue;
    chosen.add(itemId);
    const base = getItemBaseTradeValue(itemId);
    supplies.push({
      itemId,
      quantity: rng.int(4, 9),
      unitPrice: Math.round(
        base * rng.range(spec.buyMarkupRange[0], spec.buyMarkupRange[1]),
      ),
    });
  }
  return supplies;
}

function scoreCapitalCandidateFields(
  globalSeed: string,
  q: number,
  r: number,
  galaxyConfig: GalaxyConfig,
): number {
  const fields = sampleGalacticFields(globalSeed, q, r, galaxyConfig);
  const regionBonus =
    fields.regionKind === 'STAR_CLUSTER'
      ? 3.0
      : fields.regionKind === 'GALACTIC_ARM'
        ? 1.6
        : -1.5;
  const jitter =
    ((hashStringToSeed(`${globalSeed}::CAP_JITTER::${q},${r}`) >>> 0) /
      0xffffffff) *
    0.45;
  return (
    regionBonus +
    fields.spiralRidge * 2.2 +
    fields.density * 1.4 +
    fields.detailDensity * 0.5 +
    jitter
  );
}

function evaluateExpansionCost(
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
  capQ: number,
  capR: number,
  q: number,
  r: number,
): number {
  const fields = sampleGalacticFields(globalSeed, q, r, galaxyConfig);
  let baseCost: number;
  if (fields.regionKind === 'STAR_CLUSTER') {
    baseCost = 0.55 - fields.spiralRidge * 0.25;
  } else if (fields.regionKind === 'GALACTIC_ARM') {
    baseCost = 1.0 - fields.spiralRidge * 0.35;
  } else {
    baseCost = 4.2 - fields.density * 0.8;
  }
  const distPenalty = hexDistance(capQ, capR, q, r) * 0.12;
  const jitter =
    ((hashStringToSeed(`${globalSeed}::EXP_JITTER::${capQ},${capR}::${q},${r}`) >>>
      0) /
      0xffffffff) *
    0.25;
  return Math.max(0.1, baseCost + distPenalty + jitter);
}

function expandFilamentTerritory(
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
  capQ: number,
  capR: number,
  targetSize: number,
  claimedSet: Set<string>,
): NpcFactionCoord[] {
  const claimedCoords: NpcFactionCoord[] = [
    { q: capQ, r: capR, role: 'CAPITAL' },
  ];
  claimedSet.add(`${capQ},${capR}`);

  if (targetSize <= 1) {
    return claimedCoords;
  }

  const frontier: Array<{ q: number; r: number; cost: number }> = [];
  const inFrontier = new Set<string>();

  const pushNeighbors = (q: number, r: number) => {
    for (const dir of ALL_HEX_DIRS) {
      const n = getHexNeighborInDirection(q, r, dir);
      const nKey = `${n.q},${n.r}`;
      if (claimedSet.has(nKey) || inFrontier.has(nKey)) continue;
      if (hexDistance(START_GRID_X, START_GRID_Y, n.q, n.r) <= NPC_HOME_BUFFER_RADIUS) {
        continue;
      }
      inFrontier.add(nKey);
      frontier.push({
        q: n.q,
        r: n.r,
        cost: evaluateExpansionCost(
          globalSeed,
          galaxyConfig,
          capQ,
          capR,
          n.q,
          n.r,
        ),
      });
    }
  };

  pushNeighbors(capQ, capR);

  while (claimedCoords.length < targetSize && frontier.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < frontier.length; i++) {
      if (frontier[i].cost < frontier[bestIdx].cost) {
        bestIdx = i;
      }
    }
    const [next] = frontier.splice(bestIdx, 1);
    const key = `${next.q},${next.r}`;
    if (claimedSet.has(key)) continue;
    claimedSet.add(key);
    claimedCoords.push({ q: next.q, r: next.r, role: 'BORDER' });
    pushNeighbors(next.q, next.r);
  }

  return claimedCoords;
}

function buildNpcFactionRecord(params: {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  rng: SeededRng;
  id: string;
  root: string;
  paletteIndex: number;
  capQ: number;
  capR: number;
  chosenSector: SectorData;
  claimedCoords: NpcFactionCoord[];
}): NpcFaction {
  const {
    globalSeed,
    rng,
    id,
    root,
    paletteIndex,
    capQ,
    capR,
    chosenSector,
    claimedCoords,
  } = params;
  const template = rng.pick(STELLARIS_NAME_TEMPLATES);
  const name = template(root);
  const shortCode = root.slice(0, 3).toUpperCase();
  const palette = FACTION_PALETTES[paletteIndex % FACTION_PALETTES.length];

  const hostPlanetIndex = chosenSector.planets.length > 0 ? 0 : null;
  const hostPlanet =
    hostPlanetIndex !== null ? chosenSector.planets[hostPlanetIndex] : null;
  const outpostAngle = rng.range(0, Math.PI * 2);
  const systemCenter = getSectorSystemCenter(chosenSector);

  const outpost = {
    stationName: `${root} ${rng.pick(OUTPOST_SUFFIXES)}`,
    planetIndex: hostPlanetIndex,
    anchorX: hostPlanet ? 0 : systemCenter.x + Math.cos(outpostAngle) * 1400,
    anchorY: hostPlanet ? 0 : systemCenter.y + Math.sin(outpostAngle) * 1400,
    orbitRadius: hostPlanet ? hostPlanet.radius + 175 : 0,
    orbitSpeed: hostPlanet ? 0.14 : 0,
    initialAngle: outpostAngle,
    dockingRingRadius: 210,
    stationRadius: NPC_OUTPOST_RADIUS,
  };

  const personality =
    NPC_PERSONALITY_ORDER[
      (paletteIndex + rng.int(0, NPC_PERSONALITY_ORDER.length - 1)) %
        NPC_PERSONALITY_ORDER.length
    ];
  const personalitySpec = getNpcPersonalitySpec(personality);

  return {
    id,
    name,
    shortCode,
    designation: rng.pick(ENCLAVE_DESIGNATIONS),
    personality,
    standing: 0,
    greeting: rng.pick(personalitySpec.greetings),
    colorHex: palette.colorHex,
    colorRgb: palette.colorRgb,
    liveryId: palette.liveryId,
    capitalQ: capQ,
    capitalR: capR,
    claimedCoords,
    outpost,
    supplies: buildOutpostSupplies(globalSeed, id, personality),
    contracts: buildNpcEnclaveContracts(globalSeed, id, personality, 0),
    contractsCompletedCount: 0,
  };
}

const CONTRACT_TITLE_PREFIXES: readonly string[] = [
  'Priority Requisition',
  'Envoy Supply Order',
  'Reserve Transfer',
  'Frontier Manifest',
];

export function buildNpcEnclaveContracts(
  globalSeed: string,
  factionId: string,
  personality: NpcFactionPersonality,
  revision = 0,
): NpcEnclaveContract[] {
  const spec = getNpcPersonalitySpec(personality);
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::NPC_CONTRACTS::${factionId}::${revision}`),
  );
  const pool = Array.from(new Set([...spec.wantedItemIds, ...spec.supplyPool]));
  const chosen = new Set<string>();
  const contracts: NpcEnclaveContract[] = [];

  for (let i = 0; i < 16 && contracts.length < 2; i++) {
    const itemId = rng.pick(pool);
    if (chosen.has(itemId)) continue;
    chosen.add(itemId);
    const qty = rng.int(2, 5);
    const baseVal = getItemBaseTradeValue(itemId);
    const rewardCredits = Math.max(
      120,
      Math.round(baseVal * qty * rng.range(1.35, 1.55)),
    );
    const rewardStanding = spec.wantedItemIds.includes(itemId)
      ? rng.int(12, 18)
      : rng.int(8, 12);
    const label = itemId.replace(/_/g, ' ');
    contracts.push({
      id: `enc-c-${factionId}-${revision}-${contracts.length + 1}`,
      title: `${rng.pick(CONTRACT_TITLE_PREFIXES)}: ${label}`,
      itemId,
      quantity: qty,
      rewardCredits,
      rewardStanding,
    });
  }
  return contracts;
}

function seedEnclavesFromCandidates(params: {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  rng: SeededRng;
  rawCandidates: Array<{ q: number; r: number; fieldScore: number }>;
  targetCount: number;
  topLimit: number;
  minSeparation: number;
  targetHexRange: readonly [number, number];
  existingCapitals: NpcFactionCoord[];
  claimedSet: Set<string>;
  usedRoots: Set<string>;
  idPrefix: string;
  paletteOffset: number;
}): NpcFaction[] {
  const {
    globalSeed,
    galaxyConfig,
    rng,
    rawCandidates,
    targetCount,
    topLimit,
    minSeparation,
    targetHexRange,
    existingCapitals,
    claimedSet,
    usedRoots,
    idPrefix,
    paletteOffset,
  } = params;

  if (targetCount <= 0 || rawCandidates.length === 0) return [];

  rawCandidates.sort((a, b) => b.fieldScore - a.fieldScore);
  const topSlice = rawCandidates.slice(0, topLimit);

  // Materialize full sector details only for top candidates to verify planets/belts
  const verified = topSlice.map((cand) => {
    const sector = generateSector(globalSeed, cand.q, cand.r, galaxyConfig);
    const planetBonus =
      sector.planets.length > 0 ? 2.0 + Math.min(1.0, sector.planets.length * 0.2) : -1.2;
    const beltBonus = sector.asteroidBelts.length > 0 ? 0.45 : 0;
    return {
      q: cand.q,
      r: cand.r,
      sector,
      totalScore: cand.fieldScore + planetBonus + beltBonus,
    };
  });
  verified.sort((a, b) => b.totalScore - a.totalScore);

  const selected: Array<{ q: number; r: number; sector: SectorData }> = [];
  const allCapitals = [...existingCapitals];

  for (const sepFactor of [1.0, 0.65, 0.0]) {
    const effectiveSep = Math.floor(minSeparation * sepFactor);
    for (const cand of verified) {
      if (selected.length >= targetCount) break;
      const key = `${cand.q},${cand.r}`;
      if (claimedSet.has(key)) continue;
      if (
        selected.some((s) => s.q === cand.q && s.r === cand.r)
      ) {
        continue;
      }
      if (
        effectiveSep > 0 &&
        allCapitals.some((c) => hexDistance(c.q, c.r, cand.q, cand.r) < effectiveSep)
      ) {
        continue;
      }
      selected.push(cand);
      allCapitals.push({ q: cand.q, r: cand.r, role: 'CAPITAL' });
    }
    if (selected.length >= targetCount) break;
  }

  const factions: NpcFaction[] = [];
  for (let i = 0; i < selected.length; i++) {
    const { q: capQ, r: capR, sector: chosenSector } = selected[i];
    if (claimedSet.has(`${capQ},${capR}`)) continue;

    let root: string = STELLARIS_ROOTS[(paletteOffset + i) % STELLARIS_ROOTS.length];
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = rng.pick(STELLARIS_ROOTS);
      if (!usedRoots.has(candidate)) {
        root = candidate;
        break;
      }
    }
    usedRoots.add(root);

    const shortCode = root.slice(0, 3).toUpperCase();
    const id = `${idPrefix}-${i + 1}-${shortCode.toLowerCase()}`;
    const targetClusterSize = rng.int(targetHexRange[0], targetHexRange[1]);
    const claimedCoords = expandFilamentTerritory(
      globalSeed,
      galaxyConfig,
      capQ,
      capR,
      targetClusterSize,
      claimedSet,
    );

    factions.push(
      buildNpcFactionRecord({
        globalSeed,
        galaxyConfig,
        rng,
        id,
        root,
        paletteIndex: paletteOffset + i,
        capQ,
        capR,
        chosenSector,
        claimedCoords,
      }),
    );
  }

  return factions;
}

/**
 * Deterministically generates procedurally named independent enclaves across the
 * core galactic region (radius 50 hexes around home, excluding a 5-hex neutral buffer)
 * using coarse-stride galactic-field sampling and weighted best-first filament growth.
 */
export function createInitialNpcFactions(
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
): NpcFaction[] {
  const targetCount = resolveNpcEnclaveCount(galaxyConfig);
  if (targetCount <= 0) {
    return [];
  }
  const topoSpec = getNpcEnclaveTopologySpec(
    resolveNpcEnclaveTopology(galaxyConfig),
  );

  const rng = new SeededRng(hashStringToSeed(`${globalSeed}::NPC_FACTIONS_V2`));
  const claimedSet = new Set<string>();
  const usedRoots = new Set<string>();
  const existingCapitals: NpcFactionCoord[] = [];

  // 1. Guarantee one near-neighbor enclave within 7–13 hexes of home so early exploration finds a polity
  const nearCandidates: Array<{ q: number; r: number; fieldScore: number }> = [];
  for (
    let dq = -NPC_NEAR_NEIGHBOR_MAX_RING;
    dq <= NPC_NEAR_NEIGHBOR_MAX_RING;
    dq += 2
  ) {
    for (
      let dr = -NPC_NEAR_NEIGHBOR_MAX_RING;
      dr <= NPC_NEAR_NEIGHBOR_MAX_RING;
      dr += 2
    ) {
      const q = START_GRID_X + dq;
      const r = START_GRID_Y + dr;
      const dist = hexDistance(START_GRID_X, START_GRID_Y, q, r);
      if (
        dist < NPC_NEAR_NEIGHBOR_MIN_RING ||
        dist > NPC_NEAR_NEIGHBOR_MAX_RING
      ) {
        continue;
      }
      nearCandidates.push({
        q,
        r,
        fieldScore: scoreCapitalCandidateFields(globalSeed, q, r, galaxyConfig),
      });
    }
  }

  const nearFactions = seedEnclavesFromCandidates({
    globalSeed,
    galaxyConfig,
    rng,
    rawCandidates: nearCandidates,
    targetCount: 1,
    topLimit: 12,
    minSeparation: topoSpec.minCapitalSeparation,
    targetHexRange: topoSpec.targetHexRange,
    existingCapitals,
    claimedSet,
    usedRoots,
    idPrefix: 'npc-neighbor',
    paletteOffset: 0,
  });

  for (const f of nearFactions) {
    existingCapitals.push({ q: f.capitalQ, r: f.capitalR, role: 'CAPITAL' });
  }

  // 2. Seed remaining enclaves across the wide 50-hex core
  const remainingCount = Math.max(0, targetCount - nearFactions.length);
  let coreFactions: NpcFaction[] = [];
  if (remainingCount > 0) {
    const rawCandidates: Array<{ q: number; r: number; fieldScore: number }> =
      [];

    for (
      let dq = -NPC_CORE_RADIUS;
      dq <= NPC_CORE_RADIUS;
      dq += NPC_SAMPLE_STRIDE
    ) {
      for (
        let dr = -NPC_CORE_RADIUS;
        dr <= NPC_CORE_RADIUS;
        dr += NPC_SAMPLE_STRIDE
      ) {
        const q = START_GRID_X + dq;
        const r = START_GRID_Y + dr;
        const dist = hexDistance(START_GRID_X, START_GRID_Y, q, r);
        if (dist <= NPC_HOME_BUFFER_RADIUS || dist > NPC_CORE_RADIUS) continue;
        rawCandidates.push({
          q,
          r,
          fieldScore: scoreCapitalCandidateFields(
            globalSeed,
            q,
            r,
            galaxyConfig,
          ),
        });
      }
    }

    coreFactions = seedEnclavesFromCandidates({
      globalSeed,
      galaxyConfig,
      rng,
      rawCandidates,
      targetCount: remainingCount,
      topLimit: NPC_TOP_CANDIDATES_LIMIT,
      minSeparation: topoSpec.minCapitalSeparation,
      targetHexRange: topoSpec.targetHexRange,
      existingCapitals,
      claimedSet,
      usedRoots,
      idPrefix: 'npc-enclave',
      paletteOffset: nearFactions.length,
    });
  }

  return assignNpcSectorRoles([...nearFactions, ...coreFactions]);
}

/**
 * Deterministically assigns CAPITAL / CORE / BORDER roles to every claimed hex across
 * a list of factions. A non-capital hex is BORDER if any of its 6 neighbors is unclaimed
 * or owned by a rival faction, and CORE if surrounded on all 6 sides by the same faction.
 */
export function assignNpcSectorRoles(
  factions: readonly NpcFaction[],
): NpcFaction[] {
  const ownerByKey = new Map<string, string>();
  for (const faction of factions) {
    for (const coord of faction.claimedCoords) {
      ownerByKey.set(`${coord.q},${coord.r}`, faction.id);
    }
  }

  return factions.map((faction) => ({
    ...faction,
    claimedCoords: faction.claimedCoords.map((coord) => {
      let role: NpcSectorRole;
      if (coord.q === faction.capitalQ && coord.r === faction.capitalR) {
        role = 'CAPITAL';
      } else {
        let isBorder = false;
        for (const dir of ALL_HEX_DIRS) {
          const n = getHexNeighborInDirection(coord.q, coord.r, dir);
          if (ownerByKey.get(`${n.q},${n.r}`) !== faction.id) {
            isBorder = true;
            break;
          }
        }
        role = isBorder ? 'BORDER' : 'CORE';
      }
      return { q: coord.q, r: coord.r, role };
    }),
  }));
}

export function isOuterRimCoord(q: number, r: number): boolean {
  return (
    Math.max(Math.abs(q - START_GRID_X), Math.abs(r - START_GRID_Y)) >
    NPC_CORE_RADIUS
  );
}

export function getNpcMacroRegionKey(q: number, r: number): string {
  const rx = Math.floor((q - START_GRID_X) / NPC_MACRO_REGION_SIZE);
  const ry = Math.floor((r - START_GRID_Y) / NPC_MACRO_REGION_SIZE);
  return `${rx},${ry}`;
}

/**
 * Lazily seeds 0–2 distant frontier enclaves when the player enters an uninitialized
 * 64×64 outer-rim macro-region outside the core 50-hex radius.
 */
export function seedOuterMacroRegionNpcFactions(
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
  q: number,
  r: number,
  existingFactions: readonly NpcFaction[],
  initializedMacroRegions: readonly string[],
): { addedFactions: NpcFaction[]; macroRegionKey: string | null } {
  if (resolveNpcEnclaveCount(galaxyConfig) <= 0 || !isOuterRimCoord(q, r)) {
    return { addedFactions: [], macroRegionKey: null };
  }

  const macroKey = getNpcMacroRegionKey(q, r);
  if (initializedMacroRegions.includes(macroKey)) {
    return { addedFactions: [], macroRegionKey: null };
  }

  const [rx, ry] = macroKey.split(',').map(Number);
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::NPC_OUTER_MACRO::${macroKey}`),
  );
  const targetCount = rng.int(0, 2);
  if (targetCount === 0) {
    return { addedFactions: [], macroRegionKey: macroKey };
  }

  const topoSpec = getNpcEnclaveTopologySpec(
    resolveNpcEnclaveTopology(galaxyConfig),
  );
  const minQ = START_GRID_X + rx * NPC_MACRO_REGION_SIZE + 4;
  const maxQ = START_GRID_X + (rx + 1) * NPC_MACRO_REGION_SIZE - 4;
  const minR = START_GRID_Y + ry * NPC_MACRO_REGION_SIZE + 4;
  const maxR = START_GRID_Y + (ry + 1) * NPC_MACRO_REGION_SIZE - 4;
  const outerStride = 4;

  const rawCandidates: Array<{ q: number; r: number; fieldScore: number }> = [];
  for (let cq = minQ; cq <= maxQ; cq += outerStride) {
    for (let cr = minR; cr <= maxR; cr += outerStride) {
      if (!isOuterRimCoord(cq, cr)) continue;
      rawCandidates.push({
        q: cq,
        r: cr,
        fieldScore: scoreCapitalCandidateFields(globalSeed, cq, cr, galaxyConfig),
      });
    }
  }

  const claimedSet = new Set<string>();
  const existingCapitals: NpcFactionCoord[] = [];
  const usedRoots = new Set<string>();
  for (const f of existingFactions) {
    existingCapitals.push({ q: f.capitalQ, r: f.capitalR, role: 'CAPITAL' });
    for (const c of f.claimedCoords) {
      claimedSet.add(`${c.q},${c.r}`);
    }
  }

  const safeRegionTag = `${rx < 0 ? 'm' : 'p'}${Math.abs(rx)}_${ry < 0 ? 'm' : 'p'}${Math.abs(ry)}`;
  const rawAdded = seedEnclavesFromCandidates({
    globalSeed,
    galaxyConfig,
    rng,
    rawCandidates,
    targetCount,
    topLimit: 16,
    minSeparation: topoSpec.minCapitalSeparation,
    targetHexRange: topoSpec.targetHexRange,
    existingCapitals,
    claimedSet,
    usedRoots,
    idPrefix: `npc-rim-${safeRegionTag}`,
    paletteOffset: existingFactions.length,
  });

  const combined = assignNpcSectorRoles([...existingFactions, ...rawAdded]);
  const addedFactions = combined.slice(existingFactions.length);

  return { addedFactions, macroRegionKey: macroKey };
}

export function sanitizeNpcFactions(
  raw: unknown,
  globalSeed: string,
  galaxyConfig: GalaxyConfig,
): NpcFaction[] {
  const expectedCount = resolveNpcEnclaveCount(galaxyConfig);
  if (expectedCount === 0 && Array.isArray(raw) && raw.length === 0) {
    return [];
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    return createInitialNpcFactions(globalSeed, galaxyConfig);
  }
  const valid: NpcFaction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<NpcFaction>;
    if (
      typeof f.id !== 'string' ||
      typeof f.name !== 'string' ||
      typeof f.capitalQ !== 'number' ||
      typeof f.capitalR !== 'number' ||
      !Array.isArray(f.claimedCoords) ||
      !f.outpost
    ) {
      continue;
    }
    const personality: NpcFactionPersonality = isValidNpcPersonality(f.personality)
      ? f.personality
      : NPC_PERSONALITY_ORDER[
          Math.abs(hashStringToSeed(f.id)) % NPC_PERSONALITY_ORDER.length
        ];
    const pSpec = getNpcPersonalitySpec(personality);
    valid.push({
      id: f.id,
      name: f.name,
      shortCode: typeof f.shortCode === 'string' ? f.shortCode : 'ENC',
      designation:
        typeof f.designation === 'string'
          ? f.designation
          : 'Independent Polity',
      personality,
      standing: clampNpcStanding(
        typeof f.standing === 'number' ? f.standing : 0,
      ),
      greeting:
        typeof f.greeting === 'string'
          ? f.greeting
          : pSpec.greetings[0],
      colorHex: typeof f.colorHex === 'string' ? f.colorHex : '#A855F7',
      colorRgb: typeof f.colorRgb === 'string' ? f.colorRgb : '168, 85, 247',
      liveryId:
        typeof f.liveryId === 'string'
          ? f.liveryId
          : 'CARTOGRAPHER_INDIGO',
      capitalQ: Math.round(f.capitalQ),
      capitalR: Math.round(f.capitalR),
      claimedCoords: f.claimedCoords
        .filter(
          (c): c is NpcFactionCoord =>
            Boolean(c) && typeof c.q === 'number' && typeof c.r === 'number',
        )
        .map((c) => ({
          q: Math.round(c.q),
          r: Math.round(c.r),
          role:
            c.role === 'CAPITAL' || c.role === 'CORE' || c.role === 'BORDER'
              ? c.role
              : Math.round(c.q) === Math.round(f.capitalQ!) &&
                  Math.round(c.r) === Math.round(f.capitalR!)
                ? 'CAPITAL'
                : 'BORDER',
        })),
      outpost: {
        stationName:
          typeof f.outpost.stationName === 'string'
            ? f.outpost.stationName
            : `${f.name} Outpost`,
        planetIndex:
          typeof f.outpost.planetIndex === 'number'
            ? f.outpost.planetIndex
            : null,
        anchorX: Number.isFinite(f.outpost.anchorX) ? f.outpost.anchorX : 0,
        anchorY: Number.isFinite(f.outpost.anchorY) ? f.outpost.anchorY : 0,
        orbitRadius: Number.isFinite(f.outpost.orbitRadius)
          ? f.outpost.orbitRadius
          : 220,
        orbitSpeed: Number.isFinite(f.outpost.orbitSpeed)
          ? f.outpost.orbitSpeed
          : 0.14,
        initialAngle: Number.isFinite(f.outpost.initialAngle)
          ? f.outpost.initialAngle
          : 0,
        dockingRingRadius: Number.isFinite(f.outpost.dockingRingRadius)
          ? f.outpost.dockingRingRadius
          : 210,
        stationRadius: Number.isFinite(f.outpost.stationRadius)
          ? f.outpost.stationRadius
          : NPC_OUTPOST_RADIUS,
      },
      supplies: Array.isArray(f.supplies)
        ? f.supplies.filter(
            (s): s is FreeTraderStockItem =>
              Boolean(s) &&
              typeof s.itemId === 'string' &&
              typeof s.quantity === 'number' &&
              s.quantity > 0 &&
              typeof s.unitPrice === 'number' &&
              s.unitPrice > 0,
          )
        : [],
      contracts:
        Array.isArray(f.contracts) && f.contracts.length > 0
          ? f.contracts.filter(
              (c): c is NpcEnclaveContract =>
                Boolean(c) &&
                typeof c.id === 'string' &&
                typeof c.itemId === 'string' &&
                typeof c.quantity === 'number' &&
                c.quantity > 0 &&
                typeof c.rewardCredits === 'number' &&
                typeof c.rewardStanding === 'number',
            )
          : buildNpcEnclaveContracts(
              globalSeed,
              f.id,
              personality,
              typeof f.contractsCompletedCount === 'number'
                ? Math.max(0, Math.round(f.contractsCompletedCount))
                : 0,
            ),
      contractsCompletedCount:
        typeof f.contractsCompletedCount === 'number' &&
        Number.isFinite(f.contractsCompletedCount)
          ? Math.max(0, Math.round(f.contractsCompletedCount))
          : 0,
    });
  }
  return valid.length > 0
    ? assignNpcSectorRoles(valid)
    : createInitialNpcFactions(globalSeed, galaxyConfig);
}

export function getNpcFactionClaimAt(
  factions: readonly NpcFaction[] | undefined,
  q: number,
  r: number,
): NpcFaction | null {
  if (!factions || factions.length === 0) return null;
  for (const faction of factions) {
    if (faction.claimedCoords.some((c) => c.q === q && c.r === r)) {
      return faction;
    }
  }
  return null;
}

export function getNpcSectorRoleAt(
  faction: NpcFaction,
  q: number,
  r: number,
): NpcSectorRole | null {
  if (faction.capitalQ === q && faction.capitalR === r) return 'CAPITAL';
  const entry = faction.claimedCoords.find((c) => c.q === q && c.r === r);
  return entry ? entry.role : null;
}

export function formatNpcSectorRoleLabel(role: NpcSectorRole): string {
  switch (role) {
    case 'CAPITAL':
      return 'Capital System';
    case 'CORE':
      return 'Core Territory';
    case 'BORDER':
      return 'Frontier Border';
  }
}

export interface NpcSecondaryInfrastructure {
  kind: 'RELAY' | 'BEACON';
  name: string;
  radius: number;
  position: Vec2;
  role: Exclude<NpcSectorRole, 'CAPITAL'>;
}

/**
 * Returns the deterministic lightweight orbital fixture for a non-capital NPC sector:
 * - CORE sectors host an automated Orbital Mining Relay (radius 26)
 * - BORDER sectors host a Frontier Claim Beacon (radius 18)
 */
export function getNpcSecondaryInfrastructure(
  faction: NpcFaction,
  sector: SectorData,
  worldTime: number,
): NpcSecondaryInfrastructure | null {
  const role = getNpcSectorRoleAt(faction, sector.gridX, sector.gridY);
  if (!role || role === 'CAPITAL') return null;

  const seed = hashStringToSeed(
    `${sector.seed}::NPC_INFRA::${faction.id}::${role}`,
  );
  const rng = new SeededRng(seed);
  const angle = rng.range(0, Math.PI * 2);
  const center = getSectorSystemCenter(sector);

  if (role === 'CORE') {
    let position: Vec2;
    if (sector.asteroidBelts.length > 0) {
      const belt = sector.asteroidBelts[0];
      const orbitR = (belt.innerRadius + belt.outerRadius) * 0.5;
      const liveAngle = angle + worldTime * 0.02;
      position = {
        x: center.x + Math.cos(liveAngle) * orbitR,
        y: center.y + Math.sin(liveAngle) * orbitR,
      };
    } else if (sector.planets.length > 0) {
      const planet = sector.planets[0];
      const pPos = getPlanetPosition(planet, worldTime);
      const orbitR = planet.radius + 165;
      const liveAngle = angle + worldTime * 0.1;
      position = {
        x: pPos.x + Math.cos(liveAngle) * orbitR,
        y: pPos.y + Math.sin(liveAngle) * orbitR,
      };
    } else {
      position = {
        x: center.x + Math.cos(angle) * 1150,
        y: center.y + Math.sin(angle) * 1150,
      };
    }
    return {
      kind: 'RELAY',
      name: `${faction.shortCode} Mining Relay`,
      radius: NPC_RELAY_RADIUS,
      position,
      role: 'CORE',
    };
  }

  // BORDER: Frontier Claim Beacon positioned near system center or primary planet
  let position: Vec2;
  if (sector.planets.length > 0) {
    const planet = sector.planets[0];
    const pPos = getPlanetPosition(planet, worldTime);
    const orbitR = planet.radius + 150;
    const liveAngle = angle + worldTime * 0.08;
    position = {
      x: pPos.x + Math.cos(liveAngle) * orbitR,
      y: pPos.y + Math.sin(liveAngle) * orbitR,
    };
  } else {
    position = {
      x: center.x + Math.cos(angle) * 900,
      y: center.y + Math.sin(angle) * 900,
    };
  }

  return {
    kind: 'BEACON',
    name: `${faction.shortCode} Claim Beacon`,
    radius: NPC_BEACON_RADIUS,
    position,
    role: 'BORDER',
  };
}

export function formatNpcBorderHailMessage(
  faction: NpcFaction,
  role: NpcSectorRole,
  empireName: string,
): { title: string; subtitle: string } {
  const roleLabel = formatNpcSectorRoleLabel(role);
  const spec = getNpcPersonalitySpec(faction.personality);
  const tier = getNpcStandingTier(faction.standing ?? 0);
  const title = `[${faction.shortCode}] ${faction.name} — ${roleLabel}`;
  const subtitle =
    tier === 'HOSTILE'
      ? `Hostile vessel ${empireName} detected — docking clearance revoked.`
      : tier === 'ALLIED'
        ? `Allied vessel ${empireName} recognized — mining permit & priority docks active.`
        : spec.borderHailSubtitle(empireName, role);
  return { title, subtitle };
}

export function isSectorClaimedByNpc(
  factions: readonly NpcFaction[] | undefined,
  q: number,
  r: number,
): boolean {
  return getNpcFactionClaimAt(factions, q, r) !== null;
}

export function getNearestHailableNpcOutpost(
  state: Pick<
    UniverseState,
    'npcFactions' | 'currentGridX' | 'currentGridY' | 'sectors' | 'worldTime' | 'ship'
  >,
): { faction: NpcFaction; distance: number } | null {
  if (state.ship.isDocked || state.ship.isDestroyed) return null;
  const faction = getNpcCapitalFactionAt(
    state.npcFactions,
    state.currentGridX,
    state.currentGridY,
  );
  if (!faction) return null;
  const sector = state.sectors[`${state.currentGridX},${state.currentGridY}`];
  if (!sector) return null;
  const pos = getNpcOutpostPosition(faction, sector, state.worldTime);
  const distance = Math.hypot(pos.x - state.ship.x, pos.y - state.ship.y);
  if (distance <= NPC_OUTPOST_HAIL_RANGE) {
    return { faction, distance };
  }
  return null;
}

export function getNpcOutpostRepairQuote(
  hull: number,
  maxHull: number,
  standing = 0,
): { missingHull: number; creditCost: number } {
  const missingHull = Math.max(0, Math.ceil(maxHull - hull));
  if (missingHull <= 0) return { missingHull: 0, creditCost: 0 };
  const tierSpec = getNpcStandingTierSpec(standing);
  return {
    missingHull,
    creditCost: Math.max(
      20,
      Math.ceil(missingHull * 1.25 * tierSpec.repairMultiplier),
    ),
  };
}

export function repairShipAtNpcOutpost(
  state: UniverseState,
  factionId: string,
): { nextState: UniverseState; repaired: boolean; cost: number } {
  const faction = (state.npcFactions ?? []).find((f) => f.id === factionId);
  if (
    !faction ||
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return { nextState: state, repaired: false, cost: 0 };
  }
  const tierSpec = getNpcStandingTierSpec(faction.standing ?? 0);
  if (!tierSpec.allowDockingServices) {
    return { nextState: state, repaired: false, cost: 0 };
  }
  const { missingHull, creditCost } = getNpcOutpostRepairQuote(
    state.ship.hull,
    state.ship.maxHull,
    faction.standing ?? 0,
  );
  if (missingHull <= 0 || state.credits < creditCost) {
    return { nextState: state, repaired: false, cost: creditCost };
  }
  return {
    nextState: {
      ...state,
      credits: state.credits - creditCost,
      ship: {
        ...state.ship,
        hull: state.ship.maxHull,
        shield: state.ship.maxShield,
      },
    },
    repaired: true,
    cost: creditCost,
  };
}

export function buyFromNpcOutpost(
  state: UniverseState,
  factionId: string,
  itemId: string,
  quantity = 1,
): { nextState: UniverseState; result: FreeTraderTradeResult } {
  const qty = Math.max(1, Math.floor(quantity));
  const idx = (state.npcFactions ?? []).findIndex((f) => f.id === factionId);
  if (idx < 0) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'TRADER_NOT_FOUND',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const faction = state.npcFactions[idx];
  if (
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  if (!getNpcStandingTierSpec(faction.standing ?? 0).allowDockingServices) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const stock = faction.supplies.find((s) => s.itemId === itemId);
  if (!stock || stock.quantity < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_STOCK',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const effectiveUnitPrice = getNpcOutpostBuyPrice(faction, stock.unitPrice);
  const totalCost = effectiveUnitPrice * qty;
  if (state.credits < totalCost) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'INSUFFICIENT_CREDITS',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const cargoSlots = getShipCargoCapacity(activeShip);
  if (getShipFreeCapacityForItem(activeShip.cargo, cargoSlots, itemId) < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'CARGO_FULL',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const { nextCargo, added } = addItemToShipHold(
    activeShip.cargo,
    cargoSlots,
    itemId,
    qty,
  );
  if (added < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'CARGO_FULL',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const nextSupplies = faction.supplies
    .map((s) =>
      s.itemId === itemId ? { ...s, quantity: s.quantity - qty } : s,
    )
    .filter((s) => s.quantity > 0);
  const standingGain = Math.min(3, qty);

  return {
    nextState: {
      ...state,
      credits: state.credits - totalCost,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
      npcFactions: state.npcFactions.map((f, i) =>
        i === idx
          ? {
              ...f,
              supplies: nextSupplies,
              standing: clampNpcStanding((f.standing ?? 0) + standingGain),
            }
          : f,
      ),
    },
    result: {
      success: true,
      creditsDelta: -totalCost,
      itemId,
      quantity: qty,
    },
  };
}

export function sellToNpcOutpost(
  state: UniverseState,
  factionId: string,
  itemId: string,
  quantity = 1,
): { nextState: UniverseState; result: FreeTraderTradeResult } {
  const qty = Math.max(1, Math.floor(quantity));
  const idx = (state.npcFactions ?? []).findIndex((f) => f.id === factionId);
  const faction = idx >= 0 ? state.npcFactions[idx] : undefined;
  if (
    !faction ||
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  if (!getNpcStandingTierSpec(faction.standing ?? 0).allowDockingServices) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const owned = activeShip.cargo.reduce(
    (sum, s) => (s.itemId === itemId ? sum + s.quantity : sum),
    0,
  );
  if (owned < qty) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'INSUFFICIENT_CARGO',
        creditsDelta: 0,
        itemId,
        quantity: 0,
      },
    };
  }
  let remaining = qty;
  const nextCargo: CargoSlotStack[] = [];
  for (const slot of activeShip.cargo) {
    if (slot.itemId === itemId && remaining > 0) {
      const take = Math.min(slot.quantity, remaining);
      remaining -= take;
      const left = slot.quantity - take;
      if (left > 0) nextCargo.push({ ...slot, quantity: left });
    } else {
      nextCargo.push(slot);
    }
  }
  const { unitPrice, isWanted } = getNpcOutpostSellPrice(faction, itemId);
  const payout = unitPrice * qty;
  const standingGain = Math.min(4, isWanted ? Math.max(2, qty) : Math.max(1, Math.ceil(qty / 2)));

  return {
    nextState: {
      ...state,
      credits: state.credits + payout,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
      npcFactions: state.npcFactions.map((f, i) =>
        i === idx
          ? {
              ...f,
              standing: clampNpcStanding((f.standing ?? 0) + standingGain),
            }
          : f,
      ),
    },
    result: {
      success: true,
      creditsDelta: payout,
      itemId,
      quantity: qty,
    },
  };
}

export interface FulfillNpcContractResult {
  success: boolean;
  reason?: 'OUT_OF_RANGE' | 'HOSTILE' | 'NOT_FOUND' | 'INSUFFICIENT_CARGO';
  creditsDelta: number;
  standingDelta: number;
  contractTitle?: string;
}

export function fulfillNpcEnclaveContract(
  state: UniverseState,
  factionId: string,
  contractId: string,
): { nextState: UniverseState; result: FulfillNpcContractResult } {
  const idx = (state.npcFactions ?? []).findIndex((f) => f.id === factionId);
  const faction = idx >= 0 ? state.npcFactions[idx] : undefined;
  if (
    !faction ||
    faction.capitalQ !== state.currentGridX ||
    faction.capitalR !== state.currentGridY
  ) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'OUT_OF_RANGE',
        creditsDelta: 0,
        standingDelta: 0,
      },
    };
  }
  if (!getNpcStandingTierSpec(faction.standing ?? 0).allowDockingServices) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'HOSTILE',
        creditsDelta: 0,
        standingDelta: 0,
      },
    };
  }
  const contracts = faction.contracts ?? [];
  const contract = contracts.find((c) => c.id === contractId);
  if (!contract) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'NOT_FOUND',
        creditsDelta: 0,
        standingDelta: 0,
      },
    };
  }
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const owned = activeShip.cargo.reduce(
    (sum, s) => (s.itemId === contract.itemId ? sum + s.quantity : sum),
    0,
  );
  if (owned < contract.quantity) {
    return {
      nextState: state,
      result: {
        success: false,
        reason: 'INSUFFICIENT_CARGO',
        creditsDelta: 0,
        standingDelta: 0,
      },
    };
  }

  let remaining = contract.quantity;
  const nextCargo: CargoSlotStack[] = [];
  for (const slot of activeShip.cargo) {
    if (slot.itemId === contract.itemId && remaining > 0) {
      const take = Math.min(slot.quantity, remaining);
      remaining -= take;
      const left = slot.quantity - take;
      if (left > 0) nextCargo.push({ ...slot, quantity: left });
    } else {
      nextCargo.push(slot);
    }
  }

  const nextCompletedCount = (faction.contractsCompletedCount ?? 0) + 1;
  const filteredContracts = contracts.filter((c) => c.id !== contractId);
  const nextContracts =
    filteredContracts.length > 0
      ? filteredContracts
      : buildNpcEnclaveContracts(
          state.globalSeed,
          faction.id,
          faction.personality,
          nextCompletedCount,
        );

  return {
    nextState: {
      ...state,
      credits: state.credits + contract.rewardCredits,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
      npcFactions: state.npcFactions.map((f, i) =>
        i === idx
          ? {
              ...f,
              standing: clampNpcStanding(
                (f.standing ?? 0) + contract.rewardStanding,
              ),
              contracts: nextContracts,
              contractsCompletedCount: nextCompletedCount,
            }
          : f,
      ),
    },
    result: {
      success: true,
      creditsDelta: contract.rewardCredits,
      standingDelta: contract.rewardStanding,
      contractTitle: contract.title,
    },
  };
}
