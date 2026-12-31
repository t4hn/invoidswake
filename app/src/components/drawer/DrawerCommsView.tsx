import React from 'react';
import {
  CheckCircle2,
  Coins,
  Home,
  Navigation,
  Pin,
  Radio,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SalvageLeadKind, UniverseState } from '../../types/universe';
import {
  formatContractCategoryLabel,
  formatContractTierLabel,
  formatCredits,
  formatSalvageLeadKindLabel,
  getEffectiveContractRewardCredits,
  getLeadHopsFrom,
  getLogbookMilestoneBonuses,
  MAX_ACTIVE_CONTRACTS,
} from '../../simulation/engine';

export interface DrawerCommsViewProps {
  state: UniverseState;
  onTogglePinContract: (contractId: string) => void;
  onAbandonContract: (contractId: string) => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onDismissSalvageLead: (leadId: string) => void;
  onCloseDrawer: () => void;
}

function getLeadBadgeClass(kind: SalvageLeadKind): string {
  switch (kind) {
    case 'ANOMALY_SIGNAL':
      return 'border-purple-500/45 bg-purple-950/50 text-purple-200';
    case 'WRECK_FIELD':
      return 'border-amber-500/45 bg-amber-950/50 text-amber-200';
    case 'RICH_PROSPECT':
      return 'border-emerald-500/45 bg-emerald-950/50 text-emerald-200';
  }
}

export const DrawerCommsView: React.FC<DrawerCommsViewProps> = ({
  state,
  onTogglePinContract,
  onAbandonContract,
  onPlotRoute,
  onDismissSalvageLead,
  onCloseDrawer,
}) => {
  const bonuses = getLogbookMilestoneBonuses(state.logbook);
  const unresolvedLeads = state.salvageLeads.filter((l) => !l.resolved);
  const hasReadyContract = state.activeContracts.some(
    (c) => c.status === 'COMPLETED',
  );
  const homeBase = state.homeBase;
  const isAtHomeSector =
    homeBase !== null &&
    homeBase.q === state.currentGridX &&
    homeBase.r === state.currentGridY;

  return (
    <div className="space-y-5">
      {/* Wallet & Comms Summary */}
      <div className="rounded-xl border border-slate-800/90 bg-ui-card/85 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg border border-sky-500/40 bg-sky-950/50 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-sky-300" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
                Subspace Comms Relay
              </div>
              <div className="font-display text-sm font-semibold text-slate-100">
                Contracts &amp; Distress Signals
              </div>
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-lg border border-amber-400/45 bg-amber-950/40 font-mono text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 tabular-nums">
            <Coins className="w-3.5 h-3.5 text-amber-300" />
            <span>{formatCredits(state.credits)}</span>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Track active frontier objectives in flight and route directly to
          decoded derelict distress signals. Dock at your Outpost{' '}
          <span className="text-slate-200">Command Bridge (Deck 01)</span> to
          accept new contracts or claim Credit payouts.
        </p>

        {hasReadyContract && homeBase && !isAtHomeSector && (
          <button
            type="button"
            onClick={() => {
              onPlotRoute(homeBase.q, homeBase.r, homeBase.stationName);
              onCloseDrawer();
            }}
            className="w-full py-2 px-3 rounded-lg border border-emerald-400/55 bg-emerald-950/45 hover:bg-emerald-900/65 text-emerald-100 font-mono text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            Plot Route Home to Claim Completed Contract
          </button>
        )}
      </div>

      {/* Active Contracts */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400">
            Active Contracts ({state.activeContracts.length}/
            {MAX_ACTIVE_CONTRACTS})
          </span>
          {bonuses.contractPayoutBonusPct > 0 && (
            <span className="font-mono text-[10px] text-emerald-300">
              +{bonuses.contractPayoutBonusPct}% Logbook Payout Bonus
            </span>
          )}
        </div>

        {state.activeContracts.length === 0 ? (
          <div className="rounded-xl border border-slate-800/80 bg-ui-header/70 p-4 text-xs text-slate-400">
            No active survey contracts. Dock at your Frontier Outpost and open{' '}
            <span className="text-slate-200">Deck 01 · Command Bridge</span> to
            accept procedural contracts for Credits.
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
              const reward = getEffectiveContractRewardCredits(
                contract,
                state.logbook,
              );
              return (
                <div
                  key={contract.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    isCompleted
                      ? 'border-emerald-400/50 bg-emerald-950/20'
                      : 'border-slate-800/90 bg-ui-card/85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap font-mono text-[9.5px] uppercase">
                        <span className="text-sky-300">
                          {formatContractTierLabel(contract.tier)}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400">
                          {formatContractCategoryLabel(contract.category)}
                        </span>
                      </div>
                      <h4 className="font-display text-sm font-semibold text-slate-100 mt-0.5">
                        {contract.title}
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-amber-400/40 bg-amber-950/40 font-mono text-[10.5px] text-amber-200 tabular-nums shrink-0">
                      +{formatCredits(reward)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300">{contract.description}</p>
                  {contract.fieldHint && !isCompleted && (
                    <p className="font-mono text-[10px] text-sky-300/80">
                      Tip: {contract.fieldHint}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums">
                      <span
                        className={
                          isCompleted ? 'text-emerald-300 flex items-center gap-1' : 'text-slate-400'
                        }
                      >
                        {isCompleted && <CheckCircle2 className="w-3 h-3" />}
                        {isCompleted
                          ? 'Complete · Dock at Command Bridge to claim'
                          : 'Progress'}
                      </span>
                      <span className="text-slate-200">
                        {contract.progress}/{contract.target}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isCompleted ? 'bg-emerald-400' : 'bg-sky-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {!isCompleted && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onTogglePinContract(contract.id)}
                        className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          contract.pinned
                            ? 'border-sky-400/60 bg-sky-950/60 text-sky-200'
                            : 'border-slate-700/80 bg-ui-inset text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                        {contract.pinned ? 'Pinned' : 'Pin HUD'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAbandonContract(contract.id)}
                        className="px-2.5 py-1 rounded-lg border border-slate-700/80 bg-ui-inset hover:border-rose-500/45 hover:text-rose-200 text-slate-400 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Abandon
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Distress Signals / Salvage Leads */}
      <section className="space-y-2.5">
        <div className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400 px-0.5">
          Distress Signals &amp; Salvage Leads ({unresolvedLeads.length})
        </div>

        {unresolvedLeads.length === 0 ? (
          <div className="rounded-xl border border-slate-800/80 bg-ui-header/70 p-4 flex items-start gap-2.5 text-xs text-slate-400">
            <Sparkles className="w-4 h-4 text-purple-300 shrink-0 mt-0.5" />
            <span>
              Salvage Derelict Wrecks, Survey Probes, and Signal Caches to
              recover black boxes and decode multi-hop coordinates to anomalies,
              wreck fields, and rich resource sectors.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {unresolvedLeads.map((lead) => {
              const hops = getLeadHopsFrom(
                lead,
                state.currentGridX,
                state.currentGridY,
              );
              return (
                <div
                  key={lead.id}
                  className="rounded-xl border border-purple-500/35 bg-ui-card/85 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded border font-mono text-[9.5px] uppercase ${getLeadBadgeClass(lead.kind)}`}
                    >
                      {formatSalvageLeadKindLabel(lead.kind)}
                    </span>
                    <span className="font-mono text-[10.5px] text-amber-300 tabular-nums">
                      +{formatCredits(lead.bonusCredits)} arrival bonus
                    </span>
                  </div>

                  <div>
                    <div className="font-display text-sm font-semibold text-slate-100">
                      {lead.title}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {lead.signalDetail}
                    </p>
                    <div className="font-mono text-[10px] text-slate-400 mt-1 tabular-nums">
                      {lead.targetSectorName} ({lead.targetQ}, {lead.targetR}) ·{' '}
                      {hops} {hops === 1 ? 'hop' : 'hops'} away
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => onDismissSalvageLead(lead.id)}
                      className="px-2 py-1 rounded-lg border border-slate-800 bg-ui-inset hover:border-rose-500/45 hover:text-rose-200 text-slate-400 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <X className="w-3 h-3" />
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPlotRoute(
                          lead.targetQ,
                          lead.targetR,
                          `Lead: ${lead.targetSectorName}`,
                        );
                        onCloseDrawer();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-emerald-400/55 bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-100 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Navigation className="w-3 h-3" />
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
