import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  FlaskConical,
  Heart,
  Lock,
  Package,
  Plus,
  Sparkles,
  Thermometer,
  Utensils,
} from 'lucide-react';
import terrariumLv1Src from '../../assets/station/terrarium-lv1.webp';
import terrariumLv2Src from '../../assets/station/terrarium-lv2.webp';
import terrariumLv3Src from '../../assets/station/terrarium-lv3.webp';
import { getInventoryItemDef } from '../../simulation/inventory';
import {
  isShipLiveryUnlocked,
  SHIP_LIVERY_CATALOG,
} from '../../simulation/liveries';
import { getAvailableStationItemCount } from '../../simulation/refinery';
import { getActiveOwnedShip } from '../../simulation/ships';
import { getStationDeckLevel } from '../../simulation/stationModifiers';
import {
  canHouseSpecimenAtTerrariumLevel,
  createInitialTerrariumState,
  getRequiredTerrariumLevelForSpecimen,
  getSpecimenDietSpec,
  getTerrariumCapacityForLevel,
  getTerrariumMoodStatus,
  HouseSpecimenSource,
  resolveAvailableFeedItem,
  TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE,
  TERRARIUM_THRIVING_VITALITY_THRESHOLD,
} from '../../simulation/terrarium';
import {
  formatBioSizeClass,
  formatBioTemperament,
  formatBioVariantRarity,
  formatStasisSpecimenTitle,
  getBioTemperamentAccent,
  STASIS_SPECIMEN_POD_ITEM_ID,
} from '../../simulation/xenobiology';
import { StasisSpecimenMetadata, UniverseState } from '../../types/universe';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';

export interface TerrariumFeedback {
  id: number;
  tone: 'success' | 'info' | 'warning';
  headline: string;
  detail: string;
}

export interface BioTerrariumDeckViewProps {
  state: UniverseState;
  deckCode?: string;
  lastFeedback?: TerrariumFeedback | null;
  onHouseSpecimen: (
    source: HouseSpecimenSource,
    preferredSlotIndex?: number,
  ) => void;
  onRepodSpecimen: (
    slotIndex: number,
    destination: 'STASIS_VAULT' | 'SHIP_CARGO',
  ) => void;
  onFeedSpecimen: (slotIndex: number) => void;
  onCalibrateHabitat: (slotIndex: number) => void;
  onCollectHarvest: (slotIndex: number) => void;
  onCollectAllHarvests: () => void;
  onOpenShipyard?: () => void;
}

const TERRARIUM_BANNERS: Readonly<Record<1 | 2 | 3, string>> = {
  1: terrariumLv1Src,
  2: terrariumLv2Src,
  3: terrariumLv3Src,
};

interface AvailableSpecimenOption {
  key: string;
  sourceLabel: string;
  source: HouseSpecimenSource;
  specimen: StasisSpecimenMetadata;
}

export const BioTerrariumDeckView: React.FC<BioTerrariumDeckViewProps> = ({
  state,
  deckCode,
  lastFeedback = null,
  onHouseSpecimen,
  onRepodSpecimen,
  onFeedSpecimen,
  onCalibrateHabitat,
  onCollectHarvest,
  onCollectAllHarvests,
  onOpenShipyard,
}) => {
  const [pickingSlotIndex, setPickingSlotIndex] = useState<number | null>(null);

  const isDocked = state.ship.isDocked;
  const deckLevel = getStationDeckLevel(state, 'BIO_TERRARIUM');
  const clampedTier: 1 | 2 | 3 = deckLevel >= 3 ? 3 : deckLevel === 2 ? 2 : 1;
  const capacity = getTerrariumCapacityForLevel(deckLevel);
  const terrarium = state.terrariumState ?? createInitialTerrariumState();
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

  const enclosureBySlot = useMemo(() => {
    const map = new Map<number, (typeof terrarium.enclosures)[number]>();
    for (const enc of terrarium.enclosures) {
      map.set(enc.slotIndex, enc);
    }
    return map;
  }, [terrarium.enclosures]);

  const availableSpecimens = useMemo<AvailableSpecimenOption[]>(() => {
    const list: AvailableSpecimenOption[] = [];
    activeShip.cargo.forEach((slot, idx) => {
      if (slot.itemId === STASIS_SPECIMEN_POD_ITEM_ID && slot.specimen) {
        list.push({
          key: `cargo-${slot.specimen.specimenId}`,
          sourceLabel: 'Ship Hold',
          source: { source: 'SHIP_CARGO', cargoSlotIndex: idx },
          specimen: slot.specimen,
        });
      }
    });
    for (const spec of state.storedSpecimens ?? []) {
      list.push({
        key: `vault-${spec.specimenId}`,
        sourceLabel: 'Stasis Vault',
        source: { source: 'STASIS_VAULT', specimenId: spec.specimenId },
        specimen: spec,
      });
    }
    return list;
  }, [activeShip.cargo, state.storedSpecimens]);

  const totalPendingUnits = useMemo(
    () =>
      terrarium.enclosures.reduce(
        (sum, e) => sum + e.pendingHarvestQuantity,
        0,
      ),
    [terrarium.enclosures],
  );

  const bioLiveries = useMemo(
    () => SHIP_LIVERY_CATALOG.filter((l) => Boolean(l.bioTerrariumMorphTier)),
    [],
  );
  const unlockedBioLiveryCount = bioLiveries.filter((l) =>
    isShipLiveryUnlocked(
      l.id,
      state.logbook,
      terrarium.unlockedBioLiveries,
    ),
  ).length;

  const tierAllowanceLabel =
    clampedTier === 3
      ? 'All Species · Incl. Apex & Colossal'
      : clampedTier === 2
        ? 'Swarmer, Small, Medium & Large'
        : 'Swarmer & Small (incl. Aether Jelly)';

  return (
    <div className="space-y-4">
      {/* Tier-Specific 16:9 Bio Terrarium Illustration Banner */}
      <div className="relative rounded-2xl border border-teal-500/35 bg-slate-950 overflow-hidden">
        <div className="relative aspect-[16/9] max-h-[240px] w-full overflow-hidden">
          <img
            src={TERRARIUM_BANNERS[clampedTier]}
            alt={`Bio Terrarium Mk ${clampedTier === 3 ? 'III' : clampedTier === 2 ? 'II' : 'I'} chamber`}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            {deckCode && (
              <span className="px-2 py-0.5 rounded-md border border-teal-400/45 bg-slate-950/80 font-mono text-[10px] uppercase tracking-wider text-teal-200">
                {deckCode}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-md border border-cyan-400/50 bg-cyan-950/80 font-mono text-[10px] uppercase tracking-wider text-cyan-100">
              Tier Mk {clampedTier === 3 ? 'III' : clampedTier === 2 ? 'II' : 'I'}
            </span>
          </div>

          <div className="absolute bottom-3 left-3 right-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 drop-shadow">
                Bio Terrarium Sanctuary
              </h3>
              <p className="font-mono text-[11px] text-teal-200/90">
                {terrarium.enclosures.length}/{capacity} Enclosures Occupied ·{' '}
                {tierAllowanceLabel}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {totalPendingUnits > 0 && (
                <button
                  type="button"
                  disabled={!isDocked}
                  onClick={onCollectAllHarvests}
                  className="h-8 px-3 rounded-lg border border-emerald-400/65 bg-emerald-500/25 hover:bg-emerald-500/40 disabled:opacity-45 text-emerald-100 font-mono text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  Collect All (+{totalPendingUnits})
                </button>
              )}
              {onOpenShipyard && (
                <button
                  type="button"
                  onClick={onOpenShipyard}
                  className="h-8 px-2.5 rounded-lg border border-sky-400/50 bg-slate-950/80 hover:bg-sky-950/75 text-sky-200 font-mono text-[10.5px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                  Bio Dyes ({unlockedBioLiveryCount}/{bioLiveries.length})
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {lastFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-3.5 py-2.5 ${
            lastFeedback.tone === 'warning'
              ? 'border-amber-500/50 bg-amber-950/40 text-amber-100'
              : lastFeedback.tone === 'success'
                ? 'border-emerald-500/45 bg-emerald-950/40 text-emerald-100'
                : 'border-cyan-500/45 bg-cyan-950/35 text-cyan-100'
          }`}
        >
          <div className="font-mono text-xs font-semibold">
            {lastFeedback.headline}
          </div>
          <div className="text-[11px] opacity-85">{lastFeedback.detail}</div>
        </div>
      )}

      {!isDocked && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 px-3.5 py-2.5 flex items-center gap-2 font-mono text-xs text-amber-200">
          <Lock className="w-4 h-4 shrink-0" />
          Dock at your Home Outpost to house specimens, feed/calibrate
          enclosures, or collect bio-yields.
        </div>
      )}

      {/* Enclosures Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {Array.from({ length: capacity }, (_, slotIdx) => {
          const enc = enclosureBySlot.get(slotIdx);

          if (!enc) {
            const isPicking = pickingSlotIndex === slotIdx;
            return (
              <div
                key={`enclosure-${slotIdx}`}
                className="rounded-2xl border border-dashed border-slate-700/90 bg-ui-card/70 p-3.5 flex flex-col justify-between gap-3 min-h-[210px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Enclosure {String(slotIdx + 1).padStart(2, '0')} · Open
                  </span>
                  <span className="font-mono text-[10px] text-teal-300/80">
                    Stasis Ready
                  </span>
                </div>

                {!isPicking ? (
                  <div className="text-center py-4 space-y-2.5">
                    <FlaskConical className="w-6 h-6 text-teal-400/70 mx-auto" />
                    <p className="text-xs text-slate-400">
                      {availableSpecimens.length > 0
                        ? `${availableSpecimens.length} captured ${availableSpecimens.length === 1 ? 'specimen' : 'specimens'} available in Hold / Vault`
                        : 'Capture wildlife with your Containment Beam to house specimens here.'}
                    </p>
                    <button
                      type="button"
                      disabled={!isDocked || availableSpecimens.length === 0}
                      onClick={() => setPickingSlotIndex(slotIdx)}
                      className="h-8 px-3 rounded-lg border border-teal-400/55 bg-teal-950/60 hover:bg-teal-900/75 disabled:opacity-40 text-teal-100 font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      House Specimen
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-teal-300">
                        Select Stasis Pod
                      </span>
                      <button
                        type="button"
                        onClick={() => setPickingSlotIndex(null)}
                        className="font-mono text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-0.5">
                      {availableSpecimens.map((opt) => {
                        const eligible = canHouseSpecimenAtTerrariumLevel(
                          opt.specimen,
                          deckLevel,
                        );
                        const reqLv = getRequiredTerrariumLevelForSpecimen(
                          opt.specimen,
                        );
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            disabled={!isDocked || !eligible}
                            onClick={() => {
                              onHouseSpecimen(opt.source, slotIdx);
                              setPickingSlotIndex(null);
                            }}
                            className={`w-full text-left rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors ${
                              eligible
                                ? 'border-teal-500/40 bg-ui-inset hover:bg-teal-950/45 cursor-pointer'
                                : 'border-slate-800 bg-ui-inset/50 opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-100 truncate">
                                {formatStasisSpecimenTitle(opt.specimen)}
                              </div>
                              <div className="font-mono text-[9.5px] text-slate-400 truncate">
                                {formatBioSizeClass(opt.specimen.sizeClass)} ·{' '}
                                {opt.sourceLabel}
                              </div>
                            </div>
                            {eligible ? (
                              <span className="font-mono text-[10px] text-teal-300 shrink-0">
                                Place →
                              </span>
                            ) : (
                              <span className="font-mono text-[9.5px] text-amber-300 shrink-0">
                                Mk {reqLv === 3 ? 'III' : 'II'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          const spec = enc.specimen;
          const mood = getTerrariumMoodStatus(enc.vitality);
          const tempColor = getBioTemperamentAccent(spec.temperament);
          const diet = getSpecimenDietSpec(spec);
          const availableFoodId = resolveAvailableFeedItem(state, spec);
          const foodDef = availableFoodId
            ? getInventoryItemDef(availableFoodId)
            : getInventoryItemDef(diet.primaryItemId);
          const foodCount = availableFoodId
            ? getAvailableStationItemCount(state, availableFoodId)
            : 0;
          const harvestDef = getInventoryItemDef(enc.pendingHarvestItemId);
          const harvestPct = Math.round(enc.harvestProgress * 100);

          const moodBadgeClass =
            mood === 'THRIVING'
              ? 'border-emerald-400/55 bg-emerald-950/60 text-emerald-200'
              : mood === 'STABLE'
                ? 'border-sky-400/50 bg-sky-950/55 text-sky-200'
                : 'border-amber-400/50 bg-amber-950/55 text-amber-200';

          return (
            <div
              key={spec.specimenId}
              className="rounded-2xl border border-teal-500/35 bg-ui-card/90 p-3.5 flex flex-col justify-between gap-3"
              style={{
                boxShadow: `inset 0 0 28px ${spec.accentColor}12`,
              }}
            >
              {/* Specimen Header */}
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg border bg-slate-950 flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ borderColor: `${spec.accentColor}66` }}
                    >
                      <InventoryCategoryIcon
                        itemId={STASIS_SPECIMEN_POD_ITEM_ID}
                        category="XENOBIOLOGY"
                        color={spec.accentColor}
                        className="w-7 h-7"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-xs sm:text-sm font-semibold text-slate-50 truncate">
                        {formatStasisSpecimenTitle(spec)}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 truncate">
                        <span style={{ color: tempColor }}>
                          {formatBioTemperament(spec.temperament)}
                        </span>{' '}
                        · {formatBioSizeClass(spec.sizeClass)}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border font-mono text-[9.5px] uppercase tracking-wider shrink-0 inline-flex items-center gap-1 ${moodBadgeClass}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        mood === 'THRIVING'
                          ? 'bg-emerald-300 animate-pulse'
                          : mood === 'STABLE'
                            ? 'bg-sky-300'
                            : 'bg-amber-300'
                      }`}
                    />
                    {mood}
                  </span>
                </div>

                {/* Morph Tag */}
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span style={{ color: spec.accentColor }}>
                    {spec.colorMorphLabel} ·{' '}
                    {formatBioVariantRarity(spec.variantRarity)}
                  </span>
                  <span className="text-slate-500">
                    Bay {String(slotIdx + 1).padStart(2, '0')}
                  </span>
                </div>

                {/* Care Progress Bars */}
                <div className="space-y-1.5 pt-1">
                  <CareBar
                    label="Satiation"
                    value={enc.satiation}
                    color="#38BDF8"
                  />
                  <CareBar
                    label="Env. Stability"
                    value={enc.environmentStability}
                    color="#2DD4BF"
                  />
                  <CareBar
                    label="Vitality / Mood"
                    value={enc.vitality}
                    color={
                      enc.vitality >= TERRARIUM_THRIVING_VITALITY_THRESHOLD
                        ? '#34D399'
                        : '#FBBF24'
                    }
                  />
                </div>

                {/* Passive Bio-Harvest Readout */}
                <div className="rounded-xl border border-slate-800/90 bg-ui-inset/90 px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="text-slate-300 truncate">
                      Yield: {harvestDef?.name ?? enc.pendingHarvestItemId}
                    </span>
                    <span
                      className={
                        enc.pendingHarvestQuantity > 0
                          ? 'text-emerald-300 font-semibold'
                          : 'text-slate-500'
                      }
                    >
                      {enc.pendingHarvestQuantity}/
                      {TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE} ready
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-teal-400 to-emerald-400 transition-all duration-300"
                      style={{
                        width: `${
                          enc.pendingHarvestQuantity >=
                          TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE
                            ? 100
                            : harvestPct
                        }%`,
                      }}
                    />
                  </div>
                  {enc.vitality < TERRARIUM_THRIVING_VITALITY_THRESHOLD && (
                    <div className="font-mono text-[9.5px] text-amber-300/85">
                      Raise Vitality ≥ {TERRARIUM_THRIVING_VITALITY_THRESHOLD}%
                      to resume bio-harvesting
                    </div>
                  )}
                </div>
              </div>

              {/* Care & Collection Actions */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!isDocked || !availableFoodId}
                    onClick={() => onFeedSpecimen(slotIdx)}
                    title={
                      availableFoodId
                        ? `Feed 1× ${foodDef?.name ?? availableFoodId} (${foodCount} available)`
                        : `Needs 1× ${diet.dietLabel} in Ship Hold or Warehouse`
                    }
                    className="h-8 px-2 rounded-lg border border-sky-400/50 bg-sky-950/55 hover:bg-sky-900/70 disabled:opacity-40 text-sky-100 font-mono text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <Utensils className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      Feed {foodDef?.shortCode ?? 'Raw'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!isDocked}
                    onClick={() => onCalibrateHabitat(slotIdx)}
                    title="Stabilize enclosure thermal & radiation containment field"
                    className="h-8 px-2 rounded-lg border border-teal-400/50 bg-teal-950/55 hover:bg-teal-900/70 disabled:opacity-40 text-teal-100 font-mono text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <Thermometer className="w-3 h-3 shrink-0" />
                    <span>Calibrate</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {enc.pendingHarvestQuantity > 0 && (
                    <button
                      type="button"
                      disabled={!isDocked}
                      onClick={() => onCollectHarvest(slotIdx)}
                      className="flex-1 h-7 px-2 rounded-lg border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-40 text-emerald-100 font-mono text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Heart className="w-3 h-3" />
                      Collect +{enc.pendingHarvestQuantity}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!isDocked}
                    onClick={() => onRepodSpecimen(slotIdx, 'STASIS_VAULT')}
                    title="Re-pod specimen back into Homestation Stasis Vault"
                    className="h-7 px-2 rounded-lg border border-slate-700/85 bg-ui-inset hover:bg-ui-hover disabled:opacity-40 text-slate-300 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Package className="w-3 h-3" />
                    Re-Pod
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bio-Luminescent Ship Dyes Progress Strip */}
      <div className="rounded-2xl border border-slate-800/90 bg-ui-card/85 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-cyan-300 inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Bio-Luminescent Ship Liveries ({unlockedBioLiveryCount}/
            {bioLiveries.length} Unlocked)
          </div>
          {onOpenShipyard && (
            <button
              type="button"
              onClick={onOpenShipyard}
              className="font-mono text-[10px] text-sky-300 hover:text-sky-200 cursor-pointer"
            >
              Apply in Shipyard →
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {bioLiveries.map((livery) => {
            const unlocked = isShipLiveryUnlocked(
              livery.id,
              state.logbook,
              terrarium.unlockedBioLiveries,
            );
            return (
              <div
                key={livery.id}
                className={`rounded-xl border px-3 py-2 flex items-center gap-2.5 ${
                  unlocked
                    ? 'border-cyan-400/50 bg-cyan-950/30'
                    : 'border-slate-800 bg-ui-inset/70 opacity-75'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full shrink-0 border border-white/25"
                  style={{
                    background: `linear-gradient(135deg, ${livery.swatchPrimary} 50%, ${livery.swatchAccent} 50%)`,
                  }}
                />
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-semibold text-slate-100 truncate">
                    {livery.name}
                  </div>
                  <div className="font-mono text-[9.5px] text-slate-400 truncate">
                    {unlocked
                      ? 'Unlocked · Ready in Shipyard'
                      : livery.bioUnlockHint}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const CareBar: React.FC<{ label: string; value: number; color: string }> = ({
  label,
  value,
  color,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-400 tabular-nums">
        <span>{label}</span>
        <span className="text-slate-200">{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};
