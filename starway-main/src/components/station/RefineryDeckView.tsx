import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Flame,
  Lock,
  Wrench,
} from 'lucide-react';
import { UniverseState } from '../../types/universe';
import { getInventoryItemDef } from '../../simulation/inventory';
import {
  getAvailableStationItemCount,
  getMaxRefinableBatches,
  getRefinedMaterialDef,
  REFINERY_RECIPES,
  RefineryRecipeGroup,
} from '../../simulation/refinery';
import {
  formatResourceRarity,
  getResourceRarityTextClass,
} from '../../simulation/resources';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';

export interface RefineryFeedback {
  id: number;
  headline: string;
  detail: string;
}

export interface RefineryDeckViewProps {
  state: UniverseState;
  lastFeedback?: RefineryFeedback | null;
  onRefineMaterial: (recipeId: string, batches: number) => void;
  onOpenRepairUpgrade: () => void;
}

const GROUP_FILTERS: readonly {
  id: RefineryRecipeGroup | 'ALL';
  label: string;
}[] = [
  { id: 'ALL', label: 'All Schematics' },
  { id: 'INDUSTRIAL', label: 'Alloys & Parts' },
  { id: 'ENERGY_EXOTIC', label: 'Energy & Exotic' },
  { id: 'XENOBIO', label: 'Xenobiology' },
];

export const RefineryDeckView: React.FC<RefineryDeckViewProps> = ({
  state,
  lastFeedback = null,
  onRefineMaterial,
  onOpenRepairUpgrade,
}) => {
  const [groupFilter, setGroupFilter] = useState<RefineryRecipeGroup | 'ALL'>(
    'ALL',
  );
  const isDocked = state.ship.isDocked;

  const visibleRecipes =
    groupFilter === 'ALL'
      ? REFINERY_RECIPES
      : REFINERY_RECIPES.filter((r) => r.group === groupFilter);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl border border-orange-500/35 bg-ui-card/90 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl border border-orange-500/40 bg-orange-950/50 text-orange-300 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-300">
              Deck 04 · Industrial Refinery
            </div>
            <p className="text-xs text-slate-300 mt-0.5 max-w-xl">
              Smelt raw ores, ices, gases, exotics, and xenobiology specimens
              into refined upgrade components. Pulls from Warehouse first, then
              active ship hold, and stores output directly in the Warehouse.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenRepairUpgrade}
          className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/45 hover:bg-emerald-900/60 text-emerald-200 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
        >
          <Wrench className="w-3.5 h-3.5" />
          Upgrade Bay
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live Feedback */}
      {lastFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-orange-500/45 bg-orange-950/40 px-3.5 py-2.5 flex items-center justify-between gap-2"
        >
          <div>
            <div className="font-mono text-xs font-semibold text-orange-200">
              {lastFeedback.headline}
            </div>
            <div className="text-[11px] text-orange-100/80">
              {lastFeedback.detail}
            </div>
          </div>
          <Check className="w-4 h-4 text-orange-300 shrink-0" />
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {GROUP_FILTERS.map((tab) => {
            const active = groupFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGroupFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider transition-colors cursor-pointer ${
                  active
                    ? 'border-orange-400/60 bg-orange-950/60 text-orange-100'
                    : 'border-slate-800 bg-ui-card/75 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {!isDocked && (
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
            <Lock className="w-3 h-3" />
            Dock to Operate Smelters
          </span>
        )}
      </div>

      {/* Recipe Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleRecipes.map((recipe) => {
          const outDef = getRefinedMaterialDef(recipe.outputItemId);
          const inStock = Math.max(
            0,
            Math.floor(state.outpostWarehouse[recipe.outputItemId] ?? 0),
          );
          const maxBatches = getMaxRefinableBatches(state, recipe);
          const canCraft = isDocked && maxBatches > 0;

          return (
            <div
              key={recipe.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                canCraft
                  ? 'border-orange-500/45 bg-ui-card/95'
                  : 'border-slate-800/90 bg-ui-card/75'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl border border-slate-700/80 bg-ui-inset flex items-center justify-center shrink-0 mt-0.5"
                      style={{ borderColor: `${outDef.accentColor}44` }}
                    >
                      <InventoryCategoryIcon
                        category={outDef.category}
                        color={outDef.accentColor}
                        className="w-4 h-4"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="font-display text-sm font-semibold text-slate-100 truncate">
                          {recipe.name}
                        </h4>
                        <span
                          className={`font-mono text-[9.5px] uppercase ${getResourceRarityTextClass(outDef.rarity)}`}
                        >
                          {formatResourceRarity(outDef.rarity)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {recipe.summary}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-[9.5px] uppercase text-slate-500">
                      In Vault
                    </div>
                    <div className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                      {inStock.toLocaleString('en-US')}
                    </div>
                  </div>
                </div>

                {/* Required Inputs */}
                <div className="rounded-xl border border-slate-800/80 bg-ui-inset p-2.5 space-y-1.5">
                  <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                    Required per {recipe.outputQuantity}× {outDef.name}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recipe.inputs.map((inp) => {
                      const def = getInventoryItemDef(inp.itemId);
                      const avail = getAvailableStationItemCount(
                        state,
                        inp.itemId,
                      );
                      const enough = avail >= inp.quantity;
                      return (
                        <span
                          key={inp.itemId}
                          className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5 ${
                            enough
                              ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-100'
                              : 'border-slate-800 bg-ui-base/70 text-slate-400'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                              backgroundColor: def?.accentColor ?? '#94A3B8',
                            }}
                          />
                          <span>{def?.name ?? inp.itemId}</span>
                          <span
                            className={
                              enough ? 'text-emerald-300' : 'text-rose-300'
                            }
                          >
                            {avail}/{inp.quantity}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Batch Refine Buttons */}
              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={!canCraft}
                  onClick={() => onRefineMaterial(recipe.id, 1)}
                  className={`py-1.5 px-2 rounded-lg border font-mono text-[11px] uppercase tracking-wider transition-colors ${
                    canCraft
                      ? 'border-orange-400/55 bg-orange-950/65 text-orange-100 hover:bg-orange-900/75 cursor-pointer'
                      : 'border-slate-800 bg-ui-inset text-slate-600 cursor-not-allowed'
                  }`}
                >
                  Refine ×1
                </button>
                <button
                  type="button"
                  disabled={!isDocked || maxBatches < 5}
                  onClick={() => onRefineMaterial(recipe.id, 5)}
                  className={`py-1.5 px-2 rounded-lg border font-mono text-[11px] uppercase tracking-wider transition-colors ${
                    isDocked && maxBatches >= 5
                      ? 'border-orange-400/45 bg-orange-950/50 text-orange-200 hover:bg-orange-900/70 cursor-pointer'
                      : 'border-slate-800 bg-ui-inset text-slate-600 cursor-not-allowed'
                  }`}
                >
                  ×5
                </button>
                <button
                  type="button"
                  disabled={!canCraft}
                  onClick={() => onRefineMaterial(recipe.id, maxBatches)}
                  className={`py-1.5 px-2 rounded-lg border font-mono text-[11px] uppercase tracking-wider transition-colors tabular-nums ${
                    canCraft
                      ? 'border-amber-400/50 bg-amber-950/55 text-amber-100 hover:bg-amber-900/75 cursor-pointer'
                      : 'border-slate-800 bg-ui-inset text-slate-600 cursor-not-allowed'
                  }`}
                >
                  Max ({maxBatches})
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
