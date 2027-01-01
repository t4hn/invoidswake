export type LeisureDeckId =
  | 'SLOTS'
  | 'LOTTERY'
  | 'VOID_RACE'
  | 'SKILL_PUZZLE';

export type LeisureStationThemeId =
  | 'VELVET_NEBULA'
  | 'GOLDEN_PROMENADE'
  | 'STARLIGHT_CASINO'
  | 'AETHER_PAVILION';

export type CasinoSymbolId =
  | 'VOID_CROWN'
  | 'SUPERNOVA_7'
  | 'HYPERION_BAR'
  | 'AETHER_CRYSTAL'
  | 'NEBULA_CHERRY'
  | 'CREDIT_CHIP';

export interface CasinoSymbolSpec {
  id: CasinoSymbolId;
  name: string;
  shortLabel: string;
  accentHex: string;
  glowRgb: string;
  /** Higher tier = rarer / higher payout. */
  tier: number;
  /** Weight on each 24-stop slot reel strip. */
  reelWeight: number;
  /** Multiplier for 3-of-a-kind (for VOID_CROWN, minimum floor multiplier under progressive jackpot). */
  tripleMultiplier: number;
  /** Multiplier for 2-of-a-kind on the payline. */
  pairMultiplier: number;
}

export interface LeisureStationThemeSpec {
  id: LeisureStationThemeId;
  label: string;
  tagline: string;
  /** Primary warm magenta / rose-gold accent hex. */
  accentHex: string;
  /** RGB triplet string for soft canvas & UI alpha fills. */
  accentRgb: string;
  /** Secondary champagne / warm gold accent hex. */
  secondaryHex: string;
  /** RGB triplet string for gold highlights. */
  secondaryRgb: string;
}

export interface LeisureDeckSpec {
  id: LeisureDeckId;
  label: string;
  shortLabel: string;
  subtitle: string;
  badgeText: string;
  accentHex: string;
}

export interface LeisureStationData {
  id: string;
  name: string;
  theme: LeisureStationThemeId;
  tagline: string;
  sectorKey: string;
  q: number;
  r: number;
  /** Host planet index in this sector, or null when anchored in open orbital space. */
  planetIndex: number | null;
  /** Fallback world-space anchor when planetIndex is null. */
  anchorX: number;
  anchorY: number;
  /** Orbital distance around host planet (0 when anchored in open space). */
  orbitRadius: number;
  /** Orbital angular velocity in radians/sec around host planet. */
  orbitSpeed: number;
  /** Initial orbital angle in radians at worldTime = 0. */
  initialAngle: number;
  /** Docking capture ring radius in world units (220 u). */
  dockingRingRadius: number;
  /** Visual hull radius of the illuminated promenade ring. */
  stationRadius: number;
  /** Primary warm magenta / rose accent hex color. */
  accentColor: string;
  /** Secondary warm gold / champagne accent hex color. */
  secondaryColor: string;
}

export interface DiscoveredLeisureStationRecord {
  stationId: string;
  stationName: string;
  theme: LeisureStationThemeId;
  sectorKey: string;
  q: number;
  r: number;
  discoveredAtWorldTime: number;
  visitCount: number;
}

export type SlotWinTier = 'NONE' | 'PAIR' | 'TRIPLE' | 'JACKPOT';

export interface SlotSpinOutcome {
  reels: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  betAmount: number;
  payoutCredits: number;
  netDelta: number;
  winTier: SlotWinTier;
  winningSymbol: CasinoSymbolId | null;
  /** Indices (0, 1, 2) of reels that contributed to the winning payline. */
  matchingReelIndices: number[];
  hitJackpot: boolean;
  jackpotPoolAfter: number;
  spinIndex: number;
}

/** Persisted Galactic Grand Draw lottery ticket record. */
export interface LeisureLotteryTicket {
  id: string;
  stationId: string;
  sectorKey: string;
  /** Legacy numeric index representation (0..5) kept for backward compatibility. */
  numbers: number[];
  /** Selected 4-slot Galactic Casino neon symbol sequence. */
  symbols?: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  purchasedAtWorldTime: number;
  drawNumber: number;
  resolved: boolean;
  matchedCount?: number;
  /** Exact slot indices (0..3) that matched the drawn winning sequence. */
  matchedIndices?: number[];
  payoutCredits: number;
}

export interface LotteryDrawResult {
  drawNumber: number;
  resolvedAtWorldTime: number;
  winningSymbols: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  jackpotPoolAtDraw: number;
  ticketsChecked: number;
  winningTicketsCount: number;
  bestMatchCount: number;
  totalPayoutCredits: number;
  hitGrandJackpot: boolean;
}

export interface QuickDrawScratchOutcome {
  pickedSymbols: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  drawnSymbols: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  matchedIndices: number[];
  matchedCount: number;
  costCredits: number;
  payoutCredits: number;
  netDelta: number;
}

export interface LotteryDrawNotificationEvent {
  id: number;
  drawNumber: number;
  winningSymbols: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  winningTicketsCount: number;
  totalPayoutCredits: number;
  bestMatchCount: number;
  hitGrandJackpot: boolean;
}

/** Future-ready persistent Void Race contestant telemetry (populated in Pass 3+). */
export interface VoidRaceRacerStats {
  racerId: string;
  name: string;
  wins: number;
  races: number;
  bestLapSeconds: number | null;
  currentOdds: number;
}

export interface LeisureState {
  /** Discovered / visited Leisure Stations keyed by sectorKey ("q,r"). */
  discoveredStations: Record<string, DiscoveredLeisureStationRecord>;
  /** Persisted Lottery tickets awaiting draw or already resolved. */
  lotteryTickets: LeisureLotteryTicket[];
  /** Most recent resolved Galactic Grand Draw summaries (newest first, capped at 5). */
  recentLotteryDraws?: LotteryDrawResult[];
  /** Highest Galactic Grand Draw number already resolved by worldTime. */
  lastResolvedDrawNumber?: number;
  /** Galaxy-wide progressive Galactic Grand Draw jackpot pool. */
  lotteryJackpotPool?: number;
  /** Progressive Slots Grand Jackpot pool (persisted across saves, resets on 3x Void Crown). */
  slotsJackpotPool?: number;
  /** Monotonic deterministic counter for Slots reel spins. */
  slotsSpinCount?: number;
  /** Monotonic deterministic counter for Quick-Draw Scratch plays. */
  quickDrawCount?: number;
  /** Persistent Void Race racer win/loss/lap records keyed by racerId. */
  voidRaceRacerStats: Record<string, VoidRaceRacerStats>;
  /** Lifetime cumulative credits wagered across Leisure Decks. */
  totalCreditsWagered: number;
  /** Lifetime cumulative credits won across Leisure Decks. */
  totalCreditsWon: number;
}
