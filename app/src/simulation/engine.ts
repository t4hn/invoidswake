import { createInitialTreasuryState } from './treasury';
import {
  AsteroidNodeRuntimeState,
  BioSightingEvent,
  CruiseCapReason,
  DockingEvent,
  ExhaustParticle,
  GalaxyConfig,
  HexDirection,
  HomeBaseConfig,
  MiningBeamState,
  MiningExtractionStatus,
  MiningHarvestEvent,
  MiningPickupReadout,
  NavigationWaypoint,
  PhenomenonSightingEvent,
  PlayerIdentity,
  SectorData,
  ShipDamageCause,
  ShipSpec,
  SimulationInput,
  UniverseState,
  WarpEvent,
  WarpInterlockBlockEvent,
} from '../types/universe';
import { createSectorEcology, updateSectorEcology } from './ecology';
import {
  checkHexBoundaryCross,
  clampPointToHex,
  getHexNeighborInDirection,
  HEX_WARP_INSET,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  wrapPositionAcrossHexEdge,
} from './hexMath';
import {
  canShipEnterHazardClass,
  evaluateAmbientSectorHazard,
  evaluateSurgeShelter,
} from './hazards';
import {
  createInitialHydroponicsState,
  harvestAllReadyHydroponicsBeds,
  harvestHydroponicsBed,
  plantHydroponicsCrop,
  uprootHydroponicsBed,
} from './hydroponics';
import { createInitialTerrariumState } from './terrarium';
import {
  addItemToShipHold,
  getInventoryItemDef,
  getShipFreeCapacityForItem,
} from './inventory';
import {
  createSectorPhenomenaState,
  updateSectorPhenomena,
} from './phenomena';
import { RESOURCE_REGISTRY } from './resources';
import {
  createInitialScannerState,
  tickScannerRuntime,
} from './scanner';
import {
  createStarterHangarShips,
  DEFAULT_ACTIVE_SHIP_ID,
  getActiveOwnedShip,
  getActiveShipSpec,
  getShipExtractionSpeedMultiplier,
  getShipMiningBeamRange,
} from './ships';
import {
  createDefaultGalaxyConfig,
  DEFAULT_STATION_NAME,
  generateSector,
  getAsteroidTransform,
  getMoonPosition,
  getOutpostPosition,
  getOutpostRelativeVelocity,
  getPlanetPosition,
  getSectorOutpost,
  getSectorSystemCenter,
  getStarPosition,
  HALF_SECTOR,
  sanitizeGalaxyConfig,
  SECTOR_SIZE,
  sectorKey,
  selectHomeOutpostPlanetIndex,
  START_GRID_X,
  START_GRID_Y,
} from './worldGen';
import {
  ASTEROID_NODE_REGEN_DURATION,
  computeMiningBeamState,
  createIdleMiningBeamState,
  findPhysicalAsteroidInSector,
  MAX_MINING_PICKUPS,
  MINING_BEAM_MAX_RANGE,
  MINING_EXTRACTION_CYCLE_DURATION,
  normalizeAngleDiff,
  resolveMiningTargetInfo,
  rollRichnessWeightedDeposit,
} from './mining';
import {
  applySectorDiscovery,
  ensureSectorCached,
  getCurrentSector,
  pruneSectorCache,
} from './sectorCache';
import {
  createIdleScoopState,
  stepProximityScoop,
} from './harvesting';
import { DOCKING_RECAPTURE_COOLDOWN } from './hangar';
import {
  applyShipDamage,
  ASTEROID_IMPACT_COOLDOWN_SECONDS,
  computeAsteroidImpactDamage,
  DOCKED_SHIELD_RECHARGE_MULTIPLIER,
  respawnShipAtHomeBase,
  triggerShipDestruction,
} from './health';
import { tickRefineryJobs } from './refinery';
import { tickShipyardJobs } from './shipyard';
import {
  createInitialUnlockedStationSkins,
  DEFAULT_STATION_SKIN_ID,
} from './stationSkins';
import { reconcileRouteAfterWarp } from './routing';
import {
  getResolvedOutpostPosition,
  getResolvedOutpostRelativeVelocity,
  resolveActiveSectorOutpost,
} from './territory';
import {
  createInitialLeisureState,
  getLeisureStationPosition,
  getLeisureStationRelativeVelocity,
  recordLeisureStationDiscovery,
  resolveActiveSectorLeisureStation,
  tickLotteryDraws,
} from './leisure';
import { stepSalvageSimulation } from './salvage';
import {
  advanceContractsOnHarvest,
  advanceContractsOnSalvage,
  advanceContractsOnSectorVisit,
  generateContractBoard,
} from './contracts';
import {
  resolveSalvageLeadsOnArrival,
  tryDecodeSalvageLead,
} from './leads';
import {
  getFaunaArchetypeId,
  getLogbookMilestoneBonuses,
  recordLogbookDiscovery,
} from './logbook';
import { createInitialCrewRoster } from './crew';
import {
  buyFromFreeTrader,
  createInitialFreeTraders,
  getFreeTradersInSector,
  getNearestHailableFreeTrader,
  getTraderSellPriceForItem,
  sellToFreeTrader,
  tickFreeTraders,
} from './freeTraders';
import {
  adjustNpcFactionStanding,
  buyFromNpcOutpost,
  createInitialNpcFactions,
  getNearestHailableNpcOutpost,
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcOutpostRepairQuote,
  isSectorClaimedByNpc,
  repairShipAtNpcOutpost,
  seedOuterMacroRegionNpcFactions,
  sellToNpcOutpost,
} from './npcFactions';
import {
  applyWarehouseAdditions,
  canCommissionSystemVessel,
  commissionPlayerSystemVessel,
  createAmbientNpcVesselsForSector,
  getMaxPlayerPatrolVesselsPerSector,
  getMaxPlayerSystemVesselsPerSector,
  getPlayerSystemVesselsInSector,
  SYSTEM_VESSEL_CATALOG,
  SYSTEM_VESSEL_ORDER,
  tickLocalSystemVessels,
} from './systemFleet';
import {
  buildDefencePlatform,
  canBuildDefencePlatform,
  canRepairDefencePlatform,
  canRepairStationVitals,
  canUpgradeDefencePlatform,
  DEFENCE_PLATFORM_ORBIT_RADIUS,
  DEFENCE_PLATFORM_TIERS,
  getDefencePatrolCap,
  getDefencePlatformPosition,
  getDefencePlatformRepairCost,
  getDefencePlatformsInSector,
  getDefencePlatformSlotCount,
  getOrCreateStationVitals,
  getStationMaxVitals,
  getStationRepairCost,
  isDefencePlatformActive,
  isDefencePlatformDisabled,
  isDefencePlatformOperational,
  isDefencePlatformUpgrading,
  MAX_DEFENCE_PLATFORM_SLOTS,
  repairDefencePlatform,
  repairStationVitals,
  upgradeDefencePlatform,
} from './defence';
import {
  createSectorHostiles,
  stepHostilesSimulation,
} from './hostiles';
import {
  createIdleWeaponRuntimeState,
  stepShipWeapons,
} from './weapons';
import { sanitizePlayerIdentity } from './identity';
import {
  applyOriginInitialScanRadius,
  createOriginStarterSalvageLead,
  createOriginWarehouseInventory,
  getOriginLoadoutSpec,
  resolveOriginStartingHull,
} from './origins';
import { DEFAULT_SHIP_LIVERY_ID } from './liveries';
import {
  createInitialObservatoryState,
  createInitialStationColors,
  createInitialStationDecks,
  createInitialStationPowerAllocation,
  DEFAULT_STATION_PRIMARY_COLOR,
  getStationModifiers,
  tickStationBuildJobs,
} from './stationDecks';
import { createEmptyStationTrafficState } from './stationTraffic';
import {
  awardProgressionXp,
  COMMANDER_LEVEL_XP_THRESHOLDS,
  COMMANDER_SKILL_CATALOG,
  COMMANDER_SKILL_ORDER,
  computeCommanderBonuses,
  computeHostileDestroyedXp,
  computeMiningHarvestXp,
  computeSalvageCompletionXp,
  createInitialProgressionState,
  createInitialProgressionStateForLevel,
  getCommanderLevelInfo,
  getSkillLevelInfo,
  grantStateXp,
  MAX_COMMANDER_LEVEL,
  MAX_SKILL_LEVEL,
  SKILL_LEVEL_XP_THRESHOLDS,
} from './progression';
import {
  MAX_PARTICLES,
  computeCelestialProximityZoomScale,
  stepParticlesAndCamera,
} from './engine/particlesAndCameraTick';
import { stepCombatAndSurvivability } from './engine/combatAndSurvivabilityTick';
import {
  appendMiningPickup,
  stepHarvestingAndSalvage,
} from './engine/harvestingAndSalvageTick';
import { stepHexBoundaryWarp } from './engine/hexWarpTick';
import { stepStationAndFleet } from './engine/stationAndFleetTick';
import { CRUISE_FUEL_PER_WORLD_UNIT } from './fuel';
import { stepVoidgateProximity } from './voidgates';

export {
  CRUISE_FUEL_CELL_GAIN,
  CRUISE_FUEL_PER_HEX,
  CRUISE_FUEL_PER_WORLD_UNIT,
  CRUISE_HEX_CROSSING_DISTANCE,
  estimateCruiseHexRange,
  getCargoItemCount,
  getFuelGainForItem,
  getShipCruiseFuel,
  isRefuelItemId,
  LOW_CRUISE_FUEL_RATIO,
  RAW_HELIUM_FUEL_GAIN,
  RAW_HYDROGEN_FUEL_GAIN,
  refuelActiveShipFromCargo,
} from './fuel';
export type { RefuelItemId, RefuelShipResult } from './fuel';

export {
  awakenSectorVoidgate,
  debugSpawnVoidgateInCurrentSector,
  deployVoidgateKitFromCargo,
  evaluateVoidgateFabrication,
  fabricateVoidgateKit,
  FALLEN_VOIDGATE_DRONE_DURATION,
  FALLEN_VOIDGATE_MINING_DURATION,
  FALLEN_VOIDGATE_SALVAGE_RANGE,
  GATE_CORE_MILESTONE_TARGET,
  getAvailableGateCores,
  getEngageableVoidgate,
  getSalvageableFallenVoidgate,
  getVoidgateNetworkDestinations,
  isFallenVoidgateSalvaged,
  isVoidgateAssemblyUnlocked,
  isVoidgateAwakened,
  salvageFallenVoidgateCore,
  stepVoidgateProximity,
  transitThroughVoidgate,
  VOIDGATE_APERTURE_RANGE,
  VOIDGATE_AWAKEN_RANGE,
  VOIDGATE_FABRICATION_MATERIALS,
  VOIDGATE_TRANSIT_WORLD_TIME_DELTA,
} from './voidgates';
export type {
  DebugSpawnVoidgateResult,
  DeployVoidgateKitResult,
  EngageableVoidgateInfo,
  FabricateVoidgateResult,
  GateCoreAvailability,
  SalvageableFallenVoidgateInfo,
  SalvageFallenVoidgateResult,
  VoidgateDestinationEntry,
  VoidgateFabricationMaterialCheck,
  VoidgateFabricationMaterialCost,
  VoidgateFabricationStatus,
  VoidgateTransitResult,
} from './voidgates';

export {
  awardProgressionXp,
  COMMANDER_LEVEL_XP_THRESHOLDS,
  COMMANDER_SKILL_CATALOG,
  COMMANDER_SKILL_ORDER,
  computeCommanderBonuses,
  createInitialProgressionState,
  createInitialProgressionStateForLevel,
  getCommanderLevelInfo,
  getSkillLevelInfo,
  grantStateXp,
  MAX_COMMANDER_LEVEL,
  MAX_SKILL_LEVEL,
  SKILL_LEVEL_XP_THRESHOLDS,
};
export { computeCelestialProximityZoomScale };

export {
  createSectorHostiles,
  getHostileSpec,
  HOSTILE_ARCHETYPE_CATALOG,
  isSectorEligibleForRaiders,
  RAIDER_PATROL_BASE_CHANCE,
  RAIDER_PATROL_DEEP_CHANCE,
  SENTINEL_DRONE_POI_CHANCE,
  stepHostilesSimulation,
} from './hostiles';
export {
  createIdleWeaponRuntimeState,
  formatWeaponMountModeLabel,
  getWeaponSustainedDps,
  stepShipWeapons,
} from './weapons';
export {
  ASTEROID_NODE_REGEN_DURATION,
  createIdleMiningBeamState,
  isAsteroidNodeDepleted,
  MINING_BEAM_GIMBAL_HALF_ARC,
  MINING_BEAM_MAX_RANGE,
  MINING_EXTRACTION_CYCLE_DURATION,
} from './mining';
export {
  applySectorDiscovery,
  ensureSectorCached,
  getCurrentSector,
  getDiscoveryState,
  getOrGenerateSector,
  getOrGenerateSectorByKey,
  MAX_CACHED_SECTORS,
  pruneSectorCache,
} from './sectorCache';
export {
  boardHangarShip,
  renameHangarShip,
  renameHomeBaseStation,
  setAdminTestCruiserEnabled,
  setHangarShipLivery,
  setHomeBaseSystem,
  undockShip,
} from './hangar';
export {
  DEFAULT_SHIP_LIVERY_ID,
  getLiveryForMilestone,
  getShipLiverySpec,
  getStarterShipLiveryIds,
  getUnlockedShipLiveryIds,
  isShipLiveryUnlocked,
  isStarterShipLiveryId,
  SHIP_LIVERY_CATALOG,
} from './liveries';
export {
  clonePlayerIdentity,
  COMMANDER_CALLSIGN_MAX_LENGTH,
  COMMANDER_NAME_MAX_LENGTH,
  createDefaultPlayerIdentity,
  DEFAULT_EMPIRE_ACCENT_COLOR,
  DEFAULT_EMPIRE_PRIMARY_COLOR,
  deriveShortCode,
  EMBLEM_ICONS,
  EMBLEM_SHAPES,
  EMPIRE_COLOR_SWATCHES,
  EMPIRE_NAME_MAX_LENGTH,
  FLAGSHIP_NAME_MAX_LENGTH,
  formatFreeTraderGreeting,
  formatNpcOutpostGreeting,
  formatTransponderShipName,
  getPlayerOriginMeta,
  getPolityTypeSpec,
  HOME_STATION_NAME_MAX_LENGTH,
  isValidEmblemIconId,
  isValidEmblemShapeId,
  isValidPlayerOriginId,
  isValidPlayerPolityType,
  MOTTO_MAX_LENGTH,
  PLAYER_ORIGIN_CATALOG,
  POLITY_TYPE_CATALOG,
  randomizeCommander,
  randomizeEmpireName,
  randomizeFlagshipName,
  randomizeHeraldry,
  randomizeHomeStationName,
  randomizeMotto,
  randomizePlayerIdentity,
  resolvePlayerPrimaryColor,
  sanitizeEmpireHeraldry,
  sanitizePlayerIdentity,
  sanitizeShortCode,
  SHORT_CODE_MAX_LENGTH,
  SHORT_CODE_MIN_LENGTH,
  updatePlayerIdentity,
} from './identity';
export type { PlayerIdentityPatch } from './identity';
export {
  applyOriginInitialScanRadius,
  createOriginStarterSalvageLead,
  createOriginWarehouseInventory,
  DARK_CORE_TIER_3_4_HULLS,
  getOriginLoadoutSpec,
  ORIGIN_LOADOUT_CATALOG,
  resolveOriginStartingHull,
} from './origins';
export type { OriginLoadoutSpec } from './origins';
export {
  calculateHullRepairCost,
  canAffordHullRepair,
  formatDamageCauseLabel,
  getAvailableRepairItemCount,
  repairHangarShip,
  respawnShipAtHomeBase,
  triggerShipDestruction,
} from './health';
export {
  cancelRefineryJob,
  canRefineRecipe,
  formatRefineryDuration,
  getAvailableStationItemCount,
  getMaxRefinableBatches,
  getRefinedMaterialDef,
  getRefineryOutputDef,
  getRefineryJobBatchRemainingSeconds,
  getRefineryJobTotalRemainingSeconds,
  getRefineryRecipeById,
  isValidRefinedMaterialId,
  queueRefineryJob,
  REFINED_MATERIAL_REGISTRY,
  REFINERY_RECIPES,
  refineMaterial,
  tickRefineryJobs,
} from './refinery';
export {
  canAffordShipUpgrade,
  countAffordableUpgrades,
  getMaxPossibleUpgradeTiers,
  getNextUpgradeTier,
  getShipUpgradeLevel,
  getTotalInstalledUpgradeTiers,
  installShipUpgrade,
  MAX_SHIP_UPGRADE_TIER,
  SHIP_UPGRADE_CATALOG,
  SHIP_UPGRADE_ORDER,
} from './upgrades';
export {
  canAffordShipBlueprint,
  cancelShipyardJob,
  canQueueShipConstruction,
  countBuildableShipBlueprints,
  getShipBlueprint,
  getShipyardJobRemainingSeconds,
  isHullOwned,
  isHullUnderConstruction,
  queueShipConstruction,
  SHIPYARD_BLUEPRINTS,
  tickShipyardJobs,
} from './shipyard';
export {
  assignCrewSpecialist,
  computeCrewBonuses,
  createInitialCrewRoster,
  CREW_APPLICANT_BOARD_SIZE,
  CREW_ASSIGNABLE_DECKS,
  CREW_REFRESH_COST_CREDITS,
  dismissCrewSpecialist,
  generateCrewApplicantBoard,
  getCrewBerthCapacityForLevel,
  getCrewDreamMatchMultiplierForLevel,
  hireCrewSpecialist,
  MAX_CREW_PER_DECK,
  refreshCrewApplicants,
  sanitizeCrewRoster,
} from './crew';
export {
  cancelStationBuildJob,
  createInitialObservatoryState,
  createInitialStationColors,
  createInitialStationDecks,
  createInitialStationPowerAllocation,
  DEFAULT_STATION_DECK_COLORS,
  DEFAULT_STATION_PRIMARY_COLOR,
  evaluateDeckBuildOrUpgrade,
  getActiveStationBuildJob,
  getMissingPrerequisites,
  getNextDeckTierSpec,
  getObservatoryCooldownRemaining,
  getPowerBudgetForLevel,
  getStationBuildJobRemainingSeconds,
  getStationDeckLevel,
  getStationModifiers,
  isStationDeckUnlocked,
  MAX_CONCURRENT_STATION_BUILD_JOBS,
  MAX_POWER_PIPS_PER_TARGET,
  MAX_STATION_DECK_LEVEL,
  normalizeHexColor,
  POWER_GRID_TARGET_IDS,
  queueStationBuildJob,
  resetStationColors,
  resetStationPowerAllocation,
  resolveStationDeckColor,
  resolveStationPrimaryColor,
  runObservatorySweep,
  sanitizeObservatoryState,
  sanitizeStationBuildJobs,
  sanitizeStationColors,
  sanitizeStationDecks,
  sanitizeStationPowerAllocation,
  setStationDeckColor,
  setStationPowerAllocation,
  setStationPrimaryColor,
  STATION_COLOR_SWATCHES,
  STATION_DECK_CATALOG,
  tickStationBuildJobs,
} from './stationDecks';
export {
  createInitialUnlockedStationSkins,
  DEFAULT_STATION_SKIN_ID,
  equipStationSkin,
  getStationSkinSpec,
  isStationSkinUnlocked,
  isValidStationSkinId,
  purchaseStationSkin,
  resolveActiveStationSkinId,
  sanitizeStationSkinId,
  sanitizeUnlockedStationSkins,
  STATION_SKIN_CATALOG,
  STATION_SKIN_CREDIT_COST,
} from './stationSkins';
export type {
  StationSkinEquipResult,
  StationSkinPurchaseResult,
  StationSkinRunwayAnchor,
  StationSkinSpec,
  StationSkinStrobeAnchor,
} from './stationSkins';
export {
  buildGalacticRoute,
  clearGalacticRoute,
  getRouteGuidance,
  plotGalacticRoute,
  reconcileRouteAfterWarp,
} from './routing';
export {
  calculateTerritoryClaimCost,
  canAffordTerritoryClaim,
  canClaimTerritory,
  claimTerritorySystem,
  findNearestRespawnAnchor,
  getClaimedTerritoryAt,
  getClaimedTerritoryCount,
  getEffectiveSectorName,
  getNearestClaimedHexDistance,
  getResolvedOutpostPosition,
  getResolvedOutpostRelativeVelocity,
  isHomeCapitalSector,
  isSectorClaimed,
  renameClaimedCelestialBody,
  renameClaimedSector,
  renameClaimedTerritoryOutpost,
  resolveActiveSectorOutpost,
  sanitizeSectorName,
} from './territory';
export type {
  ClaimTerritoryResult,
  ResolvedSectorOutpost,
  TerritoryClaimMaterialCost,
  TerritoryClaimQuote,
} from './territory';
export {
  computeSalvageBlastDamage,
  findActiveSalvageTarget,
  stepSalvageSimulation,
} from './salvage';
export {
  abandonSurveyContract,
  acceptSurveyContract,
  claimSurveyContract,
  CONTRACT_BOARD_SIZE,
  formatContractCategoryLabel,
  formatContractTierLabel,
  formatCredits,
  generateContractBoard,
  getEffectiveContractRewardCredits,
  getPinnedOrFirstActiveContract,
  getUnlockedContractMaxTier,
  MAX_ACTIVE_CONTRACTS,
  refreshContractBoard,
  togglePinSurveyContract,
} from './contracts';
export {
  dismissSalvageLead,
  formatSalvageLeadKindLabel,
  getLeadHopsFrom,
  resolveSalvageLeadsOnArrival,
  tryDecodeSalvageLead,
} from './leads';
export {
  evaluateNewLogbookMilestones,
  getLogbookMilestoneBonuses,
  getSurveyMilestoneById,
} from './logbook';
export {
  formatSalvageHazardLabel,
  formatSalvagePoiKindName,
  formatSalvagePoiShortLabel,
  getSalvageItemDef,
  getSalvagePoiStatus,
  getSalvageTetherRange,
  isHazardousSalvage,
  isSalvagePoi,
  isSalvagePoiKind,
  isValidSalvageItemId,
  rollSalvageLoot,
  SALVAGE_CYCLE_DURATION,
  SALVAGE_ITEM_REGISTRY,
} from './salvageCatalog';

export const DEFAULT_SEED = 'HELIOS-265X';

export const MANEUVER_MAX_SPEED = 480;
export const CRUISE_MAX_SPEED = 1680; // Baseline Surveyor Cruise speed
export const DOCKING_MAX_REL_SPEED = 45;
const DOCKING_INPUT_THRESHOLD = 0.08;
const DOCKED_BERTH_MIN_DIST = 82;
const DOCKED_BERTH_MAX_DIST = 118;
const DOCKED_BERTH_TARGET_DIST = 96;

export interface CreateUniverseOptions {
  /** Include the Admin/OP Valkyrie Heavy Cruiser in the starter hangar (default false). */
  includeAdminTestCruiser?: boolean;
  /** Optional custom Player / Empire Identity applied at galaxy launch. */
  playerIdentity?: Partial<PlayerIdentity>;
}

/**
 * Creates a fresh deterministic unbounded UniverseState with lazy sparse sector caching.
 * Starts the player at (16, 16) marked 'VISITED' with orthogonal neighbors 'SCANNED'.
 */
export function createUniverseState(
  seedOrConfig: string | GalaxyConfig = DEFAULT_SEED,
  options?: CreateUniverseOptions,
): UniverseState {
  const galaxyConfig =
    typeof seedOrConfig === 'string'
      ? createDefaultGalaxyConfig(seedOrConfig)
      : sanitizeGalaxyConfig(seedOrConfig, DEFAULT_SEED);
  const globalSeed = galaxyConfig.seed;
  const playerIdentity = sanitizePlayerIdentity(options?.playerIdentity);
  const originLoadout = getOriginLoadoutSpec(playerIdentity.originId);

  const { nextDiscovery: baseDiscovery, nextSectors } = applySectorDiscovery(
    {},
    {},
    globalSeed,
    START_GRID_X,
    START_GRID_Y,
    galaxyConfig,
  );
  const nextDiscovery = applyOriginInitialScanRadius(
    baseDiscovery,
    START_GRID_X,
    START_GRID_Y,
    originLoadout.initialScanRadius,
  );

  const startSector = nextSectors[sectorKey(START_GRID_X, START_GRID_Y)];
  const startEcology = createSectorEcology(startSector, 0);
  const startPhenomena = createSectorPhenomenaState(startSector, 0);
  const starterHull = resolveOriginStartingHull(
    playerIdentity.originId,
    globalSeed,
  );
  const starterHangarShips = createStarterHangarShips(
    Boolean(options?.includeAdminTestCruiser),
    starterHull,
  );
  if (starterHangarShips.length > 0) {
    if (playerIdentity.starterLiveryId !== DEFAULT_SHIP_LIVERY_ID) {
      starterHangarShips[0].liveryId = playerIdentity.starterLiveryId;
    }
    if (playerIdentity.flagshipName) {
      starterHangarShips[0].customName = playerIdentity.flagshipName;
    }
  }
  const initialActiveShipId =
    starterHangarShips[0]?.id ?? DEFAULT_ACTIVE_SHIP_ID;
  const starterSpec = getActiveShipSpec(starterHangarShips, initialActiveShipId);
  const starterWarehouse = createOriginWarehouseInventory(
    playerIdentity.originId,
  );
  const starterLead = createOriginStarterSalvageLead({
    globalSeed,
    galaxyConfig,
    originId: playerIdentity.originId,
    startQ: START_GRID_X,
    startR: START_GRID_Y,
    discovery: nextDiscovery,
  });

  // Establish the player's starter Frontier Outpost in the spawn system automatically
  const homePlanetIndex = selectHomeOutpostPlanetIndex(startSector);
  const initialHomeBase: HomeBaseConfig | null =
    homePlanetIndex >= 0
      ? {
          q: START_GRID_X,
          r: START_GRID_Y,
          planetIndex: homePlanetIndex,
          stationName: playerIdentity.homeStationName ?? DEFAULT_STATION_NAME,
        }
      : null;

  const initialStationColors = createInitialStationColors();
  if (playerIdentity.heraldry.primaryColor !== DEFAULT_STATION_PRIMARY_COLOR) {
    initialStationColors.primaryColor = playerIdentity.heraldry.primaryColor;
  }

  let spawnX = 0;
  let spawnY = 2940;
  if (initialHomeBase) {
    const startOutpost = getSectorOutpost(startSector, initialHomeBase);
    const hostPlanet = startSector.planets[initialHomeBase.planetIndex];
    if (startOutpost && hostPlanet) {
      const outpostPos = getOutpostPosition(startOutpost, hostPlanet, 0);
      // Spawn just outside the docking ring so the Home Outpost is immediately in view
      spawnX = outpostPos.x + startOutpost.dockingRingRadius + 70;
      spawnY = outpostPos.y;
    }
  }

  return {
    globalSeed,
    galaxyConfig,
    playerIdentity,
    progression: createInitialProgressionStateForLevel(
      originLoadout.startingCommanderLevel ?? 1,
    ),
    lastLevelUpEvent: null,
    sectorSize: SECTOR_SIZE,
    halfSector: HALF_SECTOR,
    sectorHexRadius: SECTOR_HEX_RADIUS,
    sectorApothem: SECTOR_HEX_APOTHEM,
    worldTime: 0,
    currentGridX: START_GRID_X,
    currentGridY: START_GRID_Y,
    ship: {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrustLevel: 0,
      cruiseActive: false,
      cruiseToggled: false,
      speed: 0,
      cruiseCapMultiplier: 1,
      cruiseCapReason: 'NONE',
      gravityPullIntensity: 0,
      beamSweepGlow: 0,
      thermalHeat: 0,
      orbitSyncPlanetId: null,
      orbitSyncPlanetName: null,
      isDocked: false,
      dockedStationName: null,
      dockedStationKind: null,
      dockingCooldown: 0,
      hull: starterSpec.maxHull,
      maxHull: starterSpec.maxHull,
      cruiseFuel: starterSpec.maxCruiseFuel,
      maxCruiseFuel: starterSpec.maxCruiseFuel,
      shield: starterSpec.maxShield,
      maxShield: starterSpec.maxShield,
      shieldRegenCooldown: 0,
      impactDamageCooldown: 0,
      shieldHitFlash: 0,
      hullHitFlash: 0,
      activeHazardCause: null,
      isDestroyed: false,
      respawnTimer: 0,
      miningBeam: createIdleMiningBeamState(),
      scoop: createIdleScoopState(),
      weapons: createIdleWeaponRuntimeState(),
    },
    activeShipId: initialActiveShipId,
    hangarShips: starterHangarShips,
    outpostWarehouse: starterWarehouse,
    storedSpecimens: [],
    lastSpecimenCaptureEvent: null,
    specimenCapturedCounter: 0,
    credits: originLoadout.startingCredits,
    treasury: createInitialTreasuryState(),
    offeredContracts: generateContractBoard({
      globalSeed,
      revision: 0,
      completedContractsCount: 0,
      logbook: {},
      activeContracts: [],
    }),
    activeContracts: [],
    completedContractsCount: 0,
    contractBoardRevision: 0,
    lastContractEvent: null,
    salvageLeads: starterLead ? [starterLead] : [],
    lastSalvageLeadEvent: null,
    claimedLogbookMilestones: [],
    lastLogbookMilestoneEvent: null,
    refineryJobs: [],
    refineryCompletedCounter: 0,
    shipyardJobs: [],
    shipyardCompletedCounter: 0,
    lastShipyardCompletedEvent: null,
    stationDecks: createInitialStationDecks(),
    stationBuildJobs: [],
    stationBuildCompletedCounter: 0,
    lastStationBuildCompletedEvent: null,
    stationPowerAllocation: createInitialStationPowerAllocation(),
    observatoryState: createInitialObservatoryState(),
    hydroponicsState: createInitialHydroponicsState(),
    terrariumState: createInitialTerrariumState(),
    activePheromoneLure: null,
    stationColors: initialStationColors,
    activeStationSkinId: DEFAULT_STATION_SKIN_ID,
    unlockedStationSkins: createInitialUnlockedStationSkins(),
    crewRoster: createInitialCrewRoster(globalSeed),
    activeWaypoint: null,
    galacticRoute: null,
    lastRouteArrivalEvent: null,
    homeBase: initialHomeBase,
    claimedTerritories: {},
    planetaryColonies: {},
    colonyShuttles: [],
    customSectorNames: {},
    customBodyNames: {},
    lastDockingEvent: null,
    lastShipDeathEvent: null,
    shieldHitCounter: 0,
    hullHitCounter: 0,
    shieldDepletedCounter: 0,
    cruiseFuelDepletedCounter: 0,
    sectors: nextSectors,
    discovery: nextDiscovery,
    bookmarks: {},
    bioSightings: {},
    phenomenonSightings: {},
    scannedBodies: {},
    salvageStates: {},
    activeSalvageFuses: [],
    salvageBlastEffects: [],
    lastSalvageEvent: null,
    lastSalvageDetonationEvent: null,
    salvageFuseAlarmCounter: 0,
    logbook: {},
    discoveredVoidgates: {},
    salvagedVoidgateWrecks: {},
    gateCoresRecovered: 0,
    leisureState: createInitialLeisureState(),
    lastLotteryDrawEvent: null,
    lastVoidgateAwakenedEvent: null,
    lastGateCoreRecoveredEvent: null,
    lastVoidgateTransitEvent: null,
    scanner: createInitialScannerState(),
    ecology: startEcology,
    freeTraders: createInitialFreeTraders(globalSeed, galaxyConfig),
    npcFactions: createInitialNpcFactions(globalSeed, galaxyConfig),
    initializedNpcMacroRegions: [],
    playerSystemVessels: [],
    defencePlatforms: [],
    stationVitals: {},
    ambientNpcVessels: [],
    stationTraffic: createEmptyStationTrafficState(),
    hostiles: [],
    hostileAlertCounter: 0,
    hostileFireCounter: 0,
    hostileDestroyedCounter: 0,
    lastHostileDestroyedEvent: null,
    phenomenaState: startPhenomena,
    lastBioSightingEvent: null,
    lastPhenomenonSightingEvent: null,
    radarStaticIntensity: 0,
    bioPulseCounter: 0,
    emPulseCounter: 0,
    lastWarpEvent: null,
    lastWarpInterlockEvent: null,
    lastWarpGateBlockEvent: null,
    ambientSurgeWarning: false,
    ambientSurgeActive: false,
    ambientSurgeSheltered: false,
    ambientSurgeShelterName: null,
    warpFlashAlpha: 0,
    warpFlashDirection: null,
    warpFlashBlocked: false,
    cameraZoom: 1,
    cameraShake: 0,
    asteroidBumpCounter: 0,
    asteroidNodes: {},
    miningPickups: [],
    lastMiningHarvestEvent: null,
    miningNodeDepletedCounter: 0,
    miningCargoFullCounter: 0,
    miningCycleCounter: 0,
    weaponProjectiles: [],
    weaponImpacts: [],
    weaponFireCounter: 0,
    lastFiredWeaponKind: null,
    weaponImpactCounter: 0,
    weaponOverheatCounter: 0,
    particles: [],
    particleAccumulator: 0,
    eventCounter: 0,
  };
}

/**
 * Advances worldTime (and keeps any orbit-synced ship carried along with its parent planet)
 * while ship thrust and velocity stay frozen (e.g. while inspecting the live System Map).
 */
export function advanceWorldTimeOnly(
  state: UniverseState,
  rawDt: number,
): UniverseState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return state;

  const prevWorldTime = state.worldTime;
  const worldTime = prevWorldTime + dt;
  let { x, y } = state.ship;

  const activeSector = getCurrentSector(state);
  const resolvedOutpost = resolveActiveSectorOutpost(
    activeSector,
    state.homeBase,
    state.claimedTerritories,
  );
  if (state.ship.isDocked && resolvedOutpost) {
    const prevPos = getResolvedOutpostPosition(resolvedOutpost, prevWorldTime);
    const nextPos = getResolvedOutpostPosition(resolvedOutpost, worldTime);
    x += nextPos.x - prevPos.x;
    y += nextPos.y - prevPos.y;
  } else if (state.ship.orbitSyncPlanetId && !state.ship.cruiseActive) {
    const planet = activeSector.planets.find(
      (p) => p.id === state.ship.orbitSyncPlanetId,
    );
    if (planet) {
      const prevPos = getPlanetPosition(planet, prevWorldTime);
      const nextPos = getPlanetPosition(planet, worldTime);
      x += nextPos.x - prevPos.x;
      y += nextPos.y - prevPos.y;
    }
  }

  const ecoTick = updateSectorEcology(
    state.ecology,
    activeSector,
    { ...state.ship, x, y, speed: 0 },
    worldTime,
    dt,
  );

  const phenTick = updateSectorPhenomena(
    state.phenomenaState,
    activeSector,
    { ...state.ship, x, y, speed: 0 },
    worldTime,
    dt,
    true,
  );

  const nextMiningPickups: MiningPickupReadout[] = [];
  for (const readout of state.miningPickups) {
    const nextAge = readout.age + dt;
    if (nextAge < readout.maxAge) {
      nextMiningPickups.push({ ...readout, age: nextAge });
    }
  }

  const nextWorldOnly: UniverseState = {
    ...state,
    worldTime,
    ecology: ecoTick.nextEcology,
    phenomenaState: phenTick.nextState,
    miningPickups: nextMiningPickups,
    ship: {
      ...state.ship,
      x,
      y,
      miningBeam:
        state.ship.miningBeam.active || state.ship.miningBeam.intensity > 0
          ? createIdleMiningBeamState()
          : state.ship.miningBeam,
      scoop: state.ship.scoop?.active ? createIdleScoopState() : state.ship.scoop ?? createIdleScoopState(),
    },
  };
  return tickScannerRuntime(nextWorldOnly, dt);
}

export interface CruiseSafeModeCapResult {
  multiplier: number;
  reason: CruiseCapReason;
}

/**
 * Diegetic Safe-Mode proximity limiter for Cruise drive:
 * automatically throttles Cruise speed near stars/singularities, inside dense
 * asteroid belts, or when structural hull/shield reserves run critically low.
 * Higher hazard-rated hulls and upgraded sensors/thrusters soften the cap.
 */
export function computeCruiseSafeModeCap(params: {
  x: number;
  y: number;
  worldTime: number;
  sector: SectorData;
  spec: ShipSpec;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  sensorUpgradeTier?: number;
  thrusterUpgradeTier?: number;
}): CruiseSafeModeCapResult {
  const {
    x,
    y,
    worldTime,
    sector,
    spec,
    hull,
    maxHull,
    shield,
    maxShield,
    sensorUpgradeTier = 0,
    thrusterUpgradeTier = 0,
  } = params;

  const mitigation = Math.max(
    0,
    Math.min(
      0.5,
      (spec.hazardRating - 1) * 0.18 +
        (sensorUpgradeTier + thrusterUpgradeTier) * 0.05,
    ),
  );
  const floorMult = Math.min(
    1,
    (spec.maneuverMaxSpeed * 1.15) / Math.max(1, spec.cruiseMaxSpeed),
  );

  let multiplier = 1;
  let reason: CruiseCapReason = 'NONE';

  const applyCap = (candidate: number, candidateReason: CruiseCapReason) => {
    const clamped = Math.max(floorMult, Math.min(1, candidate));
    if (clamped < multiplier - 0.001) {
      multiplier = clamped;
      reason = candidateReason;
    }
  };

  // 1. Star & singularity proximity limiter
  for (const star of sector.stars) {
    const sPos = getStarPosition(star, worldTime);
    const dist = Math.hypot(x - sPos.x, y - sPos.y);
    const isExotic =
      star.objectKind === 'BLACK_HOLE' || star.objectKind === 'NEUTRON_STAR';
    const outerRadius = star.radius * (isExotic ? 4.0 : 3.0);
    const innerRadius = star.radius * (isExotic ? 1.6 : 1.4);
    if (dist < outerRadius) {
      const prox = Math.max(
        0,
        Math.min(1, 1 - (dist - innerRadius) / Math.max(1, outerRadius - innerRadius)),
      );
      if (prox > 0.05) {
        applyCap(1 - prox * 0.42 * (1 - mitigation), 'STAR_PROXIMITY');
      }
    }
  }

  // 2. Dense asteroid belt safe-passage throttle
  if (sector.asteroidBelts.length > 0) {
    const sysCenter = getSectorSystemCenter(sector);
    const rFromOrigin = Math.hypot(x - sysCenter.x, y - sysCenter.y);
    for (const belt of sector.asteroidBelts) {
      if (
        rFromOrigin >= belt.innerRadius - 60 &&
        rFromOrigin <= belt.outerRadius + 60
      ) {
        applyCap(1 - 0.34 * (1 - mitigation), 'ASTEROID_BELT');
        break;
      }
    }
  }

  // 3. Structural damage / emergency integrity limiter
  const hullRatio = maxHull > 0 ? hull / maxHull : 1;
  const shieldRatio = maxShield > 0 ? shield / maxShield : 1;
  if (hullRatio < 0.25 || (hullRatio < 0.4 && shieldRatio < 0.25)) {
    applyCap(1 - 0.35 * (1 - mitigation * 0.5), 'LOW_INTEGRITY');
  }

  return { multiplier, reason };
}

/**
 * Pure simulation update step.
 * Advances worldTime continuously; calculates all orbital positions deterministically
 * from initialAngle + worldTime * orbitSpeed.
 */
export function updateSimulation(
  state: UniverseState,
  rawDt: number,
  input: SimulationInput,
): UniverseState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const prevWorldTime = state.worldTime;
  const worldTime = prevWorldTime + dt;

  // Ship destruction sequence: drift briefly with explosion debris, then recover at Home Outpost
  if (state.ship.isDestroyed) {
    const nextTimer = Math.max(0, state.ship.respawnTimer - dt);
    const nextParticles: ExhaustParticle[] = [];
    for (const p of state.particles) {
      const nextLife = p.life + dt;
      if (nextLife < p.maxLife) {
        nextParticles.push({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          life: nextLife,
        });
      }
    }
    const destroyedState: UniverseState = {
      ...state,
      worldTime,
      cameraShake: Math.max(0, state.cameraShake - dt * 12),
      particles: nextParticles,
      ship: {
        ...state.ship,
        x: state.ship.x + state.ship.vx * dt,
        y: state.ship.y + state.ship.vy * dt,
        respawnTimer: nextTimer,
        hullHitFlash: Math.max(0, state.ship.hullHitFlash - dt * 1.6),
      },
    };
    if (nextTimer <= 0) {
      return respawnShipAtHomeBase(destroyedState);
    }
    return destroyedState;
  }

  const miningBeamFiring = Boolean(input.miningBeamHeld) && !state.ship.isDocked;

  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const maxCruiseFuel = activeSpec.maxCruiseFuel;
  let cruiseFuel = Math.max(
    0,
    Math.min(maxCruiseFuel, state.ship.cruiseFuel ?? maxCruiseFuel),
  );
  let cruiseFuelDepletedCounter = state.cruiseFuelDepletedCounter ?? 0;

  // Engaging the Mining Beam automatically drops out of Cruise for precision aiming
  let cruiseToggled = miningBeamFiring
    ? false
    : input.cruiseToggleJustPressed
      ? !state.ship.cruiseToggled
      : state.ship.cruiseToggled;
  let cruiseActive = !miningBeamFiring && (cruiseToggled || input.shiftBoostHeld);

  // Prevent Cruise from engaging when Cruise fuel is depleted; sub-light thrusters remain free
  if (cruiseFuel <= 0 && cruiseActive) {
    if (input.cruiseToggleJustPressed) {
      cruiseFuelDepletedCounter += 1;
    }
    cruiseToggled = false;
    cruiseActive = false;
  }

  // Sanitize input vector to unit disk
  let ix = input.moveX;
  let iy = input.moveY;
  const rawMag = Math.hypot(ix, iy);
  const inputMag = Math.min(1, rawMag);
  if (rawMag > 1) {
    ix /= rawMag;
    iy /= rawMag;
  }

  let { x, y, vx, vy, angle } = state.ship;
  const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);
  const effectiveSightingRangeMult =
    activeSpec.sightingRangeMultiplier * milestoneBonuses.scannerRangeMultiplier;
  let credits = state.credits;
  let activeContracts = state.activeContracts;
  let lastContractEvent = state.lastContractEvent;
  let salvageLeads = state.salvageLeads;
  let lastSalvageLeadEvent = state.lastSalvageLeadEvent;
  const activeSector = getCurrentSector(state);
  const resolvedOutpost = resolveActiveSectorOutpost(
    activeSector,
    state.homeBase,
    state.claimedTerritories,
  );
  const activeOutpost = resolvedOutpost?.outpost ?? null;
  const outpostPlanet = resolvedOutpost?.hostPlanet ?? undefined;

  const activeLeisureStation = resolveActiveSectorLeisureStation(
    activeSector,
    state.homeBase,
    state.npcFactions,
  );
  const leisurePlanet =
    activeLeisureStation && activeLeisureStation.planetIndex !== null
      ? activeSector.planets[activeLeisureStation.planetIndex]
      : undefined;

  let leisureState = state.leisureState ?? createInitialLeisureState();
  if (activeLeisureStation) {
    leisureState = recordLeisureStationDiscovery(
      leisureState,
      activeLeisureStation,
      worldTime,
      false,
    );
  }

  let isDocked = state.ship.isDocked;
  let dockedStationName = state.ship.dockedStationName;
  let dockedStationKind: 'PLAYER_OUTPOST' | 'LEISURE_STATION' | null = isDocked
    ? (state.ship.dockedStationKind ?? 'PLAYER_OUTPOST')
    : null;
  let dockingCooldown = Math.max(0, state.ship.dockingCooldown - dt);
  let lastDockingEvent: DockingEvent | null = state.lastDockingEvent;
  let eventCounter = state.eventCounter;

  // Release docking cleanly if station no longer exists in this sector, or if thrust / CRUISE engaged
  if (isDocked) {
    if (dockedStationKind === 'LEISURE_STATION') {
      if (!activeLeisureStation) {
        isDocked = false;
        dockedStationName = null;
        dockedStationKind = null;
        dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
      } else if (cruiseActive || inputMag > DOCKING_INPUT_THRESHOLD) {
        const releaseVel = getLeisureStationRelativeVelocity(
          activeLeisureStation,
          activeSector,
          prevWorldTime,
        );
        vx = releaseVel.x;
        vy = releaseVel.y;
        isDocked = false;
        dockedStationName = null;
        dockedStationKind = null;
        dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
        eventCounter += 1;
        lastDockingEvent = {
          id: eventCounter,
          docked: false,
          stationName: activeLeisureStation.name,
          stationKind: 'LEISURE_STATION',
        };
      }
    } else if (!resolvedOutpost || !activeOutpost) {
      isDocked = false;
      dockedStationName = null;
      dockedStationKind = null;
      dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
    } else if (cruiseActive || inputMag > DOCKING_INPUT_THRESHOLD) {
      const releaseVel = getResolvedOutpostRelativeVelocity(
        resolvedOutpost,
        prevWorldTime,
      );
      vx = releaseVel.x;
      vy = releaseVel.y;
      isDocked = false;
      dockedStationName = null;
      dockedStationKind = null;
      dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
      eventCounter += 1;
      lastDockingEvent = {
        id: eventCounter,
        docked: false,
        stationName: activeOutpost.stationName,
        stationKind: 'PLAYER_OUTPOST',
      };
    }
  }

  let orbitSyncPlanetId: string | null = null;
  let orbitSyncPlanetName: string | null = null;
  let gravityPullIntensity = 0;
  let targetBeamGlow = 0;
  let targetThermalHeat = 0;
  let blackHoleTidalStress = 0;
  let maxAsteroidImpactSpeed = 0;
  let asteroidImpactedThisFrame = false;
  let cameraShake = Math.max(0, state.cameraShake - dt * 16);
  let speed = Math.hypot(vx, vy);
  let asteroidBumpCounter = state.asteroidBumpCounter;

  if (
    isDocked &&
    dockedStationKind === 'LEISURE_STATION' &&
    activeLeisureStation
  ) {
    // Station-Keeping / Docked orbital lock: carry ship deterministically with Leisure Station
    const prevLeisurePos = getLeisureStationPosition(
      activeLeisureStation,
      activeSector,
      prevWorldTime,
    );
    const nextLeisurePos = getLeisureStationPosition(
      activeLeisureStation,
      activeSector,
      worldTime,
    );
    if (dt > 0) {
      x += nextLeisurePos.x - prevLeisurePos.x;
      y += nextLeisurePos.y - prevLeisurePos.y;

      const dx = x - nextLeisurePos.x;
      const dy = y - nextLeisurePos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < DOCKED_BERTH_MIN_DIST || dist > DOCKED_BERTH_MAX_DIST) {
        const bearing = dist > 0.5 ? Math.atan2(dy, dx) : angle + Math.PI;
        const settleT = 1 - Math.exp(-3.4 * dt);
        const nextDist = dist + (DOCKED_BERTH_TARGET_DIST - dist) * settleT;
        x = nextLeisurePos.x + Math.cos(bearing) * nextDist;
        y = nextLeisurePos.y + Math.sin(bearing) * nextDist;
      }
    }

    vx = 0;
    vy = 0;
    speed = 0;
    orbitSyncPlanetId = leisurePlanet?.id ?? null;
    orbitSyncPlanetName = leisurePlanet?.name ?? null;
    dockedStationName = activeLeisureStation.name;
  } else if (isDocked && resolvedOutpost && activeOutpost) {
    // Station-Keeping / Docked orbital lock: carry ship deterministically with Capital or Frontier Outpost
    const prevOutpostPos = getResolvedOutpostPosition(
      resolvedOutpost,
      prevWorldTime,
    );
    const nextOutpostPos = getResolvedOutpostPosition(
      resolvedOutpost,
      worldTime,
    );
    if (dt > 0) {
      x += nextOutpostPos.x - prevOutpostPos.x;
      y += nextOutpostPos.y - prevOutpostPos.y;

      // Gently settle into a crisp berth outside the station hull while preserving approach bearing
      const dx = x - nextOutpostPos.x;
      const dy = y - nextOutpostPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < DOCKED_BERTH_MIN_DIST || dist > DOCKED_BERTH_MAX_DIST) {
        const bearing = dist > 0.5 ? Math.atan2(dy, dx) : angle + Math.PI;
        const settleT = 1 - Math.exp(-3.4 * dt);
        const nextDist = dist + (DOCKED_BERTH_TARGET_DIST - dist) * settleT;
        x = nextOutpostPos.x + Math.cos(bearing) * nextDist;
        y = nextOutpostPos.y + Math.sin(bearing) * nextDist;
      }
    }

    vx = 0;
    vy = 0;
    speed = 0;
    orbitSyncPlanetId = outpostPlanet?.id ?? null;
    orbitSyncPlanetName = outpostPlanet?.name ?? null;
    dockedStationName = activeOutpost.stationName;
  } else {
    // Co-Moving Planetary Frame: when within a planet's local gravity sphere (or its outpost/leisure docking vicinity)
    // and Cruise is OFF, carry the ship smoothly with the planet's orbital displacement while preserving local flight.
    if (!cruiseActive && activeSector.planets.length > 0) {
      let bestDistSq = Infinity;
      let bestIndex = -1;
      for (let i = 0; i < activeSector.planets.length; i++) {
        const planet = activeSector.planets[i];
        const pPos = getPlanetPosition(planet, prevWorldTime);
        const dx = x - pPos.x;
        const dy = y - pPos.y;
        const distSq = dx * dx + dy * dy;
        const sphereR = planet.gravitySphereRadius;
        if (distSq <= sphereR * sphereR && distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIndex = i;
        }
      }

      // Ensure smooth co-moving frame across the full 220 u docking ring around the Home Outpost
      if (bestIndex < 0 && activeOutpost && outpostPlanet) {
        const oPos = getOutpostPosition(activeOutpost, outpostPlanet, prevWorldTime);
        const odx = x - oPos.x;
        const ody = y - oPos.y;
        const captureR = activeOutpost.dockingRingRadius + 90;
        if (odx * odx + ody * ody <= captureR * captureR) {
          bestIndex = activeOutpost.planetIndex;
        }
      }

      // Ensure smooth co-moving frame across the 220 u docking ring around a planet-orbiting Leisure Station
      if (
        bestIndex < 0 &&
        activeLeisureStation &&
        activeLeisureStation.planetIndex !== null &&
        leisurePlanet
      ) {
        const lPos = getLeisureStationPosition(
          activeLeisureStation,
          activeSector,
          prevWorldTime,
        );
        const ldx = x - lPos.x;
        const ldy = y - lPos.y;
        const captureR = activeLeisureStation.dockingRingRadius + 90;
        if (ldx * ldx + ldy * ldy <= captureR * captureR) {
          bestIndex = activeLeisureStation.planetIndex;
        }
      }

      if (bestIndex >= 0) {
        const syncedPlanet = activeSector.planets[bestIndex];
        orbitSyncPlanetId = syncedPlanet.id;
        orbitSyncPlanetName = syncedPlanet.name;
        if (dt > 0) {
          const prevPos = getPlanetPosition(syncedPlanet, prevWorldTime);
          const nextPos = getPlanetPosition(syncedPlanet, worldTime);
          x += nextPos.x - prevPos.x;
          y += nextPos.y - prevPos.y;
        }
      }
    }

    const activeOwnedForCap = getActiveOwnedShip(
      state.hangarShips,
      state.activeShipId,
    );
    const cruiseSafeCap = computeCruiseSafeModeCap({
      x,
      y,
      worldTime,
      sector: activeSector,
      spec: activeSpec,
      hull: state.ship.hull,
      maxHull: state.ship.maxHull,
      shield: state.ship.shield,
      maxShield: state.ship.maxShield,
      sensorUpgradeTier: activeOwnedForCap.upgrades?.SENSOR_ARRAY ?? 0,
      thrusterUpgradeTier: activeOwnedForCap.upgrades?.THRUSTER_DRIVE ?? 0,
    });
    const effectiveCruiseMaxSpeed = Math.round(
      activeSpec.cruiseMaxSpeed * cruiseSafeCap.multiplier,
    );
    const targetMaxSpeed = cruiseActive
      ? effectiveCruiseMaxSpeed
      : activeSpec.maneuverMaxSpeed;
    const accelRate = cruiseActive
      ? activeSpec.cruiseAccel
      : activeSpec.maneuverAccel;

    if (inputMag > 0.01) {
      const desiredAngle = Math.atan2(iy, ix);
      const diff = normalizeAngleDiff(desiredAngle, angle);
      const turnSpeed = cruiseActive
        ? activeSpec.cruiseTurnSpeed
        : activeSpec.maneuverTurnSpeed;
      const maxStep = turnSpeed * dt;
      if (Math.abs(diff) <= maxStep) {
        angle = desiredAngle;
      } else {
        angle += Math.sign(diff) * maxStep;
      }

      vx += ix * accelRate * dt;
      vy += iy * accelRate * dt;

      const damping = Math.exp(
        -(cruiseActive ? activeSpec.cruiseDamping : activeSpec.maneuverDamping) *
          dt,
      );
      const desiredVx = ix * targetMaxSpeed;
      const desiredVy = iy * targetMaxSpeed;
      vx = desiredVx + (vx - desiredVx) * damping;
      vy = desiredVy + (vy - desiredVy) * damping;
    } else {
      const coastDrag = Math.exp(
        -(cruiseActive
          ? activeSpec.cruiseCoastDrag
          : activeSpec.maneuverCoastDrag) * dt,
      );
      vx *= coastDrag;
      vy *= coastDrag;
      const ambientNow = evaluateAmbientSectorHazard(activeSector, worldTime);
      const ambientForcePending =
        ambientNow.surgeActive &&
        (activeSector.hazardProfile === 'GRAVITY_WELL' ||
          activeSector.hazardProfile === 'EXOTIC_RIFT');
      if (!ambientForcePending && Math.hypot(vx, vy) < 1.5) {
        vx = 0;
        vy = 0;
      }
    }

    // Gentle station-keeping stabilization while holding the Mining Beam on an active target without steering input
    if (
      miningBeamFiring &&
      inputMag < DOCKING_INPUT_THRESHOLD &&
      state.ship.miningBeam.active &&
      state.ship.miningBeam.extractionStatus === 'EXTRACTING' &&
      dt > 0
    ) {
      if (
        state.ship.miningBeam.impactKind === 'ASTEROID' &&
        state.ship.miningBeam.targetId
      ) {
        const lockedAst = findPhysicalAsteroidInSector(
          activeSector,
          state.ship.miningBeam.targetId,
        );
        if (lockedAst) {
          const prevAstPos = getAsteroidTransform(lockedAst.asteroid, prevWorldTime);
          const nextAstPos = getAsteroidTransform(lockedAst.asteroid, worldTime);
          x += nextAstPos.x - prevAstPos.x;
          y += nextAstPos.y - prevAstPos.y;
          const holdDamp = Math.exp(-4.8 * dt);
          vx *= holdDamp;
          vy *= holdDamp;
        }
      } else if (
        state.ship.miningBeam.impactKind === 'PLANET' &&
        state.ship.miningBeam.targetId
      ) {
        if (state.ship.miningBeam.targetId !== orbitSyncPlanetId) {
          const lockedPlanet = activeSector.planets.find(
            (p) => p.id === state.ship.miningBeam.targetId,
          );
          if (lockedPlanet) {
            const prevP = getPlanetPosition(lockedPlanet, prevWorldTime);
            const nextP = getPlanetPosition(lockedPlanet, worldTime);
            x += nextP.x - prevP.x;
            y += nextP.y - prevP.y;
          }
        }
        const skimDamp = Math.exp(-3.6 * dt);
        vx *= skimDamp;
        vy *= skimDamp;
      } else if (
        state.ship.miningBeam.impactKind === 'MOON' &&
        state.ship.miningBeam.targetId
      ) {
        for (const hostPlanet of activeSector.planets) {
          const lockedMoon = hostPlanet.moons.find(
            (m) => m.id === state.ship.miningBeam.targetId,
          );
          if (lockedMoon) {
            const prevP = getPlanetPosition(hostPlanet, prevWorldTime);
            const nextP = getPlanetPosition(hostPlanet, worldTime);
            const prevM = getMoonPosition(lockedMoon, prevP, prevWorldTime);
            const nextM = getMoonPosition(lockedMoon, nextP, worldTime);
            if (hostPlanet.id === orbitSyncPlanetId) {
              x += nextM.x - prevM.x - (nextP.x - prevP.x);
              y += nextM.y - prevM.y - (nextP.y - prevP.y);
            } else {
              x += nextM.x - prevM.x;
              y += nextM.y - prevM.y;
            }
            break;
          }
        }
        const skimDamp = Math.exp(-3.6 * dt);
        vx *= skimDamp;
        vy *= skimDamp;
      }
    }

    // Stellar & Exotic Gravity Wells (gentle bounded inverse-square pull),
    // Thermal Corona proximity, and Neutron Star relativistic beam sweep glow
    if (dt > 0 && activeSector.stars.length > 0) {
      for (const star of activeSector.stars) {
        const sPos = getStarPosition(star, worldTime);
        const dx = sPos.x - x;
        const dy = sPos.y - y;
        const dist = Math.hypot(dx, dy);

        if (
          star.gravityRadius > 0 &&
          star.gravityStrength > 0 &&
          dist < star.gravityRadius &&
          dist > 1
        ) {
          const isBlackHole = star.objectKind === 'BLACK_HOLE';
          const safeInnerRadius = isBlackHole
            ? star.radius * 2.15
            : star.radius * 1.18;
          const refDist = isBlackHole ? star.radius * 2.5 : star.radius * 1.85;
          const invSq = Math.min(1, (refDist * refDist) / (dist * dist));
          const edgeFade = Math.max(0, 1 - dist / star.gravityRadius);
          const pullFactor = invSq * (0.22 + 0.78 * edgeFade);
          gravityPullIntensity = Math.max(gravityPullIntensity, pullFactor);

          const nx = dx / dist;
          const ny = dy / dist;
          if (dist > safeInnerRadius) {
            // Gentle inverse-square pull, always comfortably escapable with thrusters
            const pullAccel = star.gravityStrength * pullFactor;
            vx += nx * pullAccel * dt;
            vy += ny * pullAccel * dt;
          } else {
            // Soft boundary cushion outside event horizon / photosphere
            x = sPos.x - nx * safeInnerRadius;
            y = sPos.y - ny * safeInnerRadius;
            const inwardSpeed = vx * nx + vy * ny;
            if (inwardSpeed > 0) {
              vx -= nx * inwardSpeed * 1.18;
              vy -= ny * inwardSpeed * 1.18;
            }
            // Gentle outward thermal/horizon push
            vx -= nx * 95 * dt;
            vy -= ny * 95 * dt;
            if (isBlackHole) {
              const tidalMult = star.tidalDamageScale ?? 1;
              blackHoleTidalStress = Math.max(blackHoleTidalStress, tidalMult);
            }
          }
          const tidalZoneFactor =
            star.singularityClass === 'SUPERMASSIVE'
              ? 1.55
              : star.singularityClass === 'MASSIVE'
                ? 1.38
                : 1.25;
          if (isBlackHole && dist <= safeInnerRadius * tidalZoneFactor) {
            const tidalProximity =
              1 -
              Math.max(0, dist - safeInnerRadius) /
                Math.max(1, safeInnerRadius * (tidalZoneFactor - 1));
            const tidalMult = star.tidalDamageScale ?? 1;
            blackHoleTidalStress = Math.max(
              blackHoleTidalStress,
              tidalProximity * tidalMult,
            );
          }
        }

        // Thermal corona proximity for luminous stars
        if (star.objectKind !== 'BLACK_HOLE') {
          const heatOuter = star.radius * 2.7;
          const heatInner = star.radius * 1.24;
          if (dist < heatOuter) {
            const heat = Math.max(
              0,
              Math.min(1, 1 - (dist - heatInner) / (heatOuter - heatInner)),
            );
            targetThermalHeat = Math.max(targetThermalHeat, heat);
          }
        }

        // Neutron Star rotating relativistic pulsar beam sweep
        if (
          star.objectKind === 'NEUTRON_STAR' &&
          star.beamRotationSpeed !== undefined &&
          star.beamInitialAngle !== undefined &&
          dist < 4200 &&
          dist > 1
        ) {
          const beamAngle =
            star.beamInitialAngle + worldTime * star.beamRotationSpeed;
          const shipAngleFromStar = Math.atan2(y - sPos.y, x - sPos.x);
          const d1 = Math.abs(normalizeAngleDiff(beamAngle, shipAngleFromStar));
          const d2 = Math.abs(
            normalizeAngleDiff(beamAngle + Math.PI, shipAngleFromStar),
          );
          const minBeamDiff = Math.min(d1, d2);
          const beamHalfWidth = 0.14;
          if (minBeamDiff < beamHalfWidth) {
            const angularStrength = 1 - minBeamDiff / beamHalfWidth;
            const distStrength = Math.max(0.2, 1 - dist / 4200);
            targetBeamGlow = Math.max(
              targetBeamGlow,
              angularStrength * distStrength,
            );
          }
        }
      }
    }

    // Class II–III ambient surge physical forces (applied before integration so
    // coast deadzone clamping cannot swallow them on low-velocity frames)
    if (dt > 0) {
      const surgeHazard = evaluateAmbientSectorHazard(activeSector, worldTime);
      if (
        surgeHazard.surgeActive &&
        (activeSector.hazardProfile === 'GRAVITY_WELL' ||
          activeSector.hazardProfile === 'EXOTIC_RIFT')
      ) {
        const surgeShelter = evaluateSurgeShelter(
          activeSector,
          x,
          y,
          isDocked,
          worldTime,
          state.npcFactions,
        );
        if (!surgeShelter.sheltered) {
          if (activeSector.hazardProfile === 'GRAVITY_WELL') {
            const distCenter = Math.hypot(x, y);
            if (distCenter > 220) {
              const pullAccel =
                (activeSector.hazardClass >= 3 ? 310 : 190) *
                surgeHazard.surgeIntensity;
              vx -= (x / distCenter) * pullAccel * dt;
              vy -= (y / distCenter) * pullAccel * dt;
              gravityPullIntensity = Math.max(
                gravityPullIntensity,
                0.35 + surgeHazard.surgeIntensity * 0.65,
              );
            }
          } else if (activeSector.hazardProfile === 'EXOTIC_RIFT') {
            const shearAccel =
              (activeSector.hazardClass >= 3 ? 210 : 130) *
              surgeHazard.surgeIntensity;
            vx += Math.sin(worldTime * 3.1 + activeSector.seed * 0.13) * shearAccel * dt;
            vy += Math.cos(worldTime * 2.3 + activeSector.seed * 0.19) * shearAccel * dt;
          }
        }
      }
    }

    // Smoothly rein in speed if exiting supercruise back into maneuvering mode
    speed = Math.hypot(vx, vy);
    if (speed > targetMaxSpeed) {
      const decelRate = 2400 * dt;
      const nextSpeed = Math.max(targetMaxSpeed, speed - decelRate);
      const scale = nextSpeed / speed;
      vx *= scale;
      vy *= scale;
      speed = nextSpeed;
    }

    x += vx * dt;
    y += vy * dt;

    // Physical Asteroid Belt collision deflection (drifting orbiting rock clusters)
    if (dt > 0 && activeSector.asteroidBelts.length > 0) {
      const sysCenter = getSectorSystemCenter(activeSector);
      const rFromOrigin = Math.hypot(x - sysCenter.x, y - sysCenter.y);
      let bumpedThisFrame = false;

      for (const belt of activeSector.asteroidBelts) {
        if (
          rFromOrigin < belt.innerRadius - 120 ||
          rFromOrigin > belt.outerRadius + 120
        ) {
          continue;
        }

        for (const ast of belt.asteroids) {
          const astTransform = getAsteroidTransform(ast, worldTime);
          const adx = x - astTransform.x;
          const ady = y - astTransform.y;
          const minSep = ast.radius + activeSpec.collisionRadius;
          const distSq = adx * adx + ady * ady;
          if (distSq < minSep * minSep) {
            const d = Math.sqrt(distSq) || 0.001;
            const nx = adx / d;
            const ny = ady / d;

            // Smoothly push outside physical rock radius
            x = astTransform.x + nx * minSep;
            y = astTransform.y + ny * minSep;

            // Subtle physical glancing deflection relative to asteroid orbital velocity
            const astAngle = ast.initialAngle + worldTime * ast.orbitSpeed;
            const astVx = -Math.sin(astAngle) * ast.orbitRadius * ast.orbitSpeed;
            const astVy = Math.cos(astAngle) * ast.orbitRadius * ast.orbitSpeed;
            const relVn = (vx - astVx) * nx + (vy - astVy) * ny;
            const impactSpeed = Math.max(0, -relVn);
            maxAsteroidImpactSpeed = Math.max(maxAsteroidImpactSpeed, impactSpeed);
            if (relVn < 0) {
              const bounceImpulse = -relVn * 1.48 + 48;
              vx += nx * bounceImpulse;
              vy += ny * bounceImpulse;
            } else {
              vx += nx * 36;
              vy += ny * 36;
            }
            speed = Math.hypot(vx, vy);
            cameraShake = Math.max(cameraShake, 3.6);
            if (!bumpedThisFrame) {
              bumpedThisFrame = true;
              asteroidImpactedThisFrame = true;
              asteroidBumpCounter += 1;
            }
          }
        }
      }
    }

    // Automatic Station-Keeping / Docking lock when inside the Docking Ring
    // with CRUISE OFF, low relative speed (< 45 u/s), and thrust idle
    if (
      dt > 0 &&
      !cruiseActive &&
      dockingCooldown <= 0 &&
      inputMag <= DOCKING_INPUT_THRESHOLD
    ) {
      if (resolvedOutpost && activeOutpost) {
        const outpostPos = getResolvedOutpostPosition(resolvedOutpost, worldTime);
        const distToOutpost = Math.hypot(x - outpostPos.x, y - outpostPos.y);
        if (distToOutpost <= activeOutpost.dockingRingRadius) {
          const outpostRelVel = getResolvedOutpostRelativeVelocity(
            resolvedOutpost,
            worldTime,
          );
          const relSpeed = Math.hypot(vx - outpostRelVel.x, vy - outpostRelVel.y);
          if (relSpeed < DOCKING_MAX_REL_SPEED) {
            isDocked = true;
            dockedStationName = activeOutpost.stationName;
            dockedStationKind = 'PLAYER_OUTPOST';
            vx = 0;
            vy = 0;
            speed = 0;
            orbitSyncPlanetId = outpostPlanet?.id ?? null;
            orbitSyncPlanetName = outpostPlanet?.name ?? null;
            eventCounter += 1;
            lastDockingEvent = {
              id: eventCounter,
              docked: true,
              stationName: activeOutpost.stationName,
              stationKind: 'PLAYER_OUTPOST',
            };
          }
        }
      }

      if (!isDocked && activeLeisureStation) {
        const leisurePos = getLeisureStationPosition(
          activeLeisureStation,
          activeSector,
          worldTime,
        );
        const distToLeisure = Math.hypot(x - leisurePos.x, y - leisurePos.y);
        if (distToLeisure <= activeLeisureStation.dockingRingRadius) {
          const leisureRelVel = getLeisureStationRelativeVelocity(
            activeLeisureStation,
            activeSector,
            worldTime,
          );
          const relSpeed = Math.hypot(vx - leisureRelVel.x, vy - leisureRelVel.y);
          if (relSpeed < DOCKING_MAX_REL_SPEED) {
            isDocked = true;
            dockedStationName = activeLeisureStation.name;
            dockedStationKind = 'LEISURE_STATION';
            vx = 0;
            vy = 0;
            speed = 0;
            orbitSyncPlanetId = leisurePlanet?.id ?? null;
            orbitSyncPlanetName = leisurePlanet?.name ?? null;
            leisureState = recordLeisureStationDiscovery(
              leisureState,
              activeLeisureStation,
              worldTime,
              true,
            );
            eventCounter += 1;
            lastDockingEvent = {
              id: eventCounter,
              docked: true,
              stationName: activeLeisureStation.name,
              stationKind: 'LEISURE_STATION',
            };
          }
        }
      }
    }
  }

  const beamSweepGlow =
    state.ship.beamSweepGlow +
    (targetBeamGlow - state.ship.beamSweepGlow) * Math.min(1, dt * 12);
  const thermalHeat =
    state.ship.thermalHeat +
    (targetThermalHeat - state.ship.thermalHeat) * Math.min(1, dt * 8);

  if (thermalHeat > 0.25 && dt > 0) {
    cameraShake = Math.max(cameraShake, (thermalHeat - 0.25) * 3.1);
  }

  // Autonomous Spaceborne Ecosystem tick (Void Leviathans, Corona Mantas, Asteroid Swarmers, Aether Jellies)
  let bioSightings = state.bioSightings;
  let lastBioSightingEvent: BioSightingEvent | null = state.lastBioSightingEvent;
  let radarStaticIntensity = Math.max(0, state.radarStaticIntensity - dt * 0.72);
  let bioPulseCounter = state.bioPulseCounter;
  let sectors = state.sectors;

  // Track cumulative flight distance odometer & Cruise fuel consumption on the active ship
  let hangarShips = state.hangarShips;
  const flightStepDist = !isDocked && dt > 0 ? Math.hypot(vx * dt, vy * dt) : 0;
  let cruiseFuelChanged = false;
  if (cruiseActive && flightStepDist > 0.01) {
    const prevFuel = cruiseFuel;
    cruiseFuel = Math.max(
      0,
      cruiseFuel - flightStepDist * CRUISE_FUEL_PER_WORLD_UNIT,
    );
    cruiseFuelChanged = cruiseFuel !== prevFuel;
    if (prevFuel > 0 && cruiseFuel <= 0) {
      cruiseFuel = 0;
      cruiseActive = false;
      cruiseToggled = false;
      cruiseFuelDepletedCounter += 1;
    }
  }
  if (flightStepDist > 0.01 || cruiseFuelChanged) {
    hangarShips = state.hangarShips.map((s) =>
      s.id === state.activeShipId
        ? {
            ...s,
            totalDistanceFlown: s.totalDistanceFlown + flightStepDist,
            cruiseFuel,
          }
        : s,
    );
  }

  const ecoResult = updateSectorEcology(
    state.ecology,
    activeSector,
    {
      ...state.ship,
      x,
      y,
      vx,
      vy,
      angle,
      speed,
      cruiseActive,
      cruiseToggled,
    },
    worldTime,
    dt,
    effectiveSightingRangeMult,
  );
  let ecology = ecoResult.nextEcology;

  // Apply gentle biological velocity nudges (Asteroid Swarmers / Aether Jelly shockwave repulsion)
  if (ecoResult.shipImpulseX !== 0 || ecoResult.shipImpulseY !== 0) {
    vx += ecoResult.shipImpulseX;
    vy += ecoResult.shipImpulseY;
    speed = Math.hypot(vx, vy);
  }

  // Apply gentle thrust/speed dampening when swarmed by provoked Asteroid Swarmers (cleared by CRUISE)
  if (ecoResult.thrustDampening > 0 && !cruiseActive && dt > 0) {
    const swarmerDrag = Math.exp(-ecoResult.thrustDampening * 3.4 * dt);
    vx *= swarmerDrag;
    vy *= swarmerDrag;
    speed = Math.hypot(vx, vy);
  }

  if (ecoResult.triggerRadarStatic) {
    radarStaticIntensity = 1.0;
    cameraShake = Math.max(cameraShake, 2.8);
  }
  if (ecoResult.bioPulseTriggered) {
    bioPulseCounter += 1;
  }

  // Log newly sighted rare spaceborne species (< 1,000 u) directly onto sector data & persistent bioSightings
  let currentSectorRef = activeSector;
  if (ecoResult.newlySightedSpecies.length > 0) {
    const mergedSightings = Array.from(
      new Set([...currentSectorRef.sightedSpecies, ...ecoResult.newlySightedSpecies]),
    );
    currentSectorRef = {
      ...currentSectorRef,
      sightedSpecies: mergedSightings,
    };
    sectors = {
      ...sectors,
      [currentSectorRef.key]: currentSectorRef,
    };
    bioSightings = {
      ...bioSightings,
      [currentSectorRef.key]: mergedSightings,
    };
    eventCounter += 1;
    lastBioSightingEvent = {
      id: eventCounter,
      sectorKey: currentSectorRef.key,
      sectorName: currentSectorRef.name,
      gridX: currentSectorRef.gridX,
      gridY: currentSectorRef.gridY,
      species: ecoResult.newlySightedSpecies[0],
    };
  }

  // Dynamic Cosmic Phenomena & Real-Time System Events tick (Comets, Solar Flares, EM Pulses, Sightings)
  let phenomenonSightings = state.phenomenonSightings;
  let lastPhenomenonSightingEvent: PhenomenonSightingEvent | null =
    state.lastPhenomenonSightingEvent;
  let emPulseCounter = state.emPulseCounter;

  const phenResult = updateSectorPhenomena(
    state.phenomenaState,
    currentSectorRef,
    {
      ...state.ship,
      x,
      y,
      vx,
      vy,
      angle,
      speed,
      cruiseActive,
      cruiseToggled,
    },
    worldTime,
    dt,
    false,
    effectiveSightingRangeMult,
  );
  let phenomenaState = phenResult.nextState;

  if (phenResult.shipImpulseX !== 0 || phenResult.shipImpulseY !== 0) {
    vx += phenResult.shipImpulseX;
    vy += phenResult.shipImpulseY;
    speed = Math.hypot(vx, vy);
  }
  if (phenResult.flareShake > 0) {
    cameraShake = Math.max(cameraShake, phenResult.flareShake);
  }
  if (phenResult.emShake > 0) {
    cameraShake = Math.max(cameraShake, phenResult.emShake);
  }
  if (phenResult.emPulseHitTriggered) {
    emPulseCounter += 1;
  }

  // Proximity sighting registration for Rare Cosmic Phenomena
  if (phenResult.newlySightedPhenomena.length > 0) {
    const newKinds = phenResult.newlySightedPhenomena.map((p) => p.kind);
    const mergedPhenSightings = Array.from(
      new Set([...currentSectorRef.sightedPhenomena, ...newKinds]),
    );
    currentSectorRef = {
      ...currentSectorRef,
      sightedPhenomena: mergedPhenSightings,
    };
    sectors = {
      ...sectors,
      [currentSectorRef.key]: currentSectorRef,
    };
    phenomenonSightings = {
      ...phenomenonSightings,
      [currentSectorRef.key]: mergedPhenSightings,
    };
    eventCounter += 1;
    lastPhenomenonSightingEvent = {
      id: eventCounter,
      sectorKey: currentSectorRef.key,
      sectorName: currentSectorRef.name,
      gridX: currentSectorRef.gridX,
      gridY: currentSectorRef.gridY,
      kind: phenResult.newlySightedPhenomena[0].kind,
      name: phenResult.newlySightedPhenomena[0].name,
    };
  }

  let {
    thrustLevel,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraZoom,
    particles,
    particleAccumulator,
    angularVelocity,
    brakingIntensity,
  } = stepParticlesAndCamera({
    state,
    dt,
    worldTime,
    currentSectorRef,
    activeSpec,
    isDocked,
    cruiseActive,
    inputMag,
    ix,
    iy,
    x,
    y,
    vx,
    vy,
    speed,
    angle,
  });

  // Check seamless 6-edge hexagonal boundary warping
  const warpResult = stepHexBoundaryWarp({
    state,
    worldTime,
    activeSpec,
    x,
    y,
    vx,
    vy,
    particles,
    orbitSyncPlanetId,
    orbitSyncPlanetName,
    isDocked,
    dockedStationName,
    dockingCooldown,
    sectors,
    bioSightings,
    phenomenonSightings,
    ecology,
    phenomenaState,
    radarStaticIntensity,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    credits,
    eventCounter,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraShake,
  });
  const {
    exitDir,
    didWarp,
    currentGridX,
    currentGridY,
    discovery,
    lastWarpEvent,
    lastWarpInterlockEvent,
    lastWarpGateBlockEvent,
    lastWarpGateWarningTime,
    disengageCruise,
    nextScannerState,
  } = warpResult;
  if (disengageCruise) {
    cruiseActive = false;
    cruiseToggled = false;
  }
  let { activeWaypoint, galacticRoute, lastRouteArrivalEvent } = warpResult;
  x = warpResult.x;
  y = warpResult.y;
  vx = warpResult.vx;
  vy = warpResult.vy;
  particles = warpResult.particles;
  orbitSyncPlanetId = warpResult.orbitSyncPlanetId;
  orbitSyncPlanetName = warpResult.orbitSyncPlanetName;
  isDocked = warpResult.isDocked;
  dockedStationName = warpResult.dockedStationName;
  if (!isDocked) {
    dockedStationKind = null;
  }
  dockingCooldown = warpResult.dockingCooldown;
  sectors = warpResult.sectors;
  ecology = warpResult.ecology;
  phenomenaState = warpResult.phenomenaState;
  radarStaticIntensity = warpResult.radarStaticIntensity;
  activeContracts = warpResult.activeContracts;
  lastContractEvent = warpResult.lastContractEvent;
  salvageLeads = warpResult.salvageLeads;
  lastSalvageLeadEvent = warpResult.lastSalvageLeadEvent;
  credits = warpResult.credits;
  eventCounter = warpResult.eventCounter;
  warpFlashAlpha = warpResult.warpFlashAlpha;
  warpFlashDirection = warpResult.warpFlashDirection;
  warpFlashBlocked = warpResult.warpFlashBlocked;
  cameraShake = warpResult.cameraShake;

  const currentBeamSector =
    sectors[sectorKey(currentGridX, currentGridY)] ?? activeSector;

  let npcFactions = state.npcFactions ?? [];
  let initializedNpcMacroRegions = state.initializedNpcMacroRegions ?? [];
  if (didWarp) {
    const outerSeed = seedOuterMacroRegionNpcFactions(
      state.globalSeed,
      state.galaxyConfig,
      currentGridX,
      currentGridY,
      npcFactions,
      initializedNpcMacroRegions,
    );
    if (outerSeed.macroRegionKey) {
      initializedNpcMacroRegions = [
        ...initializedNpcMacroRegions,
        outerSeed.macroRegionKey,
      ];
      if (outerSeed.addedFactions.length > 0) {
        npcFactions = [...npcFactions, ...outerSeed.addedFactions];
      }
    }
  }
  const stateWithNpcFactions =
    npcFactions === state.npcFactions
      ? state
      : { ...state, npcFactions, initializedNpcMacroRegions };

  const harvestResult = stepHarvestingAndSalvage({
    state: stateWithNpcFactions,
    dt,
    worldTime,
    exitDir,
    currentGridX,
    currentGridY,
    currentBeamSector,
    activeSpec,
    activeWaypoint,
    isDocked,
    cruiseActive,
    miningBeamHeld: Boolean(input.miningBeamHeld),
    x,
    y,
    vx,
    vy,
    speed,
    angle,
    orbitSyncPlanetId,
    discovery,
    ecology,
    hostiles: stateWithNpcFactions.hostiles,
    logbook: stateWithNpcFactions.logbook,
    phenomenaState,
    hangarShips,
    particles,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    galacticRoute,
    eventCounter,
    cameraShake,
    extractionMilestoneMultiplier: milestoneBonuses.extractionSpeedMultiplier,
    salvageMilestoneMultiplier: milestoneBonuses.salvageSpeedMultiplier,
  });
  vx = harvestResult.vx;
  vy = harvestResult.vy;
  speed = harvestResult.speed;
  cameraShake = harvestResult.cameraShake;
  eventCounter = harvestResult.eventCounter;
  hangarShips = harvestResult.hangarShips;
  particles = harvestResult.particles;
  ecology = harvestResult.ecology;
  activeContracts = harvestResult.activeContracts;
  lastContractEvent = harvestResult.lastContractEvent;
  salvageLeads = harvestResult.salvageLeads;
  lastSalvageLeadEvent = harvestResult.lastSalvageLeadEvent;
  galacticRoute = harvestResult.galacticRoute;
  const {
    asteroidNodes,
    lastMiningHarvestEvent,
    miningNodeDepletedCounter,
    miningCargoFullCounter,
    miningCycleCounter,
    nextMiningBeam,
    nextScoop,
    salvageStates,
    activeSalvageFuses,
    salvageBlastEffects,
    lastSalvageEvent,
    lastSalvageDetonationEvent,
    salvageFuseAlarmCounter,
    salvageBlastDamage,
    salvagedVoidgateWrecks,
    gateCoresRecovered,
    lastGateCoreRecoveredEvent,
    lastSpecimenCaptureEvent,
    specimenCapturedCounter,
  } = harvestResult;
  let { miningPickups } = harvestResult;

  const stateForCombat =
    harvestResult.hostiles === stateWithNpcFactions.hostiles
      ? stateWithNpcFactions
      : { ...stateWithNpcFactions, hostiles: harvestResult.hostiles };

  const combatResult = stepCombatAndSurvivability({
    state: stateForCombat,
    dt,
    worldTime,
    didWarp,
    exitDir,
    currentBeamSector,
    activeSpec,
    salvageStates,
    isDocked,
    weaponFireHeld: Boolean(input.weaponFireHeld),
    x,
    y,
    vx,
    vy,
    angle,
    particles,
    hangarShips,
    credits,
    eventCounter,
    cameraShake,
    asteroidImpactedThisFrame,
    maxAsteroidImpactSpeed,
    thermalHeat,
    flareShimmerIntensity: phenomenaState.flareShimmerIntensity,
    emInterferenceIntensity: phenomenaState.emInterferenceIntensity,
    beamSweepGlow,
    blackHoleTidalStress,
    salvageBlastDamage,
  });
  vx = combatResult.vx;
  vy = combatResult.vy;
  eventCounter = combatResult.eventCounter;
  hangarShips = combatResult.hangarShips;
  particles = combatResult.particles;
  credits = combatResult.credits;
  cameraShake = combatResult.cameraShake;
  for (let r = 0; r < combatResult.pickupReadouts.length; r++) {
    const addedPickup = appendMiningPickup(
      miningPickups,
      eventCounter,
      combatResult.pickupReadouts[r],
    );
    miningPickups = addedPickup.miningPickups;
    eventCounter = addedPickup.eventCounter;
  }
  const {
    weaponFireCounter,
    lastFiredWeaponKind,
    weaponImpactCounter,
    weaponOverheatCounter,
    hostileAlertCounter,
    hostileFireCounter,
    hostileDestroyedCounter,
    lastHostileDestroyedEvent,
    maxHull,
    maxShield,
    shield,
    shieldRegenCooldown,
    impactDamageCooldown,
    shieldHitFlash,
    hullHitFlash,
    activeHazardCause,
    shieldHitCounter,
    hullHitCounter,
    shieldDepletedCounter,
    fatalCause,
    ambientSurgeWarning,
    ambientSurgeActive,
    ambientSurgeSheltered,
    ambientSurgeShelterName,
  } = combatResult;
  let { hull, hullChanged } = combatResult;

  const stationFleetResult = stepStationAndFleet({
    state: stateWithNpcFactions,
    dt,
    worldTime,
    didWarp,
    currentGridX,
    currentGridY,
    x,
    y,
    isDocked,
    currentBeamSector,
    sectors,
    hangarShips,
    credits,
    eventCounter,
    hull,
    maxHull,
    hullChanged,
    refinerySpeedMilestoneMultiplier: milestoneBonuses.refinerySpeedMultiplier,
    defencePlatforms: combatResult.defencePlatforms,
    stationVitals: combatResult.stationVitals,
  });
  hangarShips = stationFleetResult.hangarShips;
  credits = stationFleetResult.credits;
  hull = stationFleetResult.hull;
  eventCounter = stationFleetResult.eventCounter;

  const lotteryTick = tickLotteryDraws({
    globalSeed: state.globalSeed,
    leisureState,
    worldTime,
    eventCounter,
    lastLotteryDrawEvent: state.lastLotteryDrawEvent ?? null,
  });
  leisureState = lotteryTick.leisureState;
  if (lotteryTick.creditsEarned > 0) {
    credits += lotteryTick.creditsEarned;
  }
  eventCounter = lotteryTick.eventCounter;
  const lastLotteryDrawEvent = lotteryTick.lastLotteryDrawEvent;
  const {
    freeTraders,
    playerSystemVessels,
    defencePlatforms,
    stationVitals,
    ambientNpcVessels,
    stationTraffic,
    lastNpcHailEvent,
    lastNpcHailTime,
    outpostWarehouse,
    refineryJobs,
    refineryCompletedCounter,
    shipyardJobs,
    shipyardCompletedCounter,
    lastShipyardCompletedEvent,
    stationDecks,
    stationBuildJobs,
    stationBuildCompletedCounter,
    lastStationBuildCompletedEvent,
    hydroponicsState,
    terrariumState,
    activePheromoneLure,
    planetaryColonies,
    colonyShuttles,
  } = stationFleetResult;

  let nextLogbook = harvestResult.logbook;
  if (
    lastHostileDestroyedEvent &&
    lastHostileDestroyedEvent !== state.lastHostileDestroyedEvent
  ) {
    const sectorOwnerForBounty = getNpcFactionClaimAt(
      npcFactions,
      currentGridX,
      currentGridY,
    );
    if (sectorOwnerForBounty) {
      npcFactions = adjustNpcFactionStanding(
        npcFactions,
        sectorOwnerForBounty.id,
        6,
      );
    }
    const faunaLogbookId = getFaunaArchetypeId(
      lastHostileDestroyedEvent.archetypeId,
    );
    if (faunaLogbookId) {
      const logSector =
        sectors[sectorKey(currentGridX, currentGridY)] ?? currentBeamSector;
      const recorded = recordLogbookDiscovery(nextLogbook, {
        archetypeId: faunaLogbookId,
        bodyId: lastHostileDestroyedEvent.hostileId,
        bodyName: lastHostileDestroyedEvent.name,
        sectorKey: logSector.key,
        sectorName: logSector.name,
        gridX: currentGridX,
        gridY: currentGridY,
        deposits: [],
        variantId: lastHostileDestroyedEvent.colorVariantId,
      });
      nextLogbook = recorded.nextLogbook;
    }
  }

  // --- Commander & Discipline XP Progression ---
  let nextProgression = state.progression ?? createInitialProgressionState();
  let nextLastLevelUpEvent = state.lastLevelUpEvent ?? null;
  const grantTickXp = (
    skillId: 'MINING' | 'COMBAT' | 'SALVAGE' | 'EXPLORATION' | 'ENGINEERING',
    amount: number,
  ) => {
    if (amount <= 0) return;
    const xpRes = awardProgressionXp({
      progression: nextProgression,
      skillId,
      amount,
      eventCounter,
      lastLevelUpEvent: nextLastLevelUpEvent,
    });
    nextProgression = xpRes.progression;
    eventCounter = xpRes.eventCounter;
    nextLastLevelUpEvent = xpRes.lastLevelUpEvent;
  };

  if (
    lastWarpEvent &&
    lastWarpEvent !== state.lastWarpEvent &&
    !lastWarpEvent.blocked &&
    lastWarpEvent.newlyDiscovered
  ) {
    grantTickXp('EXPLORATION', 18);
  }
  if (lastBioSightingEvent && lastBioSightingEvent !== state.lastBioSightingEvent) {
    grantTickXp('EXPLORATION', 22);
  }
  if (
    lastPhenomenonSightingEvent &&
    lastPhenomenonSightingEvent !== state.lastPhenomenonSightingEvent
  ) {
    grantTickXp('EXPLORATION', 22);
  }
  if (
    lastMiningHarvestEvent &&
    lastMiningHarvestEvent !== state.lastMiningHarvestEvent
  ) {
    const harvestXp = computeMiningHarvestXp(lastMiningHarvestEvent);
    grantTickXp('MINING', harvestXp);
    // Append subtle '+N XP' tag to the floating extraction pickup readout
    if (miningPickups.length > 0) {
      const lastIdx = miningPickups.length - 1;
      const tail = miningPickups[lastIdx];
      if (!tail.isWarning && tail.age === 0 && !tail.text.includes('XP')) {
        miningPickups = [
          ...miningPickups.slice(0, lastIdx),
          { ...tail, text: `${tail.text} · +${harvestXp} XP` },
        ];
      }
    }
  }
  if (lastSalvageEvent && lastSalvageEvent !== state.lastSalvageEvent) {
    grantTickXp('SALVAGE', computeSalvageCompletionXp(lastSalvageEvent));
  }
  if (
    lastSalvageLeadEvent &&
    lastSalvageLeadEvent !== state.lastSalvageLeadEvent
  ) {
    grantTickXp(
      'SALVAGE',
      lastSalvageLeadEvent.kind === 'DECODED' ? 15 : 35,
    );
  }
  if (
    lastHostileDestroyedEvent &&
    lastHostileDestroyedEvent !== state.lastHostileDestroyedEvent
  ) {
    grantTickXp('COMBAT', computeHostileDestroyedXp(lastHostileDestroyedEvent));
  }
  if (
    lastSpecimenCaptureEvent &&
    lastSpecimenCaptureEvent !== state.lastSpecimenCaptureEvent
  ) {
    const captureXp =
      lastSpecimenCaptureEvent.temperament === 'APEX_HOSTILE'
        ? 95
        : lastSpecimenCaptureEvent.temperament === 'TERRITORIAL'
          ? 55
          : 35;
    grantTickXp('EXPLORATION', captureXp);
  }
  if (refineryCompletedCounter > state.refineryCompletedCounter) {
    grantTickXp(
      'ENGINEERING',
      (refineryCompletedCounter - state.refineryCompletedCounter) * 8,
    );
  }
  if (shipyardCompletedCounter > state.shipyardCompletedCounter) {
    grantTickXp(
      'ENGINEERING',
      (shipyardCompletedCounter - state.shipyardCompletedCounter) * 45,
    );
  }
  if (stationBuildCompletedCounter > state.stationBuildCompletedCounter) {
    const tier = lastStationBuildCompletedEvent?.newLevel ?? 1;
    grantTickXp(
      'ENGINEERING',
      (stationBuildCompletedCounter - state.stationBuildCompletedCounter) *
        (25 + tier * 15),
    );
  }

  const stepped: UniverseState = {
    ...state,
    progression: nextProgression,
    lastLevelUpEvent: nextLastLevelUpEvent,
    logbook: nextLogbook,
    worldTime,
    currentGridX,
    currentGridY,
    hangarShips,
    outpostWarehouse,
    lastSpecimenCaptureEvent,
    specimenCapturedCounter,
    credits,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    refineryJobs,
    refineryCompletedCounter,
    shipyardJobs,
    shipyardCompletedCounter,
    lastShipyardCompletedEvent,
    stationDecks,
    stationBuildJobs,
    stationBuildCompletedCounter,
    lastStationBuildCompletedEvent,
    hydroponicsState,
    terrariumState,
    activePheromoneLure,
    activeWaypoint,
    galacticRoute,
    lastRouteArrivalEvent,
    lastDockingEvent,
    shieldHitCounter,
    hullHitCounter,
    shieldDepletedCounter,
    sectors,
    discovery,
    bioSightings,
    phenomenonSightings,
    salvageStates,
    activeSalvageFuses,
    salvageBlastEffects,
    lastSalvageEvent,
    lastSalvageDetonationEvent,
    salvageFuseAlarmCounter,
    salvagedVoidgateWrecks,
    gateCoresRecovered,
    leisureState,
    lastLotteryDrawEvent,
    lastGateCoreRecoveredEvent,
    scanner: nextScannerState,
    ecology,
    freeTraders,
    npcFactions,
    initializedNpcMacroRegions,
    playerSystemVessels,
    defencePlatforms,
    stationVitals,
    ambientNpcVessels,
    stationTraffic,
    planetaryColonies,
    colonyShuttles,
    lastNpcHailEvent,
    lastNpcHailTime,
    hostiles: combatResult.hostiles,
    hostileAlertCounter,
    hostileFireCounter,
    hostileDestroyedCounter,
    lastHostileDestroyedEvent,
    phenomenaState,
    lastBioSightingEvent,
    lastPhenomenonSightingEvent,
    radarStaticIntensity,
    bioPulseCounter,
    emPulseCounter,
    lastWarpEvent,
    lastWarpInterlockEvent,
    lastWarpGateBlockEvent,
    lastWarpGateWarningTime,
    ambientSurgeWarning,
    ambientSurgeActive,
    ambientSurgeSheltered,
    ambientSurgeShelterName,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraZoom,
    cameraShake,
    asteroidBumpCounter,
    asteroidNodes,
    miningPickups,
    lastMiningHarvestEvent,
    miningNodeDepletedCounter,
    miningCargoFullCounter,
    miningCycleCounter,
    weaponProjectiles: combatResult.weaponProjectiles,
    weaponImpacts: combatResult.weaponImpacts,
    weaponFireCounter,
    lastFiredWeaponKind,
    weaponImpactCounter,
    weaponOverheatCounter,
    particles,
    particleAccumulator,
    eventCounter,
    cruiseFuelDepletedCounter,
    ship: {
      x,
      y,
      vx,
      vy,
      angle,
      thrustLevel,
      cruiseActive,
      cruiseToggled,
      speed,
      ...(isDocked
        ? { cruiseCapMultiplier: 1, cruiseCapReason: 'NONE' as CruiseCapReason }
        : (() => {
            const owned = getActiveOwnedShip(hangarShips, state.activeShipId);
            const cap = computeCruiseSafeModeCap({
              x,
              y,
              worldTime,
              sector: activeSector,
              spec: activeSpec,
              hull,
              maxHull,
              shield,
              maxShield,
              sensorUpgradeTier: owned.upgrades?.SENSOR_ARRAY ?? 0,
              thrusterUpgradeTier: owned.upgrades?.THRUSTER_DRIVE ?? 0,
            });
            return {
              cruiseCapMultiplier: cap.multiplier,
              cruiseCapReason: cap.reason,
            };
          })()),
      angularVelocity,
      brakingIntensity,
      gravityPullIntensity,
      beamSweepGlow,
      thermalHeat: exitDir && activeWaypoint === null ? 0 : thermalHeat,
      orbitSyncPlanetId,
      orbitSyncPlanetName,
      isDocked,
      dockedStationName,
      dockedStationKind,
      dockingCooldown,
      hull,
      maxHull,
      cruiseFuel,
      maxCruiseFuel,
      shield,
      maxShield,
      shieldRegenCooldown,
      impactDamageCooldown,
      shieldHitFlash,
      hullHitFlash,
      activeHazardCause,
      isDestroyed: false,
      respawnTimer: 0,
      miningBeam: nextMiningBeam,
      scoop: nextScoop,
      weapons: combatResult.weaponsRuntime,
      passiveMiningEnabled: state.ship.passiveMiningEnabled,
    },
  };

  if (fatalCause !== null || hull <= 0) {
    return triggerShipDestruction(stepped, fatalCause ?? 'ASTEROID_IMPACT');
  }

  const afterScanner = dt > 0 ? tickScannerRuntime(stepped, dt) : stepped;
  return stepVoidgateProximity(afterScanner);
}

export {
  buildDefencePlatform,
  buyFromFreeTrader,
  buyFromNpcOutpost,
  canBuildDefencePlatform,
  canCommissionSystemVessel,
  canRepairDefencePlatform,
  canRepairStationVitals,
  canUpgradeDefencePlatform,
  commissionPlayerSystemVessel,
  DEFENCE_PLATFORM_ORBIT_RADIUS,
  DEFENCE_PLATFORM_TIERS,
  getDefencePatrolCap,
  getDefencePlatformPosition,
  getDefencePlatformRepairCost,
  getDefencePlatformsInSector,
  getDefencePlatformSlotCount,
  getFreeTradersInSector,
  getMaxPlayerPatrolVesselsPerSector,
  getMaxPlayerSystemVesselsPerSector,
  getNearestHailableFreeTrader,
  getNearestHailableNpcOutpost,
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcOutpostRepairQuote,
  getOrCreateStationVitals,
  getPlayerSystemVesselsInSector,
  getStationMaxVitals,
  getStationRepairCost,
  getTraderSellPriceForItem,
  harvestAllReadyHydroponicsBeds,
  harvestHydroponicsBed,
  isDefencePlatformActive,
  isDefencePlatformDisabled,
  isDefencePlatformOperational,
  isDefencePlatformUpgrading,
  isSectorClaimedByNpc,
  MAX_DEFENCE_PLATFORM_SLOTS,
  plantHydroponicsCrop,
  repairDefencePlatform,
  repairShipAtNpcOutpost,
  repairStationVitals,
  sellToFreeTrader,
  sellToNpcOutpost,
  SYSTEM_VESSEL_CATALOG,
  SYSTEM_VESSEL_ORDER,
  upgradeDefencePlatform,
  uprootHydroponicsBed,
};

export * from './colonies';



