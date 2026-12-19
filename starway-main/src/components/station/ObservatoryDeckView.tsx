import React from 'react';
import {
  Coins,
  Compass,
  Navigation,
  Radar,
  Radio,
  Sparkles,
  Timer,
} from 'lucide-react';
import { UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import { formatRefineryDuration } from '../../simulation/refinery';
import {
  getObservatoryCooldownRemaining,
  getStationDeckLevel,
  getStationModifiers,
} from '../../simulation/stationDecks';

export interface ObservatoryDeckViewProps {
  state: UniverseState;
  onRunSweep: () => void;
  onPlotRoute: (q: number, r: number, label?: string) => void;
}

export const ObservatoryDeckView: React.FC<ObservatoryDeckViewProps> = ({
  state,
  onRunSweep,
  onPlotRoute,
}) => {
  const level = getStationDeckLevel(state, 'OBSERVATORY');
  const mods = getStationModifiers(state);
  const cooldownLeft = getObservatoryCooldownRemaining(state);
  const isCoolingDown = cooldownLeft > 0.25;
  const cooldownPct = isCoolingDown
    ? Math.max(
        0,
        Math.min(
          100,
          ((mods.observatoryCooldownSeconds - cooldownLeft) /
            Math.max(1, mods.observatoryCooldownSeconds)) *
            100,
        ),
      )
    : 100;

  const canAfford = state.credits >= mods.observatorySweepCreditCost;
  const canSweep = state.ship.isDocked && !isCoolingDown && canAfford;
  const lastSweep = state.observatoryState.lastSweepResult;
  const powerPips = state.stationPowerAllocation?.OBSERVATORY ?? 0;

  const centerQ = state.homeBase?.q ?? state.currentGridX;
  const centerR = state.homeBase?.r ?? state.currentGridY;

  return (
    <div className="space-y-4">
      {/* Header Telemetry Card */}
      <div className="rounded-2xl border border-indigo-500/35 bg-ui-card/85 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl border border-indigo-400/40 bg-indigo-950/55 text-indigo-300 flex items-center justify-center shrink-0">
              <Radar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-indigo-300">
                  Subspace Observatory · Mk {level === 3 ? 'III' : level === 2 ? 'II' : 'I'}
                </span>
                {powerPips > 0 && (
                  <span className="px-1.5 py-0.5 rounded border border-amber-400/45 bg-amber-950/50 font-mono text-[9.5px] uppercase tracking-wider text-amber-200">
                    +{powerPips} Power Overclock
                  </span>
                )}
              </div>
              <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 mt-0.5">
                Long-Range Subspace Array
              </h3>
              <p className="text-xs text-slate-300/85 mt-1 max-w-xl leading-relaxed">
                Pulse the station array centered on Sector ({centerQ}, {centerR}) to
                chart surrounding unexplored hexes on your Sector Chart, surface
                anomalies &amp; dense belts, and triangulate distant Salvage Leads.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!canSweep}
            onClick={onRunSweep}
            className={`px-4 py-2.5 rounded-xl border font-mono text-xs uppercase tracking-wider inline-flex items-center gap-2 transition-all shrink-0 ${
              canSweep
                ? 'border-indigo-400/70 bg-indigo-600/30 hover:bg-indigo-500/40 text-indigo-100 cursor-pointer shadow-[0_0_20px_rgba(99,102,241,0.2)]'
                : 'border-slate-800 bg-ui-inset/60 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>
              {isCoolingDown
                ? `Recharging · ${Math.ceil(cooldownLeft)}s`
                : `Initiate Sweep · ${formatCredits(mods.observatorySweepCreditCost)}`}
            </span>
          </button>
        </div>

        {/* Array Specs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
              Sweep Radius
            </div>
            <div className="font-mono text-sm font-semibold text-indigo-200 mt-0.5 tabular-nums">
              {mods.observatoryScanRadiusHexes} Hexes
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
              Recharge Cycle
            </div>
            <div className="font-mono text-sm font-semibold text-slate-100 mt-0.5 tabular-nums">
              {mods.observatoryCooldownSeconds}s
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
              Lead Decode Chance
            </div>
            <div className="font-mono text-sm font-semibold text-purple-200 mt-0.5 tabular-nums">
              {Math.round(mods.observatoryLeadDecodeChance * 100)}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
              Sweep Cost
            </div>
            <div
              className={`font-mono text-sm font-semibold mt-0.5 tabular-nums flex items-center gap-1 ${
                canAfford ? 'text-amber-200' : 'text-rose-300'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              {formatCredits(mods.observatorySweepCreditCost)}
            </div>
          </div>
        </div>

        {/* Live Recharge Progress Bar */}
        {isCoolingDown && (
          <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-950/35 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-indigo-200">
              <span className="inline-flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5" />
                Capacitor Array Recharging
              </span>
              <span className="tabular-nums">
                {formatRefineryDuration(cooldownLeft)} left
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all duration-150"
                style={{ width: `${cooldownPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Latest Telemetry Log */}
      <div className="rounded-2xl border border-slate-800/90 bg-ui-band/70 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-indigo-300" />
            Latest Subspace Telemetry
          </div>
          {lastSweep && (
            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
              {lastSweep.newlyChartedCount} Newly Charted · {lastSweep.totalScannedCount} Sectors Swept
            </span>
          )}
        </div>

        {!lastSweep ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-ui-inset/50 px-4 py-6 text-center">
            <p className="text-xs text-slate-400">
              No subspace sweeps recorded yet. Initiate a sweep above to reveal
              surrounding star systems and anomalies on your Sector Chart.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {lastSweep.decodedLeadTitle && (
              <div className="rounded-xl border border-purple-500/45 bg-purple-950/35 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-purple-100">
                  <Sparkles className="w-4 h-4 text-purple-300 shrink-0" />
                  <span>
                    Decoded Salvage Lead:{' '}
                    <strong className="font-semibold text-purple-50">
                      {lastSweep.decodedLeadTitle}
                    </strong>{' '}
                    (logged on Command Bridge)
                  </span>
                </div>
              </div>
            )}

            {lastSweep.findings.length === 0 ? (
              <div className="text-xs text-slate-400 px-1">
                Sweep completed cleanly across {lastSweep.totalScannedCount}{' '}
                sectors. No major anomalies flagged in range.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {lastSweep.findings.map((finding, idx) => (
                  <div
                    key={`${finding.q},${finding.r}-${idx}`}
                    className="rounded-xl border border-slate-800/90 bg-ui-card/80 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-indigo-300 tabular-nums">
                          ({finding.q}, {finding.r})
                        </span>
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {finding.sectorName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {finding.highlight}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onPlotRoute(finding.q, finding.r, finding.sectorName)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-sky-500/45 bg-sky-950/50 hover:bg-sky-900/60 text-sky-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                    >
                      <Navigation className="w-3 h-3" />
                      Route
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
