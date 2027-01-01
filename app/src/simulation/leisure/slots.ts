import type {
  CasinoSymbolId,
  CasinoSymbolSpec,
  SlotSpinOutcome,
  SlotWinTier,
  UniverseState,
} from '../../types/universe';
import { hashStringToSeed, SeededRng } from '../prng';
import {
  createInitialLeisureState,
  DEFAULT_SLOTS_JACKPOT_POOL,
} from './leisureState';

export const SLOT_BET_TIERS = [10, 25, 100, 250] as const;
export type SlotBetTier = (typeof SLOT_BET_TIERS)[number];

export const SLOTS_JACKPOT_BASE_POOL = DEFAULT_SLOTS_JACKPOT_POOL;
export const SLOTS_JACKPOT_CONTRIBUTION_RATE = 0.08;

export const CASINO_SYMBOL_ORDER: readonly CasinoSymbolId[] = [
  'VOID_CROWN',
  'SUPERNOVA_7',
  'HYPERION_BAR',
  'AETHER_CRYSTAL',
  'NEBULA_CHERRY',
  'CREDIT_CHIP',
];

export const CASINO_SYMBOL_SPECS: Readonly<
  Record<CasinoSymbolId, CasinoSymbolSpec>
> = {
  VOID_CROWN: {
    id: 'VOID_CROWN',
    name: 'Void Crown',
    shortLabel: 'Crown',
    accentHex: '#FBBF24',
    glowRgb: '251, 191, 36',
    tier: 6,
    reelWeight: 1,
    tripleMultiplier: 100,
    pairMultiplier: 4,
  },
  SUPERNOVA_7: {
    id: 'SUPERNOVA_7',
    name: 'Supernova 7',
    shortLabel: 'Nova 7',
    accentHex: '#F472B6',
    glowRgb: '244, 114, 182',
    tier: 5,
    reelWeight: 2,
    tripleMultiplier: 25,
    pairMultiplier: 2.5,
  },
  HYPERION_BAR: {
    id: 'HYPERION_BAR',
    name: 'Hyperion Bar',
    shortLabel: 'Bar',
    accentHex: '#F59E0B',
    glowRgb: '245, 158, 11',
    tier: 4,
    reelWeight: 3,
    tripleMultiplier: 12,
    pairMultiplier: 1.8,
  },
  AETHER_CRYSTAL: {
    id: 'AETHER_CRYSTAL',
    name: 'Aether Crystal',
    shortLabel: 'Crystal',
    accentHex: '#22D3EE',
    glowRgb: '34, 211, 238',
    tier: 3,
    reelWeight: 5,
    tripleMultiplier: 7,
    pairMultiplier: 1.4,
  },
  NEBULA_CHERRY: {
    id: 'NEBULA_CHERRY',
    name: 'Nebula Cherry',
    shortLabel: 'Cherry',
    accentHex: '#EC4899',
    glowRgb: '236, 72, 153',
    tier: 2,
    reelWeight: 6,
    tripleMultiplier: 5,
    pairMultiplier: 1.2,
  },
  CREDIT_CHIP: {
    id: 'CREDIT_CHIP',
    name: 'Credit Chip',
    shortLabel: 'Chip',
    accentHex: '#38BDF8',
    glowRgb: '56, 189, 248',
    tier: 1,
    reelWeight: 7,
    tripleMultiplier: 3,
    pairMultiplier: 1.0,
  },
};

export function isValidCasinoSymbolId(value: unknown): value is CasinoSymbolId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(CASINO_SYMBOL_SPECS, value)
  );
}

export function getCasinoSymbolByIndex(index: number): CasinoSymbolId {
  const safe =
    ((Math.trunc(index) % CASINO_SYMBOL_ORDER.length) +
      CASINO_SYMBOL_ORDER.length) %
    CASINO_SYMBOL_ORDER.length;
  return CASINO_SYMBOL_ORDER[safe];
}

export function getCasinoSymbolIndex(symbolId: CasinoSymbolId): number {
  const idx = CASINO_SYMBOL_ORDER.indexOf(symbolId);
  return idx >= 0 ? idx : 0;
}

/**
 * Deterministic 24-stop weighted reel strip shared across the 3 slot reels.
 */
export const WEIGHTED_SLOT_REEL_STRIP: readonly CasinoSymbolId[] = (() => {
  const strip: CasinoSymbolId[] = [];
  for (const symId of CASINO_SYMBOL_ORDER) {
    const weight = CASINO_SYMBOL_SPECS[symId].reelWeight;
    for (let i = 0; i < weight; i++) {
      strip.push(symId);
    }
  }
  return strip;
})();

export function isValidSlotBetTier(amount: number): amount is SlotBetTier {
  return (SLOT_BET_TIERS as readonly number[]).includes(amount);
}

/**
 * Pure paytable evaluator for a 3-reel stop combination against a bet tier and
 * current progressive jackpot pool.
 */
export function evaluateSlotSpinReels(
  reels: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId],
  betAmount: number,
  progressiveJackpotPool: number,
  spinIndex: number,
): SlotSpinOutcome {
  const [r0, r1, r2] = reels;
  const safePool = Math.max(SLOTS_JACKPOT_BASE_POOL, Math.floor(progressiveJackpotPool));

  // 3-of-a-kind
  if (r0 === r1 && r1 === r2) {
    const spec = CASINO_SYMBOL_SPECS[r0];
    const hitJackpot = r0 === 'VOID_CROWN';
    const payoutCredits = hitJackpot
      ? Math.max(Math.round(betAmount * spec.tripleMultiplier), safePool)
      : Math.round(betAmount * spec.tripleMultiplier);
    const winTier: SlotWinTier = hitJackpot ? 'JACKPOT' : 'TRIPLE';
    return {
      reels,
      betAmount,
      payoutCredits,
      netDelta: payoutCredits - betAmount,
      winTier,
      winningSymbol: r0,
      matchingReelIndices: [0, 1, 2],
      hitJackpot,
      jackpotPoolAfter: hitJackpot ? SLOTS_JACKPOT_BASE_POOL : safePool,
      spinIndex,
    };
  }

  // 2-of-a-kind (any two matching reels on the center payline)
  let pairSymbol: CasinoSymbolId | null = null;
  let matchingReelIndices: number[] = [];
  if (r0 === r1) {
    pairSymbol = r0;
    matchingReelIndices = [0, 1];
  } else if (r1 === r2) {
    pairSymbol = r1;
    matchingReelIndices = [1, 2];
  } else if (r0 === r2) {
    pairSymbol = r0;
    matchingReelIndices = [0, 2];
  }

  if (pairSymbol) {
    const spec = CASINO_SYMBOL_SPECS[pairSymbol];
    const payoutCredits = Math.round(betAmount * spec.pairMultiplier);
    return {
      reels,
      betAmount,
      payoutCredits,
      netDelta: payoutCredits - betAmount,
      winTier: 'PAIR',
      winningSymbol: pairSymbol,
      matchingReelIndices,
      hitJackpot: false,
      jackpotPoolAfter: safePool,
      spinIndex,
    };
  }

  return {
    reels,
    betAmount,
    payoutCredits: 0,
    netDelta: -betAmount,
    winTier: 'NONE',
    winningSymbol: null,
    matchingReelIndices: [],
    hitJackpot: false,
    jackpotPoolAfter: safePool,
    spinIndex,
  };
}

export interface SlotSpinActionResult {
  ok: boolean;
  state: UniverseState;
  outcome?: SlotSpinOutcome;
  reason?: 'INVALID_BET' | 'INSUFFICIENT_CREDITS';
}

/**
 * Executes one deterministic Galactic Slots spin, deducting the wager from
 * `state.credits`, feeding the progressive Grand Jackpot pool, crediting any
 * payout immediately, and updating `leisureState` lifetime stats.
 */
export function spinLeisureSlots(
  state: UniverseState,
  stationId: string,
  betAmount: number,
  forcedReels?: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId],
): SlotSpinActionResult {
  if (!isValidSlotBetTier(betAmount)) {
    return { ok: false, state, reason: 'INVALID_BET' };
  }
  if (state.credits < betAmount) {
    return { ok: false, state, reason: 'INSUFFICIENT_CREDITS' };
  }

  const leisure = state.leisureState ?? createInitialLeisureState();
  const nextSpinIndex = (leisure.slotsSpinCount ?? 0) + 1;
  const jackpotContribution = Math.max(
    1,
    Math.round(betAmount * SLOTS_JACKPOT_CONTRIBUTION_RATE),
  );
  const currentPool =
    Math.max(SLOTS_JACKPOT_BASE_POOL, Math.floor(leisure.slotsJackpotPool ?? SLOTS_JACKPOT_BASE_POOL)) +
    jackpotContribution;

  let reels: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId];
  if (forcedReels) {
    reels = forcedReels;
  } else {
    const seed = hashStringToSeed(
      `${state.globalSeed}|SLOTS|${stationId}|${nextSpinIndex}`,
    );
    const rng = new SeededRng(seed);
    reels = [
      rng.pick(WEIGHTED_SLOT_REEL_STRIP),
      rng.pick(WEIGHTED_SLOT_REEL_STRIP),
      rng.pick(WEIGHTED_SLOT_REEL_STRIP),
    ];
  }

  const outcome = evaluateSlotSpinReels(
    reels,
    betAmount,
    currentPool,
    nextSpinIndex,
  );

  const nextCredits = Math.max(0, state.credits - betAmount + outcome.payoutCredits);
  const nextState: UniverseState = {
    ...state,
    credits: nextCredits,
    leisureState: {
      ...leisure,
      slotsJackpotPool: outcome.jackpotPoolAfter,
      slotsSpinCount: nextSpinIndex,
      totalCreditsWagered: leisure.totalCreditsWagered + betAmount,
      totalCreditsWon: leisure.totalCreditsWon + outcome.payoutCredits,
    },
  };

  return {
    ok: true,
    state: nextState,
    outcome,
  };
}
