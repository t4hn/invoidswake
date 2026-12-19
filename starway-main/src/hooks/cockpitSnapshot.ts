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
    speed: state.ship.speed,
    miningBeamActive: state.ship.miningBeam.active,
    miningExtractionStatus: state.ship.miningBeam.extractionStatus,
    scoopActive: Boolean(state.ship.scoop?.active),
    scoopMode: state.ship.scoop?.mode ?? null,
    scoopSourceName: state.ship.scoop?.sourceName ?? '',
    scoopProgress: state.ship.scoop?.progress ?? 0,
    scoopCargoFull: Boolean(state.ship.scoop?.cargoFull),
    scoopScanRequired: Boolean(state.ship.scoop?.scanRequired),
    cargoUsedSlots: activeShip.cargo.length,
    cargoMaxSlots: activeSpec.cargoSlots,
    seed: state.globalSeed,
    orbitSyncPlanetName: state.ship.orbitSyncPlanetName,
    isDocked: state.ship.isDocked,
    dockedStationName: state.ship.dockedStationName,
    thermalHeat: state.ship.thermalHeat,
    emInterferenceActive: state.phenomenaState.emInterferenceActive,
    flareShimmerIntensity: state.phenomenaState.flareShimmerIntensity,
    hull: state.ship.hull,
    maxHull: state.ship.maxHull,
    shield: state.ship.shield,
    maxShield: state.ship.maxShield,
    shieldHitFlash: state.ship.shieldHitFlash,
    hullHitFlash: state.ship.hullHitFlash,
    activeHazardCause: state.ship.activeHazardCause,
    isDestroyed: state.ship.isDestroyed,
    respawnTimer: state.ship.respawnTimer,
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
          remaining: Math.max(0, urgentFuse.duration - urgentFuse.elapsed),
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
