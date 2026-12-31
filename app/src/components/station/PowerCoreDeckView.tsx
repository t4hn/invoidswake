import React from 'react';
import {
  Flame,
  Lock,
  Minus,
  Plus,
  Radar,
  Rocket,
  RotateCcw,
  Wrench,
  Zap,
} from 'lucide-react';
import { PowerGridTargetId, UniverseState } from '../../types/universe';
import {
  getStationDeckLevel,
  getStationModifiers,
  isStationDeckUnlocked,
  MAX_POWER_PIPS_PER_TARGET,
  POWER_GRID_TARGET_IDS,
  STATION_DECK_CATALOG,
} from '../../simulation/stationDecks';

export interface PowerCoreDeckViewProps {
  state: UniverseState;
  onSetPowerAllocation: (target: PowerGridTargetId, pips: number) => void;
  onResetPowerAllocation: () => void;
}

const TARGET_META: Record<
  PowerGridTargetId,
  {
    icon: React.ComponentType<{ className?: string }>;
    accentText: string;
    pipActiveClass: string;
    perPipBonus: string;
  }
> = {
  REFINERY: {
    icon: Flame,
    accentText: 'text-orange-300',
    pipActiveClass: 'bg-orange-400 shadow-[0_0_10px_rgba(251,146,60,0.75)]',
    perPipBonus: '+20% smelting speed per pip',
  },
  SHIPYARD: {
    icon: Rocket,
    accentText: 'text-amber-300',
    pipActiveClass: 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.75)]',
    perPipBonus: '+20% drydock build speed per pip',
  },
  REPAIR_UPGRADE: {
    icon: Wrench,
    accentText: 'text-emerald-300',
    pipActiveClass: 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.75)]',
    perPipBonus: '-10% repair ore cost & +1.5/s docked hull regen per pip',
  },
  OBSERVATORY: {
    icon: Radar,
    accentText: 'text-indigo-300',
    pipActiveClass: 'bg-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.75)]',
    perPipBonus: '-20% sweep cooldown & +15% lead decode chance per pip',
  },
};

export const PowerCoreDeckView: React.FC<PowerCoreDeckViewProps> = ({
  state,
  onSetPowerAllocation,
  onResetPowerAllocation,
}) => {
  const level = getStationDeckLevel(state, 'POWER_CORE');
  const mods = getStationModifiers(state);
  const allocation = state.stationPowerAllocation;

  const getLiveEffectLine = (target: PowerGridTargetId): string => {
    switch (target) {
      case 'REFINERY':
        return `Active Speed: ${Math.round(mods.refinerySpeedMultiplier * 100)}%`;
      case 'SHIPYARD':
        return `Active Speed: ${Math.round(mods.shipyardSpeedMultiplier * 100)}%`;
      case 'REPAIR_UPGRADE':
        return `Cost: ${Math.round(mods.repairCostMultiplier * 100)}% · Regen: ${mods.dockedHullRegenPerSec.toFixed(1)}/s`;
      case 'OBSERVATORY':
        return `Cooldown: ${mods.observatoryCooldownSeconds}s · Lead: ${Math.round(mods.observatoryLeadDecodeChance * 100)}%`;
    }
  };

  return (
    <div className="space-y-4">
      {/* Reactor Overview Banner */}
      <div className="rounded-2xl border border-yellow-500/35 bg-ui-card/85 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl border border-yellow-400/45 bg-yellow-950/50 text-yellow-300 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-yellow-300">
                Power Core &amp; Grid · Mk {level === 3 ? 'III' : level === 2 ? 'II' : 'I'}
              </div>
              <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 mt-0.5">
                Optional Station Power Routing
              </h3>
              <p className="text-xs text-slate-300/85 mt-1 max-w-xl leading-relaxed">
                All decks operate at 100% baseline with zero penalty if left
                unallocated. Route surplus reactor pips whenever you want to
                overclock specific station operations.
              </p>
            </div>
          </div>

          {mods.powerAllocated > 0 && (
            <button
              type="button"
              onClick={onResetPowerAllocation}
              className="px-3 py-1.5 rounded-xl border border-slate-700/85 bg-ui-inset hover:bg-ui-hover text-slate-200 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Grid
            </button>
          )}
        </div>

        {/* Reactor Pip Meter */}
        <div className="mt-4 rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400">
              Surplus Reactor Pips
            </span>
            <span className="font-mono text-xs font-semibold text-yellow-200 tabular-nums">
              {mods.powerAvailable} Available / {mods.powerBudget} Total
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: mods.powerBudget }).map((_, idx) => {
              const isUsed = idx < mods.powerAllocated;
              return (
                <span
                  key={idx}
                  className={`w-5 h-2.5 rounded-sm border transition-all ${
                    isUsed
                      ? 'border-yellow-300/80 bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.6)]'
                      : 'border-slate-700 bg-slate-900/90'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Controllable Deck Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {POWER_GRID_TARGET_IDS.map((targetId) => {
          const unlocked = isStationDeckUnlocked(state, targetId);
          const def = STATION_DECK_CATALOG[targetId];
          const meta = TARGET_META[targetId];
          const Icon = meta.icon;
          const pips = allocation?.[targetId] ?? 0;
          const canDecrement = unlocked && pips > 0;
          const canIncrement =
            unlocked &&
            pips < MAX_POWER_PIPS_PER_TARGET &&
            mods.powerAvailable > 0;

          return (
            <div
              key={targetId}
              className={`rounded-2xl border p-4 transition-colors ${
                unlocked
                  ? pips > 0
                    ? 'border-yellow-500/45 bg-ui-card/90'
                    : 'border-slate-800/90 bg-ui-card/75'
                  : 'border-slate-800/60 border-dashed bg-ui-inset/40 opacity-65'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-inset flex items-center justify-center shrink-0">
                    {unlocked ? (
                      <Icon className={`w-4 h-4 ${meta.accentText}`} />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-semibold text-slate-100 truncate">
                      {def.name}
                    </h4>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {meta.perPipBonus}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!canDecrement}
                    onClick={() => onSetPowerAllocation(targetId, pips - 1)}
                    aria-label={`Remove power pip from ${def.name}`}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                      canDecrement
                        ? 'border-slate-700 bg-ui-inset hover:bg-ui-hover text-slate-200 cursor-pointer'
                        : 'border-slate-800/70 bg-ui-inset/40 text-slate-600 cursor-not-allowed'
                    }`}
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!canIncrement}
                    onClick={() => onSetPowerAllocation(targetId, pips + 1)}
                    aria-label={`Add power pip to ${def.name}`}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                      canIncrement
                        ? 'border-yellow-500/50 bg-yellow-950/50 hover:bg-yellow-900/60 text-yellow-200 cursor-pointer'
                        : 'border-slate-800/70 bg-ui-inset/40 text-slate-600 cursor-not-allowed'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3.5 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: MAX_POWER_PIPS_PER_TARGET }).map(
                    (_, idx) => (
                      <span
                        key={idx}
                        className={`w-7 h-2 rounded-full transition-all ${
                          idx < pips ? meta.pipActiveClass : 'bg-slate-800/90'
                        }`}
                      />
                    ),
                  )}
                </div>
                <span className="font-mono text-[10.5px] text-slate-300 tabular-nums">
                  {unlocked ? getLiveEffectLine(targetId) : 'Deck Not Built'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
