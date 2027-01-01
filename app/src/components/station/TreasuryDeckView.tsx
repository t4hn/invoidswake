import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Landmark,
  Lock,
  Receipt,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { formatCredits } from '../../simulation/engine';
import { getStationDeckLevel } from '../../simulation/stationDecks';
import {
  createInitialTreasuryState,
  getDailyInterestRateForDeckLevel,
  getPendingTreasuryInterest,
} from '../../simulation/treasury';
import {
  TreasuryTransactionCategory,
  UniverseState,
} from '../../types/universe';

export interface TreasuryDeckViewProps {
  state: UniverseState;
  onDepositTreasury: (amount: number) => void;
  onWithdrawTreasury: (amount: number) => void;
  onClaimTreasuryInterest: () => void;
}

type TreasurySubTab = 'VAULT' | 'LEDGER' | 'MARKETS';

const CATEGORY_LABELS: Record<TreasuryTransactionCategory, string> = {
  PURCHASE: 'Purchase',
  DEPOSIT: 'Deposit',
  WITHDRAWAL: 'Withdrawal',
  INTEREST: 'Interest',
  MISSION_REWARD: 'Mission',
  UPKEEP: 'Upkeep',
  OTHER: 'Other',
};

const CATEGORY_BADGE_CLASSES: Record<TreasuryTransactionCategory, string> = {
  PURCHASE: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  DEPOSIT: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  WITHDRAWAL: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  INTEREST: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  MISSION_REWARD: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  UPKEEP: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  OTHER: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

export const TreasuryDeckView: React.FC<TreasuryDeckViewProps> = ({
  state,
  onDepositTreasury,
  onWithdrawTreasury,
  onClaimTreasuryInterest,
}) => {
  const [subTab, setSubTab] = useState<TreasurySubTab>('VAULT');
  const [amountInput, setAmountInput] = useState<string>('500');
  const [ledgerFilter, setLedgerFilter] = useState<
    'ALL' | TreasuryTransactionCategory
  >('ALL');

  const treasury = state.treasury ?? createInitialTreasuryState();
  const deckLevel = getStationDeckLevel(state, 'TREASURY');
  const tierLabel = deckLevel === 3 ? 'Mk III' : deckLevel === 2 ? 'Mk II' : 'Mk I';
  const dailyRate = getDailyInterestRateForDeckLevel(deckLevel);
  const netWorth = state.credits + treasury.depositedCredits;
  const projectedNextInterest =
    treasury.depositedCredits > 0
      ? Math.max(1, Math.floor(treasury.depositedCredits * dailyRate))
      : 0;
  const pendingInterest = getPendingTreasuryInterest(state);

  const parsedAmount = Math.max(0, Math.floor(Number(amountInput) || 0));
  const canDeposit = parsedAmount > 0 && state.credits >= parsedAmount;
  const canWithdraw =
    parsedAmount > 0 && treasury.depositedCredits >= parsedAmount;

  const filteredLedger = useMemo(() => {
    if (ledgerFilter === 'ALL') return treasury.ledger;
    return treasury.ledger.filter((tx) => tx.category === ledgerFilter);
  }, [treasury.ledger, ledgerFilter]);

  return (
    <div className="space-y-4">
      {/* Top Overview KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-amber-500/25 bg-slate-900/80 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Wallet Credits</span>
            <Coins className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-1.5 text-xl font-bold tracking-tight text-amber-300">
            {formatCredits(state.credits)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Liquid funds ready to spend
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/25 bg-slate-900/80 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Vault Reserve</span>
            <Landmark className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-xl font-bold tracking-tight text-emerald-300">
            {formatCredits(treasury.depositedCredits)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {tierLabel} · {(dailyRate * 100).toFixed(1)}%/day (+
            {formatCredits(projectedNextInterest)}/day)
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/25 bg-slate-900/80 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Total Net Worth</span>
            <TrendingUp className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-1.5 text-xl font-bold tracking-tight text-sky-300">
            {formatCredits(netWorth)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Total interest earned: {formatCredits(treasury.totalInterestEarned)}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/90 pb-2.5">
        <button
          type="button"
          onClick={() => setSubTab('VAULT')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'VAULT'
              ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
              : 'bg-slate-900/60 text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Landmark className="h-3.5 w-3.5" />
          Vault & Interest
          {pendingInterest.canClaim && (
            <span className="ml-1 inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('LEDGER')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'LEDGER'
              ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
              : 'bg-slate-900/60 text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Receipt className="h-3.5 w-3.5" />
          Transaction Ledger
          <span className="rounded bg-slate-800 px-1.5 py-0.2 text-[10px] text-slate-300">
            {treasury.ledger.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('MARKETS')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'MARKETS'
              ? 'bg-slate-800 text-slate-200 ring-1 ring-slate-600'
              : 'bg-slate-900/60 text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Lock className="h-3.5 w-3.5 text-slate-400" />
          Markets (Offline)
        </button>
      </div>

      {/* Tab 1: Vault & Interest */}
      {subTab === 'VAULT' && (
        <div className="space-y-4">
          {/* Manual Daily Interest Collection Card */}
          <div
            className={`rounded-xl border p-4 transition ${
              pendingInterest.canClaim
                ? 'border-emerald-500/45 bg-emerald-950/25 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
                : 'border-slate-800 bg-slate-900/70'
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles
                    className={`h-4 w-4 ${
                      pendingInterest.canClaim
                        ? 'text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Daily Interest Payout
                  </h3>
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    {tierLabel} · {(dailyRate * 100).toFixed(1)}%/day
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {pendingInterest.canClaim ? (
                    <>
                      <span className="font-semibold text-emerald-300">
                        +{formatCredits(pendingInterest.pendingInterest)}
                      </span>{' '}
                      ready to collect ({pendingInterest.daysPending}{' '}
                      {pendingInterest.daysPending === 1 ? 'day' : 'days'}{' '}
                      accrued). Compounded directly into your Vault Reserve.
                    </>
                  ) : treasury.depositedCredits <= 0 ? (
                    'Deposit credits into your Vault Reserve to start earning daily compound interest.'
                  ) : pendingInterest.alreadyClaimedToday ? (
                    `Collected for today (${pendingInterest.todayKey}). Next payout unlocks tomorrow (+${formatCredits(projectedNextInterest)} est.).`
                  ) : (
                    `Vault active. Next daily interest payout unlocks tomorrow (+${formatCredits(projectedNextInterest)} est.).`
                  )}
                </p>
              </div>

              <button
                type="button"
                disabled={!pendingInterest.canClaim}
                onClick={onClaimTreasuryInterest}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition ${
                  pendingInterest.canClaim
                    ? 'bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.4)] hover:bg-emerald-400'
                    : 'cursor-not-allowed border border-slate-700 bg-slate-800/70 text-slate-400'
                }`}
              >
                {pendingInterest.canClaim ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Collect +{formatCredits(pendingInterest.pendingInterest)}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {treasury.depositedCredits <= 0
                      ? 'Vault Empty'
                      : 'Collected Today'}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Reserve Transfer Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Vault Transfer
              </h3>
              <p className="text-xs text-slate-400">
                Move credits freely between your liquid Wallet and your
                interest-bearing Vault Reserve.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Amount (CR)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    step={50}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100 focus:border-amber-400 focus:outline-none"
                    placeholder="Enter credits..."
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canDeposit}
                  onClick={() => onDepositTreasury(parsedAmount)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Deposit
                </button>

                <button
                  type="button"
                  disabled={!canWithdraw}
                  onClick={() => onWithdrawTreasury(parsedAmount)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600/90 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  Withdraw
                </button>
              </div>
            </div>

            {/* Quick-fill buttons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Quick Fill:
              </span>
              {[100, 500, 1000, 5000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(String(preset))}
                  className="rounded-md border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
                >
                  {preset.toLocaleString()}
                </button>
              ))}
              <button
                type="button"
                disabled={state.credits < 1}
                onClick={() =>
                  setAmountInput(String(Math.max(1, Math.floor(state.credits * 0.5))))
                }
                className="rounded-md border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition hover:border-emerald-400/50 disabled:opacity-40"
              >
                50% Wallet
              </button>
              <button
                type="button"
                disabled={state.credits < 1}
                onClick={() => setAmountInput(String(Math.floor(state.credits)))}
                className="rounded-md border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition hover:border-emerald-400/60 disabled:opacity-40"
              >
                Max Wallet
              </button>
              <button
                type="button"
                disabled={treasury.depositedCredits < 1}
                onClick={() =>
                  setAmountInput(String(Math.floor(treasury.depositedCredits)))
                }
                className="rounded-md border border-sky-500/30 bg-sky-950/40 px-2.5 py-1 text-[11px] font-medium text-sky-300 transition hover:border-sky-400/60 disabled:opacity-40"
              >
                Max Vault
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Transaction Ledger */}
      {subTab === 'LEDGER' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Credit Transaction Ledger
              </h3>
              <p className="text-[11px] text-slate-400">
                Showing {filteredLedger.length} of {treasury.ledger.length}{' '}
                recorded transactions
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  'ALL',
                  'PURCHASE',
                  'DEPOSIT',
                  'WITHDRAWAL',
                  'INTEREST',
                  'MISSION_REWARD',
                  'UPKEEP',
                ] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setLedgerFilter(cat)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    ledgerFilter === cat
                      ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                      : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat === 'ALL' ? 'All' : CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
              No transactions match this filter yet. Deposits, withdrawals,
              interest payouts, purchases, and contract rewards will appear
              here.
            </div>
          ) : (
            <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
              {filteredLedger.map((tx) => {
                const isPositive = tx.amount >= 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            CATEGORY_BADGE_CLASSES[tx.category]
                          }`}
                        >
                          {CATEGORY_LABELS[tx.category]}
                        </span>
                        <span className="truncate font-medium text-slate-200">
                          {tx.description}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {new Date(tx.timestampMs).toLocaleString()} · Wallet:{' '}
                        {formatCredits(tx.balanceAfter)} · Vault:{' '}
                        {formatCredits(tx.vaultBalanceAfter)}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 font-mono text-xs font-semibold ${
                        isPositive ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isPositive ? '+' : ''}
                      {formatCredits(tx.amount)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Markets (Offline / Locked Placeholder) */}
      {subTab === 'MARKETS' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-400">
            <Lock className="h-6 w-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Terminal Offline · Locked
          </div>
          <h3 className="text-base font-semibold text-slate-100">
            Galactic Equities & Simulated Stock Market
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-400">
            Subspace market feeds are currently offline. Once commissioned, this
            terminal will let you trade faction equities, track sector
            commodities, and manage portfolio positions directly from your
            Treasury Deck.
          </p>
        </div>
      )}
    </div>
  );
};
