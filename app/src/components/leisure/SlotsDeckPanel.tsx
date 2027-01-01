import React from 'react';
import { Sparkles } from 'lucide-react';
import type { LeisureStationData, UniverseState } from '../../types/universe';

export interface LeisureDeckPanelProps {
  station: LeisureStationData;
  state: UniverseState;
}

export const SlotsDeckPanel: React.FC<LeisureDeckPanelProps> = ({ station }) => {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-pink-400/25 bg-gradient-to-br from-pink-950/30 via-slate-900/80 to-amber-950/20 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-pink-400/35 bg-pink-500/15 text-pink-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-wide text-slate-100">
                Slots Floor
              </h3>
              <p className="text-xs text-slate-400">
                Starlight reel banks &amp; progressive promenade jackpots at{' '}
                {station.name}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-pink-400/35 bg-pink-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-pink-200">
            Deck Ready · Pass 2
          </span>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {['Nebula Reels', 'Solaris 7s', 'Void Jackpot'].map((machine) => (
            <div
              key={machine}
              className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3 text-center"
            >
              <div className="font-mono text-[10px] uppercase tracking-widest text-amber-300/85">
                {machine}
              </div>
              <div className="mt-2 font-mono text-lg tracking-[0.25em] text-pink-300/75">
                ✦ ✦ ✦
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500">
                Terminal Standby
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
