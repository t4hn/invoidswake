import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  Package,
  Pencil,
  Sparkles,
  Sprout,
  Truck,
  X,
} from 'lucide-react';
import type { PlanetData, UniverseState } from '../types/universe';
import {
  canEstablishColony,
  canUpgradeColony,
  COLONY_FOUNDING_DURATION_SECONDS,
  COLONY_TIER_SPECS,
  countEligibleCropsInWarehouse,
  formatCredits,
  getAvailableStationItemCount,
  getColonyBiomeSpec,
  getColonyCycleYieldPreview,
  getColonyKey,
  getManualColonyDeliveryOffer,
  isColonyEstablishing,
  isHabitablePlanetCategory,
} from '../simulation/engine';
import { getInventoryItemDef } from '../simulation/inventory';
import { getShipSpec } from '../simulation/ships';

export interface ColonyInspectorSectionProps {
  planet: PlanetData;
  sectorQ: number;
  sectorR: number;
  state: UniverseState;
  onEstablishColony?: (
    q: number,
    r: number,
    planetId: string,
    customName?: string,
  ) => void;
  onUpgradeColony?: (colonyKey: string) => void;
  onRenameColony?: (colonyKey: string, newName: string) => void;
  onSetColonySupplySettings?: (
    colonyKey: string,
    settings: { autoSupply?: boolean; allowPremiumCrops?: boolean },
  ) => void;
  onDeliverManualColonySupply?: (colonyKey?: string) => void;
}

function formatDurationShort(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

export const ColonyInspectorSection: React.FC<ColonyInspectorSectionProps> = ({
  planet,
  sectorQ,
  sectorR,
  state,
  onEstablishColony,
  onUpgradeColony,
  onRenameColony,
  onSetColonySupplySettings,
  onDeliverManualColonySupply,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const cKey = getColonyKey(sectorQ, sectorR, planet.id);
  const colony = state.planetaryColonies?.[cKey] ?? null;

  useEffect(() => {
    setEditingName(false);
    setNameDraft(colony?.name ?? '');
  }, [cKey, colony?.name]);

  if (!isHabitablePlanetCategory(planet.category)) return null;

  const biome = getColonyBiomeSpec(planet.category);

  // --- UNCOLONIZED HABITABLE PLANET ---
  if (!colony) {
    const check = canEstablishColony(state, sectorQ, sectorR, planet);
    const quote = check.quote;
    const availCrops = countEligibleCropsInWarehouse(
      state.outpostWarehouse,
      quote.requiredCropTier,
      true,
    );

    const blockHint =
      check.reason === 'HYDROPONICS_REQUIRED'
        ? 'Unlock the Hydroponics Deck on your Home Station first.'
        : check.reason === 'SECTOR_UNCLAIMED'
          ? 'Claim this sector as Frontier Territory to establish a colony.'
          : check.reason === 'PLANET_UNSCANNED'
            ? 'Scan this planet with Sensor Pulse before establishing a colony.'
            : check.reason === 'INSUFFICIENT_CREDITS'
              ? `Requires ${formatCredits(quote.credits)}.`
              : check.reason === 'INSUFFICIENT_MATERIALS'
                ? 'Missing required construction materials in Station Warehouse.'
                : check.reason === 'INSUFFICIENT_CROPS'
                  ? `Grow and store ${quote.cropQuantity}× Tier ${quote.requiredCropTier} crop in Station Warehouse.`
                  : null;

    return (
      <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-300">
            <Sprout className="w-3.5 h-3.5 shrink-0" />
            Habitable World · Colonizable
          </div>
          <span
            className="px-1.5 py-0.5 rounded font-mono text-[9.5px] border"
            style={{
              color: biome.accentColor,
              borderColor: `${biome.accentColor}55`,
              backgroundColor: `${biome.accentColor}15`,
            }}
          >
            {biome.label}
          </span>
        </div>

        <p className="text-[11px] text-slate-300 leading-snug">
          {biome.summary} Includes a free Tier I supply shuttle that ferries
          Hydroponics crops from your station.
        </p>

        <div className="grid grid-cols-2 gap-1 text-[10px] font-mono">
          <div
            className={`px-1.5 py-1 rounded border ${
              state.credits >= quote.credits
                ? 'border-emerald-500/30 bg-slate-900/70 text-slate-200'
                : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
            }`}
          >
            {formatCredits(quote.credits)}
          </div>
          <div
            className={`px-1.5 py-1 rounded border ${
              availCrops >= quote.cropQuantity
                ? 'border-emerald-500/30 bg-slate-900/70 text-slate-200'
                : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
            }`}
          >
            Tier {quote.requiredCropTier} Crop ({availCrops}/{quote.cropQuantity})
          </div>
          {quote.materials.map((m) => {
            const have = getAvailableStationItemCount(state, m.itemId);
            const def = getInventoryItemDef(m.itemId);
            return (
              <div
                key={m.itemId}
                className={`px-1.5 py-1 rounded border truncate ${
                  have >= m.quantity
                    ? 'border-emerald-500/30 bg-slate-900/70 text-slate-200'
                    : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
                }`}
              >
                {def?.name ?? m.itemId} ({have}/{m.quantity})
              </div>
            );
          })}
        </div>

        {blockHint && (
          <div className="text-[10.5px] text-amber-300/90 leading-snug">
            {blockHint}
          </div>
        )}

        {onEstablishColony && (
          <button
            type="button"
            disabled={!check.ok}
            onClick={() => onEstablishColony(sectorQ, sectorR, planet.id)}
            className={`w-full py-1.5 px-2.5 rounded-lg border font-mono text-[10.5px] font-semibold tracking-wide flex items-center justify-center gap-1.5 transition-colors ${
              check.ok
                ? 'border-emerald-400/75 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-900/80 cursor-pointer'
                : 'border-slate-800 bg-slate-900/50 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Sprout className="w-3.5 h-3.5 shrink-0" />
            ESTABLISH TIER I COLONY
          </button>
        )}
      </div>
    );
  }

  // --- EXISTING COLONY ---
  const isEstablishing = isColonyEstablishing(colony);
  if (isEstablishing) {
    const rem = Math.max(0, colony.foundingRemainingSeconds ?? 0);
    const total = Math.max(
      1,
      colony.foundingTotalSeconds ?? COLONY_FOUNDING_DURATION_SECONDS,
    );
    const pct = Math.max(0, Math.min(100, ((total - rem) / total) * 100));

    return (
      <div className="rounded-lg border border-cyan-400/45 bg-cyan-950/25 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sprout className="w-3.5 h-3.5 text-cyan-300 shrink-0 animate-pulse" />
            <span className="font-mono text-[11.5px] font-semibold text-cyan-100 truncate">
              {colony.name}
            </span>
          </div>
          <span className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold border border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shrink-0 tabular-nums">
            FOUNDING · {formatDurationShort(rem)}
          </span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden border border-slate-800">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${pct.toFixed(1)}%` }}
          />
        </div>

        <div className="text-[10.5px] text-slate-300 leading-snug">
          Deploying Tier I Landing Hub ({biome.label}). Supply shuttle{' '}
          <span className="font-mono text-cyan-200">{colony.shuttleCallsign}</span>{' '}
          and passive yields will activate once founding completes.
        </div>
      </div>
    );
  }

  const tierSpec = COLONY_TIER_SPECS[colony.tier];
  const yieldPreview = getColonyCycleYieldPreview(colony);
  const returnDef = getInventoryItemDef(yieldPreview.returnResourceId);
  const bonusDef = yieldPreview.tier3BonusResourceId
    ? getInventoryItemDef(yieldPreview.tier3BonusResourceId)
    : null;
  const shuttleSpec = getShipSpec(colony.shuttleHullType);
  const activeShuttle = (state.colonyShuttles ?? []).find(
    (s) => s.colonyKey === cKey,
  );
  const availWarehouseCrops = countEligibleCropsInWarehouse(
    state.outpostWarehouse,
    tierSpec.requiredCropTier,
    colony.allowPremiumCrops,
  );
  const manualOffer = getManualColonyDeliveryOffer(state);
  const canDeliverManuallyHere =
    manualOffer !== null && manualOffer.colonyKey === cKey;
  const upgradeCheck = canUpgradeColony(state, cKey);

  const shuttleStatusLabel = activeShuttle
    ? activeShuttle.phase === 'TO_PLANET'
      ? 'In Transit → Planet'
      : activeShuttle.phase === 'AT_PLANET'
        ? 'Unloading at Colony'
        : 'Returning to Station'
    : !colony.autoSupply
      ? 'Auto-Supply Paused'
      : availWarehouseCrops > 0
        ? 'Standby at Station'
        : `Docked · No Tier ${tierSpec.requiredCropTier}+ Crops`;

  return (
    <div className="rounded-lg border border-emerald-400/45 bg-emerald-950/25 p-2.5 space-y-2.5">
      {/* Header & Name */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {editingName && onRenameColony ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={nameDraft}
                maxLength={28}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onRenameColony(cKey, nameDraft);
                    setEditingName(false);
                  } else if (e.key === 'Escape') {
                    setEditingName(false);
                  }
                }}
                className="w-full px-1.5 py-0.5 rounded bg-slate-950 border border-emerald-400/60 font-mono text-[11px] text-emerald-100 focus:outline-none"
                autoFocus
              />
              <button
                type="button"
                onClick={() => {
                  onRenameColony(cKey, nameDraft);
                  setEditingName(false);
                }}
                className="p-1 rounded bg-emerald-900/70 text-emerald-200 hover:bg-emerald-800 cursor-pointer"
                title="Save colony name"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                className="p-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                title="Cancel"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span className="font-mono text-[11.5px] font-semibold text-emerald-100 truncate">
                {colony.name}
              </span>
              {onRenameColony && (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(colony.name);
                    setEditingName(true);
                  }}
                  className="p-0.5 text-slate-400 hover:text-emerald-200 cursor-pointer"
                  title="Rename colony"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
          <div className="font-mono text-[9.5px] text-slate-400 mt-0.5">
            TIER {colony.tier} · {tierSpec.title.toUpperCase()} · {biome.shortLabel.toUpperCase()}
          </div>
        </div>

        <span
          className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold border shrink-0 ${
            yieldPreview.isThriving
              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
              : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
          }`}
        >
          {yieldPreview.isThriving
            ? `THRIVING · ${formatDurationShort(colony.thrivingRemainingSeconds)}`
            : 'SUBSISTENCE'}
        </span>
      </div>

      {/* Yield & Shuttle Readout */}
      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
        <div className="rounded border border-slate-800 bg-slate-950/65 px-2 py-1">
          <div className="text-[9px] text-slate-500 uppercase">Cycle Yield</div>
          <div className="text-emerald-200">
            +{formatCredits(yieldPreview.creditsPerCycle)} / {yieldPreview.cycleDurationSeconds}s
          </div>
          <div className="text-slate-300 truncate">
            +{yieldPreview.returnQuantity}× {returnDef?.name ?? yieldPreview.returnResourceId}
          </div>
          {bonusDef && (
            <div className="text-amber-300 truncate flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5 shrink-0" />
              +1× {bonusDef.name}
            </div>
          )}
        </div>

        <div className="rounded border border-slate-800 bg-slate-950/65 px-2 py-1">
          <div className="text-[9px] text-slate-500 uppercase flex items-center gap-1">
            <Truck className="w-2.5 h-2.5 text-cyan-300" />
            Supply Shuttle
          </div>
          <div className="text-cyan-200 truncate">{colony.shuttleCallsign}</div>
          <div className="text-[9px] text-slate-400 truncate">
            {shuttleSpec.modelName}
          </div>
          <div
            className={`text-[9px] truncate mt-0.5 ${
              activeShuttle
                ? 'text-emerald-300'
                : availWarehouseCrops === 0 && colony.autoSupply
                  ? 'text-amber-300'
                  : 'text-slate-400'
            }`}
          >
            {shuttleStatusLabel}
          </div>
        </div>
      </div>

      {/* Supply Toggles */}
      {onSetColonySupplySettings && (
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
          <button
            type="button"
            onClick={() =>
              onSetColonySupplySettings(cKey, { autoSupply: !colony.autoSupply })
            }
            className={`flex-1 py-1 px-2 rounded border transition-colors cursor-pointer ${
              colony.autoSupply
                ? 'border-emerald-500/55 bg-emerald-950/60 text-emerald-200'
                : 'border-slate-700 bg-slate-900/70 text-slate-400'
            }`}
          >
            AUTO-SUPPLY: {colony.autoSupply ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() =>
              onSetColonySupplySettings(cKey, {
                allowPremiumCrops: !colony.allowPremiumCrops,
              })
            }
            title="Allow shuttle to use Rare/Golden crops if Standard crops run out"
            className={`flex-1 py-1 px-2 rounded border transition-colors cursor-pointer ${
              colony.allowPremiumCrops
                ? 'border-amber-400/60 bg-amber-950/50 text-amber-200'
                : 'border-slate-700 bg-slate-900/70 text-slate-400'
            }`}
          >
            RARE/GOLD: {colony.allowPremiumCrops ? 'ON' : 'SAFE'}
          </button>
        </div>
      )}

      {/* Manual Ship Delivery */}
      {canDeliverManuallyHere && onDeliverManualColonySupply && manualOffer && (
        <button
          type="button"
          onClick={() => onDeliverManualColonySupply(cKey)}
          className="w-full py-1.5 px-2.5 rounded-lg border border-emerald-400/80 bg-emerald-900/65 hover:bg-emerald-800/75 font-mono text-[10.5px] font-semibold text-emerald-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Package className="w-3.5 h-3.5 shrink-0" />
          DELIVER {manualOffer.cropName.toUpperCase()} (+{manualOffer.bonusCredits} CR)
        </button>
      )}

      {/* Upgrade Action */}
      {colony.tier < 3 && upgradeCheck.quote && onUpgradeColony && (
        <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
          <div className="flex flex-wrap gap-1 font-mono text-[9.5px] text-slate-300">
            <span className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-800">
              {formatCredits(upgradeCheck.quote.credits)}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-800">
              {upgradeCheck.quote.cropQuantity}× Tier {upgradeCheck.quote.requiredCropTier} Crop
            </span>
            {upgradeCheck.quote.materials.map((m) => {
              const def = getInventoryItemDef(m.itemId);
              return (
                <span
                  key={m.itemId}
                  className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-800"
                >
                  {m.quantity}× {def?.shortCode ?? m.itemId}
                </span>
              );
            })}
          </div>
          <button
            type="button"
            disabled={!upgradeCheck.ok}
            onClick={() => onUpgradeColony(cKey)}
            className={`w-full py-1.5 px-2.5 rounded-lg border font-mono text-[10.5px] font-semibold tracking-wide flex items-center justify-center gap-1.5 transition-colors ${
              upgradeCheck.ok
                ? 'border-cyan-400/75 bg-cyan-950/65 text-cyan-100 hover:bg-cyan-900/75 cursor-pointer'
                : 'border-slate-800 bg-slate-900/50 text-slate-500 cursor-not-allowed'
            }`}
          >
            <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
            UPGRADE TO TIER {upgradeCheck.quote.targetTier} (
            {COLONY_TIER_SPECS[upgradeCheck.quote.targetTier].title.toUpperCase()})
          </button>
        </div>
      )}
    </div>
  );
};
