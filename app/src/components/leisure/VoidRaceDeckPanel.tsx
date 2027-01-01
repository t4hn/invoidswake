import React from 'react';
import { Flag } from 'lucide-react';
import type { LeisureDeckPanelProps } from './SlotsDeckPanel';

export const VoidRaceDeckPanel: React.FC<LeisureDeckPanelProps> = ({
  station,
  state,
}) => {
  const trackedRacers = Object.keys(
    state.leisureState?.voidRaceRacerStats ?? {},
  ).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-fuchsia-400/25 bg-gradient-to-br from-fuchsia-950/30 via-slate-900/80 to-indigo-950/25 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-300">
              <Flag className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-wide text-slate-100">
                Void Race Deck
              </h3>
              <p className="text-xs text-slate-400">
                Zero-G circuit spectator balcony &amp; persistent racer ledger at{' '}
                {station.name}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-fuchsia-400/35 bg-fuchsia-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-fuchsia-200">
            Deck Ready · Pass 3
          </span>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-lg border border-slate-800/90 bg-slate-950/70 px-4 py-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
              Persistent Racer Registry
            </div>
            <div className="mt-0.5 text-sm font-semibold text-fuchsia-200">
              {trackedRacers} Registered Pilots
            </div>
          </div>
          <div className="text-right font-mono text-[11px] text-slate-500">
            Circuit telemetry opens in Pass 3
          </div>
        </div>
      </div>
    </div>
  );
};
