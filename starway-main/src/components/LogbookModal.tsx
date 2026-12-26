import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Filter,
  Lock,
  MapPin,
  Navigation,
  Pickaxe,
  X,
} from 'lucide-react';
import {
  DepositRichness,
  LogbookCategory,
  LogbookEntry,
  ProspectedSiteRecord,
  ResourceId,
  UniverseState,
} from '../types/universe';
import { formatCredits } from '../simulation/contracts';
import {
  getLogbookMilestoneBonuses,
  getLogbookProgressStats,
  getLogbookVariantSpecs,
  LOGBOOK_CATALOG,
  LOGBOOK_CATEGORIES,
  SURVEY_MILESTONES,
} from '../simulation/logbook';
import {
  formatResourceRarity,
  getResourceDef,
  getResourceRarityTextClass,
  getRichnessRank,
  RESOURCE_LIST,
} from '../simulation/resources';
import { EmpireEmblemBadge } from './galaxySetup/EmpireEmblemBadge';
import { RichnessMeter } from './shared/RichnessMeter';

export interface LogbookModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onPlotRoute?: (gridX: number, gridY: number, label?: string) => void;
}

type LogbookTab = LogbookCategory | 'PROSPECTS';

interface ResourceProspectHit {
  resourceId: ResourceId;
  richness: DepositRichness;
  site: ProspectedSiteRecord;
  archetypeTitle: string;
}

export const LogbookModal: React.FC<LogbookModalProps> = ({
  isOpen,
  state,
  onClose,
  onPlotRoute,
}) => {
  const [activeTab, setActiveTab] = useState<LogbookTab>('STARS_REMNANTS');
  const [showMilestones, setShowMilestones] = useState<boolean>(false);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [expandedSites, setExpandedSites] = useState<Record<string, boolean>>(
    {},
  );
  const [selectedResourceFilter, setSelectedResourceFilter] = useState<
    ResourceId | 'ALL'
  >('ALL');
  const [richOnly, setRichOnly] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const stats = useMemo(
    () => getLogbookProgressStats(state.logbook),
    [state.logbook],
  );
  const milestoneBonuses = useMemo(
    () => getLogbookMilestoneBonuses(state.logbook),
    [state.logbook],
  );

  // Build deduplicated galactic resource prospect index from all scanned Logbook sites
  const allProspectHits = useMemo(() => {
    const hits: ResourceProspectHit[] = [];
    const seenKeys = new Set<string>();

    for (const spec of LOGBOOK_CATALOG) {
      const entry: LogbookEntry | undefined = state.logbook[spec.id];
      if (!entry) continue;
      for (const site of entry.prospectedSites) {
        for (const dep of site.deposits) {
          const dedupKey = `${site.bodyId}::${dep.resourceId}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          hits.push({
            resourceId: dep.resourceId,
            richness: dep.richness,
            site,
            archetypeTitle: spec.title,
          });
        }
      }
    }

    hits.sort((a, b) => {
      const rankDiff =
        getRichnessRank(b.richness) - getRichnessRank(a.richness);
      if (rankDiff !== 0) return rankDiff;
      return b.site.scannedAt - a.site.scannedAt;
    });
    return hits;
  }, [state.logbook]);

  const discoveredResourceIds = useMemo(() => {
    const set = new Set<ResourceId>();
    for (const hit of allProspectHits) {
      set.add(hit.resourceId);
    }
    return RESOURCE_LIST.filter((r) => set.has(r.id));
  }, [allProspectHits]);

  const filteredProspects = useMemo(() => {
    return allProspectHits.filter((hit) => {
      if (
        selectedResourceFilter !== 'ALL' &&
        hit.resourceId !== selectedResourceFilter
      ) {
        return false;
      }
      if (richOnly && hit.richness !== 'RICH') {
        return false;
      }
      return true;
    });
  }, [allProspectHits, selectedResourceFilter, richOnly]);

  if (!isOpen) return null;

  const categoryEntries =
    activeTab !== 'PROSPECTS'
      ? LOGBOOK_CATALOG.filter((spec) => spec.category === activeTab).sort(
          (a, b) => {
            const aDisc = state.logbook[a.id] ? 1 : 0;
            const bDisc = state.logbook[b.id] ? 1 : 0;
            return bDisc - aDisc;
          },
        )
      : [];

  const handleSelectTab = (tab: LogbookTab) => {
    setActiveTab(tab);
    setExpandedEntryId(null);
  };

  const toggleEntry = (id: string) => {
    setExpandedEntryId((prev) => (prev === id ? null : id));
  };

  const toggleExpandSites = (id: string) => {
    setExpandedSites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Galactic Logbook"
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Compact Header */}
      <div className="px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top,12px))] pb-3 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
        <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <EmpireEmblemBadge
              heraldry={state.playerIdentity.heraldry}
              size="sm"
              label={`${state.playerIdentity.empireName} emblem`}
            />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                Galactic Logbook
              </h2>
              <div className="font-mono text-[10.5px] text-slate-400 tabular-nums truncate">
                {stats.discoveredCount}/{stats.totalCount} cataloged ·{' '}
                {stats.percent}%
                {stats.currentMilestone
                  ? ` · ${stats.currentMilestone.title}`
                  : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Logbook"
            className="w-9 h-9 rounded-xl border border-slate-700/80 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Slim Completion & Milestone Strip */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-slate-800/80 bg-ui-band/85 shrink-0">
        <div className="w-full max-w-4xl mx-auto space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-[11px] font-mono">
              <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="text-slate-200 truncate">
                {stats.nextMilestone
                  ? `${stats.nextMilestone.title} (${stats.discoveredCount}/${stats.nextMilestone.requiredCount})`
                  : 'All Milestones Complete'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowMilestones((v) => !v)}
              className="font-mono text-[10.5px] text-amber-300/90 hover:text-amber-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              Milestones
              {showMilestones ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-amber-300 transition-all duration-300"
              style={{ width: `${stats.percent}%` }}
            />
          </div>

          {showMilestones && (
            <div className="space-y-2 pt-1">
              {milestoneBonuses.earnedMilestoneIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] tabular-nums">
                  {milestoneBonuses.scannerRangeBonusPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-cyan-500/40 bg-cyan-950/40 text-cyan-200">
                      +{milestoneBonuses.scannerRangeBonusPct}% Scan
                    </span>
                  )}
                  {milestoneBonuses.extractionSpeedBonusPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200">
                      +{milestoneBonuses.extractionSpeedBonusPct}% Mining
                    </span>
                  )}
                  {milestoneBonuses.salvageSpeedBonusPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-orange-500/40 bg-orange-950/40 text-orange-200">
                      +{milestoneBonuses.salvageSpeedBonusPct}% Salvage
                    </span>
                  )}
                  {milestoneBonuses.contractPayoutBonusPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-200">
                      +{milestoneBonuses.contractPayoutBonusPct}% CR
                    </span>
                  )}
                  {milestoneBonuses.refinerySpeedBonusPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-purple-500/40 bg-purple-950/40 text-purple-200">
                      +{milestoneBonuses.refinerySpeedBonusPct}% Refinery
                    </span>
                  )}
                  {milestoneBonuses.unlockedBlueprintIds.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded border border-fuchsia-500/40 bg-fuchsia-950/40 text-fuchsia-200">
                      Archivist Blueprints
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                {SURVEY_MILESTONES.map((m) => {
                  const earned = stats.discoveredCount >= m.requiredCount;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-lg border px-2.5 py-2 flex sm:flex-col items-center sm:items-stretch justify-between gap-2 ${
                        earned
                          ? 'border-amber-400/45 bg-amber-950/25'
                          : 'border-slate-800/80 bg-ui-base/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-mono text-[9.5px] tabular-nums">
                          <span
                            className={
                              earned ? 'text-amber-300' : 'text-slate-500'
                            }
                          >
                            {m.requiredCount}
                          </span>
                          {earned && (
                            <Check className="w-3 h-3 text-amber-300 shrink-0" />
                          )}
                          <span
                            className={`font-display text-xs font-medium truncate ${
                              earned ? 'text-amber-100' : 'text-slate-300'
                            }`}
                          >
                            {m.title}
                          </span>
                        </div>
                        <div
                          className={`font-mono text-[9.5px] truncate mt-0.5 ${
                            earned ? 'text-emerald-300' : 'text-slate-400'
                          }`}
                        >
                          {m.rewardSummary}
                        </div>
                      </div>

                      <div className="font-mono text-[9.5px] text-amber-300/90 tabular-nums shrink-0">
                        +{formatCredits(m.creditGrant)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Category & Resource Prospect Tabs */}
      <div className="px-4 sm:px-6 py-2 border-b border-slate-800/80 bg-ui-base/90 shrink-0 overflow-x-auto">
        <div className="w-full max-w-4xl mx-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {LOGBOOK_CATEGORIES.map((cat) => {
              const catStats = stats.byCategory[cat.id];
              const isActive = activeTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectTab(cat.id)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-mono text-[10.5px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'border-sky-400/70 bg-ui-accent-bg text-sky-100'
                      : 'border-slate-800/90 bg-ui-card text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="text-[9.5px] opacity-75 tabular-nums">
                    {catStats.discovered}/{catStats.total}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleSelectTab('PROSPECTS')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-mono text-[10.5px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'PROSPECTS'
                  ? 'border-emerald-400/70 bg-[#0A2622] text-emerald-100'
                  : 'border-slate-800/90 bg-ui-card text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Pickaxe className="w-3 h-3" />
              <span>Prospects</span>
              <span className="text-[9.5px] opacity-75 tabular-nums">
                {allProspectHits.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Body */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-3.5 pb-[max(2rem,env(safe-area-inset-bottom,32px))]">
        <div className="w-full max-w-4xl mx-auto space-y-2">
          {activeTab !== 'PROSPECTS' ? (
            categoryEntries.map((spec) => {
              const entry = state.logbook[spec.id];
              const isOpen = expandedEntryId === spec.id;

              if (!entry) {
                return (
                  <div
                    key={spec.id}
                    className="rounded-xl border border-slate-800/75 bg-ui-header/60 overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleEntry(spec.id)}
                      className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-lg border border-slate-800 bg-ui-base flex items-center justify-center shrink-0">
                        <Lock className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-medium text-slate-400 truncate">
                            Uncharted Entry
                          </span>
                          <span className="font-mono text-[9.5px] text-slate-600 uppercase shrink-0">
                            Hint
                          </span>
                        </div>
                        {!isOpen && (
                          <div className="font-mono text-[10px] text-slate-500 truncate mt-0.5">
                            {spec.fieldHint}
                          </div>
                        )}
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-600 shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-slate-400' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="px-3.5 pb-3 pt-2 border-t border-slate-800/60">
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Field Hint: {spec.fieldHint}
                        </p>
                      </div>
                    )}
                  </div>
                );
              }

              const variantSpecs = getLogbookVariantSpecs(spec.id);
              const discoveredVariantsSet = new Set(
                entry.discoveredVariants ?? [],
              );
              const isSitesExpanded = Boolean(expandedSites[spec.id]);
              const visibleSites = isSitesExpanded
                ? entry.prospectedSites
                : entry.prospectedSites.slice(0, 2);

              return (
                <article
                  key={spec.id}
                  className={`rounded-xl border overflow-hidden transition-colors ${
                    isOpen
                      ? 'border-slate-700 bg-ui-card/95'
                      : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleEntry(spec.id)}
                    className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-slate-900"
                      style={{ backgroundColor: spec.accentColor }}
                      aria-hidden="true"
                    />

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-slate-50 truncate">
                          {spec.title}
                        </span>
                        <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums shrink-0">
                          {variantSpecs.length > 0 && (
                            <span
                              className={
                                discoveredVariantsSet.size ===
                                variantSpecs.length
                                  ? 'text-emerald-300'
                                  : 'text-amber-300'
                              }
                            >
                              {discoveredVariantsSet.size}/{variantSpecs.length}
                            </span>
                          )}
                          <span className="text-slate-400">
                            {entry.scanCount}×
                          </span>
                        </div>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                        {spec.subtitle} · {entry.firstSectorName} (
                        {entry.firstGridX}, {entry.firstGridY})
                      </div>
                    </div>

                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-slate-300' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-800/75 space-y-3">
                      <p className="text-xs text-slate-300/90 leading-relaxed">
                        {spec.description}
                      </p>

                      {spec.typicalResources.length > 0 && (
                        <div className="font-mono text-[10.5px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-slate-500">Yield:</span>
                          {spec.typicalResources.map((rid, idx) => {
                            const rDef = getResourceDef(rid);
                            return (
                              <span
                                key={rid}
                                className="inline-flex items-center gap-1 text-slate-300"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: rDef.accentColor }}
                                  aria-hidden="true"
                                />
                                {rDef.name}
                                {idx < spec.typicalResources.length - 1 ? (
                                  <span className="text-slate-600 ml-1">·</span>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* Colour Morph Checklist (SPACEBORNE_LIFE) */}
                      {variantSpecs.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="font-mono text-[9.5px] text-slate-500 uppercase tracking-wider">
                            Colour Morphs ({discoveredVariantsSet.size}/
                            {variantSpecs.length})
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {variantSpecs.map((v) => {
                              const found = discoveredVariantsSet.has(v.id);
                              return (
                                <span
                                  key={v.id}
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10px] ${
                                    found
                                      ? 'border-slate-700/90 bg-ui-base text-slate-100'
                                      : 'border-slate-800/70 bg-ui-base/40 text-slate-500'
                                  }`}
                                >
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${found ? '' : 'opacity-30'}`}
                                    style={{ backgroundColor: v.accentColor }}
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {v.rarity === 'APEX' ? '★ ' : ''}
                                    {found ? v.label : '???'}
                                  </span>
                                  {found && (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Prospected Sites */}
                      {entry.prospectedSites.length > 0 && (
                        <div className="rounded-lg border border-slate-800/80 bg-ui-base/85 px-3 py-2 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[9.5px] text-slate-500 uppercase tracking-wider">
                              Sites ({entry.prospectedSites.length})
                            </span>
                            {entry.prospectedSites.length > 2 && (
                              <button
                                type="button"
                                onClick={() => toggleExpandSites(spec.id)}
                                className="font-mono text-[10px] text-sky-300 hover:text-sky-200 cursor-pointer"
                              >
                                {isSitesExpanded
                                  ? 'Show fewer'
                                  : `Show all ${entry.prospectedSites.length}`}
                              </button>
                            )}
                          </div>

                          <div className="space-y-2">
                            {visibleSites.map((site) => (
                              <div
                                key={site.bodyId}
                                className="pt-2 border-t border-slate-800/70 first:pt-0 first:border-t-0 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-slate-100 truncate">
                                    {site.bodyName}
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono text-[10px] text-sky-300/90 tabular-nums flex items-center gap-1">
                                      <MapPin className="w-3 h-3 text-sky-400/70" />
                                      {site.sectorName} ({site.gridX},{' '}
                                      {site.gridY})
                                    </span>
                                    {onPlotRoute &&
                                      (site.gridX !== state.currentGridX ||
                                        site.gridY !== state.currentGridY) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onPlotRoute(
                                              site.gridX,
                                              site.gridY,
                                              site.sectorName,
                                            );
                                            onClose();
                                          }}
                                          className="px-2 py-0.5 rounded border border-emerald-500/45 bg-emerald-950/45 hover:bg-emerald-900/65 text-emerald-200 font-mono text-[9.5px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                                        >
                                          <Navigation className="w-2.5 h-2.5" />
                                          Route
                                        </button>
                                      )}
                                  </div>
                                </div>
                                {site.deposits.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    {site.deposits.map((dep) => {
                                      const rDef = getResourceDef(
                                        dep.resourceId,
                                      );
                                      return (
                                        <span
                                          key={`${site.bodyId}-${dep.resourceId}`}
                                          className="inline-flex items-center gap-1 text-[10.5px] text-slate-300"
                                        >
                                          <span
                                            className="w-1.5 h-1.5 rounded-full shrink-0"
                                            style={{
                                              backgroundColor: rDef.accentColor,
                                            }}
                                            aria-hidden="true"
                                          />
                                          <span>{rDef.name}</span>
                                          <RichnessMeter
                                            compact
                                            richness={dep.richness}
                                          />
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          ) : (
            <div className="space-y-3">
              {/* Compact Resource Filter Strip */}
              <div className="rounded-xl border border-slate-800/90 bg-ui-band/85 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-slate-400">
                    <Filter className="w-3 h-3 text-slate-400" />
                    <span>Filter Resource</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRichOnly((v) => !v)}
                    aria-pressed={richOnly}
                    className={`px-2 py-0.5 rounded-lg border font-mono text-[10px] transition-colors cursor-pointer whitespace-nowrap ${
                      richOnly
                        ? 'border-emerald-400/70 bg-emerald-950/50 text-emerald-200'
                        : 'border-slate-700/80 bg-ui-card text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {richOnly ? 'Rich Only: ON' : 'Rich Only'}
                  </button>
                </div>

                {discoveredResourceIds.length > 0 ? (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setSelectedResourceFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] transition-colors cursor-pointer shrink-0 ${
                        selectedResourceFilter === 'ALL'
                          ? 'border-sky-400/70 bg-ui-accent-bg text-sky-100'
                          : 'border-slate-800 bg-ui-header text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      All
                    </button>
                    {discoveredResourceIds.map((res) => {
                      const active = selectedResourceFilter === res.id;
                      return (
                        <button
                          key={res.id}
                          type="button"
                          onClick={() => setSelectedResourceFilter(res.id)}
                          className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                            active
                              ? 'border-sky-400/70 bg-ui-accent-bg text-sky-100'
                              : 'border-slate-800 bg-ui-header text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: res.accentColor }}
                            aria-hidden="true"
                          />
                          {res.name}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Scan worlds, belts, phenomena, or fauna to catalog resource
                    seams.
                  </p>
                )}
              </div>

              {/* Compact Prospect Hit Rows */}
              {filteredProspects.length > 0 ? (
                <div className="space-y-1.5">
                  {filteredProspects.map((hit) => {
                    const def = getResourceDef(hit.resourceId);
                    return (
                      <div
                        key={`${hit.site.bodyId}-${hit.resourceId}`}
                        className="rounded-xl border border-slate-800/90 bg-ui-card/85 px-3 py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: def.accentColor }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-sm font-semibold text-slate-100 truncate">
                                {def.name}
                              </span>
                              <RichnessMeter compact richness={hit.richness} />
                            </div>
                            <div className="font-mono text-[10px] text-slate-400 tabular-nums truncate">
                              {hit.site.sectorName} ({hit.site.gridX},{' '}
                              {hit.site.gridY}) ·{' '}
                              <span
                                className={getResourceRarityTextClass(
                                  def.rarity,
                                )}
                              >
                                {formatResourceRarity(def.rarity)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {onPlotRoute &&
                          (hit.site.gridX !== state.currentGridX ||
                            hit.site.gridY !== state.currentGridY) && (
                            <button
                              type="button"
                              onClick={() => {
                                onPlotRoute(
                                  hit.site.gridX,
                                  hit.site.gridY,
                                  hit.site.sectorName,
                                );
                                onClose();
                              }}
                              className="px-2.5 py-1 rounded-lg border border-emerald-500/45 bg-emerald-950/45 hover:bg-emerald-900/65 text-emerald-200 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                            >
                              <Navigation className="w-3 h-3" />
                              Route
                            </button>
                          )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800/80 bg-ui-header/75 p-5 text-center text-xs text-slate-400">
                  {allProspectHits.length === 0
                    ? 'No prospected deposits logged yet. Fire a Sensor Pulse near worlds or belts to populate this index.'
                    : 'No logged deposits match the current filter.'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
