import React from 'react';
import { DepositRichness } from '../../types/universe';
import { formatDepositRichness, getRichnessRank } from '../../simulation/resources';

export interface RichnessMeterProps {
  richness: DepositRichness;
  compact?: boolean;
}

/**
 * Shared 3-bar signal-strength deposit richness badge (Trace / Moderate / Rich).
 */
export const RichnessMeter: React.FC<RichnessMeterProps> = ({
  richness,
  compact = false,
}) => {
  const rank = getRichnessRank(richness);
  const label = formatDepositRichness(richness);
  const textClass =
    rank === 3
      ? 'text-emerald-300'
      : rank === 2
        ? 'text-sky-300'
        : 'text-slate-400';
  const barClass =
    rank === 3
      ? 'bg-emerald-400'
      : rank === 2
        ? 'bg-sky-400'
        : 'bg-slate-400';

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10px] whitespace-nowrap">
        <span className="inline-flex items-end gap-[2px] h-2" aria-hidden="true">
          <span
            className={`w-[2.5px] h-1 rounded-[1px] ${
              rank >= 1 ? barClass : 'bg-slate-700/70'
            }`}
          />
          <span
            className={`w-[2.5px] h-1.5 rounded-[1px] ${
              rank >= 2 ? barClass : 'bg-slate-700/70'
            }`}
          />
          <span
            className={`w-[2.5px] h-2 rounded-[1px] ${
              rank >= 3 ? barClass : 'bg-slate-700/70'
            }`}
          />
        </span>
        <span className={textClass}>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] whitespace-nowrap">
      <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
        <span
          className={`w-[3px] h-1.5 rounded-[1px] ${
            rank >= 1 ? barClass : 'bg-slate-700/70'
          }`}
        />
        <span
          className={`w-[3px] h-2 rounded-[1px] ${
            rank >= 2 ? barClass : 'bg-slate-700/70'
          }`}
        />
        <span
          className={`w-[3px] h-2.5 rounded-[1px] ${
            rank >= 3 ? barClass : 'bg-slate-700/70'
          }`}
        />
      </span>
      <span className={textClass}>{label}</span>
    </span>
  );
};
