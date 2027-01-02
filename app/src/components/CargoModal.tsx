import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Flame,
  Fuel,
  Lock,
  Orbit,
  Package,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Warehouse,
  X,
} from 'lucide-react';
import { UniverseState } from '../types/universe';
import {
  CRUISE_FUEL_CELL_GAIN,
  estimateCruiseHexRange,
  getCargoItemCount,
  LOW_CRUISE_FUEL_RATIO,
  RAW_HELIUM_FUEL_GAIN,
  RAW_HYDROGEN_FUEL_GAIN,
  RefuelItemId,
} from '../simulation/fuel';
import {
  formatInventoryCategory,
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipTotalUnits,
  isCargoSlotLocked,
} from '../simulation/inventory';
import { getActiveOwnedShip, getEffectiveShipSpec } from '../simulation/ships';
import { formatTransponderShipName } from '../simulation/identity';
import {
  formatResourceRarity,
  getResourceRarityTextClass,
} from '../simulation/resources';
import {
  formatBioSizeClass,
  formatBioTemperament,
  formatBioVariantRarity,
  formatSpecimenDisplayName,
  getBioTemperamentAccent,
  getSpecimenLockKey,
  PHEROMONE_LURE_ITEM_ID,
  STASIS_SPECIMEN_POD_ITEM_ID,
} from '../simulation/xenobiology';

export interface CargoModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onJettisonSlot: (slotIndex: number) => void;
  onToggleLockItem?: (itemId: string) => void;
  onOffloadAllUnlocked?: () => void;
  onOpenStationStorage?: () => void;
  onDeployVoidgateKit?: (customName?: string) => void;
  onRefuelFromCargo?: (itemId: RefuelItemId) => void;
  onActivatePheromoneLure?: () => void;
}

import { InventoryCategoryIcon } from './shared/InventoryCategoryIcon';

export { InventoryCategoryIcon };

type CargoFilter =
  | 'ALL'
  | 'LOCKED'
  | 'SPECIMENS'
  | 'RAW'
  | 'REFINED'
  | 'CROP'
  | 'SALVAGE';

export const CargoModal: React.FC<CargoModalProps> = ({
  isOpen,
  state,
  onClose,
  onJettisonSlot,
  onToggleLockItem,
  onOffloadAllUnlocked,
  onOpenStationStorage,
  onDeployVoidgateKit,
  onRefuelFromCargo,
  onActivatePheromoneLure,
}) => {
  const [confirmingSlotIndex, setConfirmingSlotIndex] = useState<number | null>(
    null,
  );
  const [deployingSlotIndex, setDeployingSlotIndex] = useState<number | null>(
    null,
  );
  const [deployGateName, setDeployGateName] = useState<string>('');
  const [expandedSlotIndex, setExpandedSlotIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<CargoFilter>('ALL');

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const activeSpec = getEffectiveShipSpec(activeShip);
  const maxSlots = getShipCargoCapacity(activeShip, state);
  const usedSlots = activeShip.cargo.length;
  const totalUnits = getShipTotalUnits(activeShip);
  const fillPct = maxSlots > 0 ? Math.round((usedSlots / maxSlots) * 100) : 0;
  const lockedSet = useMemo(
    () => new Set(state.lockedInventoryItemIds ?? []),
    [state.lockedInventoryItemIds],
  );
  const unlockedUnits = useMemo(
    () =>
      activeShip.cargo.reduce(
        (sum, s) => (isCargoSlotLocked(s, lockedSet) ? sum : sum + s.quantity),
        0,
      ),
    [activeShip.cargo, lockedSet],
  );
  const maxFuel = activeSpec.maxCruiseFuel;
  const currentFuel = Math.max(
    0,
    Math.min(maxFuel, state.ship.cruiseFuel ?? activeShip.cruiseFuel ?? maxFuel),
  );
  const fuelRatio = maxFuel > 0 ? currentFuel / maxFuel : 0;
  const fuelPct = Math.round(fuelRatio * 100);
  const tankFull = currentFuel >= maxFuel - 0.05;
  const isFuelEmpty = currentFuel <= 0.05;
  const isFuelLow = !isFuelEmpty && fuelRatio <= LOW_CRUISE_FUEL_RATIO;
  const fuelCellsInCargo = getCargoItemCount(activeShip.cargo, 'cruise_fuel_cell');
  const heliumInCargo = getCargoItemCount(activeShip.cargo, 'helium');
  const hydrogenInCargo = getCargoItemCount(activeShip.cargo, 'hydrogen');

  useEffect(() => {
    if (!isOpen) {
      setConfirmingSlotIndex(null);
      setExpandedSlotIndex(null);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmingSlotIndex !== null) {
          setConfirmingSlotIndex(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, confirmingSlotIndex, onClose]);

  useEffect(() => {
    setConfirmingSlotIndex(null);
    setExpandedSlotIndex(null);
  }, [activeShip.id, usedSlots]);

  if (!isOpen) return null;

  const emptySlotCount = Math.max(0, maxSlots - usedSlots);
  const q = searchQuery.trim().toLowerCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS Cargo Hold"
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
        <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-amber-500/40 bg-[#22190A] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                  Cargo Hold
                </h2>
                <div className="font-mono text-[11px] text-slate-400 truncate tabular-nums">
                  {formatTransponderShipName(
                    state.playerIdentity,
                    activeShip.customName,
                  )}{' '}
                  · {activeSpec.modelName} · {activeSpec.roleLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {state.ship.isDocked && onOffloadAllUnlocked && (
                <button
                  type="button"
                  disabled={unlockedUnits <= 0}
                  onClick={onOffloadAllUnlocked}
                  className={`h-9 px-3 rounded-lg border font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    unlockedUnits > 0
                      ? 'border-sky-400/55 bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 cursor-pointer'
                      : 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Dump Unlocked</span>
                  <span className="sm:hidden">Dump</span>
                  {unlockedUnits > 0 && (
                    <span className="font-mono text-[10px] opacity-85">
                      ({unlockedUnits})
                    </span>
                  )}
                </button>
              )}
              {state.ship.isDocked && onOpenStationStorage && (
                <button
                  type="button"
                  onClick={onOpenStationStorage}
                  className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/35 hover:bg-emerald-900/45 text-emerald-200 font-display text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Warehouse className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Station Storage</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Cargo Hold"
                className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
          </div>
        </div>
      </div>

      {/* Capacity Overview Bar */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800/80 bg-ui-band/85 shrink-0">
        <div className="w-full max-w-4xl mx-auto space-y-2.5">
          <div className="flex items-baseline justify-between gap-3 font-mono tabular-nums">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-sm sm:text-base font-medium text-slate-50 whitespace-nowrap">
                {usedSlots} / {maxSlots} Slots Used
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-xs text-slate-400 truncate">
                {totalUnits.toLocaleString('en-US')}{' '}
                {totalUnits === 1 ? 'unit' : 'units'} aboard
              </span>
            </div>
            <span
              className={`text-xs whitespace-nowrap shrink-0 ${
                usedSlots >= maxSlots
                  ? 'text-amber-300'
                  : usedSlots > 0
                    ? 'text-emerald-300'
                    : 'text-slate-400'
              }`}
            >
              {usedSlots >= maxSlots
                ? 'Hold Full'
                : `${emptySlotCount} ${emptySlotCount === 1 ? 'bay' : 'bays'} free`}
            </span>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                usedSlots >= maxSlots
                  ? 'bg-amber-400'
                  : 'bg-gradient-to-r from-sky-400 to-emerald-400'
              }`}
              style={{ width: `${fillPct}%` }}
            />
          </div>

          {/* Cruise Fuel Tank Readout & Quick Refuel */}
          <div className="pt-2.5 border-t border-slate-800/75 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
              <div className="flex items-center gap-2 min-w-0">
                <Fuel
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isFuelEmpty
                      ? 'text-rose-400'
                      : isFuelLow
                        ? 'text-amber-300'
                        : 'text-cyan-300'
                  }`}
                />
                <span className="text-xs font-medium text-slate-200 whitespace-nowrap">
                  Cruise Fuel: {Math.round(currentFuel)} / {maxFuel} u
                </span>
                <span className="text-[11px] text-slate-400 whitespace-nowrap">
                  (~{estimateCruiseHexRange(currentFuel).toFixed(1)} hex)
                </span>
              </div>

              {onRefuelFromCargo && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {fuelCellsInCargo > 0 && (
                    <button
                      type="button"
                      disabled={tankFull}
                      onClick={() => onRefuelFromCargo('cruise_fuel_cell')}
                      className={`h-7 px-2.5 rounded-lg border font-mono text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                        tankFull
                          ? 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                          : 'border-cyan-400/65 bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-100 cursor-pointer'
                      }`}
                    >
                      <Fuel className="w-3 h-3 shrink-0" />
                      Use Fuel Cell (+{CRUISE_FUEL_CELL_GAIN}u)
                    </button>
                  )}
                  {heliumInCargo > 0 && (
                    <button
                      type="button"
                      disabled={tankFull}
                      onClick={() => onRefuelFromCargo('helium')}
                      className={`h-7 px-2.5 rounded-lg border font-mono text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                        tankFull
                          ? 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                          : 'border-yellow-400/60 bg-yellow-500/15 hover:bg-yellow-500/30 text-yellow-100 cursor-pointer'
                      }`}
                    >
                      <Flame className="w-3 h-3 shrink-0" />
                      Burn He (+{RAW_HELIUM_FUEL_GAIN}u)
                    </button>
                  )}
                  {hydrogenInCargo > 0 && (
                    <button
                      type="button"
                      disabled={tankFull}
                      onClick={() => onRefuelFromCargo('hydrogen')}
                      className={`h-7 px-2.5 rounded-lg border font-mono text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                        tankFull
                          ? 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                          : 'border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/30 text-amber-100 cursor-pointer'
                      }`}
                    >
                      <Flame className="w-3 h-3 shrink-0" />
                      Burn H2 (+{RAW_HYDROGEN_FUEL_GAIN}u)
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isFuelEmpty
                    ? 'bg-rose-500'
                    : isFuelLow
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-sky-400 to-cyan-300'
                }`}
                style={{ width: `${fuelPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Cargo Bay Grid / List */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-4 pb-[max(2rem,env(safe-area-inset-bottom,32px))]">
        <div className="w-full max-w-4xl mx-auto space-y-4">
          {usedSlots === 0 && (
            <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-4 space-y-1.5">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Cargo Hold Empty
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                This vessel has {maxSlots} dedicated onboard cargo{' '}
                {maxSlots === 1 ? 'slot' : 'slots'}. Extracted ores, cryogenic
                ices, volatile gases, exotic matter, and xenobiology specimens
                will be stowed here until offloaded at your Home Outpost
                Warehouse.
              </p>
              {state.ship.isDocked && onOpenStationStorage && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onOpenStationStorage}
                    className="h-9 px-3.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#050A14] font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Warehouse className="w-3.5 h-3.5 shrink-0" />
                    Open Station Storage
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Occupied Slots */}
          {usedSlots > 0 && (
            <div className="space-y-2.5">
              {/* Search & Category Filter Bar */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter cargo by name or code..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-800/90 bg-ui-card/90 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'LOCKED', label: 'Locked' },
                      { id: 'SPECIMENS', label: 'Specimens' },
                      { id: 'RAW', label: 'Raw' },
                      { id: 'REFINED', label: 'Refined' },
                      { id: 'CROP', label: 'Crops' },
                      { id: 'SALVAGE', label: 'Salvage' },
                    ] as const
                  ).map((chip) => {
                    const active = categoryFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setCategoryFilter(chip.id)}
                        className={`h-7 px-2.5 rounded-md border font-mono text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                            : 'border-slate-800/90 bg-ui-base/70 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>OCCUPIED CARGO BAYS</span>
                <span className="tabular-nums">
                  {usedSlots} of {maxSlots}
                </span>
              </div>

              {state.activePheromoneLure && (
                <div className="rounded-xl border border-fuchsia-400/45 bg-fuchsia-950/35 px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11px] text-fuchsia-100">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-fuchsia-300 animate-pulse shrink-0" />
                    Pheromone Stasis Lure Active ·{' '}
                    {state.activePheromoneLure.rareMorphMultiplier.toFixed(1)}×
                    Rare Morph Odds
                  </span>
                  <span className="tabular-nums text-fuchsia-200 font-semibold shrink-0">
                    {Math.ceil(state.activePheromoneLure.remainingSeconds)}s
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                {activeShip.cargo.map((slot, index) => {
                  const def = getInventoryItemDef(slot.itemId);
                  if (!def) return null;
                  const specimen = slot.specimen;
                  const lockKey = specimen
                    ? getSpecimenLockKey(specimen.specimenId)
                    : slot.itemId;
                  const isLocked = isCargoSlotLocked(slot, lockedSet);
                  const displayTitle = specimen
                    ? formatSpecimenDisplayName(specimen)
                    : def.name;
                  const accentColor = specimen
                    ? specimen.accentColor
                    : def.accentColor;

                  if (q) {
                    const haystack = [
                      def.name,
                      def.shortCode,
                      specimen?.nickname ?? '',
                      specimen?.speciesName ?? '',
                      specimen?.colorMorphLabel ?? '',
                      specimen?.capturedSectorName ?? '',
                      specimen ? formatBioSizeClass(specimen.sizeClass) : '',
                      specimen
                        ? formatBioTemperament(specimen.temperament)
                        : '',
                    ]
                      .join(' ')
                      .toLowerCase();
                    if (!haystack.includes(q)) return null;
                  }
                  if (categoryFilter === 'LOCKED' && !isLocked) return null;
                  if (
                    categoryFilter === 'SPECIMENS' &&
                    slot.itemId !== STASIS_SPECIMEN_POD_ITEM_ID &&
                    def.category !== 'XENOBIOLOGY'
                  ) {
                    return null;
                  }
                  if (
                    categoryFilter === 'RAW' &&
                    !['ORE', 'ICE', 'GAS', 'EXOTIC'].includes(def.category)
                  ) {
                    return null;
                  }
                  if (
                    categoryFilter === 'REFINED' &&
                    def.category !== 'REFINED_MATERIAL'
                  ) {
                    return null;
                  }
                  if (
                    categoryFilter === 'CROP' &&
                    def.category !== 'HYDROPONICS'
                  ) {
                    return null;
                  }
                  if (
                    categoryFilter === 'SALVAGE' &&
                    def.category !== 'SALVAGE'
                  ) {
                    return null;
                  }

                  const isExpanded = expandedSlotIndex === index;
                  const isConfirming = confirmingSlotIndex === index;
                  const stackPct = Math.min(
                    100,
                    Math.round((slot.quantity / Math.max(1, def.maxStackSize)) * 100),
                  );
                  const temperamentAccent = specimen
                    ? getBioTemperamentAccent(specimen.temperament)
                    : null;

                  return (
                    <div
                      key={specimen ? specimen.specimenId : `${slot.itemId}-${index}`}
                      className={`rounded-xl border transition-colors ${
                        isLocked
                          ? 'border-amber-500/40 bg-amber-950/15'
                          : specimen
                            ? 'border-teal-500/35 bg-ui-card/90'
                            : 'border-slate-800/90 bg-ui-card/90'
                      }`}
                    >
                      {/* Compact Row Header */}
                      <div className="flex items-center gap-2.5 p-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSlotIndex(isExpanded ? null : index)
                          }
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div
                            className="w-9 h-9 rounded-lg border border-slate-800 bg-ui-base flex items-center justify-center shrink-0 overflow-hidden"
                            style={{
                              boxShadow: `inset 0 0 12px ${accentColor}2A`,
                              borderColor: specimen
                                ? `${accentColor}55`
                                : undefined,
                            }}
                          >
                            <InventoryCategoryIcon
                              itemId={slot.itemId}
                              category={def.category}
                              color={accentColor}
                              className={
                                slot.itemId === STASIS_SPECIMEN_POD_ITEM_ID ||
                                def.category === 'XENOBIOLOGY'
                                  ? 'w-7 h-7'
                                  : 'w-4 h-4'
                              }
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-display text-xs sm:text-sm font-semibold text-slate-50 truncate">
                                {displayTitle}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                {specimen
                                  ? formatBioSizeClass(specimen.sizeClass)
                                  : def.shortCode}
                              </span>
                            </div>
                            <div className="font-mono text-[10.5px] text-slate-400 tabular-nums truncate">
                              Bay {String(index + 1).padStart(2, '0')} ·{' '}
                              {specimen ? (
                                <>
                                  <span style={{ color: temperamentAccent ?? undefined }}>
                                    {formatBioTemperament(specimen.temperament)}
                                  </span>{' '}
                                  ·{' '}
                                  <span style={{ color: specimen.accentColor }}>
                                    {specimen.colorMorphLabel}
                                  </span>
                                </>
                              ) : (
                                <span className="text-slate-200 font-medium">
                                  {slot.quantity}/{def.maxStackSize}
                                </span>
                              )}
                              {isLocked && (
                                <span className="ml-1.5 text-amber-300">
                                  · Locked
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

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
                                ? 'Locked: skipped by Dump Unlocked & Jettison'
                                : specimen
                                  ? 'Lock specimen pod to keep in cargo'
                                  : 'Lock item type to keep in cargo'
                            }
                            className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isLocked
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                                : 'border-slate-800 bg-ui-base/70 text-slate-500 hover:text-slate-200 hover:border-slate-700'
                            }`}
                          >
                            {isLocked ? (
                              <Lock className="w-3.5 h-3.5" />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSlotIndex(isExpanded ? null : index)
                          }
                          aria-label="Toggle bay details"
                          className="h-8 w-7 rounded-lg text-slate-400 hover:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-150 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      </div>

                      {/* Expanded Bay Details & Actions */}
                      {isExpanded && (
                        <div className="px-3 pb-3 pt-1 border-t border-slate-800/70 space-y-2.5">
                          {specimen ? (
                            <div className="rounded-lg border border-teal-500/25 bg-slate-950/65 p-2.5 space-y-2">
                              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                                <span
                                  className="px-2 py-0.5 rounded border font-semibold"
                                  style={{
                                    borderColor: `${temperamentAccent ?? '#34D399'}66`,
                                    color: temperamentAccent ?? '#34D399',
                                    backgroundColor: `${temperamentAccent ?? '#34D399'}16`,
                                  }}
                                >
                                  {formatBioTemperament(specimen.temperament)}
                                </span>
                                <span className="px-2 py-0.5 rounded border border-slate-700/80 bg-slate-900/80 text-slate-200">
                                  Size: {formatBioSizeClass(specimen.sizeClass)}
                                </span>
                                <span
                                  className="px-2 py-0.5 rounded border"
                                  style={{
                                    borderColor: `${specimen.accentColor}66`,
                                    color: specimen.accentColor,
                                    backgroundColor: `${specimen.accentColor}16`,
                                  }}
                                >
                                  Morph: {specimen.colorMorphLabel} ·{' '}
                                  {formatBioVariantRarity(specimen.variantRarity)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-slate-400">
                                <span className="truncate">
                                  Species:{' '}
                                  <span className="text-slate-200">
                                    {specimen.speciesName}
                                  </span>
                                </span>
                                <span className="truncate shrink-0">
                                  Origin: {specimen.capturedSectorName} (
                                  {specimen.capturedSectorKey})
                                </span>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                                <span>{formatInventoryCategory(def.category)}</span>
                                <span
                                  className={getResourceRarityTextClass(def.rarity)}
                                >
                                  {formatResourceRarity(def.rarity)}
                                </span>
                              </div>

                              <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-200"
                                  style={{
                                    width: `${stackPct}%`,
                                    backgroundColor: def.accentColor,
                                  }}
                                />
                              </div>
                            </>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5">
                            {slot.itemId === PHEROMONE_LURE_ITEM_ID &&
                              onActivatePheromoneLure &&
                              !isConfirming && (
                                <button
                                  type="button"
                                  onClick={() => onActivatePheromoneLure()}
                                  className="h-8 px-3 rounded-lg border border-fuchsia-400/65 bg-fuchsia-500/20 hover:bg-fuchsia-500/35 text-fuchsia-100 font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                                  Activate Lure (2.5× Rare)
                                </button>
                              )}
                            {slot.itemId === 'cruise_fuel_cell' &&
                              onRefuelFromCargo &&
                              !isConfirming && (
                                <button
                                  type="button"
                                  disabled={tankFull}
                                  onClick={() =>
                                    onRefuelFromCargo('cruise_fuel_cell')
                                  }
                                  className={`h-8 px-2.5 rounded-lg border font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                    tankFull
                                      ? 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                                      : 'border-cyan-400/65 bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-100 cursor-pointer'
                                  }`}
                                >
                                  <Fuel className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                                  {tankFull
                                    ? 'Tank Full'
                                    : `Use Cell (+${CRUISE_FUEL_CELL_GAIN}u)`}
                                </button>
                              )}
                            {slot.itemId === 'helium' &&
                              onRefuelFromCargo &&
                              !isConfirming && (
                                <button
                                  type="button"
                                  disabled={tankFull}
                                  onClick={() => onRefuelFromCargo('helium')}
                                  className={`h-8 px-2.5 rounded-lg border font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                    tankFull
                                      ? 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                                      : 'border-yellow-400/60 bg-yellow-500/15 hover:bg-yellow-500/30 text-yellow-100 cursor-pointer'
                                  }`}
                                >
                                  <Flame className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
                                  {tankFull
                                    ? 'Tank Full'
                                    : `Burn He (+${RAW_HELIUM_FUEL_GAIN}u)`}
                                </button>
                              )}
                            {slot.itemId === 'hydrogen' &&
                              onRefuelFromCargo &&
                              !isConfirming && (
                                <button
                                  type="button"
                                  disabled={tankFull}
                                  onClick={() => onRefuelFromCargo('hydrogen')}
                                  className={`h-8 px-2.5 rounded-lg border font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                    tankFull
                                      ? 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                                      : 'border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/30 text-amber-100 cursor-pointer'
                                  }`}
                                >
                                  <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                  {tankFull
                                    ? 'Tank Full'
                                    : `Burn H2 (+${RAW_HYDROGEN_FUEL_GAIN}u)`}
                                </button>
                              )}
                            {slot.itemId === 'voidgate_kit' &&
                              onDeployVoidgateKit &&
                              !isConfirming && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeployingSlotIndex(
                                      deployingSlotIndex === index ? null : index,
                                    );
                                    setDeployGateName('');
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-sky-400/65 bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Orbit className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                                  Deploy Gate
                                </button>
                              )}

                            {isLocked ? (
                              <span className="h-8 px-2.5 rounded-lg border border-amber-500/35 bg-amber-950/25 text-amber-200/80 font-mono text-[11px] inline-flex items-center gap-1.5">
                                <Lock className="w-3 h-3 shrink-0" />
                                Protected
                              </span>
                            ) : isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onJettisonSlot(index);
                                    setConfirmingSlotIndex(null);
                                  }}
                                  className="h-8 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-[#0A0508] font-display text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                                >
                                  {specimen ? 'Confirm Release' : 'Confirm Drop'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmingSlotIndex(null)}
                                  className="h-8 px-2.5 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover text-slate-300 font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmingSlotIndex(index)}
                                className="h-8 px-2.5 rounded-lg border border-slate-700/85 bg-ui-control hover:border-rose-500/50 hover:bg-rose-950/30 hover:text-rose-200 text-slate-300 font-display text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                {specimen ? 'Release Pod' : 'Jettison'}
                              </button>
                            )}
                          </div>

                          {slot.itemId === 'voidgate_kit' &&
                            deployingSlotIndex === index &&
                            onDeployVoidgateKit && (
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  maxLength={48}
                                  value={deployGateName}
                                  onChange={(e) =>
                                    setDeployGateName(e.target.value)
                                  }
                                  placeholder="Custom Voidgate designation (optional)"
                                  className="flex-1 h-9 px-3 rounded-lg border border-sky-500/40 bg-slate-950/85 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeployVoidgateKit(deployGateName);
                                    setDeployingSlotIndex(null);
                                    setDeployGateName('');
                                  }}
                                  className="h-9 px-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Confirm Deploy
                                </button>
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Remaining Empty Bay Outlines */}
          {emptySlotCount > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-[11px] text-slate-500">
                OPEN CARGO BAYS ({emptySlotCount})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Array.from({ length: emptySlotCount }).map((_, idx) => {
                  const bayNum = usedSlots + idx + 1;
                  return (
                    <div
                      key={`empty-bay-${bayNum}`}
                      className="rounded-lg border border-dashed border-slate-800/90 bg-ui-base/65 px-3 py-2.5 flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums"
                    >
                      <span>Bay {String(bayNum).padStart(2, '0')}</span>
                      <span className="text-[10px] text-slate-600">Empty</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
