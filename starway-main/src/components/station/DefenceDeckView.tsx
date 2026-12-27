import React from 'react';
import { Crosshair, Lock, Shield, Wrench } from 'lucide-react';
import type { DefencePlatform, UniverseState } from '../../types/universe';
import {
  canBuildDefencePlatform,
  canCommissionSystemVessel,
  canRepairDefencePlatform,
  canRepairStationVitals,
  canUpgradeDefencePlatform,
  DEFENCE_PLATFORM_TIERS,
  formatRefineryDuration,
  getAvailableStationItemCount,
  getDefencePlatformsInSector,
  getDefencePlatformSlotCount,
  getMaxPlayerPatrolVesselsPerSector,
  getOrCreateStationVitals,
  getPlayerSystemVesselsInSector,
  getStationDeckLevel,
  isDefencePlatformDisabled,
  isDefencePlatformOperational,
  isDefencePlatformUpgrading,
  MAX_DEFENCE_PLATFORM_SLOTS,
  SYSTEM_VESSEL_CATALOG,
} from '../../simulation/engine';
import { getInventoryItemDef } from '../../simulation/inventory';

export interface DefenceDeckViewProps {
  state: UniverseState;
  onBuildDefencePlatform: (slotIndex: number) => void;
  onUpgradeDefencePlatform: (platformId: string) => void;
  onRepairDefencePlatform?: (platformId: string) => void;
  onRepairStation?: () => void;
  onCommissionPatrol: () => void;
}

export const DefenceDeckView: React.FC<DefenceDeckViewProps> = ({
  state,
  onBuildDefencePlatform,
  onUpgradeDefencePlatform,
  onRepairDefencePlatform,
  onRepairStation,
  onCommissionPatrol,
}) => {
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

  const renderMaterialChips = (
    materials: ReadonlyArray<{ itemId: string; quantity: number }>,
  ) => (
    <div className="flex flex-wrap gap-1.5">
      {materials.map((cost) => {
        const have = getAvailableStationItemCount(
          state,
          cost.itemId as Parameters<typeof getAvailableStationItemCount>[1],
        );
        const ok = have >= cost.quantity;
        const label =
          getInventoryItemDef(
            cost.itemId as Parameters<typeof getInventoryItemDef>[0],
          )?.name ?? cost.itemId;
        return (
          <span
            key={cost.itemId}
            className={`px-2 py-0.5 rounded-md border font-mono text-[10px] ${
              ok
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            {label} {have}/{cost.quantity}
          </span>
        );
      })}
    </div>
  );

  const slotIndices = Array.from(
    { length: MAX_DEFENCE_PLATFORM_SLOTS },
    (_, i) => i,
  );

  return (
    <div className="space-y-5">
      {/* Header summary */}
      <section className="rounded-xl border border-rose-500/30 bg-ui-card/85 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg border border-rose-500/40 bg-rose-500/15 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-rose-300" />
          </div>
          <div className="min-w-0">
            <div className="font-mono text-xs uppercase tracking-[0.12em] text-rose-200">
              Defence Deck Mk {defenceLvl} · Sector ({state.currentGridX},{' '}
              {state.currentGridY})
            </div>
            <div className="text-[11px] text-slate-400">
              Orbital platforms defend this outpost separately from station
              decks. Each claimed sector gets {slotCount} slot
              {slotCount === 1 ? '' : 's'} and {patrolCap} patrol berth
              {patrolCap === 1 ? '' : 's'}.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900/70 text-sky-200">
            Platforms {sectorPlatforms.length}/{slotCount}
          </span>
          <span className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900/70 text-emerald-200">
            Patrols {sectorPatrols.length}/{patrolCap}
          </span>
        </div>
      </section>

      {/* Station / Outpost Hull & Shield Integrity */}
      {(() => {
        const stationVitals = getOrCreateStationVitals(
          state,
          state.currentGridX,
          state.currentGridY,
        );
        const repairCheck = canRepairStationVitals(
          state,
          state.currentGridX,
          state.currentGridY,
        );
        const hullPct = Math.max(
          0,
          Math.min(100, (stationVitals.hull / Math.max(1, stationVitals.maxHull)) * 100),
        );
        const shieldPct = Math.max(
          0,
          Math.min(
            100,
            (stationVitals.shield / Math.max(1, stationVitals.maxShield)) * 100,
          ),
        );
        const isDamaged =
          stationVitals.hull < stationVitals.maxHull ||
          stationVitals.shield < stationVitals.maxShield;
        return (
          <section
            className={`rounded-xl border p-3.5 space-y-2.5 ${
              stationVitals.isCritical
                ? 'border-rose-500/70 bg-rose-950/35'
                : isDamaged
                  ? 'border-amber-500/45 bg-ui-card/90'
                  : 'border-slate-800/90 bg-ui-card/75'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="font-mono text-xs font-semibold flex items-center gap-2">
                  <span
                    className={
                      stationVitals.isCritical
                        ? 'text-rose-300'
                        : isDamaged
                          ? 'text-amber-200'
                          : 'text-emerald-300'
                    }
                  >
                    Station Integrity
                    {stationVitals.isCritical ? ' · CRITICAL LOCKDOWN' : ''}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  Hull {Math.round(stationVitals.hull)}/{stationVitals.maxHull} ·
                  Shield {Math.round(stationVitals.shield)}/
                  {stationVitals.maxShield}
                  {stationVitals.isCritical
                    ? ' — Production & builds paused until repaired'
                    : stationVitals.shieldRegenCooldown > 0
                      ? ` · Regen delay ${Math.ceil(stationVitals.shieldRegenCooldown)}s`
                      : ''}
                </div>
              </div>
              {isDamaged && repairCheck.cost && (
                <button
                  type="button"
                  disabled={!repairCheck.allowed}
                  onClick={() => onRepairStation?.()}
                  className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-colors shrink-0 ${
                    repairCheck.allowed
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 cursor-pointer'
                      : 'border-slate-700 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Repair Station · {repairCheck.cost.credits.toLocaleString()} CR
                </button>
              )}
            </div>
            <div className="space-y-1">
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${shieldPct}%` }}
                />
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    stationVitals.isCritical
                      ? 'bg-rose-500'
                      : hullPct < 45
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${hullPct}%` }}
                />
              </div>
            </div>
            {isDamaged && repairCheck.cost && (
              <div className="space-y-1">
                {renderMaterialChips(repairCheck.cost.materials)}
                {!repairCheck.allowed && repairCheck.reason && (
                  <div className="font-mono text-[10px] text-amber-300/90">
                    {repairCheck.reason}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Orbital Defence Platform Slots */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-rose-300 flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5" />
            Orbital Defence Platform Slots
          </span>
          <span className="font-mono text-[10px] text-slate-500">
            Scales with Defence Deck Mk (1–3)
          </span>
        </div>

        <div className="space-y-2.5">
          {slotIndices.map((slotIndex) => {
            const isUnlocked = slotIndex < slotCount;
            const platform: DefencePlatform | undefined = sectorPlatforms.find(
              (p) => p.slotIndex === slotIndex,
            );

            if (!isUnlocked) {
              return (
                <div
                  key={slotIndex}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/45 px-3.5 py-3 flex items-center justify-between gap-3 opacity-75"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-slate-400">
                        Slot {slotIndex + 1} · Locked
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Upgrade Defence Deck to Mk {slotIndex + 1} to unlock
                        this orbital platform slot.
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
                  className="rounded-xl border border-slate-700/80 bg-ui-card/85 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-slate-100">
                        Slot {slotIndex + 1} · Empty Platform Berth
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Build {tier1.name} ({tier1.label}) — {tier1.weaponDamage}{' '}
                        dmg · {tier1.engageRange}m range ·{' '}
                        {formatRefineryDuration(tier1.buildDurationSeconds)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!buildCheck.allowed}
                      onClick={() => onBuildDefencePlatform(slotIndex)}
                      className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-colors shrink-0 ${
                        buildCheck.allowed
                          ? 'border-sky-400/60 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30 cursor-pointer'
                          : 'border-slate-700 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      Build LVL 1 · {tier1.credits.toLocaleString()} CR
                    </button>
                  </div>
                  {renderMaterialChips(tier1.materials)}
                  {!buildCheck.allowed && buildCheck.reason && (
                    <div className="font-mono text-[10px] text-amber-300/90">
                      {buildCheck.reason}
                    </div>
                  )}
                </div>
              );
            }

            const currentSpec = DEFENCE_PLATFORM_TIERS[platform.level];
            const isBuilding = !isDefencePlatformOperational(platform);
            const isUpgrading = isDefencePlatformUpgrading(platform);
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

            const isDisabled = isDefencePlatformDisabled(platform);
            const isDamaged =
              !isBuilding &&
              (platform.hull < platform.maxHull ||
                platform.shield < platform.maxShield);
            const repairCheck = isDamaged
              ? canRepairDefencePlatform(state, platform.id)
              : null;
            const regenDelay = Math.ceil(platform.shieldRegenCooldown ?? 0);

            const upgradeCheck =
              platform.level < 3
                ? canUpgradeDefencePlatform(state, platform.id)
                : null;
            const nextTierSpec =
              upgradeCheck?.targetLevel
                ? DEFENCE_PLATFORM_TIERS[upgradeCheck.targetLevel]
                : null;

            return (
              <div
                key={platform.id}
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  isDisabled
                    ? 'border-rose-500/60 bg-rose-950/25'
                    : 'border-slate-700/90 bg-ui-card/90'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: isDisabled
                            ? '#F43F5E'
                            : currentSpec.accentColor,
                        }}
                      />
                      <span
                        className="font-mono text-xs font-semibold"
                        style={{
                          color: isDisabled
                            ? '#FDA4AF'
                            : currentSpec.accentColor,
                        }}
                      >
                        Slot {slotIndex + 1} · {platform.name} (
                        {currentSpec.label})
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {currentSpec.name}
                      </span>
                      {isDisabled && (
                        <span className="font-mono text-[9px] px-1.5 py-0.5 rounded border border-rose-500/50 bg-rose-500/15 text-rose-200">
                          DISABLED
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      Hull {Math.round(platform.hull)}/{platform.maxHull} ·
                      Shield {Math.round(platform.shield)}/{platform.maxShield}{' '}
                      · {currentSpec.salvoBarrels}x{currentSpec.weaponDamage}{' '}
                      dmg · {currentSpec.engageRange}m range
                      {isDamaged && !isDisabled && regenDelay > 0
                        ? ` · Regen delay ${regenDelay}s`
                        : isDamaged && !isDisabled
                          ? ' · Slow regen active'
                          : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {isDamaged && repairCheck?.cost && (
                      <button
                        type="button"
                        disabled={!repairCheck.allowed}
                        onClick={() => onRepairDefencePlatform?.(platform.id)}
                        className={`px-2.5 py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-colors shrink-0 ${
                          repairCheck.allowed
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 cursor-pointer'
                            : 'border-slate-700 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {isDisabled ? 'Rebuild' : 'Repair'} ·{' '}
                        {repairCheck.cost.credits.toLocaleString()} CR
                      </button>
                    )}
                    {isBuilding ? (
                      <span className="font-mono text-[10px] px-2 py-1 rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-200">
                        Building ·{' '}
                        {formatRefineryDuration(
                          Math.ceil(platform.buildRemainingSeconds),
                        )}
                      </span>
                    ) : isUpgrading && platform.upgradeTargetLevel ? (
                      <span className="font-mono text-[10px] px-2 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-200">
                        Upgrading to LVL {platform.upgradeTargetLevel} ·{' '}
                        {formatRefineryDuration(
                          Math.ceil(platform.upgradeRemainingSeconds ?? 0),
                        )}
                      </span>
                    ) : nextTierSpec && upgradeCheck ? (
                      <button
                        type="button"
                        disabled={!upgradeCheck.allowed}
                        onClick={() => onUpgradeDefencePlatform(platform.id)}
                        className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-colors shrink-0 flex items-center gap-1.5 ${
                          upgradeCheck.allowed
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 cursor-pointer'
                            : 'border-slate-700 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Wrench className="w-3 h-3" />
                        Upgrade {nextTierSpec.label} ·{' '}
                        {nextTierSpec.credits.toLocaleString()} CR
                      </button>
                    ) : (
                      <span className="font-mono text-[10px] px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-200">
                        MAX LVL 3
                      </span>
                    )}
                  </div>
                </div>

                {isDamaged && repairCheck?.cost && (
                  <div className="space-y-1.5">
                    <div className="space-y-1">
                      <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-sky-400 transition-all duration-300"
                          style={{
                            width: `${Math.max(0, Math.min(100, (platform.shield / Math.max(1, platform.maxShield)) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isDisabled ? 'bg-rose-500' : 'bg-emerald-400'
                          }`}
                          style={{
                            width: `${Math.max(0, Math.min(100, (platform.hull / Math.max(1, platform.maxHull)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    {renderMaterialChips(repairCheck.cost.materials)}
                  </div>
                )}

                {isBuilding && (
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${buildPct}%`,
                        backgroundColor: currentSpec.accentColor,
                      }}
                    />
                  </div>
                )}

                {isUpgrading && nextTierSpec && (
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${upgradePct}%` }}
                    />
                  </div>
                )}

                {!isBuilding && !isUpgrading && nextTierSpec && upgradeCheck && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                    <div className="font-mono text-[10px] text-slate-400">
                      Next tier: {nextTierSpec.name} —{' '}
                      {nextTierSpec.salvoBarrels}x{nextTierSpec.weaponDamage}{' '}
                      dmg · {nextTierSpec.engageRange}m range ·{' '}
                      {formatRefineryDuration(nextTierSpec.buildDurationSeconds)}
                    </div>
                    {renderMaterialChips(nextTierSpec.materials)}
                    {!upgradeCheck.allowed && upgradeCheck.reason && (
                      <div className="font-mono text-[10px] text-amber-300/90">
                        {upgradeCheck.reason}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Autonomous Patrol Wing (moved from Shipyard) */}
      <section className="space-y-2.5 pt-2 border-t border-slate-800/80">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300">
            Autonomous Patrol Wing ({sectorPatrols.length}/{patrolCap})
          </span>
          <span className="font-mono text-[10px] text-slate-500">
            Moved from Shipyard · Matches Defence Deck Mk
          </span>
        </div>

        {sectorPatrols.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                  className="px-3 py-2 rounded-xl border border-slate-800 bg-ui-card/75 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className="font-mono text-xs font-semibold truncate"
                        style={{ color: v.accentColor }}
                      >
                        {v.name} · PATROL
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {isBuilding
                          ? `Building · ${formatRefineryDuration(Math.ceil(remSec))} left`
                          : v.activity}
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

        <div className="rounded-xl border border-slate-700/80 bg-ui-card/85 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-emerald-300">
                {patrolBp.name}
              </div>
              <div className="text-[11px] text-slate-400">
                {patrolBp.description} ·{' '}
                {formatRefineryDuration(patrolBp.buildDurationSeconds)}
              </div>
            </div>
            <button
              type="button"
              disabled={!patrolCheck.allowed}
              onClick={onCommissionPatrol}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-colors shrink-0 ${
                patrolCheck.allowed
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 cursor-pointer'
                  : 'border-slate-700 bg-slate-900/60 text-slate-500 cursor-not-allowed'
              }`}
            >
              Commission · {patrolBp.creditsCost.toLocaleString()} CR
            </button>
          </div>
          {renderMaterialChips(patrolBp.materials)}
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
        </div>
      </section>
    </div>
  );
};
