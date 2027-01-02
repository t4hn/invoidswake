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

export type TerrariumMoodStatus = 'THRIVING' | 'STABLE' | 'DORMANT';

export interface TerrariumEnclosure {
  slotIndex: number;
  specimen: import('./inventory').StasisSpecimenMetadata;
  /** 0..100 — decays gently over worldTime, clamped at dormant floor (15). */
  satiation: number;
  /** 0..100 — containment field temperature/radiation stability, clamped at 15. */
  environmentStability: number;
  /** 0..100 — overall vitality/mood; >= 70 accumulates passive bio-yields. */
  vitality: number;
  /** Fractional progress [0..1) toward the next passive bio-harvest unit. */
  harvestProgress: number;
  /** Pending harvestable bio-compound units ready to collect into Warehouse/Cargo. */
  pendingHarvestQuantity: number;
  /** Resource ID of the xenobiology compound produced by this specimen. */
  pendingHarvestItemId: string;
  /** World-time timestamp when specimen was housed. */
  housedAtWorldTime: number;
  /** World-time timestamp of the most recent care action. */
  lastCaredAtWorldTime: number;
  /** 0..100 — grows through care & thriving vitality; at 100 grants Prime Specimen (+25% compound yield). */
  bond: number;
  /** World-time timestamp of the most recent Bio-Stim Enrichment interaction (for short cooldown). */
  lastBioStimAtWorldTime?: number;
}

export interface TerrariumState {
  enclosures: TerrariumEnclosure[];
  /** Permanently unlocked Bio-Luminescent Ship Liveries earned from thriving morphs or Bio-Synthesis. */
  unlockedBioLiveries: import('./ship').ShipLiveryId[];
  totalBioHarvests: number;
  totalCareActions: number;
}

export interface ActivePheromoneLureState {
  remainingSeconds: number;
  durationSeconds: number;
  rareMorphMultiplier: number;
  encounterBonus: number;
  activatedSectorKey: string;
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

export type ColonyTier = 1 | 2 | 3;

export type ColonyBiomeRole =
  | 'CIVIC_TRADE'
  | 'AGRARIAN'
  | 'XENOBIOLOGY'
  | 'CRYO_FUEL'
  | 'INDUSTRIAL';

export type ColonyShuttlePhase =
  | 'IDLE'
  | 'TO_PLANET'
  | 'AT_PLANET'
  | 'TO_STATION';

export interface PlanetaryColony {
  /** Composite key `"q,r:planetId"`. */
  id: string;
  sectorKey: string;
  q: number;
  r: number;
  planetId: string;
  planetCategory: import('./common').PlanetCategory;
  biomeRole: ColonyBiomeRole;
  name: string;
  tier: ColonyTier;
  establishedAt: number;
  /** Remaining seconds while the Tier I landing hub is being established (0 or undefined = operational). */
  foundingRemainingSeconds?: number;
  /** Total founding duration in seconds for progress bar display. */
  foundingTotalSeconds?: number;
  /** When true, local shuttle automatically pulls matching crops from the Station Warehouse. */
  autoSupply: boolean;
  /** When false (default), shuttles only pull STANDARD crops so Rare/Golden harvests stay protected. */
  allowPremiumCrops: boolean;
  /** Elapsed seconds within the current passive output cycle. */
  cycleElapsedSeconds: number;
  /** Remaining seconds of Thriving (2× output) status from crop deliveries. */
  thrivingRemainingSeconds: number;
  /** Most recently delivered crop item ID (for HUD/inspector flavor). */
  lastSuppliedCropId: string | null;
  /** Free Tier I cargo hull deterministically assigned to this colony's supply shuttle. */
  shuttleHullType: import('./ship').ShipHullType;
  shuttleLiveryId: import('./ship').ShipLiveryId;
  shuttleCallsign: string;
  totalDeliveries: number;
  totalCreditsEarned: number;
}

export interface ColonySupplyShuttle {
  colonyKey: string;
  sectorKey: string;
  planetId: string;
  hullType: import('./ship').ShipHullType;
  liveryId: import('./ship').ShipLiveryId;
  callsign: string;
  phase: ColonyShuttlePhase;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  thrustLevel: number;
  phaseTimer: number;
  navLightPhase: number;
  carriedCropItemId: string | null;
  carriedCropQuality: HydroponicsQualityTier | null;
  carriedReturnResourceId: import('./inventory').ResourceId | null;
  carriedReturnQuantity: number;
}

export type TreasuryTransactionCategory =
  | 'PURCHASE'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'INTEREST'
  | 'MISSION_REWARD'
  | 'UPKEEP'
  | 'OTHER';

export interface TreasuryTransaction {
  id: string;
  /** Real-world epoch ms when the transaction was recorded. */
  timestampMs: number;
  category: TreasuryTransactionCategory;
  /** Positive for inflows to wallet/vault, negative for outflows. */
  amount: number;
  /** Wallet credits balance after this transaction. */
  balanceAfter: number;
  /** Vault deposited balance after this transaction. */
  vaultBalanceAfter: number;
  description: string;
}

export interface TreasuryState {
  /** Credits currently deposited in the Treasury interest-bearing vault. */
  depositedCredits: number;
  /** Local calendar date key (YYYY-MM-DD) when daily interest was last applied. */
  lastInterestDateKey: string | null;
  /** Cumulative interest earned across all daily payouts. */
  totalInterestEarned: number;
  /** Most recent daily interest payout amount (for UI banner). */
  lastInterestPayout: number;
  /** Chronological transaction ledger (newest first, capped at MAX_TREASURY_LEDGER_ENTRIES). */
  ledger: TreasuryTransaction[];
}



