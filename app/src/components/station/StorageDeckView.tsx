import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Lock,
  Package,
  Unlock,
  Warehouse,
} from 'lucide-react';
import {
  InventoryItemCategory,
  ResourceRarity,
  UniverseState,
} from '../../types/universe';
import {
  formatInventoryCategory,
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
  getShipTotalUnits,
  INVENTORY_FILTER_CATEGORIES,
  isCargoSlotLocked,
} from '../../simulation/inventory';
import {
  formatResourceRarity,
  getResourceRarityTextClass,
} from '../../simulation/resources';
import {
  formatBioSizeClass,
  formatBioTemperament,
  formatBioVariantRarity,
  formatSpecimenDisplayName,
  getBioTemperamentAccent,
  getSpecimenLockKey,
  STASIS_SPECIMEN_POD_ITEM_ID,
} from '../../simulation/xenobiology';
import { getActiveOwnedShip } from '../../simulation/ships';
import { formatTransponderShipName } from '../../simulation/identity';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';

type MobileStoragePane = 'SHIP' | 'WAREHOUSE';

export interface StorageTransferFeedback {
  id: number;
  direction: 'TO_WAREHOUSE' | 'TO_SHIP' | 'HOLD_FULL';
  headline: string;
  detail: string;
}

export interface StorageDeckViewProps {
  state: UniverseState;
  lastTransferFeedback?: StorageTransferFeedback | null;
  onTransferShipToWarehouse: (
    slotIndex: number,
    quantity: number | 'ALL',
    expectedItemId?: string,
  ) => void;
  onOffloadAllToWarehouse: () => void;
  onToggleLockItem?: (itemId: string) => void;
  onTransferWarehouseToShip: (
    itemId: string,
    quantity: number | 'ALL',
  ) => void;
  onTransferStoredSpecimenToShip?: (specimenId: string) => void;
}

const RARITY_SORT_RANK: Record<ResourceRarity, number> = {
  EXOTIC: 4,
  RARE: 3,
  UNCOMMON: 2,
  COMMON: 1,
};

export const StorageDeckView: React.FC<StorageDeckViewProps> = ({
  state,
  lastTransferFeedback = null,
  onTransferShipToWarehouse,
  onOffloadAllToWarehouse,
  onToggleLockItem,
  onTransferWarehouseToShip,
  onTransferStoredSpecimenToShip,
}) => {
  const [mobilePane, setMobilePane] = useState<MobileStoragePane>('SHIP');
  const [badgeFlash, setBadgeFlash] = useState<MobileStoragePane | null>(null);
  const [warehouseCategory, setWarehouseCategory] = useState<
    InventoryItemCategory | 'ALL'
  >('ALL');

  const isDocked = state.ship.isDocked;
  const lockedSet = new Set(state.lockedInventoryItemIds ?? []);
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const maxSlots = getShipCargoCapacity(activeShip, state);
  const usedSlots = activeShip.cargo.length;
  const totalShipUnits = getShipTotalUnits(activeShip);
  const storedSpecimens = useMemo(
    () => state.storedSpecimens ?? [],
    [state.storedSpecimens],
  );
  const showStoredSpecimens =
    storedSpecimens.length > 0 &&
    (warehouseCategory === 'ALL' || warehouseCategory === 'XENOBIOLOGY');

  useEffect(() => {
    if (!lastTransferFeedback) return;
    const target: MobileStoragePane =
      lastTransferFeedback.direction === 'TO_WAREHOUSE' ? 'WAREHOUSE' : 'SHIP';
    setBadgeFlash(target);
    const t = window.setTimeout(() => setBadgeFlash(null), 650);
    return () => window.clearTimeout(t);
  }, [lastTransferFeedback]);

  const warehouseEntries = useMemo(() => {
    const entries: Array<{
      itemId: string;
      quantity: number;
      name: string;
      shortCode: string;
      category: InventoryItemCategory;
      rarity: ResourceRarity;
      accentColor: string;
    }> = [];

    for (const [itemId, qty] of Object.entries(state.outpostWarehouse)) {
      if (qty <= 0) continue;
      const def = getInventoryItemDef(itemId);
      if (!def) continue;
      entries.push({
        itemId,
        quantity: qty,
        name: def.name,
        shortCode: def.shortCode,
        category: def.category,
        rarity: def.rarity,
        accentColor: def.accentColor,
      });
    }

    entries.sort((a, b) => {
      const catDiff =
        (a.category === 'REFINED_MATERIAL' ? 1 : 0) -
        (b.category === 'REFINED_MATERIAL' ? 1 : 0);
      if (catDiff !== 0) return -catDiff;
      const rDiff = RARITY_SORT_RANK[b.rarity] - RARITY_SORT_RANK[a.rarity];
      if (rDiff !== 0) return rDiff;
      return a.name.localeCompare(b.name);
    });

    return entries;
  }, [state.outpostWarehouse]);

  const filteredWarehouse = useMemo(() => {
    if (warehouseCategory === 'ALL') return warehouseEntries;
    return warehouseEntries.filter((e) => e.category === warehouseCategory);
  }, [warehouseEntries, warehouseCategory]);

  const totalWarehouseUnits = useMemo(
    () =>
      warehouseEntries.reduce((sum, e) => sum + e.quantity, 0) +
      storedSpecimens.length,
    [warehouseEntries, storedSpecimens.length],
  );

  const hasUnlockedShipCargo = activeShip.cargo.some(
    (s) => !isCargoSlotLocked(s, lockedSet),
  );
  const hasFreeShipSlot = usedSlots < maxSlots;

  return (
    <div className="space-y-3.5">
      {/* Transfer Feedback Banner */}
      {lastTransferFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
            lastTransferFeedback.direction === 'HOLD_FULL'
              ? 'border-rose-500/50 bg-rose-950/45 text-rose-100'
              : lastTransferFeedback.direction === 'TO_WAREHOUSE'
                ? 'border-emerald-500/45 bg-emerald-950/40 text-emerald-100'
                : 'border-sky-500/45 bg-sky-950/40 text-sky-100'
          }`}
        >
          <div className="min-w-0">
            <div className="font-mono text-xs font-semibold truncate">
              {lastTransferFeedback.headline}
            </div>
            <div className="text-[11px] opacity-80 truncate">
              {lastTransferFeedback.detail}
            </div>
          </div>
          {lastTransferFeedback.direction === 'TO_WAREHOUSE' ? (
            <ArrowRight className="w-4 h-4 shrink-0 text-emerald-300" />
          ) : (
            <ArrowLeft className="w-4 h-4 shrink-0 text-sky-300" />
          )}
        </div>
      )}

      {!isDocked && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 px-3.5 py-2.5 flex items-center gap-2 font-mono text-xs text-amber-200">
          <Lock className="w-4 h-4 shrink-0" />
          Dock inside the Outpost Docking Ring to transfer cargo between ship
          and warehouse.
        </div>
      )}

      {/* Mobile Pane Switcher */}
      <div className="grid grid-cols-2 gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('SHIP')}
          className={`py-2 px-3 rounded-xl border font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            mobilePane === 'SHIP'
              ? 'border-sky-400/60 bg-sky-950/60 text-sky-100'
              : 'border-slate-800 bg-ui-card/75 text-slate-400'
          } ${badgeFlash === 'SHIP' ? 'ring-2 ring-sky-400' : ''}`}
        >
          <Package className="w-3.5 h-3.5" />
          Ship ({usedSlots}/{maxSlots})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('WAREHOUSE')}
          className={`py-2 px-3 rounded-xl border font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            mobilePane === 'WAREHOUSE'
              ? 'border-teal-400/60 bg-teal-950/60 text-teal-100'
              : 'border-slate-800 bg-ui-card/75 text-slate-400'
          } ${badgeFlash === 'WAREHOUSE' ? 'ring-2 ring-emerald-400' : ''}`}
        >
          <Warehouse className="w-3.5 h-3.5" />
          Vault ({totalWarehouseUnits.toLocaleString('en-US')})
        </button>
      </div>

      {/* Dual-Pane Transfer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Pane: Active Ship Cargo Hold */}
        <section
          className={`rounded-2xl border border-slate-800/90 bg-ui-card/85 p-4 space-y-3 ${
            mobilePane !== 'SHIP' ? 'hidden lg:block' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-sky-300">
                Active Ship Cargo Hold
              </div>
              <div className="font-display text-sm font-semibold text-slate-100 mt-0.5">
                {formatTransponderShipName(
                  state.playerIdentity,
                  activeShip.customName,
                )}{' '}
                <span className="font-mono text-xs font-normal text-slate-400 tabular-nums">
                  · {usedSlots}/{maxSlots} bays ({totalShipUnits} u)
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={!isDocked || !hasUnlockedShipCargo}
              onClick={onOffloadAllToWarehouse}
              className={`px-3 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                isDocked && hasUnlockedShipCargo
                  ? 'border-emerald-400/55 bg-emerald-950/60 text-emerald-100 hover:bg-emerald-900/75 cursor-pointer'
                  : 'border-slate-800 bg-ui-inset text-slate-500 cursor-not-allowed'
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Dump Unlocked
            </button>
          </div>

          {activeShip.cargo.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-ui-inset/60 py-10 px-4 text-center">
              <Package className="w-6 h-6 text-slate-600 mx-auto mb-2" />
              <div className="font-mono text-xs text-slate-400">
                Cargo Hold Empty
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Mine asteroids/worlds or contain wildlife into Stasis Pods to
                fill bays.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {activeShip.cargo.map((slot, slotIdx) => {
                const def = getInventoryItemDef(slot.itemId);
                if (!def) return null;
                const specimen = slot.specimen;
                const lockKey = specimen
                  ? getSpecimenLockKey(specimen.specimenId)
                  : slot.itemId;
                const halfQty = Math.max(1, Math.floor(slot.quantity / 2));
                const isLocked = isCargoSlotLocked(slot, lockedSet);
                const displayTitle = specimen
                  ? formatSpecimenDisplayName(specimen)
                  : def.name;
                const accentColor = specimen
                  ? specimen.accentColor
                  : def.accentColor;

                return (
                  <div
                    key={
                      specimen
                        ? specimen.specimenId
                        : `${slot.itemId}-${slotIdx}`
                    }
                    className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isLocked
                        ? 'border-amber-500/40 bg-amber-950/15'
                        : specimen
                          ? 'border-teal-500/35 bg-ui-inset'
                          : 'border-slate-800/90 bg-ui-inset'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {onToggleLockItem && (
                        <button
                          type="button"
                          onClick={() => onToggleLockItem(lockKey)}
                          aria-label={
                            isLocked
                              ? `Unlock ${displayTitle}`
                              : `Lock ${displayTitle}`
                          }
                          title={
                            isLocked
                              ? 'Locked: skipped by Dump Unlocked'
                              : specimen
                                ? 'Lock specimen pod to keep in ship hold'
                                : 'Lock item type to keep in ship hold'
                          }
                          className={`h-7 w-7 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            isLocked
                              ? 'border-amber-400/60 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                              : 'border-slate-800 bg-ui-base/70 text-slate-500 hover:text-slate-200'
                          }`}
                        >
                          {isLocked ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <InventoryCategoryIcon
                        itemId={slot.itemId}
                        category={def.category}
                        color={accentColor}
                        className={
                          slot.itemId === STASIS_SPECIMEN_POD_ITEM_ID ||
                          def.category === 'XENOBIOLOGY'
                            ? 'w-6 h-6 shrink-0'
                            : 'w-4 h-4 shrink-0'
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {displayTitle}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 shrink-0">
                            {specimen
                              ? formatBioSizeClass(specimen.sizeClass)
                              : def.shortCode}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums truncate">
                          {specimen ? (
                            <>
                              <span
                                style={{
                                  color: getBioTemperamentAccent(
                                    specimen.temperament,
                                  ),
                                }}
                              >
                                {formatBioTemperament(specimen.temperament)}
                              </span>{' '}
                              ·{' '}
                              <span style={{ color: specimen.accentColor }}>
                                {specimen.colorMorphLabel}
                              </span>
                            </>
                          ) : (
                            <>
                              {slot.quantity}/{def.maxStackSize} ·{' '}
                              <span
                                className={getResourceRarityTextClass(
                                  def.rarity,
                                )}
                              >
                                {formatResourceRarity(def.rarity)}
                              </span>
                            </>
                          )}
                          {isLocked && (
                            <span className="ml-1.5 text-amber-300">
                              · Locked
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!specimen && (
                        <>
                          <button
                            type="button"
                            disabled={!isDocked}
                            onClick={() =>
                              onTransferShipToWarehouse(slotIdx, 1, slot.itemId)
                            }
                            className="px-2 py-1 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover disabled:opacity-40 font-mono text-[10px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                          >
                            1
                          </button>
                          {slot.quantity >= 10 && (
                            <button
                              type="button"
                              disabled={!isDocked}
                              onClick={() =>
                                onTransferShipToWarehouse(
                                  slotIdx,
                                  10,
                                  slot.itemId,
                                )
                              }
                              className="px-2 py-1 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover disabled:opacity-40 font-mono text-[10px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                            >
                              10
                            </button>
                          )}
                          {slot.quantity > 1 && (
                            <button
                              type="button"
                              disabled={!isDocked}
                              onClick={() =>
                                onTransferShipToWarehouse(
                                  slotIdx,
                                  halfQty,
                                  slot.itemId,
                                )
                              }
                              className="px-2 py-1 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover disabled:opacity-40 font-mono text-[10px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                            >
                              Half
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        disabled={!isDocked}
                        onClick={() =>
                          onTransferShipToWarehouse(slotIdx, 'ALL', slot.itemId)
                        }
                        className="px-2.5 py-1 rounded-md border border-emerald-500/45 bg-emerald-950/55 hover:bg-emerald-900/70 disabled:opacity-40 font-mono text-[10px] text-emerald-200 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Store →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Pane: Outpost Warehouse */}
        <section
          className={`rounded-2xl border border-slate-800/90 bg-ui-card/85 p-4 space-y-3 ${
            mobilePane !== 'WAREHOUSE' ? 'hidden lg:block' : ''
          }`}
        >
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-teal-300">
              Outpost Warehouse Vault · Unlimited
            </div>
            <div className="font-display text-sm font-semibold text-slate-100 mt-0.5 tabular-nums">
              {totalWarehouseUnits.toLocaleString('en-US')} Total Units ·{' '}
              {warehouseEntries.length} Item Types
              {storedSpecimens.length > 0 && (
                <span className="text-teal-300">
                  {' '}
                  · {storedSpecimens.length}{' '}
                  {storedSpecimens.length === 1 ? 'Stasis Pod' : 'Stasis Pods'}
                </span>
              )}
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-1">
            {INVENTORY_FILTER_CATEGORIES.map((cat) => {
              const active = warehouseCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setWarehouseCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider cursor-pointer transition-colors ${
                    active
                      ? 'border-teal-400/55 bg-teal-950/55 text-teal-100'
                      : 'border-slate-800 bg-ui-inset text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {filteredWarehouse.length === 0 && !showStoredSpecimens ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-ui-inset/60 py-10 px-4 text-center">
              <Warehouse className="w-6 h-6 text-slate-600 mx-auto mb-2" />
              <div className="font-mono text-xs text-slate-400">
                {warehouseEntries.length === 0 && storedSpecimens.length === 0
                  ? 'Warehouse Vault Empty'
                  : 'No Items in This Category'}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Offload cargo or Stasis Specimen Pods from your ship, or refine
                raw ores in the Refinery.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
              {showStoredSpecimens && (
                <div className="space-y-2 pb-1">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-teal-300/90 px-0.5">
                    Cryogenic Stasis Specimen Vault ({storedSpecimens.length})
                  </div>
                  {storedSpecimens.map((spec) => {
                    const tempColor = getBioTemperamentAccent(spec.temperament);
                    return (
                      <div
                        key={spec.specimenId}
                        className="rounded-xl border border-teal-500/35 bg-ui-inset px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <InventoryCategoryIcon
                            itemId={STASIS_SPECIMEN_POD_ITEM_ID}
                            category="XENOBIOLOGY"
                            color={spec.accentColor}
                            className="w-6 h-6 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-xs font-medium text-slate-100 truncate">
                                {formatSpecimenDisplayName(spec)}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {formatBioSizeClass(spec.sizeClass)}
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-slate-400 truncate">
                              <span style={{ color: tempColor }}>
                                {formatBioTemperament(spec.temperament)}
                              </span>{' '}
                              ·{' '}
                              <span style={{ color: spec.accentColor }}>
                                {spec.colorMorphLabel} (
                                {formatBioVariantRarity(spec.variantRarity)})
                              </span>{' '}
                              · {spec.capturedSectorName}
                            </div>
                          </div>
                        </div>

                        {onTransferStoredSpecimenToShip && (
                          <button
                            type="button"
                            disabled={!isDocked || !hasFreeShipSlot}
                            onClick={() =>
                              onTransferStoredSpecimenToShip(spec.specimenId)
                            }
                            className="px-2.5 py-1 rounded-md border border-sky-500/45 bg-sky-950/55 hover:bg-sky-900/70 disabled:opacity-40 font-mono text-[10px] text-sky-200 cursor-pointer disabled:cursor-not-allowed shrink-0"
                          >
                            ← Load Pod
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {filteredWarehouse.map((entry) => {
                const freeCap = getShipFreeCapacityForItem(
                  activeShip.cargo,
                  maxSlots,
                  entry.itemId,
                );
                const halfQty = Math.max(1, Math.floor(entry.quantity / 2));

                return (
                  <div
                    key={entry.itemId}
                    className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <InventoryCategoryIcon
                        itemId={entry.itemId}
                        category={entry.category}
                        color={entry.accentColor}
                        className={
                          entry.category === 'XENOBIOLOGY'
                            ? 'w-6 h-6 shrink-0'
                            : 'w-4 h-4 shrink-0'
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {entry.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {entry.shortCode}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {entry.quantity.toLocaleString('en-US')} u ·{' '}
                          {formatInventoryCategory(entry.category)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!isDocked || freeCap <= 0}
                        onClick={() =>
                          onTransferWarehouseToShip(entry.itemId, 1)
                        }
                        className="px-2 py-1 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover disabled:opacity-40 font-mono text-[10px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                      >
                        1
                      </button>
                      {entry.quantity >= 10 && (
                        <button
                          type="button"
                          disabled={!isDocked || freeCap <= 0}
                          onClick={() =>
                            onTransferWarehouseToShip(entry.itemId, 10)
                          }
                          className="px-2 py-1 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover disabled:opacity-40 font-mono text-[10px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                        >
                          10
                        </button>
                      )}
                      {entry.quantity > 1 && (
                        <button
                          type="button"
                          disabled={!isDocked || freeCap <= 0}
                          onClick={() =>
                            onTransferWarehouseToShip(entry.itemId, halfQty)
                          }
                          className="px-2 py-1 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover disabled:opacity-40 font-mono text-[10px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Half
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!isDocked || freeCap <= 0}
                        onClick={() =>
                          onTransferWarehouseToShip(entry.itemId, 'ALL')
                        }
                        className="px-2.5 py-1 rounded-md border border-sky-500/45 bg-sky-950/55 hover:bg-sky-900/70 disabled:opacity-40 font-mono text-[10px] text-sky-200 cursor-pointer disabled:cursor-not-allowed"
                      >
                        ← Load
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
