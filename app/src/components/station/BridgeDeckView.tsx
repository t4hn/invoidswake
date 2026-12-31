import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Coins,
  Navigation,
  Pin,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ContractTier,
  SalvageLeadKind,
  SurveyContract,
  UniverseState,
} from '../../types/universe';
import {
  formatContractCategoryLabel,
  formatContractTierLabel,
  formatCredits,
  formatSalvageLeadKindLabel,
  getEffectiveContractRewardCredits,
  getLeadHopsFrom,
  getLogbookMilestoneBonuses,
  getStationModifiers,
  getUnlockedContractMaxTier,
} from '../../simulation/engine';
import { resolvePlayerPrimaryColor } from '../../simulation/identity';

export interface BridgeFeedback {
  id: number;
  tone: 'success' | 'info' | 'warning';
  headline: string;
  detail: string;
}

export interface BridgeDeckViewProps {
  state: UniverseState;
  stationLabel: string;
  lastFeedback?: BridgeFeedback | null;
  onAcceptContract: (contractId: string) => void;
  onAbandonContract: (contractId: string) => void;
  onClaimContract: (contractId: string) => void;
  onTogglePinContract: (contractId: string) => void;
  onRefreshContracts: () => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onDismissSalvageLead: (leadId: string) => void;
}

type BridgeTab = 'ACTIVE' | 'AVAILABLE' | 'LEADS';

function formatShortTier(tier: ContractTier): string {
  return tier === 3 ? 'T3' : tier === 2 ? 'T2' : 'T1';
}

function getTierTextClass(tier: ContractTier): string {
  switch (tier) {
    case 1:
      return 'text-sky-300';
    case 2:
      return 'text-amber-300';
    case 3:
      return 'text-purple-300';
  }
}

function getTierAccentBorderClass(tier: ContractTier): string {
  switch (tier) {
    case 1:
      return 'border-sky-500/35';
    case 2:
      return 'border-amber-500/35';
    case 3:
      return 'border-purple-500/40';
  }
}

function getLeadKindTextClass(kind: SalvageLeadKind): string {
  switch (kind) {
    case 'ANOMALY_SIGNAL':
      return 'text-purple-300';
    case 'WRECK_FIELD':
      return 'text-amber-300';
    case 'RICH_PROSPECT':
      return 'text-emerald-300';
  }
}

export const BridgeDeckView: React.FC<BridgeDeckViewProps> = ({
  state,
  lastFeedback = null,
  onAcceptContract,
  onAbandonContract,
  onClaimContract,
  onTogglePinContract,
  onRefreshContracts,
  onPlotRoute,
  onDismissSalvageLead,
}) => {
  const isDocked = state.ship.isDocked;
  const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);
  const maxTier = getUnlockedContractMaxTier(
    state.completedContractsCount,
    milestoneBonuses.discoveredCount,
  );
  const readyToClaimCount = state.activeContracts.filter(
    (c) => c.status === 'COMPLETED',
  ).length;
  const stationMods = getStationModifiers(state);
  const maxActiveContracts = stationMods.maxActiveContracts;
  const unresolvedLeads = state.salvageLeads.filter((l) => !l.resolved);
  const activeFull = state.activeContracts.length >= maxActiveContracts;
  const playerPrimary = resolvePlayerPrimaryColor(state);

  const [tab, setTab] = useState<BridgeTab>(() => {
    if (readyToClaimCount > 0) return 'ACTIVE';
    if (state.activeContracts.length === 0) return 'AVAILABLE';
    return 'ACTIVE';
  });
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    const firstCompleted = state.activeContracts.find(
      (c) => c.status === 'COMPLETED',
    );
    return firstCompleted?.id ?? null;
  });

  const handleSelectTab = (next: BridgeTab) => {
    setTab(next);
    setExpandedId(null);
  };

  const toggleExpanded = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const renderRewardPill = (contract: SurveyContract) => {
    const effective = getEffectiveContractRewardCredits(
      contract,
      state.logbook,
      stationMods.contractPayoutMultiplier,
    );
    const boosted = effective > contract.baseRewardCredits;
    const totalBonusPct = Math.round(
      (milestoneBonuses.contractPayoutMultiplier *
        stationMods.contractPayoutMultiplier -
        1) *
        100,
    );
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-400/40 bg-amber-950/40 font-mono text-[11px] font-semibold text-amber-200 tabular-nums shrink-0">
        <Coins className="w-3 h-3 text-amber-300 shrink-0" />
        <span>+{formatCredits(effective)}</span>
        {boosted && totalBonusPct > 0 && (
          <span className="text-[9px] text-emerald-300 font-normal hidden sm:inline">
            +{totalBonusPct}%
          </span>
        )}
      </span>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Bridge Operations Summary Strip */}
      <div
        className="rounded-xl border bg-ui-card/85 px-3 py-2.5 flex items-center justify-between gap-2.5 flex-wrap"
        style={{
          borderColor: `${playerPrimary}45`,
          boxShadow: `inset 0 0 18px ${playerPrimary}10`,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-400/40 bg-amber-950/40 font-mono text-xs font-semibold text-amber-200 tabular-nums shrink-0">
            <Coins className="w-3.5 h-3.5 text-amber-300" />
            <span>{formatCredits(state.credits)}</span>
          </span>
          <div className="flex items-center gap-2 font-mono text-[10.5px] text-slate-300 tabular-nums flex-wrap">
            <span className="text-sky-200">
              {formatContractTierLabel(maxTier)}
            </span>
            <span className="text-slate-600">·</span>
            <span>{state.completedContractsCount} claimed</span>
            {milestoneBonuses.contractPayoutBonusPct > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-300">
                  +{milestoneBonuses.contractPayoutBonusPct}% bonus
                </span>
              </>
            )}
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-wider text-emerald-300 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          Online
        </span>
      </div>

      {/* Inline Bridge Action Feedback */}
      {lastFeedback && (
        <div
          key={lastFeedback.id}
          className={`rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2 ${
            lastFeedback.tone === 'success'
              ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-100'
              : lastFeedback.tone === 'warning'
                ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                : 'border-sky-500/45 bg-sky-950/35 text-sky-100'
          }`}
        >
          <div className="min-w-0">
            <div className="font-display text-xs font-semibold">
              {lastFeedback.headline}
            </div>
            <div className="font-mono text-[10px] opacity-80 mt-0.5">
              {lastFeedback.detail}
            </div>
          </div>
        </div>
      )}

      {/* Segmented Bridge Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Command Bridge sections"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-slate-800/90 bg-ui-inset"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ACTIVE'}
          onClick={() => handleSelectTab('ACTIVE')}
          className={`py-2 px-2 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'ACTIVE'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Active</span>
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
              readyToClaimCount > 0
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            {state.activeContracts.length}/{maxActiveContracts}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'AVAILABLE'}
          onClick={() => handleSelectTab('AVAILABLE')}
          className={`py-2 px-2 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'AVAILABLE'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Board</span>
          <span className="px-1.5 py-[1px] rounded bg-slate-800/80 text-slate-300 text-[9.5px] tabular-nums">
            {state.offeredContracts.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'LEADS'}
          onClick={() => handleSelectTab('LEADS')}
          className={`py-2 px-2 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'LEADS'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Leads</span>
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
              unresolvedLeads.length > 0
                ? 'bg-purple-500/20 text-purple-300'
                : 'bg-slate-800/80 text-slate-400'
            }`}
          >
            {unresolvedLeads.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Active Contracts */}
      {tab === 'ACTIVE' && (
        <section className="space-y-2">
          {readyToClaimCount > 0 && (
            <div className="font-mono text-[10px] text-emerald-300 px-0.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {readyToClaimCount} contract
                {readyToClaimCount === 1 ? '' : 's'} ready to claim
              </span>
            </div>
          )}

          {state.activeContracts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-ui-band/50 px-4 py-6 text-center space-y-2.5">
              <p className="text-xs text-slate-400">
                No active contracts ({maxActiveContracts} slots open).
              </p>
              <button
                type="button"
                onClick={() => handleSelectTab('AVAILABLE')}
                className="px-3 py-1.5 rounded-lg border border-sky-400/50 bg-sky-950/50 hover:bg-sky-900/65 text-sky-200 font-mono text-[10.5px] uppercase tracking-wider cursor-pointer transition-colors"
              >
                Browse Contract Board
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {state.activeContracts.map((contract) => {
                const pct = Math.min(
                  100,
                  Math.round(
                    (contract.progress / Math.max(1, contract.target)) * 100,
                  ),
                );
                const isCompleted = contract.status === 'COMPLETED';
                const isOpen = expandedId === contract.id || isCompleted;

                return (
                  <div
                    key={contract.id}
                    className={`rounded-xl border overflow-hidden transition-colors ${
                      isCompleted
                        ? 'border-emerald-400/55 bg-emerald-950/20'
                        : isOpen
                          ? 'border-slate-700 bg-ui-card/95'
                          : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleExpanded(contract.id)}
                      className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {contract.title}
                          </span>
                          {renderRewardPill(contract)}
                        </div>

                        <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums">
                          <span
                            className={`font-semibold shrink-0 ${getTierTextClass(contract.tier)}`}
                          >
                            {formatShortTier(contract.tier)}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400 truncate">
                            {formatContractCategoryLabel(contract.category)}
                          </span>
                          <div className="ml-auto flex items-center gap-2 shrink-0">
                            <div className="w-16 h-1.5 rounded-full bg-slate-900 overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  isCompleted
                                    ? 'bg-emerald-400'
                                    : 'bg-sky-400'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span
                              className={
                                isCompleted
                                  ? 'text-emerald-300 font-semibold'
                                  : 'text-sky-200'
                              }
                            >
                              {isCompleted
                                ? 'Done'
                                : `${contract.progress}/${contract.target}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-slate-300' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="px-3.5 pb-3 pt-2 border-t border-slate-800/75 space-y-2.5">
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {contract.description}
                        </p>
                        {contract.fieldHint && !isCompleted && (
                          <p className="font-mono text-[10px] text-sky-300/85">
                            Tip: {contract.fieldHint}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          {!isCompleted && (
                            <button
                              type="button"
                              onClick={() => onTogglePinContract(contract.id)}
                              className={`px-2.5 py-1.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                contract.pinned
                                  ? 'border-sky-400/60 bg-sky-950/60 text-sky-200'
                                  : 'border-slate-700/80 bg-ui-inset text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <Pin className="w-3 h-3" />
                              {contract.pinned ? 'Pinned' : 'Pin HUD'}
                            </button>
                          )}

                          {isCompleted ? (
                            <button
                              type="button"
                              disabled={!isDocked}
                              onClick={() => onClaimContract(contract.id)}
                              className={`px-3.5 py-1.5 rounded-lg border font-mono text-[10.5px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                                isDocked
                                  ? 'border-emerald-400/70 bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-100 cursor-pointer'
                                  : 'border-slate-700 bg-ui-inset text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <Coins className="w-3.5 h-3.5 text-amber-300" />
                              {isDocked ? 'Claim Payout' : 'Dock to Claim'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onAbandonContract(contract.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-700/80 bg-ui-inset hover:border-rose-500/50 hover:text-rose-200 text-slate-400 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                              Abandon
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Available Frontier Contracts (Expandable Accordion) */}
      {tab === 'AVAILABLE' && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] text-slate-400 truncate">
              {maxTier < 3
                ? maxTier === 1
                  ? 'Unlock T2: 1 contract or 4 Logbook entries'
                  : 'Unlock T3: 3 contracts or 10 Logbook entries'
                : 'All contract tiers unlocked'}
            </span>
            <button
              type="button"
              disabled={!isDocked}
              onClick={onRefreshContracts}
              aria-label="Cycle Transmissions"
              className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                isDocked
                  ? 'border-sky-500/45 bg-sky-950/45 hover:bg-sky-900/60 text-sky-200 cursor-pointer'
                  : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Cycle</span>
            </button>
          </div>

          <div className="space-y-2">
            {state.offeredContracts.map((offer) => {
              const canAccept = isDocked && !activeFull;
              const isOpen = expandedId === offer.id;

              return (
                <div
                  key={offer.id}
                  className={`rounded-xl border overflow-hidden transition-colors ${
                    isOpen
                      ? `${getTierAccentBorderClass(offer.tier)} bg-ui-card/95`
                      : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/85'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleExpanded(offer.id)}
                    className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-slate-100 truncate">
                          {offer.title}
                        </span>
                        {renderRewardPill(offer)}
                      </div>

                      <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        <span
                          className={`font-semibold shrink-0 ${getTierTextClass(offer.tier)}`}
                        >
                          {formatShortTier(offer.tier)}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="truncate">
                          {formatContractCategoryLabel(offer.category)}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-500 shrink-0">
                          Target {offer.target}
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
                    <div className="px-3.5 pb-3 pt-2 border-t border-slate-800/75 space-y-2.5">
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {offer.description}
                      </p>
                      {offer.fieldHint && (
                        <p className="font-mono text-[10px] text-slate-400">
                          {offer.fieldHint}
                        </p>
                      )}
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          disabled={!canAccept}
                          onClick={() => onAcceptContract(offer.id)}
                          className={`px-3 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider transition-colors ${
                            canAccept
                              ? 'border-sky-400/60 bg-sky-950/60 hover:bg-sky-900/75 text-sky-100 cursor-pointer'
                              : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {!isDocked
                            ? 'Dock to Accept'
                            : activeFull
                              ? `Slots Full (${state.activeContracts.length}/${maxActiveContracts})`
                              : 'Accept Contract'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tab 3: Distress Signals & Salvage Leads */}
      {tab === 'LEADS' && (
        <section className="space-y-2">
          {unresolvedLeads.length === 0 ? (
            <div className="rounded-xl border border-slate-800/85 bg-ui-band/60 p-4 flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-purple-300/80 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-400 leading-relaxed">
                No active distress leads logged. Recover{' '}
                <span className="text-slate-200">Encrypted Black Boxes</span> or{' '}
                <span className="text-slate-200">Damaged Avionics</span> from
                Derelict Wrecks, Survey Probes, and Signal Caches to decode
                routes to anomalies, wreck fields, and rich sectors.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {unresolvedLeads.map((lead) => {
                const hops = getLeadHopsFrom(
                  lead,
                  state.currentGridX,
                  state.currentGridY,
                );
                const isOpen = expandedId === lead.id;

                return (
                  <div
                    key={lead.id}
                    className={`rounded-xl border overflow-hidden transition-colors ${
                      isOpen
                        ? 'border-purple-500/45 bg-ui-card/95'
                        : 'border-slate-800/90 bg-ui-card/80 hover:border-purple-500/35'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleExpanded(lead.id)}
                      className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5 text-purple-300/90 shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {lead.title}
                          </span>
                          <span className="font-mono text-[10.5px] text-amber-300 tabular-nums shrink-0">
                            +{formatCredits(lead.bonusCredits)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                          <span
                            className={`font-medium shrink-0 ${getLeadKindTextClass(lead.kind)}`}
                          >
                            {formatSalvageLeadKindLabel(lead.kind)}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="truncate">
                            {lead.targetSectorName}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-500 shrink-0">
                            {hops} {hops === 1 ? 'hop' : 'hops'}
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
                      <div className="px-3.5 pb-3 pt-2 border-t border-slate-800/75 space-y-2.5">
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {lead.signalDetail}
                        </p>
                        <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                          Coords ({lead.targetQ}, {lead.targetR}) · Source:{' '}
                          {lead.sourcePoiName}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onDismissSalvageLead(lead.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-ui-inset hover:border-rose-500/45 hover:text-rose-200 text-slate-400 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                            Dismiss
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onPlotRoute(
                                lead.targetQ,
                                lead.targetR,
                                `Lead: ${lead.targetSectorName}`,
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-emerald-400/55 bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-100 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Plot Route
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
