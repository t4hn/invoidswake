import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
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
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="font-mono uppercase tracking-wider text-slate-400 truncate">
          {label}
        </span>
        <span className="font-mono text-slate-200 tabular-nums shrink-0">
          {readout}
        </span>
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

function renderSpecStats(spec: ShipSpec) {
  const radarRange = getShipRadarRange(spec);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
      <StatBarRow
        label="Hull / Shield"
        value={spec.statRatings.durability}
        readout={`${spec.maxHull}/${spec.maxShield}`}
        barColor="#10B981"
      />
      <StatBarRow
        label="Hazard"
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
        label="Agility"
        value={spec.statRatings.maneuverability}
        readout={`${spec.maneuverTurnSpeed.toFixed(1)} r/s`}
        barColor="#22D3EE"
      />
      <StatBarRow
        label="Cruise"
        value={spec.statRatings.cruiseSpeed}
        readout={`${spec.cruiseMaxSpeed.toLocaleString('en-US')} u/s`}
        barColor="#38BDF8"
      />
      <StatBarRow
        label="Sensors"
        value={spec.statRatings.sensorRange}
        readout={`${radarRange.toLocaleString('en-US')} u`}
        barColor="#34D399"
      />
      <StatBarRow
        label="Cargo"
        value={spec.statRatings.cargoCapacity}
        readout={`${spec.cargoSlots} slots`}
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
  const [showActiveStats, setShowActiveStats] = useState(false);
  const [showLiveryPicker, setShowLiveryPicker] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<
    'HANGAR' | 'DRYDOCK' | 'AUTONOMOUS'
  >('HANGAR');

  const handleSelectTab = (next: 'HANGAR' | 'DRYDOCK' | 'AUTONOMOUS') => {
    setActiveSubTab(next);
    setExpandedId(null);
  };

  const toggleExpanded = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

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

  const buildableBlueprintCount = SHIPYARD_BLUEPRINTS.filter(
    (bp) =>
      !isHullOwned(state.hangarShips, bp.hullType) &&
      canQueueShipConstruction(state, bp.hullType),
  ).length;

  return (
    <div className="space-y-3.5">
      {/* Segmented Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Shipyard sections"
        className={`grid gap-1 p-1 rounded-xl border border-slate-800/90 bg-ui-inset ${
          onCommissionSystemVessel ? 'grid-cols-3' : 'grid-cols-2'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'HANGAR'}
          onClick={() => handleSelectTab('HANGAR')}
          className={`py-2 px-2 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeSubTab === 'HANGAR'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Hangar</span>
          <span className="px-1.5 py-[1px] rounded bg-slate-800/80 text-[9.5px] tabular-nums text-slate-300">
            {state.hangarShips.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'DRYDOCK'}
          onClick={() => handleSelectTab('DRYDOCK')}
          className={`py-2 px-2 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeSubTab === 'DRYDOCK'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Drydock</span>
          {(activeJobs.length > 0 || buildableBlueprintCount > 0) && (
            <span
              className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
                activeJobs.length > 0
                  ? 'bg-amber-500/20 text-amber-300 animate-pulse'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {activeJobs.length > 0
                ? activeJobs.length
                : buildableBlueprintCount}
            </span>
          )}
        </button>

        {onCommissionSystemVessel && (
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'AUTONOMOUS'}
            onClick={() => handleSelectTab('AUTONOMOUS')}
            className={`py-2 px-2 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeSubTab === 'AUTONOMOUS'
                ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="truncate">Fleet</span>
            <span
              className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
                buildingAutonomousCount > 0
                  ? 'bg-amber-500/20 text-amber-300 animate-pulse'
                  : 'bg-slate-800/80 text-slate-300'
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
          className={`rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2 ${
            lastFeedback.tone === 'success'
              ? 'border-emerald-500/45 bg-emerald-950/40'
              : 'border-amber-500/45 bg-amber-950/40'
          }`}
        >
          <div className="min-w-0">
            <div
              className={`font-mono text-xs font-semibold ${
                lastFeedback.tone === 'success'
                  ? 'text-emerald-200'
                  : 'text-amber-200'
              }`}
            >
              {lastFeedback.headline}
            </div>
            <div className="text-[10.5px] text-slate-200/85">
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

      {/* TAB 1: HANGAR */}
      {activeSubTab === 'HANGAR' && (
        <div className="space-y-3.5">
          {/* Compact Active Flagship Card */}
          <section className="rounded-xl border border-amber-500/35 bg-ui-card/90 p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <ShipHullPreviewSvg
                hullType={activeShip.hullType}
                accentColor={activeSpec.accentColor}
                secondaryAccent={activeSpec.secondaryAccent}
                liveryId={activeShip.liveryId}
                size="sm"
              />

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-1.5 py-[1px] rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[9px] uppercase tracking-wider text-amber-200">
                    Active
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 uppercase tracking-wider truncate">
                    {activeSpec.modelName} · {activeSpec.roleLabel}
                  </span>
                </div>

                {editingActiveName ? (
                  <div className="flex items-center gap-1.5">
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
                      className="px-2.5 py-1 rounded-lg border border-sky-400/60 bg-ui-inset text-sm font-display font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400 w-44 sm:w-60"
                    />
                    <button
                      type="button"
                      onClick={commitActiveRename}
                      className="w-7 h-7 rounded-lg border border-emerald-500/45 bg-emerald-950/55 text-emerald-300 hover:bg-emerald-900/65 flex items-center justify-center cursor-pointer"
                      aria-label="Save ship name"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingActiveName(false)}
                      className="w-7 h-7 rounded-lg border border-slate-700 bg-ui-inset text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                      aria-label="Cancel rename"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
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
                      className="w-6 h-6 rounded-md border border-slate-700/80 bg-ui-inset hover:bg-ui-hover text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="Rename active ship"
                      title="Rename vessel callsign"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[10px] text-slate-400 tabular-nums">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      activeRepairQuote.missingHull > 0
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    {activeHullPct}%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Package className="w-3 h-3 text-amber-300" />
                    {activeUsedSlots}/{activeMaxSlots} ({activeTotalUnits}u)
                  </span>
                  <span className="text-sky-200">
                    {activeInstalledTiers}/{maxUpgradeTiers} Mods
                  </span>
                  <span>
                    {formatFlightDistance(activeShip.totalDistanceFlown)}
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Action Row: Stats / Paint / Repair */}
            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-800/75">
              <button
                type="button"
                aria-expanded={showActiveStats}
                onClick={() => setShowActiveStats((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  showActiveStats
                    ? 'border-sky-400/60 bg-sky-950/55 text-sky-100'
                    : 'border-slate-700/80 bg-ui-inset text-slate-300 hover:border-slate-600'
                }`}
              >
                <BarChart3 className="w-3 h-3" />
                Stats
              </button>

              {onSetShipLivery && (
                <button
                  type="button"
                  aria-expanded={showLiveryPicker}
                  onClick={() => setShowLiveryPicker((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    showLiveryPicker
                      ? 'border-sky-400/60 bg-sky-950/55 text-sky-100'
                      : 'border-slate-700/80 bg-ui-inset text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <Palette className="w-3 h-3" />
                  Paint
                </button>
              )}

              {onOpenRepairUpgrade && (
                <button
                  type="button"
                  onClick={onOpenRepairUpgrade}
                  className={`ml-auto px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    activeRepairQuote.missingHull > 0
                      ? 'border-rose-500/50 bg-rose-950/55 text-rose-200 hover:bg-rose-900/60'
                      : 'border-emerald-500/40 bg-emerald-950/45 text-emerald-200 hover:bg-emerald-900/55'
                  }`}
                >
                  <Wrench className="w-3 h-3" />
                  {activeRepairQuote.missingHull > 0
                    ? `Repair ${activeHullPct}%`
                    : 'Outfitting'}
                </button>
              )}
            </div>

            {showActiveStats && (
              <div className="pt-2 border-t border-slate-800/75 space-y-2.5">
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {activeSpec.tagline}
                </p>
                {renderSpecStats(activeSpec)}
              </div>
            )}

            {/* Hull Paint & Livery Customization */}
            {onSetShipLivery &&
              showLiveryPicker &&
              (() => {
                const currentLiveryId =
                  activeShip.liveryId ?? DEFAULT_SHIP_LIVERY_ID;
                const standardLiveries = SHIP_LIVERY_CATALOG.filter(
                  (l) => !l.requiredMilestoneId && !l.bioTerrariumMorphTier,
                );
                const milestoneLiveries = SHIP_LIVERY_CATALOG.filter((l) =>
                  Boolean(l.requiredMilestoneId),
                );
                const bioLiveries = SHIP_LIVERY_CATALOG.filter((l) =>
                  Boolean(l.bioTerrariumMorphTier),
                );
                const unlockedBioLiveries =
                  state.terrariumState?.unlockedBioLiveries;
                return (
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
                              onClick={() =>
                                onSetShipLivery(activeShip.id, livery.id)
                              }
                              title={livery.tagline}
                              className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-2 transition-colors cursor-pointer ${
                                selected
                                  ? 'border-sky-400/70 bg-sky-950/45 text-slate-50'
                                  : 'border-slate-800 bg-ui-card/70 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                                style={{
                                  background: `linear-gradient(135deg, ${livery.swatchPrimary} 55%, ${livery.swatchAccent} 55%)`,
                                }}
                              />
                              <span className="font-mono text-[9.5px] truncate flex-1">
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
                      <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-cyan-300/90 inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        Bio-Luminescent Dyes (Bio Terrarium)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        {bioLiveries.map((livery) => {
                          const unlocked = isShipLiveryUnlocked(
                            livery.id,
                            state.logbook,
                            unlockedBioLiveries,
                          );
                          const selected = currentLiveryId === livery.id;
                          return (
                            <button
                              key={livery.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() =>
                                unlocked &&
                                onSetShipLivery(activeShip.id, livery.id)
                              }
                              title={
                                unlocked
                                  ? livery.tagline
                                  : (livery.bioUnlockHint ??
                                    'Unlocked via Bio Terrarium')
                              }
                              className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-2 transition-colors ${
                                !unlocked
                                  ? 'border-slate-800/70 bg-ui-card/40 text-slate-500 cursor-not-allowed opacity-75'
                                  : selected
                                    ? 'border-cyan-400/75 bg-cyan-950/40 text-cyan-50 cursor-pointer'
                                    : 'border-slate-700/80 bg-ui-card/75 text-slate-200 hover:border-cyan-400/45 cursor-pointer'
                              }`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                                style={{
                                  background: `linear-gradient(135deg, ${livery.swatchPrimary} 55%, ${livery.swatchAccent} 55%)`,
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-mono text-[9.5px] truncate">
                                  {livery.name}
                                </div>
                                <div className="font-mono text-[8.5px] text-slate-400 truncate">
                                  {unlocked
                                    ? 'Bio-Luminescent Dye'
                                    : livery.bioUnlockHint}
                                </div>
                              </div>
                              {selected && (
                                <Check className="w-3 h-3 text-cyan-300 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-amber-300/90 inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        Logbook Milestone Liveries
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                        {milestoneLiveries.map((livery) => {
                          const unlocked = isShipLiveryUnlocked(
                            livery.id,
                            state.logbook,
                            unlockedBioLiveries,
                          );
                          const selected = currentLiveryId === livery.id;
                          return (
                            <button
                              key={livery.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() =>
                                unlocked &&
                                onSetShipLivery(activeShip.id, livery.id)
                              }
                              title={
                                unlocked
                                  ? livery.tagline
                                  : `Requires Logbook Milestone: ${livery.requiredMilestoneTitle} (${livery.requiredDiscoveries} discoveries)`
                              }
                              className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-2 transition-colors ${
                                !unlocked
                                  ? 'border-slate-800/70 bg-ui-card/40 text-slate-500 cursor-not-allowed opacity-75'
                                  : selected
                                    ? 'border-amber-400/75 bg-amber-950/40 text-amber-50 cursor-pointer'
                                    : 'border-slate-700/80 bg-ui-card/75 text-slate-200 hover:border-amber-400/45 cursor-pointer'
                              }`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                                style={{
                                  background: `linear-gradient(135deg, ${livery.swatchPrimary} 55%, ${livery.swatchAccent} 55%)`,
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-mono text-[9.5px] truncate">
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
                );
              })()}
          </section>

          {/* Compact Expandable Berthed Hangar Roster */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
                Fleet Roster ({state.hangarShips.length})
              </span>
              {!isDocked && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
                  <Lock className="w-3 h-3" />
                  Dock to Switch
                </span>
              )}
            </div>

            <div className="space-y-2">
              {state.hangarShips.map((ship) => {
                const spec = getEffectiveShipSpec(ship);
                const isActive = ship.id === activeShip.id;
                const isOpen = expandedId === ship.id;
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
                    className={`rounded-xl border overflow-hidden transition-colors ${
                      isActive
                        ? 'border-amber-500/40 bg-ui-band/80'
                        : isOpen
                          ? 'border-slate-700 bg-ui-card/95'
                          : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleExpanded(ship.id)}
                      className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="shrink-0">
                        <ShipHullPreviewSvg
                          hullType={ship.hullType}
                          accentColor={spec.accentColor}
                          secondaryAccent={spec.secondaryAccent}
                          liveryId={ship.liveryId}
                          size="sm"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-display text-sm font-semibold text-slate-100 truncate">
                              {formatTransponderShipName(
                                state.playerIdentity,
                                ship.customName,
                              )}
                            </span>
                            {isActive && (
                              <span className="px-1.5 py-[1px] rounded bg-amber-500/15 border border-amber-400/35 font-mono text-[8.5px] uppercase text-amber-200 shrink-0">
                                Boarded
                              </span>
                            )}
                            {spec.isAdminTestShip && (
                              <span className="px-1.5 py-[1px] rounded bg-emerald-500/15 border border-emerald-400/35 font-mono text-[8.5px] uppercase text-emerald-300 shrink-0">
                                OP
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                          {spec.modelName} · Hull {hullPct}% · Hold{' '}
                          {ship.cargo.length}/{cargoSlots}
                          {installedTiers > 0 ? ` · +${installedTiers}M` : ''}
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
                        {renderSpecStats(spec)}
                        <div className="flex items-center justify-between gap-2 pt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                          <span>
                            Hold {ship.cargo.length}/{cargoSlots} ({cargoUnits}
                            u) · Flown{' '}
                            {formatFlightDistance(ship.totalDistanceFlown)}
                          </span>
                          {!isActive && (
                            <button
                              type="button"
                              disabled={!isDocked}
                              onClick={() => onBoardShip(ship.id)}
                              className={`px-3 py-1.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider shrink-0 transition-colors ${
                                isDocked
                                  ? 'border-sky-400/55 bg-sky-950/60 text-sky-100 hover:bg-sky-900/75 cursor-pointer'
                                  : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              Board
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DRYDOCK */}
      {activeSubTab === 'DRYDOCK' && (
        <div className="space-y-3.5">
          {/* Active Construction Queue */}
          {activeJobs.length > 0 && (
            <section className="rounded-xl border border-amber-500/45 bg-ui-band/80 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-amber-200 font-semibold">
                  Building ({activeJobs.length})
                </span>
              </div>

              <div className="space-y-2">
                {activeJobs.map((job) => {
                  const spec = getShipSpec(job.hullType);
                  const pct = Math.max(
                    0,
                    Math.min(
                      100,
                      (job.elapsedSeconds /
                        Math.max(1, job.totalDurationSeconds)) *
                        100,
                    ),
                  );
                  const remSec = getShipyardJobRemainingSeconds(job);

                  return (
                    <div
                      key={job.id}
                      className="rounded-lg border border-slate-700/80 bg-ui-inset px-3 py-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {spec.modelName}
                          </span>{' '}
                          <span className="font-mono text-[10px] text-amber-200 tabular-nums">
                            {Math.round(pct)}% ·{' '}
                            {remSec < 60
                              ? `${remSec.toFixed(1)}s`
                              : formatRefineryDuration(remSec)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCancelShipyardJob(job.id)}
                          title="Cancel construction and refund 100% of materials"
                          className="px-2 py-0.5 rounded-md border border-slate-700/80 bg-ui-card hover:border-rose-500/50 hover:text-rose-200 text-slate-400 font-mono text-[9.5px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                        >
                          <X className="w-3 h-3" />
                          Cancel
                        </button>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800/95 overflow-hidden">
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

          {/* Expandable Blueprint List */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-amber-200 inline-flex items-center gap-1.5">
                <Hammer className="w-3 h-3 text-amber-300" />
                Blueprints ({SHIPYARD_BLUEPRINTS.length})
              </span>
              {onOpenRefinery && (
                <button
                  type="button"
                  onClick={onOpenRefinery}
                  className="px-2.5 py-1 rounded-lg border border-orange-500/40 bg-orange-950/45 hover:bg-orange-900/60 text-orange-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                >
                  <Flame className="w-3 h-3" />
                  Refinery
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="space-y-2">
              {SHIPYARD_BLUEPRINTS.map((bp) => {
                const spec = getShipSpec(bp.hullType);
                const owned = isHullOwned(state.hangarShips, bp.hullType);
                const runningJob = activeJobs.find(
                  (j) => j.hullType === bp.hullType,
                );
                const canBuild = canQueueShipConstruction(state, bp.hullType);
                const isOpen = expandedId === bp.hullType;

                return (
                  <div
                    key={bp.hullType}
                    className={`rounded-xl border overflow-hidden transition-colors ${
                      runningJob
                        ? 'border-amber-400/55 bg-ui-card/95'
                        : owned
                          ? 'border-emerald-500/35 bg-ui-card/65'
                          : canBuild
                            ? 'border-amber-500/50 bg-ui-card/95'
                            : isOpen
                              ? 'border-slate-700 bg-ui-card/95'
                              : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleExpanded(bp.hullType)}
                      className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="shrink-0">
                        <ShipHullPreviewSvg
                          hullType={bp.hullType}
                          accentColor={spec.accentColor}
                          secondaryAccent={spec.secondaryAccent}
                          size="sm"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {spec.modelName}
                          </span>
                          {owned ? (
                            <span className="font-mono text-[10px] text-emerald-300 shrink-0 inline-flex items-center gap-0.5">
                              <Check className="w-3 h-3" />
                              Owned
                            </span>
                          ) : runningJob ? (
                            <span className="font-mono text-[10px] text-amber-200 tabular-nums shrink-0">
                              {getShipyardJobRemainingSeconds(
                                runningJob,
                              ).toFixed(0)}
                              s left
                            </span>
                          ) : canBuild ? (
                            <span className="font-mono text-[10px] text-amber-300 font-medium shrink-0">
                              Ready
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-slate-500 inline-flex items-center gap-1 tabular-nums shrink-0">
                              <Clock className="w-3 h-3" />
                              {formatRefineryDuration(bp.buildDurationSeconds)}
                            </span>
                          )}
                        </div>

                        <div className="font-mono text-[10px] text-slate-400 truncate">
                          {bp.tierLabel} · {spec.roleLabel}
                          {bp.traitBadge ? ` · ${bp.traitBadge}` : ''}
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
                          {bp.summary}
                        </p>

                        {renderSpecStats(spec)}

                        {!owned && (
                          <div className="space-y-2 pt-1">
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
                                        : 'border-slate-800 bg-ui-inset text-slate-400'
                                    }`}
                                  >
                                    {def && (
                                      <InventoryCategoryIcon
                                        itemId={cost.itemId}
                                        category={def.category}
                                        color={def.accentColor}
                                        className="w-3 h-3 shrink-0"
                                      />
                                    )}
                                    <span>{def?.name ?? cost.itemId}</span>
                                    <span
                                      className={
                                        enough
                                          ? 'text-emerald-300'
                                          : 'text-rose-300'
                                      }
                                    >
                                      {avail}/{cost.quantity}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>

                            {!runningJob && (
                              <button
                                type="button"
                                disabled={!canBuild}
                                onClick={() => onConstructShip(bp.hullType)}
                                className={`w-full py-2 px-3 rounded-xl border font-mono text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
                                  canBuild
                                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 cursor-pointer'
                                    : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                <Hammer className="w-3.5 h-3.5" />
                                Construct (
                                {formatRefineryDuration(
                                  bp.buildDurationSeconds,
                                )}
                                )
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: AUTONOMOUS LOCAL SYSTEM FLEET */}
      {activeSubTab === 'AUTONOMOUS' && onCommissionSystemVessel && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300">
              Local System Fleet ({localVessels.length}/{localCap})
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              Scales with Shipyard Mk
            </span>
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
                  ? Math.min(
                      100,
                      Math.max(0, ((totalSec - remSec) / totalSec) * 100),
                    )
                  : 100;
                return (
                  <div
                    key={v.id}
                    className="px-3 py-2 rounded-xl border border-slate-800 bg-ui-card/75 space-y-1.5"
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
                            ? `Building · ${formatRefineryDuration(Math.ceil(remSec))} left`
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

          <div className="space-y-2">
            {SYSTEM_VESSEL_ORDER.filter((role) => role !== 'PATROL').map((role) => {
              const bp = SYSTEM_VESSEL_CATALOG[role];
              const check = canCommissionSystemVessel(
                state,
                role,
                state.currentGridX,
                state.currentGridY,
              );
              const isOpen = expandedId === role;

              return (
                <div
                  key={role}
                  className={`rounded-xl border overflow-hidden transition-colors ${
                    check.allowed
                      ? isOpen
                        ? 'border-sky-400/60 bg-ui-card/95'
                        : 'border-sky-500/35 bg-ui-card/85 hover:border-sky-400/60'
                      : 'border-slate-800/90 bg-ui-card/75 hover:border-slate-700/80'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleExpanded(role)}
                    className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: bp.accentColor }}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-display text-sm font-semibold truncate"
                          style={{ color: bp.accentColor }}
                        >
                          {bp.name}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                          {formatRefineryDuration(bp.buildDurationSeconds)}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                        {formatCredits(bp.creditsCost)} ·{' '}
                        {check.allowed ? (
                          <span className="text-sky-300">Ready</span>
                        ) : check.reason === 'CAP_REACHED' ? (
                          'Cap reached'
                        ) : (
                          'Missing resources'
                        )}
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
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {bp.description}
                      </p>
                      <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                        <span
                          className={`px-2 py-0.5 rounded-md border tabular-nums ${
                            state.credits >= bp.creditsCost
                              ? 'border-amber-500/40 bg-amber-950/35 text-amber-200'
                              : 'border-slate-800 bg-ui-inset text-rose-300'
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
                              className={`px-2 py-0.5 rounded-md border tabular-nums ${
                                avail >= m.quantity
                                  ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                                  : 'border-slate-800 bg-ui-inset text-rose-300'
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
                        className="w-full py-2 px-3 rounded-xl border border-sky-400/60 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-[11px] uppercase tracking-wider text-sky-100 transition-colors cursor-pointer"
                      >
                        {check.allowed
                          ? `Commission ${bp.shortLabel}`
                          : check.reason === 'CAP_REACHED'
                            ? 'Sector Cap Reached'
                            : 'Insufficient Resources'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
