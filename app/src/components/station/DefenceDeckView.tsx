import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Coins,
  Crosshair,
  Lock,
  Shield,
  Wrench,
} from 'lucide-react';
import type { DefencePlatform, UniverseState } from '../../types/universe';
import {
  canBuildDefencePlatform,
  canCommissionSystemVessel,
  canUpgradeDefencePlatform,
  DEFENCE_PLATFORM_TIERS,
  formatCredits,
  formatRefineryDuration,
  getAvailableStationItemCount,
  getDefencePlatformsInSector,
  getDefencePlatformSlotCount,
  getMaxPlayerPatrolVesselsPerSector,
  getPlayerSystemVesselsInSector,
  getStationDeckLevel,
  isDefencePlatformOperational,
  isDefencePlatformUpgrading,
  MAX_DEFENCE_PLATFORM_SLOTS,
  SYSTEM_VESSEL_CATALOG,
} from '../../simulation/engine';
import { getInventoryItemDef } from '../../simulation/inventory';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';

export interface DefenceDeckViewProps {
  state: UniverseState;
  onBuildDefencePlatform: (slotIndex: number) => void;
  onUpgradeDefencePlatform: (platformId: string) => void;
  onRepairDefencePlatform?: (platformId: string) => void;
  onRepairStation?: () => void;
  onCommissionPatrol: () => void;
}

type DefenceTab = 'PLATFORMS' | 'PATROLS';

export const DefenceDeckView: React.FC<DefenceDeckViewProps> = ({
  state,
  onBuildDefencePlatform,
  onUpgradeDefencePlatform,
  onCommissionPatrol,
}) => {
  const [tab, setTab] = useState<DefenceTab>('PLATFORMS');
  const [expandedSlotIndex, setExpandedSlotIndex] = useState<number | null>(
    null,
  );
  const [patrolBuildOpen, setPatrolBuildOpen] = useState(false);

  const defenceLvl = getStationDeckLevel(state, 'DEFENCE');
  const slotCount = getDefencePlatformSlotCount(state);
  const sectorPlatforms = getDefencePlatformsInSector(
    state.defencePlatforms,
    state.currentGridX,
    state.currentGridY,
  );
  const patrolCap = getMaxPlayerPatrolVesselsPerSector(state);
  const sectorPatrols = getPlayerSystemVesselsInSector(
    state.playerSystemVessels,
    state.currentGridX,
    state.currentGridY,
  ).filter((v) => v.role === 'PATROL');
  const patrolBp = SYSTEM_VESSEL_CATALOG.PATROL;
  const patrolCheck = canCommissionSystemVessel(
    state,
    'PATROL',
    state.currentGridX,
    state.currentGridY,
  );

  const activePlatformJobs = sectorPlatforms.filter(
    (p) => !isDefencePlatformOperational(p) || isDefencePlatformUpgrading(p),
  ).length;
  const buildingPatrolCount = sectorPatrols.filter(
    (v) => v.activity === 'BUILDING' && (v.buildRemainingSeconds ?? 0) > 0,
  ).length;

  const toggleSlot = (slotIndex: number) => {
    setExpandedSlotIndex((prev) => (prev === slotIndex ? null : slotIndex));
  };

  const renderCostChips = (
    credits: number,
    materials: ReadonlyArray<{ itemId: string; quantity: number }>,
  ) => {
    const hasCredits = state.credits >= credits;
    return (
      <div className="flex flex-wrap gap-1.5">
        <span
          className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1 ${
            hasCredits
              ? 'border-amber-500/40 bg-amber-950/35 text-amber-200'
              : 'border-rose-500/40 bg-rose-950/35 text-rose-200'
          }`}
        >
          <Coins className="w-3 h-3 shrink-0" />
          {formatCredits(credits)}
        </span>
        {materials.map((cost) => {
          const itemId = cost.itemId as Parameters<
            typeof getAvailableStationItemCount
          >[1];
          const have = getAvailableStationItemCount(state, itemId);
          const ok = have >= cost.quantity;
          const def = getInventoryItemDef(
            cost.itemId as Parameters<typeof getInventoryItemDef>[0],
          );
          return (
            <span
              key={cost.itemId}
              className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5 ${
                ok
                  ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-100'
                  : 'border-rose-500/35 bg-rose-950/30 text-rose-200'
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
              <span className={ok ? 'text-emerald-300' : 'text-rose-300'}>
                {have}/{cost.quantity}
              </span>
            </span>
          );
        })}
      </div>
    );
  };

  const slotIndices = Array.from(
    { length: MAX_DEFENCE_PLATFORM_SLOTS },
    (_, i) => i,
  );

  const readyBuildOrUpgradeCount = slotIndices.filter((slotIndex) => {
    if (slotIndex >= slotCount) return false;
    const platform = sectorPlatforms.find((p) => p.slotIndex === slotIndex);
    if (!platform) {
      return canBuildDefencePlatform(
        state,
        state.currentGridX,
        state.currentGridY,
        slotIndex,
      ).allowed;
    }
    if (
      isDefencePlatformOperational(platform) &&
      !isDefencePlatformUpgrading(platform) &&
      platform.level < 3
    ) {
      return canUpgradeDefencePlatform(state, platform.id).allowed;
    }
    return false;
  }).length;

  return (
    <div className="space-y-3.5">
      {/* Compact Defence Summary Strip */}
      <section className="rounded-xl border border-rose-500/30 bg-ui-card/85 px-3 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg border border-rose-500/40 bg-rose-500/15 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-rose-300" />
          </div>
          <div className="min-w-0">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-rose-200 font-semibold truncate">
              Defence Mk {defenceLvl} · ({state.currentGridX},{' '}
              {state.currentGridY})
            </div>
            <div className="font-mono text-[10px] text-slate-400 tabular-nums">
              {slotCount} platform berth{slotCount === 1 ? '' : 's'} ·{' '}
              {patrolCap} patrol berth{patrolCap === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider shrink-0">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              activePlatformJobs > 0 || buildingPatrolCount > 0
                ? 'bg-amber-400 animate-pulse'
                : 'bg-emerald-400'
            }`}
          />
          <span
            className={
              activePlatformJobs > 0 || buildingPatrolCount > 0
                ? 'text-amber-200'
                : 'text-emerald-300'
            }
          >
            {activePlatformJobs > 0 || buildingPatrolCount > 0
              ? 'Active Ops'
              : 'Grid Nominal'}
          </span>
        </span>
      </section>

      {/* Segmented Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Defence Deck sections"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-slate-800/90 bg-ui-inset"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'PLATFORMS'}
          onClick={() => setTab('PLATFORMS')}
          className={`py-2 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'PLATFORMS'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Platforms</span>
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
              activePlatformJobs > 0
                ? 'bg-amber-500/20 text-amber-300 animate-pulse'
                : readyBuildOrUpgradeCount > 0
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            {sectorPlatforms.length}/{slotCount}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'PATROLS'}
          onClick={() => setTab('PATROLS')}
          className={`py-2 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'PATROLS'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Patrols</span>
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] tabular-nums ${
              buildingPatrolCount > 0
                ? 'bg-amber-500/20 text-amber-300 animate-pulse'
                : patrolCheck.allowed
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            {sectorPatrols.length}/{patrolCap}
          </span>
        </button>
      </div>

      {/* Tab 1: Orbital Defence Platform Slots */}
      {tab === 'PLATFORMS' && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-rose-300 flex items-center gap-1.5">
              <Crosshair className="w-3 h-3" />
              Orbital Slots
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {readyBuildOrUpgradeCount > 0 ? (
                <span className="text-sky-300">
                  {readyBuildOrUpgradeCount} ready
                </span>
              ) : (
                'Scales with Defence Mk'
              )}
            </span>
          </div>

          <div className="space-y-2">
            {slotIndices.map((slotIndex) => {
              const isUnlocked = slotIndex < slotCount;
              const platform: DefencePlatform | undefined = sectorPlatforms.find(
                (p) => p.slotIndex === slotIndex,
              );
              const isOpen = expandedSlotIndex === slotIndex;

              if (!isUnlocked) {
                return (
                  <div
                    key={slotIndex}
                    className="rounded-xl border border-slate-800/80 bg-ui-header/55 px-3 py-2.5 flex items-center justify-between gap-2 opacity-75"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg border border-slate-800 bg-ui-base flex items-center justify-center shrink-0">
                        <Lock className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-slate-400">
                          Slot {slotIndex + 1} · Locked
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 truncate">
                          Requires Defence Deck Mk {slotIndex + 1}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              if (!platform) {
                const tier1 = DEFENCE_PLATFORM_TIERS[1];
                const buildCheck = canBuildDefencePlatform(
                  state,
                  state.currentGridX,
                  state.currentGridY,
                  slotIndex,
                );
                return (
                  <div
                    key={slotIndex}
                    className={`rounded-xl border overflow-hidden transition-colors ${
                      buildCheck.allowed
                        ? isOpen
                          ? 'border-sky-400/65 bg-ui-card/95'
                          : 'border-sky-500/45 bg-ui-card/90 hover:border-sky-400/70'
                        : isOpen
                          ? 'border-slate-700 bg-ui-card/95'
                          : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleSlot(slotIndex)}
                      className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg border border-slate-700/80 bg-ui-inset flex items-center justify-center shrink-0">
                        <Crosshair className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            Slot {slotIndex + 1} · Empty Berth
                          </span>
                          {buildCheck.allowed ? (
                            <span className="font-mono text-[10px] text-sky-300 font-medium shrink-0">
                              Ready
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-slate-500 inline-flex items-center gap-1 tabular-nums shrink-0">
                              <Clock className="w-3 h-3" />
                              {formatRefineryDuration(
                                tier1.buildDurationSeconds,
                              )}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                          {tier1.name} ({tier1.label}) · {tier1.weaponDamage}{' '}
                          dmg · {tier1.engageRange}m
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
                        <div className="font-mono text-[10px] text-slate-400">
                          {tier1.salvoBarrels}×{tier1.weaponDamage} dmg ·{' '}
                          {tier1.engageRange}m range ·{' '}
                          {formatRefineryDuration(tier1.buildDurationSeconds)}{' '}
                          build time
                        </div>
                        {renderCostChips(tier1.credits, tier1.materials)}
                        {!buildCheck.allowed && buildCheck.reason && (
                          <div className="font-mono text-[10px] text-amber-300/90">
                            {buildCheck.reason}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!buildCheck.allowed}
                          onClick={() => onBuildDefencePlatform(slotIndex)}
                          className={`w-full py-2 px-3 rounded-xl border font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                            buildCheck.allowed
                              ? 'border-sky-400/60 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30 cursor-pointer'
                              : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          Build {tier1.label} · {formatCredits(tier1.credits)}
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const currentSpec = DEFENCE_PLATFORM_TIERS[platform.level];
              const isBuilding = !isDefencePlatformOperational(platform);
              const isUpgrading = isDefencePlatformUpgrading(platform);
              const hullPct = Math.round(
                (Math.min(platform.maxHull, Math.max(0, platform.hull)) /
                  Math.max(1, platform.maxHull)) *
                  100,
              );
              const shieldPct = Math.round(
                (Math.min(platform.maxShield, Math.max(0, platform.shield)) /
                  Math.max(1, platform.maxShield)) *
                  100,
              );
              const buildPct = isBuilding
                ? Math.min(
                    100,
                    Math.max(
                      0,
                      ((platform.buildTotalSeconds -
                        platform.buildRemainingSeconds) /
                        Math.max(1, platform.buildTotalSeconds)) *
                        100,
                    ),
                  )
                : 100;
              const upgradePct =
                isUpgrading && platform.upgradeTotalSeconds
                  ? Math.min(
                      100,
                      Math.max(
                        0,
                        ((platform.upgradeTotalSeconds -
                          (platform.upgradeRemainingSeconds ?? 0)) /
                          Math.max(1, platform.upgradeTotalSeconds)) *
                          100,
                      ),
                    )
                  : 0;

              const upgradeCheck =
                platform.level < 3
                  ? canUpgradeDefencePlatform(state, platform.id)
                  : null;
              const nextTierSpec = upgradeCheck?.targetLevel
                ? DEFENCE_PLATFORM_TIERS[upgradeCheck.targetLevel]
                : null;
              const canUpgrade = Boolean(
                !isBuilding &&
                  !isUpgrading &&
                  nextTierSpec &&
                  upgradeCheck?.allowed,
              );

              return (
                <div
                  key={platform.id}
                  className={`rounded-xl border overflow-hidden transition-colors ${
                    isBuilding || isUpgrading
                      ? 'border-amber-400/50 bg-ui-card/95'
                      : canUpgrade
                        ? 'border-amber-500/45 bg-ui-card/90 hover:border-amber-400/70'
                        : isOpen
                          ? 'border-slate-700 bg-ui-card/95'
                          : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleSlot(slotIndex)}
                    className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                  >
                    <div
                      className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: `${currentSpec.accentColor}45`,
                        backgroundColor: `${currentSpec.accentColor}15`,
                      }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: currentSpec.accentColor }}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {platform.name}
                          </span>
                          <span className="px-1.5 py-[1px] rounded border border-slate-700 bg-ui-inset font-mono text-[9px] uppercase text-slate-300 shrink-0">
                            {currentSpec.label}
                          </span>
                        </div>

                        {isBuilding ? (
                          <span className="font-mono text-[10px] text-sky-300 tabular-nums shrink-0">
                            {formatRefineryDuration(
                              Math.ceil(platform.buildRemainingSeconds),
                            )}
                          </span>
                        ) : isUpgrading && platform.upgradeTargetLevel ? (
                          <span className="font-mono text-[10px] text-amber-200 tabular-nums shrink-0">
                            → L{platform.upgradeTargetLevel} ·{' '}
                            {formatRefineryDuration(
                              Math.ceil(platform.upgradeRemainingSeconds ?? 0),
                            )}
                          </span>
                        ) : canUpgrade ? (
                          <span className="font-mono text-[10px] text-amber-300 font-medium shrink-0">
                            Upgrade
                          </span>
                        ) : !nextTierSpec ? (
                          <span className="font-mono text-[10px] text-emerald-300 inline-flex items-center gap-0.5 shrink-0">
                            <Check className="w-3 h-3" />
                            Max
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            Slot {slotIndex + 1}
                          </span>
                        )}
                      </div>

                      {isBuilding ? (
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${buildPct}%`,
                              backgroundColor: currentSpec.accentColor,
                            }}
                          />
                        </div>
                      ) : isUpgrading ? (
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-400 transition-all duration-300"
                            style={{ width: `${upgradePct}%` }}
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
                          <span className="text-emerald-300/90">
                            H {hullPct}%
                          </span>
                          <span className="text-sky-300/90">
                            S {shieldPct}%
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="truncate">
                            {currentSpec.salvoBarrels}×
                            {currentSpec.weaponDamage} dmg ·{' '}
                            {currentSpec.engageRange}m
                          </span>
                        </div>
                      )}
                    </div>

                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-slate-300' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="px-3.5 pb-3 pt-2.5 border-t border-slate-800/75 space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums text-center">
                        <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1.5">
                          <div className="text-[9px] uppercase text-slate-500">
                            Hull
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-200 mt-0.5">
                            {Math.round(platform.hull)}/{platform.maxHull}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1.5">
                          <div className="text-[9px] uppercase text-slate-500">
                            Shield
                          </div>
                          <div className="text-[11px] font-semibold text-sky-200 mt-0.5">
                            {Math.round(platform.shield)}/{platform.maxShield}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-800/80 bg-ui-inset px-2 py-1.5">
                          <div className="text-[9px] uppercase text-slate-500">
                            Salvo
                          </div>
                          <div className="text-[11px] font-semibold text-slate-100 mt-0.5">
                            {currentSpec.salvoBarrels}×
                            {currentSpec.weaponDamage}
                          </div>
                        </div>
                      </div>

                      {!isBuilding &&
                      !isUpgrading &&
                      nextTierSpec &&
                      upgradeCheck ? (
                        <div className="space-y-2 pt-0.5">
                          <div className="font-mono text-[10px] text-slate-400">
                            Next: <span className="text-slate-200">{nextTierSpec.name}</span>{' '}
                            ({nextTierSpec.salvoBarrels}×
                            {nextTierSpec.weaponDamage} dmg ·{' '}
                            {nextTierSpec.engageRange}m ·{' '}
                            {formatRefineryDuration(
                              nextTierSpec.buildDurationSeconds,
                            )}
                            )
                          </div>
                          {renderCostChips(
                            nextTierSpec.credits,
                            nextTierSpec.materials,
                          )}
                          {!upgradeCheck.allowed && upgradeCheck.reason && (
                            <div className="font-mono text-[10px] text-amber-300/90">
                              {upgradeCheck.reason}
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={!upgradeCheck.allowed}
                            onClick={() => onUpgradeDefencePlatform(platform.id)}
                            className={`w-full py-2 px-3 rounded-xl border font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
                              upgradeCheck.allowed
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 cursor-pointer'
                                : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            Upgrade {nextTierSpec.label} ·{' '}
                            {formatCredits(nextTierSpec.credits)}
                          </button>
                        </div>
                      ) : !nextTierSpec ? (
                        <div className="py-1.5 px-3 rounded-lg border border-emerald-500/35 bg-emerald-950/30 font-mono text-[10.5px] text-emerald-200 uppercase tracking-wider flex items-center justify-center gap-1.5">
                          <Check className="w-3.5 h-3.5" />
                          Maximum Tier (LVL 3)
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tab 2: Autonomous Patrol Wing */}
      {tab === 'PATROLS' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300">
              Active Patrol Wing ({sectorPatrols.length}/{patrolCap})
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              Sector interceptors
            </span>
          </div>

          {sectorPatrols.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-ui-band/50 px-4 py-4 text-center text-xs text-slate-400">
              No patrol vessels stationed in this sector.
            </div>
          ) : (
            <div className="space-y-2">
              {sectorPatrols.map((v) => {
                const isBuilding =
                  v.activity === 'BUILDING' &&
                  (v.buildRemainingSeconds ?? 0) > 0;
                const totalSec = Math.max(
                  1,
                  v.buildTotalSeconds ?? patrolBp.buildDurationSeconds,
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
                    className="px-3 py-2.5 rounded-xl border border-slate-800 bg-ui-card/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${isBuilding ? 'animate-pulse' : ''}`}
                          style={{ backgroundColor: v.accentColor }}
                        />
                        <div className="min-w-0">
                          <div
                            className="font-mono text-xs font-semibold truncate"
                            style={{ color: v.accentColor }}
                          >
                            {v.name}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {isBuilding
                              ? `Building · ${formatRefineryDuration(Math.ceil(remSec))} left`
                              : v.activity}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[9.5px] uppercase px-1.5 py-[1px] rounded border border-slate-700 bg-ui-inset text-slate-300 shrink-0">
                        Patrol
                      </span>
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

          {/* Expandable Commission Patrol Card */}
          <div
            className={`rounded-xl border overflow-hidden transition-colors ${
              patrolCheck.allowed
                ? 'border-emerald-500/45 bg-ui-card/90'
                : 'border-slate-800/90 bg-ui-card/75'
            }`}
          >
            <button
              type="button"
              aria-expanded={patrolBuildOpen}
              onClick={() => setPatrolBuildOpen((v) => !v)}
              className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg border border-emerald-500/35 bg-emerald-950/40 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-emerald-200 truncate">
                    Commission {patrolBp.name}
                  </span>
                  {patrolCheck.allowed ? (
                    <span className="font-mono text-[10px] text-emerald-300 font-medium shrink-0">
                      Ready
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-slate-500 inline-flex items-center gap-1 tabular-nums shrink-0">
                      <Clock className="w-3 h-3" />
                      {formatRefineryDuration(patrolBp.buildDurationSeconds)}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                  {formatCredits(patrolBp.creditsCost)} ·{' '}
                  {formatRefineryDuration(patrolBp.buildDurationSeconds)} build
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                  patrolBuildOpen ? 'rotate-180 text-slate-300' : ''
                }`}
              />
            </button>

            {patrolBuildOpen && (
              <div className="px-3.5 pb-3 pt-2.5 border-t border-slate-800/75 space-y-2.5">
                <p className="text-xs text-slate-400 leading-relaxed">
                  {patrolBp.description}
                </p>
                {renderCostChips(patrolBp.creditsCost, patrolBp.materials)}
                {!patrolCheck.allowed && patrolCheck.reason && (
                  <div className="font-mono text-[10px] text-amber-300/90">
                    {patrolCheck.reason === 'CAP_REACHED'
                      ? 'Sector patrol cap reached — upgrade Defence Deck to unlock more.'
                      : patrolCheck.reason === 'DEFENCE_DECK_REQUIRED'
                        ? 'Build Defence Deck Mk I first.'
                        : patrolCheck.reason === 'INSUFFICIENT_CREDITS'
                          ? 'Insufficient Credits.'
                          : 'Insufficient materials in Cargo Hold & Warehouse.'}
                  </div>
                )}
                <button
                  type="button"
                  disabled={!patrolCheck.allowed}
                  onClick={onCommissionPatrol}
                  className={`w-full py-2 px-3 rounded-xl border font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                    patrolCheck.allowed
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 cursor-pointer'
                      : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Commission · {formatCredits(patrolBp.creditsCost)}
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
