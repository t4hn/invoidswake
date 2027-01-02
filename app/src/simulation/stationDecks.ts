import { recordTreasuryTransaction } from './treasury';
import {
  DiscoveryState,
  ObservatoryEnclaveContact,
  ObservatoryFaintBearing,
  ObservatoryState,
  ObservatorySweepFinding,
  ObservatorySweepResult,
  PowerGridTargetId,
  SalvageLead,
  SectorData,
  StationBuildCompletedEvent,
  StationBuildCostItem,
  StationBuildJob,
  StationColorPalette,
  StationDeckLevel,
  StationDeckLevelId,
  StationDeckState,
  StationPowerAllocation,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import { axialToHexPlane, hexDistance } from './hexMath';
import {
  findNearbySalvageLeadTarget,
  MAX_STORED_SALVAGE_LEADS,
  MAX_UNRESOLVED_SALVAGE_LEADS,
} from './leads';
import { sectorKey } from './orbitalMath';
import { hashStringToSeed, SeededRng } from './prng';
import { awardProgressionXp } from './progression';
import { pruneSectorCache } from './sectorCache';
import {
  deductStationResources,
  getAvailableStationItemCount,
} from './refinery';
import { DEFAULT_STATION_DECK_ORDER, isValidStationDeckLevelId } from './stationLayout';
import {
  createInitialStationDecks,
  createInitialStationPowerAllocation,
  getPowerBudgetForLevel,
  getStationDeckLevel,
  getStationModifiers,
  isStationDeckUnlocked,
  MAX_POWER_PIPS_PER_TARGET,
  MAX_STATION_DECK_LEVEL,
  POWER_GRID_TARGET_IDS,
  sanitizeStationPowerAllocation,
  StationModifiers,
} from './stationModifiers';
import {
  formatPhenomenonKindName,
  generateSector,
} from './worldGen';

export {
  createInitialStationDecks,
  createInitialStationPowerAllocation,
  getPowerBudgetForLevel,
  getStationDeckLevel,
  getStationModifiers,
  isStationDeckUnlocked,
  MAX_POWER_PIPS_PER_TARGET,
  MAX_STATION_DECK_LEVEL,
  POWER_GRID_TARGET_IDS,
  sanitizeStationPowerAllocation,
};
export type { StationModifiers };

export const MAX_CONCURRENT_STATION_BUILD_JOBS = 2;

export type StationDeckCategory =
  | 'CORE'
  | 'INDUSTRIAL'
  | 'SCIENCE'
  | 'OPERATIONS';

export interface StationDeckTierSpec {
  level: 1 | 2 | 3;
  label: 'Mk I' | 'Mk II' | 'Mk III';
  credits: number;
  materials: readonly StationBuildCostItem[];
  buildDurationSeconds: number;
  effectSummary: string;
}

export interface StationDeckDefinition {
  id: StationDeckLevelId;
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
  category: StationDeckCategory;
  startsUnlocked: boolean;
  lockedTop?: boolean;
  prerequisiteDecks?: readonly StationDeckLevelId[];
  tiers: readonly [
    StationDeckTierSpec,
    StationDeckTierSpec,
    StationDeckTierSpec,
  ];
}

export const STATION_DECK_CATALOG: Readonly<
  Record<StationDeckLevelId, StationDeckDefinition>
> = {
  BRIDGE: {
    id: 'BRIDGE',
    name: 'Command Bridge',
    shortName: 'Bridge',
    subtitle: 'Survey Contracts, Credits & Distress Signals',
    description:
      'Accept tiered frontier survey contracts for Credits and plot multi-hop routes to decoded derelict distress signals.',
    category: 'CORE',
    startsUnlocked: true,
    lockedTop: true,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 0,
        materials: [],
        buildDurationSeconds: 0,
        effectSummary: '4 offered contracts · 3 active slots · Base payouts',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 950,
        materials: [
          { itemId: 'structural_plating', quantity: 4 },
          { itemId: 'conduit_coil', quantity: 3 },
          { itemId: 'damaged_avionics', quantity: 2 },
        ],
        buildDurationSeconds: 180,
        effectSummary: '5 offered contracts · +15% Credit payouts',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 2400,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 5 },
          { itemId: 'avionics_core', quantity: 4 },
          { itemId: 'encrypted_black_box', quantity: 1 },
        ],
        buildDurationSeconds: 330,
        effectSummary: '6 offered · 4 active contracts · +30% Credit payouts',
      },
    ],
  },
  STORAGE: {
    id: 'STORAGE',
    name: 'Storage Bays',
    shortName: 'Storage',
    subtitle: 'Ship Cargo Hold ↔ Station Warehouse',
    description:
      'Offload harvested ores and specimens into unlimited station vaults or load refined components and supplies aboard.',
    category: 'CORE',
    startsUnlocked: true,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 0,
        materials: [],
        buildDurationSeconds: 0,
        effectSummary: 'Unlimited station warehouse storage',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 750,
        materials: [
          { itemId: 'structural_plating', quantity: 5 },
          { itemId: 'hull_scrap', quantity: 4 },
        ],
        buildDurationSeconds: 150,
        effectSummary: 'Automated Logistics Racks · +1 Cargo Slot on all fleet ships',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 1950,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'cryo_coolant', quantity: 4 },
          { itemId: 'fused_power_core', quantity: 1 },
        ],
        buildDurationSeconds: 270,
        effectSummary: 'High-Density Compression · +2 Cargo Slots on all fleet ships',
      },
    ],
  },
  TREASURY: {
    id: 'TREASURY',
    name: 'Treasury Deck',
    shortName: 'Treasury',
    subtitle: 'Credit Vault, Daily Interest & Ledger',
    description:
      'Manage your galactic credit reserves, earn daily compound interest on vault deposits, audit your transaction ledger, and access the upcoming Markets terminal.',
    category: 'CORE',
    startsUnlocked: true,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 0,
        materials: [],
        buildDurationSeconds: 0,
        effectSummary: '2.0% daily vault interest · Full transaction ledger',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 950,
        materials: [
          { itemId: 'structural_plating', quantity: 6 },
          { itemId: 'conduit_coil', quantity: 4 },
        ],
        buildDurationSeconds: 120,
        effectSummary: '3.5% daily vault interest · Enhanced reserve yield',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 2400,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'quantum_matrix', quantity: 2 },
        ],
        buildDurationSeconds: 240,
        effectSummary: '5.0% daily vault interest · Maximum reserve yield',
      },
    ],
  },
  REPAIR_UPGRADE: {
    id: 'REPAIR_UPGRADE',
    name: 'Repair & Upgrade Bay',
    shortName: 'Repair / Mod',
    subtitle: 'Hull Restoration & Subsystem Outfitting',
    description:
      'Patch structural damage with ores and install Mk I–III hull, shield, thruster, cargo, sensor, and mining upgrades.',
    category: 'CORE',
    startsUnlocked: true,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 0,
        materials: [],
        buildDurationSeconds: 0,
        effectSummary: 'Standard ore hull repairs & ship subsystem outfitting',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 800,
        materials: [
          { itemId: 'structural_plating', quantity: 4 },
          { itemId: 'conduit_coil', quantity: 4 },
        ],
        buildDurationSeconds: 180,
        effectSummary:
          '-20% repair ore cost · Passive docked hull regen (2/s) · Attracts Tier I civilian traffic',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 2100,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'flux_cell', quantity: 3 },
          { itemId: 'hull_scrap', quantity: 4 },
        ],
        buildDurationSeconds: 300,
        effectSummary:
          '-40% repair ore cost · Rapid docked hull regen (5/s) · Expanded Tier I–III civilian traffic',
      },
    ],
  },
  REFINERY: {
    id: 'REFINERY',
    name: 'Refinery & Processing',
    shortName: 'Refinery',
    subtitle: 'Ore Smelting & Exotic Synthesis',
    description:
      'Feed raw ores, ices, gases, exotics, and xenobiology specimens into industrial smelters to produce upgrade components.',
    category: 'INDUSTRIAL',
    startsUnlocked: false,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 450,
        materials: [
          { itemId: 'iron_ore', quantity: 12 },
          { itemId: 'copper_ore', quantity: 8 },
        ],
        buildDurationSeconds: 120,
        effectSummary: 'Unlocks industrial ore smelting & salvage reprocessing',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 1200,
        materials: [
          { itemId: 'structural_plating', quantity: 6 },
          { itemId: 'conduit_coil', quantity: 4 },
          { itemId: 'cryo_coolant', quantity: 3 },
        ],
        buildDurationSeconds: 240,
        effectSummary: '+25% smelting speed · 10% chance for bonus refined output',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 2800,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'flux_cell', quantity: 4 },
          { itemId: 'fused_power_core', quantity: 2 },
        ],
        buildDurationSeconds: 360,
        effectSummary: '+55% smelting speed · 20% chance for bonus refined output',
      },
    ],
  },
  OBSERVATORY: {
    id: 'OBSERVATORY',
    name: 'Subspace Observatory',
    shortName: 'Observatory',
    subtitle: 'Deep-Space Array & Enclave Transponder Telemetry',
    description:
      'Run active subspace sweeps to triangulate distant Rival Enclave capitals onto your Star Chart, chart surrounding unexplored hexes, and decode salvage leads.',
    category: 'SCIENCE',
    startsUnlocked: false,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 650,
        materials: [
          { itemId: 'copper_ore', quantity: 10 },
          { itemId: 'water_ice', quantity: 8 },
          { itemId: 'damaged_avionics', quantity: 1 },
        ],
        buildDurationSeconds: 150,
        effectSummary: '20-hex enclave transponder lock · 2-hex local chart · 45s cooldown',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 1550,
        materials: [
          { itemId: 'conduit_coil', quantity: 5 },
          { itemId: 'cryo_coolant', quantity: 4 },
          { itemId: 'avionics_core', quantity: 2 },
        ],
        buildDurationSeconds: 270,
        effectSummary: '36-hex enclave lock (up to 2/sweep) · 3-hex chart · 30s cooldown',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 3200,
        materials: [
          { itemId: 'avionics_core', quantity: 5 },
          { itemId: 'quantum_matrix', quantity: 2 },
          { itemId: 'encrypted_black_box', quantity: 1 },
        ],
        buildDurationSeconds: 390,
        effectSummary: '55-hex full-territory enclave lock · 4-hex chart · Guaranteed lead',
      },
    ],
  },
  HYDROPONICS: {
    id: 'HYDROPONICS',
    name: 'Hydroponics Biodome',
    shortName: 'Hydroponics',
    subtitle: 'Orbital Cultivation & Rare Specimen Growth',
    description:
      'Cultivate frontier flora from Water Ice, Verdant Spores, and mineral nutrients. Build Farming Mastery to harvest Rare and Golden specimens worth top Credits.',
    category: 'SCIENCE',
    startsUnlocked: false,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 550,
        materials: [
          { itemId: 'water_ice', quantity: 10 },
          { itemId: 'iron_ore', quantity: 8 },
          { itemId: 'verdant_spores', quantity: 2 },
        ],
        buildDurationSeconds: 120,
        effectSummary: '2 Grow Beds · Tier 1 crops · Base growth speed',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 1400,
        materials: [
          { itemId: 'structural_plating', quantity: 5 },
          { itemId: 'cryo_coolant', quantity: 4 },
          { itemId: 'verdant_spores', quantity: 4 },
        ],
        buildDurationSeconds: 240,
        effectSummary: '4 Grow Beds · Tier 1–2 crops · +25% speed · +4% Rare / +1% Golden',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 3100,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'bio_catalyst', quantity: 3 },
          { itemId: 'verdant_spores', quantity: 6 },
        ],
        buildDurationSeconds: 360,
        effectSummary: '6 Grow Beds · All crop tiers · +55% speed · +9% Rare / +2.5% Golden',
      },
    ],
  },
  BIO_TERRARIUM: {
    id: 'BIO_TERRARIUM',
    name: 'Bio Terrarium',
    shortName: 'Terrarium',
    subtitle: 'Live Specimen Habitats, Care & Bio-Harvesting',
    description:
      'House captured spaceborne wildlife in climate-stabilized enclosures. Feed and calibrate specimens to harvest Xenobiology compounds and unlock rare Bio-Luminescent ship liveries.',
    category: 'SCIENCE',
    startsUnlocked: false,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 650,
        materials: [
          { itemId: 'structural_plating', quantity: 4 },
          { itemId: 'cryo_coolant', quantity: 3 },
          { itemId: 'water_ice', quantity: 8 },
        ],
        buildDurationSeconds: 120,
        effectSummary: '3 Enclosures · Houses Swarmer & Small species (incl. Aether Jelly)',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 1650,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 5 },
          { itemId: 'cryo_coolant', quantity: 5 },
          { itemId: 'bio_catalyst', quantity: 2 },
        ],
        buildDurationSeconds: 240,
        effectSummary: '6 Enclosures · Unlocks Medium & Large species (Manta, Stalker, Medusa)',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 3600,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 8 },
          { itemId: 'bio_catalyst', quantity: 4 },
          { itemId: 'quantum_crystal', quantity: 2 },
        ],
        buildDurationSeconds: 360,
        effectSummary: '9 Enclosures · Unlocks Apex Hostile & Colossal sanctuary species',
      },
    ],
  },
  POWER_CORE: {
    id: 'POWER_CORE',
    name: 'Power Core & Grid',
    shortName: 'Power Grid',
    subtitle: 'Optional Reactor Routing & Deck Overclocking',
    description:
      'Generate surplus station reactor power and route pips to overclock Refinery, Shipyard, Repair Bay, or Observatory on demand.',
    category: 'OPERATIONS',
    startsUnlocked: false,
    prerequisiteDecks: ['REFINERY'],
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 900,
        materials: [
          { itemId: 'structural_plating', quantity: 5 },
          { itemId: 'conduit_coil', quantity: 5 },
          { itemId: 'cryo_coolant', quantity: 3 },
        ],
        buildDurationSeconds: 180,
        effectSummary: '3 Power Pips available to overclock station decks',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 1900,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 5 },
          { itemId: 'flux_cell', quantity: 4 },
          { itemId: 'fused_power_core', quantity: 1 },
        ],
        buildDurationSeconds: 300,
        effectSummary: '5 Power Pips available to overclock station decks',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 3600,
        materials: [
          { itemId: 'flux_cell', quantity: 6 },
          { itemId: 'quantum_matrix', quantity: 2 },
          { itemId: 'fused_power_core', quantity: 2 },
        ],
        buildDurationSeconds: 420,
        effectSummary: '7 Power Pips available · Maximum station overclock capacity',
      },
    ],
  },
  CREW_QUARTERS: {
    id: 'CREW_QUARTERS',
    name: 'Crew Quarters',
    shortName: 'Crew',
    subtitle: 'Frontier Specialists & Dream-Deck Staffing',
    description:
      'Recruit frontier specialists with Credits and assign them to unlocked decks for tailored perks and double dream-deck bonuses.',
    category: 'OPERATIONS',
    startsUnlocked: false,
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 750,
        materials: [
          { itemId: 'iron_ore', quantity: 10 },
          { itemId: 'water_ice', quantity: 10 },
          { itemId: 'copper_ore', quantity: 6 },
        ],
        buildDurationSeconds: 150,
        effectSummary: '3 Crew Berths · Recruit & assign specialists to unlocked decks',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 1650,
        materials: [
          { itemId: 'structural_plating', quantity: 5 },
          { itemId: 'cryo_coolant', quantity: 4 },
          { itemId: 'damaged_avionics', quantity: 2 },
        ],
        buildDurationSeconds: 270,
        effectSummary: '5 Crew Berths · +25% bonus from dream-deck matches',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 3300,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 6 },
          { itemId: 'bio_catalyst', quantity: 2 },
          { itemId: 'avionics_core', quantity: 3 },
        ],
        buildDurationSeconds: 390,
        effectSummary: '8 Crew Berths · +50% bonus from dream-deck matches',
      },
    ],
  },
  SHIPYARD: {
    id: 'SHIPYARD',
    name: 'Shipyard Hangar',
    shortName: 'Shipyard',
    subtitle: 'Fleet Roster, Boarding & Hull Construction',
    description:
      'Board berthed vessels, rename callsigns, and assemble new exploration and industrial hulls from refined components.',
    category: 'INDUSTRIAL',
    startsUnlocked: false,
    prerequisiteDecks: ['REFINERY'],
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 1100,
        materials: [
          { itemId: 'structural_plating', quantity: 8 },
          { itemId: 'conduit_coil', quantity: 5 },
          { itemId: 'hull_scrap', quantity: 3 },
        ],
        buildDurationSeconds: 210,
        effectSummary: 'Unlocks fleet hangar & drydock vessel construction (1 slot)',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 2300,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 7 },
          { itemId: 'conduit_coil', quantity: 5 },
          { itemId: 'cryo_coolant', quantity: 4 },
        ],
        buildDurationSeconds: 330,
        effectSummary: '+25% hull construction speed',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 4200,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 10 },
          { itemId: 'avionics_core', quantity: 5 },
          { itemId: 'flux_cell', quantity: 4 },
        ],
        buildDurationSeconds: 450,
        effectSummary: '+50% hull construction speed · 2 concurrent drydock slots',
      },
    ],
  },
  DEFENCE: {
    id: 'DEFENCE',
    name: 'Defence Deck',
    shortName: 'Defence',
    subtitle: 'Orbital Defence Platforms & Patrol Wing',
    description:
      'Construct and upgrade separate orbital defence platforms around each claimed outpost and coordinate autonomous system patrol corvettes.',
    category: 'OPERATIONS',
    startsUnlocked: false,
    prerequisiteDecks: ['REFINERY'],
    tiers: [
      {
        level: 1,
        label: 'Mk I',
        credits: 1400,
        materials: [
          { itemId: 'structural_plating', quantity: 10 },
          { itemId: 'conduit_coil', quantity: 6 },
          { itemId: 'reinforced_alloy', quantity: 4 },
        ],
        buildDurationSeconds: 240,
        effectSummary: '1 Defence Platform slot & 1 Patrol ship per claimed sector',
      },
      {
        level: 2,
        label: 'Mk II',
        credits: 2900,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 10 },
          { itemId: 'conduit_coil', quantity: 8 },
          { itemId: 'flux_cell', quantity: 4 },
        ],
        buildDurationSeconds: 360,
        effectSummary: '2 Defence Platform slots & 2 Patrol ships per claimed sector',
      },
      {
        level: 3,
        label: 'Mk III',
        credits: 5400,
        materials: [
          { itemId: 'reinforced_alloy', quantity: 16 },
          { itemId: 'flux_cell', quantity: 8 },
          { itemId: 'quantum_matrix', quantity: 3 },
          { itemId: 'fused_power_core', quantity: 2 },
        ],
        buildDurationSeconds: 480,
        effectSummary: '3 Defence Platform slots & 3 Patrol ships per claimed sector',
      },
    ],
  },
};

export function createInitialObservatoryState(): ObservatoryState {
  return {
    lastSweepWorldTime: -9999,
    sweepCounter: 0,
    lastSweepResult: null,
  };
}

export function sanitizeStationDecks(raw: unknown): StationDeckState {
  const base = createInitialStationDecks();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;
  for (const id of DEFAULT_STATION_DECK_ORDER) {
    const val = src[id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const clamped = Math.max(
        STATION_DECK_CATALOG[id].startsUnlocked ? 1 : 0,
        Math.min(MAX_STATION_DECK_LEVEL, Math.trunc(val)),
      ) as StationDeckLevel;
      base[id] = clamped;
    }
  }
  return base;
}

export function sanitizeStationBuildJobs(raw: unknown): StationBuildJob[] {
  if (!Array.isArray(raw)) return [];
  const out: StationBuildJob[] = [];
  const seenDecks = new Set<StationDeckLevelId>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !isValidStationDeckLevelId(obj.deckId)) {
      continue;
    }
    if (seenDecks.has(obj.deckId)) continue;
    const targetLevel =
      obj.targetLevel === 1 || obj.targetLevel === 2 || obj.targetLevel === 3
        ? obj.targetLevel
        : null;
    if (!targetLevel) continue;
    const totalDurationSeconds =
      typeof obj.totalDurationSeconds === 'number' &&
      Number.isFinite(obj.totalDurationSeconds) &&
      obj.totalDurationSeconds > 0
        ? obj.totalDurationSeconds
        : STATION_DECK_CATALOG[obj.deckId].tiers[targetLevel - 1]
            .buildDurationSeconds;
    const elapsedSeconds =
      typeof obj.elapsedSeconds === 'number' && Number.isFinite(obj.elapsedSeconds)
        ? Math.max(0, Math.min(totalDurationSeconds, obj.elapsedSeconds))
        : 0;
    const creditsSpent =
      typeof obj.creditsSpent === 'number' && Number.isFinite(obj.creditsSpent)
        ? Math.max(0, Math.trunc(obj.creditsSpent))
        : STATION_DECK_CATALOG[obj.deckId].tiers[targetLevel - 1].credits;
    const materialsSpent: StationBuildCostItem[] = Array.isArray(
      obj.materialsSpent,
    )
      ? obj.materialsSpent
          .filter(
            (m): m is StationBuildCostItem =>
              !!m &&
              typeof m === 'object' &&
              typeof (m as Record<string, unknown>).itemId === 'string' &&
              typeof (m as Record<string, unknown>).quantity === 'number' &&
              ((m as Record<string, unknown>).quantity as number) > 0,
          )
          .map((m) => ({ itemId: m.itemId, quantity: Math.trunc(m.quantity) }))
      : [...STATION_DECK_CATALOG[obj.deckId].tiers[targetLevel - 1].materials];

    seenDecks.add(obj.deckId);
    out.push({
      id: obj.id,
      deckId: obj.deckId,
      targetLevel,
      totalDurationSeconds,
      elapsedSeconds,
      creditsSpent,
      materialsSpent,
    });
  }
  return out;
}

export function sanitizeObservatoryState(raw: unknown): ObservatoryState {
  const base = createInitialObservatoryState();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;
  return {
    lastSweepWorldTime:
      typeof src.lastSweepWorldTime === 'number' &&
      Number.isFinite(src.lastSweepWorldTime)
        ? src.lastSweepWorldTime
        : base.lastSweepWorldTime,
    sweepCounter:
      typeof src.sweepCounter === 'number' && Number.isFinite(src.sweepCounter)
        ? Math.max(0, Math.trunc(src.sweepCounter))
        : 0,
    lastSweepResult:
      src.lastSweepResult && typeof src.lastSweepResult === 'object'
        ? (src.lastSweepResult as ObservatorySweepResult)
        : null,
  };
}

export function getActiveStationBuildJob(
  state: Pick<UniverseState, 'stationBuildJobs'>,
  deckId: StationDeckLevelId,
): StationBuildJob | null {
  return state.stationBuildJobs?.find((j) => j.deckId === deckId) ?? null;
}

export function getStationBuildJobRemainingSeconds(job: StationBuildJob): number {
  return Math.max(0, job.totalDurationSeconds - job.elapsedSeconds);
}

export function getNextDeckTierSpec(
  state: Pick<UniverseState, 'stationDecks'>,
  deckId: StationDeckLevelId,
): StationDeckTierSpec | null {
  const level = getStationDeckLevel(state, deckId);
  if (level >= MAX_STATION_DECK_LEVEL) return null;
  const tiers = STATION_DECK_CATALOG[deckId].tiers;
  return tiers[level as 0 | 1 | 2] ?? null;
}

export function getMissingPrerequisites(
  state: Pick<UniverseState, 'stationDecks'>,
  deckId: StationDeckLevelId,
): StationDeckLevelId[] {
  const prereqs = STATION_DECK_CATALOG[deckId].prerequisiteDecks ?? [];
  return prereqs.filter((reqId) => !isStationDeckUnlocked(state, reqId));
}

export interface DeckBuildEligibility {
  allowed: boolean;
  reason: string | null;
  nextTier: StationDeckTierSpec | null;
  missingPrerequisites: StationDeckLevelId[];
  hasEnoughCredits: boolean;
  hasEnoughMaterials: boolean;
}

export function evaluateDeckBuildOrUpgrade(
  state: UniverseState,
  deckId: StationDeckLevelId,
): DeckBuildEligibility {
  const nextTier = getNextDeckTierSpec(state, deckId);
  const missingPrerequisites = getMissingPrerequisites(state, deckId);

  if (!nextTier) {
    return {
      allowed: false,
      reason: 'Deck is already at maximum Mk III tier.',
      nextTier: null,
      missingPrerequisites,
      hasEnoughCredits: true,
      hasEnoughMaterials: true,
    };
  }

  const hasEnoughCredits = state.credits >= nextTier.credits;
  const hasEnoughMaterials = nextTier.materials.every(
    (cost) => getAvailableStationItemCount(state, cost.itemId) >= cost.quantity,
  );

  if (!state.ship.isDocked) {
    return {
      allowed: false,
      reason: 'Dock at your Outpost to start construction.',
      nextTier,
      missingPrerequisites,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  if (missingPrerequisites.length > 0) {
    const names = missingPrerequisites
      .map((id) => STATION_DECK_CATALOG[id].shortName)
      .join(', ');
    return {
      allowed: false,
      reason: `Requires ${names} Mk I first.`,
      nextTier,
      missingPrerequisites,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  if (getActiveStationBuildJob(state, deckId)) {
    return {
      allowed: false,
      reason: 'Construction already in progress on this deck.',
      nextTier,
      missingPrerequisites,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  if (state.stationBuildJobs.length >= MAX_CONCURRENT_STATION_BUILD_JOBS) {
    return {
      allowed: false,
      reason: `Max ${MAX_CONCURRENT_STATION_BUILD_JOBS} concurrent station build jobs active.`,
      nextTier,
      missingPrerequisites,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  if (!hasEnoughCredits) {
    return {
      allowed: false,
      reason: 'Insufficient Credits.',
      nextTier,
      missingPrerequisites,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  if (!hasEnoughMaterials) {
    return {
      allowed: false,
      reason: 'Insufficient materials in Cargo Hold & Warehouse.',
      nextTier,
      missingPrerequisites,
      hasEnoughCredits,
      hasEnoughMaterials,
    };
  }

  return {
    allowed: true,
    reason: null,
    nextTier,
    missingPrerequisites,
    hasEnoughCredits,
    hasEnoughMaterials,
  };
}

export interface QueueStationBuildResult {
  nextState: UniverseState;
  queued: boolean;
  deckId: StationDeckLevelId;
  targetLevel: 1 | 2 | 3 | null;
  totalDurationSeconds: number;
  reason: string | null;
}

export function queueStationBuildJob(
  state: UniverseState,
  deckId: StationDeckLevelId,
): QueueStationBuildResult {
  const check = evaluateDeckBuildOrUpgrade(state, deckId);
  if (!check.allowed || !check.nextTier) {
    return {
      nextState: state,
      queued: false,
      deckId,
      targetLevel: check.nextTier?.level ?? null,
      totalDurationSeconds: 0,
      reason: check.reason,
    };
  }

  const tier = check.nextTier;
  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    tier.materials,
  );

  const nextEventCounter = state.eventCounter + 1;
  const job: StationBuildJob = {
    id: `station-build-${nextEventCounter}-${deckId}-mk${tier.level}`,
    deckId,
    targetLevel: tier.level,
    totalDurationSeconds: Math.max(1, tier.buildDurationSeconds),
    elapsedSeconds: 0,
    creditsSpent: tier.credits,
    materialsSpent: tier.materials.map((m) => ({ ...m })),
  };

  let nextState: UniverseState = {
    ...state,
    outpostWarehouse: nextWarehouse,
    hangarShips: nextHangarShips,
    credits: Math.max(0, state.credits - tier.credits),
    stationBuildJobs: [...state.stationBuildJobs, job],
    eventCounter: nextEventCounter,
  };

  if (tier.credits > 0) {
    const def = STATION_DECK_CATALOG[deckId];
    nextState = recordTreasuryTransaction(nextState, {
      category: 'PURCHASE',
      amount: -tier.credits,
      description: `Station ${tier.level === 1 ? 'construction' : 'upgrade'}: ${def.name} ${tier.label}`,
    });
  }

  return {
    nextState,
    queued: true,
    deckId,
    targetLevel: tier.level,
    totalDurationSeconds: job.totalDurationSeconds,
    reason: null,
  };
}

export interface CancelStationBuildResult {
  nextState: UniverseState;
  cancelled: boolean;
  deckId: StationDeckLevelId | null;
  targetLevel: 1 | 2 | 3 | null;
}

export function cancelStationBuildJob(
  state: UniverseState,
  jobId: string,
): CancelStationBuildResult {
  if (!state.ship.isDocked) {
    return { nextState: state, cancelled: false, deckId: null, targetLevel: null };
  }
  const idx = state.stationBuildJobs.findIndex((j) => j.id === jobId);
  if (idx < 0) {
    return { nextState: state, cancelled: false, deckId: null, targetLevel: null };
  }

  const job = state.stationBuildJobs[idx];
  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  for (const mat of job.materialsSpent) {
    nextWarehouse[mat.itemId] = Math.min(
      9999999,
      (nextWarehouse[mat.itemId] ?? 0) + mat.quantity,
    );
  }

  const nextJobs = [
    ...state.stationBuildJobs.slice(0, idx),
    ...state.stationBuildJobs.slice(idx + 1),
  ];

  return {
    nextState: {
      ...state,
      credits: state.credits + job.creditsSpent,
      outpostWarehouse: nextWarehouse,
      stationBuildJobs: nextJobs,
    },
    cancelled: true,
    deckId: job.deckId,
    targetLevel: job.targetLevel,
  };
}

export interface TickStationBuildJobsResult {
  nextJobs: StationBuildJob[];
  nextDecks: StationDeckState;
  nextEventCounter: number;
  completedCount: number;
  lastCompletedEvent: StationBuildCompletedEvent | null;
}

export function tickStationBuildJobs(
  jobs: readonly StationBuildJob[],
  decks: StationDeckState,
  eventCounter: number,
  dt: number,
): TickStationBuildJobsResult {
  if (jobs.length === 0 || dt <= 0) {
    return {
      nextJobs: jobs as StationBuildJob[],
      nextDecks: decks,
      nextEventCounter: eventCounter,
      completedCount: 0,
      lastCompletedEvent: null,
    };
  }

  const nextJobs: StationBuildJob[] = [];
  let nextDecks = decks;
  let nextEventCounter = eventCounter;
  let completedCount = 0;
  let lastCompletedEvent: StationBuildCompletedEvent | null = null;

  for (const job of jobs) {
    const nextElapsed = job.elapsedSeconds + dt;
    if (nextElapsed >= job.totalDurationSeconds) {
      if (nextDecks === decks) {
        nextDecks = { ...decks };
      }
      const prevLevel = nextDecks[job.deckId] ?? 0;
      const newLevel = Math.max(prevLevel, job.targetLevel) as 1 | 2 | 3;
      nextDecks[job.deckId] = newLevel;
      nextEventCounter += 1;
      completedCount += 1;
      lastCompletedEvent = {
        id: nextEventCounter,
        deckId: job.deckId,
        newLevel,
        isNewDeck: prevLevel === 0,
      };
    } else {
      nextJobs.push({
        ...job,
        elapsedSeconds: nextElapsed,
      });
    }
  }

  return {
    nextJobs,
    nextDecks,
    nextEventCounter,
    completedCount,
    lastCompletedEvent,
  };
}

/**
 * Sets a Power Core target deck's allocated pips (0..MAX_POWER_PIPS_PER_TARGET),
 * respecting the current Power Core Mk I–III budget and unlocked target deck requirement.
 */
export function setStationPowerAllocation(
  state: UniverseState,
  target: PowerGridTargetId,
  desiredPips: number,
): UniverseState {
  const mods = getStationModifiers(state);
  if (!mods.powerCoreUnlocked || !isStationDeckUnlocked(state, target)) {
    return state;
  }

  const current = sanitizeStationPowerAllocation(
    state.stationPowerAllocation,
    state.stationDecks,
  );
  const currentForTarget = current[target];
  const otherAllocated = mods.powerAllocated - currentForTarget;
  const maxAllowed = Math.min(
    MAX_POWER_PIPS_PER_TARGET,
    Math.max(0, mods.powerBudget - otherAllocated),
  );
  const clamped = Math.max(0, Math.min(maxAllowed, Math.trunc(desiredPips)));
  if (clamped === currentForTarget) return state;

  return {
    ...state,
    stationPowerAllocation: {
      ...current,
      [target]: clamped,
    },
  };
}

export function resetStationPowerAllocation(state: UniverseState): UniverseState {
  const mods = getStationModifiers(state);
  if (mods.powerAllocated === 0) return state;
  return {
    ...state,
    stationPowerAllocation: createInitialStationPowerAllocation(),
  };
}

export function getObservatoryCooldownRemaining(state: UniverseState): number {
  const mods = getStationModifiers(state);
  if (!mods.observatoryUnlocked) return 0;
  const elapsed = state.worldTime - state.observatoryState.lastSweepWorldTime;
  return Math.max(0, mods.observatoryCooldownSeconds - elapsed);
}

export interface RunObservatorySweepResult {
  nextState: UniverseState;
  swept: boolean;
  reason: string | null;
  result: ObservatorySweepResult | null;
}

function getHexDiskCoords(
  centerQ: number,
  centerR: number,
  radius: number,
): Array<{ q: number; r: number }> {
  const coords: Array<{ q: number; r: number }> = [];
  for (let dq = -radius; dq <= radius; dq++) {
    const rMin = Math.max(-radius, -dq - radius);
    const rMax = Math.min(radius, -dq + radius);
    for (let dr = rMin; dr <= rMax; dr++) {
      if (dq === 0 && dr === 0) continue;
      coords.push({ q: centerQ + dq, r: centerR + dr });
    }
  }
  return coords;
}

function summarizeSectorHighlight(sector: SectorData): string | null {
  if (sector.phenomena.length > 0) {
    return formatPhenomenonKindName(sector.phenomena[0].kind);
  }
  if (sector.pois.length > 0) {
    const poi = sector.pois[0];
    if (poi.kind === 'ANCIENT_RUINS') return 'Ancient Ruins Signal';
    if (poi.kind === 'DERELICT_WRECK') return 'Derelict Hull Signature';
    if (poi.kind === 'SIGNAL_CACHE') return 'Encrypted Signal Cache';
    if (poi.kind === 'SURVEY_PROBE') return 'Drifting Survey Probe';
  }
  if (sector.asteroidBelts.length >= 2) {
    return `${sector.asteroidBelts.length} Dense Asteroid Belts`;
  }
  if (sector.kind === 'EXOTIC_SYSTEM') {
    return 'Exotic Stellar Remnant';
  }
  return null;
}

const COMPASS_8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'] as const;

function computeCompassBearing(
  fromQ: number,
  fromR: number,
  toQ: number,
  toR: number,
): string {
  const p0 = axialToHexPlane(fromQ, fromR);
  const p1 = axialToHexPlane(toQ, toR);
  const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  const idx = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  return COMPASS_8[idx];
}

/**
 * Executes an active Subspace Observatory deep-space sweep centered on the Home Base
 * (or current sector if no Home Base is set), marking surrounding hexes SCANNED,
 * triangulating Rival NPC Enclave transponders across long range, surfacing notable
 * highlights, and optionally decoding a Salvage Lead.
 */
export function runObservatorySweep(
  state: UniverseState,
): RunObservatorySweepResult {
  const mods = getStationModifiers(state);
  if (!mods.observatoryUnlocked) {
    return {
      nextState: state,
      swept: false,
      reason: 'Subspace Observatory is not constructed.',
      result: null,
    };
  }
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      swept: false,
      reason: 'Dock at your Outpost to operate the Subspace Observatory.',
      result: null,
    };
  }

  const cooldownLeft = getObservatoryCooldownRemaining(state);
  if (cooldownLeft > 0.25) {
    return {
      nextState: state,
      swept: false,
      reason: `Array recharging (${Math.ceil(cooldownLeft)}s remaining).`,
      result: null,
    };
  }

  if (state.credits < mods.observatorySweepCreditCost) {
    return {
      nextState: state,
      swept: false,
      reason: 'Insufficient Credits for subspace sweep.',
      result: null,
    };
  }

  const centerQ = state.homeBase?.q ?? state.currentGridX;
  const centerR = state.homeBase?.r ?? state.currentGridY;
  const radius = mods.observatoryScanRadiusHexes;
  const obsLevel = getStationDeckLevel(state, 'OBSERVATORY');
  const coords = getHexDiskCoords(centerQ, centerR, radius);

  const nextDiscovery: Record<string, DiscoveryState> = { ...state.discovery };
  const nextSectors: Record<string, SectorData> = { ...state.sectors };
  const findings: ObservatorySweepFinding[] = [];
  let newlyChartedCount = 0;

  for (const { q, r } of coords) {
    const key = sectorKey(q, r);
    const prevDisc = nextDiscovery[key] ?? 'UNEXPLORED';
    const sector =
      nextSectors[key] ??
      generateSector(state.globalSeed, q, r, state.galaxyConfig);
    nextSectors[key] = sector;

    if (prevDisc === 'UNEXPLORED') {
      nextDiscovery[key] = 'SCANNED';
      newlyChartedCount += 1;
    }

    const highlight = summarizeSectorHighlight(sector);
    if (highlight && findings.length < 6) {
      findings.push({
        q,
        r,
        sectorName: sector.name,
        highlight,
      });
    }
  }

  // Long-range Rival Enclave transponder triangulation
  const enclaveRange = mods.observatoryEnclaveRangeHexes;
  const maxNewLocksPerSweep = obsLevel >= 3 ? 3 : obsLevel === 2 ? 2 : 1;
  const rankedEnclaves = (state.npcFactions ?? [])
    .map((faction) => ({
      faction,
      dist: hexDistance(centerQ, centerR, faction.capitalQ, faction.capitalR),
      capKey: sectorKey(faction.capitalQ, faction.capitalR),
    }))
    .sort((a, b) => a.dist - b.dist);

  const detectedEnclaves: ObservatoryEnclaveContact[] = [];
  let newEnclaveLocks = 0;
  let newlyRevealedEnclavesCount = 0;

  for (const entry of rankedEnclaves) {
    if (entry.dist > enclaveRange) continue;
    const { faction, dist, capKey } = entry;
    const wasUnexplored = (nextDiscovery[capKey] ?? 'UNEXPLORED') === 'UNEXPLORED';

    if (wasUnexplored) {
      if (newEnclaveLocks >= maxNewLocksPerSweep) continue;
      newEnclaveLocks += 1;
      newlyRevealedEnclavesCount += 1;

      // Mk I reveals capital; Mk II reveals capital + up to 2 territory hexes; Mk III reveals entire territory
      const coordsToReveal =
        obsLevel >= 3
          ? faction.claimedCoords
          : obsLevel === 2
            ? [
                { q: faction.capitalQ, r: faction.capitalR },
                ...faction.claimedCoords
                  .filter(
                    (c) => c.q !== faction.capitalQ || c.r !== faction.capitalR,
                  )
                  .slice(0, 2),
              ]
            : [{ q: faction.capitalQ, r: faction.capitalR }];

      for (const c of coordsToReveal) {
        const cKey = sectorKey(c.q, c.r);
        if ((nextDiscovery[cKey] ?? 'UNEXPLORED') === 'UNEXPLORED') {
          nextDiscovery[cKey] = 'SCANNED';
          newlyChartedCount += 1;
        }
        if (!nextSectors[cKey]) {
          nextSectors[cKey] = generateSector(
            state.globalSeed,
            c.q,
            c.r,
            state.galaxyConfig,
          );
        }
      }
    }

    detectedEnclaves.push({
      factionId: faction.id,
      factionName: faction.name,
      shortCode: faction.shortCode,
      colorHex: faction.colorHex,
      capitalQ: faction.capitalQ,
      capitalR: faction.capitalR,
      outpostName: faction.outpost.stationName,
      distanceHexes: dist,
      sectorCount: faction.claimedCoords.length,
      newlyRevealed: wasUnexplored,
    });
  }

  // Faint directional bearing for the closest still-unrevealed enclave (outside lock or cap)
  const remainingUncharted = rankedEnclaves.filter(
    (entry) => (nextDiscovery[entry.capKey] ?? 'UNEXPLORED') === 'UNEXPLORED',
  );
  let faintBearing: ObservatoryFaintBearing | null = null;
  if (remainingUncharted.length > 0) {
    const closest = remainingUncharted[0];
    faintBearing = {
      directionLabel: computeCompassBearing(
        centerQ,
        centerR,
        closest.faction.capitalQ,
        closest.faction.capitalR,
      ),
      approxDistanceHexes: Math.max(5, Math.round(closest.dist / 2) * 2),
      remainingUnchartedCount: remainingUncharted.length,
    };
  }

  const nextSweepCounter = state.observatoryState.sweepCounter + 1;
  let nextEventCounter = state.eventCounter + 1;
  let nextSalvageLeads = state.salvageLeads;
  let decodedLeadId: string | null = null;
  let decodedLeadTitle: string | null = null;

  const unresolvedLeadsCount = state.salvageLeads.filter(
    (l) => !l.resolved,
  ).length;
  const rollRng = new SeededRng(
    hashStringToSeed(
      `${state.globalSeed}::OBS_SWEEP::${nextSweepCounter}::${centerQ},${centerR}`,
    ),
  );

  if (
    unresolvedLeadsCount < MAX_UNRESOLVED_SALVAGE_LEADS &&
    rollRng.chance(mods.observatoryLeadDecodeChance)
  ) {
    const target = findNearbySalvageLeadTarget({
      globalSeed: state.globalSeed,
      galaxyConfig: state.galaxyConfig,
      originQ: centerQ,
      originR: centerR,
      discovery: nextDiscovery,
      existingLeads: state.salvageLeads,
      poiId: `obs-sweep-${nextSweepCounter}`,
      poiKind: 'SIGNAL_CACHE',
    });

    if (target) {
      nextEventCounter += 1;
      const targetKey = sectorKey(target.q, target.r);
      const newLead: SalvageLead = {
        id: `obs-lead-${nextEventCounter}`,
        kind: target.kind,
        title: target.title,
        sourcePoiId: `obs-sweep-${nextSweepCounter}`,
        sourcePoiName: 'Subspace Observatory Array',
        sourceSectorKey: sectorKey(centerQ, centerR),
        targetQ: target.q,
        targetR: target.r,
        targetSectorKey: targetKey,
        targetSectorName: target.sector.name,
        signalDetail: target.signalDetail,
        bonusCredits: 220 + target.hops * 65,
        discoveredAt: state.worldTime,
        resolved: false,
      };
      decodedLeadId = newLead.id;
      decodedLeadTitle = newLead.title;
      nextSalvageLeads = [newLead, ...state.salvageLeads].slice(
        0,
        MAX_STORED_SALVAGE_LEADS,
      );
      if ((nextDiscovery[targetKey] ?? 'UNEXPLORED') === 'UNEXPLORED') {
        nextDiscovery[targetKey] = 'SCANNED';
        nextSectors[targetKey] = target.sector;
        newlyChartedCount += 1;
      }
    }
  }

  const sweepResult: ObservatorySweepResult = {
    id: nextEventCounter,
    timestamp: state.worldTime,
    centerQ,
    centerR,
    radiusHexes: radius,
    newlyChartedCount,
    totalScannedCount: coords.length,
    findings,
    decodedLeadId,
    decodedLeadTitle,
    detectedEnclaves,
    faintBearing,
  };

  const prunedSectors = pruneSectorCache(nextSectors, {
    currentGridX: state.currentGridX,
    currentGridY: state.currentGridY,
    homeBase: state.homeBase,
    claimedTerritories: state.claimedTerritories,
    bookmarks: state.bookmarks,
    bioSightings: state.bioSightings,
    phenomenonSightings: state.phenomenonSightings,
  });

  const sweepXp =
    12 +
    Math.min(48, newlyChartedCount * 4) +
    newlyRevealedEnclavesCount * 15;
  const xpProg = awardProgressionXp({
    progression: state.progression,
    skillId: 'EXPLORATION',
    amount: sweepXp,
    eventCounter: nextEventCounter,
    lastLevelUpEvent: state.lastLevelUpEvent,
  });

  const nextState: UniverseState = {
    ...state,
    progression: xpProg.progression,
    lastLevelUpEvent: xpProg.lastLevelUpEvent,
    credits: Math.max(0, state.credits - mods.observatorySweepCreditCost),
    discovery: nextDiscovery,
    sectors: prunedSectors,
    salvageLeads: nextSalvageLeads,
    eventCounter: xpProg.eventCounter,
    observatoryState: {
      lastSweepWorldTime: state.worldTime,
      sweepCounter: nextSweepCounter,
      lastSweepResult: sweepResult,
    },
  };

  return {
    nextState,
    swept: true,
    reason: null,
    result: sweepResult,
  };
}

export const DEFAULT_STATION_PRIMARY_COLOR = '#38BDF8';

export const DEFAULT_STATION_DECK_COLORS: Readonly<
  Record<StationDeckLevelId, string>
> = {
  BRIDGE: '#38BDF8',
  SHIPYARD: '#F59E0B',
  REPAIR_UPGRADE: '#34D399',
  REFINERY: '#FB923C',
  OBSERVATORY: '#818CF8',
  HYDROPONICS: '#10B981',
  BIO_TERRARIUM: '#14B8A6',
  POWER_CORE: '#FACC15',
  CREW_QUARTERS: '#C084FC',
  DEFENCE: '#FB7185',
  STORAGE: '#2DD4BF',
  TREASURY: '#FBBF24',
};

export interface StationColorSwatch {
  label: string;
  hex: string;
}

export const STATION_COLOR_SWATCHES: readonly StationColorSwatch[] = [
  { label: 'Frontier Cyan', hex: '#38BDF8' },
  { label: 'Solar Amber', hex: '#F59E0B' },
  { label: 'Emerald Drift', hex: '#34D399' },
  { label: 'Forge Orange', hex: '#FB923C' },
  { label: 'Astral Indigo', hex: '#818CF8' },
  { label: 'Reactor Gold', hex: '#FACC15' },
  { label: 'Plasma Teal', hex: '#2DD4BF' },
  { label: 'Nebula Violet', hex: '#C084FC' },
  { label: 'Crimson Core', hex: '#FB7185' },
  { label: 'Titanium', hex: '#CBD5E1' },
];

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function normalizeHexColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return undefined;
  return trimmed.toUpperCase();
}

export function createInitialStationColors(): StationColorPalette {
  return {
    deckColors: {},
  };
}

export function sanitizeStationColors(raw: unknown): StationColorPalette {
  const base = createInitialStationColors();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;
  const primaryColor = normalizeHexColor(src.primaryColor);
  const deckColors: Partial<Record<StationDeckLevelId, string>> = {};
  if (src.deckColors && typeof src.deckColors === 'object') {
    const rawDecks = src.deckColors as Record<string, unknown>;
    for (const id of DEFAULT_STATION_DECK_ORDER) {
      const hex = normalizeHexColor(rawDecks[id]);
      if (hex) {
        deckColors[id] = hex;
      }
    }
  }
  return {
    ...(primaryColor ? { primaryColor } : {}),
    deckColors,
  };
}

export function resolveStationPrimaryColor(
  state: Pick<UniverseState, 'stationColors'>,
): string {
  return (
    normalizeHexColor(state.stationColors?.primaryColor) ??
    DEFAULT_STATION_PRIMARY_COLOR
  );
}

export function resolveStationDeckColor(
  state: Pick<UniverseState, 'stationColors'>,
  deckId: StationDeckLevelId,
): string {
  return (
    normalizeHexColor(state.stationColors?.deckColors?.[deckId]) ??
    DEFAULT_STATION_DECK_COLORS[deckId]
  );
}

export function setStationPrimaryColor(
  state: UniverseState,
  hex: string | null,
): UniverseState {
  const normalized = hex === null ? undefined : normalizeHexColor(hex);
  if (hex !== null && !normalized) return state;
  const current = sanitizeStationColors(state.stationColors);
  if (current.primaryColor === normalized) return state;
  return {
    ...state,
    stationColors: {
      ...(normalized ? { primaryColor: normalized } : {}),
      deckColors: { ...current.deckColors },
    },
  };
}

export function setStationDeckColor(
  state: UniverseState,
  deckId: StationDeckLevelId,
  hex: string | null,
): UniverseState {
  if (!isValidStationDeckLevelId(deckId)) return state;
  const normalized = hex === null ? undefined : normalizeHexColor(hex);
  if (hex !== null && !normalized) return state;
  const current = sanitizeStationColors(state.stationColors);
  if (current.deckColors[deckId] === normalized) return state;
  const nextDeckColors = { ...current.deckColors };
  if (normalized) {
    nextDeckColors[deckId] = normalized;
  } else {
    delete nextDeckColors[deckId];
  }
  return {
    ...state,
    stationColors: {
      ...(current.primaryColor ? { primaryColor: current.primaryColor } : {}),
      deckColors: nextDeckColors,
    },
  };
}

export function resetStationColors(state: UniverseState): UniverseState {
  const current = sanitizeStationColors(state.stationColors);
  if (
    !current.primaryColor &&
    Object.keys(current.deckColors).length === 0
  ) {
    return state;
  }
  return {
    ...state,
    stationColors: createInitialStationColors(),
  };
}
