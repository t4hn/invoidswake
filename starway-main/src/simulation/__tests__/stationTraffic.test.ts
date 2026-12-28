import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  getCurrentSector,
  updateSimulation,
} from '../engine';
import {
  CIVILIAN_TRAFFIC_LIVERIES,
  createEmptyStationTrafficState,
  getStationTrafficConfigForBayLevel,
  STATION_TRAFFIC_HOLD_MAX_SECONDS,
  STATION_TRAFFIC_HOLD_MIN_SECONDS,
  STATION_TRAFFIC_TIER_1_HULLS,
  STATION_TRAFFIC_TIER_2_HULLS,
  STATION_TRAFFIC_TIER_3_HULLS,
  tickStationTraffic,
} from '../stationTraffic';
import {
  DEFAULT_SAVED_OPTIONS,
  hydrateSaveData,
  serializeSaveData,
} from '../storage';
import {
  getResolvedOutpostPosition,
  resolveActiveSectorOutpost,
} from '../territory';
import type {
  SimulationInput,
  StationVisitorPhase,
  UniverseState,
} from '../../types/universe';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
  weaponFireHeld: false,
};

describe('Ambient Civilian Station Traffic', () => {
  it('does not spawn visitors when Repair & Upgrade Bay is below Level 2 or sector has no player station', () => {
    let state = createUniverseState('TRAFFIC-GATE-01');
    expect(state.stationDecks.REPAIR_UPGRADE).toBe(1);

    // Run simulated time in home sector with Repair Bay Lv 1
    for (let i = 0; i < 240; i++) {
      state = updateSimulation(state, 0.05, IDLE_INPUT);
    }
    expect(state.stationTraffic?.visitors.length ?? 0).toBe(0);

    // Upgrade Repair Bay to Lv 3, but remove homeBase so current sector has no player station
    let noStationState: UniverseState = {
      ...state,
      homeBase: null,
      claimedTerritories: {},
      stationDecks: {
        ...state.stationDecks,
        REPAIR_UPGRADE: 3 as const,
      },
    };
    for (let i = 0; i < 240; i++) {
      noStationState = updateSimulation(noStationState, 0.05, IDLE_INPUT);
    }
    expect(noStationState.stationTraffic?.visitors.length ?? 0).toBe(0);
  });

  it('spawns only Tier 1 civilian visitors at Bay Level 2 and scales cap + Tier 2/3 hulls at Bay Level 3', () => {
    const base = createUniverseState('TRAFFIC-TIERS-02');
    const sector = getCurrentSector(base);
    const outpost = resolveActiveSectorOutpost(
      sector,
      base.homeBase,
      base.claimedTerritories,
    );
    expect(outpost).not.toBeNull();

    const lv2Config = getStationTrafficConfigForBayLevel(2);
    const lv3Config = getStationTrafficConfigForBayLevel(3);
    expect(lv2Config.enabled).toBe(true);
    expect(lv2Config.allowHigherTiers).toBe(false);
    expect(lv3Config.maxVisitors).toBeGreaterThan(lv2Config.maxVisitors);
    expect(lv3Config.minSpawnInterval).toBeLessThan(lv2Config.minSpawnInterval);
    expect(lv3Config.allowHigherTiers).toBe(true);

    // Bay Level 2: sample many spawns by clearing holding ships so we observe diverse rolls
    const lv2Decks = { ...base.stationDecks, REPAIR_UPGRADE: 2 as const };
    let lv2Traffic = createEmptyStationTrafficState();
    const lv2Hulls = new Set<string>();
    const lv2Liveries = new Set<string>();
    const lv2Callsigns = new Set<string>();
    let worldTime = base.worldTime;

    for (let i = 0; i < 360; i++) {
      worldTime += 1.0;
      lv2Traffic = tickStationTraffic({
        traffic: lv2Traffic,
        didWarp: false,
        sectorKey: sector.key,
        globalSeed: base.globalSeed,
        stationDecks: lv2Decks,
        resolvedOutpost: outpost,
        worldTime,
        dt: 1.0,
      });
      expect(lv2Traffic.visitors.length).toBeLessThanOrEqual(lv2Config.maxVisitors);
      for (const v of lv2Traffic.visitors) {
        lv2Hulls.add(v.hullType);
        lv2Liveries.add(v.liveryId);
        lv2Callsigns.add(v.callsign);
        expect(STATION_TRAFFIC_TIER_1_HULLS).toContain(v.hullType);
        expect(CIVILIAN_TRAFFIC_LIVERIES).toContain(v.liveryId);
        expect(v.callsign).toMatch(/^[A-Z]{2,3} [A-Z]+-\d{2}$/);
      }
      // Periodically free slots so we sample multiple spawns
      if (lv2Traffic.visitors.length >= lv2Config.maxVisitors && i % 40 === 0) {
        lv2Traffic = { ...lv2Traffic, visitors: [] };
      }
    }
    expect(lv2Hulls.size).toBeGreaterThanOrEqual(2);
    expect(lv2Liveries.size).toBeGreaterThanOrEqual(2);
    expect(lv2Callsigns.size).toBeGreaterThanOrEqual(4);

    // Bay Level 3: should reach higher cap and include Tier 2+ hulls alongside Tier 1
    const lv3Decks = { ...base.stationDecks, REPAIR_UPGRADE: 3 as const };
    let lv3Traffic = createEmptyStationTrafficState();
    const lv3Hulls = new Set<string>();
    let peakCount = 0;
    const higherTierPool = new Set([
      ...STATION_TRAFFIC_TIER_2_HULLS,
      ...STATION_TRAFFIC_TIER_3_HULLS,
    ]);

    for (let i = 0; i < 480; i++) {
      worldTime += 1.0;
      lv3Traffic = tickStationTraffic({
        traffic: lv3Traffic,
        didWarp: false,
        sectorKey: sector.key,
        globalSeed: base.globalSeed,
        stationDecks: lv3Decks,
        resolvedOutpost: outpost,
        worldTime,
        dt: 1.0,
      });
      peakCount = Math.max(peakCount, lv3Traffic.visitors.length);
      expect(lv3Traffic.visitors.length).toBeLessThanOrEqual(lv3Config.maxVisitors);
      for (const v of lv3Traffic.visitors) {
        lv3Hulls.add(v.hullType);
        expect(v.hullType).not.toBe('HEAVY_CRUISER');
      }
      if (lv3Traffic.visitors.length >= lv3Config.maxVisitors && i % 60 === 0) {
        lv3Traffic = { ...lv3Traffic, visitors: lv3Traffic.visitors.slice(2) };
      }
    }

    expect(peakCount).toBeGreaterThan(lv2Config.maxVisitors);
    const hasTier1 = [...lv3Hulls].some((h) =>
      STATION_TRAFFIC_TIER_1_HULLS.includes(h as (typeof STATION_TRAFFIC_TIER_1_HULLS)[number]),
    );
    const hasHigherTier = [...lv3Hulls].some((h) =>
      higherTierPool.has(h as (typeof STATION_TRAFFIC_TIER_2_HULLS)[number]),
    );
    expect(hasTier1).toBe(true);
    expect(hasHigherTier).toBe(true);
  });

  it('executes the full 4-stage arrival, orbital holding, clearance, and outbound cruise choreography', () => {
    const base = createUniverseState('TRAFFIC-CHOREO-03');
    const sector = getCurrentSector(base);
    const outpost = resolveActiveSectorOutpost(
      sector,
      base.homeBase,
      base.claimedTerritories,
    )!;
    const decks = { ...base.stationDecks, REPAIR_UPGRADE: 2 as const };

    let traffic = createEmptyStationTrafficState();
    let worldTime = base.worldTime;
    let trackedId: string | null = null;
    const observedPhases: StationVisitorPhase[] = [];
    let sawInboundCruisePlume = false;
    let sawIdleHoldingNearStation = false;
    let maxHoldingBerthError = 0;
    let sawSlowClearance = false;
    let sawOutboundCruiseBurn = false;
    let despawnedCleanly = false;

    const dt = 0.25;
    for (let step = 0; step < 900; step++) {
      worldTime += dt;
      traffic = tickStationTraffic({
        traffic,
        didWarp: false,
        sectorKey: sector.key,
        globalSeed: base.globalSeed,
        stationDecks: decks,
        resolvedOutpost: outpost,
        worldTime,
        dt,
      });

      if (!trackedId && traffic.visitors.length > 0) {
        trackedId = traffic.visitors[0].id;
      }

      if (trackedId) {
        const v = traffic.visitors.find((item) => item.id === trackedId);
        if (!v) {
          despawnedCleanly = true;
          break;
        }
        if (observedPhases[observedPhases.length - 1] !== v.phase) {
          observedPhases.push(v.phase);
        }

        const stationPos = getResolvedOutpostPosition(outpost, worldTime);
        const speed = Math.hypot(v.vx, v.vy);

        if (v.phase === 'INBOUND_CRUISE' && v.cruiseActive && v.thrustLevel > 0.7 && speed > 700) {
          sawInboundCruisePlume = true;
        }
        if (v.phase === 'HOLDING') {
          expect(v.thrustLevel).toBe(0);
          expect(v.cruiseActive).toBe(false);
          expect(v.holdDuration).toBeGreaterThanOrEqual(STATION_TRAFFIC_HOLD_MIN_SECONDS);
          expect(v.holdDuration).toBeLessThanOrEqual(STATION_TRAFFIC_HOLD_MAX_SECONDS);
          const expectedBerthX = stationPos.x + Math.cos(v.berthAngle) * v.berthRadius;
          const expectedBerthY = stationPos.y + Math.sin(v.berthAngle) * v.berthRadius;
          const berthErr = Math.hypot(v.x - expectedBerthX, v.y - expectedBerthY);
          maxHoldingBerthError = Math.max(maxHoldingBerthError, berthErr);
          sawIdleHoldingNearStation = true;
        }
        if (v.phase === 'DEPARTURE_CLEARANCE') {
          expect(v.cruiseActive).toBe(false);
          if (v.thrustLevel > 0.15 && v.thrustLevel < 0.6) {
            sawSlowClearance = true;
          }
        }
        if (v.phase === 'OUTBOUND_CRUISE' && v.cruiseActive && speed > 800) {
          sawOutboundCruiseBurn = true;
        }
      }
    }

    expect(observedPhases).toEqual([
      'INBOUND_CRUISE',
      'HOLDING',
      'DEPARTURE_CLEARANCE',
      'OUTBOUND_CRUISE',
    ]);
    expect(sawInboundCruisePlume).toBe(true);
    expect(sawIdleHoldingNearStation).toBe(true);
    expect(maxHoldingBerthError).toBeLessThan(8);
    expect(sawSlowClearance).toBe(true);
    expect(sawOutboundCruiseBurn).toBe(true);
    expect(despawnedCleanly).toBe(true);
  });

  it('keeps visitors strictly ephemeral (cleared on sector exit, never persisted in saves) and non-hostile', () => {
    let state = createUniverseState('TRAFFIC-EPHEMERAL-04');
    state = {
      ...state,
      stationDecks: {
        ...state.stationDecks,
        REPAIR_UPGRADE: 3,
      },
    };

    // Step until at least one visitor is active in the home sector (updateSimulation clamps dt to 0.05s)
    for (let i = 0; i < 240 && (state.stationTraffic?.visitors.length ?? 0) === 0; i++) {
      state = updateSimulation(state, 0.05, IDLE_INPUT);
    }
    expect(state.stationTraffic?.visitors.length ?? 0).toBeGreaterThan(0);
    expect(state.hostiles?.length ?? 0).toBe(0);

    // Save & reload must never persist ambient station visitors
    const serialized = serializeSaveData(state, DEFAULT_SAVED_OPTIONS);
    expect('stationTraffic' in serialized).toBe(false);
    const hydrated = hydrateSaveData(serialized);
    expect(hydrated.state.stationTraffic?.visitors.length ?? 0).toBe(0);

    // Sector exit clears visitors immediately
    const sector = getCurrentSector(state);
    const outpost = resolveActiveSectorOutpost(
      sector,
      state.homeBase,
      state.claimedTerritories,
    );
    const afterWarp = tickStationTraffic({
      traffic: state.stationTraffic,
      didWarp: true,
      sectorKey: '99,99',
      globalSeed: state.globalSeed,
      stationDecks: state.stationDecks,
      resolvedOutpost: outpost,
      worldTime: state.worldTime + 1,
      dt: 0.1,
    });
    expect(afterWarp.visitors.length).toBe(0);
  });

  it('cleanly captures into HOLDING with idle thrusters at 60fps (dt = 1/60)', () => {
    const base = createUniverseState('TRAFFIC-60FPS-05');
    const sector = getCurrentSector(base);
    const outpost = resolveActiveSectorOutpost(
      sector,
      base.homeBase,
      base.claimedTerritories,
    )!;
    const decks = { ...base.stationDecks, REPAIR_UPGRADE: 2 as const };

    let traffic = createEmptyStationTrafficState();
    let worldTime = base.worldTime;
    const dt = 1 / 60;
    let reachedHolding = false;

    for (let step = 0; step < 3600; step++) {
      worldTime += dt;
      traffic = tickStationTraffic({
        traffic,
        didWarp: false,
        sectorKey: sector.key,
        globalSeed: base.globalSeed,
        stationDecks: decks,
        resolvedOutpost: outpost,
        worldTime,
        dt,
      });
      const holding = traffic.visitors.find((v) => v.phase === 'HOLDING');
      if (holding) {
        expect(holding.thrustLevel).toBe(0);
        expect(holding.cruiseActive).toBe(false);
        reachedHolding = true;
        break;
      }
    }

    expect(reachedHolding).toBe(true);
  });
});
