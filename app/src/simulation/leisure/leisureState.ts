import type {
  CasinoSymbolId,
  DiscoveredLeisureStationRecord,
  LeisureDeckId,
  LeisureDeckSpec,
  LeisureLotteryTicket,
  LeisureState,
  LeisureStationData,
  LeisureStationThemeId,
  LotteryDrawResult,
  VoidRaceRacerStats,
} from '../../types/universe';

export const DEFAULT_SLOTS_JACKPOT_POOL = 5000;
export const DEFAULT_LOTTERY_JACKPOT_POOL = 15000;

export const LEISURE_DECK_ORDER: readonly LeisureDeckId[] = [
  'SLOTS',
  'LOTTERY',
  'VOID_RACE',
  'SKILL_PUZZLE',
];

export const LEISURE_DECK_SPECS: Readonly<Record<LeisureDeckId, LeisureDeckSpec>> = {
  SLOTS: {
    id: 'SLOTS',
    label: 'Slots Floor',
    shortLabel: 'Slots',
    subtitle: 'High-luminance starlight reel terminals & progressive jackpots',
    badgeText: 'Live',
    accentHex: '#F472B6',
  },
  LOTTERY: {
    id: 'LOTTERY',
    label: 'Lottery Floor',
    shortLabel: 'Lottery',
    subtitle: 'Galaxy-wide 300s Grand Draws & instant Quick-Draw scratch kiosks',
    badgeText: 'Live',
    accentHex: '#FBBF24',
  },
  VOID_RACE: {
    id: 'VOID_RACE',
    label: 'Void Race Deck',
    shortLabel: 'Void Race',
    subtitle: 'Live orbital circuit telemetry & persistent racer career odds',
    badgeText: 'Live',
    accentHex: '#E879F9',
  },
  SKILL_PUZZLE: {
    id: 'SKILL_PUZZLE',
    label: 'Skill Terminal',
    shortLabel: 'Skill',
    subtitle: 'Precision reflex & signal-calibration challenges for credit bounties',
    badgeText: 'Pass 4',
    accentHex: '#38BDF8',
  },
};

const VALID_THEMES = new Set<LeisureStationThemeId>([
  'VELVET_NEBULA',
  'GOLDEN_PROMENADE',
  'STARLIGHT_CASINO',
  'AETHER_PAVILION',
]);

const VALID_CASINO_SYMBOLS = new Set<CasinoSymbolId>([
  'VOID_CROWN',
  'SUPERNOVA_7',
  'HYPERION_BAR',
  'AETHER_CRYSTAL',
  'NEBULA_CHERRY',
  'CREDIT_CHIP',
]);

function isValidSymbolTuple(
  value: unknown,
): value is [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId, CasinoSymbolId] {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every(
      (s) => typeof s === 'string' && VALID_CASINO_SYMBOLS.has(s as CasinoSymbolId),
    )
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : fallback;
}

function finiteNonNegative(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, value)
    : fallback;
}

export function createInitialLeisureState(): LeisureState {
  return {
    discoveredStations: {},
    lotteryTickets: [],
    recentLotteryDraws: [],
    lastResolvedDrawNumber: 0,
    lotteryJackpotPool: DEFAULT_LOTTERY_JACKPOT_POOL,
    slotsJackpotPool: DEFAULT_SLOTS_JACKPOT_POOL,
    slotsSpinCount: 0,
    quickDrawCount: 0,
    voidRaceCount: 0,
    voidRaceRacerStats: {},
    totalCreditsWagered: 0,
    totalCreditsWon: 0,
  };
}

export function sanitizeLeisureState(raw: unknown): LeisureState {
  if (!isRecord(raw)) {
    return createInitialLeisureState();
  }

  const discoveredStations: Record<string, DiscoveredLeisureStationRecord> = {};
  if (isRecord(raw.discoveredStations)) {
    for (const [key, entry] of Object.entries(raw.discoveredStations)) {
      if (!isRecord(entry)) continue;
      const stationId =
        typeof entry.stationId === 'string' && entry.stationId.trim().length > 0
          ? entry.stationId
          : `leisure-${key}`;
      const stationName =
        typeof entry.stationName === 'string' && entry.stationName.trim().length > 0
          ? entry.stationName
          : 'Leisure Promenade';
      const theme: LeisureStationThemeId =
        typeof entry.theme === 'string' &&
        VALID_THEMES.has(entry.theme as LeisureStationThemeId)
          ? (entry.theme as LeisureStationThemeId)
          : 'VELVET_NEBULA';
      const q = finiteInt(entry.q, 0);
      const r = finiteInt(entry.r, 0);
      const sectorKey =
        typeof entry.sectorKey === 'string' && entry.sectorKey.trim().length > 0
          ? entry.sectorKey
          : `${q},${r}`;
      discoveredStations[sectorKey] = {
        stationId,
        stationName,
        theme,
        sectorKey,
        q,
        r,
        discoveredAtWorldTime: finiteNonNegative(entry.discoveredAtWorldTime, 0),
        visitCount: Math.max(0, finiteInt(entry.visitCount, 0)),
      };
    }
  }

  const lotteryTickets: LeisureLotteryTicket[] = [];
  if (Array.isArray(raw.lotteryTickets)) {
    for (const item of raw.lotteryTickets) {
      if (!isRecord(item)) continue;
      if (typeof item.id !== 'string' || !item.id) continue;
      const numbers = Array.isArray(item.numbers)
        ? item.numbers
            .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            .map((n) => Math.trunc(n))
        : [];
      const symbols = isValidSymbolTuple(item.symbols)
        ? ([...item.symbols] as [
            CasinoSymbolId,
            CasinoSymbolId,
            CasinoSymbolId,
            CasinoSymbolId,
          ])
        : undefined;
      const matchedIndices = Array.isArray(item.matchedIndices)
        ? item.matchedIndices
            .filter(
              (n): n is number =>
                typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 3,
            )
            .map((n) => Math.trunc(n))
        : undefined;

      lotteryTickets.push({
        id: item.id,
        stationId: typeof item.stationId === 'string' ? item.stationId : '',
        sectorKey: typeof item.sectorKey === 'string' ? item.sectorKey : '0,0',
        numbers,
        ...(symbols ? { symbols } : {}),
        purchasedAtWorldTime: finiteNonNegative(item.purchasedAtWorldTime, 0),
        drawNumber: Math.max(0, finiteInt(item.drawNumber, 0)),
        resolved: Boolean(item.resolved),
        ...(typeof item.matchedCount === 'number' &&
        Number.isFinite(item.matchedCount)
          ? { matchedCount: Math.max(0, Math.min(4, Math.trunc(item.matchedCount))) }
          : {}),
        ...(matchedIndices ? { matchedIndices } : {}),
        payoutCredits: Math.max(0, finiteInt(item.payoutCredits, 0)),
      });
    }
  }

  const recentLotteryDraws: LotteryDrawResult[] = [];
  if (Array.isArray(raw.recentLotteryDraws)) {
    for (const item of raw.recentLotteryDraws) {
      if (!isRecord(item)) continue;
      if (!isValidSymbolTuple(item.winningSymbols)) continue;
      recentLotteryDraws.push({
        drawNumber: Math.max(1, finiteInt(item.drawNumber, 1)),
        resolvedAtWorldTime: finiteNonNegative(item.resolvedAtWorldTime, 0),
        winningSymbols: [...item.winningSymbols] as [
          CasinoSymbolId,
          CasinoSymbolId,
          CasinoSymbolId,
          CasinoSymbolId,
        ],
        jackpotPoolAtDraw: Math.max(
          DEFAULT_LOTTERY_JACKPOT_POOL,
          finiteInt(item.jackpotPoolAtDraw, DEFAULT_LOTTERY_JACKPOT_POOL),
        ),
        ticketsChecked: Math.max(0, finiteInt(item.ticketsChecked, 0)),
        winningTicketsCount: Math.max(0, finiteInt(item.winningTicketsCount, 0)),
        bestMatchCount: Math.max(0, Math.min(4, finiteInt(item.bestMatchCount, 0))),
        totalPayoutCredits: Math.max(0, finiteInt(item.totalPayoutCredits, 0)),
        hitGrandJackpot: Boolean(item.hitGrandJackpot),
      });
    }
  }

  const VALID_HULLS = new Set(['VIPER', 'SOLARIS', 'SPECTRE', 'TITAN']);
  const voidRaceRacerStats: Record<string, VoidRaceRacerStats> = {};
  if (isRecord(raw.voidRaceRacerStats)) {
    for (const [racerId, stats] of Object.entries(raw.voidRaceRacerStats)) {
      if (!isRecord(stats)) continue;
      const id =
        typeof stats.racerId === 'string' && stats.racerId.trim().length > 0
          ? stats.racerId
          : racerId;
      const racesRun = Math.max(
        0,
        finiteInt(
          typeof stats.racesRun === 'number' ? stats.racesRun : stats.races,
          0,
        ),
      );
      const wins = Math.max(0, finiteInt(stats.wins, 0));
      const podiums = Math.max(
        wins,
        finiteInt(
          typeof stats.podiums === 'number' ? stats.podiums : wins,
          wins,
        ),
      );
      voidRaceRacerStats[id] = {
        racerId: id,
        name:
          typeof stats.name === 'string' && stats.name.trim().length > 0
            ? stats.name
            : id,
        ...(typeof stats.callsign === 'string' && stats.callsign.trim().length > 0
          ? { callsign: stats.callsign }
          : {}),
        ...(typeof stats.hullId === 'string' && VALID_HULLS.has(stats.hullId)
          ? {
              hullId: stats.hullId as VoidRaceRacerStats['hullId'],
            }
          : {}),
        ...(typeof stats.accentHex === 'string' &&
        stats.accentHex.trim().length > 0
          ? { accentHex: stats.accentHex }
          : {}),
        wins,
        races: racesRun,
        racesRun,
        podiums,
        bestLapSeconds:
          typeof stats.bestLapSeconds === 'number' &&
          Number.isFinite(stats.bestLapSeconds) &&
          stats.bestLapSeconds > 0
            ? stats.bestLapSeconds
            : null,
        ...(typeof stats.baseSpeed === 'number' && Number.isFinite(stats.baseSpeed)
          ? { baseSpeed: Math.max(50, Math.min(99, Math.round(stats.baseSpeed))) }
          : {}),
        ...(typeof stats.cornering === 'number' && Number.isFinite(stats.cornering)
          ? { cornering: Math.max(50, Math.min(99, Math.round(stats.cornering))) }
          : {}),
        ...(typeof stats.boostStability === 'number' &&
        Number.isFinite(stats.boostStability)
          ? {
              boostStability: Math.max(
                50,
                Math.min(99, Math.round(stats.boostStability)),
              ),
            }
          : {}),
        currentOdds:
          typeof stats.currentOdds === 'number' &&
          Number.isFinite(stats.currentOdds) &&
          stats.currentOdds >= 1
            ? stats.currentOdds
            : 2.0,
      };
    }
  }

  return {
    discoveredStations,
    lotteryTickets,
    recentLotteryDraws: recentLotteryDraws.slice(0, 5),
    lastResolvedDrawNumber: Math.max(0, finiteInt(raw.lastResolvedDrawNumber, 0)),
    lotteryJackpotPool: Math.max(
      DEFAULT_LOTTERY_JACKPOT_POOL,
      finiteInt(raw.lotteryJackpotPool, DEFAULT_LOTTERY_JACKPOT_POOL),
    ),
    slotsJackpotPool: Math.max(
      DEFAULT_SLOTS_JACKPOT_POOL,
      finiteInt(raw.slotsJackpotPool, DEFAULT_SLOTS_JACKPOT_POOL),
    ),
    slotsSpinCount: Math.max(0, finiteInt(raw.slotsSpinCount, 0)),
    quickDrawCount: Math.max(0, finiteInt(raw.quickDrawCount, 0)),
    voidRaceCount: Math.max(0, finiteInt(raw.voidRaceCount, 0)),
    voidRaceRacerStats,
    totalCreditsWagered: Math.max(0, finiteInt(raw.totalCreditsWagered, 0)),
    totalCreditsWon: Math.max(0, finiteInt(raw.totalCreditsWon, 0)),
  };
}

export function recordLeisureStationDiscovery(
  leisureState: LeisureState | undefined,
  station: LeisureStationData,
  worldTime: number,
  incrementVisit = false,
): LeisureState {
  const base = leisureState ?? createInitialLeisureState();
  const existing = base.discoveredStations[station.sectorKey];
  if (existing && !incrementVisit) {
    return base;
  }

  const nextRecord: DiscoveredLeisureStationRecord = existing
    ? {
        ...existing,
        stationName: station.name,
        theme: station.theme,
        visitCount: existing.visitCount + (incrementVisit ? 1 : 0),
      }
    : {
        stationId: station.id,
        stationName: station.name,
        theme: station.theme,
        sectorKey: station.sectorKey,
        q: station.q,
        r: station.r,
        discoveredAtWorldTime: Math.max(0, worldTime),
        visitCount: incrementVisit ? 1 : 0,
      };

  return {
    ...base,
    discoveredStations: {
      ...base.discoveredStations,
      [station.sectorKey]: nextRecord,
    },
  };
}

export function hasDiscoveredLeisureStation(
  leisureState: LeisureState | undefined,
  secKey: string,
): boolean {
  return Boolean(leisureState?.discoveredStations?.[secKey]);
}

export function getDiscoveredLeisureStationsList(
  leisureState: LeisureState | undefined,
): DiscoveredLeisureStationRecord[] {
  if (!leisureState) return [];
  return Object.values(leisureState.discoveredStations).sort(
    (a, b) => a.discoveredAtWorldTime - b.discoveredAtWorldTime,
  );
}
