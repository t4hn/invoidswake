import {
  getPinnedOrFirstActiveContract,
  getRouteGuidance,
} from '../simulation/engine';
import type { RouteGuidance } from '../simulation/routing';
import {
  getInRangeScanSummary,
  InRangeScanSummary,
} from '../simulation/scanner';
import {
  getActiveOwnedShip,
  getEffectiveShipSpec,
} from '../simulation/ships';
import {
  MiningExtractionStatus,
  SalvageHazardKind,
  ScoopMode,
  ShipDamageCause,
  UniverseState,
} from '../types/universe';

export interface ActiveSalvageFuseHud {
  poiName: string;
  hazardKind: Exclude<SalvageHazardKind, 'INTACT'>;
  remaining: number;
}

export interface TrackedContractHud {
  id: string;
  title: string;
  progress: number;
  target: number;
  completed: boolean;
}

export type GameScreen = 'TITLE_MENU' | 'TRANSITIONING' | 'PLAYING';

export interface CockpitSnapshot {
  cruiseActive: boolean;
  cruiseToggled: boolean;
  speed: number;
  miningBeamActive: boolean;
  miningExtractionStatus: MiningExtractionStatus;
  scoopActive: boolean;
  scoopMode: ScoopMode | null;
  scoopSourceName: string;
  scoopProgress: number;
  scoopCargoFull: boolean;
  scoopScanRequired: boolean;
  cargoUsedSlots: number;
  cargoMaxSlots: number;
  seed: string;
  orbitSyncPlanetName: string | null;
  isDocked: boolean;
  dockedStationName: string | null;
  thermalHeat: number;
  emInterferenceActive: boolean;
  flareShimmerIntensity: number;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldHitFlash: number;
  hullHitFlash: number;
  activeHazardCause: ShipDamageCause | null;
  isDestroyed: boolean;
  respawnTimer: number;
  scanSummary: InRangeScanSummary;
  routeGuidance: RouteGuidance | null;
  activeSalvageFuse: ActiveSalvageFuseHud | null;
  credits: number;
  trackedContract: TrackedContractHud | null;
  readyContractsCount: number;
  unresolvedLeadsCount: number;
}

export function buildCockpitSnapshot(state: UniverseState): CockpitSnapshot {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const activeSpec = getEffectiveShipSpec(activeShip);
  const tracked = getPinnedOrFirstActiveContract(state.activeContracts);
  const readyContractsCount = state.activeContracts.filter(
    (c) => c.status === 'COMPLETED',
  ).length;
  const unresolvedLeadsCount = state.salvageLeads.filter(
    (l) => !l.resolved,
  ).length;
  const urgentFuse =
    state.activeSalvageFuses && state.activeSalvageFuses.length > 0
      ? state.activeSalvageFuses.reduce((best, cur) =>
          cur.duration - cur.elapsed < best.duration - best.elapsed ? cur : best,
        )
      : null;
  return {
    cruiseActive: state.ship.cruiseActive,
    cruiseToggled: state.ship.cruiseToggled,
    speed: Math.round(state.ship.speed),
    miningBeamActive: state.ship.miningBeam.active,
    miningExtractionStatus: state.ship.miningBeam.extractionStatus,
    scoopActive: Boolean(state.ship.scoop?.active),
    scoopMode: state.ship.scoop?.mode ?? null,
    scoopSourceName: state.ship.scoop?.sourceName ?? '',
    scoopProgress: Math.round((state.ship.scoop?.progress ?? 0) * 100) / 100,
    scoopCargoFull: Boolean(state.ship.scoop?.cargoFull),
    scoopScanRequired: Boolean(state.ship.scoop?.scanRequired),
    cargoUsedSlots: activeShip.cargo.length,
    cargoMaxSlots: activeSpec.cargoSlots,
    seed: state.globalSeed,
    orbitSyncPlanetName: state.ship.orbitSyncPlanetName,
    isDocked: state.ship.isDocked,
    dockedStationName: state.ship.dockedStationName,
    thermalHeat: Math.round(state.ship.thermalHeat * 100) / 100,
    emInterferenceActive: state.phenomenaState.emInterferenceActive,
    flareShimmerIntensity:
      state.phenomenaState.flareShimmerIntensity > 0.25 ? 1 : 0,
    hull: Math.round(state.ship.hull),
    maxHull: Math.round(state.ship.maxHull),
    shield: Math.round(state.ship.shield),
    maxShield: Math.round(state.ship.maxShield),
    shieldHitFlash: state.ship.shieldHitFlash > 0.05 ? 1 : 0,
    hullHitFlash: state.ship.hullHitFlash > 0.05 ? 1 : 0,
    activeHazardCause: state.ship.activeHazardCause,
    isDestroyed: state.ship.isDestroyed,
    respawnTimer: Math.round(state.ship.respawnTimer * 10) / 10,
    scanSummary: getInRangeScanSummary(state),
    routeGuidance: getRouteGuidance(
      state.galacticRoute,
      state.currentGridX,
      state.currentGridY,
    ),
    activeSalvageFuse: urgentFuse
      ? {
          poiName: urgentFuse.poiName,
          hazardKind: urgentFuse.hazardKind,
          remaining:
            Math.round(
              Math.max(0, urgentFuse.duration - urgentFuse.elapsed) * 10,
            ) / 10,
        }
      : null,
    credits: state.credits,
    trackedContract: tracked
      ? {
          id: tracked.id,
          title: tracked.title,
          progress: tracked.progress,
          target: tracked.target,
          completed: tracked.status === 'COMPLETED',
        }
      : null,
    readyContractsCount,
    unresolvedLeadsCount,
  };
}

function areScanSummariesEqual(
  a: InRangeScanSummary,
  b: InRangeScanSummary,
): boolean {
  return (
    a.unscannedInRangeCount === b.unscannedInRangeCount &&
    a.inRangeCount === b.inRangeCount &&
    a.closestUnscannedName === b.closestUnscannedName &&
    a.closestUnscannedClassification === b.closestUnscannedClassification &&
    a.isPulseActive === b.isPulseActive &&
    a.sensorRange === b.sensorRange
  );
}

function areRouteGuidancesEqual(
  a: RouteGuidance | null,
  b: RouteGuidance | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.nextDir === b.nextDir &&
    a.nextQ === b.nextQ &&
    a.nextR === b.nextR &&
    a.hopsRemaining === b.hopsRemaining &&
    a.targetLabel === b.targetLabel &&
    a.targetQ === b.targetQ &&
    a.targetR === b.targetR
  );
}

function areSalvageFusesEqual(
  a: ActiveSalvageFuseHud | null,
  b: ActiveSalvageFuseHud | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.poiName === b.poiName &&
    a.hazardKind === b.hazardKind &&
    a.remaining === b.remaining
  );
}

function areTrackedContractsEqual(
  a: TrackedContractHud | null,
  b: TrackedContractHud | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.progress === b.progress &&
    a.target === b.target &&
    a.completed === b.completed
  );
}

/**
 * Reconciles a freshly built CockpitSnapshot against the previous snapshot:
 * - Preserves nested object references when their HUD-visible fields are unchanged
 *   (so memoized children like TouchControls skip re-renders).
 * - Returns `prev` directly when every field is equal, letting React bail out completely.
 */
export function reconcileCockpitSnapshot(
  prev: CockpitSnapshot,
  next: CockpitSnapshot,
): CockpitSnapshot {
  const scanSummary = areScanSummariesEqual(prev.scanSummary, next.scanSummary)
    ? prev.scanSummary
    : next.scanSummary;
  const routeGuidance = areRouteGuidancesEqual(
    prev.routeGuidance,
    next.routeGuidance,
  )
    ? prev.routeGuidance
    : next.routeGuidance;
  const activeSalvageFuse = areSalvageFusesEqual(
    prev.activeSalvageFuse,
    next.activeSalvageFuse,
  )
    ? prev.activeSalvageFuse
    : next.activeSalvageFuse;
  const trackedContract = areTrackedContractsEqual(
    prev.trackedContract,
    next.trackedContract,
  )
    ? prev.trackedContract
    : next.trackedContract;

  if (
    prev.cruiseActive === next.cruiseActive &&
    prev.cruiseToggled === next.cruiseToggled &&
    prev.speed === next.speed &&
    prev.miningBeamActive === next.miningBeamActive &&
    prev.miningExtractionStatus === next.miningExtractionStatus &&
    prev.scoopActive === next.scoopActive &&
    prev.scoopMode === next.scoopMode &&
    prev.scoopSourceName === next.scoopSourceName &&
    prev.scoopProgress === next.scoopProgress &&
    prev.scoopCargoFull === next.scoopCargoFull &&
    prev.scoopScanRequired === next.scoopScanRequired &&
    prev.cargoUsedSlots === next.cargoUsedSlots &&
    prev.cargoMaxSlots === next.cargoMaxSlots &&
    prev.seed === next.seed &&
    prev.orbitSyncPlanetName === next.orbitSyncPlanetName &&
    prev.isDocked === next.isDocked &&
    prev.dockedStationName === next.dockedStationName &&
    prev.thermalHeat === next.thermalHeat &&
    prev.emInterferenceActive === next.emInterferenceActive &&
    prev.flareShimmerIntensity === next.flareShimmerIntensity &&
    prev.hull === next.hull &&
    prev.maxHull === next.maxHull &&
    prev.shield === next.shield &&
    prev.maxShield === next.maxShield &&
    prev.shieldHitFlash === next.shieldHitFlash &&
    prev.hullHitFlash === next.hullHitFlash &&
    prev.activeHazardCause === next.activeHazardCause &&
    prev.isDestroyed === next.isDestroyed &&
    prev.respawnTimer === next.respawnTimer &&
    prev.credits === next.credits &&
    prev.readyContractsCount === next.readyContractsCount &&
    prev.unresolvedLeadsCount === next.unresolvedLeadsCount &&
    scanSummary === prev.scanSummary &&
    routeGuidance === prev.routeGuidance &&
    activeSalvageFuse === prev.activeSalvageFuse &&
    trackedContract === prev.trackedContract
  ) {
    return prev;
  }

  return {
    ...next,
    scanSummary,
    routeGuidance,
    activeSalvageFuse,
    trackedContract,
  };
}
