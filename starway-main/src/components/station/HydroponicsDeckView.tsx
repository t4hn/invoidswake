import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Lock,
  Package,
  Sparkles,
  Sprout,
  Star,
  Trash2,
} from 'lucide-react';
import { HydroponicsCropId, UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import {
  formatHydroponicsDuration,
  getFarmingLevelInfo,
  getHydroponicsBedRemainingSeconds,
  getHydroponicsOdds,
  HYDROPONICS_CROPS,
  HYDROPONICS_CROP_MAP,
  isHydroponicsBedReady,
} from '../../simulation/hydroponics';
import { getInventoryItemDef } from '../../simulation/inventory';
import { getAvailableStationItemCount } from '../../simulation/refinery';
import {
  COLONY_TIER_SPECS,
  getColonyCycleYieldPreview,
  isColonyEstablishing,
} from '../../simulation/colonies';
import { getStationDeckLevel, getStationModifiers } from '../../simulation/stationDecks';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';

export interface HydroponicsFeedback {
  id: number;
  tone: 'standard' | 'rare' | 'golden' | 'info';
  headline: string;
  detail: string;
}

export interface HydroponicsDeckViewProps {
  state: UniverseState;
  deckCode?: string;
  lastFeedback?: HydroponicsFeedback | null;
  onPlantCrop: (bedIndex: number, cropId: HydroponicsCropId) => void;
  onUprootBed: (bedIndex: number) => void;
  onHarvestBed: (bedIndex: number) => void;
  onHarvestAllReady: () => void;
  onOpenStorage: () => void;
}

export const HydroponicsDeckView: React.FC<HydroponicsDeckViewProps> = ({
  state,
  deckCode = 'DECK 06',
  lastFeedback = null,
  onPlantCrop,
  onUprootBed,
  onHarvestBed,
  onHarvestAllReady,
  onOpenStorage,
}) => {
  const [expandedBedIndex, setExpandedBedIndex] = useState<number | null>(null);
  const [tierFilter, setTierFilter] = useState<0 | 1 | 2 | 3>(0);

  const isDocked = state.ship.isDocked;
  const deckLevel = getStationDeckLevel(state, 'HYDROPONICS');
  const mods = getStationModifiers(state);
  const hydro = state.hydroponicsState;
  const levelInfo = getFarmingLevelInfo(hydro.farmingXp);
  const odds = getHydroponicsOdds(state);

  const bedMap = new Map(hydro.beds.map((b) => [b.bedIndex, b]));
  const readyCount = hydro.beds.filter((b) => isHydroponicsBedReady(b)).length;
  const occupiedCount = hydro.beds.length;

  const visibleCrops =
    tierFilter === 0
      ? HYDROPONICS_CROPS
      : HYDROPONICS_CROPS.filter((c) => c.tier === tierFilter);

  const toggleBed = (idx: number) => {
    setExpandedBedIndex((prev) => (prev === idx ? null : idx));
  };

  const feedbackStyles =
    lastFeedback?.tone === 'golden'
      ? 'border-amber-400/60 bg-amber-950/45 text-amber-100'
      : lastFeedback?.tone === 'rare'
        ? 'border-sky-400/55 bg-sky-950/45 text-sky-100'
        : lastFeedback?.tone === 'standard'
          ? 'border-emerald-400/50 bg-emerald-950/40 text-emerald-100'
          : 'border-slate-700/80 bg-ui-card/90 text-slate-200';

  return (
    <div className="space-y-3">
      {/* Compact Header Strip */}
      <div className="rounded-xl border border-emerald-500/35 bg-ui-card/85 px-3 py-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-emerald-500/40 bg-emerald-950/50 text-emerald-300 flex items-center justify-center shrink-0">
              <Sprout className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300/90">
                  {deckCode} · Mk {deckLevel === 3 ? 'III' : deckLevel === 2 ? 'II' : 'I'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 font-mono text-[9.5px] uppercase tracking-wider text-emerald-200">
                  Farming Lv {levelInfo.level}/{levelInfo.maxLevel}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700/70 font-mono text-[9.5px] text-slate-300">
                  {Math.round(odds.effectiveSpeedMultiplier * 100)}% Speed
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap font-mono">
                <span className="text-sky-300">
                  Rare {Math.round(odds.rareChance * 1000) / 10}%
                </span>
                <span>·</span>
                <span className="text-amber-300">
                  Golden {Math.round(odds.goldenChance * 1000) / 10}%
                </span>
                {odds.doubleYieldChance > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-emerald-300">
                      2× Yield {Math.round(odds.doubleYieldChance * 100)}%
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {readyCount > 0 && (
              <button
                type="button"
                disabled={!isDocked}
                onClick={onHarvestAllReady}
                className="h-8 px-3 rounded-lg border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-45 text-amber-100 font-display text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Harvest All ({readyCount})
              </button>
            )}
            <button
              type="button"
              onClick={onOpenStorage}
              className="h-8 px-2.5 rounded-lg border border-slate-700/80 bg-ui-band/70 hover:bg-ui-hover text-slate-300 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Package className="w-3.5 h-3.5 text-teal-300" />
              Storage
            </button>
          </div>
        </div>

        {/* Farming XP Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>
              {levelInfo.nextLevelXp !== null
                ? `Mastery XP: ${levelInfo.xpIntoLevel} / ${levelInfo.xpNeededForNext} to Lv ${levelInfo.level + 1}`
                : `Mastery Maxed · ${levelInfo.currentXp.toLocaleString()} Total XP`}
            </span>
            <span>
              Harvested: {hydro.totalHarvests} ({hydro.rareHarvests} Rare ·{' '}
              {hydro.goldenHarvests} Golden)
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-900/90 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-300 transition-all duration-300"
              style={{ width: `${Math.round(levelInfo.progressRatio * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {lastFeedback && (
        <div
          className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${feedbackStyles}`}
        >
          <div className="min-w-0">
            <div className="font-display font-semibold flex items-center gap-1.5">
              {lastFeedback.tone === 'golden' && (
                <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
              )}
              {lastFeedback.tone === 'rare' && (
                <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              )}
              <span className="truncate">{lastFeedback.headline}</span>
            </div>
            <div className="text-[11px] opacity-85 truncate">
              {lastFeedback.detail}
            </div>
          </div>
        </div>
      )}

      {/* Info Notice: Travel to Sell */}
      <div className="rounded-lg border border-slate-800/90 bg-slate-950/50 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          Harvested flora is deposited into your{' '}
          <strong className="text-slate-200">Outpost Warehouse</strong>. Load
          crops into ship cargo to sell at{' '}
          <strong className="text-amber-300">Free Traders</strong> or{' '}
          <strong className="text-sky-300">NPC Outposts</strong>.
        </span>
        <span className="font-mono text-[10px] text-emerald-300 shrink-0">
          {occupiedCount}/{mods.hydroponicsBedCount} Beds Active
        </span>
      </div>

      {/* Grow Beds Expandable List */}
      <div className="space-y-2">
        {Array.from({ length: mods.hydroponicsBedCount }, (_, bedIndex) => {
          const bed = bedMap.get(bedIndex) ?? null;
          const crop = bed ? HYDROPONICS_CROP_MAP[bed.cropId] : null;
          const ready = bed ? isHydroponicsBedReady(bed) : false;
          const progressPct = bed
            ? Math.min(100, Math.round((bed.elapsedSeconds / bed.totalDurationSeconds) * 100))
            : 0;
          const remainingSec = bed
            ? getHydroponicsBedRemainingSeconds(bed, odds.effectiveSpeedMultiplier)
            : 0;
          const isExpanded = expandedBedIndex === bedIndex;

          return (
            <div
              key={bedIndex}
              className={`rounded-xl border transition-colors overflow-hidden ${
                ready
                  ? 'border-amber-400/55 bg-amber-950/20'
                  : bed
                    ? 'border-emerald-500/35 bg-ui-card/85'
                    : 'border-slate-800/90 bg-ui-card/65'
              }`}
            >
              {/* Row Summary */}
              <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleBed(bedIndex)}
                  className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 font-mono text-xs font-semibold ${
                      ready
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                        : bed
                          ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                          : 'border-slate-700/80 bg-slate-900/80 text-slate-500'
                    }`}
                  >
                    B{bedIndex + 1}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-sm font-semibold text-slate-100 truncate">
                        {crop ? crop.name : `Grow Bed ${bedIndex + 1} · Empty`}
                      </span>
                      {crop && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700/70 font-mono text-[9.5px] text-slate-300">
                          Tier {crop.tier}
                        </span>
                      )}
                      {ready && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 font-mono text-[9.5px] uppercase tracking-wider text-amber-200">
                          Ready to Harvest
                        </span>
                      )}
                    </div>

                    {bed && !ready && (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="flex-1 max-w-xs h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className="h-full bg-emerald-400 transition-all duration-300"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-emerald-300 tabular-nums shrink-0 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatHydroponicsDuration(remainingSec)} ({progressPct}%)
                        </span>
                      </div>
                    )}

                    {!bed && (
                      <div className="text-[11px] text-slate-400">
                        Click to choose a crop to plant (Water Ice + Verdant Spores)
                      </div>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {ready && (
                    <button
                      type="button"
                      disabled={!isDocked}
                      onClick={() => onHarvestBed(bedIndex)}
                      className="h-8 px-3 rounded-lg border border-amber-400/60 bg-amber-500/25 hover:bg-amber-500/35 disabled:opacity-45 text-amber-100 font-display text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Harvest
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleBed(bedIndex)}
                    aria-label={isExpanded ? 'Collapse bed' : 'Expand bed'}
                    className="w-8 h-8 rounded-lg border border-slate-700/70 bg-slate-900/60 hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Expanded Details / Crop Picker */}
              {isExpanded && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-800/80 bg-slate-950/45 space-y-2.5">
                  {bed && crop ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="text-xs text-slate-300 space-y-0.5">
                        <p>{crop.description}</p>
                        <div className="font-mono text-[10.5px] text-slate-400">
                          Base Value: {formatCredits(crop.baseTradeValue)} · Rare:{' '}
                          {formatCredits(Math.round(crop.baseTradeValue * 2.5))} ·
                          Golden: {formatCredits(Math.round(crop.baseTradeValue * 6))} ·
                          +{crop.xpReward} XP
                        </div>
                      </div>
                      {!ready && (
                        <button
                          type="button"
                          disabled={!isDocked}
                          onClick={() => onUprootBed(bedIndex)}
                          className="h-8 px-2.5 rounded-lg border border-rose-500/45 bg-rose-950/30 hover:bg-rose-900/45 disabled:opacity-45 text-rose-200 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Uproot (Refund)
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Tier Filter Pills */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          Select Crop to Plant (No Credit Cost)
                        </span>
                        <div className="flex items-center gap-1">
                          {([0, 1, 2, 3] as const).map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              onClick={() => setTierFilter(tier)}
                              className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer transition-colors ${
                                tierFilter === tier
                                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {tier === 0 ? 'All' : `T${tier}`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {visibleCrops.map((c) => {
                          const tierLocked = c.tier > mods.hydroponicsMaxCropTier;
                          const canAfford = c.inputs.every(
                            (cost) =>
                              getAvailableStationItemCount(state, cost.itemId) >=
                              cost.quantity,
                          );
                          const effectiveSec =
                            c.growDurationSeconds /
                            Math.max(0.1, odds.effectiveSpeedMultiplier);

                          return (
                            <div
                              key={c.id}
                              className={`rounded-lg border p-2.5 flex flex-col justify-between gap-2 ${
                                tierLocked
                                  ? 'border-slate-800/80 bg-slate-900/40 opacity-65'
                                  : 'border-slate-700/80 bg-ui-card/80'
                              }`}
                            >
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Sprout
                                      className="w-3.5 h-3.5 shrink-0"
                                      style={{ color: c.accentColor }}
                                    />
                                    <span className="font-display text-xs font-semibold text-slate-100 truncate">
                                      {c.name}
                                    </span>
                                  </div>
                                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                    T{c.tier} · {formatHydroponicsDuration(effectiveSec)}
                                  </span>
                                </div>

                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {c.inputs.map((inp) => {
                                    const def = getInventoryItemDef(inp.itemId);
                                    const have = getAvailableStationItemCount(
                                      state,
                                      inp.itemId,
                                    );
                                    const ok = have >= inp.quantity;
                                    return (
                                      <span
                                        key={inp.itemId}
                                        className={`px-1.5 py-0.5 rounded border font-mono text-[10px] inline-flex items-center gap-1 ${
                                          ok
                                            ? 'border-slate-700 bg-slate-900/80 text-slate-200'
                                            : 'border-rose-500/40 bg-rose-950/35 text-rose-300'
                                        }`}
                                      >
                                        {def && (
                                          <InventoryCategoryIcon
                                            category={def.category}
                                            color={def.accentColor}
                                            itemId={def.id}
                                            className="w-3 h-3"
                                          />
                                        )}
                                        {def?.name ?? inp.itemId} {have}/{inp.quantity}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                                <span className="font-mono text-[10px] text-amber-300/90">
                                  {formatCredits(c.baseTradeValue)} · +{c.xpReward} XP
                                </span>
                                {tierLocked ? (
                                  <span className="font-mono text-[10px] text-slate-400 inline-flex items-center gap-1">
                                    <Lock className="w-3 h-3" />
                                    Mk {c.tier === 3 ? 'III' : 'II'}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!isDocked || !canAfford}
                                    onClick={() => {
                                      onPlantCrop(bedIndex, c.id);
                                      setExpandedBedIndex(null);
                                    }}
                                    className="h-7 px-2.5 rounded-md border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-100 font-display text-[11px] font-semibold cursor-pointer transition-colors"
                                  >
                                    Plant
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Active Planetary Colonies Supply Ledger */}
      {state.planetaryColonies &&
        Object.keys(state.planetaryColonies).length > 0 && (
          <div className="rounded-xl border border-emerald-500/30 bg-ui-card/85 px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300/90">
                Colony Supply Network ({Object.keys(state.planetaryColonies).length})
              </span>
              <span className="font-mono text-[9.5px] text-slate-400">
                Shuttles pull from Station Warehouse
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {Object.values(state.planetaryColonies).map((col) => {
                const establishing = isColonyEstablishing(col);
                const y = getColonyCycleYieldPreview(col);
                const tSpec = COLONY_TIER_SPECS[col.tier];
                return (
                  <div
                    key={col.id}
                    className="rounded-lg border border-slate-800/90 bg-slate-950/60 px-2.5 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-semibold text-slate-100 truncate">
                        {col.name}
                      </div>
                      <div className="font-mono text-[9.5px] text-slate-400">
                        {establishing
                          ? `Establishing Tier I Landing Hub…`
                          : `T${col.tier} · Needs Tier ${tSpec.requiredCropTier}+ Crop · +${formatCredits(y.creditsPerCycle)}/${y.cycleDurationSeconds}s`}
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-semibold border shrink-0 tabular-nums ${
                        establishing
                          ? 'border-cyan-400/55 bg-cyan-500/20 text-cyan-200'
                          : y.isThriving
                            ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200'
                            : col.autoSupply
                              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {establishing
                        ? `FOUNDING · ${Math.ceil(col.foundingRemainingSeconds ?? 0)}s`
                        : y.isThriving
                          ? 'THRIVING'
                          : col.autoSupply
                            ? 'NEEDS CROPS'
                            : 'PAUSED'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
    </div>
  );
};
