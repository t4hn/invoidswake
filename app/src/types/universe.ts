import type {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DiscoveryState,
  GalacticRoute,
  GalaxyConfig,
  HexDirection,
  NavigationWaypoint,
  RouteArrivalEvent,
  SalvagePoiResolution,
  SectorBookmark,
} from './common';
import type {
  ContractEvent,
  LogbookMilestoneEvent,
  SalvageLead,
  SalvageLeadEvent,
  SurveyContract,
} from './contracts';
import type {
  BioSightingEvent,
  SectorEcologyState,
  SpecimenCaptureEvent,
} from './ecology';
import type { HostileDestroyedEvent, HostileShip } from './hostiles';
import type { PlayerIdentity } from './identity';
import type {
  RefineryJob,
  StasisSpecimenMetadata,
  WarehouseInventory,
} from './inventory';
import type {
  LeisureState,
  LotteryDrawNotificationEvent,
} from './leisure';
import type {
  FreeTraderVessel,
  LocalSystemVessel,
  NpcFaction,
  NpcHailEvent,
  StationTrafficState,
} from './npc';
import type { PhenomenonSightingEvent, SectorPhenomenaState } from './phenomena';
import type {
  CommanderLevelUpEvent,
  CommanderProgressionState,
} from './progression';
import type { LogbookEntry, ScannerRuntimeState } from './scanner';
import type { SectorData } from './sector';
import type {
  ActiveSalvageFuse,
  AsteroidNodeRuntimeState,
  DockingEvent,
  ExhaustParticle,
  HomeBaseConfig,
  MiningHarvestEvent,
  MiningPickupReadout,
  OwnedShip,
  SalvageBlastEffect,
  SalvageCompletionEvent,
  SalvageDetonationEvent,
  ShipDeathEvent,
  ShipState,
  ShipyardCompletedEvent,
  ShipyardJob,
  WarpEvent,
  WarpGateBlockEvent,
  WarpInterlockBlockEvent,
  WeaponImpactEffect,
  WeaponKind,
  WeaponProjectile,
} from './ship';
import type {
  ClaimedTerritory,
  CrewRosterState,
  DefencePlatform,
  HydroponicsState,
  ObservatoryState,
  StationBuildCompletedEvent,
  StationBuildJob,
  StationColorPalette,
  StationDeckState,
  StationPowerAllocation,
  StationSkinId,
  StationVitals,
} from './station';
import type {
  DiscoveredVoidgateRecord,
  GateCoreRecoveredEvent,
  VoidgateAwakenedEvent,
  VoidgateTransitEvent,
} from './voidgates';

export * from './common';
export * from './contracts';
export * from './identity';
export * from './inventory';
export * from './leisure';
export * from './progression';
export * from './scanner';
export * from './ecology';
export * from './hostiles';
export * from './npc';
export * from './phenomena';
export * from './sector';
export * from './ship';
export * from './station';
export * from './voidgates';
export * from './save';

export interface UniverseState {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  playerIdentity: PlayerIdentity;
  /** Persistent Commander Level & per-discipline XP progression state. */
  progression: CommanderProgressionState;
  /** Most recent Commander or Discipline level-up event for toast/audio feedback. */
  lastLevelUpEvent: CommanderLevelUpEvent | null;
  sectorSize: number;
  halfSector: number;
  sectorHexRadius: number;
  sectorApothem: number;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  ship: ShipState;
  /** Currently boarded vessel ID within hangarShips. */
  activeShipId: string;
  /** Player-owned starter & hangar fleet housed at the Frontier Outpost. */
  hangarShips: OwnedShip[];
  /** Unlimited consolidated Outpost Warehouse inventory keyed by itemId. */
  outpostWarehouse: WarehouseInventory;
  /** Captured Stasis Specimen Pods stored in the Homestation Storage Deck (preserving per-specimen metadata). */
  storedSpecimens?: StasisSpecimenMetadata[];
  /** Most recent completed Stasis Specimen Pod capture event for HUD/toast/audio hooks. */
  lastSpecimenCaptureEvent?: SpecimenCaptureEvent | null;
  /** Incremented whenever a wildlife specimen is captured into a Stasis Pod. */
  specimenCapturedCounter?: number;
  /** Persistent galactic currency wallet earned from Survey Contracts, Leads & Logbook Milestones. */
  credits: number;
  /** Homestation Treasury Deck vault, daily interest state, and transaction ledger. */
  treasury: import('./station').TreasuryState;
  /** Procedural Survey Contracts currently available to accept at the Outpost Command Bridge. */
  offeredContracts: SurveyContract[];
  /** Accepted & completed Survey Contracts awaiting progress or payout at the Command Bridge. */
  activeContracts: SurveyContract[];
  /** Total number of Survey Contracts claimed across this galaxy (scales contract board tiers & seeds). */
  completedContractsCount: number;
  /** Monotonic refresh counter for deterministic Command Bridge contract board cycling. */
  contractBoardRevision: number;
  /** Most recent contract completion or payout event for audio/toast feedback. */
  lastContractEvent: ContractEvent | null;
  /** Decoded multi-hop Distress Signals & Salvage Leads recovered from derelicts and black boxes. */
  salvageLeads: SalvageLead[];
  /** Most recent decoded or resolved salvage lead event for audio/toast feedback. */
  lastSalvageLeadEvent: SalvageLeadEvent | null;
  /** Logbook milestone IDs whose one-time Credit stipends have already been granted. */
  claimedLogbookMilestones: string[];
  /** Most recent newly unlocked Logbook Survey Milestone event for audio/toast feedback. */
  lastLogbookMilestoneEvent: LogbookMilestoneEvent | null;
  /** Active timed Refinery & Processing jobs running at the Home Outpost. */
  refineryJobs: RefineryJob[];
  /** Incremented whenever a refinery batch completes for audio/toast/autosave hooks. */
  refineryCompletedCounter: number;
  /** Active timed Shipyard drydock vessel construction jobs running at the Home Outpost. */
  shipyardJobs: ShipyardJob[];
  /** Incremented whenever a shipyard hull build completes for audio/toast/autosave hooks. */
  shipyardCompletedCounter: number;
  /** Most recent completed drydock construction event for toast/UI feedback. */
  lastShipyardCompletedEvent: ShipyardCompletedEvent | null;
  /** Per-deck unlock and Mk I–III upgrade levels for the Home Outpost tower. */
  stationDecks: StationDeckState;
  /** Active timed station deck construction and Mk upgrade jobs. */
  stationBuildJobs: StationBuildJob[];
  /** Incremented whenever a station deck construction or upgrade finishes. */
  stationBuildCompletedCounter: number;
  /** Most recent completed station construction/upgrade event for toast/audio feedback. */
  lastStationBuildCompletedEvent: StationBuildCompletedEvent | null;
  /** Optional Power Core grid pip routing across supported station decks. */
  stationPowerAllocation: StationPowerAllocation;
  /** Subspace Observatory cooldown and latest deep-space sweep telemetry. */
  observatoryState: ObservatoryState;
  /** Hydroponics Deck grow beds and farming mastery progression. */
  hydroponicsState: HydroponicsState;
  /** Bio Terrarium Deck housed specimens, care stats, pending bio-yields, and unlocked bio-liveries. */
  terrariumState?: import('./station').TerrariumState;
  /** Active timed Pheromone / Stasis Lure buff boosting wildlife encounters & rare morph weights. */
  activePheromoneLure?: import('./station').ActivePheromoneLureState | null;
  /** Custom primary & per-deck hex accent colors for the Orbital Outpost and Tower UI. */
  stationColors: StationColorPalette;
  /** Item IDs locked by the player so "Dump Unlocked" and jettison skip them. */
  lockedInventoryItemIds?: string[];
  /** Currently equipped Home Capital Station exterior architecture skin. */
  activeStationSkinId: StationSkinId;
  /** Permanently unlocked Home Capital Station architecture skins (always includes ORBITAL_RING). */
  unlockedStationSkins: StationSkinId[];
  /** Crew Quarters roster of recruited specialists and available frontier applicants. */
  crewRoster: CrewRosterState;
  /** Separate orbital defence platforms stationed around claimed sector outposts. */
  defencePlatforms?: DefencePlatform[];
  /** Per-sector outpost hull/shield vitals keyed by "q,r". */
  stationVitals?: Record<string, StationVitals>;
  /** Active user-selected Navigation Waypoint in the current sector (cleared on sector warp). */
  activeWaypoint: NavigationWaypoint | null;
  /** Active multi-sector plotted Galactic Route across hexes (persists across warps until arrival). */
  galacticRoute: GalacticRoute | null;
  /** Most recent galactic route arrival event for toast/audio feedback. */
  lastRouteArrivalEvent: RouteArrivalEvent | null;
  /** Designated player Home Base system & Orbital Outpost configuration (null if unassigned). */
  homeBase: HomeBaseConfig | null;
  /** Player-claimed frontier territory sectors keyed by "q,r", each hosting a small Frontier Outpost. */
  claimedTerritories: Record<string, ClaimedTerritory>;
  /** Established surface settlements on habitable planets, keyed by `"q,r:planetId"`. */
  planetaryColonies?: Record<string, import('./station').PlanetaryColony>;
  /** Live active-sector supply shuttles ferrying crops from station to colonized planets. */
  colonyShuttles?: import('./station').ColonySupplyShuttle[];
  /** Custom player-assigned system names for Capital or claimed sectors, keyed by "q,r". */
  customSectorNames?: Record<string, string>;
  /** Custom player-assigned names for planets and stars in claimed/capital systems, keyed by `"q,r:bodyId"`. */
  customBodyNames?: Record<string, string>;
  /** Most recent docking / undocking transition event for audio, toast, and auto-save hooks. */
  lastDockingEvent: DockingEvent | null;
  /** Most recent ship destruction & outpost recovery event for HUD, audio, and auto-save hooks. */
  lastShipDeathEvent: ShipDeathEvent | null;
  /** Incremented whenever shields absorb damage for audio feedback. */
  shieldHitCounter: number;
  /** Incremented whenever hull takes damage for audio feedback. */
  hullHitCounter: number;
  /** Incremented whenever shields drop from >0 to 0 for audio feedback. */
  shieldDepletedCounter: number;
  /** Incremented whenever Cruise fuel depletes to 0 or Cruise is attempted on an empty tank. */
  cruiseFuelDepletedCounter?: number;
  /** Lazily generated & cached sectors keyed by "x,y" across any integer coordinate. */
  sectors: Record<string, SectorData>;
  /** Sparse discovery map keyed by "x,y"; absent keys are 'UNEXPLORED'. */
  discovery: Record<string, DiscoveryState>;
  /** User-pinned sector bookmarks keyed by "x,y". */
  bookmarks: Record<string, SectorBookmark>;
  /** Persisted biological sightings keyed by "x,y". */
  bioSightings: Record<string, BioSpeciesKind[]>;
  /** Persisted cosmic phenomenon sightings keyed by "x,y". */
  phenomenonSightings: Record<string, CosmicPhenomenonKind[]>;
  /** Persisted scanned body / target IDs per sector keyed by "x,y". */
  scannedBodies: Record<string, string[]>;
  /** Persisted salvage POI resolution states per sector keyed by "x,y" -> poiId -> LOOTED|DETONATED. */
  salvageStates: Record<string, Record<string, SalvagePoiResolution>>;
  /** Active destabilizing salvage fuses in the current sector (cleared on warp/respawn). */
  activeSalvageFuses: ActiveSalvageFuse[];
  /** Expanding blast shockwave visual effects from detonated derelicts (cleared on warp/respawn). */
  salvageBlastEffects: SalvageBlastEffect[];
  /** Most recent completed salvage recovery event for toast/audio/autosave hooks. */
  lastSalvageEvent: SalvageCompletionEvent | null;
  /** Most recent salvage detonation event for toast/audio/autosave hooks. */
  lastSalvageDetonationEvent: SalvageDetonationEvent | null;
  /** Incremented whenever a volatile/armed salvage fuse ignites for warning audio feedback. */
  salvageFuseAlarmCounter: number;
  /** Persistent Galactic Field Guide & Prospected Sites Logbook keyed by LogbookArchetypeId. */
  logbook: Record<string, LogbookEntry>;
  /** Persisted discovered/awakened Voidgates keyed by "q,r". */
  discoveredVoidgates: Record<string, DiscoveredVoidgateRecord>;
  /** Persisted salvaged Fallen Voidgate Wrecks keyed by "q,r". */
  salvagedVoidgateWrecks: Record<string, boolean>;
  /** Total Gate Cores recovered from Fallen Voidgate Wrecks (tracked toward 5-Core unlock milestone). */
  gateCoresRecovered: number;
  /** Persistent Leisure Station discovery records, lottery tickets, and Void Race stats. */
  leisureState?: LeisureState;
  /** Most recent resolved Galactic Grand Draw notification event for HUD/audio feedback. */
  lastLotteryDrawEvent?: LotteryDrawNotificationEvent | null;
  /** Most recent Voidgate awakening event for toast/audio/autosave hooks. */
  lastVoidgateAwakenedEvent?: VoidgateAwakenedEvent | null;
  /** Most recent Fallen Voidgate Gate Core salvage event for toast/audio/autosave hooks. */
  lastGateCoreRecoveredEvent?: GateCoreRecoveredEvent | null;
  /** Most recent Voidgate-to-Voidgate transit event for toast/audio/autosave hooks. */
  lastVoidgateTransitEvent?: VoidgateTransitEvent | null;
  /** Live runtime sonar pulse waves and diegetic telemetry highlight brackets. */
  scanner: ScannerRuntimeState;
  /** Live autonomous spaceborne ecosystem for the currently occupied sector. */
  ecology: SectorEcologyState;
  /** Persistent roaming Free Trader vessels traveling across the frontier galaxy. */
  freeTraders: FreeTraderVessel[];
  /** Procedurally generated independent NPC enclaves & their claimed territories. */
  npcFactions: NpcFaction[];
  /** Outer-rim 64x64 macro-region keys ("rx,ry") that have already been lazily seeded with frontier enclaves. */
  initializedNpcMacroRegions?: string[];
  /** Player-commissioned autonomous local system ships (miners, surveyors, patrols). */
  playerSystemVessels: LocalSystemVessel[];
  /** Live ambient NPC enclave vessels operating in the currently occupied NPC sector. */
  ambientNpcVessels: LocalSystemVessel[];
  /** Ephemeral ambient civilian visitors arriving at & departing from the player's station (never persisted). */
  stationTraffic?: StationTrafficState;
  /** Most recent passive NPC enclave border/sector transponder hail event for toast notifications. */
  lastNpcHailEvent?: NpcHailEvent | null;
  /** World time when the last NPC transponder hail was emitted (cooldown gate). */
  lastNpcHailTime?: number;
  /** Live hostile vessels & derelict defense drones in the currently occupied sector (cleared/regenerated on warp). */
  hostiles?: HostileShip[];
  /** Incremented whenever a hostile enters ALERT state for warning audio feedback. */
  hostileAlertCounter?: number;
  /** Incremented whenever a hostile fires weapons for distinct enemy SFX. */
  hostileFireCounter?: number;
  /** Incremented whenever a hostile is destroyed for explosion SFX. */
  hostileDestroyedCounter?: number;
  /** Most recent hostile destruction & bounty event for HUD/toast/autosave hooks. */
  lastHostileDestroyedEvent?: HostileDestroyedEvent | null;
  /** Live dynamic cosmic phenomena, comets, flares, and EM interference state. */
  phenomenaState: SectorPhenomenaState;
  /** Most recent first-time species sighting event for UI/audio feedback. */
  lastBioSightingEvent: BioSightingEvent | null;
  /** Most recent first-time cosmic phenomenon proximity sighting event. */
  lastPhenomenonSightingEvent: PhenomenonSightingEvent | null;
  /** Normalized [0..1] bio-electric static flicker on the corner Minimap Radar. */
  radarStaticIntensity: number;
  /** Incremented whenever an Aether Jelly discharges a bio-electric shockwave. */
  bioPulseCounter: number;
  /** Incremented whenever a nearby Magnetar or Ion Storm sweeps the ship with an EM pulse. */
  emPulseCounter: number;
  lastWarpEvent: WarpEvent | null;
  /** Most recent blocked warp attempt due to insufficient Ship Hazard Rating. */
  lastWarpInterlockEvent: WarpInterlockBlockEvent | null;
  /** Most recent blocked warp attempt due to locked Level 5 warp drive. */
  lastWarpGateBlockEvent?: WarpGateBlockEvent | null;
  /** World time when the last warp-drive-offline warning event was emitted (for cooldown). */
  lastWarpGateWarningTime?: number;
  /** Live environmental surge state in Class II–III hazardous sectors. */
  ambientSurgeWarning: boolean;
  ambientSurgeActive: boolean;
  ambientSurgeSheltered?: boolean;
  ambientSurgeShelterName?: string | null;
  warpFlashAlpha: number;
  warpFlashDirection: HexDirection | null;
  warpFlashBlocked: boolean;
  cameraZoom: number;
  cameraShake: number;
  /** Incremented whenever the ship glances off a physical asteroid for audio feedback. */
  asteroidBumpCounter: number;
  /** Per-sector runtime asteroid depletion & natural regeneration state (cleared on warp). */
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>;
  /** Transient world-space floating pickup readouts near the ship/beam. */
  miningPickups: MiningPickupReadout[];
  /** Most recent completed mining extraction harvest for audio, HUD, and auto-save hooks. */
  lastMiningHarvestEvent: MiningHarvestEvent | null;
  /** Incremented whenever a mineral-bearing asteroid node depletes. */
  miningNodeDepletedCounter: number;
  /** Incremented whenever mining pauses because the active ship's Cargo Hold is full. */
  miningCargoFullCounter: number;
  /** Deterministic monotonic counter used to seed richness-weighted resource extraction rolls. */
  miningCycleCounter: number;
  /** Active in-flight weapon projectiles in the current sector (cleared on warp/respawn). */
  weaponProjectiles?: WeaponProjectile[];
  /** Transient weapon impact flash/spark bursts on solid surfaces (cleared on warp/respawn). */
  weaponImpacts?: WeaponImpactEffect[];
  /** Incremented whenever the player's primary weapon fires a volley for audio feedback. */
  weaponFireCounter?: number;
  /** Most recently fired weapon archetype for audio pitch/timbre selection. */
  lastFiredWeaponKind?: WeaponKind | null;
  /** Incremented whenever a weapon projectile impacts a solid surface or target. */
  weaponImpactCounter?: number;
  /** Incremented whenever the weapon capacitor hits thermal overheat lockout. */
  weaponOverheatCounter?: number;
  particles: ExhaustParticle[];
  particleAccumulator: number;
  eventCounter: number;
  /** Runtime-only Admin Console invincibility toggle (never persisted to saves). */
  adminGodMode?: boolean;
  /** Runtime-only Admin Console simulation time multiplier (1, 5, or 20; never persisted). */
  adminTimeScale?: number;
}

