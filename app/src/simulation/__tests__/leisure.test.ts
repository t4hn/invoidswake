import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  undockShip,
  updateSimulation,
} from '../engine';
import {
  buyLotteryTicket,
  createInitialLeisureState,
  DEFAULT_VOID_RACER_ROSTER,
  drawLotteryWinningSymbols,
  getLeisureStationPosition,
  getOrderedVoidRaceRoster,
  LEISURE_STATION_DOCKING_RING_RADIUS,
  LOTTERY_DRAW_INTERVAL_SECONDS,
  LOTTERY_GRAND_DRAW_PAYOUTS,
  LOTTERY_JACKPOT_BASE_POOL,
  LOTTERY_TICKET_COST,
  LOTTERY_TICKET_JACKPOT_CONTRIBUTION,
  MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW,
  playQuickDrawScratch,
  QUICK_DRAW_COST,
  QUICK_DRAW_PAYOUTS,
  recalculateVoidRaceOdds,
  recordLeisureStationDiscovery,
  resolveActiveSectorLeisureStation,
  runVoidRace,
  sampleCircuitPoint,
  sampleRacerAtTime,
  sanitizeLeisureState,
  SLOTS_JACKPOT_BASE_POOL,
  spinLeisureSlots,
  tickLotteryDraws,
  VOID_RACE_LAPS,
  VOID_RACE_SECOND_PLACE_RETURN_RATE,
} from '../leisure';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  migrateSaveData,
  serializeSaveData,
} from '../storage';
import {
  generateSector,
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from '../worldGen';
import type { SectorData, UniverseState } from '../../types/universe';

function findLeisureSector(seed: string): SectorData {
  for (let q = -25; q <= 25; q++) {
    for (let r = -25; r <= 25; r++) {
      if (q === START_GRID_X && r === START_GRID_Y) continue;
      const sec = generateSector(seed, q, r);
      if (sec.leisureStation) {
        return sec;
      }
    }
  }
  throw new Error('Expected to find at least one deterministic Leisure Station');
}

describe('Leisure NPC Stations (Pass 1 Foundation)', () => {
  it('deterministically spawns uncommon Leisure Stations (~2–4% of star systems) weighted toward trade corridors', () => {
    const seed = 'LEISURE-SPAWN-TEST-SEED';
    let starSystems = 0;
    let leisureSpawns = 0;
    let clusterSystems = 0;
    let clusterSpawns = 0;
    let voidSystems = 0;
    let voidSpawns = 0;

    for (let q = -22; q <= 22; q++) {
      for (let r = -22; r <= 22; r++) {
        const sec = generateSector(seed, q, r);
        if (q === START_GRID_X && r === START_GRID_Y) {
          expect(sec.leisureStation).toBeNull();
          continue;
        }
        if (sec.kind === 'DEEP_SPACE') {
          expect(sec.leisureStation).toBeNull();
          continue;
        }
        starSystems += 1;
        if (sec.regionKind === 'STAR_CLUSTER') clusterSystems += 1;
        if (sec.regionKind === 'GALACTIC_VOID') voidSystems += 1;

        if (sec.leisureStation) {
          leisureSpawns += 1;
          if (sec.regionKind === 'STAR_CLUSTER') clusterSpawns += 1;
          if (sec.regionKind === 'GALACTIC_VOID') voidSpawns += 1;
          expect(sec.leisureStation.dockingRingRadius).toBe(
            LEISURE_STATION_DOCKING_RING_RADIUS,
          );
          expect(sec.leisureStation.q).toBe(q);
          expect(sec.leisureStation.r).toBe(r);
          expect(sec.leisureStation.sectorKey).toBe(sectorKey(q, r));
        }
      }
    }

    const overallRate = leisureSpawns / Math.max(1, starSystems);
    expect(overallRate).toBeGreaterThanOrEqual(0.015);
    expect(overallRate).toBeLessThanOrEqual(0.055);

    if (clusterSystems > 20 && voidSystems > 20) {
      const clusterRate = clusterSpawns / clusterSystems;
      const voidRate = voidSpawns / voidSystems;
      expect(clusterRate).toBeGreaterThan(voidRate);
    }

    // Determinism check: re-generating the same sector yields identical station data
    const sample = findLeisureSector(seed);
    const regenerated = generateSector(seed, sample.gridX, sample.gridY);
    expect(regenerated.leisureStation).toEqual(sample.leisureStation);
  });

  it('never collides with Home Outpost or rival NPC faction capitals', () => {
    const base = createUniverseState('LEISURE-COLLISION-TEST');
    const leisureSec = findLeisureSector(base.globalSeed);
    expect(leisureSec.leisureStation).not.toBeNull();

    // Unblocked when no homeBase or NPC capital occupies the sector
    expect(
      resolveActiveSectorLeisureStation(leisureSec, null, []),
    ).toEqual(leisureSec.leisureStation);

    // Blocked if player Home Base is relocated here
    expect(
      resolveActiveSectorLeisureStation(
        leisureSec,
        {
          q: leisureSec.gridX,
          r: leisureSec.gridY,
          planetIndex: 0,
          stationName: 'Player Capital',
        },
        [],
      ),
    ).toBeNull();

    // Blocked if an NPC faction capital occupies this sector
    const mockFaction = {
      ...(base.npcFactions[0] ?? ({} as UniverseState['npcFactions'][number])),
      capitalQ: leisureSec.gridX,
      capitalR: leisureSec.gridY,
    };
    expect(
      resolveActiveSectorLeisureStation(leisureSec, null, [mockFaction]),
    ).toBeNull();
  });

  it('captures docking inside < 220 u with Cruise off, records visit, and undocks cleanly', () => {
    const base = createUniverseState('LEISURE-DOCK-TEST');
    const leisureSec = findLeisureSector(base.globalSeed);
    const station = leisureSec.leisureStation!;
    const pos = getLeisureStationPosition(station, leisureSec, base.worldTime);

    const idleInput = {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: false,
    };

    const approachingState: UniverseState = {
      ...base,
      currentGridX: leisureSec.gridX,
      currentGridY: leisureSec.gridY,
      sectors: {
        ...base.sectors,
        [leisureSec.key]: leisureSec,
      },
      npcFactions: [],
      ship: {
        ...base.ship,
        x: pos.x + 110,
        y: pos.y,
        vx: 0,
        vy: 0,
        speed: 0,
        cruiseActive: false,
        cruiseToggled: false,
        isDocked: false,
        dockedStationName: null,
        dockedStationKind: null,
        dockingCooldown: 0,
      },
    };

    // With Cruise ON, must NOT dock
    const cruisePass = updateSimulation(
      {
        ...approachingState,
        ship: {
          ...approachingState.ship,
          cruiseActive: true,
          cruiseToggled: true,
        },
      },
      0.05,
      idleInput,
    );
    expect(cruisePass.ship.isDocked).toBe(false);

    // With Cruise OFF and inside 220 u, MUST dock at LEISURE_STATION
    const docked = updateSimulation(approachingState, 0.05, idleInput);
    expect(docked.ship.isDocked).toBe(true);
    expect(docked.ship.dockedStationKind).toBe('LEISURE_STATION');
    expect(docked.ship.dockedStationName).toBe(station.name);
    expect(docked.lastDockingEvent?.docked).toBe(true);
    expect(docked.lastDockingEvent?.stationKind).toBe('LEISURE_STATION');
    expect(
      docked.leisureState?.discoveredStations[leisureSec.key]?.visitCount,
    ).toBe(1);

    // Undock via undockShip releases cleanly
    const released = undockShip(docked);
    expect(released.ship.isDocked).toBe(false);
    expect(released.ship.dockedStationKind).toBeNull();
    expect(released.ship.dockedStationName).toBeNull();
    expect(released.lastDockingEvent?.docked).toBe(false);
    expect(released.lastDockingEvent?.stationKind).toBe('LEISURE_STATION');
  });

  it('persists Leisure state across save v18 round-trip and migrates v17 saves cleanly', () => {
    const base = createUniverseState('LEISURE-SAVE-TEST');
    const leisureSec = findLeisureSector(base.globalSeed);
    const station = leisureSec.leisureStation!;
    const pos = getLeisureStationPosition(station, leisureSec, 120);

    let leisureState = recordLeisureStationDiscovery(
      createInitialLeisureState(),
      station,
      120,
      true,
    );
    leisureState = {
      ...leisureState,
      lotteryTickets: [
        {
          id: 'ticket-1',
          stationId: station.id,
          sectorKey: leisureSec.key,
          numbers: [7, 14, 21, 35],
          purchasedAtWorldTime: 125,
          drawNumber: 3,
          resolved: false,
          payoutCredits: 0,
        },
      ],
      voidRaceRacerStats: {
        'racer-nova': {
          racerId: 'racer-nova',
          name: 'Nova Drift',
          wins: 4,
          races: 10,
          bestLapSeconds: 18.42,
          currentOdds: 2.4,
        },
      },
      totalCreditsWagered: 500,
      totalCreditsWon: 750,
    };

    const stateToSave: UniverseState = {
      ...base,
      worldTime: 120,
      currentGridX: leisureSec.gridX,
      currentGridY: leisureSec.gridY,
      sectors: {
        ...base.sectors,
        [leisureSec.key]: leisureSec,
      },
      npcFactions: [],
      leisureState,
      ship: {
        ...base.ship,
        x: pos.x + 90,
        y: pos.y,
        isDocked: true,
        dockedStationName: station.name,
        dockedStationKind: 'LEISURE_STATION',
      },
    };

    const serialized = serializeSaveData(stateToSave, DEFAULT_SAVED_OPTIONS);
    expect(serialized.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(serialized.leisureState?.lotteryTickets).toHaveLength(1);
    expect(
      serialized.leisureState?.voidRaceRacerStats['racer-nova']?.wins,
    ).toBe(4);

    const hydrated = hydrateSaveData(serialized);
    expect(hydrated.state.ship.isDocked).toBe(true);
    expect(hydrated.state.ship.dockedStationKind).toBe('LEISURE_STATION');
    expect(hydrated.state.ship.dockedStationName).toBe(station.name);
    expect(
      hydrated.state.leisureState?.discoveredStations[leisureSec.key]?.visitCount,
    ).toBe(1);
    expect(hydrated.state.leisureState?.lotteryTickets[0]?.numbers).toEqual([
      7, 14, 21, 35,
    ]);
    expect(
      hydrated.state.leisureState?.voidRaceRacerStats['racer-nova']?.bestLapSeconds,
    ).toBe(18.42);

    // Backwards-compatible v17 save migration (no leisureState property)
    const legacyV17 = {
      ...serialized,
      saveVersion: 17,
    };
    delete (legacyV17 as Record<string, unknown>).leisureState;
    const migrated = migrateSaveData(legacyV17);
    expect(migrated).not.toBeNull();
    expect(migrated?.saveVersion).toBe(CURRENT_SAVE_VERSION);
    const hydratedLegacy = hydrateSaveData(migrated!);
    expect(hydratedLegacy.state.leisureState).toEqual(
      sanitizeLeisureState(undefined),
    );
  });
});

describe('Leisure NPC Stations (Pass 2: Slots Floor & Lottery Floor)', () => {
  it('validates Slots bets/credits, pays tiered 2x/3x wins, and grows/resets Progressive Grand Jackpot', () => {
    const base = {
      ...createUniverseState('LEISURE-SLOTS-TEST'),
      credits: 150,
    };

    // Invalid bet tier rejected cleanly
    const invalidBet = spinLeisureSlots(base, 'leisure-1,1', 42);
    expect(invalidBet.ok).toBe(false);
    expect(invalidBet.reason).toBe('INVALID_BET');
    expect(invalidBet.state.credits).toBe(150);

    // Insufficient credits rejected cleanly
    const tooPoor = spinLeisureSlots(base, 'leisure-1,1', 250);
    expect(tooPoor.ok).toBe(false);
    expect(tooPoor.reason).toBe('INSUFFICIENT_CREDITS');
    expect(tooPoor.state.credits).toBe(150);

    // Deterministic non-forced spin reproduces identical reels
    const detA = spinLeisureSlots(base, 'leisure-1,1', 25);
    const detB = spinLeisureSlots(base, 'leisure-1,1', 25);
    expect(detA.ok).toBe(true);
    expect(detA.outcome?.reels).toEqual(detB.outcome?.reels);

    // 2-of-a-kind pair win (2x SUPERNOVA_7 = 2.5x bet -> 250 Cr on 100 Cr bet)
    const pairSpin = spinLeisureSlots(base, 'leisure-1,1', 100, [
      'SUPERNOVA_7',
      'CREDIT_CHIP',
      'SUPERNOVA_7',
    ]);
    expect(pairSpin.ok).toBe(true);
    expect(pairSpin.outcome?.winTier).toBe('PAIR');
    expect(pairSpin.outcome?.payoutCredits).toBe(250);
    expect(pairSpin.outcome?.matchingReelIndices).toEqual([0, 2]);
    expect(pairSpin.state.credits).toBe(150 - 100 + 250);
    expect(pairSpin.state.leisureState?.slotsJackpotPool).toBe(
      SLOTS_JACKPOT_BASE_POOL + 8,
    );
    expect(pairSpin.state.leisureState?.totalCreditsWagered).toBe(100);
    expect(pairSpin.state.leisureState?.totalCreditsWon).toBe(250);

    // 3-of-a-kind triple win (3x HYPERION_BAR = 12x bet -> 300 Cr on 25 Cr bet)
    const tripleSpin = spinLeisureSlots(pairSpin.state, 'leisure-1,1', 25, [
      'HYPERION_BAR',
      'HYPERION_BAR',
      'HYPERION_BAR',
    ]);
    expect(tripleSpin.ok).toBe(true);
    expect(tripleSpin.outcome?.winTier).toBe('TRIPLE');
    expect(tripleSpin.outcome?.payoutCredits).toBe(300);
    expect(tripleSpin.state.leisureState?.slotsJackpotPool).toBe(
      SLOTS_JACKPOT_BASE_POOL + 8 + 2,
    );

    // 3x VOID_CROWN hits Progressive Grand Jackpot and resets pool back to base
    const preJackpotPool = tripleSpin.state.leisureState!.slotsJackpotPool!;
    const jackpotSpin = spinLeisureSlots(tripleSpin.state, 'leisure-1,1', 25, [
      'VOID_CROWN',
      'VOID_CROWN',
      'VOID_CROWN',
    ]);
    expect(jackpotSpin.ok).toBe(true);
    expect(jackpotSpin.outcome?.winTier).toBe('JACKPOT');
    expect(jackpotSpin.outcome?.hitJackpot).toBe(true);
    expect(jackpotSpin.outcome?.payoutCredits).toBe(preJackpotPool + 2);
    expect(jackpotSpin.state.leisureState?.slotsJackpotPool).toBe(
      SLOTS_JACKPOT_BASE_POOL,
    );
    expect(jackpotSpin.state.credits).toBe(
      tripleSpin.state.credits - 25 + (preJackpotPool + 2),
    );
  });

  it('enforces Lottery ticket purchase limits, Instant Quick-Draw payouts, and 300s worldTime Grand Draw resolution', () => {
    let state: UniverseState = {
      ...createUniverseState('LEISURE-LOTTERY-TEST'),
      worldTime: 45,
      credits: 2000,
    };

    // Instant Quick-Draw Scratch: 3/4 exact match pays 450 Cr on 25 Cr cost
    const scratch = playQuickDrawScratch(
      state,
      'leisure-2,3',
      ['VOID_CROWN', 'SUPERNOVA_7', 'AETHER_CRYSTAL', 'CREDIT_CHIP'],
      ['VOID_CROWN', 'SUPERNOVA_7', 'AETHER_CRYSTAL', 'NEBULA_CHERRY'],
    );
    expect(scratch.ok).toBe(true);
    expect(scratch.outcome?.matchedCount).toBe(3);
    expect(scratch.outcome?.matchedIndices).toEqual([0, 1, 2]);
    expect(scratch.outcome?.payoutCredits).toBe(QUICK_DRAW_PAYOUTS.MATCH_3);
    expect(scratch.state.credits).toBe(
      2000 - QUICK_DRAW_COST + QUICK_DRAW_PAYOUTS.MATCH_3,
    );
    state = scratch.state;

    // Purchase 10 Grand Draw tickets (capped at 10 per draw)
    const winningDraw1 = drawLotteryWinningSymbols(state.globalSeed, 1);
    // Ticket #1 matches all 4 (Grand Jackpot)
    const buy1 = buyLotteryTicket(state, 'leisure-2,3', '2,3', winningDraw1);
    expect(buy1.ok).toBe(true);
    state = buy1.state;

    // Ticket #2 matches exactly 3/4
    const match3Seq: [
      typeof winningDraw1[0],
      typeof winningDraw1[1],
      typeof winningDraw1[2],
      typeof winningDraw1[3],
    ] = [
      winningDraw1[0],
      winningDraw1[1],
      winningDraw1[2],
      winningDraw1[3] === 'VOID_CROWN' ? 'CREDIT_CHIP' : 'VOID_CROWN',
    ];
    const buy2 = buyLotteryTicket(state, 'leisure-2,3', '2,3', match3Seq);
    expect(buy2.ok).toBe(true);
    state = buy2.state;

    // Fill remaining 8 slots up to 10
    const missSeq: typeof winningDraw1 = [
      winningDraw1[0] === 'CREDIT_CHIP' ? 'VOID_CROWN' : 'CREDIT_CHIP',
      winningDraw1[1] === 'CREDIT_CHIP' ? 'VOID_CROWN' : 'CREDIT_CHIP',
      winningDraw1[2] === 'CREDIT_CHIP' ? 'VOID_CROWN' : 'CREDIT_CHIP',
      winningDraw1[3] === 'CREDIT_CHIP' ? 'VOID_CROWN' : 'CREDIT_CHIP',
    ];
    for (let i = 0; i < MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW - 2; i++) {
      const res = buyLotteryTicket(state, 'leisure-2,3', '2,3', missSeq);
      expect(res.ok).toBe(true);
      state = res.state;
    }

    // 11th ticket for the same draw is blocked
    const buy11 = buyLotteryTicket(state, 'leisure-2,3', '2,3', missSeq);
    expect(buy11.ok).toBe(false);
    expect(buy11.reason).toBe('MAX_TICKETS_REACHED');

    const expectedPoolBeforeDraw =
      LOTTERY_JACKPOT_BASE_POOL +
      MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW * LOTTERY_TICKET_JACKPOT_CONTRIBUTION;
    expect(state.leisureState?.lotteryJackpotPool).toBe(expectedPoolBeforeDraw);

    // Advance worldTime across the 300s boundary via simulation tick
    const creditsBeforeDraw = state.credits;
    const drawTick = tickLotteryDraws({
      globalSeed: state.globalSeed,
      leisureState: state.leisureState!,
      worldTime: LOTTERY_DRAW_INTERVAL_SECONDS + 1,
      eventCounter: state.eventCounter,
      lastLotteryDrawEvent: null,
    });

    const expectedTotalPayout =
      expectedPoolBeforeDraw + LOTTERY_GRAND_DRAW_PAYOUTS.MATCH_3;
    expect(drawTick.creditsEarned).toBe(expectedTotalPayout);
    expect(drawTick.lastLotteryDrawEvent?.drawNumber).toBe(1);
    expect(drawTick.lastLotteryDrawEvent?.hitGrandJackpot).toBe(true);
    expect(drawTick.lastLotteryDrawEvent?.winningTicketsCount).toBe(2);
    expect(drawTick.leisureState.lotteryJackpotPool).toBe(
      LOTTERY_JACKPOT_BASE_POOL,
    );
    expect(drawTick.leisureState.recentLotteryDraws?.[0]?.totalPayoutCredits).toBe(
      expectedTotalPayout,
    );

    // Verify full Pass 2 LeisureState persists cleanly through serialize -> hydrate
    const postDrawState: UniverseState = {
      ...state,
      worldTime: LOTTERY_DRAW_INTERVAL_SECONDS + 1,
      credits: creditsBeforeDraw + drawTick.creditsEarned,
      leisureState: drawTick.leisureState,
      eventCounter: drawTick.eventCounter,
      lastLotteryDrawEvent: drawTick.lastLotteryDrawEvent,
    };

    // Also verify updateSimulation resolves a draw automatically while flying
    const flyingWithTicket = buyLotteryTicket(
      {
        ...createUniverseState('LEISURE-FLIGHT-DRAW'),
        worldTime: LOTTERY_DRAW_INTERVAL_SECONDS - 0.02,
        credits: 500,
      },
      'leisure-1,2',
      '1,2',
      drawLotteryWinningSymbols('LEISURE-FLIGHT-DRAW', 1),
    );
    expect(flyingWithTicket.ok).toBe(true);
    const afterFlightStep = updateSimulation(flyingWithTicket.state, 0.05, {
      moveX: 0,
      moveY: 0,
      shiftBoostHeld: false,
      cruiseToggleJustPressed: false,
      miningBeamHeld: false,
      weaponFireHeld: false,
    });
    expect(afterFlightStep.lastLotteryDrawEvent?.drawNumber).toBe(1);
    expect(afterFlightStep.lastLotteryDrawEvent?.hitGrandJackpot).toBe(true);
    expect(afterFlightStep.credits).toBe(
      500 - LOTTERY_TICKET_COST + LOTTERY_JACKPOT_BASE_POOL + LOTTERY_TICKET_JACKPOT_CONTRIBUTION,
    );

    const saved = serializeSaveData(postDrawState, DEFAULT_SAVED_OPTIONS);
    const restored = hydrateSaveData(saved);
    expect(restored.state.leisureState?.lastResolvedDrawNumber).toBe(1);
    expect(restored.state.leisureState?.recentLotteryDraws).toHaveLength(1);
    expect(
      restored.state.leisureState?.recentLotteryDraws?.[0]?.winningSymbols,
    ).toEqual(winningDraw1);
    expect(
      restored.state.leisureState?.lotteryTickets.find((t) => t.matchedCount === 4)
        ?.payoutCredits,
    ).toBe(expectedPoolBeforeDraw);
  });
});

describe('Leisure NPC Stations (Pass 3: Void Race Deck)', () => {
  it('calculates dynamic odds from intrinsic stats and persistent career win records', () => {
    const freshRoster = getOrderedVoidRaceRoster(createInitialLeisureState());
    expect(freshRoster).toHaveLength(4);
    for (const r of freshRoster) {
      expect(r.currentOdds).toBeGreaterThanOrEqual(1.7);
      expect(r.currentOdds).toBeLessThanOrEqual(6.8);
      expect(r.racesRun).toBe(0);
      expect(r.wins).toBe(0);
    }

    // Give racer-spectre a dominant winning streak -> its odds must shorten (drop) relative to fresh
    const freshSpectreOdds = freshRoster.find(
      (r) => r.racerId === 'racer-spectre',
    )!.currentOdds;
    const boostedMap = recalculateVoidRaceOdds({
      'racer-spectre': {
        racerId: 'racer-spectre',
        name: 'Nyx Interceptor',
        wins: 12,
        races: 14,
        racesRun: 14,
        podiums: 13,
        bestLapSeconds: 8.6,
        currentOdds: freshSpectreOdds,
      },
      'racer-titan': {
        racerId: 'racer-titan',
        name: 'Valkyrie GT',
        wins: 0,
        races: 14,
        racesRun: 14,
        podiums: 1,
        bestLapSeconds: 9.8,
        currentOdds: 3.0,
      },
    });
    expect(boostedMap['racer-spectre'].currentOdds).toBeLessThan(
      freshSpectreOdds,
    );
    expect(boostedMap['racer-titan'].currentOdds).toBeGreaterThan(
      boostedMap['racer-spectre'].currentOdds,
    );
  });

  it('validates Void Race bets, simulates 3-lap telemetry, updates career stats, pays out, and persists across saves', () => {
    const base = {
      ...createUniverseState('LEISURE-VOIDRACE-TEST'),
      credits: 1000,
    };
    const leisureSec = findLeisureSector(base.globalSeed);
    const station = leisureSec.leisureStation!;

    // Reject invalid bet tier, invalid racer, and insufficient credits
    expect(runVoidRace(base, station, 'racer-viper', 77, leisureSec).reason).toBe(
      'INVALID_BET',
    );
    expect(runVoidRace(base, station, 'racer-unknown', 100, leisureSec).reason).toBe(
      'INVALID_RACER',
    );
    expect(
      runVoidRace({ ...base, credits: 10 }, station, 'racer-viper', 25, leisureSec)
        .reason,
    ).toBe('INSUFFICIENT_CREDITS');

    // Run deterministic race #1
    const run1a = runVoidRace(base, station, 'racer-viper', 100, leisureSec);
    const run1b = runVoidRace(base, station, 'racer-viper', 100, leisureSec);
    expect(run1a.ok).toBe(true);
    expect(run1a.result).toBeDefined();
    expect(run1a.result!.standings.map((s) => s.racerId)).toEqual(
      run1b.result!.standings.map((s) => s.racerId),
    );

    const race1 = run1a.result!;
    expect(race1.totalLaps).toBe(VOID_RACE_LAPS);
    expect(race1.totalDurationSeconds).toBeGreaterThan(20);
    expect(race1.totalDurationSeconds).toBeLessThan(40);
    expect(race1.trackNodes).toHaveLength(8);
    expect(race1.commentary.length).toBeGreaterThanOrEqual(4);

    // Verify spline sampler & racer timeline monotonicity
    const midSample = sampleCircuitPoint(race1.trackNodes, 0.37, 0.02);
    expect(Number.isFinite(midSample.x)).toBe(true);
    expect(Number.isFinite(midSample.y)).toBe(true);
    expect(Number.isFinite(midSample.angle)).toBe(true);
    for (const r of race1.racers) {
      expect(r.timeline[0].lapProgress).toBe(0);
      expect(r.timeline[r.timeline.length - 1].lapProgress).toBe(VOID_RACE_LAPS);
      const midRacer = sampleRacerAtTime(r, race1.totalDurationSeconds * 0.5);
      expect(midRacer.lapProgress).toBeGreaterThan(0);
      expect(midRacer.lapProgress).toBeLessThanOrEqual(VOID_RACE_LAPS);
    }

    // Verify payout math matches placement
    const expectedPayout =
      race1.wageredPlacement === 1
        ? Math.round(100 * race1.oddsAtBet)
        : race1.wageredPlacement === 2
          ? Math.round(100 * VOID_RACE_SECOND_PLACE_RETURN_RATE)
          : 0;
    expect(race1.payoutCredits).toBe(expectedPayout);
    expect(run1a.state.credits).toBe(1000 - 100 + expectedPayout);

    // Verify all 4 racers incremented racesRun, winner got +1 win, top 2 got +1 podium
    const statsAfter1 = run1a.state.leisureState!.voidRaceRacerStats;
    for (const bp of DEFAULT_VOID_RACER_ROSTER) {
      expect(statsAfter1[bp.racerId].racesRun).toBe(1);
      expect(statsAfter1[bp.racerId].races).toBe(1);
      expect(statsAfter1[bp.racerId].bestLapSeconds).toBeGreaterThan(0);
    }
    const winnerId = race1.standings[0].racerId;
    const secondId = race1.standings[1].racerId;
    expect(statsAfter1[winnerId].wins).toBe(1);
    expect(statsAfter1[winnerId].podiums).toBe(1);
    expect(statsAfter1[secondId].wins).toBe(0);
    expect(statsAfter1[secondId].podiums).toBe(1);

    // Run race #2 betting on the previous winner and verify cumulative career stats
    const run2 = runVoidRace(run1a.state, station, winnerId, 250, leisureSec);
    expect(run2.ok).toBe(true);
    expect(run2.state.leisureState?.voidRaceCount).toBe(2);
    expect(
      run2.state.leisureState?.voidRaceRacerStats[winnerId].racesRun,
    ).toBe(2);

    // Verify persistent Void Race career stats survive serialize -> hydrate cleanly
    const saved = serializeSaveData(run2.state, DEFAULT_SAVED_OPTIONS);
    expect(saved.leisureState?.voidRaceCount).toBe(2);
    const restored = hydrateSaveData(saved);
    const restoredStats = restored.state.leisureState!.voidRaceRacerStats;
    expect(restored.state.leisureState?.voidRaceCount).toBe(2);
    for (const bp of DEFAULT_VOID_RACER_ROSTER) {
      expect(restoredStats[bp.racerId].racesRun).toBe(2);
      expect(restoredStats[bp.racerId].wins).toBe(
        run2.state.leisureState!.voidRaceRacerStats[bp.racerId].wins,
      );
      expect(restoredStats[bp.racerId].podiums).toBe(
        run2.state.leisureState!.voidRaceRacerStats[bp.racerId].podiums,
      );
      expect(restoredStats[bp.racerId].hullId).toBe(bp.hullId);
    }
  });
});
