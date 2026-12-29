import React, { useMemo, useState } from 'react';
import { Coins, Package, Radio, ShoppingBag, TrendingUp, X } from 'lucide-react';
import {
  formatCredits,
  getTraderSellPriceForItem,
} from '../simulation/engine';
import {
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
} from '../simulation/inventory';
import {
  formatFreeTraderGreeting,
  formatTransponderShipName,
} from '../simulation/identity';
import { getActiveOwnedShip } from '../simulation/ships';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { UniverseState } from '../types/universe';
import { EmpireEmblemBadge } from './galaxySetup/EmpireEmblemBadge';
import { InventoryCategoryIcon } from './shared/InventoryCategoryIcon';

export interface FreeTraderModalProps {
  isOpen: boolean;
  traderId: string | null;
  state: UniverseState;
  feedbackMessage: string | null;
  onClose: () => void;
  onBuyItem: (traderId: string, itemId: string, quantity: number) => void;
  onSellItem: (traderId: string, itemId: string, quantity: number) => void;
}

export const FreeTraderModal: React.FC<FreeTraderModalProps> = ({
  isOpen,
  traderId,
  state,
  feedbackMessage,
  onClose,
  onBuyItem,
  onSellItem,
}) => {
  const [tab, setTab] = useState<'BUY' | 'SELL'>('BUY');
  useEscapeKey(isOpen && traderId !== null, onClose);

  const trader = useMemo(
    () =>
      traderId
        ? state.freeTraders.find((t) => t.id === traderId) ?? null
        : null,
    [state.freeTraders, traderId],
  );

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

  // Consolidate active ship cargo by itemId for clean selling
  const playerSellableItems = useMemo(() => {
    if (!trader) return [];
    const counts = new Map<string, number>();
    for (const slot of activeShip.cargo) {
      counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.quantity);
    }
    return Array.from(counts.entries())
      .map(([itemId, quantity]) => {
        const def = getInventoryItemDef(itemId);
        const quote = getTraderSellPriceForItem(trader, itemId);
        return {
          itemId,
          name: def?.name ?? itemId,
          category: def?.category ?? 'RAW_ORE',
          quantity,
          unitPrice: quote.unitPrice,
          isWanted: quote.isWanted,
          premiumMultiplier: quote.premiumMultiplier,
        };
      })
      .sort((a, b) => Number(b.isWanted) - Number(a.isWanted) || b.unitPrice - a.unitPrice);
  }, [activeShip.cargo, trader]);

  if (!isOpen || !trader) return null;

  const cargoSlots = getShipCargoCapacity(activeShip);

  const staySecs = Math.max(0, Math.round(trader.loiterRemaining));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-md"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-amber-500/35 bg-[#070D19]/96 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-slate-800/90 bg-gradient-to-r from-amber-950/35 via-[#0A1222] to-emerald-950/25">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" />
              <span className="font-mono text-[10.5px] uppercase tracking-widest text-emerald-300">
                Subspace Comms · Free Trader
              </span>
            </div>
            <h2 className="mt-0.5 text-base sm:text-lg font-semibold tracking-tight text-amber-100 truncate">
              {trader.shipName}{' '}
              <span className="font-mono text-xs font-normal text-amber-400/90">
                ({trader.callsign})
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {trader.captainName} · Next leg: ({trader.destinationQ},{' '}
              {trader.destinationR}) ·{' '}
              {trader.activity === 'LOITERING'
                ? `Holding ~${staySecs}s`
                : 'In transit (holding for hail)'}
            </p>
            <p className="text-xs text-slate-300/90 mt-1 italic">
              &ldquo;{formatFreeTraderGreeting(trader.captainName, state.playerIdentity)}&rdquo;
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Free Trader comms"
            className="p-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar: Credits & Cargo */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-800/80 bg-slate-950/50 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-slate-200 min-w-0 max-w-[180px] sm:max-w-none">
              <EmpireEmblemBadge
                heraldry={state.playerIdentity.heraldry}
                size="xs"
              />
              <span className="truncate">
                {formatTransponderShipName(
                  state.playerIdentity,
                  activeShip.customName,
                )}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Coins className="w-3.5 h-3.5" />
              {formatCredits(state.credits)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-300">
              <Package className="w-3.5 h-3.5" />
              Hold {activeShip.cargo.length}/{cargoSlots} slots
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('BUY')}
              className={`px-2.5 py-1 rounded-md border text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                tab === 'BUY'
                  ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700/70 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <ShoppingBag className="w-3 h-3" />
                Buy Cargo ({trader.forSale.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('SELL')}
              className={`px-2.5 py-1 rounded-md border text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                tab === 'SELL'
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700/70 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <TrendingUp className="w-3 h-3" />
                Sell Hold ({playerSellableItems.length})
              </span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedbackMessage && (
          <div className="px-4 py-1.5 bg-sky-950/50 border-b border-sky-500/30 font-mono text-[11px] text-sky-200">
            {feedbackMessage}
          </div>
        )}

        {/* High-Demand Banner */}
        {trader.wantedItems.length > 0 && (
          <div className="px-4 py-2 bg-emerald-950/25 border-b border-emerald-500/20 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-mono uppercase tracking-wider text-emerald-300 mr-1">
              Paying Premium:
            </span>
            {trader.wantedItems.map((w) => {
              const def = getInventoryItemDef(w.itemId);
              const pct = Math.round((w.premiumMultiplier - 1) * 100);
              return (
                <span
                  key={w.itemId}
                  className="px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 font-mono text-[10px] text-emerald-200"
                >
                  {def?.name ?? w.itemId} +{pct}%
                </span>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {tab === 'BUY' ? (
            trader.forSale.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                This trader&apos;s manifest is sold out. They will restock on
                future frontier legs.
              </div>
            ) : (
              trader.forSale.map((stock) => {
                const def = getInventoryItemDef(stock.itemId);
                const freeCap = getShipFreeCapacityForItem(
                  activeShip.cargo,
                  cargoSlots,
                  stock.itemId,
                );
                const canAfford1 = state.credits >= stock.unitPrice;
                const canBuy1 = canAfford1 && freeCap >= 1 && stock.quantity >= 1;
                const maxAffordable = Math.floor(state.credits / stock.unitPrice);
                const maxBatch = Math.min(stock.quantity, freeCap, maxAffordable);

                return (
                  <div
                    key={stock.itemId}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-800/90 bg-slate-900/65"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <InventoryCategoryIcon
                        category={def?.category ?? 'REFINED_MATERIAL'}
                        color={def?.accentColor ?? '#F59E0B'}
                        itemId={stock.itemId}
                        className="w-5 h-5"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {def?.name ?? stock.itemId}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          Stock: <span className="text-amber-200">{stock.quantity}</span>{' '}
                          · {formatCredits(stock.unitPrice)} / unit
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canBuy1}
                        onClick={() => onBuyItem(trader.id, stock.itemId, 1)}
                        className="px-3 py-1.5 rounded-md border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-xs text-amber-100 transition-colors cursor-pointer"
                      >
                        Buy 1
                      </button>
                      {maxBatch > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onBuyItem(trader.id, stock.itemId, maxBatch)
                          }
                          className="px-3 py-1.5 rounded-md border border-emerald-400/55 bg-emerald-500/15 hover:bg-emerald-500/25 font-mono text-xs text-emerald-100 transition-colors cursor-pointer"
                        >
                          Buy {maxBatch}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : playerSellableItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Your active ship&apos;s cargo hold is empty.
            </div>
          ) : (
            playerSellableItems.map((item) => (
              <div
                key={item.itemId}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-800/90 bg-slate-900/65"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <InventoryCategoryIcon
                    category={item.category}
                    color={getInventoryItemDef(item.itemId)?.accentColor ?? '#38BDF8'}
                    itemId={item.itemId}
                    className="w-5 h-5"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100 truncate">
                        {item.name}
                      </span>
                      {item.isWanted && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[9.5px] uppercase text-emerald-300">
                          Wanted
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      In Hold: <span className="text-sky-200">{item.quantity}</span>{' '}
                      · Pays {formatCredits(item.unitPrice)} / unit
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSellItem(trader.id, item.itemId, 1)}
                    className="px-3 py-1.5 rounded-md border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 font-mono text-xs text-emerald-100 transition-colors cursor-pointer"
                  >
                    Sell 1
                  </button>
                  {item.quantity > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onSellItem(trader.id, item.itemId, item.quantity)
                      }
                      className="px-3 py-1.5 rounded-md border border-sky-400/55 bg-sky-500/15 hover:bg-sky-500/25 font-mono text-xs text-sky-100 transition-colors cursor-pointer"
                    >
                      Sell All ({item.quantity})
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
