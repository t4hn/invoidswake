import type { StationDeckLevelId } from './common';
import type {
  RefinedMaterialId,
  ResourceId,
  SalvageItemId,
} from './inventory';

/**
 * 0 = Locked / Unbuilt blueprint
 * 1 = Mk I (Operational)
 * 2 = Mk II (Upgraded)
 * 3 = Mk III (Max Tier)
 */
export type StationDeckLevel = 0 | 1 | 2 | 3;

export type StationDeckState = Record<StationDeckLevelId, StationDeckLevel>;

export type StationBuildMaterialId =
  | ResourceId
  | RefinedMaterialId
  | SalvageItemId;

export interface StationBuildCostItem {
  itemId: StationBuildMaterialId;
  quantity: number;
}

export interface StationBuildJob {
  id: string;
  deckId: StationDeckLevelId;
  /** 1 = initial deck construction, 2 = Mk II upgrade, 3 = Mk III upgrade. */
  targetLevel: 1 | 2 | 3;
  totalDurationSeconds: number;
  elapsedSeconds: number;
  creditsSpent: number;
  materialsSpent: StationBuildCostItem[];
}

export interface StationBuildCompletedEvent {
  id: number;
  deckId: StationDeckLevelId;
  newLevel: 1 | 2 | 3;
  isNewDeck: boolean;
}

/**
 * Station decks that can receive surplus Power Core pips.
 * Adding new controllable decks later only requires appending to this union
 * and handling the bonus in `getStationModifiers`.
 */
export type PowerGridTargetId =
  | 'REFINERY'
  | 'SHIPYARD'
  | 'REPAIR_UPGRADE'
  | 'OBSERVATORY';

export type StationPowerAllocation = Record<PowerGridTargetId, number>;

export interface ObservatorySweepFinding {
  q: number;
  r: number;
  sectorName: string;
  highlight: string;
}

export interface ObservatoryEnclaveContact {
  factionId: string;
  factionName: string;
  shortCode: string;
  colorHex: string;
  capitalQ: number;
  capitalR: number;
  outpostName: string;
  distanceHexes: number;
  sectorCount: number;
  newlyRevealed: boolean;
}

export interface ObservatoryFaintBearing {
  directionLabel: string;
  approxDistanceHexes: number;
  remainingUnchartedCount: number;
}

export interface ObservatorySweepResult {
  id: number;
  timestamp: number;
  centerQ: number;
  centerR: number;
  radiusHexes: number;
  newlyChartedCount: number;
  totalScannedCount: number;
  findings: ObservatorySweepFinding[];
  decodedLeadId: string | null;
  decodedLeadTitle: string | null;
  /** Rival NPC enclave transponders locked within the Observatory's long-range array. */
  detectedEnclaves?: ObservatoryEnclaveContact[];
  /** Faint directional bearing toward the closest unrevealed NPC enclave still outside lock. */
  faintBearing?: ObservatoryFaintBearing | null;
}

export interface ObservatoryState {
  /** World-time timestamp of the most recent deep-space sweep (-Infinity / -9999 if never). */
  lastSweepWorldTime: number;
  /** Monotonic sweep counter used for deterministic lead/highlight rolls. */
  sweepCounter: number;
  /** Most recent sweep telemetry summary shown in the Observatory deck console. */
  lastSweepResult: ObservatorySweepResult | null;
}

export interface StationColorPalette {
  /** Optional custom hex color (#RRGGBB) for the station's primary hull/accent trim. */
  primaryColor?: string;
  /** Optional per-deck custom hex colors (#RRGGBB) applied to both Tower UI cards and orbital outpost modules. */
  deckColors: Partial<Record<StationDeckLevelId, string>>;
}

export type StationSkinId =
  | 'ORBITAL_RING'
  | 'TRI_WING_BASTION'
  | 'SOLAR_SPIRE';

export type CrewAssignableDeckId =
  | 'BRIDGE'
  | 'REFINERY'
  | 'SHIPYARD'
  | 'REPAIR_UPGRADE'
  | 'OBSERVATORY';

export interface CrewSpecialist {
  id: string;
  name: string;
  callsign: string;
  roleTitle: string;
  dreamDeck: CrewAssignableDeckId;
  /** Specialist skill rating (1 = Apprentice, 2 = Veteran, 3 = Master). */
  skill: 1 | 2 | 3;
  hireCostCredits: number;
  bio: string;
  avatarColor: string;
  assignedDeck: CrewAssignableDeckId | null;
}

export interface CrewRosterState {
  recruits: CrewSpecialist[];
  applicants: CrewSpecialist[];
  applicantBoardRevision: number;
}

export type TerritoryOutpostSpecialization = 'STANDARD';

export interface ClaimedTerritory {
  sectorKey: string;
  q: number;
  r: number;
  outpostName: string;
  claimedAt: number;
  /** Host planet index if orbiting a planet, or -1 for deep-space / belt anchor. */
  planetIndex: number;
  /** Local world coordinates when planetIndex === -1 (planetless sector anchor). */
  anchorX?: number;
  anchorY?: number;
  specialization: TerritoryOutpostSpecialization;
}

export type HydroponicsCropId =
  | 'lumen_kelp'
  | 'sunberry_cluster'
  | 'cinder_mint'
  | 'aether_moss'
  | 'astral_orchid'
  | 'void_lotus';

export type HydroponicsQualityTier = 'STANDARD' | 'RARE' | 'GOLDEN';

export interface HydroponicsGrowBed {
  bedIndex: number;
  cropId: HydroponicsCropId;
  totalDurationSeconds: number;
  elapsedSeconds: number;
}

export interface HydroponicsState {
  beds: HydroponicsGrowBed[];
  farmingXp: number;
  totalHarvests: number;
  rareHarvests: number;
  goldenHarvests: number;
  harvestRollCounter: number;
}

export type DefencePlatformLevel = 1 | 2 | 3;

export interface DefencePlatform {
  id: string;
  name: string;
  sectorQ: number;
  sectorR: number;
  /** Slot index [0..2] around the sector's orbital outpost. */
  slotIndex: number;
  level: DefencePlatformLevel;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  /** Out-of-combat cooldown (seconds) before slow shield & hull regeneration resumes. */
  shieldRegenCooldown?: number;
  orbitAngle: number;
  /** Remaining seconds for initial LVL 1 construction (0 when operational). */
  buildRemainingSeconds: number;
  buildTotalSeconds: number;
  /** Active timed upgrade target level (2 or 3) when upgrading an operational platform. */
  upgradeTargetLevel?: 2 | 3;
  upgradeRemainingSeconds?: number;
  upgradeTotalSeconds?: number;
}

export interface StationVitals {
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldRegenCooldown: number;
  /** True when station hull reached 0 — pauses production/builds until repaired. */
  isCritical: boolean;
}

