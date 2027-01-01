import type {
  CasinoSymbolId,
  LeisureLotteryTicket,
  LeisureState,
  LotteryDrawNotificationEvent,
  LotteryDrawResult,
  QuickDrawScratchOutcome,
  UniverseState,
} from '../../types/universe';
import { hashStringToSeed, SeededRng } from '../prng';
import {
  createInitialLeisureState,
  DEFAULT_LOTTERY_JACKPOT_POOL,
} from './leisureState';
import {
  CASINO_SYMBOL_ORDER,
  getCasinoSymbolByIndex,
  getCasinoSymbolIndex,
  isValidCasinoSymbolId,
} from './slots';

export const LOTTERY_DRAW_INTERVAL_SECONDS = 300;
export const LOTTERY_TICKET_COST = 50;
export const QUICK_DRAW_COST = 25;
export const MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW = 10;
export const LOTTERY_SEQUENCE_LENGTH = 4;

export const LOTTERY_JACKPOT_BASE_POOL = DEFAULT_LOTTERY_JACKPOT_POOL;
export const LOTTERY_TICKET_JACKPOT_CONTRIBUTION = 35;
export const LOTTERY_ROLLOVER_BONUS = 250;

export const LOTTERY_GRAND_DRAW_PAYOUTS = {
  MATCH_2: 150,
  MATCH_3: 1250,
} as const;

export const QUICK_DRAW_PAYOUTS = {
  MATCH_2: 100,
  MATCH_3: 450,
  MATCH_4: 4000,
} as const;

export const MAX_RECENT_LOTTERY_DRAWS = 5;
export const MAX_STORED_RESOLVED_TICKETS = 24;

export type LotterySymbolSequence = [
  CasinoSymbolId,
  CasinoSymbolId,
  CasinoSymbolId,
  CasinoSymbolId,
];

/**
 * Current open Galactic Grand Draw number for a given worldTime.
 * Draw #1 closes and resolves at worldTime = 300, Draw #2 at 600, etc.
 */
export function getCurrentLotteryDrawNumber(worldTime: number): number {
  const safeTime = Number.isFinite(worldTime) ? Math.max(0, worldTime) : 0;
  return Math.floor(safeTime / LOTTERY_DRAW_INTERVAL_SECONDS) + 1;
}

export function getNextLotteryDrawWorldTime(worldTime: number): number {
  return getCurrentLotteryDrawNumber(worldTime) * LOTTERY_DRAW_INTERVAL_SECONDS;
}

export function getSecondsUntilNextLotteryDraw(worldTime: number): number {
  const safeTime = Number.isFinite(worldTime) ? Math.max(0, worldTime) : 0;
  const rem =
    LOTTERY_DRAW_INTERVAL_SECONDS - (safeTime % LOTTERY_DRAW_INTERVAL_SECONDS);
  return rem <= 0 ? LOTTERY_DRAW_INTERVAL_SECONDS : rem;
}

export function isValidLotterySequence(
  symbols: unknown,
): symbols is LotterySymbolSequence {
  return (
    Array.isArray(symbols) &&
    symbols.length === LOTTERY_SEQUENCE_LENGTH &&
    symbols.every((s) => isValidCasinoSymbolId(s))
  );
}

/**
 * Resolves a ticket's 4-symbol sequence, falling back seamlessly to its legacy
 * numeric indices if loaded from an older save.
 */
export function getTicketSymbols(
  ticket: LeisureLotteryTicket,
): LotterySymbolSequence {
  if (isValidLotterySequence(ticket.symbols)) {
    return ticket.symbols;
  }
  return [
    getCasinoSymbolByIndex(ticket.numbers[0] ?? 0),
    getCasinoSymbolByIndex(ticket.numbers[1] ?? 1),
    getCasinoSymbolByIndex(ticket.numbers[2] ?? 2),
    getCasinoSymbolByIndex(ticket.numbers[3] ?? 3),
  ];
}

/**
 * Deterministically draws the 4 winning neon symbols for a galaxy-wide draw number.
 */
export function drawLotteryWinningSymbols(
  globalSeed: string,
  drawNumber: number,
): LotterySymbolSequence {
  const seed = hashStringToSeed(`${globalSeed}|GALACTIC_LOTTERY|DRAW|${drawNumber}`);
  const rng = new SeededRng(seed);
  return [
    rng.pick(CASINO_SYMBOL_ORDER),
    rng.pick(CASINO_SYMBOL_ORDER),
    rng.pick(CASINO_SYMBOL_ORDER),
    rng.pick(CASINO_SYMBOL_ORDER),
  ];
}

/**
 * Generates a deterministic Quick Pick 4-symbol sequence.
 */
export function generateQuickPickSymbols(
  globalSeed: string,
  nonce: number,
): LotterySymbolSequence {
  const seed = hashStringToSeed(`${globalSeed}|LOTTERY_QUICK_PICK|${nonce}`);
  const rng = new SeededRng(seed);
  return [
    rng.pick(CASINO_SYMBOL_ORDER),
    rng.pick(CASINO_SYMBOL_ORDER),
    rng.pick(CASINO_SYMBOL_ORDER),
    rng.pick(CASINO_SYMBOL_ORDER),
  ];
}

/**
 * Computes exact-slot matches between a ticket's 4 symbols and the drawn sequence.
 */
export function evaluateLotteryMatch(
  picked: LotterySymbolSequence,
  winning: LotterySymbolSequence,
): { matchedCount: number; matchedIndices: number[] } {
  const matchedIndices: number[] = [];
  for (let i = 0; i < LOTTERY_SEQUENCE_LENGTH; i++) {
    if (picked[i] === winning[i]) {
      matchedIndices.push(i);
    }
  }
  return {
    matchedCount: matchedIndices.length,
    matchedIndices,
  };
}

export interface BuyLotteryTicketResult {
  ok: boolean;
  state: UniverseState;
  ticket?: LeisureLotteryTicket;
  reason?: 'INVALID_SYMBOLS' | 'INSUFFICIENT_CREDITS' | 'MAX_TICKETS_REACHED';
}

/**
 * Purchases one 50 Cr Galactic Grand Draw ticket for the current open draw.
 */
export function buyLotteryTicket(
  state: UniverseState,
  stationId: string,
  secKey: string,
  symbols: LotterySymbolSequence,
): BuyLotteryTicketResult {
  if (!isValidLotterySequence(symbols)) {
    return { ok: false, state, reason: 'INVALID_SYMBOLS' };
  }
  if (state.credits < LOTTERY_TICKET_COST) {
    return { ok: false, state, reason: 'INSUFFICIENT_CREDITS' };
  }

  const leisure = state.leisureState ?? createInitialLeisureState();
  const drawNumber = getCurrentLotteryDrawNumber(state.worldTime);
  const activeForDraw = leisure.lotteryTickets.filter(
    (t) => !t.resolved && t.drawNumber === drawNumber,
  );
  if (activeForDraw.length >= MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW) {
    return { ok: false, state, reason: 'MAX_TICKETS_REACHED' };
  }

  const ticket: LeisureLotteryTicket = {
    id: `lotto-${drawNumber}-${activeForDraw.length + 1}-${Math.floor(state.worldTime * 100)}`,
    stationId,
    sectorKey: secKey,
    numbers: symbols.map(getCasinoSymbolIndex),
    symbols: [...symbols] as LotterySymbolSequence,
    purchasedAtWorldTime: Math.max(0, state.worldTime),
    drawNumber,
    resolved: false,
    payoutCredits: 0,
  };

  const currentPool = Math.max(
    LOTTERY_JACKPOT_BASE_POOL,
    Math.floor(leisure.lotteryJackpotPool ?? LOTTERY_JACKPOT_BASE_POOL),
  );

  const nextState: UniverseState = {
    ...state,
    credits: state.credits - LOTTERY_TICKET_COST,
    leisureState: {
      ...leisure,
      lotteryTickets: [...leisure.lotteryTickets, ticket],
      lotteryJackpotPool: currentPool + LOTTERY_TICKET_JACKPOT_CONTRIBUTION,
      totalCreditsWagered: leisure.totalCreditsWagered + LOTTERY_TICKET_COST,
    },
  };

  return {
    ok: true,
    state: nextState,
    ticket,
  };
}

export interface QuickDrawScratchResult {
  ok: boolean;
  state: UniverseState;
  outcome?: QuickDrawScratchOutcome;
  reason?: 'INVALID_SYMBOLS' | 'INSUFFICIENT_CREDITS';
}

/**
 * Instant 25 Cr Quick-Draw Scratch/Keno play so players can test their luck
 * immediately without waiting for the 300s Galactic Grand Draw timer.
 */
export function playQuickDrawScratch(
  state: UniverseState,
  stationId: string,
  pickedSymbols: LotterySymbolSequence,
  forcedDrawnSymbols?: LotterySymbolSequence,
): QuickDrawScratchResult {
  if (!isValidLotterySequence(pickedSymbols)) {
    return { ok: false, state, reason: 'INVALID_SYMBOLS' };
  }
  if (state.credits < QUICK_DRAW_COST) {
    return { ok: false, state, reason: 'INSUFFICIENT_CREDITS' };
  }

  const leisure = state.leisureState ?? createInitialLeisureState();
  const nextCount = (leisure.quickDrawCount ?? 0) + 1;

  let drawnSymbols: LotterySymbolSequence;
  if (forcedDrawnSymbols) {
    drawnSymbols = forcedDrawnSymbols;
  } else {
    const seed = hashStringToSeed(
      `${state.globalSeed}|QUICK_DRAW|${stationId}|${nextCount}`,
    );
    const rng = new SeededRng(seed);
    drawnSymbols = [
      rng.pick(CASINO_SYMBOL_ORDER),
      rng.pick(CASINO_SYMBOL_ORDER),
      rng.pick(CASINO_SYMBOL_ORDER),
      rng.pick(CASINO_SYMBOL_ORDER),
    ];
  }

  const { matchedCount, matchedIndices } = evaluateLotteryMatch(
    pickedSymbols,
    drawnSymbols,
  );

  let payoutCredits = 0;
  if (matchedCount === 4) {
    payoutCredits = QUICK_DRAW_PAYOUTS.MATCH_4;
  } else if (matchedCount === 3) {
    payoutCredits = QUICK_DRAW_PAYOUTS.MATCH_3;
  } else if (matchedCount === 2) {
    payoutCredits = QUICK_DRAW_PAYOUTS.MATCH_2;
  }

  const outcome: QuickDrawScratchOutcome = {
    pickedSymbols: [...pickedSymbols] as LotterySymbolSequence,
    drawnSymbols,
    matchedIndices,
    matchedCount,
    costCredits: QUICK_DRAW_COST,
    payoutCredits,
    netDelta: payoutCredits - QUICK_DRAW_COST,
  };

  const nextState: UniverseState = {
    ...state,
    credits: Math.max(0, state.credits - QUICK_DRAW_COST + payoutCredits),
    leisureState: {
      ...leisure,
      quickDrawCount: nextCount,
      totalCreditsWagered: leisure.totalCreditsWagered + QUICK_DRAW_COST,
      totalCreditsWon: leisure.totalCreditsWon + payoutCredits,
    },
  };

  return {
    ok: true,
    state: nextState,
    outcome,
  };
}

export interface LotteryTickResult {
  leisureState: LeisureState;
  creditsEarned: number;
  eventCounter: number;
  lastLotteryDrawEvent: LotteryDrawNotificationEvent | null;
}

/**
 * Checks whether `worldTime` has crossed one or more 300s Galactic Grand Draw
 * boundaries. O(1) fast-path when no draw boundary has been crossed.
 */
export function tickLotteryDraws(params: {
  globalSeed: string;
  leisureState: LeisureState;
  worldTime: number;
  eventCounter: number;
  lastLotteryDrawEvent: LotteryDrawNotificationEvent | null;
  forcedWinningSymbolsByDraw?: Record<number, LotterySymbolSequence>;
}): LotteryTickResult {
  const {
    globalSeed,
    leisureState,
    worldTime,
    forcedWinningSymbolsByDraw,
  } = params;
  let { eventCounter, lastLotteryDrawEvent } = params;

  const latestCompletedDraw = Math.floor(
    Math.max(0, worldTime) / LOTTERY_DRAW_INTERVAL_SECONDS,
  );
  const lastResolved = leisureState.lastResolvedDrawNumber ?? 0;

  if (latestCompletedDraw <= lastResolved) {
    return {
      leisureState,
      creditsEarned: 0,
      eventCounter,
      lastLotteryDrawEvent,
    };
  }

  // Cap catch-up window to avoid massive loops if time jumped far ahead (e.g., admin skip)
  const startDraw = Math.max(lastResolved + 1, latestCompletedDraw - 10);
  let jackpotPool = Math.max(
    LOTTERY_JACKPOT_BASE_POOL,
    Math.floor(leisureState.lotteryJackpotPool ?? LOTTERY_JACKPOT_BASE_POOL),
  );
  let totalCreditsEarned = 0;
  let nextTickets = leisureState.lotteryTickets;
  let ticketsCloned = false;
  let recentDraws: LotteryDrawResult[] = [
    ...(leisureState.recentLotteryDraws ?? []),
  ];

  // Also ensure any older unresolved tickets (if startDraw skipped ahead) get resolved on their draw
  const pendingDrawNumbers = new Set<number>();
  for (const ticket of leisureState.lotteryTickets) {
    if (!ticket.resolved && ticket.drawNumber <= latestCompletedDraw) {
      pendingDrawNumbers.add(ticket.drawNumber);
    }
  }
  for (let d = startDraw; d <= latestCompletedDraw; d++) {
    pendingDrawNumbers.add(d);
  }
  const drawsToResolve = Array.from(pendingDrawNumbers).sort((a, b) => a - b);

  for (const drawNum of drawsToResolve) {
    const winningSymbols =
      forcedWinningSymbolsByDraw?.[drawNum] ??
      drawLotteryWinningSymbols(globalSeed, drawNum);
    const poolAtDraw = jackpotPool;
    let ticketsChecked = 0;
    let winningTicketsCount = 0;
    let bestMatchCount = 0;
    let drawPayoutCredits = 0;
    let hitGrandJackpot = false;

    for (let i = 0; i < nextTickets.length; i++) {
      const ticket = nextTickets[i];
      if (ticket.resolved || ticket.drawNumber !== drawNum) continue;

      if (!ticketsCloned) {
        nextTickets = nextTickets.map((t) => ({ ...t }));
        ticketsCloned = true;
      }

      ticketsChecked += 1;
      const picked = getTicketSymbols(ticket);
      const { matchedCount, matchedIndices } = evaluateLotteryMatch(
        picked,
        winningSymbols,
      );
      if (matchedCount > bestMatchCount) {
        bestMatchCount = matchedCount;
      }

      let payout = 0;
      if (matchedCount === 4) {
        payout = hitGrandJackpot ? LOTTERY_JACKPOT_BASE_POOL : poolAtDraw;
        hitGrandJackpot = true;
      } else if (matchedCount === 3) {
        payout = LOTTERY_GRAND_DRAW_PAYOUTS.MATCH_3;
      } else if (matchedCount === 2) {
        payout = LOTTERY_GRAND_DRAW_PAYOUTS.MATCH_2;
      }

      if (payout > 0) {
        winningTicketsCount += 1;
        drawPayoutCredits += payout;
      }

      nextTickets[i] = {
        ...nextTickets[i],
        resolved: true,
        matchedCount,
        matchedIndices,
        payoutCredits: payout,
      };
    }

    totalCreditsEarned += drawPayoutCredits;

    if (hitGrandJackpot) {
      jackpotPool = LOTTERY_JACKPOT_BASE_POOL;
    } else {
      jackpotPool += LOTTERY_ROLLOVER_BONUS;
    }

    const summary: LotteryDrawResult = {
      drawNumber: drawNum,
      resolvedAtWorldTime: drawNum * LOTTERY_DRAW_INTERVAL_SECONDS,
      winningSymbols,
      jackpotPoolAtDraw: poolAtDraw,
      ticketsChecked,
      winningTicketsCount,
      bestMatchCount,
      totalPayoutCredits: drawPayoutCredits,
      hitGrandJackpot,
    };
    recentDraws = [summary, ...recentDraws].slice(0, MAX_RECENT_LOTTERY_DRAWS);

    // Emit notification event whenever the player held at least one ticket in this draw
    if (ticketsChecked > 0) {
      eventCounter += 1;
      lastLotteryDrawEvent = {
        id: eventCounter,
        drawNumber: drawNum,
        winningSymbols,
        winningTicketsCount,
        totalPayoutCredits: drawPayoutCredits,
        bestMatchCount,
        hitGrandJackpot,
      };
    }
  }

  // Keep all unresolved tickets + up to MAX_STORED_RESOLVED_TICKETS newest resolved tickets
  if (ticketsCloned) {
    const unresolved = nextTickets.filter((t) => !t.resolved);
    const resolved = nextTickets
      .filter((t) => t.resolved)
      .slice(-MAX_STORED_RESOLVED_TICKETS);
    nextTickets = [...resolved, ...unresolved];
  }

  return {
    leisureState: {
      ...leisureState,
      lotteryTickets: nextTickets,
      recentLotteryDraws: recentDraws,
      lastResolvedDrawNumber: latestCompletedDraw,
      lotteryJackpotPool: jackpotPool,
      totalCreditsWon: leisureState.totalCreditsWon + totalCreditsEarned,
    },
    creditsEarned: totalCreditsEarned,
    eventCounter,
    lastLotteryDrawEvent,
  };
}
