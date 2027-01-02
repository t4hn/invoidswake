import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  Compass,
  FlaskConical,
  Heart,
  Lock,
  Package,
  Pencil,
  Plus,
  Sparkles,
  Thermometer,
  Utensils,
  X,
  Zap,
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
  BIO_SYNTHESIS_RECIPES,
  BioSynthesisRecipeId,
  canHouseSpecimenAtTerrariumLevel,
  createInitialTerrariumState,
  getBioStimCooldownRemaining,
  getRequiredTerrariumLevelForSpecimen,
  getSpecimenDietSpec,
  getSpecimenHarvestRateMultiplier,
  getTerrariumCapacityForLevel,
  getTerrariumMoodStatus,
  HouseSpecimenSource,
  isPrimeSpecimen,
  resolveAvailableFeedItem,
  TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE,
  TERRARIUM_PRIME_BOND_THRESHOLD,
  TERRARIUM_THRIVING_VITALITY_THRESHOLD,
} from '../../simulation/terrarium';
import {
  BIO_NUTRIENT_CONCENTRATE_ITEM_ID,
  formatBioSizeClass,
  formatBioTemperament,
  formatBioVariantRarity,
  formatSpecimenDisplayName,
  getBioTemperamentAccent,
  getSpecimenBehaviorLore,
  PHEROMONE_LURE_ITEM_ID,
  STASIS_SPECIMEN_POD_ITEM_ID,
} from '../../simulation/xenobiology';
import {
  ResourceId,
  StasisSpecimenMetadata,
  UniverseState,
} from '../../types/universe';
import {
  BIO_MUTAGEN_VIAL_ICON_SRC,
  InventoryCategoryIcon,
} from '../shared/InventoryCategoryIcon';
import { HabitatViewport } from './HabitatViewport';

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
  onRenameSpecimen?: (slotIndex: number, nickname: string) => void;
  onFeedSpecimen: (slotIndex: number, requestedItemId?: ResourceId) => void;
  onCalibrateHabitat: (slotIndex: number) => void;
  onEnrichSpecimen?: (slotIndex: number) => void;
  onApplyConcentrate?: (slotIndex: number) => void;
  onSynthesizeRecipe?: (recipeId: BioSynthesisRecipeId) => void;
  onCollectHarvest: (slotIndex: number) => void;
  onCollectAllHarvests: () => void;
  onOpenShipyard?: () => void;
}

const TERRARIUM_BANNERS: Readonly<Record<1 | 2 | 3, string>> = {
  1: terrariumLv1Src,
  2: terrariumLv2Src,
  3: terrariumLv3Src,
};

const BIO_COMPOUND_IDS = [
  'leviathan_spores',
  'manta_scale',
  'hive_resin',
  'aether_gel',
] as const;

type TerrariumSubTab = 'HABITATS' | 'SYNTHESIS';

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
  onRenameSpecimen,
  onFeedSpecimen,
  onCalibrateHabitat,
  onEnrichSpecimen,
  onApplyConcentrate,
  onSynthesizeRecipe,
  onCollectHarvest,
  onCollectAllHarvests,
  onOpenShipyard,
}) => {
  const [subTab, setSubTab] = useState<TerrariumSubTab>('HABITATS');
  const [pickingSlotIndex, setPickingSlotIndex] = useState<number | null>(null);
  const [inspectingSlotIndex, setInspectingSlotIndex] = useState<number | null>(
    null,
  );
  const [editingNicknameSlot, setEditingNicknameSlot] = useState<number | null>(
    null,
  );
  const [nicknameDraft, setNicknameDraft] = useState<string>('');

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

  const concentrateAvailable = getAvailableStationItemCount(
    state,
    BIO_NUTRIENT_CONCENTRATE_ITEM_ID,
  );
  const luresAvailable = getAvailableStationItemCount(
    state,
    PHEROMONE_LURE_ITEM_ID,
  );

  const craftableRecipeCount = useMemo(() => {
    return BIO_SYNTHESIS_RECIPES.filter((recipe) => {
      if (
        recipe.kind === 'LIVERY' &&
        recipe.unlockLiveryId &&
        terrarium.unlockedBioLiveries.includes(recipe.unlockLiveryId)
      ) {
        return false;
      }
      return recipe.inputs.every(
        (req) => getAvailableStationItemCount(state, req.itemId) >= req.quantity,
      );
    }).length;
  }, [state, terrarium.unlockedBioLiveries]);

  const tierAllowanceLabel =
    clampedTier === 3
      ? 'All Species · Incl. Apex & Colossal'
      : clampedTier === 2
        ? 'Swarmer, Small, Medium & Large'
        : 'Swarmer & Small (incl. Aether Jelly)';

  const inspectedEnclosure =
    inspectingSlotIndex !== null
      ? (enclosureBySlot.get(inspectingSlotIndex) ?? null)
      : null;

  const beginEditNickname = (slotIdx: number, currentNickname?: string) => {
    setEditingNicknameSlot(slotIdx);
    setNicknameDraft(currentNickname ?? '');
  };

  const commitNickname = (slotIdx: number) => {
    onRenameSpecimen?.(slotIdx, nicknameDraft);
    setEditingNicknameSlot(null);
    setNicknameDraft('');
  };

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

      {/* Sub-tab Switcher: Living Habitats vs Bio-Synthesis Lab */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center p-1 rounded-xl border border-slate-800/90 bg-ui-card/90 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('HABITATS')}
            className={`h-8 px-3 rounded-lg font-mono text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'HABITATS'
                ? 'bg-teal-500/25 border border-teal-400/55 text-teal-100'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Habitats ({terrarium.enclosures.length}/{capacity})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('SYNTHESIS')}
            className={`h-8 px-3 rounded-lg font-mono text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'SYNTHESIS'
                ? 'bg-fuchsia-500/25 border border-fuchsia-400/55 text-fuchsia-100'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Bio-Synthesis Lab
            {craftableRecipeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-[9.5px] text-emerald-200 font-semibold">
                {craftableRecipeCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10.5px] text-slate-400">
          {concentrateAvailable > 0 && (
            <span className="px-2 py-1 rounded-lg border border-emerald-500/35 bg-emerald-950/35 text-emerald-200 inline-flex items-center gap-1">
              <InventoryCategoryIcon
                itemId={BIO_NUTRIENT_CONCENTRATE_ITEM_ID}
                category="XENOBIOLOGY"
                color="#34D399"
                className="w-4 h-4"
              />
              {concentrateAvailable}× Concentrate
            </span>
          )}
          {luresAvailable > 0 && (
            <span className="px-2 py-1 rounded-lg border border-fuchsia-500/35 bg-fuchsia-950/35 text-fuchsia-200 inline-flex items-center gap-1">
              <InventoryCategoryIcon
                itemId={PHEROMONE_LURE_ITEM_ID}
                category="XENOBIOLOGY"
                color="#E879F9"
                className="w-4 h-4"
              />
              {luresAvailable}× Lure
            </span>
          )}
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
          Dock at your Home Outpost to house specimens, care for enclosures,
          collect bio-yields, or run Bio-Synthesis.
        </div>
      )}

      {subTab === 'HABITATS' ? (
        /* Enclosures Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: capacity }, (_, slotIdx) => {
            const enc = enclosureBySlot.get(slotIdx);

            if (!enc) {
              const isPicking = pickingSlotIndex === slotIdx;
              return (
                <div
                  key={`enclosure-${slotIdx}`}
                  className="rounded-2xl border border-dashed border-slate-700/90 bg-ui-card/70 p-3.5 flex flex-col justify-between gap-3 min-h-[260px]"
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
                    <div className="text-center py-6 space-y-2.5">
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
                      <div className="space-y-1.5 max-h-[190px] overflow-y-auto pr-0.5">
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
                                  {formatSpecimenDisplayName(opt.specimen)}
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
            const prime = isPrimeSpecimen(enc);
            const tempColor = getBioTemperamentAccent(spec.temperament);
            const diet = getSpecimenDietSpec(spec);
            const primaryDietDef = getInventoryItemDef(diet.primaryItemId);
            const availableFoodId = resolveAvailableFeedItem(state, spec);
            const isPreferredFoodReady = availableFoodId === diet.primaryItemId;
            const foodDef = availableFoodId
              ? getInventoryItemDef(availableFoodId)
              : primaryDietDef;
            const foodCount = availableFoodId
              ? getAvailableStationItemCount(state, availableFoodId)
              : 0;
            const bioStimCooldown = getBioStimCooldownRemaining(
              enc,
              state.worldTime,
            );
            const harvestDef = getInventoryItemDef(enc.pendingHarvestItemId);
            const harvestPct = Math.round(enc.harvestProgress * 100);
            const isEditingName = editingNicknameSlot === slotIdx;

            return (
              <div
                key={spec.specimenId}
                className={`rounded-2xl border bg-ui-card/90 p-3 flex flex-col justify-between gap-2.5 ${
                  prime ? 'border-amber-400/55' : 'border-teal-500/35'
                }`}
                style={{
                  boxShadow: `inset 0 0 28px ${spec.accentColor}12`,
                }}
              >
                <div className="space-y-2">
                  {/* Animated Living Habitat Viewport */}
                  <HabitatViewport
                    specimen={spec}
                    slotIndex={slotIdx}
                    mood={mood}
                    satiation={enc.satiation}
                    environmentStability={enc.environmentStability}
                    isPrime={prime}
                    onInspect={() => setInspectingSlotIndex(slotIdx)}
                  />

                  {/* Specimen Identity & Inline Nickname */}
                  <div className="space-y-1">
                    {isEditingName ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitNickname(slotIdx);
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          maxLength={28}
                          autoFocus
                          value={nicknameDraft}
                          onChange={(e) => setNicknameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setEditingNicknameSlot(null);
                            }
                          }}
                          placeholder={spec.speciesName}
                          className="flex-1 min-w-0 h-7 px-2 rounded-md border border-cyan-400/60 bg-slate-950 font-mono text-xs text-slate-100 focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save nickname"
                          className="h-7 w-7 rounded-md border border-emerald-400/60 bg-emerald-500/20 text-emerald-200 flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNicknameSlot(null)}
                          aria-label="Cancel nickname edit"
                          className="h-7 w-7 rounded-md border border-slate-700 bg-ui-inset text-slate-400 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="font-display text-xs sm:text-sm font-semibold text-slate-50 truncate">
                            {formatSpecimenDisplayName(spec)}
                          </div>
                          {spec.nickname && (
                            <div className="font-mono text-[9.5px] text-slate-400 truncate">
                              {spec.speciesName}
                            </div>
                          )}
                        </div>
                        {onRenameSpecimen && (
                          <button
                            type="button"
                            onClick={() =>
                              beginEditNickname(slotIdx, spec.nickname)
                            }
                            title="Rename specimen"
                            aria-label="Rename specimen"
                            className="h-6 w-6 rounded-md border border-slate-800 hover:border-cyan-400/50 bg-ui-inset text-slate-400 hover:text-cyan-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 font-mono text-[9.5px]">
                      <span className="truncate">
                        <span style={{ color: tempColor }}>
                          {formatBioTemperament(spec.temperament)}
                        </span>{' '}
                        · {formatBioSizeClass(spec.sizeClass)}
                      </span>
                      <span
                        className="truncate shrink-0"
                        style={{ color: spec.accentColor }}
                      >
                        {spec.colorMorphLabel}
                      </span>
                    </div>
                  </div>

                  {/* Care + Bond Progress Bars */}
                  <div className="space-y-1.5 pt-0.5">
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
                    <CareBar
                      label={
                        prime
                          ? 'Bond · ★ Prime (+25%)'
                          : 'Bond / Affinity'
                      }
                      value={enc.bond ?? 0}
                      color={prime ? '#FBBF24' : '#E879F9'}
                    />
                  </div>

                  {/* Preferred Diet Hint */}
                  <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg border border-slate-800/80 bg-slate-950/60 font-mono text-[9.5px]">
                    <span className="text-slate-400 truncate">
                      ★ {diet.favoriteHint}
                    </span>
                    <span
                      className={
                        isPreferredFoodReady
                          ? 'text-emerald-300 font-semibold shrink-0'
                          : availableFoodId
                            ? 'text-sky-300 shrink-0'
                            : 'text-amber-300/80 shrink-0'
                      }
                    >
                      {isPreferredFoodReady
                        ? 'Favorite Ready'
                        : availableFoodId
                          ? 'Fallback'
                          : 'No Feed'}
                    </span>
                  </div>

                  {/* Passive Bio-Harvest Readout with Transparent Nano Banana Icon */}
                  <div className="rounded-xl border border-slate-800/90 bg-ui-inset/90 px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-slate-200 truncate inline-flex items-center gap-1.5">
                        <InventoryCategoryIcon
                          itemId={enc.pendingHarvestItemId}
                          category="XENOBIOLOGY"
                          color={harvestDef?.accentColor ?? '#34D399'}
                          className="w-5 h-5 shrink-0"
                        />
                        <span className="truncate">
                          {harvestDef?.name ?? enc.pendingHarvestItemId}
                        </span>
                      </span>
                      <span
                        className={
                          enc.pendingHarvestQuantity > 0
                            ? 'text-emerald-300 font-semibold shrink-0'
                            : 'text-slate-500 shrink-0'
                        }
                      >
                        {enc.pendingHarvestQuantity}/
                        {TERRARIUM_MAX_PENDING_HARVEST_PER_ENCLOSURE}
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

                {/* Care, Enrichment & Collection Actions */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={!isDocked || !availableFoodId}
                      onClick={() => onFeedSpecimen(slotIdx)}
                      title={
                        availableFoodId
                          ? `${isPreferredFoodReady ? '★ Preferred Diet! ' : ''}Feed 1× ${foodDef?.name ?? availableFoodId} (${foodCount} available)`
                          : `Needs 1× ${diet.dietLabel} in Ship Hold or Warehouse`
                      }
                      className={`h-8 px-1.5 rounded-lg border font-mono text-[9.5px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                        isPreferredFoodReady
                          ? 'border-emerald-400/60 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-100'
                          : 'border-sky-400/50 bg-sky-950/55 hover:bg-sky-900/70 text-sky-100'
                      }`}
                    >
                      <Utensils className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {isPreferredFoodReady ? '★' : ''}
                        {foodDef?.shortCode ?? 'Feed'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!isDocked}
                      onClick={() => onCalibrateHabitat(slotIdx)}
                      title="Stabilize enclosure thermal & radiation containment field (+5 Bond)"
                      className="h-8 px-1.5 rounded-lg border border-teal-400/50 bg-teal-950/55 hover:bg-teal-900/70 disabled:opacity-40 text-teal-100 font-mono text-[9.5px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      <Thermometer className="w-3 h-3 shrink-0" />
                      <span>Calib</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        !isDocked || !onEnrichSpecimen || bioStimCooldown > 0
                      }
                      onClick={() => onEnrichSpecimen?.(slotIdx)}
                      title={
                        bioStimCooldown > 0
                          ? `Bio-Stim recharging (${Math.ceil(bioStimCooldown)}s)`
                          : 'Emit Bio-Stim enrichment pulse (+16% Vitality, +10 Bond)'
                      }
                      className="h-8 px-1.5 rounded-lg border border-fuchsia-400/50 bg-fuchsia-950/50 hover:bg-fuchsia-900/65 disabled:opacity-40 text-fuchsia-100 font-mono text-[9.5px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      <Zap className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {bioStimCooldown > 0
                          ? `${Math.ceil(bioStimCooldown)}s`
                          : 'Stim'}
                      </span>
                    </button>
                  </div>

                  {concentrateAvailable > 0 && onApplyConcentrate && (
                    <button
                      type="button"
                      disabled={!isDocked}
                      onClick={() => onApplyConcentrate(slotIdx)}
                      className="w-full h-7 px-2 rounded-lg border border-emerald-400/55 bg-emerald-950/55 hover:bg-emerald-900/70 disabled:opacity-40 text-emerald-100 font-mono text-[10px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      <InventoryCategoryIcon
                        itemId={BIO_NUTRIENT_CONCENTRATE_ITEM_ID}
                        category="XENOBIOLOGY"
                        color="#34D399"
                        className="w-4 h-4"
                      />
                      Apply Concentrate (100% +18 Bond)
                    </button>
                  )}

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
      ) : (
        /* Bio-Synthesis Lab Tab */
        <div className="space-y-3.5">
          {/* Harvested Bio-Compound Stockpile Header */}
          <div className="rounded-2xl border border-fuchsia-500/35 bg-ui-card/90 p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl border border-fuchsia-400/45 bg-slate-950 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src={BIO_MUTAGEN_VIAL_ICON_SRC}
                  alt="Bio-Synthesis Mutagen Vial"
                  className="w-9 h-9 object-contain"
                />
              </div>
              <div className="min-w-0">
                <h4 className="font-display text-sm font-semibold text-slate-50">
                  Terrarium Bio-Synthesis Lab
                </h4>
                <p className="font-mono text-[10.5px] text-slate-400">
                  Refine harvested xenobiology compounds into nutrient
                  concentrates, deep-space pheromone lures, and exotic hull
                  liveries.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BIO_COMPOUND_IDS.map((itemId) => {
                const def = getInventoryItemDef(itemId);
                const count = getAvailableStationItemCount(state, itemId);
                return (
                  <div
                    key={itemId}
                    className="rounded-xl border border-slate-800/90 bg-ui-inset/90 px-2.5 py-2 flex items-center gap-2"
                  >
                    <InventoryCategoryIcon
                      itemId={itemId}
                      category="XENOBIOLOGY"
                      color={def?.accentColor ?? '#2DD4BF'}
                      className="w-7 h-7 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] text-slate-300 truncate">
                        {def?.name ?? itemId}
                      </div>
                      <div className="font-mono text-xs font-semibold text-slate-50 tabular-nums">
                        {count} in stock
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bio-Synthesis Recipe Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {BIO_SYNTHESIS_RECIPES.map((recipe) => {
              const isLiveryUnlocked =
                recipe.kind === 'LIVERY' &&
                Boolean(recipe.unlockLiveryId) &&
                terrarium.unlockedBioLiveries.includes(recipe.unlockLiveryId!);
              const liverySpec = recipe.unlockLiveryId
                ? SHIP_LIVERY_CATALOG.find((l) => l.id === recipe.unlockLiveryId)
                : null;
              const canAfford = recipe.inputs.every(
                (req) =>
                  getAvailableStationItemCount(state, req.itemId) >=
                  req.quantity,
              );

              return (
                <div
                  key={recipe.id}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 ${
                    isLiveryUnlocked
                      ? 'border-cyan-400/45 bg-cyan-950/20'
                      : 'border-slate-800/90 bg-ui-card/90'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <div
                        className="w-11 h-11 rounded-xl border bg-slate-950 flex items-center justify-center shrink-0 overflow-hidden"
                        style={{ borderColor: `${recipe.accentColor}66` }}
                      >
                        {recipe.kind === 'LIVERY' ? (
                          <img
                            src={BIO_MUTAGEN_VIAL_ICON_SRC}
                            alt={recipe.name}
                            className="w-9 h-9 object-contain"
                          />
                        ) : (
                          <InventoryCategoryIcon
                            itemId={recipe.outputItemId}
                            category="XENOBIOLOGY"
                            color={recipe.accentColor}
                            className="w-9 h-9"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h5 className="font-display text-sm font-semibold text-slate-50 truncate">
                            {recipe.name}
                          </h5>
                          {liverySpec && (
                            <span
                              className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                              style={{
                                background: `linear-gradient(135deg, ${liverySpec.swatchPrimary} 50%, ${liverySpec.swatchAccent} 50%)`,
                              }}
                            />
                          )}
                        </div>
                        <div
                          className="font-mono text-[10px]"
                          style={{ color: recipe.accentColor }}
                        >
                          {recipe.subtitle}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300/90 leading-relaxed">
                      {recipe.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      {recipe.inputs.map((req) => {
                        const def = getInventoryItemDef(req.itemId);
                        const have = getAvailableStationItemCount(
                          state,
                          req.itemId,
                        );
                        const met = have >= req.quantity;
                        return (
                          <span
                            key={req.itemId}
                            className={`px-2 py-1 rounded-lg border font-mono text-[10px] inline-flex items-center gap-1.5 ${
                              met
                                ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                                : 'border-slate-800 bg-ui-inset text-slate-400'
                            }`}
                          >
                            <InventoryCategoryIcon
                              itemId={req.itemId}
                              category="XENOBIOLOGY"
                              color={def?.accentColor ?? '#2DD4BF'}
                              className="w-4 h-4 shrink-0"
                            />
                            <span>{def?.name ?? req.itemId}</span>
                            <span className="font-semibold tabular-nums">
                              {have}/{req.quantity}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-1">
                    {isLiveryUnlocked ? (
                      <div className="h-9 px-3 rounded-lg border border-cyan-400/45 bg-cyan-950/40 text-cyan-200 font-mono text-xs font-semibold inline-flex items-center justify-center gap-1.5 w-full">
                        <Check className="w-3.5 h-3.5" />
                        Unlocked · Equippable in Shipyard
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          !isDocked || !canAfford || !onSynthesizeRecipe
                        }
                        onClick={() => onSynthesizeRecipe?.(recipe.id)}
                        className="w-full h-9 px-3 rounded-lg border border-fuchsia-400/60 bg-fuchsia-500/20 hover:bg-fuchsia-500/35 disabled:opacity-40 text-fuchsia-100 font-mono text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Synthesize {recipe.kind === 'LIVERY' ? 'Hull Dye' : '1×'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bio-Luminescent Ship Dyes Progress Strip (All 5 Liveries) */}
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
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

      {/* Compact Specimen Inspector Modal */}
      {inspectedEnclosure && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Specimen Inspector"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectingSlotIndex(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-teal-400/50 bg-ui-card shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                  Xenobiology Specimen Inspector · Bay{' '}
                  {String(inspectedEnclosure.slotIndex + 1).padStart(2, '0')}
                </div>
                <h4 className="font-display text-base font-semibold text-slate-50 truncate">
                  {formatSpecimenDisplayName(inspectedEnclosure.specimen)}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSlotIndex(null)}
                aria-label="Close Specimen Inspector"
                className="w-8 h-8 rounded-lg border border-slate-700 bg-ui-inset text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 max-h-[80vh] overflow-y-auto">
              <HabitatViewport
                specimen={inspectedEnclosure.specimen}
                slotIndex={inspectedEnclosure.slotIndex}
                mood={getTerrariumMoodStatus(inspectedEnclosure.vitality)}
                satiation={inspectedEnclosure.satiation}
                environmentStability={inspectedEnclosure.environmentStability}
                isPrime={isPrimeSpecimen(inspectedEnclosure)}
                compact={false}
              />

              {/* Taxonomy & Morph Metadata Badges */}
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-200">
                  Species: {inspectedEnclosure.specimen.speciesName}
                </span>
                <span
                  className="px-2 py-0.5 rounded border font-semibold"
                  style={{
                    borderColor: `${getBioTemperamentAccent(inspectedEnclosure.specimen.temperament)}66`,
                    color: getBioTemperamentAccent(
                      inspectedEnclosure.specimen.temperament,
                    ),
                    backgroundColor: `${getBioTemperamentAccent(inspectedEnclosure.specimen.temperament)}18`,
                  }}
                >
                  {formatBioTemperament(inspectedEnclosure.specimen.temperament)}
                </span>
                <span className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-200">
                  Size: {formatBioSizeClass(inspectedEnclosure.specimen.sizeClass)}
                </span>
                <span
                  className="px-2 py-0.5 rounded border"
                  style={{
                    borderColor: `${inspectedEnclosure.specimen.accentColor}66`,
                    color: inspectedEnclosure.specimen.accentColor,
                    backgroundColor: `${inspectedEnclosure.specimen.accentColor}18`,
                  }}
                >
                  {inspectedEnclosure.specimen.colorMorphLabel} ·{' '}
                  {formatBioVariantRarity(
                    inspectedEnclosure.specimen.variantRarity,
                  )}
                </span>
              </div>

              {/* Field Origin & Yield Telemetry */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[10.5px]">
                <div className="rounded-xl border border-slate-800 bg-ui-inset px-3 py-2 space-y-0.5">
                  <div className="text-slate-400 inline-flex items-center gap-1">
                    <Compass className="w-3 h-3 text-cyan-300" />
                    Capture Origin
                  </div>
                  <div className="text-slate-100 font-medium truncate">
                    {inspectedEnclosure.specimen.capturedSectorName} (
                    {inspectedEnclosure.specimen.capturedSectorKey})
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-ui-inset px-3 py-2 space-y-0.5">
                  <div className="text-slate-400">Bond & Yield Rate</div>
                  <div className="text-slate-100 font-medium">
                    {Math.round(inspectedEnclosure.bond ?? 0)}/
                    {TERRARIUM_PRIME_BOND_THRESHOLD} ·{' '}
                    {getSpecimenHarvestRateMultiplier(
                      inspectedEnclosure.specimen,
                      isPrimeSpecimen(inspectedEnclosure),
                    ).toFixed(2)}
                    × shed rate
                  </div>
                </div>
              </div>

              {/* Preferred Diet & Compound Yield */}
              {(() => {
                const diet = getSpecimenDietSpec(inspectedEnclosure.specimen);
                const harvestDef = getInventoryItemDef(
                  inspectedEnclosure.pendingHarvestItemId,
                );
                return (
                  <div className="rounded-xl border border-slate-800 bg-ui-inset px-3 py-2.5 space-y-1.5 font-mono text-[10.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Preferred Diet</span>
                      <span className="text-emerald-300 font-medium">
                        {diet.favoriteHint}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Bio-Compound Yield</span>
                      <span className="text-slate-100 inline-flex items-center gap-1.5">
                        <InventoryCategoryIcon
                          itemId={inspectedEnclosure.pendingHarvestItemId}
                          category="XENOBIOLOGY"
                          color={harvestDef?.accentColor ?? '#34D399'}
                          className="w-4 h-4"
                        />
                        {harvestDef?.name ??
                          inspectedEnclosure.pendingHarvestItemId}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Behavioral Lore Notes */}
              <div className="rounded-xl border border-teal-500/25 bg-slate-950/70 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                  Behavioral Field Notes
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {getSpecimenBehaviorLore(inspectedEnclosure.specimen.speciesId)}
                </p>
              </div>

              {/* Quick Re-Pod Destination Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={!isDocked}
                  onClick={() => {
                    onRepodSpecimen(inspectedEnclosure.slotIndex, 'SHIP_CARGO');
                    setInspectingSlotIndex(null);
                  }}
                  className="h-8 px-3 rounded-lg border border-sky-500/45 bg-sky-950/45 hover:bg-sky-900/60 disabled:opacity-40 font-mono text-[10.5px] text-sky-100 cursor-pointer disabled:cursor-not-allowed"
                >
                  Re-Pod → Ship Hold
                </button>
                <button
                  type="button"
                  disabled={!isDocked}
                  onClick={() => {
                    onRepodSpecimen(
                      inspectedEnclosure.slotIndex,
                      'STASIS_VAULT',
                    );
                    setInspectingSlotIndex(null);
                  }}
                  className="h-8 px-3 rounded-lg border border-slate-700 bg-ui-inset hover:bg-ui-hover disabled:opacity-40 font-mono text-[10.5px] text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                >
                  Re-Pod → Stasis Vault
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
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
