import { recordTreasuryTransaction } from './treasury';
import { StationSkinId, UniverseState } from '../types/universe';

export interface StationSkinStrobeAnchor {
  /** Normalized x offset relative to station drawRadius = 1. */
  x: number;
  /** Normalized y offset relative to station drawRadius = 1. */
  y: number;
  /** Color channel for player Home Station strobes. */
  kind: 'primary' | 'amber' | 'repair';
}

export interface StationSkinRunwayAnchor {
  from: { x: number; y: number };
  to: { x: number; y: number };
}

export interface StationSkinSpec {
  id: StationSkinId;
  name: string;
  subtitle: string;
  tagline: string;
  /** One-time Credit unlock cost (0 = unlocked by default). */
  costCredits: number;
  /** Gentle rotation rate (rad/s) for world rendering. */
  spinRate: number;
  /** Multiplier applied to base draw radius to keep visual footprints balanced. */
  drawRadiusMultiplier: number;
  /** Perimeter navigation strobe coordinates normalized to drawRadius = 1. */
  strobes: readonly StationSkinStrobeAnchor[];
  /** Approach runway guide lanes when rendered as an NPC enclave outpost. */
  npcRunways: readonly StationSkinRunwayAnchor[];
}

export const DEFAULT_STATION_SKIN_ID: StationSkinId = 'ORBITAL_RING';
export const STATION_SKIN_CREDIT_COST = 5_000;

export const STATION_SKIN_CATALOG: readonly StationSkinSpec[] = [
  {
    id: 'ORBITAL_RING',
    name: 'Orbital Ring Citadel',
    subtitle: 'Standard Frontier Architecture',
    tagline:
      'Classic circular habitat torus with eight radial docking spokes and balanced perimeter defenses.',
    costCredits: 0,
    spinRate: 0.14,
    drawRadiusMultiplier: 1.0,
    strobes: [
      { x: 0.94, y: 0, kind: 'primary' },
      { x: -0.94, y: 0, kind: 'primary' },
      { x: 0, y: -0.94, kind: 'amber' },
      { x: 0, y: 0.94, kind: 'repair' },
    ],
    npcRunways: [
      { from: { x: 0.96, y: 0 }, to: { x: 0.48, y: 0 } },
      { from: { x: -0.96, y: 0 }, to: { x: -0.48, y: 0 } },
    ],
  },
  {
    id: 'TRI_WING_BASTION',
    name: 'Tri-Wing Bastion',
    subtitle: 'Armored Fortress Architecture',
    tagline:
      'Three heavy swept-back fortress bastions radiating from a reinforced central citadel core.',
    costCredits: STATION_SKIN_CREDIT_COST,
    spinRate: 0.085,
    drawRadiusMultiplier: 1.06,
    strobes: [
      { x: 0, y: -0.92, kind: 'primary' },
      { x: 0.84, y: 0.46, kind: 'amber' },
      { x: -0.84, y: 0.46, kind: 'repair' },
    ],
    npcRunways: [
      { from: { x: 0, y: -0.9 }, to: { x: 0, y: -0.42 } },
      { from: { x: 0.78, y: 0.45 }, to: { x: 0.36, y: 0.21 } },
      { from: { x: -0.78, y: 0.45 }, to: { x: -0.36, y: 0.21 } },
    ],
  },
  {
    id: 'SOLAR_SPIRE',
    name: 'Astrometric Solar Spire',
    subtitle: 'Deep-Space Observatory Architecture',
    tagline:
      'Cruciform telemetry array with quad photovoltaic collector wings and cardinal subspace dishes.',
    costCredits: STATION_SKIN_CREDIT_COST,
    spinRate: 0.11,
    drawRadiusMultiplier: 1.08,
    strobes: [
      { x: 0.95, y: 0, kind: 'primary' },
      { x: -0.95, y: 0, kind: 'primary' },
      { x: 0, y: -0.95, kind: 'amber' },
      { x: 0, y: 0.95, kind: 'repair' },
    ],
    npcRunways: [
      { from: { x: 0, y: -0.88 }, to: { x: 0, y: -0.42 } },
      { from: { x: 0, y: 0.88 }, to: { x: 0, y: 0.42 } },
    ],
  },
];

const STATION_SKIN_BY_ID = new Map<StationSkinId, StationSkinSpec>(
  STATION_SKIN_CATALOG.map((spec) => [spec.id, spec]),
);

export function isValidStationSkinId(value: unknown): value is StationSkinId {
  return (
    typeof value === 'string' && STATION_SKIN_BY_ID.has(value as StationSkinId)
  );
}

export function sanitizeStationSkinId(raw: unknown): StationSkinId {
  return isValidStationSkinId(raw) ? raw : DEFAULT_STATION_SKIN_ID;
}

export function createInitialUnlockedStationSkins(): StationSkinId[] {
  return [DEFAULT_STATION_SKIN_ID];
}

export function sanitizeUnlockedStationSkins(
  raw: unknown,
  activeSkinId?: StationSkinId,
): StationSkinId[] {
  const unlocked = new Set<StationSkinId>([DEFAULT_STATION_SKIN_ID]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isValidStationSkinId(item)) {
        unlocked.add(item);
      }
    }
  }
  if (activeSkinId && isValidStationSkinId(activeSkinId)) {
    unlocked.add(activeSkinId);
  }
  return STATION_SKIN_CATALOG.filter((s) => unlocked.has(s.id)).map(
    (s) => s.id,
  );
}

export function getStationSkinSpec(skinId?: StationSkinId): StationSkinSpec {
  return (
    (skinId ? STATION_SKIN_BY_ID.get(skinId) : undefined) ??
    STATION_SKIN_CATALOG[0]
  );
}

export function resolveActiveStationSkinId(
  state: Pick<UniverseState, 'activeStationSkinId'>,
): StationSkinId {
  return sanitizeStationSkinId(state.activeStationSkinId);
}

export function isStationSkinUnlocked(
  state: Pick<UniverseState, 'unlockedStationSkins'>,
  skinId: StationSkinId,
): boolean {
  if (skinId === DEFAULT_STATION_SKIN_ID) return true;
  return (state.unlockedStationSkins ?? []).includes(skinId);
}

export interface StationSkinPurchaseResult {
  purchased: boolean;
  reason?: 'INVALID_SKIN' | 'ALREADY_OWNED' | 'INSUFFICIENT_CREDITS';
  nextState: UniverseState;
  creditsSpent: number;
}

/**
 * Purchases a Home Station architecture skin with Credits, permanently unlocks it,
 * and equips it immediately.
 */
export function purchaseStationSkin(
  state: UniverseState,
  skinId: StationSkinId,
): StationSkinPurchaseResult {
  if (!isValidStationSkinId(skinId)) {
    return {
      purchased: false,
      reason: 'INVALID_SKIN',
      nextState: state,
      creditsSpent: 0,
    };
  }

  const unlocked = sanitizeUnlockedStationSkins(
    state.unlockedStationSkins,
    state.activeStationSkinId,
  );
  if (unlocked.includes(skinId)) {
    return {
      purchased: false,
      reason: 'ALREADY_OWNED',
      nextState: state,
      creditsSpent: 0,
    };
  }

  const spec = getStationSkinSpec(skinId);
  if (state.credits < spec.costCredits) {
    return {
      purchased: false,
      reason: 'INSUFFICIENT_CREDITS',
      nextState: state,
      creditsSpent: 0,
    };
  }

  const nextUnlocked = sanitizeUnlockedStationSkins([...unlocked, skinId], skinId);
  const nextState = recordTreasuryTransaction(
    {
      ...state,
      credits: Math.max(0, state.credits - spec.costCredits),
      unlockedStationSkins: nextUnlocked,
      activeStationSkinId: skinId,
    },
    {
      category: 'PURCHASE',
      amount: -spec.costCredits,
      description: `Station hull livery: ${spec.name}`,
    },
  );

  return {
    purchased: true,
    creditsSpent: spec.costCredits,
    nextState,
  };
}

export interface StationSkinEquipResult {
  equipped: boolean;
  reason?: 'INVALID_SKIN' | 'LOCKED' | 'ALREADY_EQUIPPED';
  nextState: UniverseState;
}

/**
 * Equips an already-unlocked Home Station architecture skin for free.
 */
export function equipStationSkin(
  state: UniverseState,
  skinId: StationSkinId,
): StationSkinEquipResult {
  if (!isValidStationSkinId(skinId)) {
    return {
      equipped: false,
      reason: 'INVALID_SKIN',
      nextState: state,
    };
  }

  const unlocked = sanitizeUnlockedStationSkins(
    state.unlockedStationSkins,
    state.activeStationSkinId,
  );
  if (!unlocked.includes(skinId)) {
    return {
      equipped: false,
      reason: 'LOCKED',
      nextState: state,
    };
  }

  const current = resolveActiveStationSkinId(state);
  if (current === skinId) {
    return {
      equipped: false,
      reason: 'ALREADY_EQUIPPED',
      nextState: state,
    };
  }

  return {
    equipped: true,
    nextState: {
      ...state,
      unlockedStationSkins: unlocked,
      activeStationSkinId: skinId,
    },
  };
}
