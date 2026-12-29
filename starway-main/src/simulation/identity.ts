import type {
  EmblemIconId,
  EmblemIconSpec,
  EmblemShapeId,
  EmblemShapeSpec,
  EmpireHeraldry,
  PlayerIdentity,
  PlayerIdentityColorSwatch,
  PlayerOriginId,
  PlayerOriginMeta,
  PlayerPolityType,
  PolityTypeSpec,
  ShipLiveryId,
  UniverseState,
} from '../types/universe';
import {
  DEFAULT_SHIP_LIVERY_ID,
  getStarterShipLiveryIds,
  isStarterShipLiveryId,
} from './liveries';
import { hashStringToSeed, SeededRng } from './prng';
import {
  DEFAULT_STATION_PRIMARY_COLOR,
  normalizeHexColor,
} from './stationDecks';

export const EMPIRE_NAME_MAX_LENGTH = 32;
export const SHORT_CODE_MIN_LENGTH = 2;
export const SHORT_CODE_MAX_LENGTH = 4;
export const MOTTO_MAX_LENGTH = 64;
export const COMMANDER_NAME_MAX_LENGTH = 28;
export const COMMANDER_CALLSIGN_MAX_LENGTH = 16;
export const HOME_STATION_NAME_MAX_LENGTH = 32;
export const FLAGSHIP_NAME_MAX_LENGTH = 28;

export const DEFAULT_EMPIRE_PRIMARY_COLOR = DEFAULT_STATION_PRIMARY_COLOR;
export const DEFAULT_EMPIRE_ACCENT_COLOR = '#BAE6FD';

export const POLITY_TYPE_CATALOG: readonly PolityTypeSpec[] = [
  {
    id: 'SURVEY_CHARTER',
    label: 'Survey Charter',
    summary: 'Authorized deep-space mapping and frontier claim expedition.',
  },
  {
    id: 'FREE_COMPACT',
    label: 'Free Compact',
    summary: 'Loose alliance of independent pilots and scout crews.',
  },
  {
    id: 'FRONTIER_SYNDICATE',
    label: 'Frontier Syndicate',
    summary: 'Industrial belt cooperative focused on extraction and refining.',
  },
  {
    id: 'MERCHANT_LINE',
    label: 'Merchant Line',
    summary: 'Independent freight network trading across outer-rim routes.',
  },
  {
    id: 'SCIENCE_DIRECTORATE',
    label: 'Science Directorate',
    summary: 'Research-led initiative cataloging anomalies and spaceborne life.',
  },
  {
    id: 'INDEPENDENT_ENCLAVE',
    label: 'Independent Enclave',
    summary: 'Self-governing frontier polity holding sovereign star space.',
  },
  {
    id: 'NOMAD_FLOTILLA',
    label: 'Nomad Flotilla',
    summary: 'Mobile salvage fleet operating out of drifting border claims.',
  },
];

export const PLAYER_ORIGIN_CATALOG: readonly PlayerOriginMeta[] = [
  {
    id: 'STARWAY_CHARTER',
    name: 'Starway Charter',
    shortTag: 'STW',
    tagline:
      'Balanced survey expedition commissioned to chart unknown spiral arms.',
    defaultPolityType: 'SURVEY_CHARTER',
    recommendedHull: 'HELIOS_SURVEYOR',
    suggestedLiveryId: 'STANDARD',
  },
  {
    id: 'RECON_VANGUARD',
    name: 'Recon Vanguard',
    shortTag: 'VGR',
    tagline:
      'Fast-moving forward scouts built for rapid sector sweeps and first contact.',
    defaultPolityType: 'FREE_COMPACT',
    recommendedHull: 'VANGUARD_DART',
    suggestedLiveryId: 'VIRIDIAN_RECON',
  },
  {
    id: 'BELT_SYNDICATE',
    name: 'Belt Syndicate',
    shortTag: 'BLT',
    tagline:
      'Hardened asteroid miners and foundry crews carving out rich border belts.',
    defaultPolityType: 'FRONTIER_SYNDICATE',
    recommendedHull: 'VESTA_MINER',
    suggestedLiveryId: 'FOUNDRY_HAZARD',
  },
  {
    id: 'FREE_HAULERS',
    name: 'Free Haulers',
    shortTag: 'FHL',
    tagline:
      'Independent cargo captains running lean frontier trade corridors.',
    defaultPolityType: 'MERCHANT_LINE',
    recommendedHull: 'COURIER_FREIGHTER',
    suggestedLiveryId: 'SOLAR_VANGUARD',
  },
  {
    id: 'VOID_SALVAGERS',
    name: 'Void Salvagers',
    shortTag: 'VSV',
    tagline:
      'Resourceful wreck-divers chasing drifting derelicts and dead signals.',
    defaultPolityType: 'NOMAD_FLOTILLA',
    recommendedHull: 'MAGPIE_SKIFF',
    suggestedLiveryId: 'CRIMSON_CORSAIR',
  },
  {
    id: 'DARK_CORE',
    name: 'Dark Core',
    shortTag: 'DKC',
    tagline:
      'Classified black-ops testing detachment deploying with a random Tier III–IV hull at Commander Lv 5.',
    defaultPolityType: 'INDEPENDENT_ENCLAVE',
    recommendedHull: 'SHADE_INTERCEPTOR',
    suggestedLiveryId: 'STANDARD',
  },
];

export const EMBLEM_SHAPES: readonly EmblemShapeSpec[] = [
  { id: 'HEX', label: 'Hexagon' },
  { id: 'SHIELD', label: 'Shield' },
  { id: 'DIAMOND', label: 'Diamond' },
  { id: 'RING', label: 'Ring' },
  { id: 'CHEVRON', label: 'Chevron' },
  { id: 'OCTAGON', label: 'Octagon' },
  { id: 'CREST', label: 'Crest' },
  { id: 'ORBIT', label: 'Orbit' },
];

export const EMBLEM_ICONS: readonly EmblemIconSpec[] = [
  { id: 'STAR', label: 'Star' },
  { id: 'COMPASS', label: 'Compass' },
  { id: 'ANCHOR', label: 'Anchor' },
  { id: 'NOVA', label: 'Nova' },
  { id: 'WING', label: 'Wing' },
  { id: 'PICKAXE', label: 'Pickaxe' },
  { id: 'CRATE', label: 'Cargo' },
  { id: 'WRECK', label: 'Wreck' },
  { id: 'HEX_CORE', label: 'Hex Core' },
  { id: 'ORBITAL', label: 'Orbital' },
  { id: 'BEACON', label: 'Beacon' },
  { id: 'CROWN', label: 'Crown' },
];

export const EMPIRE_COLOR_SWATCHES: readonly PlayerIdentityColorSwatch[] = [
  {
    id: 'frontier_cyan',
    label: 'Frontier Cyan',
    primaryColor: '#38BDF8',
    accentColor: '#BAE6FD',
    pairedLiveryId: 'STANDARD',
  },
  {
    id: 'polar_ice',
    label: 'Polar White',
    primaryColor: '#E2E8F0',
    accentColor: '#38BDF8',
    pairedLiveryId: 'POLAR_SURVEY',
  },
  {
    id: 'solar_amber',
    label: 'Solar Amber',
    primaryColor: '#F59E0B',
    accentColor: '#FDE047',
    pairedLiveryId: 'SOLAR_VANGUARD',
  },
  {
    id: 'crimson_horizon',
    label: 'Crimson Horizon',
    primaryColor: '#FB7185',
    accentColor: '#FDA4AF',
    pairedLiveryId: 'CRIMSON_CORSAIR',
  },
  {
    id: 'deep_cobalt',
    label: 'Deep Cobalt',
    primaryColor: '#60A5FA',
    accentColor: '#BFDBFE',
    pairedLiveryId: 'DEEP_COBALT',
  },
  {
    id: 'viridian_recon',
    label: 'Viridian Mint',
    primaryColor: '#34D399',
    accentColor: '#A7F3D0',
    pairedLiveryId: 'VIRIDIAN_RECON',
  },
  {
    id: 'foundry_hazard',
    label: 'Foundry Orange',
    primaryColor: '#F97316',
    accentColor: '#FACC15',
    pairedLiveryId: 'FOUNDRY_HAZARD',
  },
  {
    id: 'astral_indigo',
    label: 'Astral Indigo',
    primaryColor: '#818CF8',
    accentColor: '#C7D2FE',
    pairedLiveryId: 'DEEP_COBALT',
  },
  {
    id: 'plasma_teal',
    label: 'Plasma Teal',
    primaryColor: '#2DD4BF',
    accentColor: '#99F6E4',
    pairedLiveryId: 'VIRIDIAN_RECON',
  },
  {
    id: 'reactor_gold',
    label: 'Reactor Gold',
    primaryColor: '#FACC15',
    accentColor: '#FEF08A',
    pairedLiveryId: 'SOLAR_VANGUARD',
  },
];

const ORIGIN_BY_ID = new Map<PlayerOriginId, PlayerOriginMeta>(
  PLAYER_ORIGIN_CATALOG.map((o) => [o.id, o]),
);
const POLITY_BY_ID = new Map<PlayerPolityType, PolityTypeSpec>(
  POLITY_TYPE_CATALOG.map((p) => [p.id, p]),
);
const VALID_SHAPES = new Set<EmblemShapeId>(EMBLEM_SHAPES.map((s) => s.id));
const VALID_ICONS = new Set<EmblemIconId>(EMBLEM_ICONS.map((i) => i.id));

const SHORT_CODE_STOP_WORDS = new Set(['of', 'the', 'and', 'for', 'in', 'at', 'to']);

export function isValidPlayerOriginId(value: unknown): value is PlayerOriginId {
  return typeof value === 'string' && ORIGIN_BY_ID.has(value as PlayerOriginId);
}

export function isValidPlayerPolityType(
  value: unknown,
): value is PlayerPolityType {
  return (
    typeof value === 'string' && POLITY_BY_ID.has(value as PlayerPolityType)
  );
}

export function isValidEmblemShapeId(value: unknown): value is EmblemShapeId {
  return typeof value === 'string' && VALID_SHAPES.has(value as EmblemShapeId);
}

export function isValidEmblemIconId(value: unknown): value is EmblemIconId {
  return typeof value === 'string' && VALID_ICONS.has(value as EmblemIconId);
}

export function getPlayerOriginMeta(
  originId?: PlayerOriginId,
): PlayerOriginMeta {
  return (
    (originId ? ORIGIN_BY_ID.get(originId) : undefined) ??
    PLAYER_ORIGIN_CATALOG[0]
  );
}

export function getPolityTypeSpec(
  polityType?: PlayerPolityType,
): PolityTypeSpec {
  return (
    (polityType ? POLITY_BY_ID.get(polityType) : undefined) ??
    POLITY_TYPE_CATALOG[0]
  );
}

function collapseText(raw: string, maxLength: number): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLength).trim();
}

export function createDefaultPlayerIdentity(): PlayerIdentity {
  return {
    empireName: 'Starway Charter',
    shortCode: 'STW',
    polityType: 'SURVEY_CHARTER',
    motto: 'Chart the dark, keep the wake.',
    commanderName: 'Mara Vance',
    commanderCallsign: 'WAYFINDER',
    heraldry: {
      primaryColor: DEFAULT_EMPIRE_PRIMARY_COLOR,
      accentColor: DEFAULT_EMPIRE_ACCENT_COLOR,
      emblemShape: 'HEX',
      emblemIcon: 'COMPASS',
    },
    originId: 'STARWAY_CHARTER',
    starterLiveryId: DEFAULT_SHIP_LIVERY_ID,
  };
}

export function clonePlayerIdentity(identity: PlayerIdentity): PlayerIdentity {
  const copy: PlayerIdentity = {
    empireName: identity.empireName,
    shortCode: identity.shortCode,
    polityType: identity.polityType,
    motto: identity.motto,
    commanderName: identity.commanderName,
    commanderCallsign: identity.commanderCallsign,
    heraldry: { ...identity.heraldry },
    originId: identity.originId,
    starterLiveryId: identity.starterLiveryId,
  };
  if (identity.homeStationName !== undefined) {
    copy.homeStationName = identity.homeStationName;
  }
  if (identity.flagshipName !== undefined) {
    copy.flagshipName = identity.flagshipName;
  }
  return copy;
}

/**
 * Derives a 2–3 character uppercase alphanumeric transponder tag from an empire name,
 * ignoring short connector words (of, the, and, for, in).
 */
export function deriveShortCode(empireName: string): string {
  const cleanedWords = empireName
    .split(/[\s\-_/]+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ''))
    .filter((w) => w.length > 0);

  const significant = cleanedWords.filter(
    (w) => !SHORT_CODE_STOP_WORDS.has(w.toLowerCase()),
  );
  const words = significant.length > 0 ? significant : cleanedWords;

  if (words.length === 0) return 'STW';

  let code = '';
  if (words.length >= 3) {
    code = words
      .slice(0, 3)
      .map((w) => w[0])
      .join('');
  } else if (words.length === 2) {
    code = words[0][0] + words[1].slice(0, 2);
  } else {
    code = words[0].slice(0, 3);
  }

  const upper = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (upper.length < SHORT_CODE_MIN_LENGTH) {
    const joined = words.join('').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (joined.length >= SHORT_CODE_MIN_LENGTH) {
      return joined.slice(0, 3);
    }
    return 'STW';
  }
  return upper.slice(0, 3);
}

export function sanitizeShortCode(
  raw: unknown,
  fallbackEmpireName?: string,
): string {
  if (typeof raw === 'string') {
    const stripped = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (stripped.length >= SHORT_CODE_MIN_LENGTH) {
      return stripped.slice(0, SHORT_CODE_MAX_LENGTH);
    }
  }
  if (typeof fallbackEmpireName === 'string' && fallbackEmpireName.trim()) {
    return deriveShortCode(fallbackEmpireName);
  }
  return 'STW';
}

export function sanitizeEmpireHeraldry(raw: unknown): EmpireHeraldry {
  const defaults = createDefaultPlayerIdentity().heraldry;
  if (!raw || typeof raw !== 'object') return defaults;
  const src = raw as Record<string, unknown>;
  return {
    primaryColor:
      normalizeHexColor(src.primaryColor) ?? defaults.primaryColor,
    accentColor: normalizeHexColor(src.accentColor) ?? defaults.accentColor,
    emblemShape: isValidEmblemShapeId(src.emblemShape)
      ? src.emblemShape
      : defaults.emblemShape,
    emblemIcon: isValidEmblemIconId(src.emblemIcon)
      ? src.emblemIcon
      : defaults.emblemIcon,
  };
}

export function sanitizePlayerIdentity(raw: unknown): PlayerIdentity {
  const defaults = createDefaultPlayerIdentity();
  if (!raw || typeof raw !== 'object') return defaults;
  const src = raw as Record<string, unknown>;

  const empireNameRaw =
    typeof src.empireName === 'string'
      ? collapseText(src.empireName, EMPIRE_NAME_MAX_LENGTH)
      : '';
  const empireName =
    empireNameRaw.length > 0 ? empireNameRaw : defaults.empireName;

  const shortCode = sanitizeShortCode(src.shortCode, empireName);
  const polityType = isValidPlayerPolityType(src.polityType)
    ? src.polityType
    : defaults.polityType;

  // Preserve intentional empty motto string; fall back only when missing or non-string.
  const motto =
    typeof src.motto === 'string'
      ? collapseText(src.motto, MOTTO_MAX_LENGTH)
      : defaults.motto;

  const commanderNameRaw =
    typeof src.commanderName === 'string'
      ? collapseText(src.commanderName, COMMANDER_NAME_MAX_LENGTH)
      : '';
  const commanderName =
    commanderNameRaw.length > 0 ? commanderNameRaw : defaults.commanderName;

  const commanderCallsignRaw =
    typeof src.commanderCallsign === 'string'
      ? collapseText(src.commanderCallsign, COMMANDER_CALLSIGN_MAX_LENGTH).toUpperCase()
      : '';
  const commanderCallsign =
    commanderCallsignRaw.length > 0
      ? commanderCallsignRaw
      : defaults.commanderCallsign;

  const originId = isValidPlayerOriginId(src.originId)
    ? src.originId
    : defaults.originId;

  const starterLiveryId: ShipLiveryId = isStarterShipLiveryId(
    src.starterLiveryId,
  )
    ? src.starterLiveryId
    : DEFAULT_SHIP_LIVERY_ID;

  const result: PlayerIdentity = {
    empireName,
    shortCode,
    polityType,
    motto,
    commanderName,
    commanderCallsign,
    heraldry: sanitizeEmpireHeraldry(src.heraldry),
    originId,
    starterLiveryId,
  };

  if (typeof src.homeStationName === 'string') {
    const cleanedHome = collapseText(
      src.homeStationName,
      HOME_STATION_NAME_MAX_LENGTH,
    );
    if (cleanedHome.length > 0) {
      result.homeStationName = cleanedHome;
    }
  }

  if (typeof src.flagshipName === 'string') {
    const cleanedFlagship = collapseText(
      src.flagshipName,
      FLAGSHIP_NAME_MAX_LENGTH,
    );
    if (cleanedFlagship.length > 0) {
      result.flagshipName = cleanedFlagship;
    }
  }

  return result;
}

export type PlayerIdentityPatch = Partial<
  Omit<PlayerIdentity, 'heraldry'>
> & {
  heraldry?: Partial<EmpireHeraldry>;
};

function areIdentitiesEqual(a: PlayerIdentity, b: PlayerIdentity): boolean {
  return (
    a.empireName === b.empireName &&
    a.shortCode === b.shortCode &&
    a.polityType === b.polityType &&
    a.motto === b.motto &&
    a.commanderName === b.commanderName &&
    a.commanderCallsign === b.commanderCallsign &&
    a.originId === b.originId &&
    a.starterLiveryId === b.starterLiveryId &&
    a.homeStationName === b.homeStationName &&
    a.flagshipName === b.flagshipName &&
    a.heraldry.primaryColor === b.heraldry.primaryColor &&
    a.heraldry.accentColor === b.heraldry.accentColor &&
    a.heraldry.emblemShape === b.heraldry.emblemShape &&
    a.heraldry.emblemIcon === b.heraldry.emblemIcon
  );
}

export function updatePlayerIdentity(
  state: UniverseState,
  patch: PlayerIdentityPatch,
): UniverseState {
  const current = sanitizePlayerIdentity(state.playerIdentity);
  const merged = {
    ...current,
    ...patch,
    heraldry: {
      ...current.heraldry,
      ...(patch.heraldry ?? {}),
    },
  };
  const next = sanitizePlayerIdentity(merged);
  if (areIdentitiesEqual(current, next)) {
    return state;
  }
  return {
    ...state,
    playerIdentity: next,
  };
}

/**
 * Formats a vessel name with the player's `[TAG]` transponder prefix without double-prefixing.
 */
export function formatTransponderShipName(
  identity: Pick<PlayerIdentity, 'shortCode'>,
  shipName: string,
): string {
  const tag = sanitizeShortCode(identity.shortCode);
  const trimmed = shipName.trim();
  if (!trimmed) return `[${tag}]`;
  const prefix = `[${tag}]`;
  if (trimmed.toUpperCase().startsWith(`${prefix.toUpperCase()} `)) {
    return `${prefix} ${trimmed.slice(prefix.length + 1).trim()}`;
  }
  if (trimmed.toUpperCase() === prefix.toUpperCase()) {
    return prefix;
  }
  return `${prefix} ${trimmed}`;
}

/**
 * Interpolates player identity tokens into an NPC enclave greeting template.
 * For legacy saved greetings with no tokens, replaces "traveler" with Commander name.
 */
export function formatNpcOutpostGreeting(
  rawGreeting: string,
  identity: PlayerIdentity,
): string {
  const clean = sanitizePlayerIdentity(identity);
  const polityLabel = getPolityTypeSpec(clean.polityType).label;
  const hasTokens =
    /\{(empireName|shortCode|commanderName|commanderCallsign|polityLabel)\}/.test(
      rawGreeting,
    );
  if (hasTokens) {
    return rawGreeting
      .replace(/\{empireName\}/g, clean.empireName)
      .replace(/\{shortCode\}/g, clean.shortCode)
      .replace(/\{commanderName\}/g, clean.commanderName)
      .replace(/\{commanderCallsign\}/g, clean.commanderCallsign)
      .replace(/\{polityLabel\}/g, polityLabel);
  }
  if (/\btraveler\b/i.test(rawGreeting)) {
    return rawGreeting.replace(
      /\btraveler\b/i,
      `Commander ${clean.commanderName}`,
    );
  }
  return rawGreeting;
}

/**
 * Formats a personalized Free Trader hail line referencing the player's transponder and commander.
 */
export function formatFreeTraderGreeting(
  captainName: string,
  identity: PlayerIdentity,
): string {
  const clean = sanitizePlayerIdentity(identity);
  const trimmedCaptain = captainName.trim();
  const speaker = trimmedCaptain.length > 0 ? trimmedCaptain : 'This vessel';
  return `${speaker} copies transponder [${clean.shortCode}] — safe lanes, Cmdr. ${clean.commanderName}. Care to trade?`;
}

export function resolvePlayerPrimaryColor(
  state: Pick<UniverseState, 'playerIdentity' | 'stationColors'>,
): string {
  return (
    normalizeHexColor(state.stationColors?.primaryColor) ??
    normalizeHexColor(state.playerIdentity?.heraldry?.primaryColor) ??
    DEFAULT_STATION_PRIMARY_COLOR
  );
}

// ============================================================================
// Deterministic Randomizers (SeededRng only — never Math.random())
// ============================================================================

const EMPIRE_ROOTS = [
  'Aethel',
  'Solstice',
  'Kestrel',
  'Meridian',
  'Astrid',
  'Caldera',
  'Vesper',
  'Orion',
  'Cinder',
  'Borealis',
  'Helion',
  'Cygnus',
  'Lumen',
  'Valen',
  'Drift',
  'Oakhaven',
  'Tarsis',
  'Kovar',
  'Sable',
  'Pelag',
  'Ardent',
  'Northstar',
  'Pyre',
  'Alcyon',
  'Valkor',
  'Trellis',
  'Opal',
  'Quasar',
  'Saffron',
  'Brimstone',
  'Ironwood',
  'Strata',
  'Zenith',
  'Kalyx',
  'Harbor',
  'Ember',
] as const;

const EMPIRE_EPITHETS = [
  'Outer-Rim',
  'Deep-Belt',
  'High-Orbit',
  'Far-Reach',
  'Voidline',
  'Starward',
  'Red-Shift',
  'Sunlit',
  'Cold-Core',
  'Long-Wake',
  'Driftborn',
  'Brightwater',
  'Iron-Keel',
  'Free-Vector',
] as const;

const POLITY_NAME_TEMPLATES: Record<
  PlayerPolityType,
  readonly ((root: string, epithet: string) => string)[]
> = {
  SURVEY_CHARTER: [
    (r) => `${r} Starway Charter`,
    (r) => `${r} Survey Charter`,
    (r) => `Charter of ${r}`,
    (r) => `${r} Wayfinders`,
    (_, e) => `${e} Survey Charter`,
  ],
  FREE_COMPACT: [
    (r) => `${r} Free Compact`,
    (r) => `${r} Vanguard`,
    (r) => `Compact of ${r}`,
    (r) => `${r} Recon Pact`,
    (_, e) => `${e} Compact`,
  ],
  FRONTIER_SYNDICATE: [
    (r) => `${r} Belt Syndicate`,
    (r) => `${r} Foundry Combine`,
    (r) => `${r} Extractors`,
    (r) => `${r} Ore Syndicate`,
    (_, e) => `${e} Syndicate`,
  ],
  MERCHANT_LINE: [
    (r) => `${r} Free Haulers`,
    (r) => `${r} Starline`,
    (r) => `${r} Freight Exchange`,
    (r) => `${r} Transit Line`,
    (_, e) => `${e} Haulers`,
  ],
  SCIENCE_DIRECTORATE: [
    (r) => `${r} Directorate`,
    (r) => `${r} Observatory`,
    (r) => `${r} Astrometry Corps`,
    (r) => `${r} Survey Institute`,
    (_, e) => `${e} Directorate`,
  ],
  INDEPENDENT_ENCLAVE: [
    (r) => `${r} Enclave`,
    (r) => `Free Hold of ${r}`,
    (r) => `${r} Bastion`,
    (r) => `${r} Reach Polity`,
    (_, e) => `${e} Enclave`,
  ],
  NOMAD_FLOTILLA: [
    (r) => `${r} Flotilla`,
    (r) => `${r} Void Salvors`,
    (r) => `${r} Drift Fleet`,
    (r) => `${r} Scrap Riders`,
    (_, e) => `${e} Flotilla`,
  ],
};

const COMMANDER_FIRST_NAMES = [
  'Mara',
  'Tovin',
  'Kira',
  'Soren',
  'Nadia',
  'Dax',
  'Hana',
  'Orin',
  'Talia',
  'Bram',
  'Juno',
  'Idris',
  'Cora',
  'Rylan',
  'Mina',
  'Cael',
  'Zara',
  'Marek',
  'Vesper',
  'Leif',
  'Sable',
  'Asha',
  'Niko',
  'Ren',
  'Freya',
  'Tomas',
] as const;

const COMMANDER_LAST_NAMES = [
  'Vance',
  'Kestrel',
  'Okafor',
  'Halvorsen',
  'Sato',
  'Reyes',
  'Morrow',
  'Lindqvist',
  'Kovacs',
  'Vane',
  'Chen',
  'Solis',
  'Thorne',
  'Bellar',
  'Strickland',
  'Kuroda',
  'Mercer',
  'Alvarez',
  'Ashford',
  'Olsen',
  'Dumont',
  'Takahashi',
  'Caldwell',
  'Novak',
  'Perrin',
  'Haddad',
] as const;

const COMMANDER_CALLSIGNS = [
  'WAYFINDER',
  'COMPASS',
  'VECTOR',
  'APHELION',
  'MERIDIAN',
  'KEEL',
  'BEACON',
  'DRIFT',
  'ANVIL',
  'PARALLAX',
  'TRANSIT',
  'SUNDANCER',
  'REDLINE',
  'STARLING',
  'JACKAL',
  'IRONCLAD',
  'QUARTZ',
  'CORONA',
  'TETHER',
  'RELAY',
  'PILOT',
  'HORIZON',
  'SLIPSTREAM',
  'CALIPER',
  'VOYAGER',
  'LANTERN',
  'CRUCIBLE',
  'OUTRIDER',
  'SONDER',
  'ZENITH',
] as const;

const ORIGIN_MOTTOS: Record<PlayerOriginId, readonly string[]> = {
  STARWAY_CHARTER: [
    'Chart the dark, keep the wake.',
    'Every blank hex waits for a beacon.',
    'Light the lanes for those who follow.',
    'Steady helm across uncharted stars.',
  ],
  RECON_VANGUARD: [
    'First eyes past the frontier.',
    'Fast burn, sharp sensors, clean exit.',
    'Map the ridge before the storm breaks.',
    'Out ahead of the charts.',
  ],
  BELT_SYNDICATE: [
    'Cut deep, refine clean, hold the seam.',
    'Stone pays honest wages to those who haul it.',
    'Forged from cold rock and hotter torches.',
    'Every belt hides a shipyard.',
  ],
  FREE_HAULERS: [
    'Keep the holds full and the lanes open.',
    'Fair weight, sharp jump, no wasted fuel.',
    'Cargo moves when promises hold.',
    'Open bays for any honest dock.',
  ],
  VOID_SALVAGERS: [
    'Nothing dies completely in the drift.',
    'Dead hulls still tell live stories.',
    'Cut loose what floats, leave what burns.',
    'Finders keep the core intact.',
  ],
  DARK_CORE: [
    'No registry. No wake. No witnesses.',
    'Silent burn, clean exit.',
    'Off-ledger ops beyond the frontier.',
    'Dark hulls hold the longest reach.',
  ],
};

const GENERAL_MOTTOS = [
  'We steer by our own stars.',
  'Small hull, wide sky.',
  'Leave every berth stronger than we found it.',
  'No border beyond reach.',
] as const;

const HOME_STATION_ROOTS = [
  'Helios',
  'Kestrel',
  'Meridian',
  'Solstice',
  'Vesper',
  'Alder',
  'Borealis',
  'Caldera',
  'Aether',
  'Northgate',
  'Cinder',
  'Halcyon',
  'Drift',
  'Tarsis',
  'Beacon',
  'Strata',
] as const;

const HOME_STATION_SUFFIXES = [
  'Anchorage',
  'Spire',
  'Bastion',
  'Reach',
  'Relay',
  'Station',
  'Dock',
  'Platform',
  'Depot',
  'Haven',
  'Watch',
  'Drydock',
] as const;

const FLAGSHIP_PREFIXES = [
  'CSS',
  'SV',
  'ISV',
  'MSV',
  'RV',
  'FCV',
] as const;

const FLAGSHIP_NAMES = [
  'Dawnrunner',
  'Silent Compass',
  'Far Meridian',
  'Amber Drift',
  'Iron Kestrel',
  'Northbound',
  'Bright Wake',
  'Cinder Star',
  'Cold Horizon',
  'Lantern Bearer',
  'Silver Keel',
  'Glass Vector',
  'Pale Beacon',
  'Sable Wing',
  'Red Current',
  'Deep Mariner',
  'Driftglass',
  'Starward Arc',
] as const;

function makeRng(seedInput: string | number, salt: string): SeededRng {
  return new SeededRng(hashStringToSeed(`${String(seedInput)}::${salt}`));
}

export function randomizeEmpireName(
  seedInput: string | number,
  polityType?: PlayerPolityType,
): { empireName: string; shortCode: string } {
  const rng = makeRng(seedInput, `EMPIRE_NAME::${polityType ?? 'ANY'}`);
  const effectivePolity =
    polityType ?? rng.pick(POLITY_TYPE_CATALOG).id;
  const templates = POLITY_NAME_TEMPLATES[effectivePolity];

  let candidate = 'Starway Charter';
  for (let attempt = 0; attempt < 8; attempt++) {
    const root = rng.pick(EMPIRE_ROOTS);
    const epithet = rng.pick(EMPIRE_EPITHETS);
    const rawName = rng.pick(templates)(root, epithet);
    const collapsed = collapseText(rawName, EMPIRE_NAME_MAX_LENGTH);
    if (rawName.length <= EMPIRE_NAME_MAX_LENGTH && collapsed.length > 0) {
      candidate = collapsed;
      break;
    }
    candidate = collapsed || candidate;
  }

  return {
    empireName: candidate,
    shortCode: deriveShortCode(candidate),
  };
}

export function randomizeCommander(seedInput: string | number): {
  commanderName: string;
  commanderCallsign: string;
} {
  const rng = makeRng(seedInput, 'COMMANDER');
  const first = rng.pick(COMMANDER_FIRST_NAMES);
  const last = rng.pick(COMMANDER_LAST_NAMES);
  const commanderName = collapseText(`${first} ${last}`, COMMANDER_NAME_MAX_LENGTH);
  const commanderCallsign = collapseText(
    rng.pick(COMMANDER_CALLSIGNS),
    COMMANDER_CALLSIGN_MAX_LENGTH,
  ).toUpperCase();
  return { commanderName, commanderCallsign };
}

export function randomizeMotto(
  seedInput: string | number,
  originId?: PlayerOriginId,
): string {
  const rng = makeRng(seedInput, `MOTTO::${originId ?? 'ANY'}`);
  const originPool = originId ? ORIGIN_MOTTOS[originId] : [];
  const pool =
    originPool.length > 0
      ? [...originPool, ...GENERAL_MOTTOS]
      : [
          ...ORIGIN_MOTTOS.STARWAY_CHARTER,
          ...ORIGIN_MOTTOS.RECON_VANGUARD,
          ...ORIGIN_MOTTOS.BELT_SYNDICATE,
          ...ORIGIN_MOTTOS.FREE_HAULERS,
          ...ORIGIN_MOTTOS.VOID_SALVAGERS,
          ...GENERAL_MOTTOS,
        ];
  return collapseText(rng.pick(pool), MOTTO_MAX_LENGTH);
}

export function randomizeHeraldry(seedInput: string | number): EmpireHeraldry {
  const rng = makeRng(seedInput, 'HERALDRY');
  const swatch = rng.pick(EMPIRE_COLOR_SWATCHES);
  return {
    primaryColor: swatch.primaryColor,
    accentColor: swatch.accentColor,
    emblemShape: rng.pick(EMBLEM_SHAPES).id,
    emblemIcon: rng.pick(EMBLEM_ICONS).id,
  };
}

export function randomizeHomeStationName(seedInput: string | number): string {
  const rng = makeRng(seedInput, 'HOME_STATION');
  const root = rng.pick(HOME_STATION_ROOTS);
  const suffix = rng.pick(HOME_STATION_SUFFIXES);
  return collapseText(`${root} ${suffix}`, HOME_STATION_NAME_MAX_LENGTH);
}

export function randomizeFlagshipName(seedInput: string | number): string {
  const rng = makeRng(seedInput, 'FLAGSHIP');
  const usePrefix = rng.chance(0.45);
  const baseName = rng.pick(FLAGSHIP_NAMES);
  const raw = usePrefix ? `${rng.pick(FLAGSHIP_PREFIXES)} ${baseName}` : baseName;
  return collapseText(raw, FLAGSHIP_NAME_MAX_LENGTH);
}

export function randomizePlayerIdentity(
  seedInput: string | number,
  options?: { originId?: PlayerOriginId },
): PlayerIdentity {
  const rng = makeRng(seedInput, 'FULL_IDENTITY');
  const origin =
    options?.originId && isValidPlayerOriginId(options.originId)
      ? getPlayerOriginMeta(options.originId)
      : rng.pick(PLAYER_ORIGIN_CATALOG.filter((o) => o.id !== 'DARK_CORE'));

  const polityType: PlayerPolityType = rng.chance(0.7)
    ? origin.defaultPolityType
    : rng.pick(POLITY_TYPE_CATALOG).id;

  const { empireName, shortCode } = randomizeEmpireName(
    `${String(seedInput)}::${origin.id}`,
    polityType,
  );
  const { commanderName, commanderCallsign } = randomizeCommander(
    `${String(seedInput)}::${origin.id}`,
  );
  const motto = randomizeMotto(`${String(seedInput)}::${origin.id}`, origin.id);
  const heraldry = randomizeHeraldry(`${String(seedInput)}::${origin.id}`);

  const starterLiveryIds = getStarterShipLiveryIds();
  const matchingSwatch = EMPIRE_COLOR_SWATCHES.find(
    (s) => s.primaryColor === heraldry.primaryColor,
  );
  const candidateLivery: ShipLiveryId = rng.chance(0.65)
    ? origin.suggestedLiveryId
    : matchingSwatch?.pairedLiveryId ?? rng.pick(starterLiveryIds);
  const starterLiveryId: ShipLiveryId = isStarterShipLiveryId(candidateLivery)
    ? candidateLivery
    : DEFAULT_SHIP_LIVERY_ID;

  return sanitizePlayerIdentity({
    empireName,
    shortCode,
    polityType,
    motto,
    commanderName,
    commanderCallsign,
    heraldry,
    originId: origin.id,
    starterLiveryId,
  });
}
