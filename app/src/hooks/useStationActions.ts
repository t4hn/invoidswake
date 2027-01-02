import { MutableRefObject, useCallback, useRef, useState } from 'react';
import {
  claimDailyTreasuryInterest,
  depositToTreasury,
  withdrawFromTreasury,
} from '../simulation/treasury';
import type {
  BridgeFeedback,
  HydroponicsFeedback,
  RefineryFeedback,
  RepairUpgradeFeedback,
  ShipyardFeedback,
  StorageTransferFeedback,
  TerrariumFeedback,
} from '../components/ShipyardModal';
import { spaceAudio } from '../simulation/audio';
import {
  abandonSurveyContract,
  acceptSurveyContract,
  assignCrewSpecialist,
  boardHangarShip,
  cancelRefineryJob,
  cancelShipyardJob,
  cancelStationBuildJob,
  claimSurveyContract,
  claimTerritorySystem,
  deliverManualColonySupply,
  dismissCrewSpecialist,
  dismissSalvageLead,
  equipStationSkin,
  establishColony,
  formatCredits,
  formatRefineryDuration,
  getCurrentSector,
  getRefineryOutputDef,
  getStationSkinSpec,
  harvestAllReadyHydroponicsBeds,
  harvestHydroponicsBed,
  hireCrewSpecialist,
  installShipUpgrade,
  plantHydroponicsCrop,
  purchaseStationSkin,
  queueRefineryJob,
  queueShipConstruction,
  queueStationBuildJob,
  refreshContractBoard,
  refreshCrewApplicants,
  renameClaimedCelestialBody,
  renameClaimedSector,
  renameClaimedTerritoryOutpost,
  renameColony,
  renameHangarShip,
  renameHomeBaseStation,
  repairHangarShip,
  resetStationColors,
  resetStationPowerAllocation,
  runObservatorySweep,
  setAdminTestCruiserEnabled,
  setColonySupplySettings,
  setHangarShipLivery,
  setHomeBaseSystem,
  setStationDeckColor,
  setStationPowerAllocation,
  setStationPrimaryColor,
  SHIP_UPGRADE_CATALOG,
  STATION_DECK_CATALOG,
  togglePinSurveyContract,
  undockShip,
  upgradeColony,
  uprootHydroponicsBed,
} from '../simulation/engine';
import { HYDROPONICS_CROP_MAP } from '../simulation/hydroponics';
import {
  getInventoryItemDef,
  isCargoSlotLocked,
  jettisonShipCargoSlot,
  offloadAllShipCargoToWarehouse,
  toggleLockedInventoryItem,
  transferShipSlotToWarehouse,
  transferStoredSpecimenToShip,
  transferWarehouseToShip,
} from '../simulation/inventory';
import {
  formatSpecimenDisplayName,
  formatStasisSpecimenTitle,
} from '../simulation/xenobiology';
import { getShipLiverySpec } from '../simulation/liveries';
import {
  activatePheromoneLure,
  applyBioNutrientConcentrate,
  BioSynthesisRecipeId,
  calibrateTerrariumHabitat,
  collectAllTerrariumHarvests,
  collectTerrariumHarvest,
  enrichTerrariumSpecimen,
  feedTerrariumSpecimen,
  houseSpecimenInTerrarium,
  HouseSpecimenSource,
  renameTerrariumSpecimen,
  repodTerrariumSpecimen,
  synthesizeTerrariumRecipe,
} from '../simulation/terrarium';
import {
  getActiveOwnedShip,
  getEffectiveShipSpec,
  getShipSpec,
} from '../simulation/ships';
import { sectorKey } from '../simulation/worldGen';
import {
  CrewAssignableDeckId,
  HydroponicsCropId,
  NavigationWaypoint,
  PowerGridTargetId,
  ResourceId,
  ShipHullType,
  ShipLiveryId,
  ShipUpgradeSlotId,
  StationDeckLevelId,
  StationSkinId,
  UniverseState,
} from '../types/universe';
import { buildCockpitSnapshot, CockpitSnapshot } from './cockpitSnapshot';
import { ToastMessage } from './useToast';

export interface UseStationActionsParams {
  universeRef: MutableRefObject<UniverseState>;
  scheduleAutoSave: (stateOverride?: UniverseState) => void;
  showToast: (message: ToastMessage, durationMs?: number) => void;
  setActiveWaypoint: (wp: NavigationWaypoint | null) => void;
  setOverlaySnapshot: (state: UniverseState) => void;
  setCockpit: (snapshot: CockpitSnapshot) => void;
  setDrawerOpen: (open: boolean) => void;
  setShipyardOpen: (open: boolean) => void;
  markDockingEventHandled: (eventId: number) => void;
}

/**
 * Encapsulates Outpost station, hangar, refinery, repair/upgrade, storage transfer,
 * cargo jettison, and Home Base callbacks along with their transient deck feedback banners.
 */
export function useStationActions({
  universeRef,
  scheduleAutoSave,
  showToast,
  setActiveWaypoint,
  setOverlaySnapshot,
  setCockpit,
  setDrawerOpen,
  setShipyardOpen,
  markDockingEventHandled,
}: UseStationActionsParams) {
  const [storageFeedback, setStorageFeedback] =
    useState<StorageTransferFeedback | null>(null);
  const storageFeedbackIdRef = useRef<number>(0);

  const [refineryFeedback, setRefineryFeedback] =
    useState<RefineryFeedback | null>(null);
  const refineryFeedbackIdRef = useRef<number>(0);

  const [repairUpgradeFeedback, setRepairUpgradeFeedback] =
    useState<RepairUpgradeFeedback | null>(null);
  const repairUpgradeFeedbackIdRef = useRef<number>(0);

  const [shipyardFeedback, setShipyardFeedback] =
    useState<ShipyardFeedback | null>(null);
  const shipyardFeedbackIdRef = useRef<number>(0);

  const [bridgeFeedback, setBridgeFeedback] =
    useState<BridgeFeedback | null>(null);
  const bridgeFeedbackIdRef = useRef<number>(0);

  const [hydroponicsFeedback, setHydroponicsFeedback] =
    useState<HydroponicsFeedback | null>(null);
  const hydroponicsFeedbackIdRef = useRef<number>(0);

  const [terrariumFeedback, setTerrariumFeedback] =
    useState<TerrariumFeedback | null>(null);
  const terrariumFeedbackIdRef = useRef<number>(0);

  const clearStationFeedback = useCallback(() => {
    setBridgeFeedback(null);
    setHydroponicsFeedback(null);
    setTerrariumFeedback(null);
    setStorageFeedback(null);
    setRefineryFeedback(null);
    setRepairUpgradeFeedback(null);
    setShipyardFeedback(null);
  }, []);

  const pushShipyardCompletionFeedback = useCallback((completedName: string) => {
    shipyardFeedbackIdRef.current += 1;
    setShipyardFeedback({
      id: shipyardFeedbackIdRef.current,
      tone: 'success',
      headline: `Construction Complete · ${completedName}`,
      detail: 'Berthed in your Outpost Hangar Roster and ready to board',
    });
  }, []);

  const handleClaimTerritory = useCallback(
    (gridX: number, gridY: number, outpostName?: string) => {
      const prev = universeRef.current;
      const res = claimTerritorySystem(prev, gridX, gridY, outpostName);
      if (!res.claimed || !res.territory) {
        spaceAudio.playUiTick();
        showToast(
          {
            title: 'TERRITORY CLAIM UNAVAILABLE',
            subtitle:
              res.reason === 'INSUFFICIENT_FUNDS'
                ? 'Insufficient Credits or refined materials in Warehouse / Cargo'
                : 'Sector must be visited and unclaimed',
            tone: 'warning',
          },
          2600,
        );
        return;
      }

      spaceAudio.playRepairComplete();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      showToast(
        {
          title: `TERRITORY CLAIMED · ${res.territory.outpostName.toUpperCase()}`,
          subtitle: `Frontier Outpost deployed at (${gridX}, ${gridY}) · Shared Warehouse & Repair online`,
          tone: 'info',
        },
        3400,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleRenameClaimedTerritory = useCallback(
    (gridX: number, gridY: number, newName: string) => {
      const prev = universeRef.current;
      const updated = renameClaimedTerritoryOutpost(prev, gridX, gridY, newName);
      if (updated === prev) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setActiveWaypoint(updated.activeWaypoint);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);
    },
    [
      universeRef,
      setActiveWaypoint,
      setOverlaySnapshot,
      setCockpit,
      scheduleAutoSave,
    ],
  );

  const handleRenameSector = useCallback(
    (gridX: number, gridY: number, newName: string) => {
      const prev = universeRef.current;
      const updated = renameClaimedSector(prev, gridX, gridY, newName);
      if (updated === prev) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleRenameCelestialBody = useCallback(
    (gridX: number, gridY: number, bodyId: string, newName: string) => {
      const prev = universeRef.current;
      const updated = renameClaimedCelestialBody(
        prev,
        gridX,
        gridY,
        bodyId,
        newName,
      );
      if (updated === prev) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setActiveWaypoint(updated.activeWaypoint);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);
    },
    [
      universeRef,
      setActiveWaypoint,
      setOverlaySnapshot,
      setCockpit,
      scheduleAutoSave,
    ],
  );

  const handleSetHomeBase = useCallback(
    (gridX: number, gridY: number, stationName?: string) => {
      const prev = universeRef.current;
      const updated = setHomeBaseSystem(prev, gridX, gridY, stationName);
      if (updated === prev || !updated.homeBase) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setActiveWaypoint(updated.activeWaypoint);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);

      const targetSector = updated.sectors[sectorKey(gridX, gridY)];
      const hostPlanet = targetSector?.planets[updated.homeBase.planetIndex];
      showToast(
        {
          title: `HOME BASE · ${updated.homeBase.stationName.toUpperCase()}`,
          subtitle: hostPlanet
            ? `Outpost deployed in orbit around ${hostPlanet.name}`
            : `Outpost deployed in Sector (${gridX}, ${gridY})`,
          tone: 'info',
        },
        3000,
      );
    },
    [
      universeRef,
      setActiveWaypoint,
      setOverlaySnapshot,
      setCockpit,
      scheduleAutoSave,
      showToast,
    ],
  );

  const handleRenameHomeBase = useCallback(
    (stationName: string) => {
      const prev = universeRef.current;
      const updated = renameHomeBaseStation(prev, stationName);
      if (updated === prev || !updated.homeBase) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setActiveWaypoint(updated.activeWaypoint);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);
    },
    [
      universeRef,
      setActiveWaypoint,
      setOverlaySnapshot,
      setCockpit,
      scheduleAutoSave,
    ],
  );

  const handleUndock = useCallback(() => {
    const prev = universeRef.current;
    if (!prev.ship.isDocked) return;
    const stationName = prev.ship.dockedStationName ?? 'Frontier Outpost';
    const updated = undockShip(prev);
    universeRef.current = updated;
    if (updated.lastDockingEvent) {
      markDockingEventHandled(updated.lastDockingEvent.id);
    }
    spaceAudio.playDocking(false);
    setOverlaySnapshot(updated);
    setCockpit(buildCockpitSnapshot(updated));
    setDrawerOpen(false);
    setShipyardOpen(false);
    scheduleAutoSave(updated);
    showToast(
      {
        title: `UNDOCKED · ${stationName.toUpperCase()}`,
        subtitle: 'Free-flight thrusters online',
        tone: 'neutral',
      },
      2100,
    );
  }, [
    universeRef,
    markDockingEventHandled,
    setOverlaySnapshot,
    setCockpit,
    setDrawerOpen,
    setShipyardOpen,
    scheduleAutoSave,
    showToast,
  ]);

  const handleBoardShip = useCallback(
    (shipId: string) => {
      const prev = universeRef.current;
      const updated = boardHangarShip(prev, shipId);
      if (updated === prev) return;

      spaceAudio.playDocking(true);
      universeRef.current = updated;
      setStorageFeedback(null);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);

      const boarded = getActiveOwnedShip(
        updated.hangarShips,
        updated.activeShipId,
      );
      const spec = getShipSpec(boarded.hullType);
      showToast(
        {
          title: `BOARDED · ${boarded.customName.toUpperCase()}`,
          subtitle: `${spec.modelName} · ${spec.roleLabel}`,
          tone: 'info',
        },
        2400,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleRepairShip = useCallback(
    (shipId: string) => {
      const prev = universeRef.current;
      const result = repairHangarShip(prev, shipId);
      if (!result.repaired) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'INSUFFICIENT REPAIR MATERIALS',
            subtitle:
              'Gather more ore or offload to the Outpost Warehouse to complete repairs',
            tone: 'warning',
          },
          2600,
        );
        return;
      }

      spaceAudio.playRepairComplete();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);

      const repairedShip = result.nextState.hangarShips.find(
        (s) => s.id === shipId,
      );
      repairUpgradeFeedbackIdRef.current += 1;
      setRepairUpgradeFeedback({
        id: repairUpgradeFeedbackIdRef.current,
        tone: 'success',
        headline: `Hull Repaired · ${repairedShip?.customName ?? 'Vessel'}`,
        detail: `Restored +${result.repairedHull} Hull Integrity to 100%`,
      });
      showToast(
        {
          title: `HULL REPAIRED · ${(repairedShip?.customName ?? 'VESSEL').toUpperCase()}`,
          subtitle: `Restored +${result.repairedHull} Hull Integrity at Frontier Drydock`,
          tone: 'info',
        },
        2500,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleInstallUpgrade = useCallback(
    (shipId: string, slotId: ShipUpgradeSlotId) => {
      const prev = universeRef.current;
      const result = installShipUpgrade(prev, shipId, slotId);
      if (!result.installed) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'CANNOT INSTALL UPGRADE',
            subtitle: 'Refine required components in the Refinery Deck first',
            tone: 'warning',
          },
          2400,
        );
        return;
      }

      spaceAudio.playRepairComplete();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);

      const track = SHIP_UPGRADE_CATALOG[slotId];
      const tierLabel = `Mk ${result.newTier}`;
      repairUpgradeFeedbackIdRef.current += 1;
      setRepairUpgradeFeedback({
        id: repairUpgradeFeedbackIdRef.current,
        tone: 'success',
        headline: `Installed ${track.name} ${tierLabel} on ${result.shipName}`,
        detail:
          track.tiers[result.newTier - 1]?.effectSummary ?? 'System upgraded',
      });
      showToast(
        {
          title: `UPGRADE INSTALLED · ${track.shortName.toUpperCase()} ${tierLabel}`,
          subtitle: `${result.shipName} — ${track.tiers[result.newTier - 1]?.effectSummary ?? ''}`,
          tone: 'info',
        },
        2600,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleRefineMaterial = useCallback(
    (recipeId: string, batches: number) => {
      const prev = universeRef.current;
      const result = queueRefineryJob(prev, recipeId, batches);
      if (!result.queued) {
        spaceAudio.playCargoHoldFull();
        return;
      }

      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);

      const outDef = getRefineryOutputDef(result.outputItemId);
      refineryFeedbackIdRef.current += 1;
      setRefineryFeedback({
        id: refineryFeedbackIdRef.current,
        headline: `Queued ${result.outputQuantity.toLocaleString('en-US')}× ${outDef.name}`,
        detail: `Processing time: ${formatRefineryDuration(result.totalDurationSeconds)} · Deposits automatically into Warehouse`,
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleCancelRefineryJob = useCallback(
    (jobId: string) => {
      const prev = universeRef.current;
      const result = cancelRefineryJob(prev, jobId);
      if (!result.cancelled) return;

      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      scheduleAutoSave(result.nextState);

      const outName = result.outputItemId
        ? getRefineryOutputDef(result.outputItemId).name
        : 'Processing Job';
      refineryFeedbackIdRef.current += 1;
      setRefineryFeedback({
        id: refineryFeedbackIdRef.current,
        headline: `Cancelled ${outName} Job`,
        detail: `Refunded raw inputs for ${result.refundedBatches} remaining batch${result.refundedBatches === 1 ? '' : 'es'} to Outpost Warehouse`,
      });
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleRenameShip = useCallback(
    (shipId: string, newName: string) => {
      const prev = universeRef.current;
      const updated = renameHangarShip(prev, shipId, newName);
      if (updated === prev) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setOverlaySnapshot(updated);
      scheduleAutoSave(updated);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleSetShipLivery = useCallback(
    (shipId: string, liveryId: ShipLiveryId) => {
      const prev = universeRef.current;
      const updated = setHangarShipLivery(prev, shipId, liveryId);
      if (updated === prev) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setOverlaySnapshot(updated);
      scheduleAutoSave(updated);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleConstructShip = useCallback(
    (hullType: ShipHullType) => {
      const prev = universeRef.current;
      const result = queueShipConstruction(prev, hullType);
      if (!result.queued) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'CANNOT START CONSTRUCTION',
            subtitle: 'Dock at Outpost with required refined components first',
            tone: 'warning',
          },
          2400,
        );
        return;
      }

      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);

      const spec = getShipSpec(hullType);
      shipyardFeedbackIdRef.current += 1;
      setShipyardFeedback({
        id: shipyardFeedbackIdRef.current,
        tone: 'info',
        headline: `Drydock Assembly Started · ${spec.modelName}`,
        detail: `Estimated completion: ${formatRefineryDuration(result.totalDurationSeconds)} · Berths automatically in Hangar`,
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleCancelShipyardJob = useCallback(
    (jobId: string) => {
      const prev = universeRef.current;
      const result = cancelShipyardJob(prev, jobId);
      if (!result.cancelled) return;

      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      scheduleAutoSave(result.nextState);

      const modelName = result.hullType
        ? getShipSpec(result.hullType).modelName
        : 'Vessel';
      shipyardFeedbackIdRef.current += 1;
      setShipyardFeedback({
        id: shipyardFeedbackIdRef.current,
        tone: 'info',
        headline: `Cancelled ${modelName} Construction`,
        detail: 'Refunded 100% of blueprint components to Outpost Warehouse',
      });
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleToggleAdminTestCruiser = useCallback(() => {
    const prev = universeRef.current;
    const currentlyHas = prev.hangarShips.some(
      (s) => s.hullType === 'HEAVY_CRUISER',
    );
    const nextEnabled = !currentlyHas;
    const updated = setAdminTestCruiserEnabled(prev, nextEnabled);
    if (updated === prev) return;

    spaceAudio.playUiTick();
    universeRef.current = updated;
    setOverlaySnapshot(updated);
    setCockpit(buildCockpitSnapshot(updated));
    scheduleAutoSave(updated);

    showToast(
      {
        title: nextEnabled
          ? 'TEST CRUISER BERTHED · VALKYRIE'
          : 'TEST CRUISER REMOVED',
        subtitle: nextEnabled
          ? 'Valkyrie Heavy Cruiser is now ready to board in the Outpost Shipyard'
          : 'Removed Valkyrie Heavy Cruiser (any onboard cargo moved to Warehouse)',
        tone: 'info',
      },
      2600,
    );
  }, [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast]);

  const handleToggleLockedInventoryItem = useCallback(
    (itemId: string) => {
      spaceAudio.playUiTick();
      const nextState = toggleLockedInventoryItem(universeRef.current, itemId);
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleJettisonCargoSlot = useCallback(
    (slotIndex: number) => {
      const activeShip = getActiveOwnedShip(
        universeRef.current.hangarShips,
        universeRef.current.activeShipId,
      );
      const targetSlot = activeShip.cargo[slotIndex];
      if (
        targetSlot &&
        isCargoSlotLocked(targetSlot, universeRef.current.lockedInventoryItemIds)
      ) {
        spaceAudio.playUiTick();
        return;
      }

      const { nextState, droppedItemId, droppedQuantity } =
        jettisonShipCargoSlot(universeRef.current, slotIndex);
      if (!droppedItemId || droppedQuantity <= 0) return;

      spaceAudio.playCargoJettison();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);

      if (targetSlot?.specimen) {
        showToast(
          {
            title: `RELEASED · ${formatStasisSpecimenTitle(targetSlot.specimen).toUpperCase()}`,
            subtitle: 'Stasis Specimen Pod released back into space',
            tone: 'neutral',
          },
          2400,
        );
        return;
      }

      const itemDef = getInventoryItemDef(droppedItemId);
      showToast(
        {
          title: `JETTISONED · ${droppedQuantity}× ${(itemDef?.name ?? droppedItemId).toUpperCase()}`,
          subtitle: 'Cargo bay vented into space',
          tone: 'neutral',
        },
        2200,
      );
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave, showToast],
  );

  const handleTransferShipToWarehouse = useCallback(
    (
      slotIndex: number,
      quantity: number | 'ALL',
      expectedItemId?: string,
    ) => {
      const activeBefore = getActiveOwnedShip(
        universeRef.current.hangarShips,
        universeRef.current.activeShipId,
      );
      const sourceSpecimen = activeBefore.cargo[slotIndex]?.specimen;

      const { nextState, moved, itemId, newWarehouseQuantity } =
        transferShipSlotToWarehouse(
          universeRef.current,
          slotIndex,
          quantity,
          expectedItemId,
        );
      if (moved <= 0 || !itemId) return;

      spaceAudio.playCargoTransfer();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);

      const itemDef = getInventoryItemDef(itemId);
      const itemName = sourceSpecimen
        ? formatStasisSpecimenTitle(sourceSpecimen)
        : (itemDef?.name ?? itemId);
      storageFeedbackIdRef.current += 1;
      setStorageFeedback({
        id: storageFeedbackIdRef.current,
        direction: 'TO_WAREHOUSE',
        headline: sourceSpecimen
          ? `Stored ${itemName} → Cryogenic Stasis Vault`
          : `Stored ${moved.toLocaleString('en-US')}× ${itemName} → Outpost Warehouse`,
        detail: sourceSpecimen
          ? `${newWarehouseQuantity} Stasis ${newWarehouseQuantity === 1 ? 'Pod' : 'Pods'} preserved in station vault`
          : `${newWarehouseQuantity.toLocaleString('en-US')} ${itemName} now in warehouse`,
      });
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleOffloadAllToWarehouse = useCallback(() => {
    const { nextState, totalMovedUnits, slotsCleared, totalWarehouseUnits } =
      offloadAllShipCargoToWarehouse(universeRef.current);
    if (totalMovedUnits <= 0) return;

    spaceAudio.playCargoTransfer();
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    scheduleAutoSave(nextState);

    storageFeedbackIdRef.current += 1;
    setStorageFeedback({
      id: storageFeedbackIdRef.current,
      direction: 'TO_WAREHOUSE',
      headline: `Offloaded ${totalMovedUnits.toLocaleString('en-US')} units → Outpost Warehouse`,
      detail: `${slotsCleared} ${slotsCleared === 1 ? 'bay' : 'bays'} cleared · ${totalWarehouseUnits.toLocaleString('en-US')} total units in warehouse`,
    });
  }, [universeRef, setOverlaySnapshot, scheduleAutoSave]);

  const handleTransferWarehouseToShip = useCallback(
    (itemId: string, quantity: number | 'ALL') => {
      const { nextState, moved, holdFull, remainingWarehouseQuantity } =
        transferWarehouseToShip(universeRef.current, itemId, quantity);
      const itemDef = getInventoryItemDef(itemId);
      const itemName = itemDef?.name ?? itemId;

      if (holdFull) {
        spaceAudio.playUiTick();
        storageFeedbackIdRef.current += 1;
        setStorageFeedback({
          id: storageFeedbackIdRef.current,
          direction: 'HOLD_FULL',
          headline: `Hold Full — could not load ${itemName}`,
          detail: 'Store cargo or swap to a larger hull in the Shipyard tab',
        });
        return;
      }
      if (moved <= 0) return;

      spaceAudio.playCargoTransfer();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);

      const activeShip = getActiveOwnedShip(
        nextState.hangarShips,
        nextState.activeShipId,
      );
      const maxSlots = getEffectiveShipSpec(activeShip).cargoSlots;
      storageFeedbackIdRef.current += 1;
      setStorageFeedback({
        id: storageFeedbackIdRef.current,
        direction: 'TO_SHIP',
        headline: `Loaded ${moved.toLocaleString('en-US')}× ${itemName} → ${activeShip.customName}`,
        detail: `Hold ${activeShip.cargo.length}/${maxSlots} bays · ${remainingWarehouseQuantity.toLocaleString('en-US')} remaining in warehouse`,
      });
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleTransferStoredSpecimenToShip = useCallback(
    (specimenId: string) => {
      const { nextState, moved, holdFull, specimen } =
        transferStoredSpecimenToShip(universeRef.current, specimenId);
      const title = specimen
        ? formatStasisSpecimenTitle(specimen)
        : 'Stasis Specimen Pod';

      if (holdFull) {
        spaceAudio.playUiTick();
        storageFeedbackIdRef.current += 1;
        setStorageFeedback({
          id: storageFeedbackIdRef.current,
          direction: 'HOLD_FULL',
          headline: `Hold Full — could not load ${title}`,
          detail: 'Clear a Cargo Bay or swap to a larger hull first',
        });
        return;
      }
      if (!moved) return;

      spaceAudio.playCargoTransfer();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      scheduleAutoSave(nextState);

      const activeShip = getActiveOwnedShip(
        nextState.hangarShips,
        nextState.activeShipId,
      );
      const maxSlots = getEffectiveShipSpec(activeShip).cargoSlots;
      storageFeedbackIdRef.current += 1;
      setStorageFeedback({
        id: storageFeedbackIdRef.current,
        direction: 'TO_SHIP',
        headline: `Loaded ${title} → ${activeShip.customName}`,
        detail: `Hold ${activeShip.cargo.length}/${maxSlots} bays · ${(nextState.storedSpecimens ?? []).length} remaining in Stasis Vault`,
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleAcceptContract = useCallback(
    (contractId: string) => {
      const prev = universeRef.current;
      const result = acceptSurveyContract(prev, contractId);
      if (!result.accepted || !result.contract) {
        spaceAudio.playCargoHoldFull();
        return;
      }
      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);
      bridgeFeedbackIdRef.current += 1;
      setBridgeFeedback({
        id: bridgeFeedbackIdRef.current,
        tone: 'info',
        headline: `Contract Accepted · ${result.contract.title}`,
        detail: result.contract.description,
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleAbandonContract = useCallback(
    (contractId: string) => {
      const prev = universeRef.current;
      const result = abandonSurveyContract(prev, contractId);
      if (!result.abandoned) return;
      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);
      bridgeFeedbackIdRef.current += 1;
      setBridgeFeedback({
        id: bridgeFeedbackIdRef.current,
        tone: 'warning',
        headline: `Contract Abandoned · ${result.title}`,
        detail: 'Active contract slot freed on the Command Bridge',
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleClaimContract = useCallback(
    (contractId: string) => {
      const prev = universeRef.current;
      const result = claimSurveyContract(prev, contractId);
      if (!result.claimed) return;
      spaceAudio.playRepairComplete();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);
      bridgeFeedbackIdRef.current += 1;
      setBridgeFeedback({
        id: bridgeFeedbackIdRef.current,
        tone: 'success',
        headline: `Contract Paid · +${formatCredits(result.creditsAwarded)}`,
        detail: `${result.title} complete · Wallet balance: ${formatCredits(result.nextState.credits)}`,
      });
      showToast(
        {
          title: `PAYOUT CREDITED · +${formatCredits(result.creditsAwarded)}`,
          subtitle: `${result.title} · Total: ${formatCredits(result.nextState.credits)}`,
          tone: 'info',
        },
        3000,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleTogglePinContract = useCallback(
    (contractId: string) => {
      const prev = universeRef.current;
      const next = togglePinSurveyContract(prev, contractId);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      setCockpit(buildCockpitSnapshot(next));
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleRefreshContracts = useCallback(() => {
    const prev = universeRef.current;
    const next = refreshContractBoard(prev);
    if (next === prev) return;
    spaceAudio.playUiTick();
    universeRef.current = next;
    setOverlaySnapshot(next);
    scheduleAutoSave(next);
    bridgeFeedbackIdRef.current += 1;
    setBridgeFeedback({
      id: bridgeFeedbackIdRef.current,
      tone: 'info',
      headline: 'Subspace Comms Cycled',
      detail: 'Fresh frontier survey contracts received on the Bridge',
    });
  }, [universeRef, setOverlaySnapshot, scheduleAutoSave]);

  const handleDismissSalvageLead = useCallback(
    (leadId: string) => {
      const prev = universeRef.current;
      const next = dismissSalvageLead(prev, leadId);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      setCockpit(buildCockpitSnapshot(next));
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleBuildOrUpgradeDeck = useCallback(
    (deckId: StationDeckLevelId) => {
      const prev = universeRef.current;
      const result = queueStationBuildJob(prev, deckId);
      if (!result.queued) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'CONSTRUCTION BLOCKED',
            subtitle: result.reason ?? 'Unable to start station construction',
            tone: 'warning',
          },
          2400,
        );
        return;
      }
      spaceAudio.playCargoTransfer();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);

      const deckName = STATION_DECK_CATALOG[deckId].name;
      const isNewDeck = result.targetLevel === 1;
      const mkLabel =
        result.targetLevel === 3
          ? 'Mk III'
          : result.targetLevel === 2
            ? 'Mk II'
            : 'Mk I';
      showToast(
        {
          title: isNewDeck
            ? `CONSTRUCTING · ${deckName.toUpperCase()}`
            : `UPGRADING · ${deckName.toUpperCase()} ${mkLabel}`,
          subtitle: `Est. completion in ${formatRefineryDuration(result.totalDurationSeconds)}`,
          tone: 'info',
        },
        2600,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleCancelStationBuildJob = useCallback(
    (jobId: string) => {
      const prev = universeRef.current;
      const result = cancelStationBuildJob(prev, jobId);
      if (!result.cancelled) return;
      spaceAudio.playUiTick();
      universeRef.current = result.nextState;
      setOverlaySnapshot(result.nextState);
      setCockpit(buildCockpitSnapshot(result.nextState));
      scheduleAutoSave(result.nextState);

      const deckName = result.deckId
        ? STATION_DECK_CATALOG[result.deckId].name
        : 'Station Deck';
      showToast(
        {
          title: `CONSTRUCTION CANCELLED · ${deckName.toUpperCase()}`,
          subtitle: '100% of Credits and materials refunded to Outpost',
          tone: 'neutral',
        },
        2400,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleSetPowerAllocation = useCallback(
    (target: PowerGridTargetId, pips: number) => {
      const prev = universeRef.current;
      const next = setStationPowerAllocation(prev, target, pips);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleResetPowerAllocation = useCallback(() => {
    const prev = universeRef.current;
    const next = resetStationPowerAllocation(prev);
    if (next === prev) return;
    spaceAudio.playUiTick();
    universeRef.current = next;
    setOverlaySnapshot(next);
    scheduleAutoSave(next);
  }, [universeRef, setOverlaySnapshot, scheduleAutoSave]);

  const handleSetStationPrimaryColor = useCallback(
    (hex: string | null) => {
      const prev = universeRef.current;
      const next = setStationPrimaryColor(prev, hex);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleSetStationDeckColor = useCallback(
    (deckId: StationDeckLevelId, hex: string | null) => {
      const prev = universeRef.current;
      const next = setStationDeckColor(prev, deckId, hex);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleResetStationColors = useCallback(() => {
    const prev = universeRef.current;
    const next = resetStationColors(prev);
    if (next === prev) return;
    spaceAudio.playUiTick();
    universeRef.current = next;
    setOverlaySnapshot(next);
    scheduleAutoSave(next);
  }, [universeRef, setOverlaySnapshot, scheduleAutoSave]);

  const handleDepositTreasury = useCallback(
    (amount: number) => {
      const prev = universeRef.current;
      const res = depositToTreasury(prev, amount);
      if (!res.ok) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'DEPOSIT FAILED',
            subtitle: res.reason ?? 'Unable to deposit credits',
            tone: 'warning',
          },
          2200,
        );
        return;
      }
      spaceAudio.playUiTick();
      universeRef.current = res.state;
      setOverlaySnapshot(res.state);
      scheduleAutoSave(res.state);
      showToast(
        {
          title: 'VAULT DEPOSIT',
          subtitle: `${formatCredits(res.amount)} transferred to Treasury Vault`,
          tone: 'info',
        },
        2200,
      );
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave, showToast],
  );

  const handleWithdrawTreasury = useCallback(
    (amount: number) => {
      const prev = universeRef.current;
      const res = withdrawFromTreasury(prev, amount);
      if (!res.ok) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'WITHDRAWAL FAILED',
            subtitle: res.reason ?? 'Unable to withdraw credits',
            tone: 'warning',
          },
          2200,
        );
        return;
      }
      spaceAudio.playUiTick();
      universeRef.current = res.state;
      setOverlaySnapshot(res.state);
      scheduleAutoSave(res.state);
      showToast(
        {
          title: 'VAULT WITHDRAWAL',
          subtitle: `${formatCredits(res.amount)} transferred to Wallet`,
          tone: 'info',
        },
        2200,
      );
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave, showToast],
  );

  const handleClaimTreasuryInterest = useCallback(() => {
    const prev = universeRef.current;
    const res = claimDailyTreasuryInterest(prev);
    if (res.interestEarned <= 0) {
      spaceAudio.playCargoHoldFull();
      showToast(
        {
          title: 'NO INTEREST READY',
          subtitle: 'Daily interest has already been collected or vault is empty',
          tone: 'warning',
        },
        2200,
      );
      return;
    }
    spaceAudio.playRepairComplete();
    universeRef.current = res.state;
    setOverlaySnapshot(res.state);
    scheduleAutoSave(res.state);
    const dayLabel = res.daysApplied === 1 ? '1 day' : `${res.daysApplied} days`;
    showToast(
      {
        title: 'INTEREST COLLECTED',
        subtitle: `+${formatCredits(res.interestEarned)} compounded into Vault (${dayLabel})`,
        tone: 'info',
      },
      2600,
    );
  }, [universeRef, setOverlaySnapshot, scheduleAutoSave, showToast]);

  const handlePurchaseStationSkin = useCallback(
    (skinId: StationSkinId) => {
      const prev = universeRef.current;
      const spec = getStationSkinSpec(skinId);
      const res = purchaseStationSkin(prev, skinId);
      if (!res.purchased) {
        spaceAudio.playCargoHoldFull();
        if (res.reason === 'INSUFFICIENT_CREDITS') {
          showToast(
            {
              title: 'INSUFFICIENT CREDITS',
              subtitle: `${spec.name} requires ${formatCredits(spec.costCredits)}`,
              tone: 'warning',
            },
            2400,
          );
        }
        return;
      }
      spaceAudio.playRepairComplete();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);
      showToast(
        {
          title: `STATION HULL REFIT · ${spec.name.toUpperCase()}`,
          subtitle: `Unlocked for ${formatCredits(res.creditsSpent)} · Equipped & ready to swap anytime`,
          tone: 'info',
        },
        3200,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleEquipStationSkin = useCallback(
    (skinId: StationSkinId) => {
      const prev = universeRef.current;
      const res = equipStationSkin(prev, skinId);
      if (!res.equipped) return;
      const spec = getStationSkinSpec(skinId);
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      scheduleAutoSave(res.nextState);
      showToast(
        {
          title: `STATION ARCHITECTURE · ${spec.name.toUpperCase()}`,
          subtitle: 'Exterior station hull configuration updated',
          tone: 'info',
        },
        2200,
      );
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave, showToast],
  );

  const handleRunObservatorySweep = useCallback(() => {
    const prev = universeRef.current;
    const res = runObservatorySweep(prev);
    if (!res.swept || !res.result) {
      spaceAudio.playCargoHoldFull();
      showToast(
        {
          title: 'OBSERVATORY SWEEP UNAVAILABLE',
          subtitle: res.reason ?? 'Unable to run deep-space sweep',
          tone: 'warning',
        },
        2400,
      );
      return;
    }
    spaceAudio.playScanLock(res.result.newlyChartedCount > 0);
    universeRef.current = res.nextState;
    setOverlaySnapshot(res.nextState);
    setCockpit(buildCockpitSnapshot(res.nextState));
    scheduleAutoSave(res.nextState);

    showToast(
      {
        title: `SUBSPACE SWEEP COMPLETE · ${res.result.newlyChartedCount} NEW SECTORS`,
        subtitle: res.result.decodedLeadTitle
          ? `Decoded Salvage Lead: ${res.result.decodedLeadTitle}`
          : `${res.result.totalScannedCount} sectors telemetry-updated on Sector Chart`,
        tone: 'info',
      },
      3200,
    );
  }, [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast]);

  const handleHireCrewSpecialist = useCallback(
    (applicantId: string) => {
      const prev = universeRef.current;
      const res = hireCrewSpecialist(prev, applicantId);
      if (!res.hired || !res.specialist) {
        spaceAudio.playCargoHoldFull();
        showToast(
          {
            title: 'RECRUITMENT BLOCKED',
            subtitle: res.reason ?? 'Unable to recruit specialist',
            tone: 'warning',
          },
          2200,
        );
        return;
      }
      spaceAudio.playRepairComplete();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);
      showToast(
        {
          title: `RECRUITED · ${res.specialist.name.toUpperCase()}`,
          subtitle: res.specialist.assignedDeck
            ? `${res.specialist.roleTitle} · Auto-assigned to ${STATION_DECK_CATALOG[res.specialist.assignedDeck].shortName}`
            : `${res.specialist.roleTitle} · Ready for deck assignment`,
          tone: 'info',
        },
        2600,
      );
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleAssignCrewSpecialist = useCallback(
    (specialistId: string, deckId: CrewAssignableDeckId | null) => {
      const prev = universeRef.current;
      const next = assignCrewSpecialist(prev, specialistId, deckId);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleDismissCrewSpecialist = useCallback(
    (specialistId: string) => {
      const prev = universeRef.current;
      const next = dismissCrewSpecialist(prev, specialistId);
      if (next === prev) return;
      spaceAudio.playUiTick();
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleRefreshCrewApplicants = useCallback(() => {
    const prev = universeRef.current;
    const res = refreshCrewApplicants(prev);
    if (!res.refreshed) {
      spaceAudio.playCargoHoldFull();
      return;
    }
    spaceAudio.playUiTick();
    universeRef.current = res.nextState;
    setOverlaySnapshot(res.nextState);
    setCockpit(buildCockpitSnapshot(res.nextState));
    scheduleAutoSave(res.nextState);
  }, [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave]);

  const handlePlantHydroponicsCrop = useCallback(
    (bedIndex: number, cropId: HydroponicsCropId) => {
      const prev = universeRef.current;
      const res = plantHydroponicsCrop(prev, bedIndex, cropId);
      if (!res.planted) {
        spaceAudio.playCargoHoldFull();
        hydroponicsFeedbackIdRef.current += 1;
        setHydroponicsFeedback({
          id: hydroponicsFeedbackIdRef.current,
          tone: 'info',
          headline: 'Unable to Plant',
          detail: res.reason ?? 'Check required materials and deck tier.',
        });
        return;
      }

      const crop = HYDROPONICS_CROP_MAP[cropId];
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      hydroponicsFeedbackIdRef.current += 1;
      setHydroponicsFeedback({
        id: hydroponicsFeedbackIdRef.current,
        tone: 'info',
        headline: `Planted ${crop.name} in Bed ${bedIndex + 1}`,
        detail: 'Growth continues in real time while you explore.',
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleUprootHydroponicsBed = useCallback(
    (bedIndex: number) => {
      const prev = universeRef.current;
      const res = uprootHydroponicsBed(prev, bedIndex);
      if (!res.uprooted || !res.cropId) return;

      const crop = HYDROPONICS_CROP_MAP[res.cropId];
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      hydroponicsFeedbackIdRef.current += 1;
      setHydroponicsFeedback({
        id: hydroponicsFeedbackIdRef.current,
        tone: 'info',
        headline: `Uprooted ${crop.name} from Bed ${bedIndex + 1}`,
        detail: 'Planted materials refunded to your Outpost Warehouse.',
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const applyHarvestFeedback = useCallback(
    (res: ReturnType<typeof harvestHydroponicsBed>) => {
      if (res.harvested.length === 0) return;

      const hasGolden = res.harvested.some((h) => h.quality === 'GOLDEN');
      const hasRare = res.harvested.some((h) => h.quality === 'RARE');
      const tone: HydroponicsFeedback['tone'] = hasGolden
        ? 'golden'
        : hasRare
          ? 'rare'
          : 'standard';

      if (hasGolden || res.newLevel > res.previousLevel) {
        spaceAudio.playRepairComplete();
      } else {
        spaceAudio.playCargoTransfer();
      }

      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      const levelNote =
        res.newLevel > res.previousLevel
          ? ` · Farming Lv ${res.newLevel}!`
          : '';

      let headline: string;
      let detail: string;
      if (res.harvested.length === 1) {
        const h = res.harvested[0];
        const def = getInventoryItemDef(h.itemId);
        const itemLabel = def?.name ?? h.itemId;
        headline =
          h.quality === 'GOLDEN'
            ? `★ Golden Harvest! ${h.quantity}× ${itemLabel}`
            : h.quality === 'RARE'
              ? `Rare Harvest · ${h.quantity}× ${itemLabel}`
              : `Harvested ${h.quantity}× ${itemLabel}`;
        detail = `Deposited to Warehouse · +${res.totalXpGained} Farming XP${levelNote}`;
      } else {
        const goldenCount = res.harvested.filter((h) => h.quality === 'GOLDEN').length;
        const rareCount = res.harvested.filter((h) => h.quality === 'RARE').length;
        const totalUnits = res.harvested.reduce((sum, h) => sum + h.quantity, 0);
        headline = `Harvested ${res.harvested.length} Beds (${totalUnits} units)`;
        detail = `${goldenCount > 0 ? `★ ${goldenCount} Golden · ` : ''}${
          rareCount > 0 ? `${rareCount} Rare · ` : ''
        }+${res.totalXpGained} Farming XP${levelNote}`;
      }

      hydroponicsFeedbackIdRef.current += 1;
      setHydroponicsFeedback({
        id: hydroponicsFeedbackIdRef.current,
        tone,
        headline,
        detail,
      });

      if (hasGolden || res.newLevel > res.previousLevel) {
        showToast(
          {
            title: headline.toUpperCase(),
            subtitle: detail,
            tone: 'info',
          },
          3400,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleHarvestHydroponicsBed = useCallback(
    (bedIndex: number) => {
      const res = harvestHydroponicsBed(universeRef.current, bedIndex);
      applyHarvestFeedback(res);
    },
    [universeRef, applyHarvestFeedback],
  );

  const handleHarvestAllHydroponics = useCallback(() => {
    const res = harvestAllReadyHydroponicsBeds(universeRef.current);
    applyHarvestFeedback(res);
  }, [universeRef, applyHarvestFeedback]);

  const handleEstablishColony = useCallback(
    (gridX: number, gridY: number, planetId: string, customName?: string) => {
      const current = universeRef.current;
      const sector =
        current.sectors[sectorKey(gridX, gridY)] ?? getCurrentSector(current);
      const planet = sector.planets.find((p) => p.id === planetId);
      if (!planet) return;
      const res = establishColony(current, gridX, gridY, planet, customName);
      if (!res.established || !res.colony) {
        showToast(
          {
            title: 'Cannot Establish Colony',
            subtitle:
              res.reason === 'HYDROPONICS_REQUIRED'
                ? 'Unlock the Hydroponics Deck first.'
                : res.reason === 'INSUFFICIENT_CROPS'
                  ? 'Store a Tier 1 Hydroponics crop in the Station Warehouse.'
                  : 'Check sector claim, scan, Credits, and material requirements.',
            tone: 'warning',
          },
          3200,
        );
        return;
      }
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      spaceAudio.playDocking(true);
      showToast(
        {
          title: `Founding Colony · ${res.colony.name}`,
          subtitle: `Landing Hub establishing (${Math.ceil(res.colony.foundingRemainingSeconds ?? 75)}s). Shuttle ${res.colony.shuttleCallsign} standing by.`,
          tone: 'info',
        },
        4200,
      );
      scheduleAutoSave(res.nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleUpgradeColony = useCallback(
    (colonyKey: string) => {
      const res = upgradeColony(universeRef.current, colonyKey);
      if (!res.upgraded || !res.colony) {
        showToast(
          {
            title: 'Cannot Upgrade Colony',
            subtitle: 'Check Credits, refined materials, and required crop tier in Warehouse.',
            tone: 'warning',
          },
          3000,
        );
        return;
      }
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      spaceAudio.playDocking(true);
      showToast(
        {
          title: `${res.colony.name} Upgraded · Tier ${res.colony.tier}`,
          subtitle: 'Colony output and surface settlement footprint expanded.',
          tone: 'info',
        },
        3800,
      );
      scheduleAutoSave(res.nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleRenameColony = useCallback(
    (colonyKey: string, newName: string) => {
      const next = renameColony(universeRef.current, colonyKey, newName);
      if (next === universeRef.current) return;
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleSetColonySupplySettings = useCallback(
    (
      colonyKey: string,
      settings: { autoSupply?: boolean; allowPremiumCrops?: boolean },
    ) => {
      const next = setColonySupplySettings(
        universeRef.current,
        colonyKey,
        settings,
      );
      if (next === universeRef.current) return;
      universeRef.current = next;
      setOverlaySnapshot(next);
      scheduleAutoSave(next);
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleDeliverManualColonySupply = useCallback(
    (colonyKey?: string) => {
      const res = deliverManualColonySupply(universeRef.current, colonyKey);
      if (!res.delivered || !res.offer) return;
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      spaceAudio.playUiTick();
      showToast(
        {
          title: `Delivered ${res.offer.cropName} → ${res.offer.colonyName}`,
          subtitle: `Colony Thriving (2×) · +${formatCredits(res.offer.bonusCredits)} delivery bonus`,
          tone: 'info',
        },
        3600,
      );
      scheduleAutoSave(res.nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleHouseTerrariumSpecimen = useCallback(
    (source: HouseSpecimenSource, preferredSlotIndex?: number) => {
      const res = houseSpecimenInTerrarium(
        universeRef.current,
        source,
        preferredSlotIndex,
      );
      if (!res.housed) {
        spaceAudio.playUiTick();
        terrariumFeedbackIdRef.current += 1;
        setTerrariumFeedback({
          id: terrariumFeedbackIdRef.current,
          tone: 'warning',
          headline:
            res.reason === 'TIER_TOO_LOW'
              ? `Requires Bio Terrarium Mk ${res.requiredLevel === 3 ? 'III' : 'II'}`
              : res.reason === 'NO_FREE_ENCLOSURE'
                ? 'All Terrarium Enclosures Occupied'
                : 'Cannot House Specimen',
          detail:
            res.reason === 'TIER_TOO_LOW'
              ? 'Upgrade the Bio Terrarium deck to house larger or apex species'
              : 'Dock at Home Outpost with an open enclosure bay',
        });
        return;
      }

      spaceAudio.playCargoTransfer();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      const title = res.specimen
        ? formatStasisSpecimenTitle(res.specimen)
        : 'Specimen';
      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: `Housed ${title} in Enclosure ${String((res.slotIndex ?? 0) + 1).padStart(2, '0')}`,
        detail: res.newlyUnlockedLivery
          ? `Bio-Luminescent Livery unlocked: ${getShipLiverySpec(res.newlyUnlockedLivery).name}`
          : 'Habitat containment field stabilized · Thriving',
      });
      if (res.newlyUnlockedLivery) {
        const liv = getShipLiverySpec(res.newlyUnlockedLivery);
        showToast(
          {
            title: `BIO-LIVERY UNLOCKED · ${liv.name.toUpperCase()}`,
            subtitle: 'Now available for all fleet ships in the Shipyard',
            tone: 'info',
          },
          3400,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleRepodTerrariumSpecimen = useCallback(
    (slotIndex: number, destination: 'STASIS_VAULT' | 'SHIP_CARGO') => {
      const res = repodTerrariumSpecimen(
        universeRef.current,
        slotIndex,
        destination,
      );
      if (!res.repodded) {
        spaceAudio.playUiTick();
        return;
      }
      spaceAudio.playCargoTransfer();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      const title = res.specimen
        ? formatStasisSpecimenTitle(res.specimen)
        : 'Specimen';
      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'info',
        headline: `Re-Podded ${title}`,
        detail:
          destination === 'SHIP_CARGO'
            ? 'Transferred to active Ship Cargo Hold'
            : 'Transferred safely to Homestation Stasis Vault',
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleFeedTerrariumSpecimen = useCallback(
    (slotIndex: number, requestedItemId?: ResourceId) => {
      const res = feedTerrariumSpecimen(
        universeRef.current,
        slotIndex,
        requestedItemId,
      );
      if (!res.fed) {
        spaceAudio.playUiTick();
        terrariumFeedbackIdRef.current += 1;
        setTerrariumFeedback({
          id: terrariumFeedbackIdRef.current,
          tone: 'warning',
          headline: 'No Matching Raw Feed Available',
          detail:
            'Harvest matching raw ore, ice, or gas into Ship Cargo or Outpost Warehouse',
        });
        return;
      }
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      const foodName = res.consumedItemId
        ? (getInventoryItemDef(res.consumedItemId)?.name ?? res.consumedItemId)
        : 'Raw Feed';
      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: res.usedPreferredDiet
          ? `★ Preferred Feed · 1× ${foodName}`
          : `Fed Enclosure ${String(slotIndex + 1).padStart(2, '0')} · 1× ${foodName}`,
        detail: res.newlyUnlockedLivery
          ? `Bio-Luminescent Livery unlocked: ${getShipLiverySpec(res.newlyUnlockedLivery).name}`
          : res.usedPreferredDiet
            ? `Favorite diet bonus! +${res.vitalityGain ?? 26}% Vitality · +${res.bondGain ?? 10} Bond (+22 XP)`
            : `Satiation & Vitality restored · +${res.bondGain ?? 4} Bond (+15 XP)`,
      });
      if (res.newlyUnlockedLivery) {
        const liv = getShipLiverySpec(res.newlyUnlockedLivery);
        showToast(
          {
            title: `BIO-LIVERY UNLOCKED · ${liv.name.toUpperCase()}`,
            subtitle: 'Now available for all fleet ships in the Shipyard',
            tone: 'info',
          },
          3400,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleRenameTerrariumSpecimen = useCallback(
    (slotIndex: number, nickname: string) => {
      const res = renameTerrariumSpecimen(
        universeRef.current,
        slotIndex,
        nickname,
      );
      if (!res.renamed) return;
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      scheduleAutoSave(res.nextState);

      const enc = res.nextState.terrariumState?.enclosures.find(
        (e) => e.slotIndex === slotIndex,
      );
      const displayName = enc
        ? formatSpecimenDisplayName(enc.specimen)
        : 'Specimen';
      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'info',
        headline: res.nickname
          ? `Renamed Specimen → ${displayName}`
          : `Cleared Custom Nickname`,
        detail: 'Specimen tag synced across Terrarium, Stasis Pods & Saves',
      });
    },
    [universeRef, setOverlaySnapshot, scheduleAutoSave],
  );

  const handleEnrichTerrariumSpecimen = useCallback(
    (slotIndex: number) => {
      const res = enrichTerrariumSpecimen(universeRef.current, slotIndex);
      if (!res.enriched) {
        spaceAudio.playUiTick();
        if (res.reason === 'COOLDOWN') {
          terrariumFeedbackIdRef.current += 1;
          setTerrariumFeedback({
            id: terrariumFeedbackIdRef.current,
            tone: 'warning',
            headline: 'Bio-Stim Emitter Recharging',
            detail: `Ready again in ${Math.ceil(res.cooldownRemaining ?? 0)}s`,
          });
        }
        return;
      }
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: `Bio-Stim Pulse · Enclosure ${String(slotIndex + 1).padStart(2, '0')}`,
        detail: res.newlyUnlockedLivery
          ? `Bio-Luminescent Livery unlocked: ${getShipLiverySpec(res.newlyUnlockedLivery).name}`
          : 'Bioluminescent enrichment boosted Vitality & +10 Bond (+12 XP)',
      });
      if (res.newlyUnlockedLivery) {
        const liv = getShipLiverySpec(res.newlyUnlockedLivery);
        showToast(
          {
            title: `BIO-LIVERY UNLOCKED · ${liv.name.toUpperCase()}`,
            subtitle: 'Now available for all fleet ships in the Shipyard',
            tone: 'info',
          },
          3400,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleApplyBioNutrientConcentrate = useCallback(
    (slotIndex: number) => {
      const res = applyBioNutrientConcentrate(universeRef.current, slotIndex);
      if (!res.applied) {
        spaceAudio.playUiTick();
        terrariumFeedbackIdRef.current += 1;
        setTerrariumFeedback({
          id: terrariumFeedbackIdRef.current,
          tone: 'warning',
          headline: 'No Bio-Nutrient Concentrate Available',
          detail: 'Synthesize Bio-Nutrient Concentrate in the Bio-Synthesis Lab',
        });
        return;
      }
      spaceAudio.playCargoTransfer();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: `Applied Bio-Nutrient Concentrate · Bay ${String(slotIndex + 1).padStart(2, '0')}`,
        detail: res.newlyUnlockedLivery
          ? `Bio-Luminescent Livery unlocked: ${getShipLiverySpec(res.newlyUnlockedLivery).name}`
          : '100% Satiation & 100% Vitality restored · +18 Bond (+30 XP)',
      });
      if (res.newlyUnlockedLivery) {
        const liv = getShipLiverySpec(res.newlyUnlockedLivery);
        showToast(
          {
            title: `BIO-LIVERY UNLOCKED · ${liv.name.toUpperCase()}`,
            subtitle: 'Now available for all fleet ships in the Shipyard',
            tone: 'info',
          },
          3400,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleSynthesizeTerrariumRecipe = useCallback(
    (recipeId: BioSynthesisRecipeId) => {
      const res = synthesizeTerrariumRecipe(universeRef.current, recipeId);
      if (!res.synthesized) {
        spaceAudio.playUiTick();
        terrariumFeedbackIdRef.current += 1;
        setTerrariumFeedback({
          id: terrariumFeedbackIdRef.current,
          tone: 'warning',
          headline:
            res.reason === 'ALREADY_UNLOCKED'
              ? 'Bio-Livery Already Synthesized'
              : 'Insufficient Bio-Compounds',
          detail:
            res.reason === 'ALREADY_UNLOCKED'
              ? 'This bio-luminescent hull dye is already available in the Shipyard'
              : 'Collect more xenobiology compounds from thriving Terrarium enclosures',
        });
        return;
      }
      spaceAudio.playCargoTransfer();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      const recipe = res.recipe;
      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: `Synthesized ${recipe?.name ?? recipeId}`,
        detail:
          res.depositedTo === 'LIVERY'
            ? 'Exotic Bio-Luminescent Livery permanently unlocked in the Shipyard!'
            : res.depositedTo === 'SHIP_CARGO'
              ? 'Loaded directly into active Ship Cargo Hold for deep-space deployment'
              : 'Stored in Outpost Warehouse and ready for immediate Terrarium use',
      });
      if (recipe?.kind === 'LIVERY' && recipe.unlockLiveryId) {
        const liv = getShipLiverySpec(recipe.unlockLiveryId);
        showToast(
          {
            title: `BIO-LIVERY SYNTHESIZED · ${liv.name.toUpperCase()}`,
            subtitle: 'Now equippable on any fleet ship in the Shipyard',
            tone: 'info',
          },
          3600,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleActivatePheromoneLure = useCallback(() => {
    const res = activatePheromoneLure(universeRef.current);
    if (!res.activated) {
      spaceAudio.playUiTick();
      return;
    }
    spaceAudio.playSensorPulse();
    universeRef.current = res.nextState;
    setOverlaySnapshot(res.nextState);
    setCockpit(buildCockpitSnapshot(res.nextState));
    scheduleAutoSave(res.nextState);

    showToast(
      {
        title: 'PHEROMONE STASIS LURE DEPLOYED',
        subtitle: `Attracted ${res.attractedCount} nearby specimens · 2.5× rare morph odds for 3m`,
        tone: 'info',
      },
      3800,
    );
  }, [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast]);

  const handleCalibrateTerrariumHabitat = useCallback(
    (slotIndex: number) => {
      const res = calibrateTerrariumHabitat(universeRef.current, slotIndex);
      if (!res.calibrated) return;
      spaceAudio.playUiTick();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: `Calibrated Enclosure ${String(slotIndex + 1).padStart(2, '0')} Field`,
        detail: res.newlyUnlockedLivery
          ? `Bio-Luminescent Livery unlocked: ${getShipLiverySpec(res.newlyUnlockedLivery).name}`
          : 'Containment stability & Vitality restored · +5 Bond (+10 XP)',
      });
      if (res.newlyUnlockedLivery) {
        const liv = getShipLiverySpec(res.newlyUnlockedLivery);
        showToast(
          {
            title: `BIO-LIVERY UNLOCKED · ${liv.name.toUpperCase()}`,
            subtitle: 'Now available for all fleet ships in the Shipyard',
            tone: 'info',
          },
          3400,
        );
      }
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave, showToast],
  );

  const handleCollectTerrariumHarvest = useCallback(
    (slotIndex: number) => {
      const res = collectTerrariumHarvest(
        universeRef.current,
        slotIndex,
        'WAREHOUSE',
      );
      if (res.collected <= 0 || !res.itemId) return;
      spaceAudio.playCargoTransfer();
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      scheduleAutoSave(res.nextState);

      const itemName = getInventoryItemDef(res.itemId)?.name ?? res.itemId;
      terrariumFeedbackIdRef.current += 1;
      setTerrariumFeedback({
        id: terrariumFeedbackIdRef.current,
        tone: 'success',
        headline: `Collected +${res.collected} ${itemName}`,
        detail: 'Deposited into Outpost Warehouse for Bio-Synthesis or trade',
      });
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleCollectAllTerrariumHarvests = useCallback(() => {
    const res = collectAllTerrariumHarvests(universeRef.current);
    if (res.totalCollected <= 0) return;
    spaceAudio.playCargoTransfer();
    universeRef.current = res.nextState;
    setOverlaySnapshot(res.nextState);
    setCockpit(buildCockpitSnapshot(res.nextState));
    scheduleAutoSave(res.nextState);

    terrariumFeedbackIdRef.current += 1;
    setTerrariumFeedback({
      id: terrariumFeedbackIdRef.current,
      tone: 'success',
      headline: `Collected +${res.totalCollected} Xenobiology Compounds`,
      detail: `Harvested from ${res.enclosuresCollected} thriving ${res.enclosuresCollected === 1 ? 'enclosure' : 'enclosures'} into Outpost Warehouse`,
    });
  }, [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave]);

  return {
    bridgeFeedback,
    hydroponicsFeedback,
    terrariumFeedback,
    storageFeedback,
    refineryFeedback,
    repairUpgradeFeedback,
    shipyardFeedback,
    clearStationFeedback,
    pushShipyardCompletionFeedback,
    handleAcceptContract,
    handleAbandonContract,
    handleClaimContract,
    handleTogglePinContract,
    handleRefreshContracts,
    handleDismissSalvageLead,
    handleBuildOrUpgradeDeck,
    handleCancelStationBuildJob,
    handleSetPowerAllocation,
    handleResetPowerAllocation,
    handleSetStationPrimaryColor,
    handleSetStationDeckColor,
    handleResetStationColors,
    handleDepositTreasury,
    handleWithdrawTreasury,
    handleClaimTreasuryInterest,
    handlePurchaseStationSkin,
    handleEquipStationSkin,
    handleRunObservatorySweep,
    handlePlantHydroponicsCrop,
    handleUprootHydroponicsBed,
    handleHarvestHydroponicsBed,
    handleHarvestAllHydroponics,
    handleHouseTerrariumSpecimen,
    handleRepodTerrariumSpecimen,
    handleRenameTerrariumSpecimen,
    handleFeedTerrariumSpecimen,
    handleCalibrateTerrariumHabitat,
    handleEnrichTerrariumSpecimen,
    handleApplyBioNutrientConcentrate,
    handleSynthesizeTerrariumRecipe,
    handleActivatePheromoneLure,
    handleCollectTerrariumHarvest,
    handleCollectAllTerrariumHarvests,
    handleEstablishColony,
    handleUpgradeColony,
    handleRenameColony,
    handleSetColonySupplySettings,
    handleDeliverManualColonySupply,
    handleHireCrewSpecialist,
    handleAssignCrewSpecialist,
    handleDismissCrewSpecialist,
    handleRefreshCrewApplicants,
    handleClaimTerritory,
    handleRenameClaimedTerritory,
    handleRenameSector,
    handleRenameCelestialBody,
    handleSetHomeBase,
    handleRenameHomeBase,
    handleUndock,
    handleBoardShip,
    handleRepairShip,
    handleInstallUpgrade,
    handleRefineMaterial,
    handleCancelRefineryJob,
    handleRenameShip,
    handleSetShipLivery,
    handleConstructShip,
    handleCancelShipyardJob,
    handleToggleAdminTestCruiser,
    handleJettisonCargoSlot,
    handleToggleLockedInventoryItem,
    handleTransferShipToWarehouse,
    handleOffloadAllToWarehouse,
    handleTransferWarehouseToShip,
    handleTransferStoredSpecimenToShip,
  };
}
