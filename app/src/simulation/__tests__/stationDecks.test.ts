import { describe, expect, it } from 'vitest';
import {
  assignCrewSpecialist,
  cancelStationBuildJob,
  createUniverseState,
  dismissCrewSpecialist,
  evaluateDeckBuildOrUpgrade,
  getObservatoryCooldownRemaining,
  getStationModifiers,
  hireCrewSpecialist,
  isStationDeckUnlocked,
  queueRefineryJob,
  queueShipConstruction,
  queueStationBuildJob,
  refreshCrewApplicants,
  resetStationColors,
  resetStationPowerAllocation,
  resolveStationDeckColor,
  resolveStationPrimaryColor,
  runObservatorySweep,
  setStationDeckColor,
  setStationPowerAllocation,
  setStationPrimaryColor,
  STATION_DECK_CATALOG,
  tickStationBuildJobs,
} from '../engine';
import { getShipCargoCapacity } from '../inventory';
import { hydrateSaveData, serializeSaveData } from '../storage';

function makeDockedUniverse() {
  const base = createUniverseState('STATION-DECK-TEST');
  return {
    ...base,
    ship: {
      ...base.ship,
      isDocked: true,
    },
  };
}

describe('Station Deck Construction, Upgrades, Power Grid & Observatory', () => {
  it('starts a new galaxy with Bridge, Storage, and Repair unlocked and gates Refinery & Shipyard', () => {
    const state = makeDockedUniverse();

    expect(isStationDeckUnlocked(state, 'BRIDGE')).toBe(true);
    expect(isStationDeckUnlocked(state, 'STORAGE')).toBe(true);
    expect(isStationDeckUnlocked(state, 'REPAIR_UPGRADE')).toBe(true);
    expect(isStationDeckUnlocked(state, 'REFINERY')).toBe(false);
    expect(isStationDeckUnlocked(state, 'OBSERVATORY')).toBe(false);
    expect(isStationDeckUnlocked(state, 'POWER_CORE')).toBe(false);
    expect(isStationDeckUnlocked(state, 'SHIPYARD')).toBe(false);

    // Gated Refinery & Shipyard cannot queue jobs while locked
    const refRes = queueRefineryJob(state, 'smelt_structural_plating', 1);
    expect(refRes.queued).toBe(false);

    const shipRes = queueShipConstruction(state, 'VANGUARD_DART');
    expect(shipRes.queued).toBe(false);

    // Shipyard & Power Core require Refinery Mk I prerequisite
    const shipyardCheck = evaluateDeckBuildOrUpgrade(state, 'SHIPYARD');
    expect(shipyardCheck.allowed).toBe(false);
    expect(shipyardCheck.missingPrerequisites).toContain('REFINERY');
  });

  it('queues, ticks, completes, and refunds timed station deck construction & Mk upgrades', () => {
    const refTier1 = STATION_DECK_CATALOG.REFINERY.tiers[0];
    let state = makeDockedUniverse();
    state = {
      ...state,
      credits: 2000,
      outpostWarehouse: {
        iron_ore: 50,
        copper_ore: 50,
      },
    };

    const queued = queueStationBuildJob(state, 'REFINERY');
    expect(queued.queued).toBe(true);
    expect(queued.targetLevel).toBe(1);
    expect(queued.nextState.credits).toBe(2000 - refTier1.credits);
    expect(queued.nextState.stationBuildJobs).toHaveLength(1);

    // Cancelling refunds 100% of credits and materials
    const cancelled = cancelStationBuildJob(
      queued.nextState,
      queued.nextState.stationBuildJobs[0].id,
    );
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.nextState.credits).toBe(2000);
    expect(cancelled.nextState.outpostWarehouse.iron_ore).toBe(50);
    expect(cancelled.nextState.stationBuildJobs).toHaveLength(0);

    // Queue again and tick to completion
    const reQueued = queueStationBuildJob(cancelled.nextState, 'REFINERY');
    expect(reQueued.queued).toBe(true);
    const ticked = tickStationBuildJobs(
      reQueued.nextState.stationBuildJobs,
      reQueued.nextState.stationDecks,
      reQueued.nextState.eventCounter,
      refTier1.buildDurationSeconds + 1,
    );
    expect(ticked.completedCount).toBe(1);
    expect(ticked.nextJobs).toHaveLength(0);
    expect(ticked.nextDecks.REFINERY).toBe(1);
    expect(ticked.lastCompletedEvent?.isNewDeck).toBe(true);
  });

  it('aggregates Mk I–III bonuses and optional Power Core pip routing in getStationModifiers', () => {
    let state = makeDockedUniverse();
    state = {
      ...state,
      stationDecks: {
        BRIDGE: 3,
        STORAGE: 2,
        REPAIR_UPGRADE: 2,
        REFINERY: 2,
        OBSERVATORY: 2,
        HYDROPONICS: 0,
        BIO_TERRARIUM: 0,
        POWER_CORE: 1,
        CREW_QUARTERS: 0,
        DEFENCE: 0,
        SHIPYARD: 3,
        TREASURY: 1,
      },
    };

    const baseMods = getStationModifiers(state);
    expect(baseMods.contractBoardSize).toBe(6);
    expect(baseMods.maxActiveContracts).toBe(4);
    expect(baseMods.contractPayoutMultiplier).toBe(1.3);
    expect(baseMods.fleetBonusCargoSlots).toBe(1);
    expect(baseMods.maxConcurrentShipyardJobs).toBe(2);
    expect(baseMods.powerBudget).toBe(3);
    expect(baseMods.powerAllocated).toBe(0);

    // Fleet cargo slot bonus applies via getShipCargoCapacity(ship, state)
    const activeShip = state.hangarShips[0];
    expect(getShipCargoCapacity(activeShip, state)).toBe(
      getShipCargoCapacity(activeShip) + 1,
    );

    // Allocate 2 pips to Refinery and 1 pip to Repair Bay (total 3 / 3 budget)
    state = setStationPowerAllocation(state, 'REFINERY', 2);
    state = setStationPowerAllocation(state, 'REPAIR_UPGRADE', 1);
    const boostedMods = getStationModifiers(state);
    expect(boostedMods.powerAllocated).toBe(3);
    expect(boostedMods.powerAvailable).toBe(0);
    expect(boostedMods.refinerySpeedMultiplier).toBeCloseTo(1.65, 5);
    expect(boostedMods.dockedHullRegenPerSec).toBeCloseTo(3.5, 5);

    // Resetting restores balanced 0 allocation
    state = resetStationPowerAllocation(state);
    expect(getStationModifiers(state).powerAllocated).toBe(0);
  });

  it('runs Subspace Observatory sweeps to chart surrounding hexes and enforce cooldown', () => {
    let state = makeDockedUniverse();
    state = {
      ...state,
      credits: 1000,
      worldTime: 100,
      stationDecks: {
        ...state.stationDecks,
        OBSERVATORY: 2,
      },
    };

    const sweep = runObservatorySweep(state);
    expect(sweep.swept).toBe(true);
    expect(sweep.result).not.toBeNull();
    expect(sweep.result!.radiusHexes).toBe(3);
    expect(sweep.result!.newlyChartedCount).toBeGreaterThan(0);
    expect(sweep.result!.detectedEnclaves?.length).toBeGreaterThanOrEqual(1);
    const firstLock = sweep.result!.detectedEnclaves![0];
    expect(firstLock.newlyRevealed).toBe(true);
    expect(
      sweep.nextState.discovery[`${firstLock.capitalQ},${firstLock.capitalR}`],
    ).toBe('SCANNED');
    expect(sweep.nextState.credits).toBe(
      1000 - getStationModifiers(state).observatorySweepCreditCost,
    );
    expect(getObservatoryCooldownRemaining(sweep.nextState)).toBeGreaterThan(0);

    // Immediate second sweep is blocked by cooldown
    const blocked = runObservatorySweep(sweep.nextState);
    expect(blocked.swept).toBe(false);
  });

  it('round-trips stationDecks, stationBuildJobs, power allocation, and observatory state through save/load', () => {
    let state = makeDockedUniverse();
    state = {
      ...state,
      credits: 2000,
      stationDecks: {
        ...state.stationDecks,
        REFINERY: 2,
        POWER_CORE: 1,
        OBSERVATORY: 1,
      },
      stationPowerAllocation: {
        REFINERY: 2,
        SHIPYARD: 0,
        REPAIR_UPGRADE: 1,
        OBSERVATORY: 0,
      },
    };

    const save = serializeSaveData(state, {
      joystickSide: 'right',
      radar: {
        enabled: true,
        showBioSignatures: true,
        showPhenomena: true,
        showOutpostAndWaypoints: true,
      },
      muted: false,
      showGridGuides: true,
      showOrbitalPaths: true,
      showAsteroidBeltBands: false,
      showEdgeIndicators: true,
      showOrbitSyncIndicator: true,
      uiTheme: 'void_cobalt',
      stationDeckOrder: [
        'BRIDGE',
        'REFINERY',
        'POWER_CORE',
        'OBSERVATORY',
        'REPAIR_UPGRADE',
        'SHIPYARD',
        'STORAGE',
      ],
    });

    const hydrated = hydrateSaveData(save);
    expect(hydrated.state.stationDecks.REFINERY).toBe(2);
    expect(hydrated.state.stationDecks.POWER_CORE).toBe(1);
    expect(hydrated.state.stationPowerAllocation.REFINERY).toBe(2);
    expect(hydrated.state.stationPowerAllocation.REPAIR_UPGRADE).toBe(1);
  });

  it('validates, updates, resets, and persists custom primary and per-deck station colors', () => {
    let state = makeDockedUniverse();
    expect(resolveStationPrimaryColor(state)).toBe('#38BDF8');

    // Invalid hex values are ignored cleanly
    expect(setStationPrimaryColor(state, 'not-a-color')).toBe(state);

    state = setStationPrimaryColor(state, '#c084fc');
    state = setStationDeckColor(state, 'REFINERY', '#fb7185');
    state = setStationDeckColor(state, 'OBSERVATORY', '#2dd4bf');

    expect(resolveStationPrimaryColor(state)).toBe('#C084FC');
    expect(resolveStationDeckColor(state, 'REFINERY')).toBe('#FB7185');
    expect(resolveStationDeckColor(state, 'OBSERVATORY')).toBe('#2DD4BF');

    const save = serializeSaveData(state, {
      joystickSide: 'right',
      radar: {
        enabled: true,
        showBioSignatures: true,
        showPhenomena: true,
        showOutpostAndWaypoints: true,
      },
      muted: false,
      showGridGuides: true,
      showOrbitalPaths: true,
      showAsteroidBeltBands: false,
      showEdgeIndicators: true,
      showOrbitSyncIndicator: true,
      uiTheme: 'void_cobalt',
      stationDeckOrder: [
        'BRIDGE',
        'SHIPYARD',
        'REPAIR_UPGRADE',
        'REFINERY',
        'OBSERVATORY',
        'POWER_CORE',
        'STORAGE',
      ],
    });

    const hydrated = hydrateSaveData(save);
    expect(resolveStationPrimaryColor(hydrated.state)).toBe('#C084FC');
    expect(resolveStationDeckColor(hydrated.state, 'REFINERY')).toBe('#FB7185');
    expect(resolveStationDeckColor(hydrated.state, 'OBSERVATORY')).toBe('#2DD4BF');

    const reset = resetStationColors(hydrated.state);
    expect(resolveStationPrimaryColor(reset)).toBe('#38BDF8');
    expect(reset.stationColors.deckColors).toEqual({});
  });

  it('recruits frontier specialists, applies dream-deck bonuses to modifiers, and persists crew roster', () => {
    let state = makeDockedUniverse();
    expect(isStationDeckUnlocked(state, 'CREW_QUARTERS')).toBe(false);

    // Unlock Crew Quarters Mk II + Refinery Mk I
    state = {
      ...state,
      credits: 3000,
      stationDecks: {
        ...state.stationDecks,
        CREW_QUARTERS: 2,
        REFINERY: 1,
      },
    };

    const modsBefore = getStationModifiers(state);
    expect(modsBefore.crewQuartersUnlocked).toBe(true);
    expect(modsBefore.crewBerthCapacity).toBe(5);
    expect(modsBefore.crewDreamMatchMultiplier).toBe(1.25);

    const applicant = state.crewRoster.applicants.find(
      (a) => a.dreamDeck === 'REFINERY',
    )!;
    expect(applicant).toBeDefined();

    const hired = hireCrewSpecialist(state, applicant.id);
    expect(hired.hired).toBe(true);
    expect(hired.specialist?.assignedDeck).toBe('REFINERY'); // Auto-assigned to unlocked dream deck
    expect(hired.nextState.credits).toBe(3000 - applicant.hireCostCredits);

    // Dream-deck match boosts Refinery speed and yield chance
    const modsAfter = getStationModifiers(hired.nextState);
    expect(modsAfter.refinerySpeedMultiplier).toBeGreaterThan(
      modsBefore.refinerySpeedMultiplier,
    );
    expect(modsAfter.refineryBonusOutputChance).toBeGreaterThan(0);

    // Reassign to Bridge and verify payout multiplier increases
    const reassigned = assignCrewSpecialist(
      hired.nextState,
      applicant.id,
      'BRIDGE',
    );
    expect(getStationModifiers(reassigned).contractPayoutMultiplier).toBeGreaterThan(
      modsBefore.contractPayoutMultiplier,
    );

    // Refresh applicants costs Credits and cycles the board
    const refreshed = refreshCrewApplicants(reassigned);
    expect(refreshed.refreshed).toBe(true);
    expect(refreshed.nextState.crewRoster.applicantBoardRevision).toBe(1);

    // Dismissing frees the berth
    const dismissed = dismissCrewSpecialist(refreshed.nextState, applicant.id);
    expect(dismissed.crewRoster.recruits).toHaveLength(0);
  });
});
