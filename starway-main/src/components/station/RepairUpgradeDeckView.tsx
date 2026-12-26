import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Crosshair,
  Flame,
  Lock,
  Shield,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { WEAPON_ICON_SOURCES } from '../../assets/weaponIcons';
import {
  ShipUpgradeSlotId,
  UniverseState,
} from '../../types/universe';
import {
  calculateHullRepairCost,
  canAffordHullRepair,
  getAvailableRepairItemCount,
} from '../../simulation/health';
import { getInventoryItemDef } from '../../simulation/inventory';
import { formatTransponderShipName } from '../../simulation/identity';
import { getAvailableStationItemCount } from '../../simulation/refinery';
import {
  getActiveOwnedShip,
  getEffectiveShipSpec,
} from '../../simulation/ships';
import {
  formatWeaponMountModeLabel,
  getWeaponSustainedDps,
} from '../../simulation/weapons';
import {
  canAffordShipUpgrade,
  getMaxPossibleUpgradeTiers,
  getNextUpgradeTier,
  getShipUpgradeLevel,
  getTotalInstalledUpgradeTiers,
  MAX_SHIP_UPGRADE_TIER,
  SHIP_UPGRADE_CATALOG,
  SHIP_UPGRADE_ORDER,
} from '../../simulation/upgrades';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';
import { ShipHullPreviewSvg } from './ShipHullPreviewSvg';

export interface RepairUpgradeFeedback {
  id: number;
  tone: 'success' | 'info';
  headline: string;
  detail: string;
}

export interface RepairUpgradeDeckViewProps {
  state: UniverseState;
  lastFeedback?: RepairUpgradeFeedback | null;
  onRepairShip: (shipId: string) => void;
  onInstallUpgrade: (shipId: string, slotId: ShipUpgradeSlotId) => void;
  onOpenRefinery: () => void;
}

export const RepairUpgradeDeckView: React.FC<RepairUpgradeDeckViewProps> = ({
  state,
  lastFeedback = null,
  onRepairShip,
  onInstallUpgrade,
  onOpenRefinery,
}) => {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const [selectedShipId, setSelectedShipId] = useState<string>(activeShip.id);

  const selectedShip =
    state.hangarShips.find((s) => s.id === selectedShipId) ?? activeShip;
  const spec = getEffectiveShipSpec(selectedShip);
  const isDocked = state.ship.isDocked;

  const repairQuote = calculateHullRepairCost(selectedShip);
  const canRepair = canAffordHullRepair(state, selectedShip.id);
  const hullPct = Math.round(
    (Math.min(spec.maxHull, selectedShip.currentHull) /
      Math.max(1, spec.maxHull)) *
      100,
  );
  const installedTiers = getTotalInstalledUpgradeTiers(selectedShip);
  const maxTiers = getMaxPossibleUpgradeTiers();

  return (
    <div className="space-y-4">
      {/* Ship Selector Strip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
            Select Vessel for Maintenance &amp; Outfitting
          </span>
          {!isDocked && (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
              <Lock className="w-3 h-3" />
              Dock to Repair or Upgrade
            </span>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {state.hangarShips.map((ship) => {
            const sSpec = getEffectiveShipSpec(ship);
            const sQuote = calculateHullRepairCost(ship);
            const isSelected = ship.id === selectedShip.id;
            const isActive = ship.id === activeShip.id;
            const tiers = getTotalInstalledUpgradeTiers(ship);
            return (
              <button
                key={ship.id}
                type="button"
                onClick={() => setSelectedShipId(ship.id)}
                className={`px-3 py-2 rounded-xl border text-left shrink-0 transition-colors cursor-pointer flex items-center gap-2.5 ${
                  isSelected
                    ? 'border-emerald-400/60 bg-emerald-950/35 text-slate-50'
                    : 'border-slate-800/90 bg-ui-card/75 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-xs font-semibold truncate max-w-[165px]">
                      {formatTransponderShipName(
                        state.playerIdentity,
                        ship.customName,
                      )}
                    </span>
                    {isActive && (
                      <span className="px-1 py-0.2 rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[8.5px] uppercase text-amber-200">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[9.5px] text-slate-400 tabular-nums mt-0.5">
                    Hull {Math.round(ship.currentHull)}/{sSpec.maxHull}
                    {sQuote.missingHull > 0 ? ' · DMG' : ''} · {tiers}/
                    {maxTiers} Mods
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Action Feedback */}
      {lastFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-500/45 bg-emerald-950/45 px-3.5 py-2.5 flex items-center justify-between gap-2"
        >
          <div>
            <div className="font-mono text-xs font-semibold text-emerald-200">
              {lastFeedback.headline}
            </div>
            <div className="text-[11px] text-emerald-100/80">
              {lastFeedback.detail}
            </div>
          </div>
          <Check className="w-4 h-4 text-emerald-300 shrink-0" />
        </div>
      )}

      {/* Section 1: Structural Hull Repair */}
      <section className="rounded-2xl border border-slate-800/90 bg-ui-card/90 p-4 space-y-3">
        <div className="flex items-start gap-3.5 flex-wrap sm:flex-nowrap">
          <ShipHullPreviewSvg
            hullType={selectedShip.hullType}
            accentColor={spec.accentColor}
            secondaryAccent={spec.secondaryAccent}
            liveryId={selectedShip.liveryId}
            size="sm"
          />

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
                  Structural Hull Repair
                </div>
                <h3 className="font-display text-base font-semibold text-slate-50">
                  {formatTransponderShipName(
                    state.playerIdentity,
                    selectedShip.customName,
                  )}{' '}
                  <span className="font-mono text-xs font-normal text-slate-400">
                    ({spec.modelName})
                  </span>
                </h3>
              </div>

              <span
                className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] tabular-nums inline-flex items-center gap-1.5 ${
                  repairQuote.missingHull > 0
                    ? 'border-rose-500/45 bg-rose-950/50 text-rose-200'
                    : 'border-emerald-500/40 bg-emerald-950/45 text-emerald-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                {Math.round(selectedShip.currentHull)} / {spec.maxHull} ({hullPct}
                %)
              </span>
            </div>

            {/* Hull Bar */}
            <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${Math.max(0, Math.min(100, hullPct))}%`,
                  backgroundColor:
                    hullPct >= 75
                      ? '#10B981'
                      : hullPct >= 35
                        ? '#F59E0B'
                        : '#FB7185',
                }}
              />
            </div>

            {repairQuote.missingHull > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {repairQuote.costs.map((cost) => {
                    const def = getInventoryItemDef(cost.itemId);
                    const avail = getAvailableRepairItemCount(
                      state,
                      cost.itemId,
                    );
                    const enough = avail >= cost.quantity;
                    return (
                      <span
                        key={cost.itemId}
                        className={`px-2.5 py-1 rounded-lg border font-mono text-[10.5px] tabular-nums inline-flex items-center gap-1.5 ${
                          enough
                            ? 'border-slate-700/80 bg-ui-inset text-slate-200'
                            : 'border-rose-500/45 bg-rose-950/40 text-rose-200'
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
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: '#94A3B8' }}
                          />
                        )}
                        {def?.name ?? cost.itemId}: {avail}/{cost.quantity}
                      </span>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={!isDocked || !canRepair}
                  onClick={() => onRepairShip(selectedShip.id)}
                  className={`px-4 py-2 rounded-xl border font-mono text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                    isDocked && canRepair
                      ? 'border-emerald-400/60 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-900/80 cursor-pointer'
                      : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Repair Hull (+{repairQuote.missingHull})
                </button>
              </div>
            ) : (
              <div className="text-xs text-emerald-300/90 font-mono">
                Hull integrity at 100% — no structural repairs required.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 1b: Primary Armament Readout */}
      <section className="rounded-2xl border border-slate-800/90 bg-ui-card/90 p-4">
        <div className="flex items-center gap-3.5 flex-wrap sm:flex-nowrap">
          <div
            className="w-16 h-16 rounded-xl border bg-black/90 shrink-0 overflow-hidden flex items-center justify-center p-1"
            style={{ borderColor: `${spec.weapon.accentColor}55` }}
          >
            <img
              src={WEAPON_ICON_SOURCES[spec.weapon.kind]}
              alt={spec.weapon.name}
              className="w-full h-full object-contain"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-rose-300/90 inline-flex items-center gap-1">
                  <Crosshair className="w-3 h-3" />
                  Primary Armament
                </div>
                <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50">
                  {spec.weapon.name}
                </h3>
              </div>

              <span
                className="px-2.5 py-1 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider"
                style={{
                  borderColor: `${spec.weapon.accentColor}55`,
                  backgroundColor: `${spec.weapon.accentColor}16`,
                  color: spec.weapon.accentColor,
                }}
              >
                {formatWeaponMountModeLabel(spec.weapon.mountMode)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
              <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2.5 py-1.5">
                <div className="font-mono text-[9px] uppercase text-slate-400">
                  Sustained DPS
                </div>
                <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                  {getWeaponSustainedDps(spec.weapon)}/s
                </div>
              </div>
              <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2.5 py-1.5">
                <div className="font-mono text-[9px] uppercase text-slate-400">
                  Bolt Damage
                </div>
                <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                  {spec.weapon.damagePerShot} × {spec.weapon.hardpoints.length}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2.5 py-1.5">
                <div className="font-mono text-[9px] uppercase text-slate-400">
                  Fire Rate
                </div>
                <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                  {spec.weapon.fireRatePerSec.toFixed(1)} /s
                </div>
              </div>
              <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2.5 py-1.5">
                <div className="font-mono text-[9px] uppercase text-slate-400">
                  Range
                </div>
                <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                  {spec.weapon.projectileRange} u
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Crafted Ship Upgrades */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-sky-300">
              Subsystem Upgrades · {installedTiers}/{maxTiers} Installed
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Install crafted Mk I–III modules using refined components from the
              Outpost Warehouse &amp; active ship hold.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenRefinery}
            className="px-3 py-1.5 rounded-lg border border-orange-500/45 bg-orange-950/45 hover:bg-orange-900/60 text-orange-200 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Flame className="w-3.5 h-3.5" />
            Open Refinery
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SHIP_UPGRADE_ORDER.map((slotId) => {
            const track = SHIP_UPGRADE_CATALOG[slotId];
            const currentTier = getShipUpgradeLevel(selectedShip, slotId);
            const nextTier = getNextUpgradeTier(selectedShip, slotId);
            const affordable = canAffordShipUpgrade(
              state,
              selectedShip.id,
              slotId,
            );
            const isMaxed = nextTier === null;
            const currentEffect =
              currentTier > 0
                ? track.tiers[currentTier - 1].effectSummary
                : 'Stock Factory Spec';

            return (
              <div
                key={slotId}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  isMaxed
                    ? 'border-emerald-500/35 bg-ui-card/75'
                    : affordable
                      ? 'border-sky-400/50 bg-ui-card/95'
                      : 'border-slate-800/90 bg-ui-card/80'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: track.accentColor }}
                        />
                        <h4 className="font-display text-sm sm:text-base font-semibold text-slate-100">
                          {track.name}
                        </h4>
                      </div>
                      <p className="text-[11.5px] text-slate-400 mt-1 leading-relaxed">
                        {track.description}
                      </p>
                    </div>

                    {/* Tier Pips */}
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300">
                        {currentTier > 0 ? `Mk ${currentTier}` : 'Stock'}
                      </span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: MAX_SHIP_UPGRADE_TIER }).map(
                          (_, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-1.5 rounded-full"
                              style={{
                                backgroundColor:
                                  idx < currentTier
                                    ? track.accentColor
                                    : 'rgba(51,65,85,0.8)',
                              }}
                            />
                          ),
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Current & Next Effect */}
                  <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 uppercase text-[9.5px]">
                        Current
                      </span>
                      <span className="font-mono text-slate-200">
                        {currentEffect}
                      </span>
                    </div>
                    {nextTier && (
                      <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-800/70">
                        <span className="font-mono text-sky-300 uppercase text-[9.5px]">
                          Next ({nextTier.label})
                        </span>
                        <span className="font-mono text-sky-200 font-medium">
                          {nextTier.effectSummary}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Cost & Install Action */}
                {nextTier ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {nextTier.costs.map((cost) => {
                        const def = getInventoryItemDef(cost.itemId);
                        const avail = getAvailableStationItemCount(
                          state,
                          cost.itemId,
                        );
                        const enough = avail >= cost.quantity;
                        return (
                          <span
                            key={cost.itemId}
                            className={`px-2 py-1 rounded-lg border font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5 ${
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
                                className="w-3.5 h-3.5 shrink-0"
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

                    <button
                      type="button"
                      disabled={!isDocked || !affordable}
                      onClick={() => onInstallUpgrade(selectedShip.id, slotId)}
                      className={`w-full py-2 px-3 rounded-xl border font-mono text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
                        isDocked && affordable
                          ? 'border-sky-400/60 bg-sky-950/70 text-sky-100 hover:bg-sky-900/80 cursor-pointer'
                          : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Install {nextTier.label}
                    </button>
                  </div>
                ) : (
                  <div className="py-2 px-3 rounded-xl border border-emerald-500/35 bg-emerald-950/35 text-emerald-200 font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    Maximum Tier Installed
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
