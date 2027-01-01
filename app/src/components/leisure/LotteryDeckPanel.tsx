import React from 'react';
import { Ticket } from 'lucide-react';
import type { LeisureDeckPanelProps } from './SlotsDeckPanel';

export const LotteryDeckPanel: React.FC<LeisureDeckPanelProps> = ({
  station,
  state,
}) => {
  const activeTickets = (state.leisureState?.lotteryTickets ?? []).filter(
    (t) => !t.resolved,
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-400/25 bg-gradient-to-br from-amber-950/30 via-slate-900/80 to-pink-950/20 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <Ticket className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-wide text-slate-100">
                Lottery Floor
              </h3>
              <p className="text-xs text-slate-400">
                Galactic draw slips &amp; multi-tier prize pools hosted by{' '}
                {station.name}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-amber-200">
            Deck Ready · Pass 2
          </span>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-lg border border-slate-800/90 bg-slate-950/70 px-4 py-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
              Active Lottery Tickets
            </div>
            <div className="mt-0.5 text-sm font-semibold text-amber-200">
              {activeTickets.length} Held
            </div>
          </div>
          <div className="text-right font-mono text-[11px] text-slate-500">
            Draw kiosks offline until Pass 2
          </div>
        </div>
      </div>
    </div>
  );
};
