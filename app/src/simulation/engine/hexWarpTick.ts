import type {
  BioSpeciesKind,
  ContractEvent,
  CosmicPhenomenonKind,
  DiscoveryState,
  ExhaustParticle,
  GalacticRoute,
  HexDirection,
  NavigationWaypoint,
  RouteArrivalEvent,
  SalvageLead,
  SalvageLeadEvent,
  ScannerRuntimeState,
  SectorData,
  SectorEcologyState,
  SectorPhenomenaState,
  ShipSpec,
  SurveyContract,
  UniverseState,
  WarpEvent,
  WarpGateBlockEvent,
  WarpInterlockBlockEvent,
} from '../../types/universe';
import { advanceContractsOnSectorVisit } from '../contracts';
import { createSectorEcology } from '../ecology';
import { canShipEnterHazardClass } from '../hazards';
import {
  HEX_EDGE_DEFS,
  HEX_WARP_INSET,
  checkHexBoundaryCross,
  clampPointToHex,
  getHexApothem,
  getHexNeighborInDirection,
  wrapPositionAcrossHexEdge,
} from '../hexMath';
import { resolveSalvageLeadsOnArrival } from '../leads';
import { createSectorPhenomenaState } from '../phenomena';
import {
  WARP_DRIVE_UNLOCK_LEVEL,
  WARP_GATE_WARNING_COOLDOWN,
  getCommanderLevelInfo,
} from '../progression';
import { reconcileRouteAfterWarp } from '../routing';
import { applySectorDiscovery, pruneSectorCache } from '../sectorCache';
import { generateSector, sectorKey } from '../worldGen';

export interface HexWarpTickParams {
  state: UniverseState;
  worldTime: number;
  activeSpec: ShipSpec;
  x: number;
  y: number;
  vx: number;
  vy: number;
  particles: ExhaustParticle[];
  orbitSyncPlanetId: string | null;
  orbitSyncPlanetName: string | null;
  isDocked: boolean;
  dockedStationName: string | null;
  dockingCooldown: number;
  sectors: Record<string, SectorData>;
  bioSightings: Record<string, BioSpeciesKind[]>;
  phenomenonSightings: Record<string, CosmicPhenomenonKind[]>;
  ecology: SectorEcologyState;
  phenomenaState: SectorPhenomenaState;
  radarStaticIntensity: number;
  activeContracts: SurveyContract[];
  lastContractEvent: ContractEvent | null;
  salvageLeads: SalvageLead[];
  lastSalvageLeadEvent: SalvageLeadEvent | null;
  credits: number;
  eventCounter: number;
  warpFlashAlpha: number;
  warpFlashDirection: HexDirection | null;
  warpFlashBlocked: boolean;
  cameraShake: number;
}

export interface HexWarpTickResult {
  exitDir: HexDirection | null;
  didWarp: boolean;
  currentGridX: number;
  currentGridY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  particles: ExhaustParticle[];
  activeWaypoint: NavigationWaypoint | null;
  galacticRoute: GalacticRoute | null;
  lastRouteArrivalEvent: RouteArrivalEvent | null;
  orbitSyncPlanetId: string | null;
  orbitSyncPlanetName: string | null;
  isDocked: boolean;
  dockedStationName: string | null;
  dockingCooldown: number;
  discovery: Record<string, DiscoveryState>;
  sectors: Record<string, SectorData>;
  ecology: SectorEcologyState;
  phenomenaState: SectorPhenomenaState;
  radarStaticIntensity: number;
  activeContracts: SurveyContract[];
  lastContractEvent: ContractEvent | null;
  salvageLeads: SalvageLead[];
  lastSalvageLeadEvent: SalvageLeadEvent | null;
  credits: number;
  eventCounter: number;
  lastWarpEvent: WarpEvent | null;
  lastWarpInterlockEvent: WarpInterlockBlockEvent | null;
  lastWarpGateBlockEvent: WarpGateBlockEvent | null;
  lastWarpGateWarningTime: number | undefined;
  disengageCruise: boolean;
  warpFlashAlpha: number;
  warpFlashDirection: HexDirection | null;
  warpFlashBlocked: boolean;
  cameraShake: number;
  nextScannerState: ScannerRuntimeState;
}

export function stepHexBoundaryWarp(
  params: HexWarpTickParams,
): HexWarpTickResult {
  const { state, worldTime, activeSpec, bioSightings, phenomenonSightings } =
    params;

  let currentGridX = state.currentGridX;
  let currentGridY = state.currentGridY;
  let discovery = state.discovery;
  let lastWarpEvent: WarpEvent | null = state.lastWarpEvent;
  let lastWarpInterlockEvent: WarpInterlockBlockEvent | null =
    state.lastWarpInterlockEvent ?? null;
  let lastWarpGateBlockEvent: WarpGateBlockEvent | null =
    state.lastWarpGateBlockEvent ?? null;
  let lastWarpGateWarningTime: number | undefined =
    state.lastWarpGateWarningTime;
  let disengageCruise = false;
  let activeWaypoint = state.activeWaypoint;
  let galacticRoute = state.galacticRoute;
  let lastRouteArrivalEvent = state.lastRouteArrivalEvent;
  let didWarp = false;

  let {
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
  } = params;

  const exitDir: HexDirection | null = checkHexBoundaryCross(
    x,
    y,
    state.sectorHexRadius,
  );

  if (exitDir !== null) {
    const commanderLevel = getCommanderLevelInfo(
      state.progression?.totalXp ?? 0,
    ).level;

    if (commanderLevel < WARP_DRIVE_UNLOCK_LEVEL) {
      // Level 5 Warp Drive Gate — softly clamp at hexagonal perimeter and zero outward normal velocity
      // while preserving tangential sliding along the border.
      const apothem = getHexApothem(state.sectorHexRadius);
      const clamped = clampPointToHex(x, y, apothem);
      x = clamped.x;
      y = clamped.y;

      for (let i = 0; i < HEX_EDGE_DEFS.length; i++) {
        const edge = HEX_EDGE_DEFS[i];
        if (x * edge.nx + y * edge.ny >= apothem - 4) {
          const vn = vx * edge.nx + vy * edge.ny;
          if (vn > 0) {
            vx -= edge.nx * vn;
            vy -= edge.ny * vn;
          }
        }
      }

      disengageCruise = true;
      warpFlashAlpha = 0.65;
      warpFlashDirection = exitDir;
      warpFlashBlocked = true;
      cameraShake = Math.max(cameraShake, 1.5);

      const canEmitWarning =
        lastWarpGateWarningTime === undefined ||
        worldTime < lastWarpGateWarningTime ||
        worldTime - lastWarpGateWarningTime >= WARP_GATE_WARNING_COOLDOWN;
      if (canEmitWarning) {
        eventCounter += 1;
        lastWarpGateWarningTime = worldTime;
        lastWarpGateBlockEvent = {
          id: eventCounter,
          requiredLevel: WARP_DRIVE_UNLOCK_LEVEL,
          currentLevel: commanderLevel,
          direction: exitDir,
          timestamp: worldTime,
        };
      }
    } else {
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
      // Hard Warp Safety Interlock — bounce gently inside hex boundary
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
      ecology = createSectorEcology(
        enteredSector,
        worldTime,
        state.activePheromoneLure?.rareMorphMultiplier ?? 1,
      );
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
  }

  const nextScannerState = didWarp
    ? {
        ...state.scanner,
        activePulses: [],
        highlights: [],
      }
    : state.scanner;

  return {
    exitDir,
    didWarp,
    currentGridX,
    currentGridY,
    x,
    y,
    vx,
    vy,
    particles,
    activeWaypoint,
    galacticRoute,
    lastRouteArrivalEvent,
    orbitSyncPlanetId,
    orbitSyncPlanetName,
    isDocked,
    dockedStationName,
    dockingCooldown,
    discovery,
    sectors,
    ecology,
    phenomenaState,
    radarStaticIntensity,
    activeContracts,
    lastContractEvent,
    salvageLeads,
    lastSalvageLeadEvent,
    credits,
    eventCounter,
    lastWarpEvent,
    lastWarpInterlockEvent,
    lastWarpGateBlockEvent,
    lastWarpGateWarningTime,
    disengageCruise,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraShake,
    nextScannerState,
  };
}
