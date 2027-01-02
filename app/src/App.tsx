/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { preloadShipSprite } from './assets/shipSprites';
import type { DrawerView } from './components/AppDrawer';
import {
  CelestialInspectorCard,
  hitTestFlightCelestialBody,
  InspectedCelestialTarget,
} from './components/CelestialInspectorCard';
import { FlightHudOverlays } from './components/FlightHudOverlays';
import { MinimapRadar } from './components/MinimapRadar';
import type { OutpostTab } from './components/ShipyardModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import {
  buildCockpitSnapshot,
  CockpitSnapshot,
  GameScreen,
} from './hooks/cockpitSnapshot';
import { useAdminActions } from './hooks/useAdminActions';
import { useAudioSync } from './hooks/useAudioSync';
import { useAutoSave } from './hooks/useAutoSave';
import { useCanvasResize } from './hooks/useCanvasResize';
import { useFlightInput } from './hooks/useFlightInput';
import {
  ActiveOverlay,
  OverlayLoopState,
  TitleTransitionState,
  useGameLoop,
} from './hooks/useGameLoop';
import { useGameOptions } from './hooks/useGameOptions';
import { useLeisureActions } from './hooks/useLeisureActions';
import { useNpcTradeActions } from './hooks/useNpcTradeActions';
import { useStationActions } from './hooks/useStationActions';
import { useToast } from './hooks/useToast';
import { spaceAudio } from './simulation/audio';
import {
  clearGalacticRoute,
  createUniverseState,
  debugSpawnVoidgateInCurrentSector,
  DEFAULT_SEED,
  deployVoidgateKitFromCargo,
  fabricateVoidgateKit,
  getCargoItemCount,
  getDiscoveryState,
  getRouteGuidance,
  isSectorClaimed,
  plotGalacticRoute,
  refuelActiveShipFromCargo,
  RefuelItemId,
  salvageFallenVoidgateCore,
  transitThroughVoidgate,
} from './simulation/engine';
import { triggerSensorPulse } from './simulation/scanner';
import { getActiveOwnedShip, getShipSpec } from './simulation/ships';
import {
  toggleWeaponAmmoMode,
  WEAPON_AMMO_ITEM_ID,
} from './simulation/weapons';
import {
  importSaveJson,
  loadFallbackOptions,
  loadGameFromStorage,
  saveGameToStorage,
} from './simulation/storage';
import { detectGalaxyPreset, sectorKey } from './simulation/worldGen';
import {
  GalaxyConfig,
  NavigationWaypoint,
  PlayerIdentity,
  SavedOptions,
  UniverseState,
} from './types/universe';

const AdminConsoleModal = lazy(() =>
  import('./components/AdminConsoleModal').then((m) => ({
    default: m.AdminConsoleModal,
  })),
);

const AppDrawer = lazy(() =>
  import('./components/AppDrawer').then((m) => ({ default: m.AppDrawer })),
);
const CargoModal = lazy(() =>
  import('./components/CargoModal').then((m) => ({ default: m.CargoModal })),
);
const FreeTraderModal = lazy(() =>
  import('./components/FreeTraderModal').then((m) => ({
    default: m.FreeTraderModal,
  })),
);
const NpcOutpostModal = lazy(() =>
  import('./components/NpcOutpostModal').then((m) => ({
    default: m.NpcOutpostModal,
  })),
);
const LeisureStationModal = lazy(() =>
  import('./components/leisure/LeisureStationModal').then((m) => ({
    default: m.LeisureStationModal,
  })),
);
const LogbookModal = lazy(() =>
  import('./components/LogbookModal').then((m) => ({
    default: m.LogbookModal,
  })),
);
const NewGalaxyModal = lazy(() =>
  import('./components/NewGalaxyModal').then((m) => ({
    default: m.NewGalaxyModal,
  })),
);
const ScannerModal = lazy(() =>
  import('./components/ScannerModal').then((m) => ({
    default: m.ScannerModal,
  })),
);
const SectorChartModal = lazy(() =>
  import('./components/SectorChartModal').then((m) => ({
    default: m.SectorChartModal,
  })),
);
const ShipyardModal = lazy(() =>
  import('./components/ShipyardModal').then((m) => ({
    default: m.ShipyardModal,
  })),
);
const SystemMapModal = lazy(() =>
  import('./components/SystemMapModal').then((m) => ({
    default: m.SystemMapModal,
  })),
);
const VoidgateModal = lazy(() =>
  import('./components/VoidgateModal').then((m) => ({
    default: m.VoidgateModal,
  })),
);

export default function App() {
  // Initialize universe state & options once via versioned persistence module
  const initialLoadedRef = useRef<{
    state: UniverseState;
    options: SavedOptions;
    hasSave: boolean;
    savedAt: number | null;
  } | null>(null);
  if (initialLoadedRef.current === null) {
    const loaded = loadGameFromStorage();
    if (loaded) {
      initialLoadedRef.current = {
        state: loaded.state,
        options: loaded.options,
        hasSave: true,
        savedAt: loaded.savedAt,
      };
    } else {
      initialLoadedRef.current = {
        state: createUniverseState(DEFAULT_SEED),
        options: loadFallbackOptions(),
        hasSave: false,
        savedAt: null,
      };
    }
  }

  const universeRef = useRef<UniverseState>(initialLoadedRef.current.state);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const outpostHitBtnRef = useRef<HTMLButtonElement | null>(null);
  const speedReadoutRef = useRef<HTMLSpanElement | null>(null);
  const viewportSizeRef = useRef<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  });

  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>('NONE');
  const [drawerInitialView, setDrawerInitialView] = useState<DrawerView>('HOME');
  const [outpostInitialTab, setOutpostInitialTab] = useState<OutpostTab>('HUB');
  const [galaxyModalOpen, setGalaxyModalOpen] = useState<boolean>(false);
  const drawerOpen = activeOverlay === 'DRAWER';
  const shipyardOpen = activeOverlay === 'SHIPYARD';
  const scannerOpen = activeOverlay === 'SCANNER';
  const logbookOpen = activeOverlay === 'LOGBOOK';
  const cargoOpen = activeOverlay === 'CARGO';
  const mapOpen = activeOverlay === 'MAP';
  const systemMapOpen = activeOverlay === 'SYSTEM_MAP';
  const voidgateModalOpen = activeOverlay === 'VOIDGATE';
  const leisureStationOpen = activeOverlay === 'LEISURE_STATION';
  const adminConsoleOpen = activeOverlay === 'ADMIN_CONSOLE';
  const [activeWaypoint, setActiveWaypoint] =
    useState<NavigationWaypoint | null>(universeRef.current.activeWaypoint);
  const [inspectedBody, setInspectedBody] =
    useState<InspectedCelestialTarget | null>(null);
  const [, setInspectorTick] = useState(0);
  const [cockpit, setCockpit] = useState<CockpitSnapshot>(() =>
    buildCockpitSnapshot(universeRef.current),
  );
  const [overlaySnapshot, setOverlaySnapshot] = useState<UniverseState>(
    universeRef.current,
  );
  const { toast, toastVisible, showToast, showWarpToast, clearToast } =
    useToast();

  const getLiveState = useCallback(() => universeRef.current, []);

  const optionsGetterRef = useRef<() => SavedOptions>(
    () => initialLoadedRef.current!.options,
  );
  const getLiveOptions = useCallback(() => optionsGetterRef.current(), []);

  const {
    hasSavedProgress,
    setHasSavedProgress,
    lastSavedAt,
    setLastSavedAt,
    scheduleAutoSave,
    cancelAutoSave,
    handleExportSave,
  } = useAutoSave({
    initialHasSave: initialLoadedRef.current.hasSave,
    initialSavedAt: initialLoadedRef.current.savedAt,
    universeRef,
    getOptions: getLiveOptions,
    showToast,
  });

  const {
    joystickSide,
    radarSettings,
    showGridGuides,
    showOrbitalPaths,
    showAsteroidBeltBands,
    showEdgeIndicators,
    showOrbitSyncIndicator,
    uiTheme,
    stationDeckOrder,
    muted,
    optionsRef,
    applyImportedOptions,
    handleToggleMute,
    handleToggleMinimap,
    handleToggleRadarFilter,
    handleToggleGridGuides,
    handleToggleOrbitalPaths,
    handleToggleAsteroidBeltBands,
    handleToggleEdgeIndicators,
    handleToggleOrbitSyncIndicator,
    handleChangeJoystickSide,
    handleChangeUiTheme,
    handleChangeStationDeckOrder,
  } = useGameOptions(
    initialLoadedRef.current.options,
    getLiveState,
    scheduleAutoSave,
  );
  optionsGetterRef.current = () => optionsRef.current;

  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const titleTransitionRef = useRef<TitleTransitionState>({
    active: false,
    startMs: 0,
    durationMs: 650,
  });
  const closeNpcTradeModalsRef = useRef<() => void>(() => {});
  const overlayStateRef = useRef<OverlayLoopState>({
    activeOverlay,
    galaxyModalOpen,
    tradeModalOpen: false,
  });
  overlayStateRef.current.activeOverlay = activeOverlay;
  overlayStateRef.current.galaxyModalOpen = galaxyModalOpen;

  const setDrawerOpen = useCallback(
    (update: boolean | ((prev: boolean) => boolean)) => {
      setActiveOverlay((prev) => {
        const next =
          typeof update === 'function' ? update(prev === 'DRAWER') : update;
        return next ? 'DRAWER' : prev === 'DRAWER' ? 'NONE' : prev;
      });
    },
    [],
  );

  const setShipyardOpen = useCallback(
    (update: boolean | ((prev: boolean) => boolean)) => {
      setActiveOverlay((prev) => {
        const next =
          typeof update === 'function' ? update(prev === 'SHIPYARD') : update;
        return next ? 'SHIPYARD' : prev === 'SHIPYARD' ? 'NONE' : prev;
      });
    },
    [],
  );

  const setLeisureStationOpen = useCallback(
    (update: boolean | ((prev: boolean) => boolean)) => {
      setActiveOverlay((prev) => {
        const next =
          typeof update === 'function'
            ? update(prev === 'LEISURE_STATION')
            : update;
        return next
          ? 'LEISURE_STATION'
          : prev === 'LEISURE_STATION'
            ? 'NONE'
            : prev;
      });
    },
    [],
  );

  const handleOpenLeisureStation = useCallback(() => {
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('LEISURE_STATION');
  }, []);

  const handleCloseLeisureStation = useCallback(() => {
    setActiveOverlay((prev) => (prev === 'LEISURE_STATION' ? 'NONE' : prev));
  }, []);

  const setAdminConsoleOpen = useCallback(
    (update: boolean | ((prev: boolean) => boolean)) => {
      setActiveOverlay((prev) => {
        const next =
          typeof update === 'function'
            ? update(prev === 'ADMIN_CONSOLE')
            : update;
        return next ? 'ADMIN_CONSOLE' : prev === 'ADMIN_CONSOLE' ? 'NONE' : prev;
      });
    },
    [],
  );

  const closeAllOverlays = useCallback(() => {
    setActiveOverlay('NONE');
    setGalaxyModalOpen(false);
    setInspectedBody(null);
    closeNpcTradeModalsRef.current();
  }, []);

  const beginFlightTransition = useCallback(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      titleTransitionRef.current = { active: false, startMs: 0, durationMs: 0 };
      screenRef.current = 'PLAYING';
      setScreen('PLAYING');
      return;
    }
    titleTransitionRef.current = {
      active: true,
      startMs: performance.now(),
      durationMs: 650,
    };
    screenRef.current = 'TRANSITIONING';
    setScreen('TRANSITIONING');
  }, []);

  const handleLaunchGame = useCallback(() => {
    if (screenRef.current !== 'TITLE_MENU') return;
    spaceAudio.playLaunch();
    setCockpit(buildCockpitSnapshot(universeRef.current));
    beginFlightTransition();
  }, [beginFlightTransition]);

  const {
    inputRef,
    handleJoystickVector,
    handleKeyboardVector,
    handleShiftBoostChange,
    handleMiningBeamChange,
    handleWeaponFireChange,
    handleToggleCruise,
    resetTransientInput,
  } = useFlightInput({
    universeRef,
    screen,
    galaxyModalOpen,
    onLaunchGame: handleLaunchGame,
  });

  const shipyardCompletedRef = useRef<(completedName: string) => void>(
    () => {},
  );
  const handleShipyardCompletedWhileOpen = useCallback(
    (completedName: string) => {
      shipyardCompletedRef.current(completedName);
    },
    [],
  );

  const { processFrameEvents, syncCursorsToState, markDockingEventHandled } =
    useAudioSync({
      initialState: initialLoadedRef.current.state,
      scheduleAutoSave,
      showToast,
      showWarpToast,
      setCockpit,
      setOverlaySnapshot,
      setActiveWaypoint,
      setShipyardOpen,
      setLeisureStationOpen,
      onShipyardCompletedWhileOpen: handleShipyardCompletedWhileOpen,
    });

  const {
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
    handleRenameHomeBase,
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
    handleUndock,
  } = useStationActions({
    universeRef,
    scheduleAutoSave,
    showToast,
    setActiveWaypoint,
    setOverlaySnapshot,
    setCockpit,
    setDrawerOpen,
    setShipyardOpen,
    markDockingEventHandled,
  });
  shipyardCompletedRef.current = pushShipyardCompletionFeedback;

  const {
    handleSpinSlots,
    handleBuyLotteryTicket,
    handlePlayQuickDraw,
    handleRunVoidRace,
  } = useLeisureActions({
    universeRef,
    scheduleAutoSave,
    setOverlaySnapshot,
    setCockpit,
  });

  // Navigation, Route & Bookmark callbacks
  const handleSetWaypoint = useCallback((wp: NavigationWaypoint | null) => {
    spaceAudio.playUiTick();
    const updated: UniverseState = {
      ...universeRef.current,
      activeWaypoint: wp,
    };
    universeRef.current = updated;
    setActiveWaypoint(wp);
    setOverlaySnapshot(updated);
  }, []);

  const handlePlotRoute = useCallback(
    (gridX: number, gridY: number, label?: string) => {
      const next = plotGalacticRoute(universeRef.current, gridX, gridY, label);
      universeRef.current = next;
      setOverlaySnapshot(next);
      setCockpit(buildCockpitSnapshot(next));
      scheduleAutoSave(next);

      const guidance = getRouteGuidance(
        next.galacticRoute,
        next.currentGridX,
        next.currentGridY,
      );
      if (guidance) {
        spaceAudio.playUiTick();
        showToast(
          {
            title: `ROUTE PLOTTED · ${guidance.targetLabel.toUpperCase()}`,
            subtitle: `${guidance.hopsRemaining} ${guidance.hopsRemaining === 1 ? 'hop' : 'hops'} · Head ${guidance.nextDir} toward (${guidance.targetQ}, ${guidance.targetR})`,
            tone: 'info',
          },
          2600,
        );
      }
    },
    [scheduleAutoSave, showToast],
  );

  const handleClearRoute = useCallback(() => {
    const prev = universeRef.current;
    const next = clearGalacticRoute(prev);
    if (next === prev) return;
    spaceAudio.playUiTick();
    universeRef.current = next;
    setOverlaySnapshot(next);
    setCockpit(buildCockpitSnapshot(next));
    scheduleAutoSave(next);
  }, [scheduleAutoSave]);

  const handleToggleBookmark = useCallback(
    (gridX: number, gridY: number) => {
      const current = universeRef.current;
      const disc = getDiscoveryState(current.discovery, gridX, gridY);
      if (disc !== 'VISITED' && disc !== 'SCANNED') return;

      const key = sectorKey(gridX, gridY);
      const nextBookmarks = { ...current.bookmarks };
      if (nextBookmarks[key]) {
        delete nextBookmarks[key];
      } else {
        const sector = current.sectors[key];
        let label = `Sector (${gridX}, ${gridY})`;
        if (disc === 'VISITED' && sector) {
          label = sector.name;
        } else if (sector) {
          if (sector.kind === 'EXOTIC_SYSTEM') label = 'Exotic Signature';
          else if (sector.stars.length > 0) label = 'Stellar Signature';
          else if (sector.nebula.isNebula) label = 'Nebula Cloud';
          else label = 'Deep Space';
        }
        nextBookmarks[key] = {
          sectorKey: key,
          gridX,
          gridY,
          label,
          createdAt: Date.now(),
        };
      }

      spaceAudio.playUiTick();
      const updated: UniverseState = {
        ...current,
        bookmarks: nextBookmarks,
      };
      universeRef.current = updated;
      setOverlaySnapshot(updated);
      scheduleAutoSave(updated);
    },
    [scheduleAutoSave],
  );

  const handleTriggerScan = useCallback(() => {
    const prev = universeRef.current;
    const next = triggerSensorPulse(prev);
    if (next === prev) return;
    universeRef.current = next;
    spaceAudio.playSensorPulse();
    setCockpit(buildCockpitSnapshot(next));
  }, []);

  // Modal & Overlay open/close callbacks
  const handleCloseOverlay = useCallback(() => {
    spaceAudio.playUiTick();
    setActiveOverlay('NONE');
  }, []);

  const handleCloseShipyard = useCallback(() => {
    spaceAudio.playUiTick();
    clearStationFeedback();
    setActiveOverlay('NONE');
  }, [clearStationFeedback]);

  const handleOpenShipyard = useCallback(() => {
    if (!universeRef.current.ship.isDocked) return;
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOutpostInitialTab('HUB');
    clearStationFeedback();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('SHIPYARD');
  }, [closeAllOverlays, clearStationFeedback]);

  const handleOpenDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setDrawerInitialView('HOME');
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('DRAWER');
  }, [closeAllOverlays]);

  const handleClickTrackedContract = useCallback(() => {
    const current = universeRef.current;
    const isCompleted = cockpit.trackedContract?.completed ?? false;
    if (isCompleted && current.ship.isDocked) {
      spaceAudio.playUiTick();
      closeAllOverlays();
      setOutpostInitialTab('BRIDGE');
      clearStationFeedback();
      setOverlaySnapshot(current);
      setActiveOverlay('SHIPYARD');
      return;
    }
    if (
      isCompleted &&
      current.homeBase &&
      (current.homeBase.q !== current.currentGridX ||
        current.homeBase.r !== current.currentGridY)
    ) {
      handlePlotRoute(
        current.homeBase.q,
        current.homeBase.r,
        current.homeBase.stationName,
      );
      return;
    }
    spaceAudio.playUiTick();
    closeAllOverlays();
    setDrawerInitialView('COMMS');
    setOverlaySnapshot(current);
    setActiveOverlay('DRAWER');
  }, [
    cockpit.trackedContract?.completed,
    closeAllOverlays,
    clearStationFeedback,
    handlePlotRoute,
  ]);

  const handleCloseDrawer = handleCloseOverlay;

  const handleTogglePassiveMining = useCallback(() => {
    spaceAudio.playUiTick();
    const cur = universeRef.current;
    const nextEnabled = cur.ship.passiveMiningEnabled === false;
    universeRef.current = {
      ...cur,
      ship: {
        ...cur.ship,
        passiveMiningEnabled: nextEnabled,
      },
    };
    setCockpit(buildCockpitSnapshot(universeRef.current));
    showToast(
      {
        title: nextEnabled ? 'PASSIVE DRONES · ON' : 'PASSIVE DRONES · OFF',
        subtitle: nextEnabled
          ? 'Orbital probes and proximity scooping active.'
          : 'Auto-harvesting paused to preserve cargo space.',
        tone: nextEnabled ? 'info' : 'neutral',
      },
      2200,
    );
  }, [showToast]);

  const handleToggleWeaponAmmoMode = useCallback(() => {
    spaceAudio.playUiTick();
    const cur = universeRef.current;
    const activeShip = getActiveOwnedShip(cur.hangarShips, cur.activeShipId);
    const availableAmmo = getCargoItemCount(
      activeShip.cargo,
      WEAPON_AMMO_ITEM_ID,
    );
    const result = toggleWeaponAmmoMode(cur.ship.weapons, availableAmmo);
    if (!result.changed && result.reason === 'NO_AMMO') {
      showToast(
        {
          title: 'NO OVERCHARGE ROUNDS',
          subtitle: 'Craft Overcharge Rounds at the Outpost Refinery (Ordnance).',
          tone: 'neutral',
        },
        2600,
      );
      return;
    }
    universeRef.current = {
      ...cur,
      ship: {
        ...cur.ship,
        weapons: result.nextRuntime,
      },
    };
    setCockpit(buildCockpitSnapshot(universeRef.current));
    showToast(
      {
        title:
          result.nextMode === 'OVERCHARGE'
            ? `OVERCHARGE ROUNDS · ${availableAmmo} RDS`
            : 'STANDARD CAPACITOR · ∞',
        subtitle:
          result.nextMode === 'OVERCHARGE'
            ? '+40% bolt damage · -35% heat per volley.'
            : 'Unlimited standard fire active.',
        tone: result.nextMode === 'OVERCHARGE' ? 'warning' : 'info',
      },
      2200,
    );
  }, [showToast]);

  const handleCanvasTap = useCallback((clientX: number, clientY: number) => {
    const cur = universeRef.current;
    const hit = hitTestFlightCelestialBody(
      cur,
      clientX,
      clientY,
      window.innerWidth,
      window.innerHeight,
    );
    if (hit) {
      spaceAudio.playUiTick();
      setInspectedBody(hit);
    } else {
      setInspectedBody((prev) => (prev ? null : prev));
    }
  }, []);

  const handleRenameInspectedBody = useCallback(
    (bodyId: string, newName: string) => {
      const cur = universeRef.current;
      handleRenameCelestialBody(cur.currentGridX, cur.currentGridY, bodyId, newName);
    },
    [handleRenameCelestialBody],
  );

  const handleToggleMap = useCallback(() => {
    const { activeOverlay: cur, galaxyModalOpen: gOpen, tradeModalOpen: tOpen } =
      overlayStateRef.current;
    if (cur !== 'MAP' && (cur !== 'NONE' || gOpen || tOpen)) {
      return;
    }
    spaceAudio.playUiTick();
    setActiveOverlay((prev) => {
      const next = prev === 'MAP' ? 'NONE' : 'MAP';
      if (next === 'MAP') {
        setOverlaySnapshot(universeRef.current);
      }
      return next;
    });
  }, []);

  const handleOpenStarChartFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('MAP');
  }, [closeAllOverlays]);

  const handleOpenSystemMap = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('SYSTEM_MAP');
  }, [closeAllOverlays]);

  const handleOpenScannerFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('SCANNER');
  }, [closeAllOverlays]);

  const handleOpenLogbookFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('LOGBOOK');
  }, [closeAllOverlays]);

  const handleOpenCargoFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('CARGO');
  }, [closeAllOverlays]);

  const handleOpenStationStorageFromCargo = useCallback(() => {
    if (!universeRef.current.ship.isDocked) return;
    spaceAudio.playUiTick();
    setOutpostInitialTab('STORAGE');
    clearStationFeedback();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('SHIPYARD');
  }, [clearStationFeedback]);

  const handleOpenLogbookFromScanner = useCallback(() => {
    spaceAudio.playUiTick();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('LOGBOOK');
  }, []);

  // Save import & New Galaxy lifecycle
  const handleImportSave = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      const imported = importSaveJson(jsonText);
      if (!imported.ok) {
        return { ok: false, error: imported.error };
      }

      const { state: nextState, options: nextOptions } = imported.data;
      universeRef.current = nextState;
      optionsRef.current = nextOptions;
      syncCursorsToState(nextState);
      resetTransientInput();

      applyImportedOptions(nextOptions);
      spaceAudio.playLaunch();
      setActiveWaypoint(nextState.activeWaypoint);
      setCockpit(buildCockpitSnapshot(nextState));
      setOverlaySnapshot(nextState);
      cancelAutoSave();
      const savedAt = saveGameToStorage(nextState, nextOptions);
      setLastSavedAt(savedAt ?? Date.now());
      setHasSavedProgress(true);
      closeAllOverlays();

      showToast(
        {
          title: `SAVE IMPORTED · ${nextState.globalSeed}`,
          subtitle: `Restored at Sector (${nextState.currentGridX}, ${nextState.currentGridY})`,
          tone: 'info',
        },
        2800,
      );
      return { ok: true };
    },
    [
      optionsRef,
      syncCursorsToState,
      resetTransientInput,
      applyImportedOptions,
      cancelAutoSave,
      closeAllOverlays,
      setLastSavedAt,
      setHasSavedProgress,
      showToast,
    ],
  );

  const handleImportSaveFromTitle = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      const res = handleImportSave(jsonText);
      if (res.ok && screenRef.current === 'TITLE_MENU') {
        beginFlightTransition();
      }
      return res;
    },
    [handleImportSave, beginFlightTransition],
  );

  const applyGalaxyConfig = useCallback(
    (
      config: GalaxyConfig,
      launchIntoFlight: boolean,
      options?: {
        includeAdminTestCruiser?: boolean;
        playerIdentity?: Partial<PlayerIdentity>;
      },
    ) => {
      if (launchIntoFlight) {
        spaceAudio.playLaunch();
      } else {
        spaceAudio.playUiTick();
      }
      const fresh = createUniverseState(config, {
        includeAdminTestCruiser: Boolean(options?.includeAdminTestCruiser),
        playerIdentity: options?.playerIdentity,
      });
      universeRef.current = fresh;
      syncCursorsToState(fresh);
      resetTransientInput();
      cancelAutoSave();
      const savedAt = saveGameToStorage(fresh, optionsRef.current);
      setLastSavedAt(savedAt);
      setHasSavedProgress(false);
      setActiveWaypoint(null);
      setCockpit(buildCockpitSnapshot(fresh));
      setOverlaySnapshot(fresh);
      if (launchIntoFlight) {
        closeAllOverlays();
      } else {
        setGalaxyModalOpen(false);
        setInspectedBody(null);
        closeNpcTradeModalsRef.current();
        setActiveOverlay((prev) =>
          prev === 'MAP' || prev === 'SYSTEM_MAP' ? prev : 'NONE',
        );
      }
      if (launchIntoFlight) {
        if (screenRef.current === 'TITLE_MENU') {
          beginFlightTransition();
        } else {
          titleTransitionRef.current = {
            active: false,
            startMs: 0,
            durationMs: 0,
          };
          screenRef.current = 'PLAYING';
          setScreen('PLAYING');
        }
        const preset = detectGalaxyPreset(fresh.galaxyConfig);
        showToast(
          {
            title: `[${fresh.playerIdentity.shortCode}] ${fresh.playerIdentity.empireName}`,
            subtitle: `${fresh.globalSeed} · ${preset ? preset.label : 'Custom Rules'} · Sector (16, 16)`,
            tone: 'info',
          },
          2600,
        );
      } else {
        clearToast();
      }
    },
    [
      syncCursorsToState,
      resetTransientInput,
      cancelAutoSave,
      closeAllOverlays,
      optionsRef,
      setLastSavedAt,
      setHasSavedProgress,
      showToast,
      clearToast,
      beginFlightTransition,
    ],
  );

  const handleOpenNewGalaxyModal = useCallback(() => {
    spaceAudio.playUiTick();
    setOverlaySnapshot(universeRef.current);
    setGalaxyModalOpen(true);
  }, []);

  const handleCancelNewGalaxyModal = useCallback(() => {
    spaceAudio.playUiTick();
    setGalaxyModalOpen(false);
  }, []);

  const handleLaunchNewGalaxy = useCallback(
    (
      config: GalaxyConfig,
      options?: {
        includeAdminTestCruiser?: boolean;
        playerIdentity?: Partial<PlayerIdentity>;
      },
    ) => {
      applyGalaxyConfig(config, true, {
        includeAdminTestCruiser: Boolean(options?.includeAdminTestCruiser),
        playerIdentity: options?.playerIdentity,
      });
    },
    [applyGalaxyConfig],
  );

  // Admin / Developer QA Console actions & F9/~ hotkey
  const {
    handleDebugSpawnBioNearShip,
    handleDebugSpawnPhenomenaNearShip,
    handleDebugLoadSampleCargo,
    handleOpenAdminConsole,
    handleAdminGrantCredits,
    handleAdminStockWarehouse,
    handleAdminSpawnItem,
    handleAdminClearActiveCargo,
    handleAdminClearWarehouse,
    handleAdminCompleteAllJobs,
    handleAdminAdvanceWorldTime,
    handleAdminSetTimeScale,
    handleAdminTeleportToSector,
    handleAdminFindAndTeleportArchetype,
    handleAdminTeleportHomeDocked,
    handleAdminRevealHexRadius,
    handleAdminSpawnSalvage,
    handleAdminSpawnSystemVessel,
    handleAdminSpawnFaunaNearShip,
    handleAdminSpawnRaiderFleetNearShip,
    handleAdminApplyTestDamage,
    handleAdminFullRestoreShip,
    handleAdminSetGodMode,
    handleAdminUnlockAllHulls,
    handleAdminMaxAllStationDecks,
    handleAdminCompleteActiveContracts,
    handleAdminUnlockAllLogbook,
    handleAdminGrantFarmingXp,
    handleAdminMaxFarmingLevel,
    handleAdminGrantCommanderXp,
    handleAdminLevelUpCommander,
  } = useAdminActions({
    screen,
    universeRef,
    setOverlaySnapshot,
    setActiveWaypoint,
    setCockpit,
    setDrawerOpen,
    setAdminConsoleOpen,
    scheduleAutoSave,
    showToast,
  });

  // Canvas resize observer with crisp devicePixelRatio scaling
  useCanvasResize(containerRef, canvasRef, viewportSizeRef);

  // Isolated 60fps simulation & canvas render loop
  useGameLoop({
    universeRef,
    canvasRef,
    viewportSizeRef,
    outpostHitBtnRef,
    speedReadoutRef,
    optionsRef,
    inputRef,
    screenRef,
    titleTransitionRef,
    overlayStateRef,
    setScreen,
    setCockpit,
    scheduleAutoSave,
    processFrameEvents,
  });

  // Free Trader & NPC Enclave Outpost hail/trade/repair actions
  const {
    hailedTraderId,
    freeTraderFeedback,
    hailedNpcFactionId,
    npcOutpostFeedback,
    handleHailFreeTrader,
    handleCloseFreeTrader,
    handleBuyFromFreeTrader,
    handleSellToFreeTrader,
    handleCommissionSystemVessel,
    handleBuildDefencePlatform,
    handleUpgradeDefencePlatform,
    handleRepairDefencePlatform,
    handleRepairStation,
    handleHailNpcOutpost,
    handleCloseNpcOutpost,
    handleNpcOutpostRepair,
    handleBuyFromNpcOutpost,
    handleSellToNpcOutpost,
    handleFulfillNpcContract,
    closeNpcTradeModals,
  } = useNpcTradeActions({
    universeRef,
    setOverlaySnapshot,
    setCockpit,
    scheduleAutoSave,
  });
  closeNpcTradeModalsRef.current = closeNpcTradeModals;
  overlayStateRef.current.tradeModalOpen =
    hailedTraderId !== null || hailedNpcFactionId !== null;

  const handleOpenVoidgateModal = useCallback(() => {
    spaceAudio.playUiTick();
    setOverlaySnapshot(universeRef.current);
    setActiveOverlay('VOIDGATE');
  }, []);

  const handleTransitVoidgate = useCallback(
    (targetSectorKey: string) => {
      const res = transitThroughVoidgate(universeRef.current, targetSectorKey);
      if (!res.ok) {
        showToast(
          {
            title: 'VOIDGATE TRANSIT ABORTED',
            subtitle: res.reason ?? 'Unable to establish relay lock',
            tone: 'warning',
          },
          2800,
        );
        return;
      }
      universeRef.current = res.state;
      setActiveOverlay('NONE');
      setActiveWaypoint(res.state.activeWaypoint);
      setOverlaySnapshot(res.state);
      setCockpit(buildCockpitSnapshot(res.state));
      spaceAudio.playScanLock(true);
      scheduleAutoSave(res.state);
      const evt = res.state.lastVoidgateTransitEvent;
      if (evt) {
        showToast(
          {
            title: `VOIDGATE TRANSIT · ${evt.toGateName.toUpperCase()}`,
            subtitle: `Arrived in Sector (${evt.toQ}, ${evt.toR}) · ${evt.hexDistance} hexes traversed`,
            tone: 'info',
          },
          3600,
        );
      }
    },
    [scheduleAutoSave, showToast],
  );

  const handleSalvageFallenVoidgate = useCallback(() => {
    const res = salvageFallenVoidgateCore(universeRef.current);
    if (res.outcome === 'CARGO_FULL') {
      spaceAudio.playUiTick();
      showToast(
        {
          title: 'CARGO HOLD FULL',
          subtitle: 'Free 1 cargo slot to recover the Gate Core',
          tone: 'warning',
        },
        3000,
      );
      return;
    }
    if (res.outcome !== 'RECOVERED') return;
    universeRef.current = res.state;
    setOverlaySnapshot(res.state);
    setCockpit(buildCockpitSnapshot(res.state));
    scheduleAutoSave(res.state);
  }, [scheduleAutoSave, showToast]);

  const handleDebugSpawnVoidgate = useCallback(() => {
    const res = debugSpawnVoidgateInCurrentSector(universeRef.current);
    universeRef.current = res.state;
    setOverlaySnapshot(res.state);
    setCockpit(buildCockpitSnapshot(res.state));
    spaceAudio.playScanLock(true);
    scheduleAutoSave(res.state);
    showToast(
      {
        title:
          res.action === 'AWAKENED_EXISTING'
            ? `VOIDGATE AWAKENED · ${res.gateName.toUpperCase()}`
            : res.action === 'ALREADY_ACTIVE'
              ? `VOIDGATE ONLINE · ${res.gateName.toUpperCase()}`
              : `VOIDGATE SPAWNED · ${res.gateName.toUpperCase()}`,
        subtitle:
          res.action === 'ALREADY_ACTIVE'
            ? 'An awakened Voidgate is already active in this sector'
            : 'Placed ahead of ship · Fly into aperture (< 180 u) to transit',
        tone: 'info',
      },
      3600,
    );
  }, [scheduleAutoSave, showToast]);

  const handleFabricateVoidgate = useCallback(
    (options: { mode: 'CARGO' | 'DEPLOY_NOW'; customName?: string }) => {
      const res = fabricateVoidgateKit(universeRef.current, options);
      if (!res.ok) {
        spaceAudio.playUiTick();
        showToast(
          {
            title: 'VOIDGATE ASSEMBLY BLOCKED',
            subtitle: res.reason ?? 'Unable to fabricate Voidgate',
            tone: 'warning',
          },
          3000,
        );
        return;
      }
      universeRef.current = res.state;
      setOverlaySnapshot(res.state);
      setCockpit(buildCockpitSnapshot(res.state));
      spaceAudio.playScanLock(true);
      scheduleAutoSave(res.state);
      showToast(
        {
          title:
            res.mode === 'DEPLOY_NOW'
              ? `VOIDGATE DEPLOYED · ${(res.gateName ?? 'RELAY').toUpperCase()}`
              : 'VOIDGATE KIT FABRICATED',
          subtitle:
            res.mode === 'DEPLOY_NOW'
              ? 'Linked to your Voidgate transit network'
              : 'Deposited 1× Deployable Voidgate Kit into Ship Cargo Hold',
          tone: 'info',
        },
        3800,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const handleDeployVoidgateKit = useCallback(
    (customName?: string) => {
      const res = deployVoidgateKitFromCargo(universeRef.current, customName);
      if (!res.ok) {
        spaceAudio.playUiTick();
        showToast(
          {
            title: 'DEPLOYMENT BLOCKED',
            subtitle: res.reason ?? 'Unable to deploy Voidgate Kit',
            tone: 'warning',
          },
          3000,
        );
        return;
      }
      universeRef.current = res.state;
      setActiveOverlay('NONE');
      setOverlaySnapshot(res.state);
      setCockpit(buildCockpitSnapshot(res.state));
      spaceAudio.playScanLock(true);
      scheduleAutoSave(res.state);
      showToast(
        {
          title: `VOIDGATE DEPLOYED · ${(res.gateName ?? 'RELAY').toUpperCase()}`,
          subtitle: 'Player-built stargate awakened & linked to transit network',
          tone: 'info',
        },
        3800,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const handleRefuelFromCargo = useCallback(
    (itemId: RefuelItemId) => {
      const res = refuelActiveShipFromCargo(universeRef.current, itemId);
      if (!res.refueled) {
        spaceAudio.playUiTick();
        showToast(
          {
            title:
              res.reason === 'TANK_FULL'
                ? 'CRUISE FUEL TANK FULL'
                : 'NO FUEL AVAILABLE IN CARGO',
            subtitle:
              res.reason === 'TANK_FULL'
                ? `${Math.round(res.newFuel)} / ${res.maxFuel} u`
                : 'Scoop Hydrogen or load Cruise Fuel Cells into Ship Cargo',
            tone: 'neutral',
          },
          2200,
        );
        return;
      }
      universeRef.current = res.nextState;
      setOverlaySnapshot(res.nextState);
      setCockpit(buildCockpitSnapshot(res.nextState));
      spaceAudio.playUiTick();
      scheduleAutoSave(res.nextState);
      showToast(
        {
          title:
            itemId === 'cruise_fuel_cell'
              ? `CRUISE FUEL CELL CONSUMED (+${Math.round(res.fuelAdded)} u)`
              : itemId === 'helium'
                ? `RAW HELIUM BURNED (+${Math.round(res.fuelAdded)} u)`
                : `RAW HYDROGEN BURNED (+${Math.round(res.fuelAdded)} u)`,
          subtitle: `Cruise Fuel: ${Math.round(res.newFuel)} / ${res.maxFuel} u`,
          tone: 'info',
        },
        2400,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const anyOverlayOpen =
    activeOverlay !== 'NONE' ||
    galaxyModalOpen ||
    hailedTraderId !== null ||
    hailedNpcFactionId !== null;

  // Refresh live Range / Scanned telemetry at ~4Hz while floating inspector card is open
  useEffect(() => {
    if (!inspectedBody || anyOverlayOpen) return;
    const openedGridX = universeRef.current.currentGridX;
    const openedGridY = universeRef.current.currentGridY;
    const timer = window.setInterval(() => {
      if (
        universeRef.current.currentGridX !== openedGridX ||
        universeRef.current.currentGridY !== openedGridY
      ) {
        setInspectedBody(null);
        return;
      }
      setInspectorTick((t) => (t + 1) % 10000);
    }, 250);
    return () => window.clearInterval(timer);
  }, [inspectedBody, anyOverlayOpen]);

  const titleActiveShip = getActiveOwnedShip(
    overlaySnapshot.hangarShips,
    overlaySnapshot.activeShipId,
  );
  const titleActiveShipSpec = getShipSpec(titleActiveShip.hullType);

  // Preload only the active ship sprite on boot/swap; other hulls load lazily on demand
  useEffect(() => {
    void preloadShipSprite(titleActiveShip.hullType, titleActiveShip.liveryId);
  }, [titleActiveShip.hullType, titleActiveShip.liveryId]);

  return (
    <div
      ref={containerRef}
      className="relative w-screen h-dvh overflow-hidden bg-ui-inset select-none touch-none"
    >
      {/* Isolated Full-Viewport Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full"
        aria-label="2D procedural space exploration viewport"
      />

      {/* Atmospheric Full-Viewport Title Screen (fades smoothly during camera glide) */}
      {(screen === 'TITLE_MENU' || screen === 'TRANSITIONING') && (
        <TitleScreen
          hasSavedProgress={hasSavedProgress}
          isTransitioning={screen === 'TRANSITIONING'}
          globalSeed={overlaySnapshot.globalSeed}
          currentGridX={overlaySnapshot.currentGridX}
          currentGridY={overlaySnapshot.currentGridY}
          activeShipName={titleActiveShip.customName}
          activeShipModel={titleActiveShipSpec.modelName}
          playerIdentity={overlaySnapshot.playerIdentity}
          muted={muted}
          onLaunch={handleLaunchGame}
          onOpenNewGalaxy={handleOpenNewGalaxyModal}
          onImportSave={handleImportSaveFromTitle}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Unobstructed Full-Screen Cockpit */}
      {screen === 'PLAYING' && (
        <div className="cockpit-fade-in">
          {/* Compact Translucent Top-Left Corner Minimap Radar */}
          {radarSettings.enabled && !anyOverlayOpen && (
            <MinimapRadar
              getLiveState={getLiveState}
              showOutpostAndWaypoints={radarSettings.showOutpostAndWaypoints}
              showBioSignatures={radarSettings.showBioSignatures}
              showPhenomena={radarSettings.showPhenomena}
              emInterferenceActive={cockpit.emInterferenceActive}
              uiTheme={uiTheme}
              cruiseFuel={cockpit.cruiseFuel}
              maxCruiseFuel={cockpit.maxCruiseFuel}
              hydrogenInCargo={cockpit.hydrogenInCargo}
              heliumInCargo={cockpit.heliumInCargo}
              fuelCellsInCargo={cockpit.fuelCellsInCargo}
              onQuickRefuel={handleRefuelFromCargo}
              onOpenCargo={handleOpenCargoFromDrawer}
              onOpenSystemMap={handleOpenSystemMap}
            />
          )}

          <FlightHudOverlays
            cockpit={cockpit}
            anyOverlayOpen={anyOverlayOpen}
            radarEnabled={radarSettings.enabled}
            showOrbitSyncIndicator={showOrbitSyncIndicator}
            outpostHitBtnRef={outpostHitBtnRef}
            toast={toast}
            toastVisible={toastVisible}
            onOpenShipyard={handleOpenShipyard}
            onOpenLeisureStation={handleOpenLeisureStation}
            onClearRoute={handleClearRoute}
            onOpenStarChart={handleOpenStarChartFromDrawer}
            onClickTrackedContract={handleClickTrackedContract}
            onOpenCargo={handleOpenCargoFromDrawer}
            onTriggerScan={handleTriggerScan}
            onHailFreeTrader={handleHailFreeTrader}
            onHailNpcOutpost={handleHailNpcOutpost}
            onEngageVoidgate={handleOpenVoidgateModal}
            onSalvageFallenVoidgate={handleSalvageFallenVoidgate}
            onDeliverColonySupply={handleDeliverManualColonySupply}
          />

          {/* Mobile-First Cockpit Touch Controls & Keyboard Bridge */}
          <TouchControls
            enabled={!anyOverlayOpen}
            joystickSide={joystickSide}
            radarEnabled={radarSettings.enabled}
            isDocked={cockpit.isDocked}
            cruiseActive={cockpit.cruiseActive}
            cruiseToggled={cockpit.cruiseToggled}
            cruiseCapReason={cockpit.cruiseCapReason}
            cruiseFuel={cockpit.cruiseFuel}
            maxCruiseFuel={cockpit.maxCruiseFuel}
            hydrogenInCargo={cockpit.hydrogenInCargo}
            heliumInCargo={cockpit.heliumInCargo}
            fuelCellsInCargo={cockpit.fuelCellsInCargo}
            passiveMiningEnabled={cockpit.passiveMiningEnabled}
            speedReadoutRef={speedReadoutRef}
            miningBeamActive={cockpit.miningBeamActive}
            weaponFiring={cockpit.weaponFiring}
            weaponHeat={cockpit.weaponHeat}
            weaponOverheated={cockpit.weaponOverheated}
            weaponAmmoMode={cockpit.weaponAmmoMode}
            weaponAmmoInCargo={cockpit.weaponAmmoInCargo}
            weaponAccentColor={cockpit.weaponAccentColor}
            weaponShortLabel={cockpit.weaponShortLabel}
            scanSummary={cockpit.scanSummary}
            onJoystickVector={handleJoystickVector}
            onKeyboardVector={handleKeyboardVector}
            onShiftBoostChange={handleShiftBoostChange}
            onMiningBeamChange={handleMiningBeamChange}
            onWeaponFireChange={handleWeaponFireChange}
            onToggleWeaponAmmoMode={handleToggleWeaponAmmoMode}
            onToggleCruise={handleToggleCruise}
            onQuickRefuel={handleRefuelFromCargo}
            onTogglePassiveMining={handleTogglePassiveMining}
            onTriggerScan={handleTriggerScan}
            onOpenDrawer={handleOpenDrawer}
            onToggleMap={handleToggleMap}
            onCanvasTap={handleCanvasTap}
          />

          {/* Compact Non-Blocking Floating Celestial Inspector HUD Card */}
          {inspectedBody && !anyOverlayOpen && (
            <div className="fixed left-3.5 sm:left-5 bottom-[max(5.2rem,calc(env(safe-area-inset-bottom,16px)+4.5rem))] z-30 pointer-events-none">
              <CelestialInspectorCard
                target={inspectedBody}
                state={universeRef.current}
                canRename={isSectorClaimed(
                  universeRef.current,
                  universeRef.current.currentGridX,
                  universeRef.current.currentGridY,
                )}
                onSetWaypoint={handleSetWaypoint}
                onTriggerScan={handleTriggerScan}
                onRenameBody={handleRenameInspectedBody}
                onSelectBody={setInspectedBody}
                onEstablishColony={handleEstablishColony}
                onUpgradeColony={handleUpgradeColony}
                onRenameColony={handleRenameColony}
                onSetColonySupplySettings={handleSetColonySupplySettings}
                onDeliverManualColonySupply={handleDeliverManualColonySupply}
                onClose={() => {
                  spaceAudio.playUiTick();
                  setInspectedBody(null);
                }}
              />
            </div>
          )}

          <Suspense fallback={null}>
            {/* Ship OS Tiled Bottom-Sheet App Drawer */}
            {drawerOpen && (
              <AppDrawer
                isOpen={drawerOpen}
                initialView={drawerInitialView}
                suppressEscape={galaxyModalOpen}
                state={overlaySnapshot}
                joystickSide={joystickSide}
                radarSettings={radarSettings}
                showGridGuides={showGridGuides}
                showOrbitalPaths={showOrbitalPaths}
                showAsteroidBeltBands={showAsteroidBeltBands}
                showEdgeIndicators={showEdgeIndicators}
                showOrbitSyncIndicator={showOrbitSyncIndicator}
                uiTheme={uiTheme}
                muted={muted}
                lastSavedAt={lastSavedAt}
                unscannedInRangeCount={
                  cockpit.scanSummary.unscannedInRangeCount
                }
                onClose={handleCloseDrawer}
                onOpenStarChart={handleOpenStarChartFromDrawer}
                onOpenSystemMap={handleOpenSystemMap}
                onOpenScanner={handleOpenScannerFromDrawer}
                onOpenLogbook={handleOpenLogbookFromDrawer}
                onOpenCargo={handleOpenCargoFromDrawer}
                onSetWaypoint={handleSetWaypoint}
                onClaimTerritory={handleClaimTerritory}
                onRenameHomeBase={handleRenameHomeBase}
                onChangeJoystickSide={handleChangeJoystickSide}
                onChangeUiTheme={handleChangeUiTheme}
                onToggleMinimap={handleToggleMinimap}
                onToggleRadarFilter={handleToggleRadarFilter}
                onToggleGridGuides={handleToggleGridGuides}
                onToggleOrbitalPaths={handleToggleOrbitalPaths}
                onToggleAsteroidBeltBands={handleToggleAsteroidBeltBands}
                onToggleEdgeIndicators={handleToggleEdgeIndicators}
                onToggleOrbitSyncIndicator={handleToggleOrbitSyncIndicator}
                onToggleMute={handleToggleMute}
                onExportSave={handleExportSave}
                onImportSave={handleImportSave}
                onOpenNewGalaxyModal={handleOpenNewGalaxyModal}
                onOpenAdminConsole={handleOpenAdminConsole}
                onTogglePinContract={handleTogglePinContract}
                onAbandonContract={handleAbandonContract}
                onPlotRoute={handlePlotRoute}
                onDismissSalvageLead={handleDismissSalvageLead}
              />
            )}

            {/* Ship OS Scanner App Modal */}
            {scannerOpen && (
              <ScannerModal
                isOpen={scannerOpen}
                getLiveState={getLiveState}
                onClose={handleCloseOverlay}
                onTriggerPulse={handleTriggerScan}
                onSetWaypoint={handleSetWaypoint}
                onOpenLogbook={handleOpenLogbookFromScanner}
              />
            )}

            {/* Ship OS Galactic Logbook Field Guide Modal */}
            {logbookOpen && (
              <LogbookModal
                isOpen={logbookOpen}
                state={overlaySnapshot}
                onClose={handleCloseOverlay}
                onPlotRoute={handlePlotRoute}
              />
            )}

            {/* Ship OS Onboard Cargo Hold Modal */}
            {cargoOpen && (
              <CargoModal
                isOpen={cargoOpen}
                state={overlaySnapshot}
                onClose={handleCloseOverlay}
                onJettisonSlot={handleJettisonCargoSlot}
                onToggleLockItem={handleToggleLockedInventoryItem}
                onOffloadAllUnlocked={handleOffloadAllToWarehouse}
                onOpenStationStorage={handleOpenStationStorageFromCargo}
                onDeployVoidgateKit={handleDeployVoidgateKit}
                onRefuelFromCargo={handleRefuelFromCargo}
                onActivatePheromoneLure={handleActivatePheromoneLure}
              />
            )}

            {/* Free Trader Subspace Exchange Modal */}
            {hailedTraderId && (
              <FreeTraderModal
                isOpen={Boolean(hailedTraderId)}
                traderId={hailedTraderId}
                state={overlaySnapshot}
                feedbackMessage={freeTraderFeedback}
                onClose={handleCloseFreeTrader}
                onBuyItem={handleBuyFromFreeTrader}
                onSellItem={handleSellToFreeTrader}
              />
            )}

            {/* Independent NPC Enclave Outpost Console */}
            {hailedNpcFactionId && (
              <NpcOutpostModal
                isOpen={Boolean(hailedNpcFactionId)}
                factionId={hailedNpcFactionId}
                state={overlaySnapshot}
                feedbackMessage={npcOutpostFeedback}
                onClose={handleCloseNpcOutpost}
                onRepairHull={handleNpcOutpostRepair}
                onBuySupply={handleBuyFromNpcOutpost}
                onSellCargo={handleSellToNpcOutpost}
                onFulfillContract={handleFulfillNpcContract}
              />
            )}

            {/* Uncommon NPC Leisure Station Hub */}
            {leisureStationOpen && (
              <LeisureStationModal
                isOpen={leisureStationOpen}
                state={overlaySnapshot}
                onClose={handleCloseLeisureStation}
                onUndock={handleUndock}
                onSpinSlots={handleSpinSlots}
                onBuyLotteryTicket={handleBuyLotteryTicket}
                onPlayQuickDraw={handlePlayQuickDraw}
                onRunVoidRace={handleRunVoidRace}
              />
            )}

            {/* Home Outpost Console: Shipyard Hangar & Station Storage Warehouse */}
            {shipyardOpen && (
              <ShipyardModal
                isOpen={shipyardOpen}
                initialTab={outpostInitialTab}
                state={overlaySnapshot}
                deckOrder={stationDeckOrder}
                lastBridgeFeedback={bridgeFeedback}
                lastHydroponicsFeedback={hydroponicsFeedback}
                lastTerrariumFeedback={terrariumFeedback}
                lastTransferFeedback={storageFeedback}
                lastRefineryFeedback={refineryFeedback}
                lastRepairUpgradeFeedback={repairUpgradeFeedback}
                lastShipyardFeedback={shipyardFeedback}
                onClose={handleCloseShipyard}
                onChangeDeckOrder={handleChangeStationDeckOrder}
                onAcceptContract={handleAcceptContract}
                onAbandonContract={handleAbandonContract}
                onClaimContract={handleClaimContract}
                onTogglePinContract={handleTogglePinContract}
                onRefreshContracts={handleRefreshContracts}
                onPlotRoute={handlePlotRoute}
                onDismissSalvageLead={handleDismissSalvageLead}
                onBuildOrUpgradeDeck={handleBuildOrUpgradeDeck}
                onCancelStationBuildJob={handleCancelStationBuildJob}
                onSetPowerAllocation={handleSetPowerAllocation}
                onResetPowerAllocation={handleResetPowerAllocation}
                onSetStationPrimaryColor={handleSetStationPrimaryColor}
                onSetStationDeckColor={handleSetStationDeckColor}
                onResetStationColors={handleResetStationColors}
                onDepositTreasury={handleDepositTreasury}
                onWithdrawTreasury={handleWithdrawTreasury}
                onClaimTreasuryInterest={handleClaimTreasuryInterest}
                onPurchaseStationSkin={handlePurchaseStationSkin}
                onEquipStationSkin={handleEquipStationSkin}
                onRunObservatorySweep={handleRunObservatorySweep}
                onPlantHydroponicsCrop={handlePlantHydroponicsCrop}
                onUprootHydroponicsBed={handleUprootHydroponicsBed}
                onHarvestHydroponicsBed={handleHarvestHydroponicsBed}
                onHarvestAllHydroponics={handleHarvestAllHydroponics}
                onHouseTerrariumSpecimen={handleHouseTerrariumSpecimen}
                onRepodTerrariumSpecimen={handleRepodTerrariumSpecimen}
                onRenameTerrariumSpecimen={handleRenameTerrariumSpecimen}
                onFeedTerrariumSpecimen={handleFeedTerrariumSpecimen}
                onCalibrateTerrariumHabitat={handleCalibrateTerrariumHabitat}
                onEnrichTerrariumSpecimen={handleEnrichTerrariumSpecimen}
                onApplyBioNutrientConcentrate={
                  handleApplyBioNutrientConcentrate
                }
                onSynthesizeTerrariumRecipe={handleSynthesizeTerrariumRecipe}
                onCollectTerrariumHarvest={handleCollectTerrariumHarvest}
                onCollectAllTerrariumHarvests={handleCollectAllTerrariumHarvests}
                onHireCrew={handleHireCrewSpecialist}
                onAssignCrew={handleAssignCrewSpecialist}
                onDismissCrew={handleDismissCrewSpecialist}
                onRefreshCrewApplicants={handleRefreshCrewApplicants}
                onBoardShip={handleBoardShip}
                onRenameShip={handleRenameShip}
                onSetShipLivery={handleSetShipLivery}
                onConstructShip={handleConstructShip}
                onCommissionSystemVessel={handleCommissionSystemVessel}
                onBuildDefencePlatform={handleBuildDefencePlatform}
                onUpgradeDefencePlatform={handleUpgradeDefencePlatform}
                onRepairDefencePlatform={handleRepairDefencePlatform}
                onRepairStation={handleRepairStation}
                onCancelShipyardJob={handleCancelShipyardJob}
                onRepairShip={handleRepairShip}
                onInstallUpgrade={handleInstallUpgrade}
                onRefineMaterial={handleRefineMaterial}
                onCancelRefineryJob={handleCancelRefineryJob}
                onTransferShipToWarehouse={handleTransferShipToWarehouse}
                onOffloadAllToWarehouse={handleOffloadAllToWarehouse}
                onToggleLockItem={handleToggleLockedInventoryItem}
                onTransferWarehouseToShip={handleTransferWarehouseToShip}
                onTransferStoredSpecimenToShip={handleTransferStoredSpecimenToShip}
                onFabricateVoidgate={handleFabricateVoidgate}
              />
            )}

            {/* Live Interactive Sector System Map Modal */}
            {systemMapOpen && (
              <SystemMapModal
                isOpen={systemMapOpen}
                getLiveState={getLiveState}
                homeBase={overlaySnapshot.homeBase}
                activeWaypoint={activeWaypoint}
                showBioSignatures={radarSettings.showBioSignatures}
                showPhenomena={radarSettings.showPhenomena}
                onClose={handleCloseOverlay}
                onSetWaypoint={handleSetWaypoint}
                onClaimTerritory={handleClaimTerritory}
                onRenameSector={handleRenameSector}
                onRenameBody={handleRenameCelestialBody}
                onTriggerScan={handleTriggerScan}
                onRenameHomeBase={handleRenameHomeBase}
                onEngageVoidgate={handleOpenVoidgateModal}
                onEstablishColony={handleEstablishColony}
                onUpgradeColony={handleUpgradeColony}
                onRenameColony={handleRenameColony}
                onSetColonySupplySettings={handleSetColonySupplySettings}
                onDeliverManualColonySupply={handleDeliverManualColonySupply}
              />
            )}

            {/* Ancient Voidgate Transit Network Modal */}
            {voidgateModalOpen && (
              <VoidgateModal
                isOpen={voidgateModalOpen}
                state={overlaySnapshot}
                onClose={handleCloseOverlay}
                onSelectDestination={handleTransitVoidgate}
              />
            )}

            {/* Unrestricted Pan & Zoom Infinite Galactic Star Chart Modal */}
            {mapOpen && (
              <SectorChartModal
                isOpen={mapOpen}
                suppressEscape={galaxyModalOpen}
                state={overlaySnapshot}
                onClose={handleCloseOverlay}
                onToggleBookmark={handleToggleBookmark}
                onClaimTerritory={handleClaimTerritory}
                onRenameClaimedTerritory={handleRenameClaimedTerritory}
                onRenameSector={handleRenameSector}
                onRenameHomeBase={handleRenameHomeBase}
                onPlotRoute={handlePlotRoute}
                onClearRoute={handleClearRoute}
              />
            )}

            {/* Admin / Developer QA Console Modal (F9 / ~) */}
            {adminConsoleOpen && (
              <AdminConsoleModal
                isOpen={adminConsoleOpen}
                state={overlaySnapshot}
                onClose={handleCloseOverlay}
                onGrantCredits={handleAdminGrantCredits}
                onStockWarehouse={handleAdminStockWarehouse}
                onSpawnItem={handleAdminSpawnItem}
                onLoadSampleCargo={handleDebugLoadSampleCargo}
                onClearActiveCargo={handleAdminClearActiveCargo}
                onClearWarehouse={handleAdminClearWarehouse}
                onCompleteAllJobs={handleAdminCompleteAllJobs}
                onAdvanceWorldTime={handleAdminAdvanceWorldTime}
                onSetTimeScale={handleAdminSetTimeScale}
                onTeleportToSector={handleAdminTeleportToSector}
                onFindAndTeleportArchetype={handleAdminFindAndTeleportArchetype}
                onTeleportHomeDocked={handleAdminTeleportHomeDocked}
                onRevealHexRadius={handleAdminRevealHexRadius}
                onSpawnSalvage={handleAdminSpawnSalvage}
                onSpawnSystemVessel={handleAdminSpawnSystemVessel}
                onSpawnVoidgate={() => {
                  setActiveOverlay('NONE');
                  handleDebugSpawnVoidgate();
                }}
                onSpawnPhenomenaNearShip={() => {
                  setActiveOverlay('NONE');
                  handleDebugSpawnPhenomenaNearShip();
                }}
                onSpawnBioNearShip={() => {
                  setActiveOverlay('NONE');
                  handleDebugSpawnBioNearShip();
                }}
                onSpawnFaunaNearShip={handleAdminSpawnFaunaNearShip}
                onSpawnRaiderFleetNearShip={handleAdminSpawnRaiderFleetNearShip}
                onApplyTestDamage={handleAdminApplyTestDamage}
                onFullRestoreShip={handleAdminFullRestoreShip}
                onSetGodMode={handleAdminSetGodMode}
                onToggleAdminTestCruiser={handleToggleAdminTestCruiser}
                onUnlockAllHulls={handleAdminUnlockAllHulls}
                onMaxAllStationDecks={handleAdminMaxAllStationDecks}
                onCompleteActiveContracts={handleAdminCompleteActiveContracts}
                onUnlockAllLogbook={handleAdminUnlockAllLogbook}
                onGrantFarmingXp={handleAdminGrantFarmingXp}
                onMaxFarmingLevel={handleAdminMaxFarmingLevel}
                onGrantCommanderXp={handleAdminGrantCommanderXp}
                onLevelUpCommander={handleAdminLevelUpCommander}
              />
            )}
          </Suspense>
        </div>
      )}

      {/* New Galaxy Generator Configuration Modal */}
      <Suspense fallback={null}>
        {galaxyModalOpen && (
          <NewGalaxyModal
            isOpen={galaxyModalOpen}
            currentConfig={overlaySnapshot.galaxyConfig}
            onCancel={handleCancelNewGalaxyModal}
            onLaunchGalaxy={handleLaunchNewGalaxy}
          />
        )}
      </Suspense>
    </div>
  );
}
