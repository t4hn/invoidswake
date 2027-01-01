import type {
  DiscoveredLeisureStationRecord,
  LeisureDeckId,
  LeisureDeckSpec,
  LeisureLotteryTicket,
  LeisureState,
  LeisureStationData,
  LeisureStationThemeId,
  VoidRaceRacerStats,
} from '../../types/universe';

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
    badgeText: 'Pass 2',
    accentHex: '#F472B6',
  },
  LOTTERY: {
    id: 'LOTTERY',
    label: 'Lottery Floor',
    shortLabel: 'Lottery',
    subtitle: 'Sector-wide galactic number draws & multi-tier prize pools',
    badgeText: 'Pass 2',
    accentHex: '#FBBF24',
  },
  VOID_RACE: {
    id: 'VOID_RACE',
    label: 'Void Race Deck',
    shortLabel: 'Void Race',
    subtitle: 'Live spectator telemetry & persistent orbital racer standings',
    badgeText: 'Pass 3',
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
      lotteryTickets.push({
        id: item.id,
        stationId: typeof item.stationId === 'string' ? item.stationId : '',
        sectorKey: typeof item.sectorKey === 'string' ? item.sectorKey : '0,0',
        numbers,
        purchasedAtWorldTime: finiteNonNegative(item.purchasedAtWorldTime, 0),
        drawNumber: Math.max(0, finiteInt(item.drawNumber, 0)),
        resolved: Boolean(item.resolved),
        payoutCredits: Math.max(0, finiteInt(item.payoutCredits, 0)),
      });
    }
  }

  const voidRaceRacerStats: Record<string, VoidRaceRacerStats> = {};
  if (isRecord(raw.voidRaceRacerStats)) {
    for (const [racerId, stats] of Object.entries(raw.voidRaceRacerStats)) {
      if (!isRecord(stats)) continue;
      const id =
        typeof stats.racerId === 'string' && stats.racerId.trim().length > 0
          ? stats.racerId
          : racerId;
      voidRaceRacerStats[id] = {
        racerId: id,
        name:
          typeof stats.name === 'string' && stats.name.trim().length > 0
            ? stats.name
            : id,
        wins: Math.max(0, finiteInt(stats.wins, 0)),
        races: Math.max(0, finiteInt(stats.races, 0)),
        bestLapSeconds:
          typeof stats.bestLapSeconds === 'number' &&
          Number.isFinite(stats.bestLapSeconds) &&
          stats.bestLapSeconds > 0
            ? stats.bestLapSeconds
            : null,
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
