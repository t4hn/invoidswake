import type {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DiscoveryState,
  GalacticRoute,
  GalaxyConfig,
  SalvagePoiResolution,
  SavedOptions,
} from './common';
import type { SalvageLead, SurveyContract } from './contracts';
import type { PlayerIdentity } from './identity';
import type { RefineryJob, WarehouseInventory } from './inventory';
import type { LeisureState } from './leisure';
import type {
  FreeTraderVessel,
  LocalSystemVessel,
  NpcFaction,
} from './npc';
import type { CommanderProgressionState } from './progression';
import type { LogbookEntry } from './scanner';
import type {
  DockedStationKind,
  HomeBaseConfig,
  OwnedShip,
  ShipyardJob,
} from './ship';
import type {
  ClaimedTerritory,
  CrewRosterState,
  DefencePlatform,
  HydroponicsState,
  ObservatoryState,
  StationBuildJob,
  StationColorPalette,
  StationDeckState,
  StationPowerAllocation,
  StationSkinId,
  StationVitals,
} from './station';
import type { DiscoveredVoidgateRecord } from './voidgates';

export interface SavedSectorDelta {
  q: number;
  r: number;
  discovery: DiscoveryState;
  bookmark?: {
    label: string;
    createdAt: number;
  };
  sightedSpecies?: BioSpeciesKind[];
  sightedPhenomena?: CosmicPhenomenonKind[];
  scannedBodyIds?: string[];
  salvageStates?: Record<string, SalvagePoiResolution>;
}

export interface HeliosSaveData {
  saveVersion: number;
  savedAt: number;
  galaxyConfig: GalaxyConfig;
  playerIdentity?: PlayerIdentity;
  progression?: CommanderProgressionState;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  playerShip: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    cruiseToggled: boolean;
    isDocked: boolean;
    dockedStationKind?: DockedStationKind | null;
    passiveMiningEnabled?: boolean;
  };
  activeShipId: string;
  hangarShips: OwnedShip[];
  outpostWarehouse?: WarehouseInventory;
  /** Captured Stasis Specimen Pods stored inside the Homestation Storage Deck. */
  storedSpecimens?: import('./inventory').StasisSpecimenMetadata[];
  credits?: number;
  treasury?: import('./station').TreasuryState;
  offeredContracts?: SurveyContract[];
  activeContracts?: SurveyContract[];
  completedContractsCount?: number;
  contractBoardRevision?: number;
  salvageLeads?: SalvageLead[];
  claimedLogbookMilestones?: string[];
  refineryJobs?: RefineryJob[];
  shipyardJobs?: ShipyardJob[];
  stationDecks?: StationDeckState;
  stationBuildJobs?: StationBuildJob[];
  stationPowerAllocation?: StationPowerAllocation;
  observatoryState?: ObservatoryState;
  hydroponicsState?: HydroponicsState;
  terrariumState?: import('./station').TerrariumState;
  activePheromoneLure?: import('./station').ActivePheromoneLureState | null;
  stationColors?: StationColorPalette;
  activeStationSkinId?: StationSkinId;
  unlockedStationSkins?: StationSkinId[];
  crewRoster?: CrewRosterState;
  freeTraders?: FreeTraderVessel[];
  npcFactions?: NpcFaction[];
  initializedNpcMacroRegions?: string[];
  playerSystemVessels?: LocalSystemVessel[];
  defencePlatforms?: DefencePlatform[];
  stationVitals?: Record<string, StationVitals>;
  homeBase: HomeBaseConfig | null;
  claimedTerritories?: Record<string, ClaimedTerritory>;
  planetaryColonies?: Record<string, import('./station').PlanetaryColony>;
  customSectorNames?: Record<string, string>;
  /** Custom player-assigned planet/star names keyed by `"q,r:bodyId"`. */
  customBodyNames?: Record<string, string>;
  galacticRoute?: GalacticRoute | null;
  visitedAndScannedSectors: Record<string, SavedSectorDelta>;
  logbook?: Record<string, LogbookEntry>;
  discoveredVoidgates?: Record<string, DiscoveredVoidgateRecord>;
  salvagedVoidgateWrecks?: Record<string, boolean>;
  gateCoresRecovered?: number;
  leisureState?: LeisureState;
  options: SavedOptions;
}
