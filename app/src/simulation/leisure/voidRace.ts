import type {
  LeisureState,
  LeisureStationData,
  SectorData,
  UniverseState,
  VoidRaceCommentaryItem,
  VoidRaceKeyframe,
  VoidRaceRacerPlayback,
  VoidRaceRacerStats,
  VoidRaceSimulationResult,
  VoidRaceTrackNode,
  VoidRacerHullId,
} from '../../types/universe';
import { hashStringToSeed, SeededRng } from '../prng';
import { createInitialLeisureState } from './leisureState';

export const VOID_RACE_BET_TIERS = [25, 100, 250, 500] as const;
export type VoidRaceBetTier = (typeof VOID_RACE_BET_TIERS)[number];

export const VOID_RACE_LAPS = 3;
export const VOID_RACE_SEGMENTS_PER_LAP = 12;
export const VOID_RACE_SECOND_PLACE_RETURN_RATE = 0.5;

export interface VoidRacerBlueprint {
  racerId: string;
  name: string;
  callsign: string;
  hullId: VoidRacerHullId;
  accentHex: string;
  baseSpeed: number;
  cornering: number;
  boostStability: number;
}

export const DEFAULT_VOID_RACER_ROSTER: readonly VoidRacerBlueprint[] = [
  {
    racerId: 'racer-viper',
    name: 'Astra-9',
    callsign: 'Blue Shift',
    hullId: 'VIPER',
    accentHex: '#22D3EE',
    baseSpeed: 88,
    cornering: 85,
    boostStability: 82,
  },
  {
    racerId: 'racer-solaris',
    name: 'Helios Dart',
    callsign: 'Solar Flare',
    hullId: 'SOLARIS',
    accentHex: '#FBBF24',
    baseSpeed: 94,
    cornering: 74,
    boostStability: 85,
  },
  {
    racerId: 'racer-spectre',
    name: 'Nyx Interceptor',
    callsign: 'Void Runner',
    hullId: 'SPECTRE',
    accentHex: '#F472B6',
    baseSpeed: 81,
    cornering: 95,
    boostStability: 79,
  },
  {
    racerId: 'racer-titan',
    name: 'Valkyrie GT',
    callsign: 'Gold Rush',
    hullId: 'TITAN',
    accentHex: '#34D399',
    baseSpeed: 86,
    cornering: 72,
    boostStability: 94,
  },
];

export const VOID_RACER_BLUEPRINT_BY_ID: Readonly<
  Record<string, VoidRacerBlueprint>
> = Object.fromEntries(
  DEFAULT_VOID_RACER_ROSTER.map((bp) => [bp.racerId, bp]),
);

export function isValidVoidRaceBetTier(amount: number): amount is VoidRaceBetTier {
  return (VOID_RACE_BET_TIERS as readonly number[]).includes(amount);
}

/**
 * Recalculates dynamic decimal win odds across all 4 racers from their intrinsic
 * performance stats blended with persistent career win/podium form.
 */
export function recalculateVoidRaceOdds(
  rosterMap: Record<string, VoidRaceRacerStats>,
): Record<string, VoidRaceRacerStats> {
  const racers = DEFAULT_VOID_RACER_ROSTER.map((bp) => {
    const existing = rosterMap[bp.racerId];
    const racesRun = Math.max(0, existing?.racesRun ?? existing?.races ?? 0);
    const wins = Math.min(racesRun, Math.max(0, existing?.wins ?? 0));
    const podiums = Math.min(
      racesRun,
      Math.max(wins, existing?.podiums ?? wins),
    );
    const baseSpeed = existing?.baseSpeed ?? bp.baseSpeed;
    const cornering = existing?.cornering ?? bp.cornering;
    const boostStability = existing?.boostStability ?? bp.boostStability;

    return {
      racerId: bp.racerId,
      name: existing?.name || bp.name,
      callsign: existing?.callsign || bp.callsign,
      hullId: existing?.hullId ?? bp.hullId,
      accentHex: existing?.accentHex ?? bp.accentHex,
      wins,
      races: racesRun,
      racesRun,
      podiums,
      bestLapSeconds: existing?.bestLapSeconds ?? null,
      baseSpeed,
      cornering,
      boostStability,
      currentOdds: existing?.currentOdds ?? 3.0,
    };
  });

  // Compute composite power weights (intrinsic stat rating + smoothed career form)
  const rawWeights = racers.map((r) => {
    const statScore =
      (r.baseSpeed * 0.4 + r.cornering * 0.35 + r.boostStability * 0.25) / 100;
    const formRate =
      (r.wins + 0.35 * Math.max(0, r.podiums - r.wins) + 1.4) /
      (r.racesRun + 5.6);
    const combined = statScore * 0.62 + formRate * 1.15;
    return Math.pow(Math.max(0.25, combined), 2.35);
  });

  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0) || 1;
  const nextMap: Record<string, VoidRaceRacerStats> = {};

  // Preserve any custom/legacy extra keys if present
  for (const [key, val] of Object.entries(rosterMap)) {
    if (!VOID_RACER_BLUEPRINT_BY_ID[key]) {
      nextMap[key] = { ...val };
    }
  }

  racers.forEach((r, idx) => {
    const winProb = rawWeights[idx] / weightSum;
    const rawOdds = 0.92 / Math.max(0.11, winProb);
    const clampedOdds = Math.max(1.7, Math.min(6.8, rawOdds));
    const roundedOdds = Math.round(clampedOdds * 10) / 10;
    nextMap[r.racerId] = {
      ...r,
      currentOdds: roundedOdds,
    };
  });

  return nextMap;
}

/**
 * Ensures the 4 canonical persistent Void Race contenders are initialized with
 * live odds and returns them in canonical display order.
 */
export function getOrderedVoidRaceRoster(
  leisureState?: LeisureState,
): VoidRaceRacerStats[] {
  const map = recalculateVoidRaceOdds(leisureState?.voidRaceRacerStats ?? {});
  return DEFAULT_VOID_RACER_ROSTER.map((bp) => map[bp.racerId]);
}

/**
 * Deterministically generates a smooth closed 8-node orbital circuit in normalized
 * [-0.85..0.85] space anchored to the station's sector landmarks.
 */
export function buildSystemCircuitNodes(
  globalSeed: string,
  station: LeisureStationData,
  sector?: SectorData,
): VoidRaceTrackNode[] {
  const seed = hashStringToSeed(`${globalSeed}|VOID_CIRCUIT|${station.id}`);
  const rng = new SeededRng(seed);
  const planetNames = (sector?.planets ?? []).map((p) => p.name);
  const nodeCount = 8;
  const nodes: VoidRaceTrackNode[] = [];

  for (let i = 0; i < nodeCount; i++) {
    const baseAngle = (i / nodeCount) * Math.PI * 2 - Math.PI / 2;
    const angleJitter = rng.range(-0.14, 0.14);
    const angle = baseAngle + angleJitter;
    const isChicane = i === 2 || i === 6;
    const rx = isChicane ? rng.range(0.56, 0.72) : rng.range(0.74, 0.88);
    const ry = isChicane ? rng.range(0.46, 0.62) : rng.range(0.64, 0.8);

    let landmarkName: string | undefined;
    if (i === 0) {
      landmarkName = 'Start / Finish Gate';
    } else if (isChicane) {
      landmarkName = i === 2 ? 'Asteroid Chicane Alpha' : 'Debris Slalom Beta';
    } else if (planetNames.length > 0 && (i === 4 || i === 1)) {
      landmarkName = `${planetNames[i % planetNames.length]} Slingshot`;
    } else if (i === 4) {
      landmarkName = 'Outer Buoy Apex';
    }

    nodes.push({
      x: Math.round(Math.cos(angle) * rx * 1000) / 1000,
      y: Math.round(Math.sin(angle) * ry * 1000) / 1000,
      ...(isChicane ? { isChicane: true } : {}),
      ...(landmarkName ? { landmarkName } : {}),
    });
  }

  return nodes;
}

/**
 * Evaluates a closed Catmull-Rom spline point & forward heading angle (radians)
 * along `trackNodes` at normalized lap progress `u` (any real number, wraps [0..1)).
 */
export function sampleCircuitPoint(
  trackNodes: readonly VoidRaceTrackNode[],
  lapProgress: number,
  lateralOffset = 0,
): { x: number; y: number; angle: number } {
  const n = trackNodes.length;
  if (n < 3) {
    return { x: 0, y: 0, angle: 0 };
  }

  const wrapped = ((lapProgress % 1) + 1) % 1;
  const scaled = wrapped * n;
  const seg = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);

  const p0 = trackNodes[(seg - 1 + n) % n];
  const p1 = trackNodes[seg];
  const p2 = trackNodes[(seg + 1) % n];
  const p3 = trackNodes[(seg + 2) % n];

  const t2 = t * t;
  const t3 = t2 * t;

  // Catmull-Rom position
  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);

  // Derivative for smooth tangent heading
  const dx =
    0.5 *
    ((-p0.x + p2.x) +
      2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t +
      3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t2);
  const dy =
    0.5 *
    ((-p0.y + p2.y) +
      2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t +
      3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t2);

  const angle = Math.atan2(dy, dx);
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  return {
    x: x + nx * lateralOffset,
    y: y + ny * lateralOffset,
    angle,
  };
}

/**
 * Samples a racer's interpolated lap progress, normalized speed, and surge state
 * at playback timestamp `t`.
 */
export function sampleRacerAtTime(
  racer: VoidRaceRacerPlayback,
  t: number,
): { lapProgress: number; speedNorm: number; isSurging: boolean } {
  const frames = racer.timeline;
  if (frames.length === 0) {
    return { lapProgress: 0, speedNorm: 0.5, isSurging: false };
  }
  if (t <= frames[0].t) {
    return {
      lapProgress: frames[0].lapProgress,
      speedNorm: frames[0].speedNorm,
      isSurging: frames[0].isSurging,
    };
  }
  const last = frames[frames.length - 1];
  if (t >= last.t) {
    return {
      lapProgress: last.lapProgress,
      speedNorm: last.speedNorm,
      isSurging: false,
    };
  }

  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const frac = (t - a.t) / span;
      return {
        lapProgress: a.lapProgress + (b.lapProgress - a.lapProgress) * frac,
        speedNorm: a.speedNorm + (b.speedNorm - a.speedNorm) * frac,
        isSurging: b.isSurging,
      };
    }
  }

  return {
    lapProgress: last.lapProgress,
    speedNorm: last.speedNorm,
    isSurging: false,
  };
}

export interface RunVoidRaceActionResult {
  ok: boolean;
  state: UniverseState;
  result?: VoidRaceSimulationResult;
  reason?: 'INVALID_BET' | 'INVALID_RACER' | 'INSUFFICIENT_CREDITS';
}

/**
 * Runs a full deterministic 3-lap Void Race simulation, commits the wager &
 * winnings into `state.credits`, persists updated career stats (`racesRun`,
 * `wins`, `podiums`, `bestLapSeconds`, live `currentOdds`) into `leisureState`,
 * and returns the complete keyframed telemetry playback package.
 */
export function runVoidRace(
  state: UniverseState,
  station: LeisureStationData,
  wageredRacerId: string,
  betAmount: number,
  sector?: SectorData,
): RunVoidRaceActionResult {
  if (!isValidVoidRaceBetTier(betAmount)) {
    return { ok: false, state, reason: 'INVALID_BET' };
  }
  if (!VOID_RACER_BLUEPRINT_BY_ID[wageredRacerId]) {
    return { ok: false, state, reason: 'INVALID_RACER' };
  }
  if (state.credits < betAmount) {
    return { ok: false, state, reason: 'INSUFFICIENT_CREDITS' };
  }

  const leisure = state.leisureState ?? createInitialLeisureState();
  const rosterMap = recalculateVoidRaceOdds(leisure.voidRaceRacerStats);
  const preRaceRoster = DEFAULT_VOID_RACER_ROSTER.map(
    (bp) => rosterMap[bp.racerId],
  );
  const wageredRacer = rosterMap[wageredRacerId];
  const oddsAtBet = wageredRacer.currentOdds;

  const nextRaceIndex = (leisure.voidRaceCount ?? 0) + 1;
  const raceSeed = hashStringToSeed(
    `${state.globalSeed}|VOID_RACE|${station.id}|${nextRaceIndex}`,
  );
  const rng = new SeededRng(raceSeed);

  const trackNodes = buildSystemCircuitNodes(state.globalSeed, station, sector);
  const totalSegments = VOID_RACE_LAPS * VOID_RACE_SEGMENTS_PER_LAP;
  const commentary: VoidRaceCommentaryItem[] = [];

  // Per-racer race state across 36 segments
  const sim = preRaceRoster.map((r) => ({
    stats: r,
    elapsed: 0,
    lapTimes: [0, 0, 0],
    currentLapStart: 0,
    keyframes: [{ t: 0, lapProgress: 0, speedNorm: 0.65, isSurging: false }] as VoidRaceKeyframe[],
  }));

  commentary.push({
    t: 0.1,
    text: `LIGHTS OUT! Four void-racers rocket off the ${station.name} starting gate!`,
    accentHex: '#22D3EE',
    kind: 'LAUNCH',
  });

  let currentLeaderId: string | null = null;
  let lastChicaneNoteLap = -1;
  let surgeAnnounced = false;
  const lapLeaderNoted = new Set<number>();

  for (let segIdx = 0; segIdx < totalSegments; segIdx++) {
    const lapIdx = Math.floor(segIdx / VOID_RACE_SEGMENTS_PER_LAP); // 0, 1, 2
    const segInLap = segIdx % VOID_RACE_SEGMENTS_PER_LAP; // 0..11
    const isChicane = segInLap === 3 || segInLap === 4 || segInLap === 8 || segInLap === 9;
    const isFinalLapSurgeZone = lapIdx === VOID_RACE_LAPS - 1 && segInLap >= 7;

    // Leader time before this segment for slipstream drafting check
    const minElapsedBefore = Math.min(...sim.map((s) => s.elapsed));

    let bestChicaneRunner: (typeof sim)[number] | null = null;
    let bestChicaneDelta = Infinity;
    let surgingRunner: (typeof sim)[number] | null = null;

    for (const entry of sim) {
      const bp = VOID_RACER_BLUEPRINT_BY_ID[entry.stats.racerId];
      const baseSpeed = entry.stats.baseSpeed ?? bp.baseSpeed;
      const cornering = entry.stats.cornering ?? bp.cornering;
      const boostStability = entry.stats.boostStability ?? bp.boostStability;

      // Base segment duration ~0.78s (36 * 0.78 ≈ 28.1 seconds full 3-lap race)
      let segDuration = 0.84 - ((baseSpeed - 70) / 100) * 0.24;

      // Asteroid chicane cornering check
      if (isChicane) {
        const handlingSkill = (cornering - 70) / 100;
        segDuration += 0.09 - handlingSkill * 0.26;
        // Occasional chicane turbulence when cornering is tested
        const clipChance = Math.max(0.04, 0.24 - handlingSkill * 0.55);
        if (rng.next() < clipChance) {
          segDuration += rng.range(0.06, 0.14);
        }
      }

      // Slipstream draft bonus for trailing craft within 1.1s of leader
      const gapToLead = entry.elapsed - minElapsedBefore;
      if (gapToLead > 0.08 && gapToLead < 1.15 && !isChicane) {
        segDuration -= rng.range(0.03, 0.08);
      }

      // Final-lap thruster surge zone
      let isSurging = false;
      if (isFinalLapSurgeZone) {
        const stability = (boostStability - 65) / 100;
        const surgeRoll = rng.next();
        if (surgeRoll < 0.38 + stability * 0.65) {
          isSurging = true;
          segDuration -= rng.range(0.07, 0.14);
          if (!surgingRunner) {
            surgingRunner = entry;
          }
        } else if (surgeRoll > 0.9 - (0.3 - stability) * 0.4) {
          // Slight thermal stutter on aggressive push
          segDuration += rng.range(0.05, 0.1);
        }
      }

      // Per-segment racing variance for exciting overtakes
      segDuration += rng.range(-0.085, 0.085);
      segDuration = Math.max(0.54, Math.min(1.08, segDuration));

      entry.elapsed += segDuration;
      const lapProgress = (segIdx + 1) / VOID_RACE_SEGMENTS_PER_LAP;
      const speedNorm = Math.max(
        0.35,
        Math.min(1.0, (1.06 - segDuration) / 0.52),
      );
      entry.keyframes.push({
        t: Math.round(entry.elapsed * 1000) / 1000,
        lapProgress,
        speedNorm,
        isSurging,
      });

      if (isChicane && segDuration < bestChicaneDelta) {
        bestChicaneDelta = segDuration;
        bestChicaneRunner = entry;
      }

      // Record completed lap split
      if (segInLap === VOID_RACE_SEGMENTS_PER_LAP - 1) {
        entry.lapTimes[lapIdx] =
          Math.round((entry.elapsed - entry.currentLapStart) * 100) / 100;
        entry.currentLapStart = entry.elapsed;
      }
    }

    // Determine segment leader (lowest elapsed time to reach checkpoint)
    const sortedAtCheckpoint = [...sim].sort((a, b) => a.elapsed - b.elapsed);
    const leader = sortedAtCheckpoint[0];
    const leaderTime = leader.elapsed;

    if (
      segInLap === VOID_RACE_SEGMENTS_PER_LAP - 1 &&
      lapIdx < VOID_RACE_LAPS - 1 &&
      !lapLeaderNoted.has(lapIdx)
    ) {
      lapLeaderNoted.add(lapIdx);
      commentary.push({
        t: leaderTime,
        text: `LAP ${lapIdx + 2}/${VOID_RACE_LAPS} — ${leader.stats.name} ("${leader.stats.callsign}") leads across the line!`,
        accentHex: leader.stats.accentHex ?? '#FBBF24',
        kind: 'LAP',
      });
    } else if (
      currentLeaderId &&
      leader.stats.racerId !== currentLeaderId &&
      segIdx >= 2 &&
      segIdx < totalSegments - 1
    ) {
      commentary.push({
        t: leaderTime,
        text: `SLIPSTREAM OVERTAKE! ${leader.stats.name} rockets past into P1!`,
        accentHex: leader.stats.accentHex ?? '#F472B6',
        kind: 'OVERTAKE',
      });
    } else if (
      isChicane &&
      bestChicaneRunner &&
      lastChicaneNoteLap !== lapIdx &&
      segInLap === 4
    ) {
      lastChicaneNoteLap = lapIdx;
      commentary.push({
        t: bestChicaneRunner.elapsed,
        text: `${bestChicaneRunner.stats.name} threads the Asteroid Chicane with surgical thrust vectors!`,
        accentHex: bestChicaneRunner.stats.accentHex ?? '#22D3EE',
        kind: 'CHICANE',
      });
    } else if (isFinalLapSurgeZone && surgingRunner && !surgeAnnounced) {
      surgeAnnounced = true;
      commentary.push({
        t: surgingRunner.elapsed,
        text: `FINAL-LAP AFTERBURNER SURGE! ${surgingRunner.stats.name} dumps overdrive capacitors!`,
        accentHex: '#FBBF24',
        kind: 'SURGE',
      });
    }

    currentLeaderId = leader.stats.racerId;
  }

  // Final standings sorted strictly by finish time
  const orderedFinished = [...sim].sort((a, b) => a.elapsed - b.elapsed);
  const totalDurationSeconds =
    Math.round(orderedFinished[orderedFinished.length - 1].elapsed * 100) / 100;
  const winnerEntry = orderedFinished[0];

  commentary.push({
    t: winnerEntry.elapsed,
    text: `CHECKERED FLAG! ${winnerEntry.stats.name} ("${winnerEntry.stats.callsign}") takes P1 in ${winnerEntry.elapsed.toFixed(2)}s!`,
    accentHex: '#FBBF24',
    kind: 'FINISH',
  });
  commentary.sort((a, b) => a.t - b.t);

  // Build updated persistent career stats and playback snapshots
  const nextRosterInput: Record<string, VoidRaceRacerStats> = { ...rosterMap };
  const playbackById: Record<string, VoidRaceRacerPlayback> = {};

  orderedFinished.forEach((entry, rankIdx) => {
    const placement = (rankIdx + 1) as 1 | 2 | 3 | 4;
    const prev = entry.stats;
    const bp = VOID_RACER_BLUEPRINT_BY_ID[prev.racerId];
    const updatedRacesRun = (prev.racesRun ?? prev.races ?? 0) + 1;
    const updatedWins = prev.wins + (placement === 1 ? 1 : 0);
    const updatedPodiums =
      (prev.podiums ?? prev.wins) + (placement <= 2 ? 1 : 0);
    const raceBestLap = Math.min(...entry.lapTimes.filter((lt) => lt > 0));
    const updatedBestLap =
      prev.bestLapSeconds === null
        ? raceBestLap
        : Math.min(prev.bestLapSeconds, raceBestLap);

    nextRosterInput[prev.racerId] = {
      ...prev,
      name: prev.name,
      callsign: prev.callsign ?? bp.callsign,
      hullId: prev.hullId ?? bp.hullId,
      accentHex: prev.accentHex ?? bp.accentHex,
      wins: updatedWins,
      races: updatedRacesRun,
      racesRun: updatedRacesRun,
      podiums: updatedPodiums,
      bestLapSeconds: Math.round(updatedBestLap * 100) / 100,
    };

    playbackById[prev.racerId] = {
      racerId: prev.racerId,
      name: prev.name,
      callsign: prev.callsign ?? bp.callsign,
      hullId: prev.hullId ?? bp.hullId,
      accentHex: prev.accentHex ?? bp.accentHex,
      oddsAtBet: prev.currentOdds,
      placement,
      finishTimeSeconds: Math.round(entry.elapsed * 100) / 100,
      bestLapSeconds: Math.round(raceBestLap * 100) / 100,
      timeline: entry.keyframes,
      updatedWins,
      updatedRacesRun,
      updatedPodiums,
    };
  });

  const updatedRosterWithOdds = recalculateVoidRaceOdds(nextRosterInput);
  const standings = orderedFinished.map((e) => playbackById[e.stats.racerId]);
  const racers = DEFAULT_VOID_RACER_ROSTER.map((bp) => playbackById[bp.racerId]);
  const wageredPlayback = playbackById[wageredRacerId];
  const wageredPlacement = wageredPlayback.placement;

  let payoutCredits = 0;
  if (wageredPlacement === 1) {
    payoutCredits = Math.round(betAmount * oddsAtBet);
  } else if (wageredPlacement === 2) {
    payoutCredits = Math.round(betAmount * VOID_RACE_SECOND_PLACE_RETURN_RATE);
  }

  const nextCredits = Math.max(0, state.credits - betAmount + payoutCredits);
  const nextState: UniverseState = {
    ...state,
    credits: nextCredits,
    leisureState: {
      ...leisure,
      voidRaceCount: nextRaceIndex,
      voidRaceRacerStats: updatedRosterWithOdds,
      totalCreditsWagered: leisure.totalCreditsWagered + betAmount,
      totalCreditsWon: leisure.totalCreditsWon + payoutCredits,
    },
  };

  const result: VoidRaceSimulationResult = {
    raceIndex: nextRaceIndex,
    stationId: station.id,
    circuitName: `${station.name} Orbital Circuit`,
    totalLaps: VOID_RACE_LAPS,
    totalDurationSeconds,
    wageredRacerId,
    betAmount,
    oddsAtBet,
    wageredPlacement,
    payoutCredits,
    netDelta: payoutCredits - betAmount,
    trackNodes,
    racers,
    standings,
    commentary,
  };

  return {
    ok: true,
    state: nextState,
    result,
  };
}
