import React, { useMemo, useState } from 'react';
import {
  Clock,
  Crown,
  Shuffle,
  Sparkles,
  Ticket,
  Trophy,
  Zap,
} from 'lucide-react';
import { CASINO_SYMBOL_SPRITE_SRCS } from '../../assets/leisureSprites';
import type {
  LeisureLotteryBuyResponse,
  LeisureQuickDrawResponse,
} from '../../hooks/useLeisureActions';
import { spaceAudio } from '../../simulation/audio';
import { formatCredits } from '../../simulation/engine';
import {
  CASINO_SYMBOL_ORDER,
  CASINO_SYMBOL_SPECS,
  generateQuickPickSymbols,
  getCurrentLotteryDrawNumber,
  getSecondsUntilNextLotteryDraw,
  getTicketSymbols,
  LOTTERY_DRAW_INTERVAL_SECONDS,
  LOTTERY_GRAND_DRAW_PAYOUTS,
  LOTTERY_JACKPOT_BASE_POOL,
  LOTTERY_TICKET_COST,
  MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW,
  QUICK_DRAW_COST,
  QUICK_DRAW_PAYOUTS,
  type LotterySymbolSequence,
} from '../../simulation/leisure';
import type {
  CasinoSymbolId,
  QuickDrawScratchOutcome,
} from '../../types/universe';
import type { LeisureDeckPanelProps } from './SlotsDeckPanel';

export interface LotteryDeckPanelProps extends LeisureDeckPanelProps {
  onBuyLotteryTicket: (
    stationId: string,
    sectorKey: string,
    symbols: LotterySymbolSequence,
  ) => LeisureLotteryBuyResponse;
  onPlayQuickDraw: (
    stationId: string,
    symbols: LotterySymbolSequence,
  ) => LeisureQuickDrawResponse;
  onCreditDelta?: (delta: number) => void;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const LotteryDeckPanel: React.FC<LotteryDeckPanelProps> = ({
  station,
  state,
  onBuyLotteryTicket,
  onPlayQuickDraw,
  onCreditDelta,
}) => {
  const [selectedSymbols, setSelectedSymbols] = useState<LotterySymbolSequence>([
    'VOID_CROWN',
    'SUPERNOVA_7',
    'AETHER_CRYSTAL',
    'NEBULA_CHERRY',
  ]);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number>(0);
  const [quickPickNonce, setQuickPickNonce] = useState<number>(1);
  const [lastScratch, setLastScratch] =
    useState<QuickDrawScratchOutcome | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'info' | 'win' | 'error';
  } | null>(null);

  const currentDrawNumber = getCurrentLotteryDrawNumber(state.worldTime);
  const secondsLeft = getSecondsUntilNextLotteryDraw(state.worldTime);
  const progressPct = Math.max(
    0,
    Math.min(
      100,
      ((LOTTERY_DRAW_INTERVAL_SECONDS - secondsLeft) /
        LOTTERY_DRAW_INTERVAL_SECONDS) *
        100,
    ),
  );

  const leisure = state.leisureState;
  const jackpotPool = Math.max(
    LOTTERY_JACKPOT_BASE_POOL,
    Math.floor(leisure?.lotteryJackpotPool ?? LOTTERY_JACKPOT_BASE_POOL),
  );

  const activeTickets = useMemo(
    () =>
      (leisure?.lotteryTickets ?? []).filter(
        (t) => !t.resolved && t.drawNumber === currentDrawNumber,
      ),
    [leisure?.lotteryTickets, currentDrawNumber],
  );

  const lastDraw = leisure?.recentLotteryDraws?.[0] ?? null;
  const lastDrawTickets = useMemo(() => {
    if (!lastDraw) return [];
    return (leisure?.lotteryTickets ?? []).filter(
      (t) => t.resolved && t.drawNumber === lastDraw.drawNumber,
    );
  }, [leisure?.lotteryTickets, lastDraw]);

  const canBuyTicket =
    state.credits >= LOTTERY_TICKET_COST &&
    activeTickets.length < MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW;
  const canPlayQuickDraw = state.credits >= QUICK_DRAW_COST;

  const handlePickSymbol = (symId: CasinoSymbolId) => {
    spaceAudio.playUiTick();
    setSelectedSymbols((prev) => {
      const next: LotterySymbolSequence = [...prev];
      next[activeSlotIndex] = symId;
      return next;
    });
    setActiveSlotIndex((prev) => (prev + 1) % 4);
  };

  const handleQuickPick = () => {
    spaceAudio.playUiTick();
    const nextNonce =
      quickPickNonce +
      1 +
      Math.floor(state.worldTime * 10) +
      activeTickets.length * 7;
    setQuickPickNonce(nextNonce);
    setSelectedSymbols(generateQuickPickSymbols(state.globalSeed, nextNonce));
  };

  const handleBuyGrandDraw = () => {
    const res = onBuyLotteryTicket(
      station.id,
      station.sectorKey,
      selectedSymbols,
    );
    if (!res.ok) {
      setFeedback({
        text:
          res.reason === 'MAX_TICKETS_REACHED'
            ? `Maximum ${MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW} tickets held for Draw #${currentDrawNumber}.`
            : `Need ${LOTTERY_TICKET_COST} Cr to print a Grand Draw ticket.`,
        tone: 'error',
      });
      return;
    }
    spaceAudio.playCasinoTicketPrint();
    onCreditDelta?.(-LOTTERY_TICKET_COST);
    setFeedback({
      text: `Ticket printed for Galactic Grand Draw #${currentDrawNumber}!`,
      tone: 'info',
    });
  };

  const handleQuickDraw = () => {
    const res = onPlayQuickDraw(station.id, selectedSymbols);
    if (!res.ok || !res.outcome) {
      setFeedback({
        text: `Need ${QUICK_DRAW_COST} Cr for an instant Quick-Draw Scratch.`,
        tone: 'error',
      });
      return;
    }
    const outcome = res.outcome;
    setLastScratch(outcome);
    if (outcome.payoutCredits > 0) {
      onCreditDelta?.(outcome.netDelta);
      spaceAudio.playCasinoWin(
        outcome.matchedCount === 4
          ? 'JACKPOT'
          : outcome.matchedCount === 3
            ? 'TRIPLE'
            : 'PAIR',
      );
      setFeedback({
        text: `QUICK-DRAW WIN! Matched ${outcome.matchedCount}/4 slots · +${formatCredits(outcome.payoutCredits)}`,
        tone: 'win',
      });
    } else {
      onCreditDelta?.(-QUICK_DRAW_COST);
      spaceAudio.playCasinoReelStop(1);
      setFeedback({
        text: `Quick-Draw revealed ${outcome.matchedCount}/4 exact matches. Try again!`,
        tone: 'info',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Glowing Galaxy-Wide Grand Jackpot Pool & Live Countdown */}
      <div className="relative overflow-hidden rounded-xl border border-amber-400/50 bg-gradient-to-r from-[#230A2A]/95 via-[#140B29]/95 to-[#081F33]/95 p-4 shadow-[0_0_24px_rgba(251,191,36,0.16)]">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/60 bg-amber-500/15 shadow-[0_0_16px_rgba(251,191,36,0.3)]">
              <Crown className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-300">
                Galaxy-Wide Grand Draw #{currentDrawNumber}
              </div>
              <div className="font-mono text-2xl font-bold text-amber-200 tabular-nums drop-shadow-[0_0_10px_rgba(251,191,36,0.45)]">
                {formatCredits(jackpotPool)}
              </div>
              <div className="font-mono text-[10px] text-slate-300/80 mt-0.5">
                4/4: Grand Pool · 3/4: {formatCredits(LOTTERY_GRAND_DRAW_PAYOUTS.MATCH_3)} · 2/4:{' '}
                {formatCredits(LOTTERY_GRAND_DRAW_PAYOUTS.MATCH_2)}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-cyan-400/45 bg-slate-950/75 px-3 py-2 text-right">
            <div className="flex items-center justify-end gap-1 font-mono text-[9.5px] uppercase tracking-widest text-cyan-300">
              <Clock className="h-3 w-3" />
              <span>Next Draw In</span>
            </div>
            <div className="font-mono text-lg font-bold text-white tabular-nums">
              {formatCountdown(secondsLeft)}
            </div>
          </div>
        </div>

        {/* Neon Countdown Progress Bar */}
        <div className="mt-3 h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-pink-500 via-amber-400 to-cyan-400 transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Holographic Ticket Dispenser & Instant Quick-Draw */}
      <div className="rounded-xl border border-pink-400/35 bg-[#0A081A]/95 p-4 space-y-3.5 shadow-[inset_0_0_24px_rgba(244,114,182,0.1)]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-xs font-mono uppercase tracking-[0.18em] text-pink-300">
              Holographic Ticket Dispenser · Pick 4 Symbols
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Tap a slot below or press Quick Pick, then enter the Grand Draw or
              scratch an Instant Quick-Draw.
            </p>
          </div>
          <button
            type="button"
            onClick={handleQuickPick}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-cyan-100 hover:bg-cyan-500/25 transition-colors cursor-pointer"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>Quick Pick</span>
          </button>
        </div>

        {/* 4 Active Sequence Slots */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {selectedSymbols.map((symId, idx) => {
            const spec = CASINO_SYMBOL_SPECS[symId];
            const isSelectedSlot = activeSlotIndex === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  spaceAudio.playUiTick();
                  setActiveSlotIndex(idx);
                }}
                className={`flex flex-col items-center justify-center rounded-xl border p-2.5 transition-all cursor-pointer ${
                  isSelectedSlot
                    ? 'border-cyan-300 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.32)]'
                    : 'border-slate-700/80 bg-slate-950/85 hover:border-pink-400/50'
                }`}
              >
                <span className="font-mono text-[9px] uppercase tracking-widest text-slate-400">
                  Slot {idx + 1}
                </span>
                <img
                  src={CASINO_SYMBOL_SPRITE_SRCS[symId]}
                  alt={spec.name}
                  className="mt-1 h-11 w-11 sm:h-12 sm:w-12 object-contain"
                />
                <span
                  className="mt-1 font-mono text-[10px] font-semibold truncate max-w-full"
                  style={{ color: spec.accentHex }}
                >
                  {spec.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* 6 Neon Symbol Selector Tiles */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {CASINO_SYMBOL_ORDER.map((symId) => {
            const spec = CASINO_SYMBOL_SPECS[symId];
            return (
              <button
                key={symId}
                type="button"
                onClick={() => handlePickSymbol(symId)}
                className="flex flex-col items-center rounded-lg border border-slate-800/90 bg-slate-950/90 p-1.5 hover:border-pink-400/70 hover:bg-pink-500/10 transition-all cursor-pointer"
              >
                <img
                  src={CASINO_SYMBOL_SPRITE_SRCS[symId]}
                  alt={spec.name}
                  className="h-8 w-8 object-contain"
                />
                <span className="mt-0.5 font-mono text-[9px] text-slate-300 truncate max-w-full">
                  {spec.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!canBuyTicket}
            onClick={handleBuyGrandDraw}
            className="flex items-center justify-center gap-2 rounded-xl border border-amber-300/80 bg-gradient-to-r from-pink-600 via-fuchsia-600 to-amber-500 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white shadow-[0_0_20px_rgba(236,72,153,0.35)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Ticket className="h-4 w-4" />
            <span>
              Grand Draw Ticket · {LOTTERY_TICKET_COST} Cr (
              {activeTickets.length}/{MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW})
            </span>
          </button>

          <button
            type="button"
            disabled={!canPlayQuickDraw}
            onClick={handleQuickDraw}
            className="flex items-center justify-center gap-2 rounded-xl border border-cyan-300/75 bg-gradient-to-r from-cyan-600/85 to-indigo-600/85 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white shadow-[0_0_18px_rgba(34,211,238,0.28)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Zap className="h-4 w-4" />
            <span>Instant Quick-Draw · {QUICK_DRAW_COST} Cr</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-1.5 font-mono text-xs text-center ${
              feedback.tone === 'win'
                ? 'border-amber-300/80 bg-amber-500/20 text-amber-100'
                : feedback.tone === 'error'
                  ? 'border-rose-500/55 bg-rose-950/55 text-rose-200'
                  : 'border-cyan-400/40 bg-cyan-950/35 text-cyan-100'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Latest Instant Quick-Draw Scratch Result Card */}
      {lastScratch && (
        <div
          className={`rounded-xl border p-3.5 transition-all ${
            lastScratch.payoutCredits > 0
              ? 'border-amber-300/80 bg-gradient-to-r from-amber-950/45 via-pink-950/35 to-cyan-950/45 casino-win-glow'
              : 'border-cyan-500/35 bg-[#070E1E]/90'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-widest text-cyan-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Instant Quick-Draw Result</span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-amber-200">
              {lastScratch.payoutCredits > 0
                ? `+${formatCredits(lastScratch.payoutCredits)} (${lastScratch.matchedCount}/4)`
                : `${lastScratch.matchedCount}/4 Matched · 2+ Wins (${QUICK_DRAW_PAYOUTS.MATCH_2}/${QUICK_DRAW_PAYOUTS.MATCH_3}/${QUICK_DRAW_PAYOUTS.MATCH_4} Cr)`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {lastScratch.drawnSymbols.map((drawnSym, idx) => {
              const pickedSym = lastScratch.pickedSymbols[idx];
              const isMatch = lastScratch.matchedIndices.includes(idx);
              return (
                <div
                  key={idx}
                  className={`flex flex-col items-center rounded-lg border px-2 py-2 ${
                    isMatch
                      ? 'border-amber-300/85 bg-amber-500/20 shadow-[0_0_12px_rgba(251,191,36,0.3)]'
                      : 'border-slate-800 bg-slate-950/80'
                  }`}
                >
                  <div className="font-mono text-[9px] uppercase text-slate-400">
                    Drawn #{idx + 1}
                  </div>
                  <img
                    src={CASINO_SYMBOL_SPRITE_SRCS[drawnSym]}
                    alt={CASINO_SYMBOL_SPECS[drawnSym].name}
                    className="h-9 w-9 object-contain my-1"
                  />
                  <div className="font-mono text-[9px] text-slate-400">
                    Pick:{' '}
                    <span
                      className={
                        isMatch ? 'text-amber-200 font-bold' : 'text-slate-300'
                      }
                    >
                      {CASINO_SYMBOL_SPECS[pickedSym].shortLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Ticket Stubs for Current Grand Draw */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-3.5">
        <div className="flex items-center justify-between mb-2">
          <span className="font-mono text-[10.5px] uppercase tracking-widest text-amber-200">
            Active Ticket Stubs · Draw #{currentDrawNumber}
          </span>
          <span className="font-mono text-[10.5px] text-slate-400">
            {activeTickets.length} / {MAX_ACTIVE_LOTTERY_TICKETS_PER_DRAW} Held
          </span>
        </div>

        {activeTickets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 px-3 py-3 text-center font-mono text-[11px] text-slate-500">
            No tickets entered for Draw #{currentDrawNumber} yet. Tickets win
            even while you are out exploring!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeTickets.map((ticket, tIdx) => {
              const syms = getTicketSymbols(ticket);
              return (
                <div
                  key={ticket.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-pink-400/35 bg-gradient-to-r from-[#1A0A26]/90 to-[#0B1226]/90 px-2.5 py-2"
                >
                  <span className="font-mono text-[10px] uppercase tracking-wider text-pink-300">
                    #{tIdx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {syms.map((sym, sIdx) => (
                      <img
                        key={sIdx}
                        src={CASINO_SYMBOL_SPRITE_SRCS[sym]}
                        alt={CASINO_SYMBOL_SPECS[sym].name}
                        title={CASINO_SYMBOL_SPECS[sym].name}
                        className="h-7 w-7 object-contain"
                      />
                    ))}
                  </div>
                  <span className="font-mono text-[9.5px] uppercase text-cyan-300">
                    Live
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Last Galactic Grand Draw Results Banner */}
      {lastDraw && (
        <div className="rounded-xl border border-amber-400/35 bg-[#120A20]/90 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-widest text-amber-300">
              <Trophy className="h-3.5 w-3.5" />
              <span>Last Draw Results · Draw #{lastDraw.drawNumber}</span>
            </div>
            <span
              className={`font-mono text-xs font-semibold ${
                lastDraw.totalPayoutCredits > 0
                  ? 'text-amber-200'
                  : 'text-slate-400'
              }`}
            >
              {lastDraw.totalPayoutCredits > 0
                ? `Won ${formatCredits(lastDraw.totalPayoutCredits)} (${lastDraw.winningTicketsCount} ${lastDraw.winningTicketsCount === 1 ? 'ticket' : 'tickets'})`
                : lastDraw.ticketsChecked > 0
                  ? `${lastDraw.ticketsChecked} checked · No match`
                  : 'No tickets entered'}
            </span>
          </div>

          <div className="flex items-center justify-center gap-3 rounded-lg border border-slate-800/90 bg-slate-950/85 py-2 px-3">
            {lastDraw.winningSymbols.map((sym, idx) => (
              <div key={idx} className="flex flex-col items-center">
                <img
                  src={CASINO_SYMBOL_SPRITE_SRCS[sym]}
                  alt={CASINO_SYMBOL_SPECS[sym].name}
                  className="h-9 w-9 object-contain"
                />
                <span className="font-mono text-[9px] text-amber-200/80 mt-0.5">
                  {CASINO_SYMBOL_SPECS[sym].shortLabel}
                </span>
              </div>
            ))}
          </div>

          {lastDrawTickets.length > 0 && (
            <div className="space-y-1.5">
              {lastDrawTickets.map((ticket, idx) => {
                const syms = getTicketSymbols(ticket);
                const matchedSet = new Set(ticket.matchedIndices ?? []);
                return (
                  <div
                    key={ticket.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                      ticket.payoutCredits > 0
                        ? 'border-amber-300/60 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-400">
                      Ticket #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {syms.map((sym, sIdx) => (
                        <div
                          key={sIdx}
                          className={`rounded-md p-0.5 border ${
                            matchedSet.has(sIdx)
                              ? 'border-amber-300 bg-amber-400/20 shadow-[0_0_8px_rgba(251,191,36,0.45)]'
                              : 'border-transparent opacity-55'
                          }`}
                        >
                          <img
                            src={CASINO_SYMBOL_SPRITE_SRCS[sym]}
                            alt={CASINO_SYMBOL_SPECS[sym].name}
                            className="h-6 w-6 object-contain"
                          />
                        </div>
                      ))}
                    </div>
                    <span
                      className={`font-mono text-[10.5px] font-semibold ${
                        ticket.payoutCredits > 0
                          ? 'text-amber-200'
                          : 'text-slate-500'
                      }`}
                    >
                      {ticket.payoutCredits > 0
                        ? `+${formatCredits(ticket.payoutCredits)}`
                        : `${ticket.matchedCount ?? 0}/4`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
