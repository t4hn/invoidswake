import React from 'react';
import {
  Coins,
  Compass,
  Flag,
  Navigation,
  Radar,
  Radio,
  Sparkles,
  Timer,
} from 'lucide-react';
import { ObservatoryEnclaveContact, UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import { hexDistance } from '../../simulation/hexMath';
import {
  getNpcPersonalitySpec,
  getNpcStandingTierSpec,
} from '../../simulation/npcFactions';
import { sectorKey } from '../../simulation/orbitalMath';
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

  // Merge newly detected sweep contacts with any already-charted NPC enclaves
  const sweepById = new Map<string, ObservatoryEnclaveContact>(
    (lastSweep?.detectedEnclaves ?? []).map((e) => [e.factionId, e]),
  );
  const trackedEnclaves: ObservatoryEnclaveContact[] = (state.npcFactions ?? [])
    .filter((f) => {
      if (sweepById.has(f.id)) return true;
      const capDisc = state.discovery[sectorKey(f.capitalQ, f.capitalR)];
      return capDisc === 'SCANNED' || capDisc === 'VISITED';
    })
    .map((f) => {
      const fromSweep = sweepById.get(f.id);
      if (fromSweep) return fromSweep;
      return {
        factionId: f.id,
        factionName: f.name,
        shortCode: f.shortCode,
        colorHex: f.colorHex,
        capitalQ: f.capitalQ,
        capitalR: f.capitalR,
        outpostName: f.outpost.stationName,
        distanceHexes: hexDistance(centerQ, centerR, f.capitalQ, f.capitalR),
        sectorCount: f.claimedCoords.length,
        newlyRevealed: false,
      };
    })
    .sort((a, b) => a.distanceHexes - b.distanceHexes);

  const faintBearing = lastSweep?.faintBearing ?? null;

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
                triangulate Rival Enclave capitals onto your Star Chart, chart
                surrounding unexplored hexes, and decode distant Salvage Leads.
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
              Enclave Lock Range
            </div>
            <div className="font-mono text-sm font-semibold text-emerald-300 mt-0.5 tabular-nums">
              {mods.observatoryEnclaveRangeHexes} Hexes
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
              Local Chart Disk
            </div>
            <div className="font-mono text-sm font-semibold text-indigo-200 mt-0.5 tabular-nums">
              {mods.observatoryScanRadiusHexes} Hexes
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
              Lead Decode / CD
            </div>
            <div className="font-mono text-sm font-semibold text-purple-200 mt-0.5 tabular-nums">
              {Math.round(mods.observatoryLeadDecodeChance * 100)}% · {mods.observatoryCooldownSeconds}s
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

      {/* Rival Enclave Transponder Contacts */}
      <div className="rounded-2xl border border-slate-800/90 bg-ui-band/70 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300 flex items-center gap-1.5">
            <Flag className="w-3.5 h-3.5 text-emerald-300" />
            Rival Enclave Transponders
          </div>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {trackedEnclaves.length} / {(state.npcFactions ?? []).length} Charted
          </span>
        </div>

        {trackedEnclaves.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-ui-inset/50 px-4 py-4 text-center">
            <p className="text-xs text-slate-400">
              {(state.npcFactions ?? []).length === 0
                ? 'No rival enclaves exist in this solo galaxy.'
                : 'No enclave transponders locked yet. Initiate a sweep to triangulate nearby NPC capitals onto your Star Chart.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {trackedEnclaves.map((enclave) => (
              <div
                key={enclave.factionId}
                className="rounded-xl border border-slate-800/90 bg-ui-card/85 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: enclave.colorHex }}
                    />
                    <span
                      className="font-mono text-[10px] font-semibold uppercase"
                      style={{ color: enclave.colorHex }}
                    >
                      [{enclave.shortCode}]
                    </span>
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {enclave.factionName}
                    </span>
                    {enclave.newlyRevealed && (
                      <span className="px-1.5 py-0.5 rounded border border-emerald-400/45 bg-emerald-950/50 font-mono text-[9px] uppercase tracking-wider text-emerald-200">
                        New Lock
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[10.5px] text-slate-400 mt-0.5 tabular-nums truncate">
                    {(() => {
                      const f = (state.npcFactions ?? []).find(
                        (x) => x.id === enclave.factionId,
                      );
                      const pTag = f
                        ? `${getNpcPersonalitySpec(f.personality).shortTag} · ${getNpcStandingTierSpec(f.standing ?? 0).label} · `
                        : '';
                      return `${pTag}(${enclave.capitalQ}, ${enclave.capitalR}) · ${enclave.distanceHexes} hexes · ${enclave.sectorCount} ${enclave.sectorCount === 1 ? 'sector' : 'sectors'}`;
                    })()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onPlotRoute(
                      enclave.capitalQ,
                      enclave.capitalR,
                      `${enclave.factionName} (${enclave.outpostName})`,
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-500/45 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                >
                  <Navigation className="w-3 h-3" />
                  Route
                </button>
              </div>
            ))}
          </div>
        )}

        {faintBearing && (
          <div className="rounded-xl border border-indigo-500/35 bg-indigo-950/30 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-indigo-100">
            <Radio className="w-4 h-4 text-indigo-300 shrink-0" />
            <span>
              Faint encrypted carrier detected{' '}
              <strong className="font-mono text-indigo-200">
                ~{faintBearing.approxDistanceHexes} hexes {faintBearing.directionLabel}
              </strong>{' '}
              ({faintBearing.remainingUnchartedCount} uncharted{' '}
              {faintBearing.remainingUnchartedCount === 1 ? 'enclave' : 'enclaves'}{' '}
              remaining — sweep again, upgrade Observatory, or route Power pips to lock).
            </span>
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
              No subspace sweeps recorded yet. Initiate a sweep above to lock
              nearby enclave transponders and reveal surrounding star systems on
              your Sector Chart.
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
                local sectors. No major local anomalies flagged in disk range.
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
