import {
  AsteroidNodeRuntimeState,
  BioSightingEvent,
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
  SectorData,
  ShipDamageCause,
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
import { reconcileRouteAfterWarp } from './routing';
import {
  getResolvedOutpostPosition,
  getResolvedOutpostRelativeVelocity,
  resolveActiveSectorOutpost,
} from './territory';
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
import { getLogbookMilestoneBonuses } from './logbook';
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
  buyFromNpcOutpost,
  createInitialNpcFactions,
  getNearestHailableNpcOutpost,
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcOutpostRepairQuote,
  isSectorClaimedByNpc,
  repairShipAtNpcOutpost,
  sellToNpcOutpost,
} from './npcFactions';
import {
  applyWarehouseAdditions,
  canCommissionSystemVessel,
  commissionPlayerSystemVessel,
  createAmbientNpcVesselsForSector,
  getMaxPlayerSystemVesselsPerSector,
  getPlayerSystemVesselsInSector,
  SYSTEM_VESSEL_CATALOG,
  SYSTEM_VESSEL_ORDER,
  tickLocalSystemVessels,
} from './systemFleet';
import {
  createSectorHostiles,
  stepHostilesSimulation,
} from './hostiles';
import {
  createIdleWeaponRuntimeState,
  stepShipWeapons,
} from './weapons';
import {
  createInitialObservatoryState,
  createInitialStationColors,
  createInitialStationDecks,
  createInitialStationPowerAllocation,
  getStationModifiers,
  tickStationBuildJobs,
} from './stationDecks';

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
  getUnlockedShipLiveryIds,
  isShipLiveryUnlocked,
  SHIP_LIVERY_CATALOG,
} from './liveries';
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
const MAX_PARTICLES = 72;

export interface CreateUniverseOptions {
  /** Include the Admin/OP Valkyrie Heavy Cruiser in the starter hangar (default false). */
  includeAdminTestCruiser?: boolean;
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

  const { nextDiscovery, nextSectors } = applySectorDiscovery(
    {},
    {},
    globalSeed,
    START_GRID_X,
    START_GRID_Y,
    galaxyConfig,
  );

  const startSector = nextSectors[sectorKey(START_GRID_X, START_GRID_Y)];
  const startEcology = createSectorEcology(startSector, 0);
  const startPhenomena = createSectorPhenomenaState(startSector, 0);
  const starterHangarShips = createStarterHangarShips(
    Boolean(options?.includeAdminTestCruiser),
  );
  const starterSpec = getActiveShipSpec(starterHangarShips, DEFAULT_ACTIVE_SHIP_ID);

  // Establish the player's starter Frontier Outpost in the spawn system automatically
  const homePlanetIndex = selectHomeOutpostPlanetIndex(startSector);
  const initialHomeBase: HomeBaseConfig | null =
    homePlanetIndex >= 0
      ? {
          q: START_GRID_X,
          r: START_GRID_Y,
          planetIndex: homePlanetIndex,
          stationName: DEFAULT_STATION_NAME,
        }
      : null;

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
      gravityPullIntensity: 0,
      beamSweepGlow: 0,
      thermalHeat: 0,
      orbitSyncPlanetId: null,
      orbitSyncPlanetName: null,
      isDocked: false,
      dockedStationName: null,
      dockingCooldown: 0,
      hull: starterSpec.maxHull,
      maxHull: starterSpec.maxHull,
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
    activeShipId: DEFAULT_ACTIVE_SHIP_ID,
    hangarShips: starterHangarShips,
    outpostWarehouse: {},
    credits: 0,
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
    salvageLeads: [],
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
    stationColors: createInitialStationColors(),
    crewRoster: createInitialCrewRoster(globalSeed),
    activeWaypoint: null,
    galacticRoute: null,
    lastRouteArrivalEvent: null,
    homeBase: initialHomeBase,
    claimedTerritories: {},
    customSectorNames: {},
    lastDockingEvent: null,
    lastShipDeathEvent: null,
    shieldHitCounter: 0,
    hullHitCounter: 0,
    shieldDepletedCounter: 0,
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
    scanner: createInitialScannerState(),
    ecology: startEcology,
    freeTraders: createInitialFreeTraders(globalSeed, galaxyConfig),
    npcFactions: createInitialNpcFactions(globalSeed, galaxyConfig),
    playerSystemVessels: [],
    ambientNpcVessels: [],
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
 * Computes a subtle proximity camera zoom multiplier in [0.64..1.0] when the ship approaches
 * monumental main-sequence stars, black holes, or large Gas/Ice Giants so their grand scale
 * frames comfortably on both desktop and portrait mobile screens.
 */
export function computeCelestialProximityZoomScale(
  shipX: number,
  shipY: number,
  sector: SectorData,
  worldTime: number,
): number {
  let minScale = 1.0;

  for (let i = 0; i < sector.stars.length; i++) {
    const star = sector.stars[i];
    if (star.radius < 180 && star.objectKind !== 'BLACK_HOLE') continue;
    const pos = getStarPosition(star, worldTime);
    const dist = Math.hypot(shipX - pos.x, shipY - pos.y);
    const outerR = star.radius * 5.2;
    if (dist >= outerR) continue;
    const innerR = star.radius * 1.45;
    const raw = Math.max(
      0,
      Math.min(1, 1 - (dist - innerR) / Math.max(1, outerR - innerR)),
    );
    const smooth = raw * raw * (3 - 2 * raw);
    // Bigger stars (M-dwarf -> O-supergiant) ease camera out further so corona & horizon breathe
    const sizeNorm = Math.max(0, Math.min(1, (star.radius - 220) / 580));
    const maxPullOut = 0.16 + sizeNorm * 0.2;
    const scale = 1 - smooth * maxPullOut;
    if (scale < minScale) minScale = scale;
  }

  for (let i = 0; i < sector.planets.length; i++) {
    const planet = sector.planets[i];
    const isGiant =
      planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT';
    if (!isGiant && planet.radius < 120) continue;
    const pos = getPlanetPosition(planet, worldTime);
    const dist = Math.hypot(shipX - pos.x, shipY - pos.y);
    const ringBonus = planet.hasRings ? 1.25 : 1.0;
    const outerR = planet.radius * 5.2 * ringBonus;
    if (dist >= outerR) continue;
    const innerR = planet.radius * 1.55;
    const raw = Math.max(
      0,
      Math.min(1, 1 - (dist - innerR) / Math.max(1, outerR - innerR)),
    );
    const smooth = raw * raw * (3 - 2 * raw);
    const sizeNorm = Math.max(0, Math.min(1, (planet.radius - 120) / 90));
    const maxPullOut = 0.12 + sizeNorm * 0.08 + (planet.hasRings ? 0.05 : 0);
    const scale = 1 - smooth * maxPullOut;
    if (scale < minScale) minScale = scale;
  }

  return Math.max(0.64, Math.min(1.0, minScale));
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

  // Engaging the Mining Beam automatically drops out of Cruise for precision aiming
  const cruiseToggled = miningBeamFiring
    ? false
    : input.cruiseToggleJustPressed
      ? !state.ship.cruiseToggled
      : state.ship.cruiseToggled;
  const cruiseActive = !miningBeamFiring && (cruiseToggled || input.shiftBoostHeld);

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
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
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

  let isDocked = state.ship.isDocked;
  let dockedStationName = state.ship.dockedStationName;
  let dockingCooldown = Math.max(0, state.ship.dockingCooldown - dt);
  let lastDockingEvent: DockingEvent | null = state.lastDockingEvent;
  let eventCounter = state.eventCounter;

  // Release docking cleanly if outpost no longer exists in this sector, or if thrust / CRUISE engaged
  if (isDocked) {
    if (!resolvedOutpost || !activeOutpost) {
      isDocked = false;
      dockedStationName = null;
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
      dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
      eventCounter += 1;
      lastDockingEvent = {
        id: eventCounter,
        docked: false,
        stationName: activeOutpost.stationName,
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

  if (isDocked && resolvedOutpost && activeOutpost) {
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
    // Co-Moving Planetary Frame: when within a planet's local gravity sphere (or its outpost docking vicinity)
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

    const targetMaxSpeed = cruiseActive
      ? activeSpec.cruiseMaxSpeed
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
      if (Math.hypot(vx, vy) < 1.5) {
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
              blackHoleTidalStress = 1;
            }
          }
          if (isBlackHole && dist <= safeInnerRadius * 1.25) {
            const tidalProximity =
              1 -
              Math.max(0, dist - safeInnerRadius) /
                Math.max(1, safeInnerRadius * 0.25);
            blackHoleTidalStress = Math.max(blackHoleTidalStress, tidalProximity);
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
      const rFromOrigin = Math.hypot(x, y);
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
      resolvedOutpost &&
      activeOutpost &&
      !cruiseActive &&
      dockingCooldown <= 0 &&
      inputMag <= DOCKING_INPUT_THRESHOLD
    ) {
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
          };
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

  // Track cumulative flight distance odometer on the active ship
  let hangarShips = state.hangarShips;
  const flightStepDist = !isDocked && dt > 0 ? Math.hypot(vx * dt, vy * dt) : 0;
  if (flightStepDist > 0.01) {
    hangarShips = state.hangarShips.map((s) =>
      s.id === state.activeShipId
        ? { ...s, totalDistanceFlown: s.totalDistanceFlown + flightStepDist }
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

  // Smooth thrust visual level (0 while docked)
  const targetThrust = isDocked ? 0 : inputMag;
  const thrustLevel =
    state.ship.thrustLevel +
    (targetThrust - state.ship.thrustLevel) * Math.min(1, dt * 14);

  // Decay ceremonial sector warp burst (~0.65s duration for radial streaks & FOV pull/snap)
  let warpFlashAlpha = Math.max(0, state.warpFlashAlpha - dt * 1.55);
  let warpFlashDirection = state.warpFlashDirection;
  let warpFlashBlocked = state.warpFlashBlocked;
  if (warpFlashAlpha <= 0.001) {
    warpFlashAlpha = 0;
    warpFlashDirection = null;
  }

  // Pronounced smooth Cruise Zoom-Out scaled dynamically to the active hull's speed envelope
  const cruiseSpeedRatio = Math.min(1, speed / Math.max(1, activeSpec.cruiseMaxSpeed));
  const maneuverSpeedRatio = Math.min(
    1,
    speed / Math.max(1, activeSpec.maneuverMaxSpeed),
  );
  const cruiseZoomFloor =
    activeSpec.hullType === 'HEAVY_CRUISER'
      ? 0.48
      : activeSpec.hullType === 'AEGIS_CARTOGRAPHER' ||
          activeSpec.hullType === 'TITAN_HAULER'
        ? 0.5
        : activeSpec.hullType === 'MERIDIAN_CORVETTE'
          ? 0.51
          : 0.54;
  const baseTargetZoom = cruiseActive
    ? 0.68 - cruiseSpeedRatio * (0.68 - cruiseZoomFloor)
    : 1.0 - maneuverSpeedRatio * 0.06;
  const proximityZoomScale = computeCelestialProximityZoomScale(
    x,
    y,
    currentSectorRef,
    worldTime,
  );
  const targetZoom = Math.max(0.42, baseTargetZoom * proximityZoomScale);
  const zoomRate = cruiseActive ? 2.4 : 2.8;
  const cameraZoom =
    state.cameraZoom +
    (targetZoom - state.cameraZoom) * Math.min(1, dt * zoomRate);

  // Update exhaust, RCS, and hull-damage particles (deterministic turbulence using worldTime)
  let particles: ExhaustParticle[] = [];
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const nextLife = p.life - dt;
    if (nextLife > 0) {
      const dragRate =
        p.kind === 'SMOKE' ? 0.9 : p.kind === 'RCS' ? 3.2 : 1.8;
      particles.push({
        x: p.x + p.vx * dt,
        y: p.y + p.vy * dt,
        vx: p.vx * Math.exp(-dragRate * dt),
        vy: p.vy * Math.exp(-dragRate * dt),
        life: nextLife,
        maxLife: p.maxLife,
        size: p.size,
        cruise: p.cruise,
        tint: p.tint,
        ...(p.kind ? { kind: p.kind } : {}),
      });
    }
  }

  // Compute angular velocity & retro-braking intensity for cold-gas RCS puffs
  const angularVelocity =
    !isDocked && dt > 0
      ? normalizeAngleDiff(angle, state.ship.angle) / dt
      : 0;
  let brakingIntensity = 0;
  if (!isDocked && dt > 0 && state.ship.speed > 45) {
    const speedDropRate = (state.ship.speed - speed) / dt;
    const reverseThrustDot =
      inputMag > 0.15
        ? (ix * state.ship.vx + iy * state.ship.vy) /
          Math.max(1, state.ship.speed)
        : 0;
    const decelSignal = Math.max(0, (speedDropRate - 90) / 420);
    const reverseSignal =
      reverseThrustDot < -0.25 ? Math.min(1, (-reverseThrustDot - 0.25) / 0.65) : 0;
    brakingIntensity = Math.max(0, Math.min(1, Math.max(decelSignal, reverseSignal)));
  }

  let particleAccumulator = state.particleAccumulator;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  if (thrustLevel > 0.12 && dt > 0) {
    const ports = activeSpec.thrusterPorts;
    const portCount = Math.max(1, ports.length);
    const spawnRate = (cruiseActive ? 42 : 26) * (0.75 + portCount * 0.25);
    particleAccumulator += dt * spawnRate * thrustLevel;
    const particleTint: 'CYAN' | 'AMBER' | 'EMERALD' =
      activeSpec.plumeStyle === 'EMERALD_TRIPLE'
        ? 'EMERALD'
        : cruiseActive || activeSpec.plumeStyle === 'CYAN_TWIN'
          ? 'CYAN'
          : 'AMBER';
    while (particleAccumulator >= 1) {
      particleAccumulator -= 1;
      const port = ports[particles.length % portCount];
      const px = x + cosA * port.x - sinA * port.y;
      const py = y + sinA * port.x + cosA * port.y;
      const jitter = Math.sin(worldTime * 97.3 + particles.length * 1.7) * 0.18;
      const exhaustSpeed =
        (cruiseActive ? 430 : 220) *
        port.lengthScale *
        (0.8 + thrustLevel * 0.4);
      const backAngle = angle + Math.PI + jitter;
      const maxLife = cruiseActive ? 0.5 : 0.34;
      particles.push({
        x: px,
        y: py,
        vx: vx * 0.25 + Math.cos(backAngle) * exhaustSpeed,
        vy: vy * 0.25 + Math.sin(backAngle) * exhaustSpeed,
        life: maxLife,
        maxLife,
        size: (cruiseActive ? 5.0 : 3.4) * port.widthScale,
        cruise: cruiseActive,
        tint: particleTint,
        kind: 'EXHAUST',
      });
      if (particles.length > MAX_PARTICLES) {
        particles = particles.slice(particles.length - MAX_PARTICLES);
      }
    }
  } else {
    particleAccumulator = 0;
  }

  // Cold-gas RCS thruster puffs on bow/flanks when turning sharply or retro-braking
  if (!isDocked && dt > 0) {
    const rcsRadius = activeSpec.collisionRadius;
    const absTurn = Math.abs(angularVelocity);
    if (absTurn > 1.8 && Math.sin(worldTime * 54) > 0.35) {
      const turnDir = Math.sign(angularVelocity); // +1 CW (nose right/+Y), -1 CCW (nose left/-Y)
      // Bow thruster fires opposite the turn direction (-turnDir) on the bow flank
      const bowX = rcsRadius * 0.72;
      const bowY = -turnDir * rcsRadius * 0.52;
      const jetAngle = angle + (-turnDir * Math.PI * 0.5) + Math.sin(worldTime * 81) * 0.14;
      const rcsSpeed = 115 + Math.min(90, absTurn * 16);
      particles.push({
        x: x + cosA * bowX - sinA * bowY,
        y: y + sinA * bowX + cosA * bowY,
        vx: vx * 0.45 + Math.cos(jetAngle) * rcsSpeed,
        vy: vy * 0.45 + Math.sin(jetAngle) * rcsSpeed,
        life: 0.22,
        maxLife: 0.22,
        size: 2.3,
        cruise: false,
        kind: 'RCS',
      });
    }
    if (brakingIntensity > 0.28 && Math.sin(worldTime * 48 + 1.1) > 0.3) {
      const side = Math.sin(worldTime * 73) >= 0 ? 1 : -1;
      const bowX = rcsRadius * 0.78;
      const bowY = side * rcsRadius * 0.45;
      const jetAngle = angle + side * 0.28 + Math.sin(worldTime * 67) * 0.1;
      const rcsSpeed = 135 + brakingIntensity * 95;
      particles.push({
        x: x + cosA * bowX - sinA * bowY,
        y: y + sinA * bowX + cosA * bowY,
        vx: vx * 0.4 + Math.cos(jetAngle) * rcsSpeed,
        vy: vy * 0.4 + Math.sin(jetAngle) * rcsSpeed,
        life: 0.24,
        maxLife: 0.24,
        size: 2.5,
        cruise: false,
        kind: 'RCS',
      });
    }
  }

  // Visible hull damage venting smoke wisps & electrical sparks when hull < 50% / 25%
  const hullRatio = state.ship.hull / Math.max(1, state.ship.maxHull);
  if (hullRatio < 0.5 && dt > 0) {
    const critical = hullRatio < 0.25;
    const damageRadius = activeSpec.collisionRadius * 0.58;
    const smokeGate = critical ? 0.18 : 0.58;
    if (Math.sin(worldTime * (critical ? 39 : 23) + 0.7) > smokeGate) {
      const offsetX = Math.sin(worldTime * 19.3) * damageRadius * 0.7;
      const offsetY = Math.cos(worldTime * 27.1) * damageRadius * 0.65;
      const sx = x + cosA * offsetX - sinA * offsetY;
      const sy = y + sinA * offsetX + cosA * offsetY;
      const driftAngle = angle + Math.PI + Math.sin(worldTime * 31.7) * 0.85;
      const driftSpeed = 35 + (critical ? 35 : 18);
      particles.push({
        x: sx,
        y: sy,
        vx: vx * 0.3 + Math.cos(driftAngle) * driftSpeed,
        vy: vy * 0.3 + Math.sin(driftAngle) * driftSpeed,
        life: critical ? 0.78 : 0.62,
        maxLife: critical ? 0.78 : 0.62,
        size: critical ? 5.6 : 4.2,
        cruise: false,
        kind: 'SMOKE',
      });
    }
    const sparkGate = critical ? 0.45 : 0.78;
    if (Math.sin(worldTime * (critical ? 71 : 41) + 2.1) > sparkGate) {
      const offsetX = Math.cos(worldTime * 43.7) * damageRadius * 0.75;
      const offsetY = Math.sin(worldTime * 53.3) * damageRadius * 0.7;
      const sx = x + cosA * offsetX - sinA * offsetY;
      const sy = y + sinA * offsetX + cosA * offsetY;
      const sparkAngle = Math.sin(worldTime * 97.1) * Math.PI;
      const sparkSpeed = 95 + Math.abs(Math.cos(worldTime * 61.3)) * 120;
      particles.push({
        x: sx,
        y: sy,
        vx: vx * 0.5 + Math.cos(sparkAngle) * sparkSpeed,
        vy: vy * 0.5 + Math.sin(sparkAngle) * sparkSpeed,
        life: 0.28,
        maxLife: 0.28,
        size: critical ? 2.4 : 1.9,
        cruise: false,
        kind: 'SPARK',
      });
    }
    if (particles.length > MAX_PARTICLES) {
      particles = particles.slice(particles.length - MAX_PARTICLES);
    }
  }

  // Check seamless 6-edge hexagonal boundary warping
  let currentGridX = state.currentGridX;
  let currentGridY = state.currentGridY;
  let discovery = state.discovery;
  let lastWarpEvent: WarpEvent | null = state.lastWarpEvent;
  let lastWarpInterlockEvent: WarpInterlockBlockEvent | null =
    state.lastWarpInterlockEvent ?? null;
  let activeWaypoint = state.activeWaypoint;
  let galacticRoute = state.galacticRoute;
  let lastRouteArrivalEvent = state.lastRouteArrivalEvent;
  let didWarp = false;

  const exitDir: HexDirection | null = checkHexBoundaryCross(
    x,
    y,
    state.sectorHexRadius,
  );

  if (exitDir !== null) {
    const nextCoord = getHexNeighborInDirection(
      currentGridX,
      currentGridY,
      exitDir,
    );
    const nextKey = sectorKey(nextCoord.q, nextCoord.r);
    const peekTargetSector =
      sectors[nextKey] ??
      generateSector(
        state.globalSeed,
        nextCoord.q,
        nextCoord.r,
        state.galaxyConfig,
      );

    const canEnterTarget =
      Boolean(state.adminGodMode) ||
      canShipEnterHazardClass(
        activeSpec.hazardRating,
        peekTargetSector.hazardClass,
      );

    if (!canEnterTarget) {
      // Option A: Hard Warp Safety Interlock — bounce gently inside hex boundary
      const clamped = clampPointToHex(x, y, state.sectorHexRadius * 0.94);
      x = clamped.x;
      y = clamped.y;
      const distFromOrigin = Math.hypot(x, y);
      if (distFromOrigin > 1) {
        const nx = -x / distFromOrigin;
        const ny = -y / distFromOrigin;
        vx = vx * 0.25 + nx * 160;
        vy = vy * 0.25 + ny * 160;
      } else {
        vx *= -0.35;
        vy *= -0.35;
      }

      warpFlashAlpha = 0.85;
      warpFlashDirection = exitDir;
      warpFlashBlocked = true;
      cameraShake = Math.max(cameraShake, 3.0);

      if (
        !state.warpFlashBlocked ||
        !lastWarpInterlockEvent ||
        lastWarpInterlockEvent.targetQ !== nextCoord.q ||
        lastWarpInterlockEvent.targetR !== nextCoord.r
      ) {
        eventCounter += 1;
        lastWarpInterlockEvent = {
          id: eventCounter,
          targetQ: nextCoord.q,
          targetR: nextCoord.r,
          targetName: peekTargetSector.name,
          requiredClass: peekTargetSector.hazardClass,
          shipRating: activeSpec.hazardRating,
          hazardProfile: peekTargetSector.hazardProfile,
        };
      }
    } else {
      didWarp = true;
      const fromGridX = currentGridX;
      const fromGridY = currentGridY;
      currentGridX = nextCoord.q;
      currentGridY = nextCoord.r;

    const wrappedPos = wrapPositionAcrossHexEdge(
      x,
      y,
      exitDir,
      state.sectorHexRadius,
      HEX_WARP_INSET,
    );
    x = wrappedPos.x;
    y = wrappedPos.y;

    particles = [];
    activeWaypoint = null;
    orbitSyncPlanetId = null;
    orbitSyncPlanetName = null;
    isDocked = false;
    dockedStationName = null;
    dockingCooldown = 0;

    const { nextDiscovery, nextSectors, newlyDiscovered } =
      applySectorDiscovery(
        discovery,
        sectors,
        state.globalSeed,
        currentGridX,
        currentGridY,
        state.galaxyConfig,
      );
    discovery = nextDiscovery;
    sectors = pruneSectorCache(nextSectors, {
      currentGridX,
      currentGridY,
      homeBase: state.homeBase,
      claimedTerritories: state.claimedTerritories,
      bookmarks: state.bookmarks,
      bioSightings,
      phenomenonSightings,
    });

    const enteredKey = sectorKey(currentGridX, currentGridY);
    const persistedSightings = bioSightings[enteredKey];
    const persistedPhenSightings = phenomenonSightings[enteredKey];
    if (
      (persistedSightings &&
        persistedSightings.length > 0 &&
        sectors[enteredKey].sightedSpecies.length === 0) ||
      (persistedPhenSightings &&
        persistedPhenSightings.length > 0 &&
        sectors[enteredKey].sightedPhenomena.length === 0)
    ) {
      sectors[enteredKey] = {
        ...sectors[enteredKey],
        sightedSpecies:
          persistedSightings && persistedSightings.length > 0
            ? persistedSightings
            : sectors[enteredKey].sightedSpecies,
        sightedPhenomena:
          persistedPhenSightings && persistedPhenSightings.length > 0
            ? persistedPhenSightings
            : sectors[enteredKey].sightedPhenomena,
      };
    }

    const enteredSector = sectors[enteredKey];
    ecology = createSectorEcology(enteredSector, worldTime);
    phenomenaState = createSectorPhenomenaState(enteredSector, worldTime);
    radarStaticIntensity = 0;

    eventCounter += 1;
    lastWarpEvent = {
      id: eventCounter,
      direction: exitDir,
      fromGridX,
      fromGridY,
      toGridX: currentGridX,
      toGridY: currentGridY,
      sectorName: enteredSector.name,
      newlyDiscovered,
      blocked: false,
      timestamp: worldTime,
    };

    if (galacticRoute) {
      const reconciled = reconcileRouteAfterWarp(
        galacticRoute,
        currentGridX,
        currentGridY,
      );
      galacticRoute = reconciled.nextRoute;
      if (reconciled.arrived) {
        eventCounter += 1;
        lastRouteArrivalEvent = {
          id: eventCounter,
          targetQ: currentGridX,
          targetR: currentGridY,
          targetLabel: enteredSector.name,
        };
      }
    }

    // Advance active sector-survey contracts on newly discovered sectors
    const surveyContractRes = advanceContractsOnSectorVisit(
      activeContracts,
      enteredSector,
      newlyDiscovered,
      eventCounter,
      worldTime,
    );
    activeContracts = surveyContractRes.nextActiveContracts;
    eventCounter = surveyContractRes.nextEventCounter;
    if (surveyContractRes.completedEvent) {
      lastContractEvent = surveyContractRes.completedEvent;
    }

    // Resolve any active Salvage-Triggered Leads whose target sector we just reached
    const leadArrivalRes = resolveSalvageLeadsOnArrival({
      salvageLeads,
      arrivedQ: currentGridX,
      arrivedR: currentGridY,
      credits,
      eventCounter,
    });
    salvageLeads = leadArrivalRes.nextSalvageLeads;
    credits = leadArrivalRes.nextCredits;
    eventCounter = leadArrivalRes.nextEventCounter;
    if (leadArrivalRes.arrivedEvent) {
      lastSalvageLeadEvent = leadArrivalRes.arrivedEvent;
    }

    warpFlashAlpha = 1;
    warpFlashDirection = exitDir;
    warpFlashBlocked = false;
    cameraShake = 4.5;
    }
  }

  const nextScannerState = didWarp
    ? {
        ...state.scanner,
        activePulses: [],
        highlights: [],
      }
    : state.scanner;

  const currentBeamSector =
    sectors[sectorKey(currentGridX, currentGridY)] ?? activeSector;

  // Prune regenerated asteroid nodes & age floating pickup readouts (reset on sector warp)
  let asteroidNodes: Record<string, AsteroidNodeRuntimeState> = {};
  let miningPickups: MiningPickupReadout[] = [];
  if (exitDir === null) {
    let prunedAny = false;
    for (const [nodeId, nodeState] of Object.entries(state.asteroidNodes)) {
      if (
        nodeState.depletedAtWorldTime !== null &&
        worldTime - nodeState.depletedAtWorldTime >= ASTEROID_NODE_REGEN_DURATION
      ) {
        prunedAny = true;
      } else {
        asteroidNodes[nodeId] = nodeState;
      }
    }
    if (!prunedAny) {
      asteroidNodes = state.asteroidNodes;
    }

    for (const readout of state.miningPickups) {
      const nextAge = readout.age + dt;
      if (nextAge < readout.maxAge) {
        miningPickups.push({ ...readout, age: nextAge });
      }
    }
  }

  let lastMiningHarvestEvent: MiningHarvestEvent | null =
    state.lastMiningHarvestEvent;
  let miningNodeDepletedCounter = state.miningNodeDepletedCounter;
  let miningCargoFullCounter = state.miningCargoFullCounter;
  let miningCycleCounter = state.miningCycleCounter;

  const scannedSet = new Set(state.scannedBodies[currentBeamSector.key] ?? []);
  const miningBeamMaxRange = getShipMiningBeamRange(
    activeSpec,
    MINING_BEAM_MAX_RANGE,
  );
  const extractionSpeedMult =
    getShipExtractionSpeedMultiplier(activeSpec) *
    milestoneBonuses.extractionSpeedMultiplier;
  const rawMiningBeam =
    exitDir !== null
      ? createIdleMiningBeamState()
      : computeMiningBeamState(
          state.ship.miningBeam,
          Boolean(input.miningBeamHeld) && !isDocked,
          x,
          y,
          angle,
          activeSpec.hullType,
          currentBeamSector,
          activeWaypoint,
          asteroidNodes,
          scannedSet,
          worldTime,
          dt,
          miningBeamMaxRange,
        );

  let nextMiningBeam: MiningBeamState = rawMiningBeam;

  const pushMiningPickup = (readout: Omit<MiningPickupReadout, 'id' | 'age'>) => {
    eventCounter += 1;
    miningPickups = [
      ...miningPickups,
      {
        ...readout,
        id: eventCounter,
        age: 0,
      },
    ];
    if (miningPickups.length > MAX_MINING_PICKUPS) {
      miningPickups = miningPickups.slice(
        miningPickups.length - MAX_MINING_PICKUPS,
      );
    }
  };

  if (
    exitDir === null &&
    rawMiningBeam.active &&
    rawMiningBeam.hasImpact &&
    rawMiningBeam.targetId
  ) {
    const npcTerritoryOwner = getNpcFactionClaimAt(
      state.npcFactions,
      currentGridX,
      currentGridY,
    );
    if (npcTerritoryOwner) {
      nextMiningBeam = {
        ...rawMiningBeam,
        extractionProgress: 0,
        extractionStatus: 'TERRITORY_RESTRICTED',
        lockedTargetCyclesRemaining: null,
        lockedTargetMaxCycles: null,
      };
    } else {
    const resolved = resolveMiningTargetInfo(
      currentBeamSector,
      rawMiningBeam.targetId,
      rawMiningBeam.impactKind,
      scannedSet,
      asteroidNodes,
      worldTime,
    );

    if (!resolved.mineable) {
      nextMiningBeam = {
        ...rawMiningBeam,
        extractionProgress: 0,
        extractionStatus: resolved.status,
        lockedTargetCyclesRemaining: resolved.remainingCycles,
        lockedTargetMaxCycles: resolved.maxCycles,
      };
    } else {
      const activeShip =
        hangarShips.find((s) => s.id === state.activeShipId) ?? hangarShips[0];
      const fittableDeposits = activeShip
        ? resolved.deposits.filter(
            (dep) =>
              getShipFreeCapacityForItem(
                activeShip.cargo,
                activeSpec.cargoSlots,
                dep.resourceId,
              ) > 0,
          )
        : [];

      if (!activeShip || fittableDeposits.length === 0) {
        const newlyBlocked =
          state.ship.miningBeam.extractionStatus !== 'CARGO_FULL';
        if (newlyBlocked) {
          miningCargoFullCounter += 1;
          pushMiningPickup({
            x: x + (rawMiningBeam.endX - x) * 0.25,
            y: y + (rawMiningBeam.endY - y) * 0.25 - 24,
            text: 'CARGO HOLD FULL',
            accentColor: '#FB7185',
            maxAge: 2.0,
            isWarning: true,
          });
        }
        nextMiningBeam = {
          ...rawMiningBeam,
          extractionProgress: 0,
          extractionStatus: 'CARGO_FULL',
          lockedTargetCyclesRemaining: resolved.remainingCycles,
          lockedTargetMaxCycles: resolved.maxCycles,
        };
      } else {
        const sameTarget =
          state.ship.miningBeam.active &&
          state.ship.miningBeam.extractionStatus === 'EXTRACTING' &&
          state.ship.miningBeam.targetId === rawMiningBeam.targetId;
        const baseProgress = sameTarget
          ? state.ship.miningBeam.extractionProgress
          : 0;
        let nextProgress =
          baseProgress +
          (dt * extractionSpeedMult) / MINING_EXTRACTION_CYCLE_DURATION;
        let nextStatus: MiningExtractionStatus = 'EXTRACTING';
        let nextCyclesRemaining = resolved.remainingCycles;

        if (nextProgress >= 1.0) {
          miningCycleCounter += 1;
          const rolled = rollRichnessWeightedDeposit(
            fittableDeposits,
            miningCycleCounter,
            rawMiningBeam.targetId,
          );
          const { nextCargo, added } = addItemToShipHold(
            activeShip.cargo,
            activeSpec.cargoSlots,
            rolled.deposit.resourceId,
            rolled.quantity,
          );

          if (added > 0) {
            // Strictly immutable update to ONLY the active ship's cargo array
            hangarShips = hangarShips.map((s) =>
              s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
            );
            const itemDef = getInventoryItemDef(rolled.deposit.resourceId);
            const resDef = RESOURCE_REGISTRY[rolled.deposit.resourceId];
            const itemName = itemDef?.name ?? resDef?.name ?? rolled.deposit.resourceId;
            const accentColor =
              resDef?.accentColor ?? itemDef?.accentColor ?? '#FBBF24';

            const minedPlanet =
              rawMiningBeam.impactKind === 'PLANET'
                ? currentBeamSector.planets.find(
                    (p) => p.id === rawMiningBeam.targetId,
                  )
                : undefined;

            eventCounter += 1;
            lastMiningHarvestEvent = {
              id: eventCounter,
              itemId: rolled.deposit.resourceId,
              itemName,
              quantity: added,
              targetName: resolved.targetName,
              accentColor,
              context: {
                sourceKind:
                  rawMiningBeam.impactKind === 'PLANET'
                    ? 'PLANET'
                    : rawMiningBeam.impactKind === 'MOON'
                      ? 'MOON'
                      : 'ASTEROID_BELT',
                ...(minedPlanet ? { planetCategory: minedPlanet.category } : {}),
                regionKind: currentBeamSector.regionKind,
              },
            };

            const miningContractRes = advanceContractsOnHarvest(
              activeContracts,
              lastMiningHarvestEvent,
              eventCounter,
              worldTime,
            );
            activeContracts = miningContractRes.nextActiveContracts;
            eventCounter = miningContractRes.nextEventCounter;
            if (miningContractRes.completedEvent) {
              lastContractEvent = miningContractRes.completedEvent;
            }

            pushMiningPickup({
              x: x + (rawMiningBeam.endX - x) * 0.36,
              y: y + (rawMiningBeam.endY - y) * 0.36 - 18,
              text: `+${added} ${itemName}`,
              accentColor,
              maxAge: 1.75,
            });

            if (resolved.isAsteroidNode && resolved.maxCycles !== null) {
              const updatedRemaining = Math.max(
                0,
                (resolved.remainingCycles ?? resolved.maxCycles) - 1,
              );
              const depletedNow = updatedRemaining <= 0;
              asteroidNodes = {
                ...asteroidNodes,
                [rawMiningBeam.targetId]: {
                  remainingCycles: updatedRemaining,
                  depletedAtWorldTime: depletedNow ? worldTime : null,
                },
              };
              nextCyclesRemaining = updatedRemaining;
              if (depletedNow) {
                miningNodeDepletedCounter += 1;
                nextProgress = 0;
                nextStatus = 'DEPLETED';
                pushMiningPickup({
                  x: rawMiningBeam.endX,
                  y: rawMiningBeam.endY - 14,
                  text: 'NODE DEPLETED',
                  accentColor: '#94A3B8',
                  maxAge: 1.45,
                });
              } else {
                nextProgress = Math.max(0, nextProgress - 1.0);
              }
            } else {
              nextProgress = Math.max(0, nextProgress - 1.0);
            }

            // Re-check if active ship's cargo hold is now full for all deposits on this target
            if (nextStatus === 'EXTRACTING') {
              const stillFits = resolved.deposits.some(
                (dep) =>
                  getShipFreeCapacityForItem(
                    nextCargo,
                    activeSpec.cargoSlots,
                    dep.resourceId,
                  ) > 0,
              );
              if (!stillFits) {
                nextStatus = 'CARGO_FULL';
                nextProgress = 0;
                miningCargoFullCounter += 1;
                pushMiningPickup({
                  x: x + (rawMiningBeam.endX - x) * 0.25,
                  y: y + (rawMiningBeam.endY - y) * 0.25 - 38,
                  text: 'CARGO HOLD FULL',
                  accentColor: '#FB7185',
                  maxAge: 2.0,
                  isWarning: true,
                });
              }
            }
          } else {
            nextStatus = 'CARGO_FULL';
            nextProgress = 0;
            miningCargoFullCounter += 1;
          }
        }

        nextMiningBeam = {
          ...rawMiningBeam,
          extractionProgress: Math.min(1, Math.max(0, nextProgress)),
          extractionStatus: nextStatus,
          lockedTargetCyclesRemaining: nextCyclesRemaining,
          lockedTargetMaxCycles: resolved.maxCycles,
        };
      }
    }
    }
  }

  // Interactive Derelicts & Salvage POIs: Salvage Tether, Volatile/Booby-Trap Fuses & Detonations
  let salvageStates = state.salvageStates ?? {};
  let activeSalvageFuses =
    exitDir !== null ? [] : (state.activeSalvageFuses ?? []);
  let salvageBlastEffects =
    exitDir !== null ? [] : (state.salvageBlastEffects ?? []);
  let lastSalvageEvent = state.lastSalvageEvent ?? null;
  let lastSalvageDetonationEvent = state.lastSalvageDetonationEvent ?? null;
  let salvageFuseAlarmCounter = state.salvageFuseAlarmCounter ?? 0;
  let salvageBlastDamage = 0;
  let activeSalvageScoop: typeof state.ship.scoop | null = null;

  if (exitDir === null && dt > 0) {
    const salvageRes = stepSalvageSimulation({
      globalSeed: state.globalSeed,
      sector: currentBeamSector,
      prevScoop: state.ship.scoop ?? createIdleScoopState(),
      shipX: x,
      shipY: y,
      isDocked,
      cruiseActive,
      miningBeamActive: nextMiningBeam.active,
      hangarShips,
      activeShipId: state.activeShipId,
      cargoSlots: activeSpec.cargoSlots,
      extractionSpeedMultiplier:
        extractionSpeedMult * milestoneBonuses.salvageSpeedMultiplier,
      salvageStates,
      activeSalvageFuses,
      salvageBlastEffects,
      eventCounter,
      miningCargoFullCounter,
      salvageFuseAlarmCounter,
      dt,
    });

    activeSalvageScoop = salvageRes.salvageScoop;
    hangarShips = salvageRes.hangarShips;
    salvageStates = salvageRes.salvageStates;
    activeSalvageFuses = salvageRes.activeSalvageFuses;
    salvageBlastEffects = salvageRes.salvageBlastEffects;
    eventCounter = salvageRes.eventCounter;
    miningCargoFullCounter = salvageRes.miningCargoFullCounter;
    salvageFuseAlarmCounter = salvageRes.salvageFuseAlarmCounter;
    if (salvageRes.completionEvent) {
      lastSalvageEvent = salvageRes.completionEvent;

      // Advance active salvage contracts
      const salvageContractRes = advanceContractsOnSalvage(
        activeContracts,
        salvageRes.completionEvent,
        eventCounter,
        worldTime,
      );
      activeContracts = salvageContractRes.nextActiveContracts;
      eventCounter = salvageContractRes.nextEventCounter;
      if (salvageContractRes.completedEvent) {
        lastContractEvent = salvageContractRes.completedEvent;
      }

      // Decode a multi-hop Salvage Lead / Distress Signal and auto-plot via routing.ts when idle
      const decodedLeadRes = tryDecodeSalvageLead({
        globalSeed: state.globalSeed,
        galaxyConfig: state.galaxyConfig,
        currentGridX,
        currentGridY,
        discovery,
        salvageLeads,
        galacticRoute,
        salvageEvent: salvageRes.completionEvent,
        worldTime,
        eventCounter,
      });
      salvageLeads = decodedLeadRes.nextSalvageLeads;
      galacticRoute = decodedLeadRes.nextGalacticRoute;
      eventCounter = decodedLeadRes.nextEventCounter;
      if (decodedLeadRes.leadEvent) {
        lastSalvageLeadEvent = decodedLeadRes.leadEvent;
      }
    }
    if (salvageRes.detonationEvent) {
      lastSalvageDetonationEvent = salvageRes.detonationEvent;
    }
    for (const readout of salvageRes.pickupReadouts) {
      pushMiningPickup(readout);
    }
    if (salvageRes.blastParticles.length > 0) {
      particles = [...particles, ...salvageRes.blastParticles];
      if (particles.length > MAX_PARTICLES) {
        particles = particles.slice(particles.length - MAX_PARTICLES);
      }
    }
    if (salvageRes.cameraShakeBoost > 0) {
      cameraShake = Math.max(cameraShake, salvageRes.cameraShakeBoost);
    }
    if (salvageRes.knockbackVx !== 0 || salvageRes.knockbackVy !== 0) {
      vx += salvageRes.knockbackVx;
      vy += salvageRes.knockbackVy;
      speed = Math.hypot(vx, vy);
    }
    salvageBlastDamage = salvageRes.shipBlastDamage;

    // Nearby derelict detonations startle Asteroid Swarmer nests
    if (
      salvageRes.detonationPoints.length > 0 &&
      ecology.swarmerClusters.length > 0
    ) {
      let provokedAny = false;
      const nextSwarmers = ecology.swarmerClusters.map((cluster) => {
        if (cluster.provoked) return cluster;
        const nearBlast = salvageRes.detonationPoints.some(
          (pt) => Math.hypot(cluster.nestX - pt.x, cluster.nestY - pt.y) <= 950,
        );
        if (!nearBlast) return cluster;
        provokedAny = true;
        return { ...cluster, provoked: true };
      });
      if (provokedAny) {
        ecology = { ...ecology, swarmerClusters: nextSwarmers };
      }
    }
  }

  // Proximity Scoop: Gas Atmospheres, Nebulae, Star Coronas, Exotics, Comets & Non-Lethal Bio-Sampling
  const scoopResult =
    exitDir !== null || activeSalvageScoop !== null
      ? {
          scoop: activeSalvageScoop ?? createIdleScoopState(),
          hangarShips,
          miningCycleCounter,
          eventCounter,
          miningCargoFullCounter,
          harvestEvent: null,
          pickupReadout: null,
        }
      : stepProximityScoop({
          globalSeed: state.globalSeed,
          sector: currentBeamSector,
          ecology,
          phenomenaState,
          prevScoop: state.ship.scoop ?? createIdleScoopState(),
          shipX: x,
          shipY: y,
          isDocked,
          cruiseActive,
          miningBeamActive: nextMiningBeam.active,
          hangarShips,
          activeShipId: state.activeShipId,
          cargoSlots: activeSpec.cargoSlots,
          miningCycleCounter,
          eventCounter,
          miningCargoFullCounter,
          extractionSpeedMultiplier: extractionSpeedMult,
          orbitSyncPlanetId,
          scannedBodyIds: scannedSet,
          worldTime,
          dt,
        });

  hangarShips = scoopResult.hangarShips;
  miningCycleCounter = scoopResult.miningCycleCounter;
  eventCounter = scoopResult.eventCounter;
  miningCargoFullCounter = scoopResult.miningCargoFullCounter;
  if (scoopResult.harvestEvent) {
    lastMiningHarvestEvent = scoopResult.harvestEvent;
    const scoopContractRes = advanceContractsOnHarvest(
      activeContracts,
      scoopResult.harvestEvent,
      eventCounter,
      worldTime,
    );
    activeContracts = scoopContractRes.nextActiveContracts;
    eventCounter = scoopContractRes.nextEventCounter;
    if (scoopContractRes.completedEvent) {
      lastContractEvent = scoopContractRes.completedEvent;
    }
  }
  if (scoopResult.pickupReadout) {
    pushMiningPickup(scoopResult.pickupReadout);
  }

  // --- Primary Ship Weapons Simulation (projectiles, capacitor heat, & surface impacts) ---
  const sectorHostilesBeforeStep = didWarp
    ? createSectorHostiles({
        globalSeed: state.globalSeed,
        sector: currentBeamSector,
        npcFactions: state.npcFactions,
        homeBase: state.homeBase,
        claimedTerritories: state.claimedTerritories,
        salvageStates,
      })
    : (state.hostiles ?? []);

  const weaponStep = stepShipWeapons({
    weaponSpec: activeSpec.weapon,
    runtime: didWarp
      ? {
          ...(state.ship.weapons ?? createIdleWeaponRuntimeState()),
          firing: false,
          muzzleFlash: 0,
          lockedTargetId: null,
        }
      : state.ship.weapons,
    projectiles: didWarp ? [] : state.weaponProjectiles,
    impacts: didWarp ? [] : state.weaponImpacts,
    hostiles: sectorHostilesBeforeStep,
    sector: currentBeamSector,
    worldTime,
    shipX: x,
    shipY: y,
    shipVx: vx,
    shipVy: vy,
    shipAngle: angle,
    isDocked,
    isDestroyed: false,
    fireHeld: Boolean(input.weaponFireHeld) && !didWarp,
    dt,
    nextEventId: eventCounter,
  });
  eventCounter = weaponStep.nextEventId;
  const weaponFireCounter =
    (state.weaponFireCounter ?? 0) + weaponStep.firedCount;
  const lastFiredWeaponKind =
    weaponStep.firedCount > 0
      ? activeSpec.weapon.kind
      : (state.lastFiredWeaponKind ?? null);
  const weaponImpactCounter =
    (state.weaponImpactCounter ?? 0) + weaponStep.impactCount;
  const weaponOverheatCounter =
    (state.weaponOverheatCounter ?? 0) +
    (weaponStep.overheatedTriggered ? 1 : 0);

  // --- Frontier Hostiles AI, Combat Resolution, & Outpost Patrol Interception ---
  const hostileStep = stepHostilesSimulation({
    globalSeed: state.globalSeed,
    sector: currentBeamSector,
    hostiles: sectorHostilesBeforeStep,
    projectiles: weaponStep.nextProjectiles,
    impacts: weaponStep.nextImpacts,
    particles,
    hangarShips,
    activeShipId: state.activeShipId,
    activeCargoSlots: activeSpec.cargoSlots,
    playerX: x,
    playerY: y,
    playerVx: vx,
    playerVy: vy,
    playerCollisionRadius: activeSpec.collisionRadius,
    isDocked,
    isDestroyed: false,
    npcFactions: state.npcFactions,
    playerSystemVessels: state.playerSystemVessels,
    worldTime,
    dt,
    nextEventId: eventCounter,
  });
  eventCounter = hostileStep.nextEventId;
  hangarShips = hostileStep.nextHangarShips;
  particles = hostileStep.nextParticles;
  if (hostileStep.creditsEarned > 0) {
    credits += hostileStep.creditsEarned;
  }
  for (let r = 0; r < hostileStep.pickupReadouts.length; r++) {
    pushMiningPickup(hostileStep.pickupReadouts[r]);
  }
  const hostileAlertCounter =
    (state.hostileAlertCounter ?? 0) + hostileStep.alertCount;
  const hostileFireCounter =
    (state.hostileFireCounter ?? 0) + hostileStep.hostileFireCount;
  const hostileDestroyedCounter =
    (state.hostileDestroyedCounter ?? 0) + hostileStep.destroyedCount;
  const lastHostileDestroyedEvent =
    hostileStep.lastDestroyedEvent ?? state.lastHostileDestroyedEvent ?? null;

  // --- Hull & Shield Survivability, Environmental Hazards, & Shield Regeneration ---
  const maxHull = activeSpec.maxHull;
  const maxShield = activeSpec.maxShield;
  let hull = Math.max(0, Math.min(maxHull, state.ship.hull));
  let shield = Math.max(0, Math.min(maxShield, state.ship.shield));
  let shieldRegenCooldown = Math.max(0, state.ship.shieldRegenCooldown - dt);
  let impactDamageCooldown = Math.max(0, state.ship.impactDamageCooldown - dt);
  let shieldHitFlash = Math.max(0, state.ship.shieldHitFlash - dt * 3.8);
  let hullHitFlash = Math.max(0, state.ship.hullHitFlash - dt * 3.2);
  let activeHazardCause: ShipDamageCause | null = null;
  let shieldHitCounter = state.shieldHitCounter;
  let hullHitCounter = state.hullHitCounter;
  let shieldDepletedCounter = state.shieldDepletedCounter;
  let fatalCause: ShipDamageCause | null = null;
  let hullChanged = false;

  const applyHazardStep = (
    rawDamage: number,
    cause: ShipDamageCause,
    opts?: { shieldMultiplier?: number; hullMultiplier?: number; resetShieldCooldown?: boolean },
    isDiscreteImpact = false,
  ) => {
    if (state.adminGodMode) return;
    if (rawDamage <= 0 || hull <= 0) return;
    const res = applyShipDamage(
      hull,
      shield,
      activeSpec.shieldRegenDelay,
      rawDamage,
      opts,
    );
    if (res.shieldDamageDealt > 0) {
      shieldHitFlash = Math.max(shieldHitFlash, isDiscreteImpact ? 0.95 : 0.6);
      if (isDiscreteImpact || state.ship.shieldHitFlash < 0.2) {
        shieldHitCounter += 1;
      }
    }
    if (res.hullDamageDealt > 0) {
      hullHitFlash = Math.max(hullHitFlash, isDiscreteImpact ? 1.0 : 0.72);
      hullChanged = true;
      cameraShake = Math.max(cameraShake, isDiscreteImpact ? 6.5 : 2.6);
      if (isDiscreteImpact || state.ship.hullHitFlash < 0.2) {
        hullHitCounter += 1;
      }
    }
    if (res.shieldDepleted) {
      shieldDepletedCounter += 1;
      cameraShake = Math.max(cameraShake, 5.2);
    }
    if (res.shieldRegenCooldown > 0) {
      shieldRegenCooldown = Math.max(shieldRegenCooldown, res.shieldRegenCooldown);
    }
    hull = res.hull;
    shield = res.shield;
    activeHazardCause = cause;
    if (res.destroyed && !fatalCause) {
      fatalCause = cause;
    }
  };

  if (dt > 0) {
    if (isDocked) {
      // Docked at Home Outpost: immune to hazards & rapid shield capacitor recharge
      shieldRegenCooldown = 0;
      shield = Math.min(
        maxShield,
        shield + activeSpec.shieldRegenRate * DOCKED_SHIELD_RECHARGE_MULTIPLIER * dt,
      );
    } else if (exitDir === null) {
      // 1. Asteroid impact damage (all impacts hurt; scales with relative impact velocity)
      if (asteroidImpactedThisFrame && impactDamageCooldown <= 0) {
        const impactDmg = computeAsteroidImpactDamage(maxAsteroidImpactSpeed);
        applyHazardStep(impactDmg, 'ASTEROID_IMPACT', undefined, true);
        impactDamageCooldown = ASTEROID_IMPACT_COOLDOWN_SECONDS;
      }

      // 2. Stellar Corona thermal damage (skimming too close to luminous stars)
      if (thermalHeat > 0.42) {
        const heatNorm = (thermalHeat - 0.42) / 0.58;
        const coronaDmg = Math.pow(heatNorm, 1.45) * 42 * dt;
        applyHazardStep(coronaDmg, 'SOLAR_CORONA');
      }

      // 3. Solar Flare / CME eruption damage
      if (phenomenaState.flareShimmerIntensity > 0.16) {
        const flareDmg = phenomenaState.flareShimmerIntensity * 34 * dt;
        applyHazardStep(flareDmg, 'SOLAR_FLARE');
      }

      // 4. Magnetar & Ion Storm EM Surge (shreds shields & stalls regen; light hull bleed)
      if (phenomenaState.emInterferenceIntensity > 0.22) {
        const emDmg = phenomenaState.emInterferenceIntensity * 28 * dt;
        applyHazardStep(emDmg, 'EM_STORM', {
          shieldMultiplier: 1.75,
          hullMultiplier: 0.16,
          resetShieldCooldown: true,
        });
      }

      // 5. Neutron Star relativistic pulsar beam sweep
      if (beamSweepGlow > 0.14) {
        const beamDmg = beamSweepGlow * 78 * dt;
        applyHazardStep(beamDmg, 'PULSAR_BEAM');
      }

      // 6. Black Hole event horizon tidal crushing stress
      if (blackHoleTidalStress > 0.05) {
        const tidalDmg = blackHoleTidalStress * 68 * dt;
        applyHazardStep(tidalDmg, 'BLACK_HOLE');
      }

      // 7. Derelict / Signal Cache volatile core or armed scuttle detonation
      if (salvageBlastDamage > 0) {
        applyHazardStep(salvageBlastDamage, 'DERELICT_DETONATION', undefined, true);
      }

      // 7b. Incoming hostile weapon hits
      for (let hi = 0; hi < hostileStep.playerHits.length; hi++) {
        const hit = hostileStep.playerHits[hi];
        applyHazardStep(
          hit.damage,
          'HOSTILE_FIRE',
          {
            shieldMultiplier: hit.shieldMultiplier,
            hullMultiplier: hit.hullMultiplier,
          },
          true,
        );
      }

      // 8. Class II–III sector ambient environmental surge (radiation / EM / gravity)
      const ambientHazard = evaluateAmbientSectorHazard(
        currentBeamSector,
        worldTime,
      );
      const surgeShelter =
        ambientHazard.surgeActive || ambientHazard.surgeWarning
          ? evaluateSurgeShelter(
              currentBeamSector,
              x,
              y,
              isDocked,
              worldTime,
              state.npcFactions,
            )
          : { sheltered: false, shelterName: null };
      if (
        ambientHazard.surgeActive &&
        ambientHazard.damagePerSecond > 0 &&
        !surgeShelter.sheltered
      ) {
        applyHazardStep(ambientHazard.damagePerSecond * dt, 'RADIATION_SURGE', {
          shieldMultiplier: ambientHazard.shieldMultiplier,
          hullMultiplier: ambientHazard.hullMultiplier,
          resetShieldCooldown:
            currentBeamSector.hazardProfile === 'EM_MAELSTROM',
        });
        if (currentBeamSector.hazardProfile === 'GRAVITY_WELL') {
          const distCenter = Math.hypot(x, y);
          if (distCenter > 220) {
            const pull =
              (currentBeamSector.hazardClass >= 3 ? 85 : 50) *
              ambientHazard.surgeIntensity *
              dt;
            vx -= (x / distCenter) * pull;
            vy -= (y / distCenter) * pull;
          }
        }
      }

      // Passive shield regeneration when out of danger
      if (shieldRegenCooldown <= 0 && shield < maxShield && hull > 0) {
        shield = Math.min(maxShield, shield + activeSpec.shieldRegenRate * dt);
      }
    }
  }

  const ambientHazardReadout = evaluateAmbientSectorHazard(
    currentBeamSector,
    worldTime,
  );
  const ambientSurgeWarning = !isDocked && ambientHazardReadout.surgeWarning;
  const ambientSurgeActive = !isDocked && ambientHazardReadout.surgeActive;
  const ambientShelterReadout =
    ambientSurgeWarning || ambientSurgeActive
      ? evaluateSurgeShelter(
          currentBeamSector,
          x,
          y,
          isDocked,
          worldTime,
          state.npcFactions,
        )
      : { sheltered: false, shelterName: null };
  const ambientSurgeSheltered = ambientShelterReadout.sheltered;
  const ambientSurgeShelterName = ambientShelterReadout.shelterName;

  const freeTraders = tickFreeTraders(
    state.freeTraders ?? [],
    {
      globalSeed: state.globalSeed,
      galaxyConfig: state.galaxyConfig,
      playerGridX: currentGridX,
      playerGridY: currentGridY,
      playerX: x,
      playerY: y,
      npcFactions: state.npcFactions,
      sectors,
    },
    dt,
  );

  // Local autonomous system vessels (player-owned & NPC enclave traffic)
  const resolvedPlayerOutpost = resolveActiveSectorOutpost(
    currentBeamSector,
    state.homeBase,
    state.claimedTerritories,
  );
  const playerSystemAnchor = resolvedPlayerOutpost
    ? getResolvedOutpostPosition(resolvedPlayerOutpost, worldTime)
    : { x: 0, y: 1200 };

  const playerFleetTick = tickLocalSystemVessels(
    state.playerSystemVessels ?? [],
    currentBeamSector,
    playerSystemAnchor,
    worldTime,
    state.globalSeed,
    dt,
    sectors,
  );
  let outpostWarehouse = state.outpostWarehouse;
  if (playerFleetTick.warehouseAdditions.length > 0) {
    outpostWarehouse = applyWarehouseAdditions(
      outpostWarehouse,
      playerFleetTick.warehouseAdditions,
    );
  }
  if (playerFleetTick.creditsEarned > 0) {
    credits += playerFleetTick.creditsEarned;
  }

  const sectorNpcOwner = getNpcFactionClaimAt(
    state.npcFactions,
    currentGridX,
    currentGridY,
  );
  let ambientNpcVessels = state.ambientNpcVessels ?? [];
  if (didWarp) {
    ambientNpcVessels = sectorNpcOwner
      ? createAmbientNpcVesselsForSector(
          sectorNpcOwner,
          currentBeamSector,
          worldTime,
        )
      : [];
  } else if (sectorNpcOwner && ambientNpcVessels.length === 0) {
    ambientNpcVessels = createAmbientNpcVesselsForSector(
      sectorNpcOwner,
      currentBeamSector,
      worldTime,
    );
  } else if (!sectorNpcOwner && ambientNpcVessels.length > 0) {
    ambientNpcVessels = [];
  }

  if (sectorNpcOwner && ambientNpcVessels.length > 0) {
    const npcAnchor =
      sectorNpcOwner.capitalQ === currentGridX &&
      sectorNpcOwner.capitalR === currentGridY
        ? getNpcOutpostPosition(sectorNpcOwner, currentBeamSector, worldTime)
        : { x: 0, y: 0 };
    ambientNpcVessels = tickLocalSystemVessels(
      ambientNpcVessels,
      currentBeamSector,
      npcAnchor,
      worldTime,
      state.globalSeed,
      dt,
    ).vessels;
  }

  const stationMods = getStationModifiers(state);

  // Passive docked hull regeneration from Repair & Upgrade Bay Mk II–III / Power Core
  if (
    isDocked &&
    stationMods.dockedHullRegenPerSec > 0 &&
    hull > 0 &&
    hull < maxHull &&
    dt > 0
  ) {
    hull = Math.min(maxHull, hull + stationMods.dockedHullRegenPerSec * dt);
    hullChanged = true;
  }

  // Persist live hull integrity back onto the active OwnedShip in the hangar roster
  if (hullChanged) {
    hangarShips = hangarShips.map((s) =>
      s.id === state.activeShipId ? { ...s, currentHull: hull } : s,
    );
  }

  // Advance active timed Refinery & Processing jobs at the Home Outpost (boosted by Logbook milestones & Refinery Mk/Power)
  const refineryTick = tickRefineryJobs(
    state.refineryJobs,
    outpostWarehouse,
    dt,
    {
      speedMultiplier:
        milestoneBonuses.refinerySpeedMultiplier *
        stationMods.refinerySpeedMultiplier,
      bonusOutputChance: stationMods.refineryBonusOutputChance,
      bonusSeedCounter: state.refineryCompletedCounter + eventCounter,
    },
  );
  const refineryCompletedCounter =
    state.refineryCompletedCounter + refineryTick.completedBatchesCount;

  // Advance active timed Shipyard drydock construction jobs
  const shipyardTick = tickShipyardJobs(
    state.shipyardJobs,
    hangarShips,
    eventCounter,
    dt,
    stationMods.shipyardSpeedMultiplier,
  );
  hangarShips = shipyardTick.nextHangarShips;
  eventCounter = shipyardTick.nextEventCounter;
  const shipyardCompletedCounter =
    state.shipyardCompletedCounter + shipyardTick.completedCount;
  const lastShipyardCompletedEvent =
    shipyardTick.lastCompletedEvent ?? state.lastShipyardCompletedEvent;

  // Advance active timed Station Deck construction & Mk I–III upgrade jobs
  const stationBuildTick = tickStationBuildJobs(
    state.stationBuildJobs,
    state.stationDecks,
    eventCounter,
    dt,
  );
  eventCounter = stationBuildTick.nextEventCounter;
  const stationBuildCompletedCounter =
    state.stationBuildCompletedCounter + stationBuildTick.completedCount;
  const lastStationBuildCompletedEvent =
    stationBuildTick.lastCompletedEvent ?? state.lastStationBuildCompletedEvent;

  const stepped: UniverseState = {
    ...state,
    worldTime,
    currentGridX,
    currentGridY,
    hangarShips,
    outpostWarehouse: refineryTick.nextWarehouse,
    credits,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    refineryJobs: refineryTick.nextJobs,
    refineryCompletedCounter,
    shipyardJobs: shipyardTick.nextJobs,
    shipyardCompletedCounter,
    lastShipyardCompletedEvent,
    stationDecks: stationBuildTick.nextDecks,
    stationBuildJobs: stationBuildTick.nextJobs,
    stationBuildCompletedCounter,
    lastStationBuildCompletedEvent,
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
    scanner: nextScannerState,
    ecology,
    freeTraders,
    npcFactions: state.npcFactions ?? [],
    playerSystemVessels: playerFleetTick.vessels,
    ambientNpcVessels,
    hostiles: hostileStep.nextHostiles,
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
    weaponProjectiles: hostileStep.nextProjectiles,
    weaponImpacts: hostileStep.nextImpacts,
    weaponFireCounter,
    lastFiredWeaponKind,
    weaponImpactCounter,
    weaponOverheatCounter,
    particles,
    particleAccumulator,
    eventCounter,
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
      angularVelocity,
      brakingIntensity,
      gravityPullIntensity,
      beamSweepGlow,
      thermalHeat: exitDir && activeWaypoint === null ? 0 : thermalHeat,
      orbitSyncPlanetId,
      orbitSyncPlanetName,
      isDocked,
      dockedStationName,
      dockingCooldown,
      hull,
      maxHull,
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
      scoop: scoopResult.scoop,
      weapons: weaponStep.nextRuntime,
    },
  };

  if (fatalCause !== null || hull <= 0) {
    return triggerShipDestruction(stepped, fatalCause ?? 'ASTEROID_IMPACT');
  }

  return dt > 0 ? tickScannerRuntime(stepped, dt) : stepped;
}

export {
  buyFromFreeTrader,
  buyFromNpcOutpost,
  canCommissionSystemVessel,
  commissionPlayerSystemVessel,
  getFreeTradersInSector,
  getMaxPlayerSystemVesselsPerSector,
  getNearestHailableFreeTrader,
  getNearestHailableNpcOutpost,
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcOutpostRepairQuote,
  getPlayerSystemVesselsInSector,
  getTraderSellPriceForItem,
  isSectorClaimedByNpc,
  repairShipAtNpcOutpost,
  sellToFreeTrader,
  sellToNpcOutpost,
  SYSTEM_VESSEL_CATALOG,
  SYSTEM_VESSEL_ORDER,
};


