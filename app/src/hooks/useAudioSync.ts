import { useCallback, useEffect, useRef } from 'react';
import {
  formatHazardClassLabel,
  formatHazardProfileLabel,
} from '../simulation/hazards';
import { spaceAudio } from '../simulation/audio';
import {
  COMMANDER_SKILL_CATALOG,
  formatCredits,
  formatDamageCauseLabel,
  getCommanderLevelInfo,
  getObservatoryCooldownRemaining,
  STATION_DECK_CATALOG,
} from '../simulation/engine';
import { WARP_DRIVE_UNLOCK_LEVEL } from '../simulation/progression';
import { getActiveOwnedShip, getShipSpec } from '../simulation/ships';
import { computeSoundscapeTargets } from '../simulation/soundscape';
import {
  formatBioSpeciesName,
  formatPhenomenonKindName,
} from '../simulation/worldGen';
import {
  NavigationWaypoint,
  UniverseState,
  WarpEvent,
} from '../types/universe';
import {
  buildCockpitSnapshot,
  CockpitSnapshot,
  GameScreen,
} from './cockpitSnapshot';
import { ToastMessage } from './useToast';

export interface FrameEventContext {
  controlsActive: boolean;
  now: number;
  shipyardOpen: boolean;
  leisureStationOpen?: boolean;
  screen: GameScreen;
  overlayActive: boolean;
}

export interface UseAudioSyncParams {
  initialState: UniverseState;
  scheduleAutoSave: (stateOverride?: UniverseState) => void;
  showToast: (message: ToastMessage, durationMs?: number) => void;
  showWarpToast: (evt: WarpEvent) => void;
  setCockpit: (snapshot: CockpitSnapshot) => void;
  setOverlaySnapshot: (state: UniverseState) => void;
  setActiveWaypoint: (wp: NavigationWaypoint | null) => void;
  setShipyardOpen: (open: boolean) => void;
  setLeisureStationOpen?: (open: boolean) => void;
  onShipyardCompletedWhileOpen: (completedName: string) => void;
}

interface EventCursors {
  warpEventId: number;
  warpInterlockEventId: number;
  warpGateBlockEventId: number;
  dockingEventId: number;
  bioSightingId: number;
  phenomenonSightingId: number;
  scanEventId: number;
  asteroidBump: number;
  bioPulse: number;
  emPulse: number;
  miningHarvestId: number;
  miningDepleted: number;
  miningCargoFull: number;
  salvageEventId: number;
  salvageDetonationId: number;
  salvageFuseAlarm: number;
  shieldHit: number;
  hullHit: number;
  shieldDepleted: number;
  cruiseFuelDepleted: number;
  weaponFire: number;
  weaponImpact: number;
  weaponOverheat: number;
  hostileAlert: number;
  hostileFire: number;
  hostileDestroyedId: number;
  shipDeathId: number;
  refineryCompleted: number;
  shipyardCompleted: number;
  stationBuildCompleted: number;
  routeArrivalId: number;
  contractEventId: number;
  salvageLeadEventId: number;
  logbookMilestoneEventId: number;
  levelUpEventId: number;
  npcHailEventId: number;
  voidgateAwakenedId: number;
  gateCoreRecoveredId: number;
  lotteryDrawEventId: number;
  specimenCaptureId: number;
  lastRefineryUiSyncMs: number;
}

function buildCursorsFromState(state: UniverseState): EventCursors {
  return {
    warpEventId: state.lastWarpEvent?.id ?? 0,
    warpInterlockEventId: state.lastWarpInterlockEvent?.id ?? 0,
    warpGateBlockEventId: state.lastWarpGateBlockEvent?.id ?? 0,
    dockingEventId: state.lastDockingEvent?.id ?? 0,
    bioSightingId: state.lastBioSightingEvent?.id ?? 0,
    phenomenonSightingId: state.lastPhenomenonSightingEvent?.id ?? 0,
    scanEventId: state.scanner.lastDiscoveryEvent?.id ?? 0,
    asteroidBump: state.asteroidBumpCounter,
    bioPulse: state.bioPulseCounter,
    emPulse: state.emPulseCounter,
    miningHarvestId: state.lastMiningHarvestEvent?.id ?? 0,
    miningDepleted: state.miningNodeDepletedCounter,
    miningCargoFull: state.miningCargoFullCounter,
    salvageEventId: state.lastSalvageEvent?.id ?? 0,
    salvageDetonationId: state.lastSalvageDetonationEvent?.id ?? 0,
    salvageFuseAlarm: state.salvageFuseAlarmCounter ?? 0,
    shieldHit: state.shieldHitCounter,
    hullHit: state.hullHitCounter,
    shieldDepleted: state.shieldDepletedCounter,
    cruiseFuelDepleted: state.cruiseFuelDepletedCounter ?? 0,
    weaponFire: state.weaponFireCounter ?? 0,
    weaponImpact: state.weaponImpactCounter ?? 0,
    weaponOverheat: state.weaponOverheatCounter ?? 0,
    hostileAlert: state.hostileAlertCounter ?? 0,
    hostileFire: state.hostileFireCounter ?? 0,
    hostileDestroyedId: state.lastHostileDestroyedEvent?.id ?? 0,
    shipDeathId: state.lastShipDeathEvent?.id ?? 0,
    refineryCompleted: state.refineryCompletedCounter,
    shipyardCompleted: state.shipyardCompletedCounter,
    stationBuildCompleted: state.stationBuildCompletedCounter,
    routeArrivalId: state.lastRouteArrivalEvent?.id ?? 0,
    contractEventId: state.lastContractEvent?.id ?? 0,
    salvageLeadEventId: state.lastSalvageLeadEvent?.id ?? 0,
    logbookMilestoneEventId: state.lastLogbookMilestoneEvent?.id ?? 0,
    levelUpEventId: state.lastLevelUpEvent?.id ?? 0,
    npcHailEventId: state.lastNpcHailEvent?.id ?? 0,
    voidgateAwakenedId: state.lastVoidgateAwakenedEvent?.id ?? 0,
    gateCoreRecoveredId: state.lastGateCoreRecoveredEvent?.id ?? 0,
    lotteryDrawEventId: state.lastLotteryDrawEvent?.id ?? 0,
    specimenCaptureId: state.lastSpecimenCaptureEvent?.id ?? 0,
    lastRefineryUiSyncMs: 0,
  };
}

/**
 * Watches per-frame simulation counters and discrete event IDs to synchronize
 * procedural WebAudio cues, HUD toasts, live overlay refreshes, and auto-saves.
 */
export function useAudioSync({
  initialState,
  scheduleAutoSave,
  showToast,
  showWarpToast,
  setCockpit,
  setOverlaySnapshot,
  setActiveWaypoint,
  setShipyardOpen,
  setLeisureStationOpen,
  onShipyardCompletedWhileOpen,
}: UseAudioSyncParams) {
  const cursorsRef = useRef<EventCursors | null>(null);
  if (cursorsRef.current === null) {
    cursorsRef.current = buildCursorsFromState(initialState);
  }

  const syncCursorsToState = useCallback((state: UniverseState) => {
    cursorsRef.current = buildCursorsFromState(state);
  }, []);

  const markDockingEventHandled = useCallback((eventId: number) => {
    if (cursorsRef.current) {
      cursorsRef.current.dockingEventId = eventId;
    }
  }, []);

  const processFrameEvents = useCallback(
    (nextState: UniverseState, ctx: FrameEventContext) => {
      const cursors = cursorsRef.current;
      if (!cursors) return;

      const { controlsActive, now, shipyardOpen, screen, overlayActive } = ctx;

      // Sync dedicated title screen ambient theme (crossfades out on launch)
      spaceAudio.setTitleMusicActive(screen === 'TITLE_MENU');

      // Sync continuous adaptive ambient soundscape & velocity/thrust-scaled engine hum
      spaceAudio.updateSoundscape(
        computeSoundscapeTargets(nextState, {
          controlsActive,
          screen,
          overlayActive,
        }),
      );

      // Sync continuous Mining Beam industrial plasma audio
      spaceAudio.setMiningBeamAudio(
        controlsActive && nextState.ship.miningBeam.active,
        nextState.ship.miningBeam.hasImpact,
      );

      // Physical asteroid belt deflection feedback
      if (nextState.asteroidBumpCounter !== cursors.asteroidBump) {
        cursors.asteroidBump = nextState.asteroidBumpCounter;
        spaceAudio.playAsteroidBump();
      }

      // Shield & Hull damage audio feedback
      if (nextState.shieldDepletedCounter !== cursors.shieldDepleted) {
        cursors.shieldDepleted = nextState.shieldDepletedCounter;
        spaceAudio.playShieldDepleted();
      }

      // Cruise fuel depletion warning & auto-disengage feedback
      const nextFuelDepleted = nextState.cruiseFuelDepletedCounter ?? 0;
      if (nextFuelDepleted !== cursors.cruiseFuelDepleted) {
        cursors.cruiseFuelDepleted = nextFuelDepleted;
        spaceAudio.playShieldDepleted();
        showToast(
          {
            title: 'CRUISE FUEL DEPLETED — SUB-LIGHT THRUSTERS ACTIVE',
            subtitle:
              'Refuel from Cargo (H2 +10 u, He +20 u, or Fuel Cell +100 u)',
            tone: 'warning',
          },
          3400,
        );
      }
      if (nextState.hullHitCounter !== cursors.hullHit) {
        cursors.hullHit = nextState.hullHitCounter;
        spaceAudio.playHullHit();
      } else if (nextState.shieldHitCounter !== cursors.shieldHit) {
        cursors.shieldHit = nextState.shieldHitCounter;
        spaceAudio.playShieldHit();
      }

      // Ship destruction & Home Outpost emergency recovery feedback
      const deathEvt = nextState.lastShipDeathEvent;
      if (deathEvt && deathEvt.id !== cursors.shipDeathId) {
        cursors.shipDeathId = deathEvt.id;
        spaceAudio.playShipDestroyed();
        setCockpit(buildCockpitSnapshot(nextState));
        const cargoLossText =
          deathEvt.lostCargoUnits > 0
            ? `Lost ${deathEvt.lostCargoUnits} onboard cargo units`
            : 'No onboard cargo lost';
        showToast(
          {
            title: `HULL DESTROYED · ${formatDamageCauseLabel(deathEvt.cause).toUpperCase()}`,
            subtitle: `Recovering at ${deathEvt.respawnStationName} · ${cargoLossText}`,
            tone: 'warning',
          },
          4200,
        );
      }

      // Primary weapon fire, surface impact, and overheat audio cues
      const nextWeaponFire = nextState.weaponFireCounter ?? 0;
      if (nextWeaponFire !== cursors.weaponFire) {
        cursors.weaponFire = nextWeaponFire;
        spaceAudio.playWeaponFire(
          nextState.lastFiredWeaponKind ?? 'PULSE_LASER',
        );
      }
      const nextWeaponImpact = nextState.weaponImpactCounter ?? 0;
      if (nextWeaponImpact !== cursors.weaponImpact) {
        cursors.weaponImpact = nextWeaponImpact;
        spaceAudio.playWeaponImpact();
      }
      const nextWeaponOverheat = nextState.weaponOverheatCounter ?? 0;
      if (nextWeaponOverheat !== cursors.weaponOverheat) {
        cursors.weaponOverheat = nextWeaponOverheat;
        spaceAudio.playWeaponOverheat();
      }

      // Hostile combat audio & bounty notifications
      const nextHostileAlert = nextState.hostileAlertCounter ?? 0;
      if (nextHostileAlert !== cursors.hostileAlert) {
        cursors.hostileAlert = nextHostileAlert;
        spaceAudio.playHostileAlert();
      }
      const nextHostileFire = nextState.hostileFireCounter ?? 0;
      if (nextHostileFire !== cursors.hostileFire) {
        cursors.hostileFire = nextHostileFire;
        spaceAudio.playHostileFire();
      }
      const destroyedHostile = nextState.lastHostileDestroyedEvent;
      if (
        destroyedHostile &&
        destroyedHostile.id !== cursors.hostileDestroyedId
      ) {
        cursors.hostileDestroyedId = destroyedHostile.id;
        spaceAudio.playHostileDestroyed();
        const isApexKill = destroyedHostile.variantRarity === 'APEX';
        const isRareMorphKill = destroyedHostile.variantRarity === 'RARE';
        const isDreadnoughtKill =
          destroyedHostile.archetypeId === 'RAIDER_DREADNOUGHT';
        const isFrigateKill = destroyedHostile.archetypeId === 'RAIDER_FRIGATE';
        if (isApexKill || isRareMorphKill) {
          spaceAudio.playBioSighting();
        } else if (isDreadnoughtKill || isFrigateKill) {
          spaceAudio.playPhenomenonSighting();
        }
        setCockpit(buildCockpitSnapshot(nextState));
        scheduleAutoSave(nextState);
        const lootPart = destroyedHostile.lootItemName
          ? ` · Recovered ${destroyedHostile.lootQuantity}× ${destroyedHostile.lootItemName}`
          : '';
        const prefix = isApexKill
          ? '★ APEX SLAIN'
          : isDreadnoughtKill
            ? 'CAPITAL DESTROYED'
            : isRareMorphKill
              ? 'RARE HUNT'
              : isFrigateKill
                ? 'HEAVY KILL'
                : 'HOSTILE NEUTRALIZED';
        const duration =
          isApexKill || isDreadnoughtKill
            ? 4800
            : isRareMorphKill || isFrigateKill
              ? 4000
              : 3200;
        showToast(
          {
            title: `${prefix} · ${destroyedHostile.name.toUpperCase()}`,
            subtitle: `+${formatCredits(destroyedHostile.bountyCredits)} Bounty${lootPart}`,
            tone: isApexKill || isDreadnoughtKill ? 'warning' : 'info',
          },
          duration,
        );
      }

      // Aether Jelly bio-electric shockwave audio feedback
      if (nextState.bioPulseCounter !== cursors.bioPulse) {
        cursors.bioPulse = nextState.bioPulseCounter;
        spaceAudio.playBioShockwave();
      }

      // Magnetar / Ion Storm electromagnetic pulse wave audio feedback
      if (nextState.emPulseCounter !== cursors.emPulse) {
        cursors.emPulse = nextState.emPulseCounter;
        spaceAudio.playEmPulse();
      }

      // Galactic Route arrival toast & chime
      const routeArrivalEvt = nextState.lastRouteArrivalEvent;
      if (
        routeArrivalEvt &&
        routeArrivalEvt.id !== cursors.routeArrivalId
      ) {
        cursors.routeArrivalId = routeArrivalEvt.id;
        spaceAudio.playRouteArrival();
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `ROUTE COMPLETE · ${routeArrivalEvt.targetLabel.toUpperCase()}`,
            subtitle: `Arrived at Sector (${routeArrivalEvt.targetQ}, ${routeArrivalEvt.targetR})`,
            tone: 'info',
          },
          3000,
        );
      }

      // Survey Contract completion toast & chime
      const contractEvt = nextState.lastContractEvent;
      if (contractEvt && contractEvt.id !== cursors.contractEventId) {
        cursors.contractEventId = contractEvt.id;
        if (contractEvt.kind === 'COMPLETED') {
          spaceAudio.playMilestoneChime();
          setCockpit(buildCockpitSnapshot(nextState));
          setOverlaySnapshot(nextState);
          scheduleAutoSave(nextState);
          showToast(
            {
              title: `CONTRACT COMPLETE · ${contractEvt.title.toUpperCase()}`,
              subtitle:
                'Return to Outpost Command Bridge (Deck 01) to claim Credits',
              tone: 'info',
            },
            3800,
          );
        }
      }

      // Salvage-Triggered Lead decoded / reached toast & chime
      const leadEvt = nextState.lastSalvageLeadEvent;
      if (leadEvt && leadEvt.id !== cursors.salvageLeadEventId) {
        cursors.salvageLeadEventId = leadEvt.id;
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        scheduleAutoSave(nextState);
        if (leadEvt.kind === 'DECODED') {
          spaceAudio.playScanLock(true);
          showToast(
            {
              title: `DISTRESS LEAD DECODED · ${leadEvt.targetSectorName.toUpperCase()} (${leadEvt.targetQ}, ${leadEvt.targetR})`,
              subtitle: leadEvt.autoPlotted
                ? `${leadEvt.signalDetail} · Multi-hop route plotted`
                : `${leadEvt.signalDetail} · Saved in Comms & Bridge`,
              tone: 'info',
            },
            4200,
          );
        } else {
          spaceAudio.playMilestoneChime();
          showToast(
            {
              title: `LEAD SECTOR REACHED · +${formatCredits(leadEvt.bonusCredits ?? 0)}`,
              subtitle: `${leadEvt.title} · ${leadEvt.signalDetail}`,
              tone: 'info',
            },
            4000,
          );
        }
      }

      // Logbook Survey Milestone unlocked toast & chime
      const milestoneEvt = nextState.lastLogbookMilestoneEvent;
      if (milestoneEvt && milestoneEvt.id !== cursors.logbookMilestoneEventId) {
        cursors.logbookMilestoneEventId = milestoneEvt.id;
        spaceAudio.playMilestoneChime();
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `SURVEY MILESTONE · ${milestoneEvt.title.toUpperCase()}`,
            subtitle: `${milestoneEvt.bonusSummary} (+${formatCredits(milestoneEvt.creditsAwarded)})`,
            tone: 'info',
          },
          4400,
        );
      }

      // Shipyard vessel construction completion audio, auto-save, feedback & toast
      if (nextState.shipyardCompletedCounter !== cursors.shipyardCompleted) {
        cursors.shipyardCompleted = nextState.shipyardCompletedCounter;
        spaceAudio.playMilestoneChime();
        scheduleAutoSave(nextState);
        const completedEvt = nextState.lastShipyardCompletedEvent;
        const completedName = completedEvt?.shipName ?? 'New Vessel';
        if (shipyardOpen) {
          cursors.lastRefineryUiSyncMs = now;
          onShipyardCompletedWhileOpen(completedName);
          setOverlaySnapshot(nextState);
        } else {
          showToast(
            {
              title: `VESSEL COMPLETE · ${completedName.toUpperCase()}`,
              subtitle:
                'Berthed in Outpost Shipyard Hangar — ready to board',
              tone: 'info',
            },
            3200,
          );
        }
      }

      // Station Deck construction & Mk I–III upgrade completion audio, auto-save & toast
      if (
        nextState.stationBuildCompletedCounter !== cursors.stationBuildCompleted
      ) {
        cursors.stationBuildCompleted = nextState.stationBuildCompletedCounter;
        spaceAudio.playMilestoneChime();
        scheduleAutoSave(nextState);
        const evt = nextState.lastStationBuildCompletedEvent;
        const deckName = evt
          ? STATION_DECK_CATALOG[evt.deckId].name
          : 'Station Deck';
        const mkLabel = evt
          ? `Mk ${evt.newLevel === 3 ? 'III' : evt.newLevel === 2 ? 'II' : 'I'}`
          : 'Complete';
        if (shipyardOpen) {
          cursors.lastRefineryUiSyncMs = now;
          setOverlaySnapshot(nextState);
        }
        showToast(
          {
            title: evt?.isNewDeck
              ? `DECK CONSTRUCTED · ${deckName.toUpperCase()}`
              : `DECK UPGRADED · ${deckName.toUpperCase()} ${mkLabel}`,
            subtitle: evt?.isNewDeck
              ? `${deckName} is now online in your Outpost Tower`
              : `${STATION_DECK_CATALOG[evt?.deckId ?? 'BRIDGE'].tiers[(evt?.newLevel ?? 1) - 1].effectSummary}`,
            tone: 'info',
          },
          3400,
        );
      }

      // Refinery batch completion audio, auto-save & live timer sync while Station UI is open
      if (nextState.refineryCompletedCounter !== cursors.refineryCompleted) {
        cursors.refineryCompleted = nextState.refineryCompletedCounter;
        spaceAudio.playCargoTransfer();
        scheduleAutoSave(nextState);
        if (shipyardOpen) {
          cursors.lastRefineryUiSyncMs = now;
          setOverlaySnapshot(nextState);
        } else {
          showToast(
            {
              title: 'REFINERY OUTPUT READY',
              subtitle:
                nextState.refineryJobs.length > 0
                  ? `Deposited in Outpost Warehouse · ${nextState.refineryJobs.length} job${nextState.refineryJobs.length === 1 ? '' : 's'} still processing`
                  : 'All refinery batches complete · Deposited in Outpost Warehouse',
              tone: 'info',
            },
            2400,
          );
        }
      } else if (
        (shipyardOpen &&
          (nextState.refineryJobs.length > 0 ||
            nextState.shipyardJobs.length > 0 ||
            nextState.stationBuildJobs.length > 0 ||
            (nextState.playerSystemVessels?.some(
              (v) =>
                v.activity === 'BUILDING' || (v.buildRemainingSeconds ?? 0) > 0,
            ) ??
              false) ||
            (nextState.defencePlatforms?.length ?? 0) > 0 ||
            getObservatoryCooldownRemaining(nextState) > 0) &&
          now - cursors.lastRefineryUiSyncMs >= 100) ||
        (ctx.leisureStationOpen &&
          now - cursors.lastRefineryUiSyncMs >= 500)
      ) {
        cursors.lastRefineryUiSyncMs = now;
        setOverlaySnapshot(nextState);
      }

      // Salvage volatile / armed scuttle fuse ignition alarm
      if ((nextState.salvageFuseAlarmCounter ?? 0) !== cursors.salvageFuseAlarm) {
        cursors.salvageFuseAlarm = nextState.salvageFuseAlarmCounter ?? 0;
        spaceAudio.playSalvageFuseAlarm();
        const activeFuse =
          nextState.activeSalvageFuses[nextState.activeSalvageFuses.length - 1];
        if (activeFuse) {
          showToast(
            {
              title:
                activeFuse.hazardKind === 'ARMED_SCUTTLE'
                  ? `⚠ ARMED SCUTTLE TRIGGERED · ${activeFuse.poiName.toUpperCase()}`
                  : `⚠ CORE OVERLOAD · ${activeFuse.poiName.toUpperCase()}`,
              subtitle: `Detonation in ${Math.max(0.1, activeFuse.duration - activeFuse.elapsed).toFixed(1)}s — clear blast radius or brace shields!`,
              tone: 'warning',
            },
            2800,
          );
        }
      }

      // Salvage recovery completion audio, toast, live hold sync & auto-save
      const salvageEvt = nextState.lastSalvageEvent;
      if (salvageEvt && salvageEvt.id !== cursors.salvageEventId) {
        cursors.salvageEventId = salvageEvt.id;
        spaceAudio.playSalvageRecovered();
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        showToast(
          {
            title: `SALVAGE RECOVERED · ${salvageEvt.poiName.toUpperCase()}`,
            subtitle: salvageEvt.lootSummary,
            tone: 'info',
          },
          3200,
        );
      }

      // Salvage detonation audio, toast & auto-save
      const detEvt = nextState.lastSalvageDetonationEvent;
      if (detEvt && detEvt.id !== cursors.salvageDetonationId) {
        cursors.salvageDetonationId = detEvt.id;
        spaceAudio.playDerelictDetonation();
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        showToast(
          {
            title:
              detEvt.hazardKind === 'ARMED_SCUTTLE'
                ? `SCUTTLE CHARGE DETONATED · ${detEvt.poiName.toUpperCase()}`
                : `DERELICT CORE DETONATED · ${detEvt.poiName.toUpperCase()}`,
            subtitle: detEvt.shipHit
              ? `Blast wave struck ship (${detEvt.damageDealt} dmg)`
              : 'Cleared blast radius safely',
            tone: detEvt.shipHit ? 'warning' : 'neutral',
          },
          2900,
        );
      }

      // Mining extraction cycle harvest feedback, live hold sync & auto-save
      const harvestEvt = nextState.lastMiningHarvestEvent;
      if (harvestEvt && harvestEvt.id !== cursors.miningHarvestId) {
        cursors.miningHarvestId = harvestEvt.id;
        spaceAudio.playMiningHarvest();
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
      }

      // Mineral asteroid node depletion audio feedback
      if (nextState.miningNodeDepletedCounter !== cursors.miningDepleted) {
        cursors.miningDepleted = nextState.miningNodeDepletedCounter;
        spaceAudio.playAsteroidDepleted();
      }

      // Active ship Cargo Hold full warning feedback
      if (nextState.miningCargoFullCounter !== cursors.miningCargoFull) {
        cursors.miningCargoFull = nextState.miningCargoFullCounter;
        spaceAudio.playCargoHoldFull();
        const activeShip = getActiveOwnedShip(
          nextState.hangarShips,
          nextState.activeShipId,
        );
        const activeSpec = getShipSpec(activeShip.hullType);
        setCockpit(buildCockpitSnapshot(nextState));
        showToast(
          {
            title: 'CARGO HOLD FULL',
            subtitle: `${activeShip.cargo.length} / ${activeSpec.cargoSlots} bays full · Return to Home Outpost to offload`,
            tone: 'warning',
          },
          2700,
        );
      }

      // First-time rare cosmic phenomenon sighting (proximity scan)
      const phenEvt = nextState.lastPhenomenonSightingEvent;
      if (phenEvt && phenEvt.id !== cursors.phenomenonSightingId) {
        cursors.phenomenonSightingId = phenEvt.id;
        spaceAudio.playPhenomenonSighting();
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `PHENOMENON SIGHTED · ${formatPhenomenonKindName(phenEvt.kind).toUpperCase()}`,
            subtitle: `Logged in ${phenEvt.sectorName} (${phenEvt.gridX}, ${phenEvt.gridY})`,
            tone: 'info',
          },
          3100,
        );
      }

      // First-time rare spaceborne life sighting (< 1,000 u)
      const bioEvt = nextState.lastBioSightingEvent;
      if (bioEvt && bioEvt.id !== cursors.bioSightingId) {
        cursors.bioSightingId = bioEvt.id;
        spaceAudio.playBioSighting();
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `LIFEFORM SIGHTED · ${formatBioSpeciesName(bioEvt.species).toUpperCase()}`,
            subtitle: `Logged in ${bioEvt.sectorName} (${bioEvt.gridX}, ${bioEvt.gridY})`,
            tone: 'info',
          },
          2900,
        );
      }

      // Sensor pulse target discovery & Logbook catalog entry feedback
      const scanEvt = nextState.scanner.lastDiscoveryEvent;
      if (scanEvt && scanEvt.id !== cursors.scanEventId) {
        cursors.scanEventId = scanEvt.id;
        spaceAudio.playScanLock(scanEvt.isNewLogbookEntry);
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        showToast(
          {
            title: scanEvt.isNewLogbookEntry
              ? `NEW LOGBOOK ENTRY · ${scanEvt.targetName.toUpperCase()}`
              : `SCANNED · ${scanEvt.targetName.toUpperCase()}`,
            subtitle: scanEvt.summaryLine,
            tone: 'info',
          },
          3000,
        );
      }

      // Handle Frontier Outpost docking / undocking state transitions
      const dockEvt = nextState.lastDockingEvent;
      if (dockEvt && dockEvt.id !== cursors.dockingEventId) {
        cursors.dockingEventId = dockEvt.id;
        spaceAudio.playDocking(dockEvt.docked);
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        if (!dockEvt.docked) {
          setShipyardOpen(false);
          setLeisureStationOpen?.(false);
        }
        const isLeisureDock = dockEvt.stationKind === 'LEISURE_STATION';
        showToast(
          dockEvt.docked
            ? {
                title: `DOCKED · ${dockEvt.stationName.toUpperCase()}`,
                subtitle: isLeisureDock
                  ? 'Station-keeping engaged · Tap Open Leisure Hub to enter decks'
                  : 'Station-keeping engaged · Tap Outpost for Shipyard & Storage',
                tone: 'info',
              }
            : {
                title: `UNDOCKED · ${dockEvt.stationName.toUpperCase()}`,
                subtitle: 'Free-flight thrusters online',
                tone: 'neutral',
              },
          2300,
        );
      }

      // Handle Galactic Grand Draw lottery resolution events (including mid-flight wins)
      const lottoEvt = nextState.lastLotteryDrawEvent;
      if (lottoEvt && lottoEvt.id !== cursors.lotteryDrawEventId) {
        cursors.lotteryDrawEventId = lottoEvt.id;
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        if (lottoEvt.totalPayoutCredits > 0) {
          spaceAudio.playCasinoWin(
            lottoEvt.hitGrandJackpot
              ? 'JACKPOT'
              : lottoEvt.bestMatchCount >= 3
                ? 'TRIPLE'
                : 'PAIR',
          );
          showToast(
            {
              title: lottoEvt.hitGrandJackpot
                ? `GALACTIC GRAND JACKPOT · +${lottoEvt.totalPayoutCredits.toLocaleString()} CR`
                : `GALACTIC LOTTERY WIN · +${lottoEvt.totalPayoutCredits.toLocaleString()} CR`,
              subtitle: `Draw #${lottoEvt.drawNumber} · ${lottoEvt.winningTicketsCount} winning ${lottoEvt.winningTicketsCount === 1 ? 'ticket' : 'tickets'} credited to wallet`,
              tone: 'info',
            },
            4600,
          );
        } else {
          showToast(
            {
              title: `GALACTIC DRAW #${lottoEvt.drawNumber} COMPLETE`,
              subtitle: 'No winning tickets this round · Jackpot pool rolled over',
              tone: 'neutral',
            },
            2600,
          );
        }
      }

      // Handle sector warp / outer rim boundary events
      const evt = nextState.lastWarpEvent;
      if (evt && evt.id !== cursors.warpEventId) {
        cursors.warpEventId = evt.id;
        if (evt.blocked) {
          spaceAudio.playBoundaryBounce();
        } else {
          spaceAudio.playSectorWarp(evt.newlyDiscovered);
          setActiveWaypoint(null);
          scheduleAutoSave(nextState);
        }
        showWarpToast(evt);
        setCockpit(buildCockpitSnapshot(nextState));
      }

      // Passive NPC enclave transponder hail when entering claimed territory (cooldown-gated)
      const hailEvt = nextState.lastNpcHailEvent;
      if (hailEvt && hailEvt.id !== cursors.npcHailEventId) {
        cursors.npcHailEventId = hailEvt.id;
        const roleLabel =
          hailEvt.sectorRole === 'CAPITAL'
            ? 'Capital System'
            : hailEvt.sectorRole === 'CORE'
              ? 'Core Territory'
              : 'Frontier Border';
        showToast(
          {
            title: `[${hailEvt.shortCode}] ${hailEvt.factionName} — ${roleLabel}`,
            subtitle:
              hailEvt.sectorRole === 'CAPITAL'
                ? 'Docks open · Extraction laws enforced'
                : 'Automated extraction restrictions active',
            tone: 'info',
          },
          3400,
        );
      }

      // Handle Warp Safety Interlock (insufficient Ship Hazard Rating)
      const interlockEvt = nextState.lastWarpInterlockEvent;
      if (interlockEvt && interlockEvt.id !== cursors.warpInterlockEventId) {
        cursors.warpInterlockEventId = interlockEvt.id;
        spaceAudio.playWarpInterlock();
        showToast(
          {
            title: `WARP INTERLOCK · ${formatHazardClassLabel(interlockEvt.requiredClass).toUpperCase()}`,
            subtitle: `Requires Rating ${interlockEvt.requiredClass} (Ship: ${interlockEvt.shipRating}) · ${formatHazardProfileLabel(interlockEvt.hazardProfile)}`,
            tone: 'warning',
          },
          3600,
        );
      }

      // Handle Level 5 Warp Drive Gate warning toast (cooldown enforced in simulation)
      const gateEvt = nextState.lastWarpGateBlockEvent;
      if (gateEvt && gateEvt.id !== cursors.warpGateBlockEventId) {
        cursors.warpGateBlockEventId = gateEvt.id;
        spaceAudio.playWarpInterlock();
        showToast(
          {
            title: 'WARP DRIVE OFFLINE — LEVEL 5 REQUIRED',
            subtitle: `Commander Lv ${gateEvt.currentLevel}/${gateEvt.requiredLevel} · Interstellar transit locked`,
            tone: 'warning',
          },
          3200,
        );
      }

      // Commander Level & Discipline Level-Up feedback (placed last so level-up takes toast priority)
      const levelUpEvt = nextState.lastLevelUpEvent;
      if (levelUpEvt && levelUpEvt.id !== cursors.levelUpEventId) {
        cursors.levelUpEventId = levelUpEvt.id;
        spaceAudio.playMilestoneChime();
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);

        if (levelUpEvt.kind === 'COMMANDER') {
          const unlockedWarpDrive =
            levelUpEvt.previousLevel < WARP_DRIVE_UNLOCK_LEVEL &&
            levelUpEvt.newLevel >= WARP_DRIVE_UNLOCK_LEVEL;
          if (unlockedWarpDrive) {
            showToast(
              {
                title: 'WARP DRIVE ONLINE — INTERSTELLAR TRANSIT UNLOCKED',
                subtitle: `Commander Level ${levelUpEvt.newLevel} reached · All 6 sector borders open`,
                tone: 'info',
              },
              4800,
            );
          } else {
            const sourceLabel =
              COMMANDER_SKILL_CATALOG[levelUpEvt.sourceSkill]?.shortLabel ??
              'Frontier';
            showToast(
              {
                title: `COMMANDER LEVEL ${levelUpEvt.newLevel}`,
                subtitle: `${nextState.playerIdentity.commanderName} advanced via ${sourceLabel} · Open Commander in Ship OS`,
                tone: 'info',
              },
              3600,
            );
          }
        } else if (levelUpEvt.skillId) {
          const skillMeta = COMMANDER_SKILL_CATALOG[levelUpEvt.skillId];
          const cmdLvl = getCommanderLevelInfo(
            nextState.progression?.totalXp ?? 0,
          ).level;
          showToast(
            {
              title: `${skillMeta.shortLabel.toUpperCase()} LEVEL ${levelUpEvt.newLevel}`,
              subtitle: `${skillMeta.label} · Commander Lv ${cmdLvl}`,
              tone: 'info',
            },
            2900,
          );
        }
      }

      // Ancient Voidgate awakening feedback & autosave
      const awakenedEvt = nextState.lastVoidgateAwakenedEvent;
      if (awakenedEvt && awakenedEvt.id !== cursors.voidgateAwakenedId) {
        cursors.voidgateAwakenedId = awakenedEvt.id;
        spaceAudio.playScanLock(true);
        setOverlaySnapshot(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `VOIDGATE AWAKENED · ${awakenedEvt.gateName.toUpperCase()}`,
            subtitle:
              awakenedEvt.networkCount >= 2
                ? `Relay linked (${awakenedEvt.networkCount} active gates) · Slow inside aperture to transit`
                : 'Logged to Voidgate Network & Logbook · Awaken another gate to establish transit',
            tone: 'info',
          },
          4200,
        );
      }

      // Fallen Voidgate Wreck Gate Core salvage feedback & autosave
      const gateCoreEvt = nextState.lastGateCoreRecoveredEvent;
      if (gateCoreEvt && gateCoreEvt.id !== cursors.gateCoreRecoveredId) {
        cursors.gateCoreRecoveredId = gateCoreEvt.id;
        spaceAudio.playScanLock(true);
        setOverlaySnapshot(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `GATE CORE RECOVERED · ${gateCoreEvt.totalRecovered}/${gateCoreEvt.milestoneTarget}`,
            subtitle: `1× Gate Core deposited to Cargo Hold from ${gateCoreEvt.wreckName}`,
            tone: 'info',
          },
          3800,
        );
      }

      // Xenobiology Stasis Specimen Pod capture feedback & autosave
      const captureEvt = nextState.lastSpecimenCaptureEvent;
      if (captureEvt && captureEvt.id !== cursors.specimenCaptureId) {
        cursors.specimenCaptureId = captureEvt.id;
        spaceAudio.playScanLock(true);
        setOverlaySnapshot(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        scheduleAutoSave(nextState);
        const tempLabel =
          captureEvt.temperament === 'APEX_HOSTILE'
            ? 'Apex Hostile'
            : captureEvt.temperament === 'TERRITORIAL'
              ? 'Territorial'
              : 'Docile';
        const morphPrefix =
          captureEvt.variantRarity === 'APEX'
            ? `★ ${captureEvt.colorMorphLabel}`
            : captureEvt.colorMorphLabel;
        showToast(
          {
            title: `STASIS SPECIMEN CAPTURED · ${captureEvt.speciesName.toUpperCase()}`,
            subtitle: `${morphPrefix} · ${tempLabel} · ${captureEvt.sizeClass} · Stored in Cargo Hold`,
            tone: 'info',
          },
          4200,
        );
      }
    },
    [
      scheduleAutoSave,
      showToast,
      showWarpToast,
      setCockpit,
      setOverlaySnapshot,
      setActiveWaypoint,
      setShipyardOpen,
      setLeisureStationOpen,
      onShipyardCompletedWhileOpen,
    ],
  );

  // Pause continuous soundscape when browser tab is backgrounded, unlock on first gesture, & silence on unmount
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined') {
        spaceAudio.setPageHidden(document.hidden);
      }
    };
    const handleFirstGestureUnlock = () => {
      spaceAudio.unlock();
    };
    if (typeof document !== 'undefined') {
      spaceAudio.setPageHidden(document.hidden);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', handleFirstGestureUnlock, {
        capture: true,
        passive: true,
      });
      window.addEventListener('keydown', handleFirstGestureUnlock, {
        capture: true,
        passive: true,
      });
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointerdown', handleFirstGestureUnlock, {
          capture: true,
        });
        window.removeEventListener('keydown', handleFirstGestureUnlock, {
          capture: true,
        });
      }
      spaceAudio.stopContinuousAudio(true);
    };
  }, []);

  return {
    processFrameEvents,
    syncCursorsToState,
    markDockingEventHandled,
  };
}
