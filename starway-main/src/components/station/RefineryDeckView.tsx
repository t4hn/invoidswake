import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Flame,
  Lock,
  Wrench,
  X,
} from 'lucide-react';
import { UniverseState } from '../../types/universe';
import { getInventoryItemDef } from '../../simulation/inventory';
import {
  getLogbookMilestoneBonuses,
  getSurveyMilestoneById,
} from '../../simulation/logbook';
import {
  formatRefineryDuration,
  getAvailableStationItemCount,
  getMaxRefinableBatches,
  getRefinedMaterialDef,
  getRefineryJobBatchRemainingSeconds,
  getRefineryJobTotalRemainingSeconds,
  isRefineryRecipeUnlocked,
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
  deckCode?: string;
  lastFeedback?: RefineryFeedback | null;
  onRefineMaterial: (recipeId: string, batches: number) => void;
  onCancelRefineryJob: (jobId: string) => void;
  onOpenRepairUpgrade: () => void;
}

const GROUP_FILTERS: readonly {
  id: RefineryRecipeGroup | 'ALL';
  label: string;
}[] = [
  { id: 'ALL', label: 'All' },
  { id: 'INDUSTRIAL', label: 'Alloys' },
  { id: 'ORDNANCE', label: 'Ordnance' },
  { id: 'ENERGY_EXOTIC', label: 'Energy' },
  { id: 'XENOBIO', label: 'Xeno' },
  { id: 'SALVAGE', label: 'Salvage' },
];

export const RefineryDeckView: React.FC<RefineryDeckViewProps> = ({
  state,
  deckCode = 'DECK 04',
  lastFeedback = null,
  onRefineMaterial,
  onCancelRefineryJob,
  onOpenRepairUpgrade,
}) => {
  const [groupFilter, setGroupFilter] = useState<RefineryRecipeGroup | 'ALL'>(
    'ALL',
  );
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);
  const isDocked = state.ship.isDocked;
  const activeJobs = state.refineryJobs;
  const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);

  const visibleRecipes =
    groupFilter === 'ALL'
      ? REFINERY_RECIPES
      : REFINERY_RECIPES.filter((r) => r.group === groupFilter);

  const handleSelectGroup = (group: RefineryRecipeGroup | 'ALL') => {
    setGroupFilter(group);
    setExpandedRecipeId(null);
  };

  const toggleRecipe = (id: string) => {
    setExpandedRecipeId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="space-y-3">
      {/* Compact Header Strip */}
      <div className="rounded-xl border border-orange-500/35 bg-ui-card/85 px-3 py-2.5 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg border border-orange-500/40 bg-orange-950/50 text-orange-300 flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-orange-300 font-semibold truncate">
                {deckCode} · Refinery
              </span>
              {milestoneBonuses.refinerySpeedBonusPct > 0 && (
                <span className="px-1.5 py-[1px] rounded border border-purple-400/45 bg-purple-950/50 font-mono text-[9px] text-purple-200 tabular-nums shrink-0">
                  +{milestoneBonuses.refinerySpeedBonusPct}%
                </span>
              )}
            </div>
            {!isDocked && (
              <div className="inline-flex items-center gap-1 font-mono text-[9.5px] text-amber-300 mt-0.5">
                <Lock className="w-2.5 h-2.5" />
                Dock to queue batches
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenRepairUpgrade}
          className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-950/45 hover:bg-emerald-900/60 text-emerald-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
        >
          <Wrench className="w-3 h-3" />
          <span>Upgrades</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Compact Active Timed Processing Bays */}
      {activeJobs.length > 0 && (
        <section className="rounded-xl border border-amber-500/45 bg-ui-band/85 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-amber-200 font-semibold">
                Processing ({activeJobs.length})
              </span>
            </div>
            <span className="font-mono text-[9.5px] text-slate-400">
              Auto-deposits to Warehouse
            </span>
          </div>

          <div className="space-y-1.5">
            {activeJobs.map((job) => {
              const outDef = getRefinedMaterialDef(job.outputItemId);
              const batchPct = Math.max(
                0,
                Math.min(
                  100,
                  (job.elapsedInBatch / Math.max(0.1, job.durationPerBatch)) *
                    100,
                ),
              );
              const batchRem = getRefineryJobBatchRemainingSeconds(job);
              const totalRem = getRefineryJobTotalRemainingSeconds(job);
              const currentBatchNum = Math.min(
                job.totalBatches,
                job.completedBatches + 1,
              );

              return (
                <div
                  key={job.id}
                  className="rounded-lg border border-slate-700/80 bg-ui-inset px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <InventoryCategoryIcon
                        itemId={job.outputItemId}
                        category={outDef.category}
                        color={outDef.accentColor}
                        className="w-3.5 h-3.5 shrink-0"
                      />
                      <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate">
                        {outDef.name}
                      </span>
                      <span className="font-mono text-[9.5px] text-orange-200 tabular-nums shrink-0">
                        {currentBatchNum}/{job.totalBatches}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[10px] tabular-nums text-amber-200 font-semibold">
                        {batchRem.toFixed(1)}s
                        {job.totalBatches - job.completedBatches > 1 && (
                          <span className="text-slate-400 font-normal ml-1 hidden sm:inline">
                            ({formatRefineryDuration(totalRem)})
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCancelRefineryJob(job.id)}
                        title="Cancel remaining batches and refund inputs to Warehouse"
                        aria-label={`Cancel ${outDef.name}`}
                        className="w-6 h-6 rounded-md border border-slate-700/80 bg-ui-card hover:border-rose-500/50 hover:text-rose-200 text-slate-400 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-800/95 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-100 ease-linear"
                      style={{
                        width: `${batchPct}%`,
                        backgroundColor: outDef.accentColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Feedback */}
      {lastFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-orange-500/45 bg-orange-950/40 px-3 py-2 flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <div className="font-mono text-xs font-semibold text-orange-200 truncate">
              {lastFeedback.headline}
            </div>
            <div className="text-[10.5px] text-orange-100/80 truncate">
              {lastFeedback.detail}
            </div>
          </div>
          <Check className="w-4 h-4 text-orange-300 shrink-0" />
        </div>
      )}

      {/* Single-Row Scrollable Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {GROUP_FILTERS.map((tab) => {
          const active = groupFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectGroup(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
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

      {/* Expandable Recipe Rows */}
      <div className="space-y-2">
        {visibleRecipes.map((recipe) => {
          const outDef = getRefinedMaterialDef(recipe.outputItemId);
          const unlocked = isRefineryRecipeUnlocked(state, recipe);
          const reqMilestone = recipe.requiredMilestoneId
            ? getSurveyMilestoneById(recipe.requiredMilestoneId)
            : null;
          const inStock = Math.max(
            0,
            Math.floor(state.outpostWarehouse[recipe.outputItemId] ?? 0),
          );
          const maxBatches = unlocked
            ? getMaxRefinableBatches(state, recipe)
            : 0;
          const canCraft = unlocked && isDocked && maxBatches > 0;
          const effectiveBatchSeconds =
            recipe.processDurationSeconds /
            Math.max(1, milestoneBonuses.refinerySpeedMultiplier);
          const runningJob = activeJobs.find((j) => j.recipeId === recipe.id);
          const runningPct = runningJob
            ? Math.max(
                0,
                Math.min(
                  100,
                  (runningJob.elapsedInBatch /
                    Math.max(0.1, runningJob.durationPerBatch)) *
                    100,
                ),
              )
            : 0;
          const isOpen = expandedRecipeId === recipe.id;

          return (
            <div
              key={recipe.id}
              className={`rounded-xl border overflow-hidden transition-colors ${
                runningJob
                  ? 'border-amber-400/55 bg-ui-card/95'
                  : canCraft
                    ? isOpen
                      ? 'border-orange-400/65 bg-ui-card/95'
                      : 'border-orange-500/40 bg-ui-card/90 hover:border-orange-400/65'
                    : isOpen
                      ? 'border-slate-700 bg-ui-card/95'
                      : 'border-slate-800/90 bg-ui-card/75 hover:border-slate-700/80'
              }`}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleRecipe(recipe.id)}
                className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
              >
                <div
                  className="w-9 h-9 rounded-lg border bg-ui-inset flex items-center justify-center shrink-0"
                  style={{ borderColor: `${outDef.accentColor}44` }}
                >
                  <InventoryCategoryIcon
                    itemId={recipe.outputItemId}
                    category={outDef.category}
                    color={outDef.accentColor}
                    className="w-4 h-4"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-display text-sm font-semibold text-slate-100 truncate">
                        {recipe.name}
                      </span>
                      {recipe.blueprintBadge && (
                        <span
                          className={`px-1 py-[1px] rounded border font-mono text-[8.5px] uppercase shrink-0 ${
                            unlocked
                              ? 'border-purple-400/45 bg-purple-950/50 text-purple-200'
                              : 'border-slate-700 bg-ui-inset text-slate-500'
                          }`}
                        >
                          {recipe.blueprintBadge}
                        </span>
                      )}
                    </div>

                    {!unlocked ? (
                      <span className="font-mono text-[10px] text-purple-300 inline-flex items-center gap-1 shrink-0">
                        <Lock className="w-3 h-3" />
                        Locked
                      </span>
                    ) : runningJob ? (
                      <span className="font-mono text-[10px] text-amber-200 tabular-nums shrink-0">
                        {runningJob.completedBatches + 1}/
                        {runningJob.totalBatches} ·{' '}
                        {getRefineryJobBatchRemainingSeconds(
                          runningJob,
                        ).toFixed(0)}
                        s
                      </span>
                    ) : maxBatches > 0 ? (
                      <span className="font-mono text-[10px] text-orange-300 font-medium tabular-nums shrink-0">
                        Ready ×{maxBatches}
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-500 inline-flex items-center gap-1 tabular-nums shrink-0">
                        <Clock className="w-3 h-3" />
                        {formatRefineryDuration(effectiveBatchSeconds)}
                      </span>
                    )}
                  </div>

                  <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                    <span className={getResourceRarityTextClass(outDef.rarity)}>
                      {formatResourceRarity(outDef.rarity)}
                    </span>
                    {' · '}
                    {formatRefineryDuration(effectiveBatchSeconds)}/batch · Vault{' '}
                    <span className="text-slate-200">
                      {inStock.toLocaleString('en-US')}
                    </span>
                  </div>
                </div>

                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180 text-slate-300' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-slate-800/75 space-y-2.5">
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {recipe.summary}
                  </p>

                  {runningJob && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-1.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                        <span className="text-amber-200">
                          Batch {runningJob.completedBatches + 1}/
                          {runningJob.totalBatches}
                        </span>
                        <span className="text-amber-100">
                          {getRefineryJobBatchRemainingSeconds(
                            runningJob,
                          ).toFixed(1)}
                          s left
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-100 ease-linear"
                          style={{
                            width: `${runningPct}%`,
                            backgroundColor: outDef.accentColor,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Required Inputs */}
                  <div className="rounded-lg border border-slate-800/80 bg-ui-inset p-2.5 space-y-1.5">
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                      Per {recipe.outputQuantity}× {outDef.name}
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
                            {def ? (
                              <InventoryCategoryIcon
                                itemId={inp.itemId}
                                category={def.category}
                                color={def.accentColor}
                                className="w-3 h-3 shrink-0"
                              />
                            ) : (
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: '#94A3B8' }}
                              />
                            )}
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

                  {/* Batch Queue Buttons or Milestone Lock Banner */}
                  {!unlocked ? (
                    <div className="rounded-lg border border-purple-500/35 bg-purple-950/25 px-3 py-2 flex items-center gap-2 font-mono text-[10px] text-purple-200">
                      <Lock className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                      <span>
                        Locked · Reach{' '}
                        {reqMilestone
                          ? `${reqMilestone.title} (${reqMilestone.requiredCount} entries)`
                          : 'required Logbook Milestone'}
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={!canCraft}
                        onClick={() => onRefineMaterial(recipe.id, 1)}
                        className={`py-1.5 px-2 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider transition-colors ${
                          canCraft
                            ? 'border-orange-400/55 bg-orange-950/65 text-orange-100 hover:bg-orange-900/75 cursor-pointer'
                            : 'border-slate-800 bg-ui-inset text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        ×1
                      </button>
                      <button
                        type="button"
                        disabled={!isDocked || maxBatches < 5}
                        onClick={() => onRefineMaterial(recipe.id, 5)}
                        className={`py-1.5 px-2 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider transition-colors tabular-nums ${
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
                        className={`py-1.5 px-2 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider transition-colors tabular-nums ${
                          canCraft
                            ? 'border-amber-400/50 bg-amber-950/55 text-amber-100 hover:bg-amber-900/75 cursor-pointer'
                            : 'border-slate-800 bg-ui-inset text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        Max ({maxBatches})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
