import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Flame,
  Hammer,
  Lock,
  Package,
  Palette,
  Pencil,
  Shield,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  OwnedShip,
  ShipHullType,
  ShipLiveryId,
  ShipSpec,
  SystemVesselRole,
  UniverseState,
} from '../../types/universe';
import {
  canCommissionSystemVessel,
  formatCredits,
  getMaxPlayerSystemVesselsPerSector,
  getPlayerSystemVesselsInSector,
  SYSTEM_VESSEL_CATALOG,
  SYSTEM_VESSEL_ORDER,
} from '../../simulation/engine';
import { calculateHullRepairCost } from '../../simulation/health';
import { formatTransponderShipName } from '../../simulation/identity';
import {
  DEFAULT_SHIP_LIVERY_ID,
  getShipLiverySpec,
  isShipLiveryUnlocked,
  SHIP_LIVERY_CATALOG,
} from '../../simulation/liveries';
import {
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipTotalUnits,
} from '../../simulation/inventory';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';
import {
  formatRefineryDuration,
  getAvailableStationItemCount,
} from '../../simulation/refinery';
import {
  formatFlightDistance,
  getActiveOwnedShip,
  getEffectiveShipSpec,
  getShipRadarRange,
  getShipSpec,
} from '../../simulation/ships';
import {
  canQueueShipConstruction,
  getShipyardJobRemainingSeconds,
  isHullOwned,
  SHIPYARD_BLUEPRINTS,
} from '../../simulation/shipyard';
import {
  getMaxPossibleUpgradeTiers,
  getTotalInstalledUpgradeTiers,
} from '../../simulation/upgrades';
import { getWeaponSustainedDps } from '../../simulation/weapons';
import { ShipHullPreviewSvg } from './ShipHullPreviewSvg';

export interface ShipyardFeedback {
  id: number;
  tone: 'success' | 'info';
  headline: string;
  detail: string;
}

export interface ShipyardDeckViewProps {
  state: UniverseState;
  lastFeedback?: ShipyardFeedback | null;
  onBoardShip: (shipId: string) => void;
  onRenameShip: (shipId: string, newName: string) => void;
  onSetShipLivery?: (shipId: string, liveryId: ShipLiveryId) => void;
  onConstructShip: (hullType: ShipHullType) => void;
  onCommissionSystemVessel?: (role: SystemVesselRole) => void;
  onCancelShipyardJob: (jobId: string) => void;
  onOpenRepairUpgrade?: () => void;
  onOpenRefinery?: () => void;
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
        label="Hazard Rating"
        value={Math.round((spec.hazardRating / 3) * 100)}
        readout={`Class ${spec.hazardRating === 1 ? 'I' : spec.hazardRating === 2 ? 'II' : 'III'}`}
        barColor={
          spec.hazardRating >= 3
            ? '#EF4444'
            : spec.hazardRating === 2
              ? '#F59E0B'
              : '#38BDF8'
        }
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
      <StatBarRow
        label={spec.weapon.shortLabel}
        value={spec.statRatings.firepower ?? 50}
        readout={`${getWeaponSustainedDps(spec.weapon)} DPS`}
        barColor={spec.weapon.accentColor}
      />
    </div>
  );
}

export const ShipyardDeckView: React.FC<ShipyardDeckViewProps> = ({
  state,
  lastFeedback = null,
  onBoardShip,
  onRenameShip,
  onSetShipLivery,
  onConstructShip,
  onCommissionSystemVessel,
  onCancelShipyardJob,
  onOpenRepairUpgrade,
  onOpenRefinery,
}) => {
  const [editingActiveName, setEditingActiveName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [showLiveryPicker, setShowLiveryPicker] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<
    'HANGAR' | 'DRYDOCK' | 'AUTONOMOUS'
  >('HANGAR');

  const localCap = getMaxPlayerSystemVesselsPerSector(state);
  const localVessels = getPlayerSystemVesselsInSector(
    state.playerSystemVessels,
    state.currentGridX,
    state.currentGridY,
  );
  const buildingAutonomousCount = localVessels.filter(
    (v) => v.activity === 'BUILDING' && (v.buildRemainingSeconds ?? 0) > 0,
  ).length;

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
  const activeJobs = state.shipyardJobs;

  const commitActiveRename = () => {
    const trimmed = nameDraft.trim();
    if (trimmed.length > 0) {
      onRenameShip(activeShip.id, trimmed);
    }
    setEditingActiveName(false);
  };

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Tabs (Hangar · Drydock · Autonomous Fleet) */}
      <div
        role="tablist"
        aria-label="Shipyard sections"
        className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-slate-800/90 bg-ui-inset/90"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'HANGAR'}
          onClick={() => setActiveSubTab('HANGAR')}
          className={`h-9 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeSubTab === 'HANGAR'
              ? 'bg-sky-500/20 border border-sky-400/50 text-sky-100 font-semibold'
              : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <span>Hangar</span>
          <span className="px-1.5 py-0.2 rounded bg-slate-900/80 text-[9.5px] tabular-nums text-slate-300">
            {state.hangarShips.length}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'DRYDOCK'}
          onClick={() => setActiveSubTab('DRYDOCK')}
          className={`h-9 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeSubTab === 'DRYDOCK'
              ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100 font-semibold'
              : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <span>Drydock</span>
          {activeJobs.length > 0 && (
            <span className="px-1.5 py-0.2 rounded bg-amber-500/25 border border-amber-400/40 text-[9.5px] tabular-nums text-amber-200 animate-pulse">
              {activeJobs.length}
            </span>
          )}
        </button>
        {onCommissionSystemVessel && (
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'AUTONOMOUS'}
            onClick={() => setActiveSubTab('AUTONOMOUS')}
            className={`h-9 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeSubTab === 'AUTONOMOUS'
                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 font-semibold'
                : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <span className="truncate">Autonomous</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[9.5px] tabular-nums ${
                buildingAutonomousCount > 0
                  ? 'bg-amber-500/25 border border-amber-400/40 text-amber-200 animate-pulse'
                  : 'bg-slate-900/80 text-slate-300'
              }`}
            >
              {localVessels.length}/{localCap}
            </span>
          </button>
        )}
      </div>

      {/* Live Feedback Banner */}
      {lastFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
            lastFeedback.tone === 'success'
              ? 'border-emerald-500/45 bg-emerald-950/40'
              : 'border-amber-500/45 bg-amber-950/40'
          }`}
        >
          <div>
            <div
              className={`font-mono text-xs font-semibold ${
                lastFeedback.tone === 'success'
                  ? 'text-emerald-200'
                  : 'text-amber-200'
              }`}
            >
              {lastFeedback.headline}
            </div>
            <div className="text-[11px] text-slate-200/85">
              {lastFeedback.detail}
            </div>
          </div>
          <Check
            className={`w-4 h-4 shrink-0 ${
              lastFeedback.tone === 'success'
                ? 'text-emerald-300'
                : 'text-amber-300'
            }`}
          />
        </div>
      )}

      {/* Active Drydock Construction Bays (Drydock Tab) */}
      {activeSubTab === 'DRYDOCK' && activeJobs.length > 0 && (
        <section className="rounded-2xl border border-amber-500/50 bg-ui-band/85 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-amber-200 font-semibold">
                Active Drydock Assembly ({activeJobs.length})
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              Completed hulls berth automatically, even while flying
            </span>
          </div>

          <div className="space-y-2.5">
            {activeJobs.map((job) => {
              const spec = getShipSpec(job.hullType);
              const pct = Math.max(
                0,
                Math.min(
                  100,
                  (job.elapsedSeconds / Math.max(1, job.totalDurationSeconds)) *
                    100,
                ),
              );
              const remSec = getShipyardJobRemainingSeconds(job);

              return (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-700/80 bg-ui-inset px-3.5 py-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <ShipHullPreviewSvg
                        hullType={job.hullType}
                        accentColor={spec.accentColor}
                        secondaryAccent={spec.secondaryAccent}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {spec.modelName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 font-mono text-[9.5px] text-amber-200 tabular-nums">
                            {Math.round(pct)}%
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">
                          {spec.roleLabel}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right font-mono text-[11px] tabular-nums text-amber-200 font-semibold">
                        {remSec < 60
                          ? `${remSec.toFixed(1)}s left`
                          : `${formatRefineryDuration(remSec)} left`}
                      </div>
                      <button
                        type="button"
                        onClick={() => onCancelShipyardJob(job.id)}
                        title="Cancel construction and refund 100% of materials to Outpost Warehouse"
                        className="px-2.5 py-1 rounded-lg border border-slate-700/80 bg-ui-card hover:border-rose-500/50 hover:text-rose-200 text-slate-400 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3" />
                        Cancel
                      </button>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-slate-800/95 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-100 ease-linear"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: spec.accentColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Flagship Hero Panel (Hangar Tab) */}
      {activeSubTab === 'HANGAR' && (
      <>
      <section className="rounded-2xl border border-amber-500/35 bg-ui-card/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <ShipHullPreviewSvg
            hullType={activeShip.hullType}
            accentColor={activeSpec.accentColor}
            secondaryAccent={activeSpec.secondaryAccent}
            liveryId={activeShip.liveryId}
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
                      {formatTransponderShipName(
                        state.playerIdentity,
                        activeShip.customName,
                      )}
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
              {(activeSpec.extractionSpeedMultiplier ?? 1) > 1 && (
                <span className="px-2 py-0.5 rounded-md border border-orange-500/40 bg-orange-950/45 font-mono text-[10px] text-orange-200 tabular-nums">
                  Mining +{Math.round(((activeSpec.extractionSpeedMultiplier ?? 1) - 1) * 100)}%
                </span>
              )}
            </div>
          </div>
        </div>

        {renderSpecStats(activeSpec)}

        {/* Hull Paint & Livery Customization */}
        {onSetShipLivery && (() => {
          const currentLiveryId = activeShip.liveryId ?? DEFAULT_SHIP_LIVERY_ID;
          const currentLivery = getShipLiverySpec(currentLiveryId);
          const standardLiveries = SHIP_LIVERY_CATALOG.filter(
            (l) => !l.requiredMilestoneId,
          );
          const milestoneLiveries = SHIP_LIVERY_CATALOG.filter((l) =>
            Boolean(l.requiredMilestoneId),
          );
          return (
            <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowLiveryPicker((v) => !v)}
                  className="inline-flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-slate-300 hover:text-slate-100 cursor-pointer transition-colors"
                >
                  <Palette className="w-3.5 h-3.5 text-sky-300" />
                  <span>Hull Livery:</span>
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-700/80 bg-ui-inset text-slate-100 normal-case tracking-normal"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/25"
                      style={{
                        background: `linear-gradient(135deg, ${currentLivery.swatchPrimary} 55%, ${currentLivery.swatchAccent} 55%)`,
                      }}
                    />
                    {currentLivery.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLiveryPicker((v) => !v)}
                  className="px-2.5 py-1 rounded-lg border border-slate-700/80 bg-ui-inset hover:border-sky-400/50 text-slate-300 hover:text-sky-200 font-mono text-[10px] uppercase tracking-wider cursor-pointer transition-colors"
                >
                  {showLiveryPicker ? 'Hide Paint Bay' : 'Customize Paint'}
                </button>
              </div>

              {showLiveryPicker && (
                <div className="rounded-xl border border-slate-800/90 bg-ui-inset/90 p-3 space-y-3">
                  <div className="space-y-1.5">
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-slate-400">
                      Standard Fleet Coats
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {standardLiveries.map((livery) => {
                        const selected = currentLiveryId === livery.id;
                        return (
                          <button
                            key={livery.id}
                            type="button"
                            onClick={() => onSetShipLivery(activeShip.id, livery.id)}
                            title={livery.tagline}
                            className={`px-2.5 py-1.5 rounded-lg border text-left flex items-center gap-2 transition-colors cursor-pointer ${
                              selected
                                ? 'border-sky-400/70 bg-sky-950/45 text-slate-50'
                                : 'border-slate-800 bg-ui-card/70 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full shrink-0 border border-white/25"
                              style={{
                                background: `linear-gradient(135deg, ${livery.swatchPrimary} 55%, ${livery.swatchAccent} 55%)`,
                              }}
                            />
                            <span className="font-mono text-[10px] truncate flex-1">
                              {livery.name}
                            </span>
                            {selected && (
                              <Check className="w-3 h-3 text-sky-300 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-amber-300/90 inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        Logbook Milestone Liveries
                      </span>
                      <span className="font-mono text-[9.5px] text-slate-400">
                        Unlock via Galactic Logbook surveys
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                      {milestoneLiveries.map((livery) => {
                        const unlocked = isShipLiveryUnlocked(
                          livery.id,
                          state.logbook,
                        );
                        const selected = currentLiveryId === livery.id;
                        return (
                          <button
                            key={livery.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() =>
                              unlocked && onSetShipLivery(activeShip.id, livery.id)
                            }
                            title={
                              unlocked
                                ? livery.tagline
                                : `Requires Logbook Milestone: ${livery.requiredMilestoneTitle} (${livery.requiredDiscoveries} discoveries)`
                            }
                            className={`px-2.5 py-2 rounded-lg border text-left flex items-center gap-2 transition-colors ${
                              !unlocked
                                ? 'border-slate-800/70 bg-ui-card/40 text-slate-500 cursor-not-allowed opacity-75'
                                : selected
                                  ? 'border-amber-400/75 bg-amber-950/40 text-amber-50 cursor-pointer'
                                  : 'border-slate-700/80 bg-ui-card/75 text-slate-200 hover:border-amber-400/45 cursor-pointer'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full shrink-0 border border-white/25"
                              style={{
                                background: `linear-gradient(135deg, ${livery.swatchPrimary} 55%, ${livery.swatchAccent} 55%)`,
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-mono text-[10px] truncate">
                                {livery.name}
                              </div>
                              <div className="font-mono text-[8.5px] text-slate-400 truncate">
                                {unlocked
                                  ? livery.requiredMilestoneTitle
                                  : `${livery.requiredMilestoneTitle} (${livery.requiredDiscoveries})`}
                              </div>
                            </div>
                            {!unlocked ? (
                              <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                            ) : selected ? (
                              <Check className="w-3 h-3 text-amber-300 shrink-0" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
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
                    liveryId={ship.liveryId}
                    size="sm"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-display text-base font-semibold text-slate-100 truncate">
                            {formatTransponderShipName(
                              state.playerIdentity,
                              ship.customName,
                            )}
                          </h4>
                          {spec.isAdminTestShip && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[9px] uppercase tracking-wider text-emerald-300">
                              Test OP
                            </span>
                          )}
                          {installedTiers > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 font-mono text-[9.5px] text-sky-200">
                              +{installedTiers} Mod
                              {installedTiers === 1 ? '' : 's'}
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
      </>
      )}

      {/* Drydock Vessel Construction Blueprints (Drydock Tab) */}
      {activeSubTab === 'DRYDOCK' && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div>
            <div className="flex items-center gap-2">
              <Hammer className="w-3.5 h-3.5 text-amber-300" />
              <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-amber-200 font-semibold">
                Drydock Ship Construction ({SHIPYARD_BLUEPRINTS.length}{' '}
                Blueprints)
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Fabricate specialized exploration and industrial hulls from
              refined station components (1 vessel per hull class).
            </p>
          </div>

          {onOpenRefinery && (
            <button
              type="button"
              onClick={onOpenRefinery}
              className="px-3 py-1.5 rounded-lg border border-orange-500/40 bg-orange-950/45 hover:bg-orange-900/60 text-orange-200 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Flame className="w-3.5 h-3.5" />
              Open Refinery
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5">
          {SHIPYARD_BLUEPRINTS.map((bp) => {
            const spec = getShipSpec(bp.hullType);
            const owned = isHullOwned(state.hangarShips, bp.hullType);
            const runningJob = activeJobs.find(
              (j) => j.hullType === bp.hullType,
            );
            const canBuild = canQueueShipConstruction(state, bp.hullType);
            const runningPct = runningJob
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    (runningJob.elapsedSeconds /
                      Math.max(1, runningJob.totalDurationSeconds)) *
                      100,
                  ),
                )
              : 0;

            return (
              <div
                key={bp.hullType}
                className={`rounded-2xl border p-4 space-y-3.5 transition-colors ${
                  runningJob
                    ? 'border-amber-400/55 bg-ui-card/95'
                    : owned
                      ? 'border-emerald-500/35 bg-ui-card/65'
                      : canBuild
                        ? 'border-amber-500/50 bg-ui-card/95'
                        : 'border-slate-800/90 bg-ui-card/75'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <ShipHullPreviewSvg
                    hullType={bp.hullType}
                    accentColor={spec.accentColor}
                    secondaryAccent={spec.secondaryAccent}
                    size="sm"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-display text-base font-semibold text-slate-100 truncate">
                            {spec.modelName}
                          </h4>
                          <span className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/80 font-mono text-[9.5px] uppercase tracking-wider text-slate-300">
                            {bp.tierLabel}
                          </span>
                          {bp.traitBadge && (
                            <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-400/35 font-mono text-[9.5px] text-orange-200 inline-flex items-center gap-1">
                              <Sparkles className="w-2.5 h-2.5" />
                              {bp.traitBadge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {bp.summary}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700/80 bg-ui-inset font-mono text-[10px] text-amber-200 tabular-nums">
                          <Clock className="w-3 h-3 text-amber-300" />
                          {formatRefineryDuration(bp.buildDurationSeconds)}
                        </span>

                        {owned ? (
                          <span className="px-3 py-1.5 rounded-lg border border-emerald-500/45 bg-emerald-950/50 font-mono text-[10.5px] uppercase tracking-wider text-emerald-200 inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            Owned
                          </span>
                        ) : runningJob ? (
                          <span className="px-3 py-1.5 rounded-lg border border-amber-400/45 bg-amber-950/55 font-mono text-[10.5px] uppercase tracking-wider text-amber-200 tabular-nums">
                            Building ·{' '}
                            {getShipyardJobRemainingSeconds(runningJob).toFixed(
                              1,
                            )}
                            s
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canBuild}
                            onClick={() => onConstructShip(bp.hullType)}
                            className={`px-3.5 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                              canBuild
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 cursor-pointer'
                                : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <Hammer className="w-3.5 h-3.5" />
                            Construct
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Inline Progress Bar when Building */}
                {runningJob && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                      <span className="text-amber-200">
                        Assembling hull in Frontier Drydock ({Math.round(runningPct)}
                        %)
                      </span>
                      <span className="text-amber-100">
                        {getShipyardJobRemainingSeconds(runningJob).toFixed(1)}s
                        remaining
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-100 ease-linear"
                        style={{
                          width: `${runningPct}%`,
                          backgroundColor: spec.accentColor,
                        }}
                      />
                    </div>
                  </div>
                )}

                {renderSpecStats(spec, true)}

                {/* Required Components */}
                {!owned && (
                  <div className="rounded-xl border border-slate-800/80 bg-ui-inset p-2.5 space-y-1.5">
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                      Required Components (Warehouse + Docked Ship Hold)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {bp.costs.map((cost) => {
                        const def = getInventoryItemDef(cost.itemId);
                        const avail = getAvailableStationItemCount(
                          state,
                          cost.itemId,
                        );
                        const enough = avail >= cost.quantity;
                        return (
                          <span
                            key={cost.itemId}
                            className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5 ${
                              enough
                                ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-100'
                                : 'border-slate-800 bg-ui-base/70 text-slate-400'
                            }`}
                          >
                            {def ? (
                              <InventoryCategoryIcon
                                itemId={cost.itemId}
                                category={def.category}
                                color={def.accentColor}
                                className="w-3.5 h-3.5 shrink-0"
                              />
                            ) : (
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: '#94A3B8' }}
                              />
                            )}
                            <span>{def?.name ?? cost.itemId}</span>
                            <span
                              className={
                                enough ? 'text-emerald-300' : 'text-rose-300'
                              }
                            >
                              {avail}/{cost.quantity}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* Autonomous Local System Fleet (Autonomous Tab) */}
      {activeSubTab === 'AUTONOMOUS' && onCommissionSystemVessel && (
        <section className="space-y-3">
          {(() => {
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-xs uppercase tracking-widest text-amber-300">
                      Local Autonomous System Fleet
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Commission autonomous vessels stationed in this sector ({localVessels.length}/{localCap} active · scales with Shipyard Mk).
                    </p>
                  </div>
                </div>

                {localVessels.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {localVessels.map((v) => {
                      const isBuilding =
                        v.activity === 'BUILDING' &&
                        (v.buildRemainingSeconds ?? 0) > 0;
                      const totalSec = Math.max(
                        1,
                        v.buildTotalSeconds ??
                          SYSTEM_VESSEL_CATALOG[v.role].buildDurationSeconds,
                      );
                      const remSec = Math.max(0, v.buildRemainingSeconds ?? 0);
                      const pct = isBuilding
                        ? Math.min(100, Math.max(0, ((totalSec - remSec) / totalSec) * 100))
                        : 100;
                      return (
                        <div
                          key={v.id}
                          className="px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/65 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div
                                className="font-mono text-xs font-semibold truncate"
                                style={{ color: v.accentColor }}
                              >
                                {v.name} · {v.role}
                              </div>
                              <div className="font-mono text-[10px] text-slate-400">
                                {isBuilding
                                  ? `Constructing · ${formatRefineryDuration(Math.ceil(remSec))} remaining`
                                  : `${v.activity} · ${v.cyclesCompleted} cycles`}
                              </div>
                            </div>
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${isBuilding ? 'animate-pulse' : ''}`}
                              style={{ backgroundColor: v.accentColor }}
                            />
                          </div>
                          {isBuilding && (
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: v.accentColor,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {SYSTEM_VESSEL_ORDER.map((role) => {
                    const bp = SYSTEM_VESSEL_CATALOG[role];
                    const check = canCommissionSystemVessel(
                      state,
                      role,
                      state.currentGridX,
                      state.currentGridY,
                    );
                    return (
                      <div
                        key={role}
                        className="p-3 rounded-lg border border-slate-800/90 bg-slate-900/60 flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className="font-mono text-xs font-semibold"
                              style={{ color: bp.accentColor }}
                            >
                              {bp.name}
                            </div>
                            <span className="font-mono text-[10px] text-slate-400 shrink-0">
                              {formatRefineryDuration(bp.buildDurationSeconds)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                            {bp.description}
                          </p>
                        </div>
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                            <span
                              className={`px-1.5 py-0.5 rounded border ${
                                state.credits >= bp.creditsCost
                                  ? 'border-amber-500/40 bg-amber-950/35 text-amber-200'
                                  : 'border-slate-800 bg-slate-950/60 text-rose-300'
                              }`}
                            >
                              {formatCredits(bp.creditsCost)}
                            </span>
                            {bp.materials.map((m) => {
                              const def = getInventoryItemDef(m.itemId);
                              const avail = getAvailableStationItemCount(
                                state,
                                m.itemId,
                              );
                              return (
                                <span
                                  key={m.itemId}
                                  className={`px-1.5 py-0.5 rounded border ${
                                    avail >= m.quantity
                                      ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                                      : 'border-slate-800 bg-slate-950/60 text-rose-300'
                                  }`}
                                >
                                  {def?.name ?? m.itemId} {avail}/{m.quantity}
                                </span>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            disabled={!check.allowed}
                            onClick={() => onCommissionSystemVessel(role)}
                            className="w-full px-3 py-1.5 rounded-md border border-sky-400/60 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-[11px] uppercase tracking-wider text-sky-100 transition-colors cursor-pointer"
                          >
                            {check.allowed
                              ? `Commission ${bp.shortLabel}`
                              : check.reason === 'CAP_REACHED'
                                ? 'Sector Cap Reached'
                                : 'Insufficient Resources'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </section>
      )}
    </div>
  );
};
