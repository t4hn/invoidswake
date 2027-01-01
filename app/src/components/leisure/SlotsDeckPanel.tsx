import React, { useEffect, useRef, useState } from 'react';
import { Crown, Info, Sparkles, X, Zap } from 'lucide-react';
import { CASINO_SYMBOL_SPRITE_SRCS } from '../../assets/leisureSprites';
import type { LeisureSlotsActionResponse } from '../../hooks/useLeisureActions';
import { spaceAudio } from '../../simulation/audio';
import { formatCredits } from '../../simulation/engine';
import {
  CASINO_SYMBOL_ORDER,
  CASINO_SYMBOL_SPECS,
  SLOT_BET_TIERS,
  SLOTS_JACKPOT_BASE_POOL,
  type SlotBetTier,
} from '../../simulation/leisure';
import type {
  CasinoSymbolId,
  LeisureStationData,
  SlotSpinOutcome,
  UniverseState,
} from '../../types/universe';

export interface LeisureDeckPanelProps {
  station: LeisureStationData;
  state: UniverseState;
}

export interface SlotsDeckPanelProps extends LeisureDeckPanelProps {
  onSpinSlots: (
    stationId: string,
    betAmount: number,
  ) => LeisureSlotsActionResponse;
  onCreditDelta?: (delta: number) => void;
}

const DEFAULT_REELS: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId] = [
  'VOID_CROWN',
  'SUPERNOVA_7',
  'AETHER_CRYSTAL',
];

export const SlotsDeckPanel: React.FC<SlotsDeckPanelProps> = ({
  station,
  state,
  onSpinSlots,
  onCreditDelta,
}) => {
  const [selectedBet, setSelectedBet] = useState<SlotBetTier>(25);
  const [displayReels, setDisplayReels] = useState<
    [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId]
  >(DEFAULT_REELS);
  const [spinningReels, setSpinningReels] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);
  const [landedPulse, setLandedPulse] = useState<[number, number, number]>([
    0, 0, 0,
  ]);
  const [activeOutcome, setActiveOutcome] = useState<SlotSpinOutcome | null>(
    null,
  );
  const [showPaytable, setShowPaytable] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const intervalRef = useRef<number | null>(null);
  const spinningRef = useRef<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);

  const clearSpinTimers = () => {
    for (const t of timersRef.current) {
      window.clearTimeout(t);
    }
    timersRef.current = [];
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearSpinTimers();
    };
  }, []);

  const isSpinning = spinningReels[0] || spinningReels[1] || spinningReels[2];
  const jackpotPool = Math.max(
    SLOTS_JACKPOT_BASE_POOL,
    Math.floor(state.leisureState?.slotsJackpotPool ?? SLOTS_JACKPOT_BASE_POOL),
  );
  const canAffordBet = state.credits >= selectedBet;

  const handleSpin = () => {
    if (isSpinning) return;
    setErrorBanner(null);

    const res = onSpinSlots(station.id, selectedBet);
    if (!res.ok || !res.outcome) {
      setErrorBanner(
        res.reason === 'INSUFFICIENT_CREDITS'
          ? `Insufficient credits for ${selectedBet} Cr spin.`
          : 'Unable to initiate spin.',
      );
      return;
    }

    const outcome = res.outcome;
    setActiveOutcome(null);
    onCreditDelta?.(-outcome.betAmount);
    spaceAudio.playUiTick();

    spinningRef.current = [true, true, true];
    setSpinningReels([true, true, true]);

    clearSpinTimers();

    // Cycle symbols rapidly on active reels with rhythmic audio ticks
    let tickStep = 0;
    intervalRef.current = window.setInterval(() => {
      tickStep += 1;
      const flags = spinningRef.current;
      setDisplayReels((prev) => [
        flags[0]
          ? CASINO_SYMBOL_ORDER[(tickStep + 0) % CASINO_SYMBOL_ORDER.length]
          : prev[0],
        flags[1]
          ? CASINO_SYMBOL_ORDER[(tickStep + 2) % CASINO_SYMBOL_ORDER.length]
          : prev[1],
        flags[2]
          ? CASINO_SYMBOL_ORDER[(tickStep + 4) % CASINO_SYMBOL_ORDER.length]
          : prev[2],
      ]);
      spaceAudio.playCasinoReelTick();
    }, 68);

    const stopDelays = [460, 820, 1180];
    stopDelays.forEach((delayMs, reelIdx) => {
      const id = window.setTimeout(() => {
        const nextFlags: [boolean, boolean, boolean] = [...spinningRef.current];
        nextFlags[reelIdx] = false;
        spinningRef.current = nextFlags;
        setSpinningReels(nextFlags);
        setDisplayReels((prev) => {
          const next: [CasinoSymbolId, CasinoSymbolId, CasinoSymbolId] = [
            ...prev,
          ];
          next[reelIdx] = outcome.reels[reelIdx];
          return next;
        });
        setLandedPulse((prev) => {
          const next: [number, number, number] = [...prev];
          next[reelIdx] = prev[reelIdx] + 1;
          return next;
        });
        spaceAudio.playCasinoReelStop(reelIdx);

        if (reelIdx === 2) {
          if (intervalRef.current !== null) {
            window.clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          setActiveOutcome(outcome);
          if (outcome.payoutCredits > 0) {
            onCreditDelta?.(outcome.payoutCredits);
            if (outcome.winTier !== 'NONE') {
              spaceAudio.playCasinoWin(outcome.winTier);
            }
          }
        }
      }, delayMs);
      timersRef.current.push(id);
    });
  };

  const isWinHighlight =
    !isSpinning && activeOutcome !== null && activeOutcome.payoutCredits > 0;
  const isJackpotHighlight =
    isWinHighlight && activeOutcome?.winTier === 'JACKPOT';

  return (
    <div className="space-y-4">
      {/* Progressive Grand Jackpot Marquee */}
      <div className="relative overflow-hidden rounded-xl border border-amber-400/50 bg-gradient-to-r from-[#240928]/95 via-[#170C2B]/95 to-[#092033]/95 px-4 py-3 shadow-[0_0_24px_rgba(244,114,182,0.18)]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/55 bg-amber-500/15 shadow-[0_0_16px_rgba(251,191,36,0.3)]">
              <Crown className="h-4.5 w-4.5 text-amber-300" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-pink-300">
                Progressive Grand Jackpot · 3× Void Crown
              </div>
              <div className="font-mono text-xl sm:text-2xl font-bold tracking-tight text-amber-200 tabular-nums drop-shadow-[0_0_10px_rgba(251,191,36,0.45)]">
                {formatCredits(jackpotPool)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              spaceAudio.playUiTick();
              setShowPaytable((v) => !v);
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
              showPaytable
                ? 'border-cyan-400/75 bg-cyan-500/20 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                : 'border-pink-400/40 bg-slate-950/70 text-pink-200 hover:border-cyan-400/60 hover:text-cyan-100'
            }`}
          >
            {showPaytable ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <Info className="h-3.5 w-3.5" />
            )}
            <span>Paytable</span>
          </button>
        </div>
      </div>

      {/* Collapsible Holographic Paytable Popover */}
      {showPaytable && (
        <div className="rounded-xl border border-cyan-400/40 bg-[#080B1C]/95 p-3.5 shadow-[0_0_24px_rgba(34,211,238,0.16)]">
          <div className="flex items-center justify-between mb-2.5">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-cyan-300">
              {station.name} · Starlight Reel Paytable
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              8% of every spin feeds Grand Jackpot
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CASINO_SYMBOL_ORDER.map((symId) => {
              const spec = CASINO_SYMBOL_SPECS[symId];
              return (
                <div
                  key={symId}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-800/90 bg-slate-950/80 px-2.5 py-2"
                >
                  <img
                    src={CASINO_SYMBOL_SPRITE_SRCS[symId]}
                    alt={spec.name}
                    className="h-9 w-9 shrink-0 object-contain drop-shadow-[0_0_8px_rgba(244,114,182,0.35)]"
                  />
                  <div className="min-w-0">
                    <div
                      className="text-xs font-semibold truncate"
                      style={{ color: spec.accentHex }}
                    >
                      {spec.name}
                    </div>
                    <div className="font-mono text-[10px] text-amber-200">
                      3×:{' '}
                      {symId === 'VOID_CROWN'
                        ? 'JACKPOT'
                        : `${spec.tripleMultiplier}×`}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      2×: {spec.pairMultiplier}×
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3-Reel Holographic Slot Cabinet */}
      <div
        className={`relative rounded-2xl border p-4 sm:p-5 bg-gradient-to-b from-[#130820]/95 via-[#0B091A]/98 to-[#071122]/95 transition-all ${
          isJackpotHighlight
            ? 'border-amber-300/90 casino-win-glow'
            : isWinHighlight
              ? 'border-pink-400/80 casino-win-glow'
              : 'border-pink-500/35 shadow-[inset_0_0_28px_rgba(236,72,153,0.12)]'
        }`}
      >
        {/* Payline Laser Markers */}
        <div className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          <span
            className={`h-2.5 w-2.5 rounded-full transition-all ${
              isWinHighlight
                ? 'bg-amber-300 shadow-[0_0_12px_#FBBF24]'
                : 'bg-pink-400/75 shadow-[0_0_8px_#F472B6]'
            }`}
          />
          <span className="h-[2px] w-2 bg-gradient-to-r from-pink-400 to-transparent" />
        </div>
        <div className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          <span className="h-[2px] w-2 bg-gradient-to-l from-cyan-400 to-transparent" />
          <span
            className={`h-2.5 w-2.5 rounded-full transition-all ${
              isWinHighlight
                ? 'bg-amber-300 shadow-[0_0_12px_#FBBF24]'
                : 'bg-cyan-400/75 shadow-[0_0_8px_#22D3EE]'
            }`}
          />
        </div>

        {/* Glowing Center Payline Beam on Win */}
        {isWinHighlight && (
          <div className="pointer-events-none absolute left-5 right-5 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-pink-400 via-amber-300 to-cyan-400 opacity-85 shadow-[0_0_14px_#FBBF24]" />
        )}

        {/* 3 Reels Grid */}
        <div className="relative z-10 grid grid-cols-3 gap-2.5 sm:gap-4 px-2">
          {displayReels.map((symId, idx) => {
            const spec = CASINO_SYMBOL_SPECS[symId];
            const reelSpinning = spinningReels[idx];
            const isMatched =
              isWinHighlight &&
              Boolean(activeOutcome?.matchingReelIndices.includes(idx));
            return (
              <div
                key={idx}
                className={`relative flex flex-col items-center justify-center rounded-xl border px-2 py-4 sm:py-5 transition-all overflow-hidden ${
                  isMatched
                    ? 'border-amber-300/85 bg-gradient-to-b from-amber-500/20 via-[#1A0D2E]/95 to-pink-500/20 shadow-[0_0_22px_rgba(251,191,36,0.35)]'
                    : reelSpinning
                      ? 'border-cyan-400/55 bg-[#090F24]/95 shadow-[inset_0_0_20px_rgba(34,211,238,0.2)]'
                      : 'border-slate-700/85 bg-[#060916]/95 shadow-[inset_0_0_18px_rgba(0,0,0,0.8)]'
                }`}
              >
                {/* Top & bottom glass sheen */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-white/8 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-black/60 to-transparent" />

                <img
                  key={`${idx}-${landedPulse[idx]}`}
                  src={CASINO_SYMBOL_SPRITE_SRCS[symId]}
                  alt={spec.name}
                  className={`h-16 w-16 sm:h-20 sm:w-20 object-contain select-none ${
                    reelSpinning
                      ? 'casino-reel-spinning'
                      : landedPulse[idx] > 0
                        ? 'casino-reel-landed'
                        : ''
                  }`}
                  style={{
                    filter: isMatched
                      ? `drop-shadow(0 0 14px rgba(${spec.glowRgb}, 0.85))`
                      : `drop-shadow(0 0 8px rgba(${spec.glowRgb}, 0.35))`,
                  }}
                />
                <div
                  className="mt-2 font-mono text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold truncate max-w-full"
                  style={{
                    color: reelSpinning ? '#94A3B8' : spec.accentHex,
                  }}
                >
                  {reelSpinning ? 'SPINNING' : spec.shortLabel}
                </div>
              </div>
            );
          })}
        </div>

        {/* Result Status Bar */}
        <div className="mt-4 min-h-[38px] flex items-center justify-center">
          {errorBanner ? (
            <div className="rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-1.5 font-mono text-xs text-rose-200">
              {errorBanner}
            </div>
          ) : isSpinning ? (
            <div className="font-mono text-xs uppercase tracking-[0.22em] text-cyan-300 animate-pulse">
              Holographic Reels Locked in Motion…
            </div>
          ) : activeOutcome ? (
            activeOutcome.winTier === 'JACKPOT' ? (
              <div className="rounded-lg border border-amber-300/80 bg-gradient-to-r from-amber-500/25 via-pink-500/25 to-cyan-500/25 px-4 py-1.5 font-mono text-xs sm:text-sm font-bold tracking-wider text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.45)]">
                ★ GRAND JACKPOT! +{formatCredits(activeOutcome.payoutCredits)} ★
              </div>
            ) : activeOutcome.winTier === 'TRIPLE' ? (
              <div className="rounded-lg border border-pink-400/75 bg-pink-500/20 px-4 py-1.5 font-mono text-xs sm:text-sm font-semibold tracking-wider text-pink-100">
                ✦ TRIPLE {activeOutcome.winningSymbol ? CASINO_SYMBOL_SPECS[activeOutcome.winningSymbol].name.toUpperCase() : ''}! +{formatCredits(activeOutcome.payoutCredits)}
              </div>
            ) : activeOutcome.winTier === 'PAIR' ? (
              <div className="rounded-lg border border-cyan-400/60 bg-cyan-500/15 px-3.5 py-1.5 font-mono text-xs font-semibold tracking-wider text-cyan-100">
                PAIR MATCH · +{formatCredits(activeOutcome.payoutCredits)}
              </div>
            ) : (
              <div className="font-mono text-xs tracking-wider text-slate-400">
                No Payline Match · Try Another Spin
              </div>
            )
          ) : (
            <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
              Select Wager Tier &amp; Engage Starlight Reels
            </div>
          )}
        </div>
      </div>

      {/* Controls: Bet Tier Pills + Bold SPIN Button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-950/80 p-3.5">
        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
            Wager Per Spin
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {SLOT_BET_TIERS.map((tier) => {
              const active = selectedBet === tier;
              const affordable = state.credits >= tier;
              return (
                <button
                  key={tier}
                  type="button"
                  disabled={isSpinning}
                  onClick={() => {
                    spaceAudio.playUiTick();
                    setSelectedBet(tier);
                    setErrorBanner(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg border font-mono text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'border-amber-300/90 bg-gradient-to-r from-pink-500/25 to-amber-500/25 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.28)]'
                      : affordable
                        ? 'border-slate-700/80 bg-slate-900/85 text-slate-300 hover:border-pink-400/50 hover:text-white'
                        : 'border-slate-800/70 bg-slate-950/60 text-slate-600'
                  }`}
                >
                  {tier} Cr
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={isSpinning || !canAffordBet}
          onClick={handleSpin}
          className={`flex items-center justify-center gap-2 rounded-xl border px-6 py-3 font-mono text-sm font-bold uppercase tracking-[0.18em] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            isSpinning
              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
              : canAffordBet
                ? 'border-amber-300/85 bg-gradient-to-r from-pink-600 via-fuchsia-600 to-amber-500 text-white shadow-[0_0_24px_rgba(236,72,153,0.45)] hover:brightness-110 active:scale-[0.98]'
                : 'border-slate-700 bg-slate-900 text-slate-500'
          }`}
        >
          {isSpinning ? (
            <>
              <Zap className="h-4 w-4 animate-pulse" />
              <span>Spinning…</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>Spin · {selectedBet} Cr</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
