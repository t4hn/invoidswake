import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Cpu,
  Flag,
  LogOut,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import { CASINO_VIP_CREST_SRC } from '../../assets/leisureSprites';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type {
  LeisureLotteryBuyResponse,
  LeisureQuickDrawResponse,
  LeisureSlotsActionResponse,
  LeisureVoidRaceResponse,
} from '../../hooks/useLeisureActions';
import { spaceAudio } from '../../simulation/audio';
import { formatCredits, getCurrentSector } from '../../simulation/engine';
import {
  getLeisureStationThemeSpec,
  LEISURE_DECK_ORDER,
  LEISURE_DECK_SPECS,
  resolveActiveSectorLeisureStation,
  type LotterySymbolSequence,
} from '../../simulation/leisure';
import type {
  LeisureDeckId,
  LeisureStationData,
  UniverseState,
} from '../../types/universe';
import { LotteryDeckPanel } from './LotteryDeckPanel';
import { SkillPuzzleDeckPanel } from './SkillPuzzleDeckPanel';
import { SlotsDeckPanel } from './SlotsDeckPanel';
import { VoidRaceDeckPanel } from './VoidRaceDeckPanel';

export interface LeisureStationModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onUndock: () => void;
  onSpinSlots: (
    stationId: string,
    betAmount: number,
  ) => LeisureSlotsActionResponse;
  onBuyLotteryTicket: (
    stationId: string,
    sectorKey: string,
    symbols: LotterySymbolSequence,
  ) => LeisureLotteryBuyResponse;
  onPlayQuickDraw: (
    stationId: string,
    symbols: LotterySymbolSequence,
  ) => LeisureQuickDrawResponse;
  onRunVoidRace: (
    station: LeisureStationData,
    racerId: string,
    betAmount: number,
  ) => LeisureVoidRaceResponse;
}

const DECK_ICONS: Record<LeisureDeckId, React.ReactNode> = {
  SLOTS: <Sparkles className="h-3.5 w-3.5 shrink-0" />,
  LOTTERY: <Ticket className="h-3.5 w-3.5 shrink-0" />,
  VOID_RACE: <Flag className="h-3.5 w-3.5 shrink-0" />,
  SKILL_PUZZLE: <Cpu className="h-3.5 w-3.5 shrink-0" />,
};

export const LeisureStationModal: React.FC<LeisureStationModalProps> = ({
  isOpen,
  state,
  onClose,
  onUndock,
  onSpinSlots,
  onBuyLotteryTicket,
  onPlayQuickDraw,
  onRunVoidRace,
}) => {
  const [activeDeck, setActiveDeck] = useState<LeisureDeckId>('SLOTS');
  const [creditDelta, setCreditDelta] = useState<{
    id: number;
    amount: number;
  } | null>(null);
  const deltaTimerRef = useRef<number | null>(null);

  useEscapeKey(isOpen, onClose);

  const handleCreditDelta = useCallback((amount: number) => {
    if (amount === 0) return;
    if (deltaTimerRef.current !== null) {
      window.clearTimeout(deltaTimerRef.current);
    }
    setCreditDelta({ id: Date.now() + Math.random(), amount });
    deltaTimerRef.current = window.setTimeout(() => {
      setCreditDelta(null);
      deltaTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (deltaTimerRef.current !== null) {
        window.clearTimeout(deltaTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const sector = getCurrentSector(state);
  const station = resolveActiveSectorLeisureStation(
    sector,
    state.homeBase,
    state.npcFactions,
  );
  if (!station) return null;

  const theme = getLeisureStationThemeSpec(station.theme);
  const visitRecord = state.leisureState?.discoveredStations?.[station.sectorKey];
  const totalWagered = state.leisureState?.totalCreditsWagered ?? 0;
  const totalWon = state.leisureState?.totalCreditsWon ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/80 backdrop-blur-md"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Animated Galactic Casino Neon Marquee Outer Frame */}
      <div className="casino-marquee-border w-full max-w-2xl max-h-[90vh] rounded-2xl p-[1.5px] shadow-[0_0_50px_rgba(244,114,182,0.28),0_0_30px_rgba(34,211,238,0.16)] flex">
        <div className="w-full max-h-[calc(90vh-3px)] flex flex-col rounded-[14.5px] bg-[#080614]/97 overflow-hidden text-slate-100">
          {/* Galactic Casino Header */}
          <div
            className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-pink-500/25"
            style={{
              background: `linear-gradient(105deg, rgba(${theme.accentRgb}, 0.24), rgba(34, 211, 238, 0.1) 46%, rgba(${theme.secondaryRgb}, 0.14) 74%, #0B081A 96%)`,
            }}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <img
                src={CASINO_VIP_CREST_SRC}
                alt="Galactic Casino VIP Crest"
                className="h-11 w-11 sm:h-12 sm:w-12 shrink-0 object-contain drop-shadow-[0_0_12px_rgba(251,191,36,0.55)]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-300">
                    {theme.label} · ({station.q}, {station.r})
                  </span>
                  {visitRecord && visitRecord.visitCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-amber-400/45 bg-amber-500/15 font-mono text-[9.5px] uppercase tracking-wider text-amber-200">
                      VIP Visit #{visitRecord.visitCount}
                    </span>
                  )}
                </div>
                <h2 className="mt-0.5 text-base sm:text-lg font-bold tracking-tight text-white truncate drop-shadow-[0_0_12px_rgba(244,114,182,0.35)]">
                  {station.name}
                </h2>
                <p className="text-[11.5px] text-slate-300/85 truncate">
                  {station.tagline}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-gradient-to-r from-amber-500/15 to-pink-500/10 px-3 py-1.5 shadow-[0_0_16px_rgba(251,191,36,0.2)]">
                <Coins className="w-4 h-4 text-amber-300 shrink-0" />
                <div className="leading-none">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-amber-200/80">
                    Wallet Credits
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-bold text-amber-100 mt-0.5 tabular-nums">
                    {formatCredits(state.credits)}
                  </div>
                </div>
                {creditDelta && (
                  <span
                    key={creditDelta.id}
                    className={`casino-delta-badge pointer-events-none absolute -bottom-5 right-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums shadow-md ${
                      creditDelta.amount > 0
                        ? 'border-emerald-300/80 bg-emerald-950/95 text-emerald-200'
                        : 'border-pink-400/70 bg-pink-950/95 text-pink-200'
                    }`}
                  >
                    {creditDelta.amount > 0
                      ? `+${creditDelta.amount.toLocaleString()} Cr`
                      : `${creditDelta.amount.toLocaleString()} Cr`}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-white hover:border-pink-400/60 transition-colors cursor-pointer"
                aria-label="Close Leisure Station Hub"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* High-Contrast Neon Deck Navigation Tabs */}
          <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-slate-800/90 bg-[#070512]/90 overflow-x-auto">
            {LEISURE_DECK_ORDER.map((deckId) => {
              const spec = LEISURE_DECK_SPECS[deckId];
              const isActive = activeDeck === deckId;
              const isLive =
                deckId === 'SLOTS' ||
                deckId === 'LOTTERY' ||
                deckId === 'VOID_RACE';
              return (
                <button
                  key={deckId}
                  type="button"
                  onClick={() => {
                    spaceAudio.playUiTick();
                    setActiveDeck(deckId);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-pink-950/60 via-slate-900/95 to-cyan-950/50 text-white'
                      : 'border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                  style={
                    isActive
                      ? {
                          borderColor: `${spec.accentHex}CC`,
                          boxShadow: `0 0 16px ${spec.accentHex}38`,
                        }
                      : undefined
                  }
                >
                  <span style={{ color: isActive ? spec.accentHex : undefined }}>
                    {DECK_ICONS[deckId]}
                  </span>
                  <span>{spec.label}</span>
                  {isLive && (
                    <span className="ml-0.5 rounded px-1 py-0.2 bg-cyan-500/20 border border-cyan-400/45 font-mono text-[8.5px] uppercase tracking-wider text-cyan-200">
                      Live
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Deck Panel */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[radial-gradient(ellipse_at_top,rgba(244,114,182,0.08),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(34,211,238,0.06),transparent_55%)]">
            {activeDeck === 'SLOTS' && (
              <SlotsDeckPanel
                station={station}
                state={state}
                onSpinSlots={onSpinSlots}
                onCreditDelta={handleCreditDelta}
              />
            )}
            {activeDeck === 'LOTTERY' && (
              <LotteryDeckPanel
                station={station}
                state={state}
                onBuyLotteryTicket={onBuyLotteryTicket}
                onPlayQuickDraw={onPlayQuickDraw}
                onCreditDelta={handleCreditDelta}
              />
            )}
            {activeDeck === 'VOID_RACE' && (
              <VoidRaceDeckPanel
                station={station}
                state={state}
                onRunVoidRace={onRunVoidRace}
                onCreditDelta={handleCreditDelta}
              />
            )}
            {activeDeck === 'SKILL_PUZZLE' && (
              <SkillPuzzleDeckPanel station={station} state={state} />
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-pink-500/20 bg-[#060410]/95 flex-wrap">
            <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
              <span className="text-cyan-300/90">DOCKED · PROMENADE LOCK</span>
              {(totalWagered > 0 || totalWon > 0) && (
                <span className="hidden sm:inline text-slate-500">
                  Wagered: {formatCredits(totalWagered)} · Won:{' '}
                  <span className="text-amber-200">
                    {formatCredits(totalWon)}
                  </span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onUndock();
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Undock</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900 text-xs font-medium text-slate-200 hover:border-cyan-400/50 transition-colors cursor-pointer"
              >
                Stay Docked
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
