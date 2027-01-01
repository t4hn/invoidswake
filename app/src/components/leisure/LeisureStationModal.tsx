import React, { useState } from 'react';
import {
  Coins,
  Cpu,
  Flag,
  LogOut,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { formatCredits, getCurrentSector } from '../../simulation/engine';
import {
  getLeisureStationThemeSpec,
  LEISURE_DECK_ORDER,
  LEISURE_DECK_SPECS,
  resolveActiveSectorLeisureStation,
} from '../../simulation/leisure';
import type { LeisureDeckId, UniverseState } from '../../types/universe';
import { LotteryDeckPanel } from './LotteryDeckPanel';
import { SkillPuzzleDeckPanel } from './SkillPuzzleDeckPanel';
import { SlotsDeckPanel } from './SlotsDeckPanel';
import { VoidRaceDeckPanel } from './VoidRaceDeckPanel';

export interface LeisureStationModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onUndock: () => void;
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
}) => {
  const [activeDeck, setActiveDeck] = useState<LeisureDeckId>('SLOTS');
  useEscapeKey(isOpen, onClose);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-md"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border bg-[#0A0817]/96 shadow-2xl overflow-hidden text-slate-100"
        style={{ borderColor: `rgba(${theme.accentRgb}, 0.45)` }}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-slate-800/90"
          style={{
            background: `linear-gradient(100deg, rgba(${theme.accentRgb}, 0.22), rgba(${theme.secondaryRgb}, 0.1) 52%, #0D0B1D 85%)`,
          }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles
                className="w-4 h-4 shrink-0"
                style={{ color: theme.secondaryHex }}
              />
              <span
                className="font-mono text-[10.5px] uppercase tracking-widest"
                style={{ color: theme.accentHex }}
              >
                {theme.label} · Sector ({station.q}, {station.r})
              </span>
              {visitRecord && visitRecord.visitCount > 0 && (
                <span className="px-1.5 py-0.5 rounded border border-amber-400/35 bg-amber-500/10 font-mono text-[9.5px] uppercase tracking-wider text-amber-200">
                  Visit #{visitRecord.visitCount}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-base sm:text-lg font-semibold tracking-tight text-slate-100 truncate">
              {station.name}
            </h2>
            <p className="text-xs text-slate-300/85 mt-0.5">
              {station.tagline}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <div className="leading-none">
                <div className="font-mono text-[9px] uppercase tracking-wider text-amber-200/75">
                  Credits
                </div>
                <div className="font-mono text-xs font-semibold text-amber-100 mt-0.5">
                  {formatCredits(state.credits)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
              aria-label="Close Leisure Station Hub"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Deck Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/60 overflow-x-auto">
          {LEISURE_DECK_ORDER.map((deckId) => {
            const spec = LEISURE_DECK_SPECS[deckId];
            const isActive = activeDeck === deckId;
            return (
              <button
                key={deckId}
                type="button"
                onClick={() => setActiveDeck(deckId)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-slate-900/95 text-white shadow-sm'
                    : 'border-slate-800/80 bg-slate-950/50 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
                style={
                  isActive
                    ? {
                        borderColor: `${spec.accentHex}88`,
                        boxShadow: `0 0 14px ${spec.accentHex}22`,
                      }
                    : undefined
                }
              >
                <span style={{ color: isActive ? spec.accentHex : undefined }}>
                  {DECK_ICONS[deckId]}
                </span>
                <span>{spec.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Deck Panel */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeDeck === 'SLOTS' && (
            <SlotsDeckPanel station={station} state={state} />
          )}
          {activeDeck === 'LOTTERY' && (
            <LotteryDeckPanel station={station} state={state} />
          )}
          {activeDeck === 'VOID_RACE' && (
            <VoidRaceDeckPanel station={station} state={state} />
          )}
          {activeDeck === 'SKILL_PUZZLE' && (
            <SkillPuzzleDeckPanel station={station} state={state} />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-800/90 bg-slate-950/75">
          <div className="font-mono text-[10.5px] text-slate-400">
            DOCKED · STATION-KEEPING LOCKED
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onUndock();
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-200 hover:bg-rose-500/20 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Undock</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900 text-xs font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
            >
              Stay Docked
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
