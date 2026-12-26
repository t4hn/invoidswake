import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Crosshair,
  Flame,
  Lock,
  Shield,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { WEAPON_ICON_SOURCES } from '../../assets/weaponIcons';
import { ShipUpgradeSlotId, UniverseState } from '../../types/universe';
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
  countAffordableUpgrades,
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

type RepairDeckTab = 'STATUS' | 'UPGRADES';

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
  const affordableCount = countAffordableUpgrades(state, selectedShip.id);

  const [tab, setTab] = useState<RepairDeckTab>(() =>
    repairQuote.missingHull > 0 ? 'STATUS' : 'UPGRADES',
  );
  const [expandedSlotId, setExpandedSlotId] =
    useState<ShipUpgradeSlotId | null>(null);

  const handleSelectTab = (next: RepairDeckTab) => {
    setTab(next);
    setExpandedSlotId(null);
  };

  const toggleSlot = (slotId: ShipUpgradeSlotId) => {
    setExpandedSlotId((prev) => (prev === slotId ? null : slotId));
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Vessel Selector Strip */}
      <div className="space-y-1.5">
        {!isDocked && (
          <div className="flex justify-end px-0.5">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
              <Lock className="w-3 h-3" />
              Dock to Repair or Upgrade
            </span>
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto pb-0.5">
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
                onClick={() => {
                  setSelectedShipId(ship.id);
                  setExpandedSlotId(null);
                }}
                className={`px-3 py-1.5 rounded-xl border text-left shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-emerald-400/60 bg-emerald-950/35 text-slate-50'
                    : 'border-slate-800/90 bg-ui-card/75 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-xs font-semibold truncate max-w-[160px]">
                    {formatTransponderShipName(
                      state.playerIdentity,
                      ship.customName,
                    )}
                  </span>
                  {isActive && (
                    <span className="px-1 py-[1px] rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[8.5px] uppercase text-amber-200 leading-none">
                      Active
                    </span>
                  )}
                </div>
                <div className="font-mono text-[9.5px] text-slate-400 tabular-nums mt-0.5">
                  Hull {Math.round(ship.currentHull)}/{sSpec.maxHull}
                  {sQuote.missingHull > 0 ? (
                    <span className="text-rose-300"> · DMG</span>
                  ) : null}{' '}
                  · {tiers}/{maxTiers} Mods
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
          className="rounded-xl border border-emerald-500/45 bg-emerald-950/45 px-3.5 py-2 flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <div className="font-mono text-xs font-semibold text-emerald-200">
              {lastFeedback.headline}
            </div>
            <div className="text-[10.5px] text-emerald-100/80">
              {lastFeedback.detail}
            </div>
          </div>
          <Check className="w-4 h-4 text-emerald-300 shrink-0" />
        </div>
      )}

      {/* Segmented Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Repair and Upgrade sections"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-slate-800/90 bg-ui-inset"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'STATUS'}
          onClick={() => handleSelectTab('STATUS')}
          className={`py-2 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'STATUS'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Hull &amp; Weapons</span>
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
              repairQuote.missingHull > 0
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {hullPct}%
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'UPGRADES'}
          onClick={() => handleSelectTab('UPGRADES')}
          className={`py-2 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'UPGRADES'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Upgrades</span>
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
              affordableCount > 0
                ? 'bg-sky-500/20 text-sky-300'
                : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            {installedTiers}/{maxTiers}
          </span>
        </button>
      </div>

      {/* Tab 1: Structural Hull Repair & Primary Armament */}
      {tab === 'STATUS' && (
        <div className="space-y-3">
          {/* Structural Hull Repair */}
          <section className="rounded-xl border border-slate-800/90 bg-ui-card/90 p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <ShipHullPreviewSvg
                hullType={selectedShip.hullType}
                accentColor={spec.accentColor}
                secondaryAccent={spec.secondaryAccent}
                liveryId={selectedShip.liveryId}
                size="sm"
              />

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-slate-400">
                      Structural Hull
                    </div>
                    <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 truncate">
                      {formatTransponderShipName(
                        state.playerIdentity,
                        selectedShip.customName,
                      )}{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-400">
                        ({spec.modelName})
                      </span>
                    </h3>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-lg border font-mono text-[10.5px] tabular-nums inline-flex items-center gap-1 shrink-0 ${
                      repairQuote.missingHull > 0
                        ? 'border-rose-500/45 bg-rose-950/50 text-rose-200'
                        : 'border-emerald-500/40 bg-emerald-950/45 text-emerald-200'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    {Math.round(selectedShip.currentHull)}/{spec.maxHull}
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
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
                  <div className="space-y-2 pt-0.5">
                    <div className="flex flex-wrap gap-1.5">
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
                            className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5 ${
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
                                className="w-3 h-3 shrink-0"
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
                      className={`w-full sm:w-auto px-3.5 py-2 rounded-xl border font-mono text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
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
                  <div className="text-[11px] text-emerald-300/90 font-mono">
                    Hull at 100% — nominal.
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Primary Armament Readout */}
          <section className="rounded-xl border border-slate-800/90 bg-ui-card/90 p-3.5">
            <div className="flex items-center gap-3">
              <div
                className="w-14 h-14 rounded-xl border bg-black/90 shrink-0 overflow-hidden flex items-center justify-center p-1"
                style={{ borderColor: `${spec.weapon.accentColor}55` }}
              >
                <img
                  src={WEAPON_ICON_SOURCES[spec.weapon.kind]}
                  alt={spec.weapon.name}
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-rose-300/90 inline-flex items-center gap-1">
                      <Crosshair className="w-3 h-3" />
                      Armament
                    </div>
                    <h3 className="font-display text-sm font-semibold text-slate-50 truncate">
                      {spec.weapon.name}
                    </h3>
                  </div>

                  <span
                    className="px-2 py-0.5 rounded-lg border font-mono text-[9.5px] uppercase tracking-wider shrink-0"
                    style={{
                      borderColor: `${spec.weapon.accentColor}55`,
                      backgroundColor: `${spec.weapon.accentColor}16`,
                      color: spec.weapon.accentColor,
                    }}
                  >
                    {formatWeaponMountModeLabel(spec.weapon.mountMode)}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1">
                    <div className="font-mono text-[8.5px] uppercase text-slate-500">
                      DPS
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-100 tabular-nums">
                      {getWeaponSustainedDps(spec.weapon)}/s
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1">
                    <div className="font-mono text-[8.5px] uppercase text-slate-500">
                      DMG
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-100 tabular-nums">
                      {spec.weapon.damagePerShot}×{spec.weapon.hardpoints.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1">
                    <div className="font-mono text-[8.5px] uppercase text-slate-500">
                      Rate
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-100 tabular-nums">
                      {spec.weapon.fireRatePerSec.toFixed(1)}/s
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1">
                    <div className="font-mono text-[8.5px] uppercase text-slate-500">
                      Range
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-100 tabular-nums">
                      {spec.weapon.projectileRange}u
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Expandable Subsystem Upgrades */}
      {tab === 'UPGRADES' && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-mono text-[10px] text-slate-400 truncate">
              {affordableCount > 0 ? (
                <span className="text-sky-300">
                  {affordableCount} ready to install
                </span>
              ) : (
                'Refined components from Warehouse & Hold'
              )}
            </span>

            <button
              type="button"
              onClick={onOpenRefinery}
              className="px-2.5 py-1 rounded-lg border border-orange-500/45 bg-orange-950/45 hover:bg-orange-900/60 text-orange-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              <Flame className="w-3 h-3" />
              Refinery
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-2">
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
              const isOpen = expandedSlotId === slotId;
              const currentEffect =
                currentTier > 0
                  ? track.tiers[currentTier - 1].effectSummary
                  : 'Stock Spec';

              return (
                <div
                  key={slotId}
                  className={`rounded-xl border overflow-hidden transition-colors ${
                    isMaxed
                      ? 'border-emerald-500/35 bg-ui-card/75'
                      : affordable
                        ? isOpen
                          ? 'border-sky-400/65 bg-ui-card/95'
                          : 'border-sky-400/45 bg-ui-card/90 hover:border-sky-400/70'
                        : isOpen
                          ? 'border-slate-700 bg-ui-card/95'
                          : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleSlot(slotId)}
                    className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: track.accentColor }}
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-slate-100 truncate">
                          {track.name}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[9.5px] uppercase tracking-wider text-slate-300">
                            {isMaxed
                              ? 'Max'
                              : currentTier > 0
                                ? `Mk ${currentTier}`
                                : 'Stock'}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {Array.from({ length: MAX_SHIP_UPGRADE_TIER }).map(
                              (_, idx) => (
                                <span
                                  key={idx}
                                  className="w-2.5 h-1.5 rounded-full"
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

                      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span className="text-slate-400 truncate">
                          {currentEffect}
                        </span>
                        {!isMaxed && affordable ? (
                          <span className="text-sky-300 font-medium shrink-0">
                            Ready · {nextTier.label}
                          </span>
                        ) : nextTier ? (
                          <span className="text-slate-500 shrink-0">
                            Next: {nextTier.label}
                          </span>
                        ) : (
                          <span className="text-emerald-300/90 shrink-0 inline-flex items-center gap-0.5">
                            <Check className="w-3 h-3" />
                            Maxed
                          </span>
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
                        {track.description}
                      </p>

                      {nextTier ? (
                        <>
                          <div className="rounded-lg border border-slate-800/90 bg-ui-inset px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-sky-300 uppercase text-[9.5px] shrink-0">
                              {nextTier.label}
                            </span>
                            <span className="font-mono text-sky-200 font-medium text-right">
                              {nextTier.effectSummary}
                            </span>
                          </div>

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

                          <button
                            type="button"
                            disabled={!isDocked || !affordable}
                            onClick={() =>
                              onInstallUpgrade(selectedShip.id, slotId)
                            }
                            className={`w-full py-2 px-3 rounded-xl border font-mono text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
                              isDocked && affordable
                                ? 'border-sky-400/60 bg-sky-950/70 text-sky-100 hover:bg-sky-900/80 cursor-pointer'
                                : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Install {nextTier.label}
                          </button>
                        </>
                      ) : (
                        <div className="py-2 px-3 rounded-xl border border-emerald-500/35 bg-emerald-950/35 text-emerald-200 font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5">
                          <Check className="w-3.5 h-3.5" />
                          Maximum Tier Installed
                        </div>
                      )}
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
