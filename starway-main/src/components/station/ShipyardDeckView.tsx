import React, { useState } from 'react';
import {
  Check,
  Lock,
  Package,
  Pencil,
  Shield,
  Wrench,
  X,
} from 'lucide-react';
import { OwnedShip, ShipSpec, UniverseState } from '../../types/universe';
import { calculateHullRepairCost } from '../../simulation/health';
import {
  getShipCargoCapacity,
  getShipTotalUnits,
} from '../../simulation/inventory';
import {
  formatFlightDistance,
  getActiveOwnedShip,
  getEffectiveShipSpec,
  getShipRadarRange,
} from '../../simulation/ships';
import {
  getMaxPossibleUpgradeTiers,
  getTotalInstalledUpgradeTiers,
} from '../../simulation/upgrades';
import { ShipHullPreviewSvg } from './ShipHullPreviewSvg';

export interface ShipyardDeckViewProps {
  state: UniverseState;
  onBoardShip: (shipId: string) => void;
  onRenameShip: (shipId: string, newName: string) => void;
  onOpenRepairUpgrade?: () => void;
}

const StatBarRow: React.FC<{
  label: string;
  value: number;
  readout: string;
  barColor: string;
}> = ({ label, value, readout, barColor }) => {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        <span className="font-mono uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className="font-mono text-slate-200 tabular-nums">{readout}</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{
            width: `${pct}%`,
            backgroundColor: barColor,
          }}
        />
      </div>
    </div>
  );
};

function renderSpecStats(spec: ShipSpec, compact = false) {
  const radarRange = getShipRadarRange(spec);
  return (
    <div
      className={
        compact
          ? 'grid grid-cols-2 sm:grid-cols-5 gap-2.5'
          : 'grid grid-cols-2 sm:grid-cols-5 gap-3'
      }
    >
      <StatBarRow
        label="Hull / Shield"
        value={spec.statRatings.durability}
        readout={`${spec.maxHull} / ${spec.maxShield}`}
        barColor="#10B981"
      />
      <StatBarRow
        label="Maneuverability"
        value={spec.statRatings.maneuverability}
        readout={`${spec.maneuverTurnSpeed.toFixed(1)} rad/s`}
        barColor="#22D3EE"
      />
      <StatBarRow
        label="Cruise Speed"
        value={spec.statRatings.cruiseSpeed}
        readout={`${spec.cruiseMaxSpeed.toLocaleString('en-US')} u/s`}
        barColor="#38BDF8"
      />
      <StatBarRow
        label="Sensor Range"
        value={spec.statRatings.sensorRange}
        readout={`${radarRange.toLocaleString('en-US')} u`}
        barColor="#34D399"
      />
      <StatBarRow
        label="Cargo Slots"
        value={spec.statRatings.cargoCapacity}
        readout={`${spec.cargoSlots} ${spec.cargoSlots === 1 ? 'slot' : 'slots'}`}
        barColor="#F59E0B"
      />
    </div>
  );
}

export const ShipyardDeckView: React.FC<ShipyardDeckViewProps> = ({
  state,
  onBoardShip,
  onRenameShip,
  onOpenRepairUpgrade,
}) => {
  const [editingActiveName, setEditingActiveName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const isDocked = state.ship.isDocked;
  const activeShip: OwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const activeSpec: ShipSpec = getEffectiveShipSpec(activeShip);
  const activeMaxSlots = getShipCargoCapacity(activeShip);
  const activeUsedSlots = activeShip.cargo.length;
  const activeTotalUnits = getShipTotalUnits(activeShip);
  const activeInstalledTiers = getTotalInstalledUpgradeTiers(activeShip);
  const maxUpgradeTiers = getMaxPossibleUpgradeTiers();
  const activeRepairQuote = calculateHullRepairCost(activeShip);
  const activeHullPct = Math.round(
    (Math.min(activeSpec.maxHull, activeShip.currentHull) /
      Math.max(1, activeSpec.maxHull)) *
      100,
  );

  const commitActiveRename = () => {
    const trimmed = nameDraft.trim();
    if (trimmed.length > 0) {
      onRenameShip(activeShip.id, trimmed);
    }
    setEditingActiveName(false);
  };

  return (
    <div className="space-y-4">
      {/* Active Flagship Hero Panel */}
      <section className="rounded-2xl border border-amber-500/35 bg-ui-card/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <ShipHullPreviewSvg
            hullType={activeShip.hullType}
            accentColor={activeSpec.accentColor}
            secondaryAccent={activeSpec.secondaryAccent}
            size="lg"
          />

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 font-mono text-[9.5px] uppercase tracking-wider text-amber-200">
                    Active Vessel
                  </span>
                  <span className="font-mono text-[10.5px] text-slate-400 uppercase tracking-wider">
                    {activeSpec.modelName} · {activeSpec.roleLabel}
                  </span>
                </div>

                {editingActiveName ? (
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <input
                      type="text"
                      value={nameDraft}
                      maxLength={28}
                      autoFocus
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitActiveRename();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingActiveName(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg border border-sky-400/60 bg-ui-inset text-sm font-display font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400 w-52 sm:w-64"
                    />
                    <button
                      type="button"
                      onClick={commitActiveRename}
                      className="w-8 h-8 rounded-lg border border-emerald-500/45 bg-emerald-950/55 text-emerald-300 hover:bg-emerald-900/65 flex items-center justify-center cursor-pointer"
                      aria-label="Save ship name"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingActiveName(false)}
                      className="w-8 h-8 rounded-lg border border-slate-700 bg-ui-inset text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                      aria-label="Cancel rename"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 mt-1">
                    <h3 className="font-display text-xl font-semibold text-slate-50 truncate">
                      {activeShip.customName}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(activeShip.customName);
                        setEditingActiveName(true);
                      }}
                      className="w-7 h-7 rounded-lg border border-slate-700/80 bg-ui-inset hover:bg-ui-hover text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                      aria-label="Rename active ship"
                      title="Rename vessel callsign"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {onOpenRepairUpgrade && (
                <button
                  type="button"
                  onClick={onOpenRepairUpgrade}
                  className={`px-3 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors ${
                    activeRepairQuote.missingHull > 0
                      ? 'border-rose-500/50 bg-rose-950/55 text-rose-200 hover:bg-rose-900/60'
                      : 'border-emerald-500/40 bg-emerald-950/45 text-emerald-200 hover:bg-emerald-900/55'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  {activeRepairQuote.missingHull > 0
                    ? `Repair (${activeHullPct}%) / Upgrade`
                    : 'Repair & Upgrades'}
                </button>
              )}
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {activeSpec.tagline}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="px-2 py-0.5 rounded-md border border-slate-800 bg-ui-inset font-mono text-[10px] text-slate-300 tabular-nums">
                Odometer: {formatFlightDistance(activeShip.totalDistanceFlown)}
              </span>
              <span className="px-2 py-0.5 rounded-md border border-slate-800 bg-ui-inset font-mono text-[10px] text-slate-300 tabular-nums inline-flex items-center gap-1">
                <Package className="w-3 h-3 text-amber-300" />
                Hold {activeUsedSlots}/{activeMaxSlots} ({activeTotalUnits} u)
              </span>
              <span className="px-2 py-0.5 rounded-md border border-sky-500/35 bg-sky-950/45 font-mono text-[10px] text-sky-200 tabular-nums">
                Upgrades {activeInstalledTiers}/{maxUpgradeTiers}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1 ${
                  activeRepairQuote.missingHull > 0
                    ? 'border-rose-500/45 bg-rose-950/50 text-rose-200'
                    : 'border-emerald-500/35 bg-emerald-950/45 text-emerald-200'
                }`}
              >
                <Shield className="w-3 h-3" />
                Hull {Math.round(activeShip.currentHull)}/{activeSpec.maxHull} (
                {activeHullPct}%)
              </span>
            </div>
          </div>
        </div>

        {renderSpecStats(activeSpec)}
      </section>

      {/* Hangar Fleet Roster */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-400">
            Berthed Hangar Roster ({state.hangarShips.length})
          </div>
          {!isDocked && (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
              <Lock className="w-3 h-3" />
              Dock at Outpost to Board Another Ship
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3">
          {state.hangarShips.map((ship) => {
            const spec = getEffectiveShipSpec(ship);
            const isActive = ship.id === activeShip.id;
            const hullPct = Math.round(
              (Math.min(spec.maxHull, ship.currentHull) /
                Math.max(1, spec.maxHull)) *
                100,
            );
            const installedTiers = getTotalInstalledUpgradeTiers(ship);
            const cargoSlots = getShipCargoCapacity(ship);
            const cargoUnits = getShipTotalUnits(ship);

            return (
              <div
                key={ship.id}
                className={`rounded-2xl border p-4 transition-colors space-y-3 ${
                  isActive
                    ? 'border-amber-500/45 bg-ui-band/85'
                    : 'border-slate-800/90 bg-ui-card/75 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <ShipHullPreviewSvg
                    hullType={ship.hullType}
                    accentColor={spec.accentColor}
                    secondaryAccent={spec.secondaryAccent}
                    size="sm"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-display text-base font-semibold text-slate-100 truncate">
                            {ship.customName}
                          </h4>
                          {spec.isAdminTestShip && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[9px] uppercase tracking-wider text-emerald-300">
                              Test OP
                            </span>
                          )}
                          {installedTiers > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 font-mono text-[9.5px] text-sky-200">
                              +{installedTiers} Mod{installedTiers === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">
                          {spec.modelName} · {spec.roleLabel}
                        </div>
                      </div>

                      {isActive ? (
                        <span className="px-3 py-1.5 rounded-lg border border-amber-400/40 bg-amber-950/50 font-mono text-[10.5px] uppercase tracking-wider text-amber-200 shrink-0">
                          Boarded
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!isDocked}
                          onClick={() => onBoardShip(ship.id)}
                          className={`px-3.5 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider shrink-0 transition-colors ${
                            isDocked
                              ? 'border-sky-400/50 bg-sky-950/60 text-sky-100 hover:bg-sky-900/75 cursor-pointer'
                              : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          Board Vessel
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-2 font-mono text-[10px] text-slate-400 tabular-nums">
                      <span>
                        Hull {Math.round(ship.currentHull)}/{spec.maxHull} (
                        {hullPct}%)
                      </span>
                      <span>·</span>
                      <span>
                        Hold {ship.cargo.length}/{cargoSlots} ({cargoUnits} u)
                      </span>
                      <span>·</span>
                      <span>
                        Flown {formatFlightDistance(ship.totalDistanceFlown)}
                      </span>
                    </div>
                  </div>
                </div>

                {renderSpecStats(spec, true)}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
