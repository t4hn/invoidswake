import React from 'react';
import {
  CheckCircle2,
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
  getCurrentSector,
  getEffectiveContractRewardCredits,
  getLeadHopsFrom,
  getLogbookMilestoneBonuses,
  getStationModifiers,
  getUnlockedContractMaxTier,
} from '../../simulation/engine';

import {
  getPolityTypeSpec,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';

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

function getTierBadgeClass(tier: ContractTier): string {
  switch (tier) {
    case 1:
      return 'border-sky-500/40 bg-sky-950/50 text-sky-200';
    case 2:
      return 'border-amber-500/45 bg-amber-950/50 text-amber-200';
    case 3:
      return 'border-purple-500/50 bg-purple-950/55 text-purple-200';
  }
}

function getLeadKindBadgeClass(kind: SalvageLeadKind): string {
  switch (kind) {
    case 'ANOMALY_SIGNAL':
      return 'border-purple-500/45 bg-purple-950/50 text-purple-200';
    case 'WRECK_FIELD':
      return 'border-amber-500/45 bg-amber-950/50 text-amber-200';
    case 'RICH_PROSPECT':
      return 'border-emerald-500/45 bg-emerald-950/50 text-emerald-200';
  }
}

export const BridgeDeckView: React.FC<BridgeDeckViewProps> = ({
  state,
  stationLabel,
  lastFeedback = null,
  onAcceptContract,
  onAbandonContract,
  onClaimContract,
  onTogglePinContract,
  onRefreshContracts,
  onPlotRoute,
  onDismissSalvageLead,
}) => {
  const sector = getCurrentSector(state);
  const homeQ = state.homeBase?.q ?? state.currentGridX;
  const homeR = state.homeBase?.r ?? state.currentGridY;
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

  const renderRewardReadout = (contract: SurveyContract) => {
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
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-400/45 bg-amber-950/40 font-mono text-xs font-semibold text-amber-200 tabular-nums shrink-0">
        <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        <span>+{formatCredits(effective)}</span>
        {boosted && totalBonusPct > 0 && (
          <span className="text-[9.5px] text-emerald-300 font-normal">
            (+{totalBonusPct}%)
          </span>
        )}
      </div>
    );
  };

  const playerPrimary = resolvePlayerPrimaryColor(state);
  const polity = getPolityTypeSpec(state.playerIdentity.polityType);

  return (
    <div className="space-y-5">
      {/* Bridge Command & Credits Wallet Banner */}
      <div
        className="rounded-2xl border bg-ui-card/90 p-4 sm:p-5 space-y-3.5"
        style={{
          borderColor: `${playerPrimary}55`,
          boxShadow: `inset 0 0 28px ${playerPrimary}12`,
        }}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <EmpireEmblemBadge
              heraldry={state.playerIdentity.heraldry}
              size="md"
              label={`${state.playerIdentity.empireName} emblem`}
            />
            <div className="min-w-0">
              <div
                className="font-mono text-[10px] uppercase tracking-[0.16em] truncate"
                style={{ color: state.playerIdentity.heraldry.accentColor }}
              >
                [{state.playerIdentity.shortCode}]{' '}
                {state.playerIdentity.empireName} · {polity.label}
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-50 truncate">
                {stationLabel} Operations Deck
              </h3>
              <div className="font-mono text-[10.5px] text-slate-400 truncate">
                Cmdr. {state.playerIdentity.commanderName} (
                &ldquo;{state.playerIdentity.commanderCallsign}&rdquo;) · Seed{' '}
                {state.globalSeed}
              </div>
              {state.playerIdentity.motto && (
                <p className="text-[11px] italic text-slate-400 truncate mt-0.5">
                  &ldquo;{state.playerIdentity.motto}&rdquo;
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="px-3 py-1.5 rounded-xl border border-amber-400/45 bg-amber-950/45 font-mono text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 tabular-nums">
              <Coins className="w-4 h-4 text-amber-300" />
              <span>{formatCredits(state.credits)}</span>
            </div>
            <span className="px-2.5 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-950/40 font-mono text-[10px] uppercase tracking-wider text-emerald-200">
              Comms Online
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Home Sector
            </div>
            <div className="font-mono text-xs text-slate-100 mt-0.5 tabular-nums truncate">
              {sector.name} ({homeQ}, {homeR})
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Clearance Tier
            </div>
            <div className="font-mono text-xs text-sky-200 mt-0.5">
              {formatContractTierLabel(maxTier)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Contracts Completed
            </div>
            <div className="font-mono text-xs text-slate-100 mt-0.5 tabular-nums">
              {state.completedContractsCount} Claimed
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Logbook Payout Bonus
            </div>
            <div
              className={`font-mono text-xs mt-0.5 tabular-nums ${
                milestoneBonuses.contractPayoutBonusPct > 0
                  ? 'text-emerald-300'
                  : 'text-slate-400'
              }`}
            >
              {milestoneBonuses.contractPayoutBonusPct > 0
                ? `+${milestoneBonuses.contractPayoutBonusPct}% Credits`
                : 'Base Rate (0%)'}
            </div>
          </div>
        </div>
      </div>

      {/* Inline Bridge Action Feedback */}
      {lastFeedback && (
        <div
          key={lastFeedback.id}
          className={`rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 ${
            lastFeedback.tone === 'success'
              ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-100'
              : lastFeedback.tone === 'warning'
                ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                : 'border-sky-500/45 bg-sky-950/35 text-sky-100'
          }`}
        >
          <div className="min-w-0">
            <div className="font-display text-xs sm:text-sm font-semibold">
              {lastFeedback.headline}
            </div>
            <div className="font-mono text-[10.5px] opacity-80 mt-0.5">
              {lastFeedback.detail}
            </div>
          </div>
        </div>
      )}

      {/* Section 1: Active Survey Contracts */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300 font-semibold">
              Active Contracts ({state.activeContracts.length}/
              {maxActiveContracts})
            </span>
            {readyToClaimCount > 0 && (
              <span className="px-2 py-0.5 rounded-md border border-emerald-400/50 bg-emerald-950/50 font-mono text-[9.5px] text-emerald-200 uppercase">
                {readyToClaimCount} Ready to Claim
              </span>
            )}
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            Keep everything you harvest · Claim Credits here
          </span>
        </div>

        {state.activeContracts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-ui-band/50 px-4 py-5 text-center text-xs text-slate-400">
            No active contracts. Accept up to {maxActiveContracts} frontier
            objectives below to earn Credits while exploring, mining, sampling,
            and salvaging.
          </div>
        ) : (
          <div className="space-y-2.5">
            {state.activeContracts.map((contract) => {
              const pct = Math.min(
                100,
                Math.round(
                  (contract.progress / Math.max(1, contract.target)) * 100,
                ),
              );
              const isCompleted = contract.status === 'COMPLETED';
              return (
                <div
                  key={contract.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isCompleted
                      ? 'border-emerald-400/55 bg-emerald-950/20'
                      : 'border-slate-700/85 bg-ui-card/85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[9.5px] uppercase tracking-wider ${getTierBadgeClass(contract.tier)}`}
                        >
                          {formatContractTierLabel(contract.tier)}
                        </span>
                        <span className="px-2 py-0.5 rounded border border-slate-700/80 bg-ui-inset font-mono text-[9.5px] uppercase tracking-wider text-slate-300">
                          {formatContractCategoryLabel(contract.category)}
                        </span>
                        {isCompleted && (
                          <span className="px-2 py-0.5 rounded border border-emerald-400/50 bg-emerald-500/15 font-mono text-[9.5px] uppercase tracking-wider text-emerald-200 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Objective Complete
                          </span>
                        )}
                      </div>
                      <h4 className="font-display text-sm sm:text-base font-semibold text-slate-50">
                        {contract.title}
                      </h4>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {contract.description}
                      </p>
                      {contract.fieldHint && !isCompleted && (
                        <p className="font-mono text-[10.5px] text-sky-300/85">
                          Tip: {contract.fieldHint}
                        </p>
                      )}
                    </div>

                    {renderRewardReadout(contract)}
                  </div>

                  {/* Progress bar + actions */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums">
                      <span className="text-slate-400">Progress</span>
                      <span
                        className={
                          isCompleted
                            ? 'text-emerald-300 font-semibold'
                            : 'text-sky-200'
                        }
                      >
                        {contract.progress} / {contract.target} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isCompleted
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
                            : 'bg-gradient-to-r from-sky-500 to-cyan-300'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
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
                          {contract.pinned ? 'Pinned on HUD' : 'Pin to HUD'}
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
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Available Command Bridge Contracts Board */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300 font-semibold">
              Available Frontier Contracts
            </div>
            <div className="text-[11px] text-slate-400">
              {maxTier < 3
                ? maxTier === 1
                  ? 'Complete 1 contract or log 4 Logbook entries to unlock Tier II Expedition contracts.'
                  : 'Complete 3 contracts or log 10 Logbook entries to unlock Tier III Deep Void contracts.'
                : 'All frontier, expedition, and deep-void contract tiers unlocked.'}
            </div>
          </div>

          <button
            type="button"
            disabled={!isDocked}
            onClick={onRefreshContracts}
            className={`px-3 py-1.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
              isDocked
                ? 'border-sky-500/45 bg-sky-950/45 hover:bg-sky-900/60 text-sky-200 cursor-pointer'
                : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
            }`}
          >
            <RefreshCw className="w-3 h-3" />
            Cycle Transmissions
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {state.offeredContracts.map((offer) => {
            const canAccept = isDocked && !activeFull;
            return (
              <div
                key={offer.id}
                className="rounded-xl border border-slate-800/90 bg-ui-card/80 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded border font-mono text-[9.5px] uppercase tracking-wider ${getTierBadgeClass(offer.tier)}`}
                      >
                        {formatContractTierLabel(offer.tier)}
                      </span>
                      <span className="px-2 py-0.5 rounded border border-slate-700/80 bg-ui-inset font-mono text-[9.5px] uppercase tracking-wider text-slate-300">
                        {formatContractCategoryLabel(offer.category)}
                      </span>
                    </div>
                    {renderRewardReadout(offer)}
                  </div>

                  <div>
                    <h4 className="font-display text-sm font-semibold text-slate-100">
                      {offer.title}
                    </h4>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {offer.description}
                    </p>
                    {offer.fieldHint && (
                      <p className="font-mono text-[10px] text-slate-400 mt-1.5">
                        {offer.fieldHint}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    Target: {offer.target}
                  </span>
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
                        ? 'Slots Full (3/3)'
                        : 'Accept Contract'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: Distress Signals & Salvage-Triggered Leads */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-purple-300" />
            <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300 font-semibold">
              Distress Signals &amp; Salvage Leads ({unresolvedLeads.length})
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            Decoded from derelict transponders &amp; black boxes
          </span>
        </div>

        {unresolvedLeads.length === 0 ? (
          <div className="rounded-xl border border-slate-800/85 bg-ui-band/60 p-4 flex items-start gap-3">
            <Sparkles className="w-4 h-4 text-purple-300/80 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-400 leading-relaxed">
              No active distress leads logged. Recover{' '}
              <span className="text-slate-200">Encrypted Black Boxes</span> or{' '}
              <span className="text-slate-200">Damaged Avionics</span> from
              Derelict Wrecks, Survey Probes, and Signal Caches to automatically
              decode multi-hop routes to hidden anomalies, wreck fields, and
              ultra-rich sectors.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {unresolvedLeads.map((lead) => {
              const hops = getLeadHopsFrom(
                lead,
                state.currentGridX,
                state.currentGridY,
              );
              return (
                <div
                  key={lead.id}
                  className="rounded-xl border border-purple-500/35 bg-ui-card/85 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border font-mono text-[9.5px] uppercase tracking-wider ${getLeadKindBadgeClass(lead.kind)}`}
                    >
                      {formatSalvageLeadKindLabel(lead.kind)}
                    </span>
                    <span className="font-mono text-[10.5px] text-amber-300 tabular-nums">
                      +{formatCredits(lead.bonusCredits)} arrival bonus
                    </span>
                  </div>

                  <div>
                    <h4 className="font-display text-sm font-semibold text-slate-100">
                      {lead.title}
                    </h4>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {lead.signalDetail}
                    </p>
                    <div className="font-mono text-[10px] text-slate-400 mt-1 tabular-nums">
                      Target: {lead.targetSectorName} ({lead.targetQ},{' '}
                      {lead.targetR}) · {hops} {hops === 1 ? 'hop' : 'hops'} ·
                      Source: {lead.sourcePoiName}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => onDismissSalvageLead(lead.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-800 bg-ui-inset hover:border-rose-500/45 hover:text-rose-200 text-slate-400 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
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
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
