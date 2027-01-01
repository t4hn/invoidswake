import {
  StationDeckLevel,
  TreasuryState,
  TreasuryTransaction,
  TreasuryTransactionCategory,
  UniverseState,
} from '../types/universe';
import { getStationDeckLevel } from './stationModifiers';

export const MAX_TREASURY_LEDGER_ENTRIES = 100;
export const MAX_CATCHUP_INTEREST_DAYS = 30;

export const TREASURY_DAILY_INTEREST_RATES: Readonly<Record<StationDeckLevel, number>> = {
  0: 0,
  1: 0.02, // 2.0% daily (Mk I)
  2: 0.035, // 3.5% daily (Mk II)
  3: 0.05, // 5.0% daily (Mk III)
};

export function getDailyInterestRateForDeckLevel(level: StationDeckLevel): number {
  return TREASURY_DAILY_INTEREST_RATES[level] ?? 0;
}

export function getLocalCalendarDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseCalendarDateKeyUtcMs(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

export function createInitialTreasuryState(): TreasuryState {
  return {
    depositedCredits: 0,
    lastInterestDateKey: null,
    totalInterestEarned: 0,
    lastInterestPayout: 0,
    ledger: [],
  };
}

export function sanitizeTreasuryState(raw: unknown): TreasuryState {
  if (!raw || typeof raw !== 'object') {
    return createInitialTreasuryState();
  }
  const obj = raw as Partial<TreasuryState>;
  const depositedCredits =
    typeof obj.depositedCredits === 'number' && Number.isFinite(obj.depositedCredits)
      ? Math.max(0, Math.floor(obj.depositedCredits))
      : 0;
  const lastInterestDateKey =
    typeof obj.lastInterestDateKey === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(obj.lastInterestDateKey)
      ? obj.lastInterestDateKey
      : null;
  const totalInterestEarned =
    typeof obj.totalInterestEarned === 'number' &&
    Number.isFinite(obj.totalInterestEarned)
      ? Math.max(0, Math.floor(obj.totalInterestEarned))
      : 0;
  const lastInterestPayout =
    typeof obj.lastInterestPayout === 'number' &&
    Number.isFinite(obj.lastInterestPayout)
      ? Math.max(0, Math.floor(obj.lastInterestPayout))
      : 0;
  const ledger: TreasuryTransaction[] = Array.isArray(obj.ledger)
    ? obj.ledger
        .filter(
          (entry): entry is TreasuryTransaction =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            typeof entry.id === 'string' &&
            typeof entry.timestampMs === 'number' &&
            typeof entry.category === 'string' &&
            typeof entry.amount === 'number' &&
            typeof entry.description === 'string',
        )
        .slice(0, MAX_TREASURY_LEDGER_ENTRIES)
    : [];

  return {
    depositedCredits,
    lastInterestDateKey,
    totalInterestEarned,
    lastInterestPayout,
    ledger,
  };
}

export function recordTreasuryTransaction(
  state: UniverseState,
  params: {
    category: TreasuryTransactionCategory;
    amount: number;
    description: string;
    timestampMs?: number;
  },
): UniverseState {
  const treasury = state.treasury ?? createInitialTreasuryState();
  const timestampMs = params.timestampMs ?? Date.now();
  const entry: TreasuryTransaction = {
    id: `tx-${timestampMs}-${Math.random().toString(36).slice(2, 8)}`,
    timestampMs,
    category: params.category,
    amount: Math.round(params.amount),
    balanceAfter: Math.max(0, Math.floor(state.credits)),
    vaultBalanceAfter: Math.max(0, Math.floor(treasury.depositedCredits)),
    description: params.description,
  };

  return {
    ...state,
    treasury: {
      ...treasury,
      ledger: [entry, ...treasury.ledger].slice(0, MAX_TREASURY_LEDGER_ENTRIES),
    },
  };
}

export interface TreasuryTransferResult {
  ok: boolean;
  state: UniverseState;
  amount: number;
  reason?: string;
}

export function depositToTreasury(
  state: UniverseState,
  rawAmount: number,
  nowMs: number = Date.now(),
): TreasuryTransferResult {
  const amount = Math.floor(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, state, amount: 0, reason: 'Enter a positive credit amount.' };
  }
  if (state.credits < amount) {
    return { ok: false, state, amount: 0, reason: 'Insufficient wallet credits.' };
  }

  const treasury = state.treasury ?? createInitialTreasuryState();
  const todayKey = getLocalCalendarDateKey(nowMs);
  const nextVault = treasury.depositedCredits + amount;
  const nextCredits = state.credits - amount;

  const updated: UniverseState = {
    ...state,
    credits: nextCredits,
    treasury: {
      ...treasury,
      depositedCredits: nextVault,
      lastInterestDateKey: treasury.lastInterestDateKey ?? todayKey,
    },
  };

  return {
    ok: true,
    amount,
    state: recordTreasuryTransaction(updated, {
      category: 'DEPOSIT',
      amount: -amount,
      description: `Deposited ${amount.toLocaleString()} CR into Treasury Vault`,
      timestampMs: nowMs,
    }),
  };
}

export function withdrawFromTreasury(
  state: UniverseState,
  rawAmount: number,
  nowMs: number = Date.now(),
): TreasuryTransferResult {
  const amount = Math.floor(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, state, amount: 0, reason: 'Enter a positive credit amount.' };
  }
  const treasury = state.treasury ?? createInitialTreasuryState();
  if (treasury.depositedCredits < amount) {
    return { ok: false, state, amount: 0, reason: 'Insufficient vault balance.' };
  }

  const nextVault = treasury.depositedCredits - amount;
  const nextCredits = state.credits + amount;

  const updated: UniverseState = {
    ...state,
    credits: nextCredits,
    treasury: {
      ...treasury,
      depositedCredits: nextVault,
    },
  };

  return {
    ok: true,
    amount,
    state: recordTreasuryTransaction(updated, {
      category: 'WITHDRAWAL',
      amount,
      description: `Withdrew ${amount.toLocaleString()} CR from Treasury Vault`,
      timestampMs: nowMs,
    }),
  };
}

export interface PendingTreasuryInterest {
  canClaim: boolean;
  daysPending: number;
  pendingInterest: number;
  dailyRate: number;
  alreadyClaimedToday: boolean;
  todayKey: string;
}

export function getPendingTreasuryInterest(
  state: UniverseState,
  nowMs: number = Date.now(),
): PendingTreasuryInterest {
  const treasury = state.treasury ?? createInitialTreasuryState();
  const todayKey = getLocalCalendarDateKey(nowMs);
  const deckLevel = getStationDeckLevel(state, 'TREASURY');
  const dailyRate = getDailyInterestRateForDeckLevel(deckLevel);

  if (treasury.lastInterestDateKey === todayKey) {
    return {
      canClaim: false,
      daysPending: 0,
      pendingInterest: 0,
      dailyRate,
      alreadyClaimedToday: true,
      todayKey,
    };
  }

  if (!treasury.lastInterestDateKey || treasury.depositedCredits <= 0 || dailyRate <= 0) {
    return {
      canClaim: false,
      daysPending: 0,
      pendingInterest: 0,
      dailyRate,
      alreadyClaimedToday: false,
      todayKey,
    };
  }

  const prevMs = parseCalendarDateKeyUtcMs(treasury.lastInterestDateKey);
  const todayMs = parseCalendarDateKeyUtcMs(todayKey);
  if (prevMs === null || todayMs === null || todayMs <= prevMs) {
    return {
      canClaim: false,
      daysPending: 0,
      pendingInterest: 0,
      dailyRate,
      alreadyClaimedToday: false,
      todayKey,
    };
  }

  const rawDays = Math.floor((todayMs - prevMs) / 86_400_000);
  const daysPending = Math.min(MAX_CATCHUP_INTEREST_DAYS, Math.max(0, rawDays));
  if (daysPending <= 0) {
    return {
      canClaim: false,
      daysPending: 0,
      pendingInterest: 0,
      dailyRate,
      alreadyClaimedToday: false,
      todayKey,
    };
  }

  let runningBalance = treasury.depositedCredits;
  for (let i = 0; i < daysPending; i++) {
    const dailyGain = Math.max(1, Math.floor(runningBalance * dailyRate));
    runningBalance += dailyGain;
  }
  const pendingInterest = runningBalance - treasury.depositedCredits;

  return {
    canClaim: pendingInterest > 0,
    daysPending,
    pendingInterest,
    dailyRate,
    alreadyClaimedToday: false,
    todayKey,
  };
}

export function claimDailyTreasuryInterest(
  state: UniverseState,
  nowMs: number = Date.now(),
): { state: UniverseState; interestEarned: number; daysApplied: number } {
  const treasury = state.treasury ?? createInitialTreasuryState();
  const pending = getPendingTreasuryInterest(state, nowMs);

  if (!pending.canClaim || pending.pendingInterest <= 0) {
    return { state, interestEarned: 0, daysApplied: 0 };
  }

  const nextVault = treasury.depositedCredits + pending.pendingInterest;
  const updated: UniverseState = {
    ...state,
    treasury: {
      ...treasury,
      depositedCredits: nextVault,
      lastInterestDateKey: pending.todayKey,
      totalInterestEarned: treasury.totalInterestEarned + pending.pendingInterest,
      lastInterestPayout: pending.pendingInterest,
    },
  };

  const dayLabel = pending.daysPending === 1 ? '1 day' : `${pending.daysPending} days`;
  return {
    interestEarned: pending.pendingInterest,
    daysApplied: pending.daysPending,
    state: recordTreasuryTransaction(updated, {
      category: 'INTEREST',
      amount: pending.pendingInterest,
      description: `Daily vault interest (${dayLabel} @ ${(pending.dailyRate * 100).toFixed(1)}%/day)`,
      timestampMs: nowMs,
    }),
  };
}

export function applyDailyTreasuryInterest(
  state: UniverseState,
  nowMs: number = Date.now(),
): { state: UniverseState; interestEarned: number; daysApplied: number } {
  return claimDailyTreasuryInterest(state, nowMs);
}
