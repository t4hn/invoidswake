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

/** Future-ready persisted Lottery ticket record (populated in Pass 2+). */
export interface LeisureLotteryTicket {
  id: string;
  stationId: string;
  sectorKey: string;
  numbers: number[];
  purchasedAtWorldTime: number;
  drawNumber: number;
  resolved: boolean;
  payoutCredits: number;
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
  /** Persistent Void Race racer win/loss/lap records keyed by racerId. */
  voidRaceRacerStats: Record<string, VoidRaceRacerStats>;
  /** Lifetime cumulative credits wagered across Leisure Decks. */
  totalCreditsWagered: number;
  /** Lifetime cumulative credits won across Leisure Decks. */
  totalCreditsWon: number;
}
