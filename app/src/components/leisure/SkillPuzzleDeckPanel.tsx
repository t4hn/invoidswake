import React from 'react';
import { Cpu } from 'lucide-react';
import type { LeisureDeckPanelProps } from './SlotsDeckPanel';

export const SkillPuzzleDeckPanel: React.FC<LeisureDeckPanelProps> = ({
  station,
}) => {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-sky-400/25 bg-gradient-to-br from-sky-950/30 via-slate-900/80 to-pink-950/20 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-wide text-slate-100">
                Skill Terminal
              </h3>
              <p className="text-xs text-slate-400">
                Signal calibration &amp; tactical puzzle consoles aboard{' '}
                {station.name}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-sky-200">
            Deck Ready · Pass 4
          </span>
        </div>

        <div className="mt-5 rounded-lg border border-slate-800/90 bg-slate-950/70 px-4 py-3 text-xs text-slate-400">
          Skill-based puzzle terminals and precision credit challenges will
          connect here in Pass 4.
        </div>
      </div>
    </div>
  );
};
