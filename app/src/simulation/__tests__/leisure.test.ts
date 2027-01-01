import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  undockShip,
  updateSimulation,
} from '../engine';
import {
  createInitialLeisureState,
  getLeisureStationPosition,
  LEISURE_STATION_DOCKING_RING_RADIUS,
  recordLeisureStationDiscovery,
  resolveActiveSectorLeisureStation,
  sanitizeLeisureState,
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
