import React, { useEffect, useState } from 'react';
import {
  Anchor,
  ChevronLeft,
  Compass,
  Flame,
  Package,
  Rocket,
  Wrench,
  X,
} from 'lucide-react';
import {
  ShipHullType,
  ShipUpgradeSlotId,
  UniverseState,
} from '../../types/universe';
import { BridgeDeckView } from './BridgeDeckView';
import {
  RefineryDeckView,
  RefineryFeedback,
} from './RefineryDeckView';
import {
  RepairUpgradeDeckView,
  RepairUpgradeFeedback,
} from './RepairUpgradeDeckView';
import { ShipyardDeckView, ShipyardFeedback } from './ShipyardDeckView';
import { StationDeckId, StationHubView } from './StationHubView';
import {
  StorageDeckView,
  StorageTransferFeedback,
} from './StorageDeckView';

export type OutpostTab = StationDeckId;
export type {
  RefineryFeedback,
  RepairUpgradeFeedback,
  ShipyardFeedback,
  StorageTransferFeedback,
};

export interface StationModalProps {
  isOpen: boolean;
  initialTab?: OutpostTab;
  state: UniverseState;
  lastTransferFeedback?: StorageTransferFeedback | null;
  lastRefineryFeedback?: RefineryFeedback | null;
  lastRepairUpgradeFeedback?: RepairUpgradeFeedback | null;
  lastShipyardFeedback?: ShipyardFeedback | null;
  onClose: () => void;
  onBoardShip: (shipId: string) => void;
  onRenameShip: (shipId: string, newName: string) => void;
  onConstructShip: (hullType: ShipHullType) => void;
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
  onTransferWarehouseToShip: (
    itemId: string,
    quantity: number | 'ALL',
  ) => void;
  onUndock: () => void;
}

const DECK_META: Record<
  Exclude<StationDeckId, 'HUB'>,
  {
    code: string;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  BRIDGE: {
    code: 'DECK 01',
    label: 'Command Bridge',
    shortLabel: 'Bridge',
    icon: Compass,
  },
  SHIPYARD: {
    code: 'DECK 02',
    label: 'Shipyard Hangar',
    shortLabel: 'Shipyard',
    icon: Rocket,
  },
  REPAIR_UPGRADE: {
    code: 'DECK 03',
    label: 'Repair & Upgrade Bay',
    shortLabel: 'Repair / Mod',
    icon: Wrench,
  },
  REFINERY: {
    code: 'DECK 04',
    label: 'Refinery & Processing',
    shortLabel: 'Refinery',
    icon: Flame,
  },
  STORAGE: {
    code: 'DECK 05',
    label: 'Storage Bays',
    shortLabel: 'Storage',
    icon: Package,
  },
};

const QUICK_DECK_ORDER: readonly Exclude<StationDeckId, 'HUB'>[] = [
  'BRIDGE',
  'SHIPYARD',
  'REPAIR_UPGRADE',
  'REFINERY',
  'STORAGE',
];

export const StationModal: React.FC<StationModalProps> = ({
  isOpen,
  initialTab = 'HUB',
  state,
  lastTransferFeedback = null,
  lastRefineryFeedback = null,
  lastRepairUpgradeFeedback = null,
  lastShipyardFeedback = null,
  onClose,
  onBoardShip,
  onRenameShip,
  onConstructShip,
  onCancelShipyardJob,
  onRepairShip,
  onInstallUpgrade,
  onRefineMaterial,
  onCancelRefineryJob,
  onTransferShipToWarehouse,
  onOffloadAllToWarehouse,
  onTransferWarehouseToShip,
  onUndock,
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
  const stationLabel =
    state.ship.dockedStationName ??
    state.homeBase?.stationName ??
    'Frontier Outpost';

  const currentDeckMeta = activeDeck !== 'HUB' ? DECK_META[activeDeck] : null;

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
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-slate-700/80 bg-ui-base shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden">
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
              <div className="w-9 h-9 rounded-xl border border-amber-500/40 bg-amber-950/50 text-amber-300 flex items-center justify-center shrink-0">
                <Anchor className="w-4 h-4" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-300/90">
                  {currentDeckMeta
                    ? `${stationLabel} · ${currentDeckMeta.code}`
                    : 'Frontier Outpost Station'}
                </span>
                {isDocked && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 font-mono text-[9px] uppercase tracking-wider text-emerald-300">
                    Docked
                  </span>
                )}
              </div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
                {currentDeckMeta ? currentDeckMeta.label : stationLabel}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isDocked && (
              <button
                type="button"
                onClick={() => {
                  onUndock();
                  onClose();
                }}
                className="px-3 py-1.5 rounded-xl border border-amber-500/45 bg-amber-950/45 hover:bg-amber-900/60 text-amber-200 font-mono text-[10.5px] uppercase tracking-wider cursor-pointer transition-colors"
              >
                Undock
              </button>
            )}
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
        {activeDeck !== 'HUB' && (
          <nav
            aria-label="Station deck switcher"
            className="px-4 sm:px-5 py-2 border-b border-slate-800/80 bg-ui-band/70 flex items-center gap-1.5 overflow-x-auto shrink-0"
          >
            {QUICK_DECK_ORDER.map((deckId) => {
              const meta = DECK_META[deckId];
              const Icon = meta.icon;
              const isCurrent = activeDeck === deckId;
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
                  <Icon className="w-3.5 h-3.5" />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Scrollable Deck Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeDeck === 'HUB' && (
            <StationHubView
              state={state}
              stationLabel={stationLabel}
              onSelectDeck={(deck) => setActiveDeck(deck)}
            />
          )}

          {activeDeck === 'BRIDGE' && (
            <BridgeDeckView state={state} stationLabel={stationLabel} />
          )}

          {activeDeck === 'SHIPYARD' && (
            <ShipyardDeckView
              state={state}
              lastFeedback={lastShipyardFeedback}
              onBoardShip={onBoardShip}
              onRenameShip={onRenameShip}
              onConstructShip={onConstructShip}
              onCancelShipyardJob={onCancelShipyardJob}
              onOpenRepairUpgrade={() => setActiveDeck('REPAIR_UPGRADE')}
              onOpenRefinery={() => setActiveDeck('REFINERY')}
            />
          )}

          {activeDeck === 'REPAIR_UPGRADE' && (
            <RepairUpgradeDeckView
              state={state}
              lastFeedback={lastRepairUpgradeFeedback}
              onRepairShip={onRepairShip}
              onInstallUpgrade={onInstallUpgrade}
              onOpenRefinery={() => setActiveDeck('REFINERY')}
            />
          )}

          {activeDeck === 'REFINERY' && (
            <RefineryDeckView
              state={state}
              lastFeedback={lastRefineryFeedback}
              onRefineMaterial={onRefineMaterial}
              onCancelRefineryJob={onCancelRefineryJob}
              onOpenRepairUpgrade={() => setActiveDeck('REPAIR_UPGRADE')}
            />
          )}

          {activeDeck === 'STORAGE' && (
            <StorageDeckView
              state={state}
              lastTransferFeedback={lastTransferFeedback}
              onTransferShipToWarehouse={onTransferShipToWarehouse}
              onOffloadAllToWarehouse={onOffloadAllToWarehouse}
              onTransferWarehouseToShip={onTransferWarehouseToShip}
            />
          )}
        </div>
      </div>
    </div>
  );
};
