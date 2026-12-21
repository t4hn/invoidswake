/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { preloadShipSprite } from './assets/shipSprites';
import type { DrawerView } from './components/AppDrawer';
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
import { useAudioSync } from './hooks/useAudioSync';
import { useAutoSave } from './hooks/useAutoSave';
import { useCanvasResize } from './hooks/useCanvasResize';
import { useFlightInput } from './hooks/useFlightInput';
import { TitleTransitionState, useGameLoop } from './hooks/useGameLoop';
import { useGameOptions } from './hooks/useGameOptions';
import { useStationActions } from './hooks/useStationActions';
import { useToast } from './hooks/useToast';
import {
  buyFromFreeTrader,
  buyFromNpcOutpost,
  commissionPlayerSystemVessel,
  formatCredits,
  repairShipAtNpcOutpost,
  sellToFreeTrader,
  sellToNpcOutpost,
} from './simulation/engine';
import {
  adminAdvanceWorldTime,
  adminApplyTestDamage,
  AdminArchetypeQuery,
  adminClearActiveCargo,
  adminClearWarehouse,
  adminCompleteActiveContracts,
  adminCompleteAllJobs,
  adminFindAndTeleportToArchetype,
  adminFullRestoreShip,
  adminGrantCredits,
  adminMaxAllStationDecks,
  adminRevealHexRadius,
  adminSetGodMode,
  adminSetTimeScale,
  adminSpawnSalvageNearShip,
  adminSpawnSystemVessel,
  adminStockWarehouse,
  adminTeleportHomeDocked,
  adminTeleportToSector,
  adminUnlockAllHulls,
  adminUnlockAllLogbook,
} from './simulation/admin';
import { spaceAudio } from './simulation/audio';
import { spawnDebugBioNearShip } from './simulation/ecology';
import {
  clearGalacticRoute,
  createUniverseState,
  DEFAULT_SEED,
  getCurrentSector,
  getDiscoveryState,
  getRouteGuidance,
  plotGalacticRoute,
} from './simulation/engine';
import { loadDebugSampleCargo } from './simulation/inventory';
import { spawnDebugPhenomenaNearShip } from './simulation/phenomena';
import { triggerSensorPulse } from './simulation/scanner';
import { getActiveOwnedShip, getShipSpec } from './simulation/ships';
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
  SalvageHazardKind,
  SalvagePoiKind,
  SavedOptions,
  SystemVesselRole,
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
  const viewportSizeRef = useRef<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  });

  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerInitialView, setDrawerInitialView] = useState<DrawerView>('HOME');
  const [shipyardOpen, setShipyardOpen] = useState<boolean>(false);
  const [outpostInitialTab, setOutpostInitialTab] = useState<OutpostTab>('HUB');
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [logbookOpen, setLogbookOpen] = useState<boolean>(false);
  const [cargoOpen, setCargoOpen] = useState<boolean>(false);
  const [mapOpen, setMapOpen] = useState<boolean>(false);
  const [systemMapOpen, setSystemMapOpen] = useState<boolean>(false);
  const [galaxyModalOpen, setGalaxyModalOpen] = useState<boolean>(false);
  const [adminConsoleOpen, setAdminConsoleOpen] = useState<boolean>(false);
  const [hailedTraderId, setHailedTraderId] = useState<string | null>(null);
  const [freeTraderFeedback, setFreeTraderFeedback] = useState<string | null>(
    null,
  );
  const [hailedNpcFactionId, setHailedNpcFactionId] = useState<string | null>(
    null,
  );
  const [npcOutpostFeedback, setNpcOutpostFeedback] = useState<string | null>(
    null,
  );
  const [activeWaypoint, setActiveWaypoint] =
    useState<NavigationWaypoint | null>(universeRef.current.activeWaypoint);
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
  const drawerOpenRef = useRef<boolean>(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const shipyardOpenRef = useRef<boolean>(shipyardOpen);
  shipyardOpenRef.current = shipyardOpen;
  const scannerOpenRef = useRef<boolean>(scannerOpen);
  scannerOpenRef.current = scannerOpen;
  const logbookOpenRef = useRef<boolean>(logbookOpen);
  logbookOpenRef.current = logbookOpen;
  const cargoOpenRef = useRef<boolean>(cargoOpen);
  cargoOpenRef.current = cargoOpen;
  const mapOpenRef = useRef<boolean>(mapOpen);
  mapOpenRef.current = mapOpen;
  const systemMapOpenRef = useRef<boolean>(systemMapOpen);
  systemMapOpenRef.current = systemMapOpen;
  const galaxyModalOpenRef = useRef<boolean>(galaxyModalOpen);
  galaxyModalOpenRef.current = galaxyModalOpen;
  const adminConsoleOpenRef = useRef<boolean>(adminConsoleOpen);
  adminConsoleOpenRef.current = adminConsoleOpen;

  const closeAllOverlays = useCallback(() => {
    setDrawerOpen(false);
    setShipyardOpen(false);
    setMapOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setAdminConsoleOpen(false);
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
      onShipyardCompletedWhileOpen: handleShipyardCompletedWhileOpen,
    });

  const {
    bridgeFeedback,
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
    handleRunObservatorySweep,
    handleHireCrewSpecialist,
    handleAssignCrewSpecialist,
    handleDismissCrewSpecialist,
    handleRefreshCrewApplicants,
    handleClaimTerritory,
    handleRenameClaimedTerritory,
    handleRenameSector,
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
    handleTransferShipToWarehouse,
    handleOffloadAllToWarehouse,
    handleTransferWarehouseToShip,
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
  const handleOpenShipyard = useCallback(() => {
    if (!universeRef.current.ship.isDocked) return;
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOutpostInitialTab('HUB');
    clearStationFeedback();
    setOverlaySnapshot(universeRef.current);
    setShipyardOpen(true);
  }, [closeAllOverlays, clearStationFeedback]);

  const handleOpenDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setDrawerInitialView('HOME');
    setOverlaySnapshot(universeRef.current);
    setDrawerOpen(true);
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
      setShipyardOpen(true);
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
    setDrawerOpen(true);
  }, [
    cockpit.trackedContract?.completed,
    closeAllOverlays,
    clearStationFeedback,
    handlePlotRoute,
  ]);

  const handleCloseDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
  }, []);

  const handleToggleMap = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setMapOpen((prev) => {
      const next = !prev;
      if (next) {
        setOverlaySnapshot(universeRef.current);
      }
      return next;
    });
  }, []);

  const handleOpenStarChartFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setMapOpen(true);
  }, [closeAllOverlays]);

  const handleOpenSystemMap = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setSystemMapOpen(true);
  }, [closeAllOverlays]);

  const handleOpenScannerFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setScannerOpen(true);
  }, [closeAllOverlays]);

  const handleOpenLogbookFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setLogbookOpen(true);
  }, [closeAllOverlays]);

  const handleOpenCargoFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    closeAllOverlays();
    setOverlaySnapshot(universeRef.current);
    setCargoOpen(true);
  }, [closeAllOverlays]);

  const handleOpenStationStorageFromCargo = useCallback(() => {
    if (!universeRef.current.ship.isDocked) return;
    spaceAudio.playUiTick();
    setCargoOpen(false);
    setOutpostInitialTab('STORAGE');
    clearStationFeedback();
    setOverlaySnapshot(universeRef.current);
    setShipyardOpen(true);
  }, [clearStationFeedback]);

  const handleOpenLogbookFromScanner = useCallback(() => {
    spaceAudio.playUiTick();
    setScannerOpen(false);
    setOverlaySnapshot(universeRef.current);
    setLogbookOpen(true);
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
      const savedAt = saveGameToStorage(nextState, nextOptions);
      setLastSavedAt(savedAt ?? Date.now());
      setHasSavedProgress(true);
      setMapOpen(false);
      setSystemMapOpen(false);
      setShipyardOpen(false);
      setScannerOpen(false);
      setLogbookOpen(false);
      setCargoOpen(false);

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
      includeAdminTestCruiser = false,
    ) => {
      if (launchIntoFlight) {
        spaceAudio.playLaunch();
      } else {
        spaceAudio.playUiTick();
      }
      const fresh = createUniverseState(config, { includeAdminTestCruiser });
      universeRef.current = fresh;
      syncCursorsToState(fresh);
      resetTransientInput();
      const savedAt = saveGameToStorage(fresh, optionsRef.current);
      setLastSavedAt(savedAt);
      setHasSavedProgress(false);
      setActiveWaypoint(null);
      setCockpit(buildCockpitSnapshot(fresh));
      setOverlaySnapshot(fresh);
      setGalaxyModalOpen(false);
      setDrawerOpen(false);
      setShipyardOpen(false);
      setScannerOpen(false);
      setLogbookOpen(false);
      setCargoOpen(false);
      if (launchIntoFlight) {
        setMapOpen(false);
        setSystemMapOpen(false);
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
            title: `NEW GALAXY · ${fresh.globalSeed}`,
            subtitle: `${preset ? preset.label : 'Custom Rules'} · Sector (16, 16)`,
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
      options?: { includeAdminTestCruiser?: boolean },
    ) => {
      applyGalaxyConfig(config, true, Boolean(options?.includeAdminTestCruiser));
    },
    [applyGalaxyConfig],
  );

  // Debug / Admin spawn callbacks
  const handleDebugSpawnBioNearShip = useCallback(() => {
    const current = universeRef.current;
    const sector = getCurrentSector(current);
    const nextEcology = spawnDebugBioNearShip(
      current.ecology,
      sector,
      current.ship,
      current.worldTime,
    );
    const updated: UniverseState = {
      ...current,
      ecology: nextEcology,
    };
    universeRef.current = updated;
    setOverlaySnapshot(updated);
    setDrawerOpen(false);
    spaceAudio.playBioSighting();
    showToast(
      {
        title: 'DEBUG BIO SPAWN · 4 SPECIES NEARBY',
        subtitle: 'Leviathan NW · Mantas NE · Swarmers SE · Jellies SW',
        tone: 'info',
      },
      3000,
    );
  }, [showToast]);

  const handleDebugSpawnPhenomenaNearShip = useCallback(() => {
    const { nextState, spawnedLabel } = spawnDebugPhenomenaNearShip(
      universeRef.current,
    );
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setDrawerOpen(false);
    spaceAudio.playPhenomenonSighting();
    showToast(
      {
        title: `DEBUG PREVIEW · ${spawnedLabel.toUpperCase()}`,
        subtitle:
          'Tap again in Options to cycle · Open System Map to lock comet',
        tone: 'info',
      },
      3200,
    );
  }, [showToast]);

  const handleDebugLoadSampleCargo = useCallback(() => {
    const { nextState, addedUnits, slotsUsed, maxSlots } = loadDebugSampleCargo(
      universeRef.current,
    );
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setDrawerOpen(false);
    if (addedUnits > 0) {
      spaceAudio.playCargoTransfer();
      scheduleAutoSave(nextState);
      showToast(
        {
          title: `SAMPLE CARGO LOADED · +${addedUnits} UNITS`,
          subtitle: `Hold now at ${slotsUsed} / ${maxSlots} bays · Open Cargo or dock to offload`,
          tone: 'info',
        },
        3000,
      );
    } else {
      spaceAudio.playUiTick();
      showToast(
        {
          title: 'CARGO HOLD AT CAPACITY',
          subtitle: `All ${slotsUsed} / ${maxSlots} bays occupied · Jettison or offload at Outpost`,
          tone: 'warning',
        },
        2600,
      );
    }
  }, [scheduleAutoSave, showToast]);

  const applyAdminState = useCallback(
    (
      nextState: UniverseState,
      toastTitle: string,
      toastSubtitle: string,
      opts?: { persist?: boolean; closeConsole?: boolean; tone?: 'info' | 'warning' },
    ) => {
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setActiveWaypoint(nextState.activeWaypoint);
      setCockpit(buildCockpitSnapshot(nextState));
      if (opts?.persist !== false) {
        scheduleAutoSave(nextState);
      }
      if (opts?.closeConsole) {
        setAdminConsoleOpen(false);
      }
      spaceAudio.playUiTick();
      showToast(
        {
          title: toastTitle,
          subtitle: toastSubtitle,
          tone: opts?.tone ?? 'info',
        },
        2600,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const handleOpenAdminConsole = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setOverlaySnapshot(universeRef.current);
    setAdminConsoleOpen(true);
  }, []);

  // Global F9 / Backquote (~) hotkey to toggle the Admin Console while playing
  useEffect(() => {
    if (screen !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'F9' || e.code === 'Backquote') {
        e.preventDefault();
        setOverlaySnapshot(universeRef.current);
        setAdminConsoleOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen]);

  const handleAdminGrantCredits = useCallback(
    (delta: number) => {
      const next = adminGrantCredits(universeRef.current, delta);
      applyAdminState(
        next,
        `ADMIN · +${delta.toLocaleString()} CR`,
        `Wallet balance: ${next.credits.toLocaleString()} CR`,
      );
    },
    [applyAdminState],
  );

  const handleAdminStockWarehouse = useCallback(
    (qtyPerItem: number) => {
      const next = adminStockWarehouse(universeRef.current, qtyPerItem);
      applyAdminState(
        next,
        `ADMIN · WAREHOUSE STOCKED`,
        `Added +${qtyPerItem} of every raw, refined & salvage item`,
      );
    },
    [applyAdminState],
  );

  const handleAdminClearActiveCargo = useCallback(() => {
    const next = adminClearActiveCargo(universeRef.current);
    applyAdminState(next, 'ADMIN · CARGO CLEARED', 'Active ship cargo bay emptied');
  }, [applyAdminState]);

  const handleAdminClearWarehouse = useCallback(() => {
    const next = adminClearWarehouse(universeRef.current);
    applyAdminState(next, 'ADMIN · WAREHOUSE CLEARED', 'Outpost warehouse emptied');
  }, [applyAdminState]);

  const handleAdminCompleteAllJobs = useCallback(() => {
    const next = adminCompleteAllJobs(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · ALL JOBS COMPLETED',
      'Refinery, Shipyard, Station Builds & Observatory cooldown finished',
    );
  }, [applyAdminState]);

  const handleAdminAdvanceWorldTime = useCallback(
    (seconds: number) => {
      const next = adminAdvanceWorldTime(universeRef.current, seconds);
      applyAdminState(
        next,
        `ADMIN · +${seconds}s WORLD TIME`,
        `World clock now at ${next.worldTime.toFixed(1)}s`,
      );
    },
    [applyAdminState],
  );

  const handleAdminSetTimeScale = useCallback(
    (scale: number) => {
      const next = adminSetTimeScale(universeRef.current, scale);
      applyAdminState(
        next,
        `ADMIN · TIME SCALE ${scale}×`,
        scale > 1
          ? 'Simulation running in fast-forward (runtime only)'
          : 'Simulation restored to 1× normal speed',
        { persist: false },
      );
    },
    [applyAdminState],
  );

  const handleAdminTeleportToSector = useCallback(
    (q: number, r: number) => {
      const res = adminTeleportToSector(universeRef.current, q, r);
      applyAdminState(
        res.nextState,
        `ADMIN JUMP · ${res.sector.name.toUpperCase()}`,
        `Sector (${q}, ${r}) · ${res.sector.archetype}`,
        { closeConsole: true },
      );
    },
    [applyAdminState],
  );

  const handleAdminFindAndTeleportArchetype = useCallback(
    (query: AdminArchetypeQuery) => {
      const res = adminFindAndTeleportToArchetype(universeRef.current, query);
      if (!res.found) {
        showToast(
          {
            title: `ADMIN · NO ${query} FOUND`,
            subtitle: 'No matching sector within 24 hex rings',
            tone: 'warning',
          },
          2600,
        );
        return;
      }
      applyAdminState(
        res.nextState,
        `ADMIN JUMP · ${res.sector.name.toUpperCase()}`,
        `Matched ${query} (${res.hops} hops away) at (${res.sector.gridX}, ${res.sector.gridY})`,
        { closeConsole: true },
      );
    },
    [applyAdminState, showToast],
  );

  const handleAdminTeleportHomeDocked = useCallback(() => {
    const next = adminTeleportHomeDocked(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · DOCKED AT HOME BASE',
      next.ship.dockedStationName ?? 'Frontier Outpost',
      { closeConsole: true },
    );
  }, [applyAdminState]);

  const handleAdminRevealHexRadius = useCallback(
    (radius: number) => {
      const next = adminRevealHexRadius(universeRef.current, radius);
      applyAdminState(
        next,
        `ADMIN · REVEALED ${radius}-HEX RADIUS`,
        'Open Galactic Star Chart to inspect scanned sectors',
      );
    },
    [applyAdminState],
  );

  const handleAdminSpawnSalvage = useCallback(
    (poiKind: SalvagePoiKind, hazardKind: SalvageHazardKind) => {
      const next = adminSpawnSalvageNearShip(
        universeRef.current,
        poiKind,
        hazardKind,
      );
      applyAdminState(
        next,
        `ADMIN · SPAWNED ${hazardKind}`,
        `${poiKind} placed 260u ahead of ship`,
        { closeConsole: true },
      );
    },
    [applyAdminState],
  );

  const handleAdminSpawnSystemVessel = useCallback(
    (role: SystemVesselRole) => {
      const next = adminSpawnSystemVessel(universeRef.current, role);
      applyAdminState(
        next,
        `ADMIN · SPAWNED ${role}`,
        `Autonomous ${role.toLowerCase()} deployed ahead of ship`,
        { closeConsole: true },
      );
    },
    [applyAdminState],
  );

  const handleAdminApplyTestDamage = useCallback(
    (fraction: number) => {
      const next = adminApplyTestDamage(universeRef.current, fraction);
      applyAdminState(
        next,
        'ADMIN · TEST HULL DAMAGE',
        `Hull now ${Math.round(next.ship.hull)} / ${Math.round(next.ship.maxHull)}`,
        { tone: 'warning' },
      );
    },
    [applyAdminState],
  );

  const handleAdminFullRestoreShip = useCallback(() => {
    const next = adminFullRestoreShip(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · SHIP RESTORED',
      'Hull & Shields at 100%, thermal heat cleared',
    );
  }, [applyAdminState]);

  const handleAdminSetGodMode = useCallback(
    (enabled: boolean) => {
      const next = adminSetGodMode(universeRef.current, enabled);
      applyAdminState(
        next,
        `ADMIN · GOD MODE ${enabled ? 'ENABLED' : 'DISABLED'}`,
        enabled ? 'Ship is immune to all damage (runtime only)' : 'Normal damage rules restored',
        { persist: false },
      );
    },
    [applyAdminState],
  );

  const handleAdminUnlockAllHulls = useCallback(() => {
    const next = adminUnlockAllHulls(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · ALL HULLS UNLOCKED',
      `Hangar now holds ${next.hangarShips.length} vessels`,
    );
  }, [applyAdminState]);

  const handleAdminMaxAllStationDecks = useCallback(() => {
    const next = adminMaxAllStationDecks(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · ALL STATION DECKS MK III',
      'Every Home Outpost deck unlocked and maxed',
    );
  }, [applyAdminState]);

  const handleAdminCompleteActiveContracts = useCallback(() => {
    const next = adminCompleteActiveContracts(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · CONTRACTS COMPLETED',
      'Claim payouts at the Outpost Command Bridge',
    );
  }, [applyAdminState]);

  const handleAdminUnlockAllLogbook = useCallback(() => {
    const next = adminUnlockAllLogbook(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · LOGBOOK UNLOCKED',
      'All Field Guide entries cataloged',
    );
  }, [applyAdminState]);

  // Canvas resize observer with crisp devicePixelRatio scaling
  useCanvasResize(containerRef, canvasRef, viewportSizeRef);

  // Isolated 60fps simulation & canvas render loop
  useGameLoop({
    universeRef,
    canvasRef,
    viewportSizeRef,
    outpostHitBtnRef,
    optionsRef,
    inputRef,
    screenRef,
    titleTransitionRef,
    overlayRefs: {
      drawerOpenRef,
      shipyardOpenRef,
      scannerOpenRef,
      logbookOpenRef,
      cargoOpenRef,
      mapOpenRef,
      systemMapOpenRef,
      galaxyModalOpenRef,
      adminConsoleOpenRef,
    },
    setScreen,
    setCockpit,
    scheduleAutoSave,
    processFrameEvents,
  });

  const handleHailFreeTrader = useCallback((traderId: string) => {
    spaceAudio.playUiTick();
    setFreeTraderFeedback(null);
    setOverlaySnapshot(universeRef.current);
    setHailedTraderId(traderId);
  }, []);

  const handleBuyFromFreeTrader = useCallback(
    (traderId: string, itemId: string, quantity: number) => {
      const { nextState, result } = buyFromFreeTrader(
        universeRef.current,
        traderId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setFreeTraderFeedback(
          result.reason === 'INSUFFICIENT_CREDITS'
            ? 'Insufficient credits for this purchase.'
            : result.reason === 'CARGO_FULL'
              ? 'Not enough free cargo hold space.'
              : result.reason === 'OUT_OF_RANGE'
                ? 'Trader drifted out of hail range.'
                : 'Item unavailable.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setFreeTraderFeedback(
        `Purchased ${result.quantity}× ${itemId.replace(/_/g, ' ')} for ${formatCredits(Math.abs(result.creditsDelta))}.`,
      );
      scheduleAutoSave(nextState);
    },
    [scheduleAutoSave],
  );

  const handleSellToFreeTrader = useCallback(
    (traderId: string, itemId: string, quantity: number) => {
      const { nextState, result } = sellToFreeTrader(
        universeRef.current,
        traderId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setFreeTraderFeedback('Unable to complete sale.');
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setFreeTraderFeedback(
        `Sold ${result.quantity}× ${itemId.replace(/_/g, ' ')} for +${formatCredits(result.creditsDelta)}.`,
      );
      scheduleAutoSave(nextState);
    },
    [scheduleAutoSave],
  );

  const handleCommissionSystemVessel = useCallback(
    (role: SystemVesselRole) => {
      const live = universeRef.current;
      const { nextState, vessel } = commissionPlayerSystemVessel(
        live,
        role,
        live.currentGridX,
        live.currentGridY,
      );
      if (!vessel) return;
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      scheduleAutoSave(nextState);
    },
    [scheduleAutoSave],
  );

  const handleHailNpcOutpost = useCallback((factionId: string) => {
    spaceAudio.playUiTick();
    setNpcOutpostFeedback(null);
    setOverlaySnapshot(universeRef.current);
    setHailedNpcFactionId(factionId);
  }, []);

  const handleNpcOutpostRepair = useCallback(
    (factionId: string) => {
      const { nextState, repaired, cost } = repairShipAtNpcOutpost(
        universeRef.current,
        factionId,
      );
      if (!repaired) {
        setNpcOutpostFeedback(
          cost > universeRef.current.credits
            ? 'Insufficient credits for hull repair.'
            : 'Hull is already at full integrity.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Hull & shields restored to 100% for ${formatCredits(cost)}.`,
      );
      scheduleAutoSave(nextState);
    },
    [scheduleAutoSave],
  );

  const handleBuyFromNpcOutpost = useCallback(
    (factionId: string, itemId: string, quantity: number) => {
      const { nextState, result } = buyFromNpcOutpost(
        universeRef.current,
        factionId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setNpcOutpostFeedback(
          result.reason === 'INSUFFICIENT_CREDITS'
            ? 'Insufficient credits.'
            : result.reason === 'CARGO_FULL'
              ? 'Not enough free cargo hold space.'
              : 'Item unavailable.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Purchased ${result.quantity}× ${itemId.replace(/_/g, ' ')} for ${formatCredits(Math.abs(result.creditsDelta))}.`,
      );
      scheduleAutoSave(nextState);
    },
    [scheduleAutoSave],
  );

  const handleSellToNpcOutpost = useCallback(
    (factionId: string, itemId: string, quantity: number) => {
      const { nextState, result } = sellToNpcOutpost(
        universeRef.current,
        factionId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setNpcOutpostFeedback('Unable to complete sale.');
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Sold ${result.quantity}× ${itemId.replace(/_/g, ' ')} for +${formatCredits(result.creditsDelta)}.`,
      );
      scheduleAutoSave(nextState);
    },
    [scheduleAutoSave],
  );

  const anyOverlayOpen =
    mapOpen ||
    systemMapOpen ||
    drawerOpen ||
    shipyardOpen ||
    scannerOpen ||
    logbookOpen ||
    cargoOpen ||
    galaxyModalOpen ||
    adminConsoleOpen ||
    hailedTraderId !== null ||
    hailedNpcFactionId !== null;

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
            onClearRoute={handleClearRoute}
            onOpenStarChart={handleOpenStarChartFromDrawer}
            onClickTrackedContract={handleClickTrackedContract}
            onOpenCargo={handleOpenCargoFromDrawer}
            onTriggerScan={handleTriggerScan}
            onHailFreeTrader={handleHailFreeTrader}
            onHailNpcOutpost={handleHailNpcOutpost}
          />

          {/* Mobile-First Cockpit Touch Controls & Keyboard Bridge */}
          <TouchControls
            enabled={!anyOverlayOpen}
            joystickSide={joystickSide}
            isDocked={cockpit.isDocked}
            cruiseActive={cockpit.cruiseActive}
            cruiseToggled={cockpit.cruiseToggled}
            speed={cockpit.speed}
            miningBeamActive={cockpit.miningBeamActive}
            weaponFiring={cockpit.weaponFiring}
            weaponHeat={cockpit.weaponHeat}
            weaponOverheated={cockpit.weaponOverheated}
            weaponAccentColor={cockpit.weaponAccentColor}
            weaponShortLabel={cockpit.weaponShortLabel}
            scanSummary={cockpit.scanSummary}
            onJoystickVector={handleJoystickVector}
            onKeyboardVector={handleKeyboardVector}
            onShiftBoostChange={handleShiftBoostChange}
            onMiningBeamChange={handleMiningBeamChange}
            onWeaponFireChange={handleWeaponFireChange}
            onToggleCruise={handleToggleCruise}
            onTriggerScan={handleTriggerScan}
            onOpenDrawer={handleOpenDrawer}
            onToggleMap={handleToggleMap}
          />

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
                onClose={() => {
                  spaceAudio.playUiTick();
                  setScannerOpen(false);
                }}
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
                onClose={() => {
                  spaceAudio.playUiTick();
                  setLogbookOpen(false);
                }}
                onPlotRoute={handlePlotRoute}
              />
            )}

            {/* Ship OS Onboard Cargo Hold Modal */}
            {cargoOpen && (
              <CargoModal
                isOpen={cargoOpen}
                state={overlaySnapshot}
                onClose={() => {
                  spaceAudio.playUiTick();
                  setCargoOpen(false);
                }}
                onJettisonSlot={handleJettisonCargoSlot}
                onOpenStationStorage={handleOpenStationStorageFromCargo}
              />
            )}

            {/* Free Trader Subspace Exchange Modal */}
            {hailedTraderId && (
              <FreeTraderModal
                isOpen={Boolean(hailedTraderId)}
                traderId={hailedTraderId}
                state={overlaySnapshot}
                feedbackMessage={freeTraderFeedback}
                onClose={() => {
                  spaceAudio.playUiTick();
                  setHailedTraderId(null);
                  setFreeTraderFeedback(null);
                }}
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
                onClose={() => {
                  spaceAudio.playUiTick();
                  setHailedNpcFactionId(null);
                  setNpcOutpostFeedback(null);
                }}
                onRepairHull={handleNpcOutpostRepair}
                onBuySupply={handleBuyFromNpcOutpost}
                onSellCargo={handleSellToNpcOutpost}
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
                lastTransferFeedback={storageFeedback}
                lastRefineryFeedback={refineryFeedback}
                lastRepairUpgradeFeedback={repairUpgradeFeedback}
                lastShipyardFeedback={shipyardFeedback}
                onClose={() => {
                  spaceAudio.playUiTick();
                  clearStationFeedback();
                  setShipyardOpen(false);
                }}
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
                onRunObservatorySweep={handleRunObservatorySweep}
                onHireCrew={handleHireCrewSpecialist}
                onAssignCrew={handleAssignCrewSpecialist}
                onDismissCrew={handleDismissCrewSpecialist}
                onRefreshCrewApplicants={handleRefreshCrewApplicants}
                onBoardShip={handleBoardShip}
                onRenameShip={handleRenameShip}
                onSetShipLivery={handleSetShipLivery}
                onConstructShip={handleConstructShip}
                onCommissionSystemVessel={handleCommissionSystemVessel}
                onCancelShipyardJob={handleCancelShipyardJob}
                onRepairShip={handleRepairShip}
                onInstallUpgrade={handleInstallUpgrade}
                onRefineMaterial={handleRefineMaterial}
                onCancelRefineryJob={handleCancelRefineryJob}
                onTransferShipToWarehouse={handleTransferShipToWarehouse}
                onOffloadAllToWarehouse={handleOffloadAllToWarehouse}
                onTransferWarehouseToShip={handleTransferWarehouseToShip}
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
                onClose={() => {
                  spaceAudio.playUiTick();
                  setSystemMapOpen(false);
                }}
                onSetWaypoint={handleSetWaypoint}
                onClaimTerritory={handleClaimTerritory}
                onRenameSector={handleRenameSector}
                onRenameHomeBase={handleRenameHomeBase}
              />
            )}

            {/* Unrestricted Pan & Zoom Infinite Galactic Star Chart Modal */}
            {mapOpen && (
              <SectorChartModal
                isOpen={mapOpen}
                suppressEscape={galaxyModalOpen}
                state={overlaySnapshot}
                onClose={() => {
                  spaceAudio.playUiTick();
                  setMapOpen(false);
                }}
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
                onClose={() => {
                  spaceAudio.playUiTick();
                  setAdminConsoleOpen(false);
                }}
                onGrantCredits={handleAdminGrantCredits}
                onStockWarehouse={handleAdminStockWarehouse}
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
                onSpawnPhenomenaNearShip={() => {
                  setAdminConsoleOpen(false);
                  handleDebugSpawnPhenomenaNearShip();
                }}
                onSpawnBioNearShip={() => {
                  setAdminConsoleOpen(false);
                  handleDebugSpawnBioNearShip();
                }}
                onApplyTestDamage={handleAdminApplyTestDamage}
                onFullRestoreShip={handleAdminFullRestoreShip}
                onSetGodMode={handleAdminSetGodMode}
                onToggleAdminTestCruiser={handleToggleAdminTestCruiser}
                onUnlockAllHulls={handleAdminUnlockAllHulls}
                onMaxAllStationDecks={handleAdminMaxAllStationDecks}
                onCompleteActiveContracts={handleAdminCompleteActiveContracts}
                onUnlockAllLogbook={handleAdminUnlockAllLogbook}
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
