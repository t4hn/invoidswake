import {
  getCargoItemCount,
  getEngageableVoidgate,
  getManualColonyDeliveryOffer,
  getNearestHailableFreeTrader,
  getNearestHailableNpcOutpost,
  getPinnedOrFirstActiveContract,
  getRouteGuidance,
  getSalvageableFallenVoidgate,
  type ManualColonyDeliveryOffer,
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
  CruiseCapReason,
  MiningExtractionStatus,
  SalvageHazardKind,
  ScoopMode,
  SectorHazardProfile,
  ShipDamageCause,
  UniverseState,
  WeaponAmmoMode,
  WildlifeBeamTargetTelemetry,
} from '../types/universe';
import { getHostileColorVariant, getHostileSpec } from '../simulation/hostiles';
import { sectorKey } from '../simulation/orbitalMath';
import { WEAPON_AMMO_ITEM_ID } from '../simulation/weapons';
import {
  getHostileFaunaProfile,
  HOSTILE_CAPTURE_HULL_THRESHOLD,
} from '../simulation/xenobiology';

export interface WildlifeTargetHud extends WildlifeBeamTargetTelemetry {
  extractionStatus: MiningExtractionStatus;
  isBeamContainment: boolean;
}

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

export interface HailableFreeTraderHud {
  id: string;
  callsign: string;
  shipName: string;
  distance: number;
}

export interface HailableNpcOutpostHud {
  factionId: string;
  factionName: string;
  stationName: string;
  colorHex: string;
  distance: number;
}

export interface EngageableVoidgateHud {
  id: string;
  name: string;
  distance: number;
  networkCount: number;
}

export interface SalvageableFallenVoidgateHud {
  id: string;
  name: string;
  distance: number;
  coresRecovered: number;
}

export type GameScreen = 'TITLE_MENU' | 'TRANSITIONING' | 'PLAYING';

export interface CockpitSnapshot {
  cruiseActive: boolean;
  cruiseToggled: boolean;
  cruiseCapReason: CruiseCapReason;
  cruiseFuel: number;
  maxCruiseFuel: number;
  hydrogenInCargo: number;
  heliumInCargo: number;
  fuelCellsInCargo: number;
  speed: number;
  miningBeamActive: boolean;
  miningExtractionStatus: MiningExtractionStatus;
  wildlifeTargetHud: WildlifeTargetHud | null;
  weaponFiring: boolean;
  weaponHeat: number;
  weaponOverheated: boolean;
  weaponAmmoMode: WeaponAmmoMode;
  weaponAmmoInCargo: number;
  weaponAccentColor: string;
  weaponShortLabel: string;
  scoopActive: boolean;
  scoopMode: ScoopMode | null;
  scoopSourceName: string;
  scoopProgress: number;
  scoopCargoFull: boolean;
  scoopScanRequired: boolean;
  passiveMiningEnabled: boolean;
  cargoUsedSlots: number;
  cargoMaxSlots: number;
  seed: string;
  orbitSyncPlanetName: string | null;
  isDocked: boolean;
  dockedStationName: string | null;
  dockedStationKind: 'PLAYER_OUTPOST' | 'LEISURE_STATION' | null;
  thermalHeat: number;
  emInterferenceActive: boolean;
  flareShimmerIntensity: number;
  ambientSurgeWarning: boolean;
  ambientSurgeActive: boolean;
  ambientSurgeSheltered: boolean;
  ambientSurgeShelterName: string | null;
  sectorHazardProfile: SectorHazardProfile;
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
  hailableTrader: HailableFreeTraderHud | null;
  hailableNpcOutpost: HailableNpcOutpostHud | null;
  engageableVoidgate: EngageableVoidgateHud | null;
  salvageableFallenVoidgate: SalvageableFallenVoidgateHud | null;
  manualColonyDelivery: ManualColonyDeliveryOffer | null;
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
  const nearestTrader = getNearestHailableFreeTrader(state);
  const nearestNpcOutpost = getNearestHailableNpcOutpost(state);
  const engageableGate = getEngageableVoidgate(state);
  const salvageableWreck = getSalvageableFallenVoidgate(state);
  const maxCruiseFuel = Math.round(activeSpec.maxCruiseFuel);
  const rawFuel = state.ship.cruiseFuel ?? activeShip.cruiseFuel ?? maxCruiseFuel;
  const cruiseFuel = Math.max(0, Math.min(maxCruiseFuel, Math.round(rawFuel * 10) / 10));
  let wildlifeTargetHud: WildlifeTargetHud | null = null;
  const beamWild = state.ship.miningBeam.wildlifeTarget;
  if (state.ship.miningBeam.active && beamWild) {
    wildlifeTargetHud = {
      ...beamWild,
      hullRatio: Math.round(beamWild.hullRatio * 100) / 100,
      shieldRatio: Math.round(beamWild.shieldRatio * 100) / 100,
      containmentProgress: Math.round(beamWild.containmentProgress * 100) / 100,
      extractionStatus: state.ship.miningBeam.extractionStatus,
      isBeamContainment: true,
    };
  } else if (state.ship.weapons?.lockedTargetId && state.hostiles) {
    const locked = state.hostiles.find(
      (h) =>
        h.id === state.ship.weapons?.lockedTargetId &&
        h.factionId === 'VOID_FAUNA',
    );
    if (locked) {
      const spec = getHostileSpec(locked.archetypeId);
      const variant = getHostileColorVariant(
        locked.archetypeId,
        locked.colorVariantId,
      );
      const profile = getHostileFaunaProfile(locked.archetypeId);
      wildlifeTargetHud = {
        entityId: locked.id,
        kind: 'HOSTILE',
        speciesId: locked.archetypeId,
        speciesName: spec.name,
        temperament:
          spec.temperament ?? profile?.temperament ?? 'TERRITORIAL',
        sizeClass: spec.sizeClass ?? profile?.sizeClass ?? 'MEDIUM',
        colorMorphId: variant?.id ?? 'STANDARD',
        colorMorphLabel: variant?.label ?? 'Standard',
        variantRarity: variant?.rarity ?? 'COMMON',
        accentColor: variant?.accentColor ?? spec.accentColor,
        hullRatio:
          locked.maxHull > 0
            ? Math.round(Math.max(0, locked.hull / locked.maxHull) * 100) / 100
            : 0,
        shieldRatio:
          locked.maxShield > 0
            ? Math.round(Math.max(0, locked.shield / locked.maxShield) * 100) / 100
            : 0,
        captureThreshold: HOSTILE_CAPTURE_HULL_THRESHOLD,
        containmentProgress:
          Math.round((locked.containmentProgress ?? 0) * 100) / 100,
        inCaptureRange: false,
        extractionStatus: 'IDLE',
        isBeamContainment: false,
      };
    }
  }

  return {
    cruiseActive: state.ship.cruiseActive,
    cruiseToggled: state.ship.cruiseToggled,
    cruiseCapReason: state.ship.cruiseCapReason ?? 'NONE',
    cruiseFuel,
    maxCruiseFuel,
    hydrogenInCargo: getCargoItemCount(activeShip.cargo, 'hydrogen'),
    heliumInCargo: getCargoItemCount(activeShip.cargo, 'helium'),
    fuelCellsInCargo: getCargoItemCount(activeShip.cargo, 'cruise_fuel_cell'),
    speed: Math.round(state.ship.speed),
    miningBeamActive: state.ship.miningBeam.active,
    miningExtractionStatus: state.ship.miningBeam.extractionStatus,
    wildlifeTargetHud,
    weaponFiring: Boolean(state.ship.weapons?.firing),
    weaponHeat: Math.round((state.ship.weapons?.heat ?? 0) * 100) / 100,
    weaponOverheated: Boolean(state.ship.weapons?.overheated),
    weaponAmmoMode: state.ship.weapons?.ammoMode ?? 'STANDARD',
    weaponAmmoInCargo: getCargoItemCount(activeShip.cargo, WEAPON_AMMO_ITEM_ID),
    weaponAccentColor: activeSpec.weapon.accentColor,
    weaponShortLabel: activeSpec.weapon.shortLabel,
    scoopActive: Boolean(state.ship.scoop?.active),
    scoopMode: state.ship.scoop?.mode ?? null,
    scoopSourceName: state.ship.scoop?.sourceName ?? '',
    scoopProgress: Math.round((state.ship.scoop?.progress ?? 0) * 100) / 100,
    scoopCargoFull: Boolean(state.ship.scoop?.cargoFull),
    scoopScanRequired: Boolean(state.ship.scoop?.scanRequired),
    passiveMiningEnabled: state.ship.passiveMiningEnabled !== false,
    cargoUsedSlots: activeShip.cargo.length,
    cargoMaxSlots: activeSpec.cargoSlots,
    seed: state.globalSeed,
    orbitSyncPlanetName: state.ship.orbitSyncPlanetName,
    isDocked: state.ship.isDocked,
    dockedStationName: state.ship.dockedStationName,
    dockedStationKind: state.ship.isDocked
      ? (state.ship.dockedStationKind ?? 'PLAYER_OUTPOST')
      : null,
    thermalHeat: Math.round(state.ship.thermalHeat * 100) / 100,
    emInterferenceActive: state.phenomenaState.emInterferenceActive,
    flareShimmerIntensity:
      state.phenomenaState.flareShimmerIntensity > 0.25 ? 1 : 0,
    ambientSurgeWarning: Boolean(state.ambientSurgeWarning),
    ambientSurgeActive: Boolean(state.ambientSurgeActive),
    ambientSurgeSheltered: Boolean(state.ambientSurgeSheltered),
    ambientSurgeShelterName: state.ambientSurgeShelterName ?? null,
    sectorHazardProfile:
      state.sectors[sectorKey(state.currentGridX, state.currentGridY)]
        ?.hazardProfile ?? 'NONE',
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
    hailableTrader: nearestTrader
      ? {
          id: nearestTrader.trader.id,
          callsign: nearestTrader.trader.callsign,
          shipName: nearestTrader.trader.shipName,
          distance: Math.round(nearestTrader.distance),
        }
      : null,
    hailableNpcOutpost: nearestNpcOutpost
      ? {
          factionId: nearestNpcOutpost.faction.id,
          factionName: nearestNpcOutpost.faction.name,
          stationName: nearestNpcOutpost.faction.outpost.stationName,
          colorHex: nearestNpcOutpost.faction.colorHex,
          distance: Math.round(nearestNpcOutpost.distance),
        }
      : null,
    engageableVoidgate: engageableGate
      ? {
          id: engageableGate.gate.id,
          name: engageableGate.gate.name,
          distance: Math.round(engageableGate.distance),
          networkCount: engageableGate.networkCount,
        }
      : null,
    salvageableFallenVoidgate: salvageableWreck
      ? {
          id: salvageableWreck.wreck.id,
          name: salvageableWreck.wreck.name,
          distance: Math.round(salvageableWreck.distance),
          coresRecovered: salvageableWreck.coresRecovered,
        }
      : null,
    manualColonyDelivery: getManualColonyDeliveryOffer(state),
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
function areHailableTradersEqual(
  a: HailableFreeTraderHud | null,
  b: HailableFreeTraderHud | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.callsign === b.callsign &&
    Math.abs(a.distance - b.distance) < 25
  );
}

function areHailableNpcOutpostsEqual(
  a: HailableNpcOutpostHud | null,
  b: HailableNpcOutpostHud | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.factionId === b.factionId &&
    Math.abs(a.distance - b.distance) < 25
  );
}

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
  const hailableTrader = areHailableTradersEqual(
    prev.hailableTrader,
    next.hailableTrader,
  )
    ? prev.hailableTrader
    : next.hailableTrader;
  const hailableNpcOutpost = areHailableNpcOutpostsEqual(
    prev.hailableNpcOutpost,
    next.hailableNpcOutpost,
  )
    ? prev.hailableNpcOutpost
    : next.hailableNpcOutpost;
  const engageableVoidgate =
    prev.engageableVoidgate === next.engageableVoidgate ||
    (prev.engageableVoidgate !== null &&
      next.engageableVoidgate !== null &&
      prev.engageableVoidgate.id === next.engageableVoidgate.id &&
      prev.engageableVoidgate.name === next.engageableVoidgate.name &&
      prev.engageableVoidgate.networkCount ===
        next.engageableVoidgate.networkCount &&
      Math.abs(
        prev.engageableVoidgate.distance - next.engageableVoidgate.distance,
      ) < 10)
      ? prev.engageableVoidgate
      : next.engageableVoidgate;
  const salvageableFallenVoidgate =
    prev.salvageableFallenVoidgate === next.salvageableFallenVoidgate ||
    (prev.salvageableFallenVoidgate !== null &&
      next.salvageableFallenVoidgate !== null &&
      prev.salvageableFallenVoidgate.id === next.salvageableFallenVoidgate.id &&
      prev.salvageableFallenVoidgate.coresRecovered ===
        next.salvageableFallenVoidgate.coresRecovered &&
      Math.abs(
        prev.salvageableFallenVoidgate.distance -
          next.salvageableFallenVoidgate.distance,
      ) < 10)
      ? prev.salvageableFallenVoidgate
      : next.salvageableFallenVoidgate;
  const manualColonyDelivery =
    prev.manualColonyDelivery === next.manualColonyDelivery ||
    (prev.manualColonyDelivery !== null &&
      next.manualColonyDelivery !== null &&
      prev.manualColonyDelivery.colonyKey ===
        next.manualColonyDelivery.colonyKey &&
      prev.manualColonyDelivery.cropItemId ===
        next.manualColonyDelivery.cropItemId &&
      prev.manualColonyDelivery.colonyName ===
        next.manualColonyDelivery.colonyName &&
      prev.manualColonyDelivery.colonyTier ===
        next.manualColonyDelivery.colonyTier)
      ? prev.manualColonyDelivery
      : next.manualColonyDelivery;

  const wildlifeTargetHud =
    prev.wildlifeTargetHud === next.wildlifeTargetHud ||
    (prev.wildlifeTargetHud !== null &&
      next.wildlifeTargetHud !== null &&
      prev.wildlifeTargetHud.entityId === next.wildlifeTargetHud.entityId &&
      prev.wildlifeTargetHud.extractionStatus ===
        next.wildlifeTargetHud.extractionStatus &&
      prev.wildlifeTargetHud.isBeamContainment ===
        next.wildlifeTargetHud.isBeamContainment &&
      prev.wildlifeTargetHud.hullRatio === next.wildlifeTargetHud.hullRatio &&
      prev.wildlifeTargetHud.shieldRatio ===
        next.wildlifeTargetHud.shieldRatio &&
      prev.wildlifeTargetHud.containmentProgress ===
        next.wildlifeTargetHud.containmentProgress)
      ? prev.wildlifeTargetHud
      : next.wildlifeTargetHud;

  if (
    prev.cruiseActive === next.cruiseActive &&
    prev.cruiseToggled === next.cruiseToggled &&
    prev.cruiseCapReason === next.cruiseCapReason &&
    Math.round(prev.cruiseFuel) === Math.round(next.cruiseFuel) &&
    (prev.cruiseFuel > 0) === (next.cruiseFuel > 0) &&
    prev.maxCruiseFuel === next.maxCruiseFuel &&
    prev.hydrogenInCargo === next.hydrogenInCargo &&
    prev.heliumInCargo === next.heliumInCargo &&
    prev.fuelCellsInCargo === next.fuelCellsInCargo &&
    prev.miningBeamActive === next.miningBeamActive &&
    prev.miningExtractionStatus === next.miningExtractionStatus &&
    wildlifeTargetHud === prev.wildlifeTargetHud &&
    prev.weaponFiring === next.weaponFiring &&
    prev.weaponHeat === next.weaponHeat &&
    prev.weaponOverheated === next.weaponOverheated &&
    prev.weaponAmmoMode === next.weaponAmmoMode &&
    prev.weaponAmmoInCargo === next.weaponAmmoInCargo &&
    prev.weaponAccentColor === next.weaponAccentColor &&
    prev.weaponShortLabel === next.weaponShortLabel &&
    prev.scoopActive === next.scoopActive &&
    prev.scoopMode === next.scoopMode &&
    prev.scoopSourceName === next.scoopSourceName &&
    prev.scoopProgress === next.scoopProgress &&
    prev.scoopCargoFull === next.scoopCargoFull &&
    prev.scoopScanRequired === next.scoopScanRequired &&
    prev.passiveMiningEnabled === next.passiveMiningEnabled &&
    prev.cargoUsedSlots === next.cargoUsedSlots &&
    prev.cargoMaxSlots === next.cargoMaxSlots &&
    prev.seed === next.seed &&
    prev.orbitSyncPlanetName === next.orbitSyncPlanetName &&
    prev.isDocked === next.isDocked &&
    prev.dockedStationName === next.dockedStationName &&
    prev.dockedStationKind === next.dockedStationKind &&
    prev.thermalHeat === next.thermalHeat &&
    prev.emInterferenceActive === next.emInterferenceActive &&
    prev.flareShimmerIntensity === next.flareShimmerIntensity &&
    prev.ambientSurgeWarning === next.ambientSurgeWarning &&
    prev.ambientSurgeActive === next.ambientSurgeActive &&
    prev.ambientSurgeSheltered === next.ambientSurgeSheltered &&
    prev.ambientSurgeShelterName === next.ambientSurgeShelterName &&
    prev.sectorHazardProfile === next.sectorHazardProfile &&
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
    trackedContract === prev.trackedContract &&
    hailableTrader === prev.hailableTrader &&
    hailableNpcOutpost === prev.hailableNpcOutpost &&
    engageableVoidgate === prev.engageableVoidgate &&
    salvageableFallenVoidgate === prev.salvageableFallenVoidgate &&
    manualColonyDelivery === prev.manualColonyDelivery
  ) {
    return prev;
  }

  return {
    ...next,
    wildlifeTargetHud,
    scanSummary,
    routeGuidance,
    activeSalvageFuse,
    trackedContract,
    hailableTrader,
    hailableNpcOutpost,
    engageableVoidgate,
    salvageableFallenVoidgate,
    manualColonyDelivery,
  };
}
