import { Dispatch, MutableRefObject, RefObject, SetStateAction, useEffect } from 'react';
import {
  getDockedOutpostScreenBounds,
  renderUniverse,
} from '../canvas/renderer';
import { tickColonyFoundingTimers } from '../simulation/colonies';
import {
  tickDefencePlatforms,
  tickStationVitals,
} from '../simulation/defence';
import {
  getHydroponicsOdds,
  tickHydroponicsState,
} from '../simulation/hydroponics';
import {
  advanceWorldTimeOnly,
  getCurrentSector,
  getLogbookMilestoneBonuses,
  getResolvedOutpostPosition,
  getStationModifiers,
  grantStateXp,
  resolveActiveSectorOutpost,
  tickRefineryJobs,
  tickShipyardJobs,
  tickStationBuildJobs,
  updateSimulation,
} from '../simulation/engine';
import {
  createInitialLeisureState,
  tickLotteryDraws,
} from '../simulation/leisure';
import { SavedOptions, UniverseState } from '../types/universe';
import {
  buildCockpitSnapshot,
  CockpitSnapshot,
  GameScreen,
  reconcileCockpitSnapshot,
} from './cockpitSnapshot';
import { FrameEventContext } from './useAudioSync';
import { ViewportSize } from './useCanvasResize';
import { FlightInputState } from './useFlightInput';

export interface TitleTransitionState {
  active: boolean;
  startMs: number;
  durationMs: number;
}

export type ActiveOverlay =
  | 'NONE'
  | 'DRAWER'
  | 'SHIPYARD'
  | 'SCANNER'
  | 'LOGBOOK'
  | 'CARGO'
  | 'MAP'
  | 'SYSTEM_MAP'
  | 'VOIDGATE'
  | 'LEISURE_STATION'
  | 'ADMIN_CONSOLE';

export interface OverlayLoopState {
  activeOverlay: ActiveOverlay;
  galaxyModalOpen: boolean;
  tradeModalOpen: boolean;
}

export interface UseGameLoopParams {
  universeRef: MutableRefObject<UniverseState>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  viewportSizeRef: RefObject<ViewportSize>;
  outpostHitBtnRef: RefObject<HTMLButtonElement | null>;
  speedReadoutRef?: RefObject<HTMLSpanElement | null>;
  optionsRef: RefObject<SavedOptions>;
  inputRef: MutableRefObject<FlightInputState>;
  screenRef: MutableRefObject<GameScreen>;
  titleTransitionRef: MutableRefObject<TitleTransitionState>;
  overlayStateRef: RefObject<OverlayLoopState>;
  setScreen: (screen: GameScreen) => void;
  setCockpit: Dispatch<SetStateAction<CockpitSnapshot>>;
  scheduleAutoSave: (stateOverride?: UniverseState) => void;
  processFrameEvents: (state: UniverseState, ctx: FrameEventContext) => void;
}

/**
 * Isolated 60fps simulation and HTML5 canvas render loop.
 * Advances simulation/world-time, ticks background station queues, dispatches
 * frame audio/event sync, draws the universe canvas, and throttles HUD + autosave updates.
 */
export function useGameLoop({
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
}: UseGameLoopParams): void {
  useEffect(() => {
    let rafId = 0;
    let lastTimestamp = performance.now();
    let cockpitTimer = 0;
    let saveTimer = 0;
    let lastRenderedState: UniverseState | null = null;
    let lastRenderedWidth = 0;
    let lastRenderedHeight = 0;
    let lastRenderedOptionsKey = '';

    const tick = (now: number) => {
      const rawDt = (now - lastTimestamp) / 1000;
      lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const currentScreen = screenRef.current;
      let titleShowcaseBlend = 0;
      if (currentScreen === 'TITLE_MENU') {
        titleShowcaseBlend = 1;
      } else if (currentScreen === 'TRANSITIONING') {
        const tr = titleTransitionRef.current;
        const rawProgress =
          tr.durationMs > 0
            ? Math.min(1, Math.max(0, (now - tr.startMs) / tr.durationMs))
            : 1;
        const eased = 1 - Math.pow(1 - rawProgress, 3);
        titleShowcaseBlend = 1 - eased;
        if (rawProgress >= 1) {
          tr.active = false;
          screenRef.current = 'PLAYING';
          titleShowcaseBlend = 0;
          setScreen('PLAYING');
        }
      }

      const isPlaying = screenRef.current === 'PLAYING';
      const { activeOverlay, galaxyModalOpen, tradeModalOpen } =
        overlayStateRef.current;
      const systemMapActive = activeOverlay === 'SYSTEM_MAP';
      const scannerActive = activeOverlay === 'SCANNER';
      const overlayActive =
        activeOverlay !== 'NONE' || galaxyModalOpen || tradeModalOpen;
      const controlsActive = isPlaying && !overlayActive;

      const inp = inputRef.current;
      let moveX = 0;
      let moveY = 0;
      if (controlsActive) {
        moveX = inp.joyX !== 0 || inp.joyY !== 0 ? inp.joyX : inp.keyX;
        moveY = inp.joyX !== 0 || inp.joyY !== 0 ? inp.joyY : inp.keyY;
      }

      const cruiseToggleJustPressed = controlsActive && inp.cruiseToggleQueued;
      if (inp.cruiseToggleQueued) {
        inp.cruiseToggleQueued = false;
      }

      const timeScale = Math.max(
        1,
        Math.min(20, universeRef.current.adminTimeScale ?? 1),
      );
      const scaledDt = dt * timeScale;

      const leisureStationActive = activeOverlay === 'LEISURE_STATION';
      let nextState: UniverseState;
      if (!isPlaying || systemMapActive || scannerActive || leisureStationActive) {
        // Keep planetary orbits, sensor pulses, and Galactic Grand Draw timers alive while safely parked
        nextState = advanceWorldTimeOnly(universeRef.current, dt);
        if (isPlaying) {
          const lotteryTick = tickLotteryDraws({
            globalSeed: nextState.globalSeed,
            leisureState: nextState.leisureState ?? createInitialLeisureState(),
            worldTime: nextState.worldTime,
            eventCounter: nextState.eventCounter,
            lastLotteryDrawEvent: nextState.lastLotteryDrawEvent ?? null,
          });
          if (lotteryTick.leisureState !== nextState.leisureState) {
            nextState = {
              ...nextState,
              credits: nextState.credits + lotteryTick.creditsEarned,
              leisureState: lotteryTick.leisureState,
              eventCounter: lotteryTick.eventCounter,
              lastLotteryDrawEvent: lotteryTick.lastLotteryDrawEvent,
            };
          }
        }
      } else if (overlayActive) {
        // Pause flight simulation cleanly while Station, Cargo, Logbook, Admin, or Star Chart overlays are active
        nextState = universeRef.current;
      } else {
        const subSteps = Math.max(1, Math.round(timeScale));
        const stepDt = scaledDt / subSteps;
        nextState = universeRef.current;
        for (let step = 0; step < subSteps; step++) {
          nextState = updateSimulation(nextState, stepDt, {
            moveX,
            moveY,
            shiftBoostHeld: controlsActive && inp.shiftBoostHeld,
            cruiseToggleJustPressed: step === 0 && cruiseToggleJustPressed,
            miningBeamHeld: controlsActive && inp.miningBeamHeld,
            weaponFireHeld: controlsActive && inp.weaponFireHeld,
          });
        }
      }

      // Keep active Refinery, Shipyard, Station Build & Observatory timers running smoothly even while menus/overlays are open
      if (isPlaying && (overlayActive || systemMapActive || scannerActive)) {
        const stationMods = getStationModifiers(nextState);
        if (nextState.refineryJobs.length > 0) {
          const refinerySpeedMult =
            getLogbookMilestoneBonuses(nextState.logbook)
              .refinerySpeedMultiplier * stationMods.refinerySpeedMultiplier;
          const refineryTick = tickRefineryJobs(
            nextState.refineryJobs,
            nextState.outpostWarehouse,
            dt,
            {
              speedMultiplier: refinerySpeedMult,
              bonusOutputChance: stationMods.refineryBonusOutputChance,
              bonusSeedCounter:
                nextState.refineryCompletedCounter + nextState.eventCounter,
            },
          );
          nextState = {
            ...nextState,
            outpostWarehouse: refineryTick.nextWarehouse,
            refineryJobs: refineryTick.nextJobs,
            refineryCompletedCounter:
              nextState.refineryCompletedCounter +
              refineryTick.completedBatchesCount,
          };
          if (refineryTick.completedBatchesCount > 0) {
            nextState = grantStateXp(
              nextState,
              'ENGINEERING',
              refineryTick.completedBatchesCount * 8,
            );
          }
        }
        if (nextState.shipyardJobs.length > 0) {
          const shipyardTick = tickShipyardJobs(
            nextState.shipyardJobs,
            nextState.hangarShips,
            nextState.eventCounter,
            dt,
            stationMods.shipyardSpeedMultiplier,
          );
          nextState = {
            ...nextState,
            hangarShips: shipyardTick.nextHangarShips,
            eventCounter: shipyardTick.nextEventCounter,
            shipyardJobs: shipyardTick.nextJobs,
            shipyardCompletedCounter:
              nextState.shipyardCompletedCounter + shipyardTick.completedCount,
            lastShipyardCompletedEvent:
              shipyardTick.lastCompletedEvent ??
              nextState.lastShipyardCompletedEvent,
          };
          if (shipyardTick.completedCount > 0) {
            nextState = grantStateXp(
              nextState,
              'ENGINEERING',
              shipyardTick.completedCount * 45,
            );
          }
        }
        if (nextState.stationBuildJobs.length > 0) {
          const stationTick = tickStationBuildJobs(
            nextState.stationBuildJobs,
            nextState.stationDecks,
            nextState.eventCounter,
            dt,
          );
          nextState = {
            ...nextState,
            stationDecks: stationTick.nextDecks,
            stationBuildJobs: stationTick.nextJobs,
            eventCounter: stationTick.nextEventCounter,
            stationBuildCompletedCounter:
              nextState.stationBuildCompletedCounter +
              stationTick.completedCount,
            lastStationBuildCompletedEvent:
              stationTick.lastCompletedEvent ??
              nextState.lastStationBuildCompletedEvent,
          };
          if (stationTick.completedCount > 0) {
            const tier = stationTick.lastCompletedEvent?.newLevel ?? 1;
            nextState = grantStateXp(
              nextState,
              'ENGINEERING',
              stationTick.completedCount * (25 + tier * 15),
            );
          }
        }
        if (nextState.hydroponicsState.beds.length > 0) {
          const hydroOdds = getHydroponicsOdds(nextState);
          const hydroTick = tickHydroponicsState(
            nextState.hydroponicsState,
            dt,
            hydroOdds.effectiveSpeedMultiplier,
          );
          nextState = {
            ...nextState,
            hydroponicsState: hydroTick.nextState,
          };
        }
        if (nextState.planetaryColonies) {
          const nextColonies = tickColonyFoundingTimers(
            nextState.planetaryColonies,
            dt,
          );
          if (nextColonies && nextColonies !== nextState.planetaryColonies) {
            nextState = {
              ...nextState,
              planetaryColonies: nextColonies,
            };
          }
        }
        if (
          nextState.playerSystemVessels &&
          nextState.playerSystemVessels.some(
            (v) => v.activity === 'BUILDING' || (v.buildRemainingSeconds ?? 0) > 0,
          )
        ) {
          const speedMult = stationMods.shipyardSpeedMultiplier;
          const activeSec = getCurrentSector(nextState);
          const resolvedOutpost = resolveActiveSectorOutpost(
            activeSec,
            nextState.homeBase,
            nextState.claimedTerritories,
          );
          const currentAnchor = resolvedOutpost
            ? getResolvedOutpostPosition(resolvedOutpost, nextState.worldTime)
            : null;
          const nextVessels = nextState.playerSystemVessels.map((v) => {
            if (
              v.activity !== 'BUILDING' &&
              (v.buildRemainingSeconds ?? 0) <= 0
            ) {
              return v;
            }
            const remaining = Math.max(
              0,
              (v.buildRemainingSeconds ?? 0) - dt * speedMult,
            );
            const inCurrentSector =
              v.sectorQ === nextState.currentGridX &&
              v.sectorR === nextState.currentGridY;
            const spawnPos =
              inCurrentSector && currentAnchor
                ? {
                    x: currentAnchor.x + Math.cos(v.patrolOrbitAngle) * 140,
                    y: currentAnchor.y + Math.sin(v.patrolOrbitAngle) * 140,
                    vx: 0,
                    vy: 0,
                  }
                : {};
            if (remaining > 0) {
              return {
                ...v,
                ...spawnPos,
                activity: 'BUILDING' as const,
                buildRemainingSeconds: remaining,
                effectActive: false,
              };
            }
            return {
              ...v,
              ...spawnPos,
              activity:
                v.role === 'PATROL'
                  ? ('ORBITING' as const)
                  : ('OUTBOUND' as const),
              buildRemainingSeconds: 0,
              effectActive: false,
            };
          });
          nextState = {
            ...nextState,
            playerSystemVessels: nextVessels,
          };
        }
        if (nextState.defencePlatforms && nextState.defencePlatforms.length > 0) {
          const nextPlatforms = tickDefencePlatforms(
            nextState.defencePlatforms,
            dt,
          );
          if (nextPlatforms !== nextState.defencePlatforms) {
            nextState = {
              ...nextState,
              defencePlatforms: nextPlatforms,
            };
          }
        }
        if (
          nextState.stationVitals &&
          Object.keys(nextState.stationVitals).length > 0
        ) {
          const nextVitals = tickStationVitals(nextState.stationVitals, dt);
          if (nextVitals !== nextState.stationVitals) {
            nextState = {
              ...nextState,
              stationVitals: nextVitals,
            };
          }
        }
        if (
          !(systemMapActive || scannerActive) &&
          stationMods.observatoryUnlocked &&
          nextState.worldTime - nextState.observatoryState.lastSweepWorldTime <
            stationMods.observatoryCooldownSeconds
        ) {
          nextState = {
            ...nextState,
            observatoryState: {
              ...nextState.observatoryState,
              lastSweepWorldTime:
                nextState.observatoryState.lastSweepWorldTime - dt,
            },
          };
        }
      }
      universeRef.current = nextState;

      // Sync audio cues, event toasts, and reactive UI snapshots
      processFrameEvents(nextState, {
        controlsActive,
        now,
        shipyardOpen: activeOverlay === 'SHIPYARD',
        leisureStationOpen: leisureStationActive,
        screen: screenRef.current,
        overlayActive,
      });

      // Draw frame directly to canvas (skip when an opaque full-screen modal covers the viewport,
      // or when a translucent modal pauses simulation and nothing visible has changed)
      const opaqueModalActive =
        isPlaying &&
        (activeOverlay === 'MAP' ||
          systemMapActive ||
          scannerActive ||
          activeOverlay === 'LOGBOOK' ||
          activeOverlay === 'CARGO');

      const canvas = canvasRef.current;
      if (canvas && !opaqueModalActive) {
        const { width, height } = viewportSizeRef.current;
        const opts = optionsRef.current;
        const optionsKey = `${opts.showGridGuides ? 1 : 0}${opts.showOrbitalPaths ? 1 : 0}${opts.showAsteroidBeltBands ? 1 : 0}${opts.showEdgeIndicators ? 1 : 0}:${opts.uiTheme}`;
        const shouldRenderCanvas =
          !isPlaying ||
          !overlayActive ||
          nextState !== lastRenderedState ||
          width !== lastRenderedWidth ||
          height !== lastRenderedHeight ||
          optionsKey !== lastRenderedOptionsKey;

        if (shouldRenderCanvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderUniverse(ctx, nextState, width, height, {
              titleScreenMode: titleShowcaseBlend >= 0.995,
              titleShowcaseBlend,
              topHudHeight: 10,
              showGridGuides: opts.showGridGuides,
              showOrbitalPaths: opts.showOrbitalPaths,
              showAsteroidBeltBands: opts.showAsteroidBeltBands,
              showEdgeIndicators: opts.showEdgeIndicators,
            });
            lastRenderedState = nextState;
            lastRenderedWidth = width;
            lastRenderedHeight = height;
            lastRenderedOptionsKey = optionsKey;
          }
        }

        // Keep the interactive Frontier Outpost hit-target synced to its live screen position while docked
        const outpostBtn = outpostHitBtnRef.current;
        if (outpostBtn) {
          const bounds =
            controlsActive && nextState.ship.isDocked
              ? getDockedOutpostScreenBounds(nextState, width, height)
              : null;
          if (bounds) {
            const size = Math.round(bounds.radius * 2);
            outpostBtn.style.width = `${size}px`;
            outpostBtn.style.height = `${size}px`;
            outpostBtn.style.transform = `translate3d(${Math.round(bounds.x - bounds.radius)}px, ${Math.round(bounds.y - bounds.radius)}px, 0)`;
            outpostBtn.style.pointerEvents = 'auto';
          } else {
            outpostBtn.style.transform = 'translate3d(-9999px, -9999px, 0)';
            outpostBtn.style.pointerEvents = 'none';
          }
        }
      }

      // Throttled HUD snapshot (~15Hz) with value-equality bailout + debounced periodic flight auto-save (~10s)
      cockpitTimer += dt;
      if (isPlaying && !overlayActive && cockpitTimer >= 0.066) {
        cockpitTimer = 0;
        const speedEl = speedReadoutRef?.current;
        if (speedEl) {
          const speedText = `${Math.round(nextState.ship.speed)} u/s`;
          if (speedEl.textContent !== speedText) {
            speedEl.textContent = speedText;
          }
        }
        const nextSnapshot = buildCockpitSnapshot(nextState);
        setCockpit((prev) => reconcileCockpitSnapshot(prev, nextSnapshot));
      }

      saveTimer += dt;
      if (isPlaying && saveTimer >= 10) {
        saveTimer = 0;
        scheduleAutoSave(nextState);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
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
  ]);
}
