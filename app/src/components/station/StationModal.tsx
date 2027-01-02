import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  Coins,
  Compass,
  Package,
  Wrench,
  X,
} from 'lucide-react';
import homeStationIconSrc from '../../assets/deck-icons/home-station.webp';
import {
  CrewAssignableDeckId,
  HydroponicsCropId,
  PowerGridTargetId,
  ResourceId,
  ShipHullType,
  ShipLiveryId,
  ShipUpgradeSlotId,
  StationDeckLevelId,
  StationSkinId,
  SystemVesselRole,
  UniverseState,
} from '../../types/universe';
import {
  formatCredits,
  isHomeCapitalSector,
} from '../../simulation/engine';
import { resolvePlayerPrimaryColor } from '../../simulation/identity';
import {
  getStationDeckLevel,
  isStationDeckUnlocked,
} from '../../simulation/stationDecks';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import {
  DEFAULT_STATION_DECK_ORDER,
  formatStationDeckCode,
  sanitizeStationDeckOrder,
} from '../../simulation/stationLayout';
import {
  BioTerrariumDeckView,
  TerrariumFeedback,
} from './BioTerrariumDeckView';
import { BridgeDeckView, BridgeFeedback } from './BridgeDeckView';
import { CrewQuartersDeckView } from './CrewQuartersDeckView';
import { DefenceDeckView } from './DefenceDeckView';
import {
  HydroponicsDeckView,
  HydroponicsFeedback,
} from './HydroponicsDeckView';
import { ObservatoryDeckView } from './ObservatoryDeckView';
import { PowerCoreDeckView } from './PowerCoreDeckView';
import {
  RefineryDeckView,
  RefineryFeedback,
} from './RefineryDeckView';
import {
  RepairUpgradeDeckView,
  RepairUpgradeFeedback,
} from './RepairUpgradeDeckView';
import { ShipyardDeckView, ShipyardFeedback } from './ShipyardDeckView';
import { StationDeckIcon } from './StationDeckIcon';
import { StationDeckId, StationHubView } from './StationHubView';
import {
  StorageDeckView,
  StorageTransferFeedback,
} from './StorageDeckView';
import { TreasuryDeckView } from './TreasuryDeckView';
import { VoidgateAssemblyCard } from './VoidgateAssemblyCard';
import type {
  BioSynthesisRecipeId,
  HouseSpecimenSource,
} from '../../simulation/terrarium';

export type OutpostTab = StationDeckId;
export type {
  BridgeFeedback,
  HydroponicsFeedback,
  RefineryFeedback,
  RepairUpgradeFeedback,
  ShipyardFeedback,
  StorageTransferFeedback,
  TerrariumFeedback,
};

export interface StationModalProps {
  isOpen: boolean;
  initialTab?: OutpostTab;
  state: UniverseState;
  deckOrder?: readonly StationDeckLevelId[];
  lastBridgeFeedback?: BridgeFeedback | null;
  lastHydroponicsFeedback?: HydroponicsFeedback | null;
  lastTerrariumFeedback?: TerrariumFeedback | null;
  lastTransferFeedback?: StorageTransferFeedback | null;
  lastRefineryFeedback?: RefineryFeedback | null;
  lastRepairUpgradeFeedback?: RepairUpgradeFeedback | null;
  lastShipyardFeedback?: ShipyardFeedback | null;
  onClose: () => void;
  onChangeDeckOrder?: (nextOrder: StationDeckLevelId[]) => void;
  onAcceptContract: (contractId: string) => void;
  onAbandonContract: (contractId: string) => void;
  onClaimContract: (contractId: string) => void;
  onTogglePinContract: (contractId: string) => void;
  onRefreshContracts: () => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onDismissSalvageLead: (leadId: string) => void;
  onBuildOrUpgradeDeck?: (deckId: StationDeckLevelId) => void;
  onCancelStationBuildJob?: (jobId: string) => void;
  onSetPowerAllocation?: (target: PowerGridTargetId, pips: number) => void;
  onResetPowerAllocation?: () => void;
  onSetStationPrimaryColor?: (hex: string | null) => void;
  onSetStationDeckColor?: (deckId: StationDeckLevelId, hex: string | null) => void;
  onResetStationColors?: () => void;
  onDepositTreasury?: (amount: number) => void;
  onWithdrawTreasury?: (amount: number) => void;
  onClaimTreasuryInterest?: () => void;
  onPurchaseStationSkin?: (skinId: StationSkinId) => void;
  onEquipStationSkin?: (skinId: StationSkinId) => void;
  onRunObservatorySweep?: () => void;
  onPlantHydroponicsCrop?: (bedIndex: number, cropId: HydroponicsCropId) => void;
  onUprootHydroponicsBed?: (bedIndex: number) => void;
  onHarvestHydroponicsBed?: (bedIndex: number) => void;
  onHarvestAllHydroponics?: () => void;
  onHouseTerrariumSpecimen?: (
    source: HouseSpecimenSource,
    preferredSlotIndex?: number,
  ) => void;
  onRepodTerrariumSpecimen?: (
    slotIndex: number,
    destination: 'STASIS_VAULT' | 'SHIP_CARGO',
  ) => void;
  onRenameTerrariumSpecimen?: (slotIndex: number, nickname: string) => void;
  onFeedTerrariumSpecimen?: (
    slotIndex: number,
    requestedItemId?: ResourceId,
  ) => void;
  onCalibrateTerrariumHabitat?: (slotIndex: number) => void;
  onEnrichTerrariumSpecimen?: (slotIndex: number) => void;
  onApplyBioNutrientConcentrate?: (slotIndex: number) => void;
  onSynthesizeTerrariumRecipe?: (recipeId: BioSynthesisRecipeId) => void;
  onCollectTerrariumHarvest?: (slotIndex: number) => void;
  onCollectAllTerrariumHarvests?: () => void;
  onHireCrew?: (applicantId: string) => void;
  onAssignCrew?: (
    specialistId: string,
    deckId: CrewAssignableDeckId | null,
  ) => void;
  onDismissCrew?: (specialistId: string) => void;
  onRefreshCrewApplicants?: () => void;
  onBoardShip: (shipId: string) => void;
  onRenameShip: (shipId: string, newName: string) => void;
  onSetShipLivery?: (shipId: string, liveryId: ShipLiveryId) => void;
  onConstructShip: (hullType: ShipHullType) => void;
  onCommissionSystemVessel?: (role: SystemVesselRole) => void;
  onBuildDefencePlatform?: (slotIndex: number) => void;
  onUpgradeDefencePlatform?: (platformId: string) => void;
  onRepairDefencePlatform?: (platformId: string) => void;
  onRepairStation?: () => void;
  onCancelShipyardJob: (jobId: string) => void;
  onRepairShip: (shipId: string) => void;
  onInstallUpgrade: (shipId: string, slotId: ShipUpgradeSlotId) => void;
  onRefineMaterial: (recipeId: string, batches: number) => void;
  onCancelRefineryJob: (jobId: string) => void;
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
  onFabricateVoidgate?: (options: {
    mode: 'CARGO' | 'DEPLOY_NOW';
    customName?: string;
  }) => void;
}

const DECK_META: Record<
  StationDeckLevelId,
  {
    label: string;
    shortLabel: string;
  }
> = {
  BRIDGE: {
    label: 'Command Bridge',
    shortLabel: 'Bridge',
  },
  SHIPYARD: {
    label: 'Shipyard Hangar',
    shortLabel: 'Shipyard',
  },
  REPAIR_UPGRADE: {
    label: 'Repair & Upgrade Bay',
    shortLabel: 'Repair / Mod',
  },
  REFINERY: {
    label: 'Refinery & Processing',
    shortLabel: 'Refinery',
  },
  OBSERVATORY: {
    label: 'Subspace Observatory',
    shortLabel: 'Observatory',
  },
  HYDROPONICS: {
    label: 'Hydroponics Biodome',
    shortLabel: 'Hydroponics',
  },
  BIO_TERRARIUM: {
    label: 'Bio Terrarium',
    shortLabel: 'Terrarium',
  },
  POWER_CORE: {
    label: 'Power Core & Grid',
    shortLabel: 'Power Grid',
  },
  CREW_QUARTERS: {
    label: 'Crew Quarters',
    shortLabel: 'Crew',
  },
  DEFENCE: {
    label: 'Defence Deck',
    shortLabel: 'Defence',
  },
  STORAGE: {
    label: 'Storage Bays',
    shortLabel: 'Storage',
  },
  TREASURY: {
    label: 'Treasury Deck',
    shortLabel: 'Treasury',
  },
};

export const StationModal: React.FC<StationModalProps> = ({
  isOpen,
  initialTab = 'HUB',
  state,
  deckOrder = DEFAULT_STATION_DECK_ORDER,
  lastBridgeFeedback = null,
  lastHydroponicsFeedback = null,
  lastTerrariumFeedback = null,
  lastTransferFeedback = null,
  lastRefineryFeedback = null,
  lastRepairUpgradeFeedback = null,
  lastShipyardFeedback = null,
  onClose,
  onChangeDeckOrder,
  onAcceptContract,
  onAbandonContract,
  onClaimContract,
  onTogglePinContract,
  onRefreshContracts,
  onPlotRoute,
  onDismissSalvageLead,
  onBuildOrUpgradeDeck,
  onCancelStationBuildJob,
  onSetPowerAllocation,
  onResetPowerAllocation,
  onSetStationPrimaryColor,
  onSetStationDeckColor,
  onResetStationColors,
  onDepositTreasury,
  onWithdrawTreasury,
  onClaimTreasuryInterest,
  onPurchaseStationSkin,
  onEquipStationSkin,
  onRunObservatorySweep,
  onPlantHydroponicsCrop,
  onUprootHydroponicsBed,
  onHarvestHydroponicsBed,
  onHarvestAllHydroponics,
  onHouseTerrariumSpecimen,
  onRepodTerrariumSpecimen,
  onRenameTerrariumSpecimen,
  onFeedTerrariumSpecimen,
  onCalibrateTerrariumHabitat,
  onEnrichTerrariumSpecimen,
  onApplyBioNutrientConcentrate,
  onSynthesizeTerrariumRecipe,
  onCollectTerrariumHarvest,
  onCollectAllTerrariumHarvests,
  onHireCrew,
  onAssignCrew,
  onDismissCrew,
  onRefreshCrewApplicants,
  onBoardShip,
  onRenameShip,
  onSetShipLivery,
  onConstructShip,
  onCommissionSystemVessel,
  onBuildDefencePlatform,
  onUpgradeDefencePlatform,
  onRepairDefencePlatform,
  onRepairStation,
  onCancelShipyardJob,
  onRepairShip,
  onInstallUpgrade,
  onRefineMaterial,
  onCancelRefineryJob,
  onTransferShipToWarehouse,
  onOffloadAllToWarehouse,
  onToggleLockItem,
  onTransferWarehouseToShip,
  onTransferStoredSpecimenToShip,
  onFabricateVoidgate,
}) => {
  const [activeDeck, setActiveDeck] = useState<StationDeckId>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveDeck(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (activeDeck !== 'HUB') {
          setActiveDeck('HUB');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, activeDeck, onClose]);

  if (!isOpen) return null;

  const isDocked = state.ship.isDocked;
  const isCapitalSector = isHomeCapitalSector(
    state,
    state.currentGridX,
    state.currentGridY,
  );
  const isFrontierOutpost = isDocked && !isCapitalSector;
  const stationLabel =
    state.ship.dockedStationName ??
    state.homeBase?.stationName ??
    'Frontier Outpost';

  const resolvedDeckOrder = sanitizeStationDeckOrder(deckOrder);
  const unlockedDeckOrder = (
    isFrontierOutpost
      ? (['STORAGE', 'REPAIR_UPGRADE'] as StationDeckLevelId[])
      : resolvedDeckOrder
  ).filter((id) => isStationDeckUnlocked(state, id));
  const effectiveActiveDeck: StationDeckId =
    activeDeck !== 'HUB' &&
    (!isStationDeckUnlocked(state, activeDeck) ||
      (isFrontierOutpost &&
        activeDeck !== 'STORAGE' &&
        activeDeck !== 'REPAIR_UPGRADE'))
      ? 'HUB'
      : activeDeck;
  const currentDeckIndex =
    effectiveActiveDeck !== 'HUB'
      ? unlockedDeckOrder.indexOf(effectiveActiveDeck)
      : -1;
  const currentDeckCode =
    currentDeckIndex >= 0 ? formatStationDeckCode(currentDeckIndex) : null;
  const currentDeckMeta =
    effectiveActiveDeck !== 'HUB' ? DECK_META[effectiveActiveDeck] : null;
  const currentDeckLevel =
    effectiveActiveDeck !== 'HUB'
      ? getStationDeckLevel(state, effectiveActiveDeck)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${stationLabel} Station Interface`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-full sm:max-h-[92dvh] rounded-2xl border border-slate-700/80 bg-ui-base shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden">
        {/* Top Station Header */}
        <header className="px-4 sm:px-5 py-3.5 border-b border-slate-800/90 bg-ui-header/95 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeDeck !== 'HUB' ? (
              <button
                type="button"
                onClick={() => setActiveDeck('HUB')}
                className="px-2.5 py-1.5 rounded-xl border border-slate-700/85 bg-ui-card hover:bg-ui-hover text-slate-200 font-mono text-[11px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                Decks
              </button>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="w-9 h-9 rounded-xl border border-amber-500/40 bg-slate-950 overflow-hidden flex items-center justify-center shrink-0">
                  <img
                    src={homeStationIconSrc}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </div>
                <EmpireEmblemBadge
                  heraldry={state.playerIdentity.heraldry}
                  size="sm"
                  label={`${state.playerIdentity.empireName} emblem`}
                />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-300/90 truncate">
                  {currentDeckMeta && currentDeckCode
                    ? `${stationLabel} · ${currentDeckCode}`
                    : `[${state.playerIdentity.shortCode}] ${state.playerIdentity.empireName} · ${
                        isFrontierOutpost
                          ? 'Claimed Frontier Outpost'
                          : 'Home Capital Station'
                      }`}
                </span>
                {currentDeckLevel > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 font-mono text-[9px] uppercase tracking-wider text-sky-200">
                    Mk {currentDeckLevel === 3 ? 'III' : currentDeckLevel === 2 ? 'II' : 'I'}
                  </span>
                )}
              </div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
                {currentDeckMeta ? currentDeckMeta.label : stationLabel}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-amber-400/40 bg-amber-950/40 font-mono text-[11px] font-semibold text-amber-200 tabular-nums">
              <Coins className="w-3.5 h-3.5 text-amber-300" />
              <span>{formatCredits(state.credits)}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close station interface"
              className="w-9 h-9 rounded-xl border border-slate-700/80 bg-ui-card hover:bg-ui-hover text-slate-300 hover:text-slate-50 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Quick Deck Jump Bar (visible when inside a deck for fast switching) */}
        {effectiveActiveDeck !== 'HUB' && (
          <nav
            aria-label="Station deck switcher"
            className="px-4 sm:px-5 py-2 border-b border-slate-800/80 bg-ui-band/70 flex items-center gap-1.5 overflow-x-auto shrink-0"
          >
            {unlockedDeckOrder.map((deckId) => {
              const meta = DECK_META[deckId];
              const isCurrent = effectiveActiveDeck === deckId;
              return (
                <button
                  key={deckId}
                  type="button"
                  onClick={() => setActiveDeck(deckId)}
                  className={`px-2.5 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    isCurrent
                      ? 'border-sky-400/60 bg-sky-950/60 text-sky-100'
                      : 'border-slate-800 bg-ui-card/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <StationDeckIcon
                    deckId={deckId}
                    className="w-4 h-4 rounded-sm object-cover shrink-0"
                  />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Scrollable Deck Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {effectiveActiveDeck === 'HUB' && isFrontierOutpost && (() => {
            const playerPrimary = resolvePlayerPrimaryColor(state);
            return (
            <div className="space-y-4">
              <div
                className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                style={{
                  borderColor: `${playerPrimary}66`,
                  backgroundColor: `${playerPrimary}14`,
                }}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <EmpireEmblemBadge
                    heraldry={state.playerIdentity.heraldry}
                    size="md"
                    label={`${state.playerIdentity.empireName} emblem`}
                  />
                  <div className="min-w-0">
                    <div
                      className="font-mono text-[10px] uppercase tracking-[0.18em] truncate"
                      style={{ color: state.playerIdentity.heraldry.accentColor }}
                    >
                      [{state.playerIdentity.shortCode}]{' '}
                      {state.playerIdentity.empireName} · Frontier Relay · (
                      {state.currentGridX}, {state.currentGridY})
                    </div>
                    <h3 className="font-display text-lg font-semibold text-slate-100 mt-0.5">
                      {stationLabel}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-xl">
                      Linked to your Capital subspace warehouse. Offload cargo,
                      repair hull damage, or anchor emergency recovery here. Full
                      Refinery, Shipyard, Observatory, and Crew decks remain at
                      your Home Capital.
                    </p>
                  </div>
                </div>
                {state.homeBase && (
                  <button
                    type="button"
                    onClick={() => {
                      onPlotRoute(
                        state.homeBase!.q,
                        state.homeBase!.r,
                        state.homeBase!.stationName,
                      );
                      onClose();
                    }}
                    className="h-10 px-4 rounded-xl border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-display text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-amber-300" />
                    Plot Route to Capital
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveDeck('STORAGE')}
                  className="text-left rounded-2xl border border-amber-500/35 bg-ui-card hover:bg-ui-hover p-4 transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-amber-300 font-display text-sm font-semibold">
                    <Package className="w-4 h-4" />
                    Storage &amp; Cargo Transfer
                  </div>
                  <p className="text-xs text-slate-400">
                    Offload raw ore, ice, gas, and salvage directly into your
                    shared Outpost Warehouse.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDeck('REPAIR_UPGRADE')}
                  className="text-left rounded-2xl border border-emerald-500/35 bg-ui-card hover:bg-ui-hover p-4 transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-emerald-300 font-display text-sm font-semibold">
                    <Wrench className="w-4 h-4" />
                    Hull Repair &amp; Systems Bay
                  </div>
                  <p className="text-xs text-slate-400">
                    Patch structural hull damage and tune onboard ship upgrades
                    before pushing deeper into the frontier.
                  </p>
                </button>
              </div>
            </div>
            );
          })()}

          {effectiveActiveDeck === 'HUB' && !isFrontierOutpost && (
            <StationHubView
              state={state}
              stationLabel={stationLabel}
              deckOrder={resolvedDeckOrder}
              onSelectDeck={(deck) => setActiveDeck(deck)}
              onChangeDeckOrder={(nextOrder) => onChangeDeckOrder?.(nextOrder)}
              onBuildOrUpgradeDeck={(deckId) => onBuildOrUpgradeDeck?.(deckId)}
              onCancelStationBuildJob={(jobId) =>
                onCancelStationBuildJob?.(jobId)
              }
              onSetStationPrimaryColor={(hex) =>
                onSetStationPrimaryColor?.(hex)
              }
              onSetStationDeckColor={(deckId, hex) =>
                onSetStationDeckColor?.(deckId, hex)
              }
              onResetStationColors={() => onResetStationColors?.()}
              onPurchaseStationSkin={(skinId) =>
                onPurchaseStationSkin?.(skinId)
              }
              onEquipStationSkin={(skinId) => onEquipStationSkin?.(skinId)}
            />
          )}

          {effectiveActiveDeck === 'BRIDGE' && (
            <BridgeDeckView
              state={state}
              stationLabel={stationLabel}
              lastFeedback={lastBridgeFeedback}
              onAcceptContract={onAcceptContract}
              onAbandonContract={onAbandonContract}
              onClaimContract={onClaimContract}
              onTogglePinContract={onTogglePinContract}
              onRefreshContracts={onRefreshContracts}
              onPlotRoute={(q, r, label) => {
                onPlotRoute(q, r, label);
                onClose();
              }}
              onDismissSalvageLead={onDismissSalvageLead}
            />
          )}

          {effectiveActiveDeck === 'SHIPYARD' && (
            <div className="space-y-4">
              <ShipyardDeckView
                state={state}
                lastFeedback={lastShipyardFeedback}
                onBoardShip={onBoardShip}
                onRenameShip={onRenameShip}
                onSetShipLivery={onSetShipLivery}
                onConstructShip={onConstructShip}
                onCommissionSystemVessel={onCommissionSystemVessel}
                onCancelShipyardJob={onCancelShipyardJob}
                onOpenRepairUpgrade={() => setActiveDeck('REPAIR_UPGRADE')}
                onOpenRefinery={() =>
                  isStationDeckUnlocked(state, 'REFINERY')
                    ? setActiveDeck('REFINERY')
                    : setActiveDeck('HUB')
                }
              />
              {isHomeCapitalSector(
                state,
                state.currentGridX,
                state.currentGridY,
              ) &&
                onFabricateVoidgate && (
                  <VoidgateAssemblyCard
                    state={state}
                    onFabricateVoidgate={onFabricateVoidgate}
                  />
                )}
            </div>
          )}

          {effectiveActiveDeck === 'REPAIR_UPGRADE' && (
            <RepairUpgradeDeckView
              state={state}
              lastFeedback={lastRepairUpgradeFeedback}
              onRepairShip={onRepairShip}
              onInstallUpgrade={onInstallUpgrade}
              onOpenRefinery={() =>
                isStationDeckUnlocked(state, 'REFINERY')
                  ? setActiveDeck('REFINERY')
                  : setActiveDeck('HUB')
              }
            />
          )}

          {effectiveActiveDeck === 'REFINERY' && (
            <RefineryDeckView
              state={state}
              deckCode={formatStationDeckCode(
                Math.max(0, unlockedDeckOrder.indexOf('REFINERY')),
              )}
              lastFeedback={lastRefineryFeedback}
              onRefineMaterial={onRefineMaterial}
              onCancelRefineryJob={onCancelRefineryJob}
              onOpenRepairUpgrade={() => setActiveDeck('REPAIR_UPGRADE')}
            />
          )}

          {effectiveActiveDeck === 'OBSERVATORY' && (
            <ObservatoryDeckView
              state={state}
              onRunSweep={() => onRunObservatorySweep?.()}
              onPlotRoute={(q, r, label) => {
                onPlotRoute(q, r, label);
                onClose();
              }}
            />
          )}

          {effectiveActiveDeck === 'HYDROPONICS' && (
            <HydroponicsDeckView
              state={state}
              deckCode={formatStationDeckCode(
                Math.max(0, unlockedDeckOrder.indexOf('HYDROPONICS')),
              )}
              lastFeedback={lastHydroponicsFeedback}
              onPlantCrop={(bedIndex, cropId) =>
                onPlantHydroponicsCrop?.(bedIndex, cropId)
              }
              onUprootBed={(bedIndex) => onUprootHydroponicsBed?.(bedIndex)}
              onHarvestBed={(bedIndex) => onHarvestHydroponicsBed?.(bedIndex)}
              onHarvestAllReady={() => onHarvestAllHydroponics?.()}
              onOpenStorage={() => setActiveDeck('STORAGE')}
            />
          )}

          {effectiveActiveDeck === 'BIO_TERRARIUM' && (
            <BioTerrariumDeckView
              state={state}
              deckCode={formatStationDeckCode(
                Math.max(0, unlockedDeckOrder.indexOf('BIO_TERRARIUM')),
              )}
              lastFeedback={lastTerrariumFeedback}
              onHouseSpecimen={(source, preferredSlotIndex) =>
                onHouseTerrariumSpecimen?.(source, preferredSlotIndex)
              }
              onRepodSpecimen={(slotIndex, destination) =>
                onRepodTerrariumSpecimen?.(slotIndex, destination)
              }
              onRenameSpecimen={(slotIndex, nickname) =>
                onRenameTerrariumSpecimen?.(slotIndex, nickname)
              }
              onFeedSpecimen={(slotIndex, requestedItemId) =>
                onFeedTerrariumSpecimen?.(slotIndex, requestedItemId)
              }
              onCalibrateHabitat={(slotIndex) =>
                onCalibrateTerrariumHabitat?.(slotIndex)
              }
              onEnrichSpecimen={(slotIndex) =>
                onEnrichTerrariumSpecimen?.(slotIndex)
              }
              onApplyConcentrate={(slotIndex) =>
                onApplyBioNutrientConcentrate?.(slotIndex)
              }
              onSynthesizeRecipe={(recipeId) =>
                onSynthesizeTerrariumRecipe?.(recipeId)
              }
              onCollectHarvest={(slotIndex) =>
                onCollectTerrariumHarvest?.(slotIndex)
              }
              onCollectAllHarvests={() => onCollectAllTerrariumHarvests?.()}
              onOpenShipyard={() =>
                isStationDeckUnlocked(state, 'SHIPYARD')
                  ? setActiveDeck('SHIPYARD')
                  : setActiveDeck('HUB')
              }
            />
          )}

          {effectiveActiveDeck === 'POWER_CORE' && (
            <PowerCoreDeckView
              state={state}
              onSetPowerAllocation={(target, pips) =>
                onSetPowerAllocation?.(target, pips)
              }
              onResetPowerAllocation={() => onResetPowerAllocation?.()}
            />
          )}

          {effectiveActiveDeck === 'CREW_QUARTERS' && (
            <CrewQuartersDeckView
              state={state}
              onHireCrew={(id) => onHireCrew?.(id)}
              onAssignCrew={(id, deck) => onAssignCrew?.(id, deck)}
              onDismissCrew={(id) => onDismissCrew?.(id)}
              onRefreshApplicants={() => onRefreshCrewApplicants?.()}
            />
          )}

          {effectiveActiveDeck === 'DEFENCE' && (
            <DefenceDeckView
              state={state}
              onBuildDefencePlatform={(slotIndex) =>
                onBuildDefencePlatform?.(slotIndex)
              }
              onUpgradeDefencePlatform={(platformId) =>
                onUpgradeDefencePlatform?.(platformId)
              }
              onRepairDefencePlatform={(platformId) =>
                onRepairDefencePlatform?.(platformId)
              }
              onRepairStation={() => onRepairStation?.()}
              onCommissionPatrol={() => onCommissionSystemVessel?.('PATROL')}
            />
          )}

          {effectiveActiveDeck === 'STORAGE' && (
            <StorageDeckView
              state={state}
              lastTransferFeedback={lastTransferFeedback}
              onTransferShipToWarehouse={onTransferShipToWarehouse}
              onOffloadAllToWarehouse={onOffloadAllToWarehouse}
              onToggleLockItem={onToggleLockItem}
              onTransferWarehouseToShip={onTransferWarehouseToShip}
              onTransferStoredSpecimenToShip={onTransferStoredSpecimenToShip}
            />
          )}

          {effectiveActiveDeck === 'TREASURY' && (
            <TreasuryDeckView
              state={state}
              onDepositTreasury={onDepositTreasury ?? (() => {})}
              onWithdrawTreasury={onWithdrawTreasury ?? (() => {})}
              onClaimTreasuryInterest={onClaimTreasuryInterest ?? (() => {})}
            />
          )}
        </div>
      </div>
    </div>
  );
};
