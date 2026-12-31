import React from 'react';
import type { PlayerOriginId } from '../../types/universe';
import {
  getOriginLoadoutSpec,
  ORIGIN_LOADOUT_CATALOG,
} from '../../simulation/origins';
import { getShipSpec } from '../../simulation/ships';

export interface OriginPickerProps {
  selectedOriginId: PlayerOriginId;
  accentColor: string;
  onSelectOrigin: (originId: PlayerOriginId) => void;
}

/**
 * Selectable Starting Archetype / Origin card grid for New Galaxy setup.
 * Displays each origin's starting hull, credit stipend, warehouse supplies, or special perks.
 */
export const OriginPicker: React.FC<OriginPickerProps> = ({
  selectedOriginId,
  accentColor,
  onSelectOrigin,
}) => {
  const activeSpec = getOriginLoadoutSpec(selectedOriginId);
  const activeHull = getShipSpec(activeSpec.startingHull);

  return (
    <div className="space-y-2.5 pt-4 border-t border-slate-800/80">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-xs font-medium text-slate-300">
          Starting Origin &amp; Archetype
        </span>
        <span className="font-mono text-[11px] text-slate-400 truncate">
          {activeSpec.name} · {activeHull.modelName}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {ORIGIN_LOADOUT_CATALOG.map((origin) => {
          const isSelected = origin.id === selectedOriginId;
          const isAdmin = Boolean(origin.isAdminTest);
          return (
            <button
              key={origin.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectOrigin(origin.id)}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer space-y-1.5 ${
                isSelected
                  ? isAdmin
                    ? 'bg-emerald-950/35 text-slate-50 border-emerald-400/75'
                    : 'bg-sky-500/14 text-slate-50'
                  : isAdmin
                    ? 'border-emerald-500/35 bg-ui-card hover:bg-ui-hover hover:border-emerald-400/60 text-slate-200'
                    : 'border-slate-800 bg-ui-card hover:bg-ui-hover hover:border-slate-700 text-slate-200'
              }`}
              style={
                isSelected && !isAdmin
                  ? {
                      borderColor: `${accentColor}AA`,
                      boxShadow: `inset 0 0 18px ${accentColor}16`,
                    }
                  : isSelected && isAdmin
                    ? {
                        boxShadow: 'inset 0 0 18px rgba(16, 185, 129, 0.14)',
                      }
                    : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs sm:text-sm font-semibold truncate">
                  {origin.name}
                </span>
                <span
                  className={`font-mono text-[9.5px] uppercase tracking-wider shrink-0 ${
                    isAdmin
                      ? 'px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  {origin.roleBadge}
                </span>
              </div>

              <p className="text-[11px] text-slate-400 leading-snug">
                {origin.tagline}
              </p>

              <div className="flex flex-wrap gap-1 pt-0.5">
                {origin.highlights.map((chip) => (
                  <span
                    key={chip}
                    className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] border ${
                      isSelected
                        ? isAdmin
                          ? 'border-emerald-400/45 bg-emerald-950/60 text-emerald-100'
                          : 'border-sky-400/45 bg-sky-950/50 text-sky-100'
                        : 'border-slate-700/80 bg-ui-inset text-slate-300'
                    }`}
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
