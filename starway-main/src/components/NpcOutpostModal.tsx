import React, { useMemo, useState } from 'react';
import {
  Coins,
  FileText,
  Package,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatCredits,
  getNpcOutpostRepairQuote,
} from '../simulation/engine';
import {
  getNpcOutpostBuyPrice,
  getNpcOutpostSellPrice,
  getNpcPersonalitySpec,
  getNpcStandingTierSpec,
} from '../simulation/npcFactions';
import {
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
} from '../simulation/inventory';
import {
  formatNpcOutpostGreeting,
  formatTransponderShipName,
} from '../simulation/identity';
import { getActiveOwnedShip } from '../simulation/ships';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { UniverseState } from '../types/universe';
import { EmpireEmblemBadge } from './galaxySetup/EmpireEmblemBadge';
import { InventoryCategoryIcon } from './shared/InventoryCategoryIcon';

export interface NpcOutpostModalProps {
  isOpen: boolean;
  factionId: string | null;
  state: UniverseState;
  feedbackMessage: string | null;
  onClose: () => void;
  onRepairHull: (factionId: string) => void;
  onBuySupply: (factionId: string, itemId: string, quantity: number) => void;
  onSellCargo: (factionId: string, itemId: string, quantity: number) => void;
  onFulfillContract: (factionId: string, contractId: string) => void;
}

export const NpcOutpostModal: React.FC<NpcOutpostModalProps> = ({
  isOpen,
  factionId,
  state,
  feedbackMessage,
  onClose,
  onRepairHull,
  onBuySupply,
  onSellCargo,
  onFulfillContract,
}) => {
  const [tab, setTab] = useState<'SERVICES' | 'SELL' | 'CONTRACTS'>('SERVICES');
  useEscapeKey(isOpen && factionId !== null, onClose);

  const faction = useMemo(
    () =>
      factionId
        ? (state.npcFactions ?? []).find((f) => f.id === factionId) ?? null
        : null,
    [state.npcFactions, factionId],
  );

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);

  const playerSellableItems = useMemo(() => {
    if (!faction) return [];
    const counts = new Map<string, number>();
    for (const slot of activeShip.cargo) {
      counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.quantity);
    }
    return Array.from(counts.entries())
      .map(([itemId, quantity]) => {
        const def = getInventoryItemDef(itemId);
        const { unitPrice, isWanted } = getNpcOutpostSellPrice(faction, itemId);
        return {
          itemId,
          name: def?.name ?? itemId,
          category: def?.category ?? 'RAW_ORE',
          quantity,
          unitPrice,
          isWanted,
        };
      })
      .sort((a, b) => {
        if (a.isWanted !== b.isWanted) return a.isWanted ? -1 : 1;
        return b.unitPrice - a.unitPrice;
      });
  }, [activeShip.cargo, faction]);

  if (!isOpen || !faction) return null;

  const personalitySpec = getNpcPersonalitySpec(faction.personality);
  const standing = faction.standing ?? 0;
  const standingSpec = getNpcStandingTierSpec(standing);
  const standingPct = Math.max(0, Math.min(100, ((standing + 100) / 200) * 100));
  const cargoSlots = getShipCargoCapacity(activeShip);
  const repairQuote = getNpcOutpostRepairQuote(
    state.ship.hull,
    state.ship.maxHull,
    standing,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-md"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border bg-[#070D19]/96 shadow-2xl overflow-hidden text-slate-100"
        style={{ borderColor: `${faction.colorHex}66` }}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-slate-800/90"
          style={{
            background: `linear-gradient(90deg, rgba(${faction.colorRgb}, 0.22), #0A1222 70%)`,
          }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <ShieldCheck
                className="w-4 h-4 shrink-0"
                style={{ color: faction.colorHex }}
              />
              <span
                className="font-mono text-[10.5px] uppercase tracking-widest"
                style={{ color: faction.colorHex }}
              >
                {personalitySpec.label} · {faction.claimedCoords.length}{' '}
                {faction.claimedCoords.length === 1 ? 'Sector' : 'Sectors'}{' '}
                Claimed
              </span>
              <span
                className="px-1.5 py-0.5 rounded border font-mono text-[9.5px] uppercase tracking-wider"
                style={{
                  borderColor: `${standingSpec.colorHex}66`,
                  backgroundColor: `${standingSpec.colorHex}1F`,
                  color: standingSpec.colorHex,
                }}
              >
                {standingSpec.label} ({standing >= 0 ? `+${standing}` : standing})
              </span>
            </div>
            <h2 className="mt-0.5 text-base sm:text-lg font-semibold tracking-tight text-slate-100 truncate">
              {faction.outpost.stationName}{' '}
              <span className="font-mono text-xs font-normal text-slate-400">
                · {faction.name}
              </span>
            </h2>
            <p className="text-xs text-slate-300/90 mt-1 italic">
              &ldquo;{formatNpcOutpostGreeting(faction.greeting, state.playerIdentity)}&rdquo;
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="w-28 h-1.5 rounded-full bg-slate-800/90 overflow-hidden shrink-0">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${standingPct}%`,
                    backgroundColor: standingSpec.colorHex,
                  }}
                />
              </div>
              <span className="font-mono text-[10.5px] text-slate-400">
                {standingSpec.perkSummary}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close NPC Outpost console"
            className="p-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar */}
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
              onClick={() => setTab('SERVICES')}
              className={`px-2.5 py-1 rounded-md border text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                tab === 'SERVICES'
                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700/70 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <ShoppingBag className="w-3 h-3" />
                Dock &amp; Supplies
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
                Sell Cargo ({playerSellableItems.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('CONTRACTS')}
              className={`px-2.5 py-1 rounded-md border text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                tab === 'CONTRACTS'
                  ? 'border-purple-400/70 bg-purple-500/20 text-purple-200'
                  : 'border-slate-700/70 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <FileText className="w-3 h-3" />
                Envoy Desk ({(faction.contracts ?? []).length})
              </span>
            </button>
          </div>
        </div>

        {feedbackMessage && (
          <div className="px-4 py-1.5 bg-sky-950/50 border-b border-sky-500/30 font-mono text-[11px] text-sky-200">
            {feedbackMessage}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!standingSpec.allowDockingServices ? (
            <div className="p-5 rounded-xl border border-rose-500/45 bg-rose-950/35 text-center space-y-2">
              <div className="font-mono text-xs uppercase tracking-widest text-rose-300">
                Docking Clearance Revoked · Hostile Standing ({standing})
              </div>
              <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                {faction.name} refuses repair and trade services to hostile
                vessels. Destroy raiders inside their claimed sectors to rebuild
                standing.
              </p>
            </div>
          ) : tab === 'CONTRACTS' ? (
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                Active Requisitions · Complete all to rotate new orders
              </div>
              {(faction.contracts ?? []).length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-400">
                  No active envoy requisitions available right now.
                </div>
              ) : (
                (faction.contracts ?? []).map((contract) => {
                  const def = getInventoryItemDef(contract.itemId);
                  const owned = activeShip.cargo.reduce(
                    (sum, s) =>
                      s.itemId === contract.itemId ? sum + s.quantity : sum,
                    0,
                  );
                  const canDeliver = owned >= contract.quantity;
                  return (
                    <div
                      key={contract.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-800/90 bg-slate-900/65"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <InventoryCategoryIcon
                          category={def?.category ?? 'RAW_ORE'}
                          color={def?.accentColor ?? '#A855F7'}
                          itemId={contract.itemId}
                          className="w-5 h-5"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {contract.title}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                            Deliver{' '}
                            <span
                              className={
                                canDeliver ? 'text-emerald-300' : 'text-amber-200'
                              }
                            >
                              {owned}/{contract.quantity}× {def?.name ?? contract.itemId}
                            </span>{' '}
                            · +{formatCredits(contract.rewardCredits)} ·{' '}
                            <span className="text-purple-300">
                              +{contract.rewardStanding} Standing
                            </span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canDeliver}
                        onClick={() =>
                          onFulfillContract(faction.id, contract.id)
                        }
                        className="px-3.5 py-1.5 rounded-md border border-purple-400/60 bg-purple-500/20 hover:bg-purple-500/30 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-xs text-purple-100 transition-colors cursor-pointer shrink-0"
                      >
                        Deliver
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          ) : tab === 'SERVICES' ? (
            <>
              {/* Emergency Hull Repair */}
              <div className="p-3.5 rounded-lg border border-slate-800/90 bg-slate-900/70 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                    <Wrench className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-100">
                      Frontier Hull Repair
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      Hull: {Math.round(state.ship.hull)} /{' '}
                      {Math.round(state.ship.maxHull)} ·{' '}
                      {repairQuote.missingHull > 0
                        ? `Cost: ${formatCredits(repairQuote.creditCost)}`
                        : 'Hull integrity nominal'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={
                    repairQuote.missingHull <= 0 ||
                    state.credits < repairQuote.creditCost
                  }
                  onClick={() => onRepairHull(faction.id)}
                  className="px-3.5 py-1.5 rounded-md border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-xs text-emerald-100 transition-colors cursor-pointer"
                >
                  {repairQuote.missingHull > 0
                    ? `Repair (${formatCredits(repairQuote.creditCost)})`
                    : 'Full Hull'}
                </button>
              </div>

              {/* Local Supplies */}
              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Outpost Supply Stock
                </div>
                {faction.supplies.length === 0 ? (
                  <div className="py-6 text-center text-sm text-slate-400">
                    Outpost supply stores are currently depleted.
                  </div>
                ) : (
                  faction.supplies.map((stock) => {
                    const def = getInventoryItemDef(stock.itemId);
                    const effectivePrice = getNpcOutpostBuyPrice(
                      faction,
                      stock.unitPrice,
                    );
                    const freeCap = getShipFreeCapacityForItem(
                      activeShip.cargo,
                      cargoSlots,
                      stock.itemId,
                    );
                    const canBuy =
                      state.credits >= effectivePrice &&
                      freeCap >= 1 &&
                      stock.quantity >= 1;
                    return (
                      <div
                        key={stock.itemId}
                        className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-800/90 bg-slate-900/60"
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
                              Stock:{' '}
                              <span className="text-amber-200">
                                {stock.quantity}
                              </span>{' '}
                              · {formatCredits(effectivePrice)} / unit
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() =>
                            onBuySupply(faction.id, stock.itemId, 1)
                          }
                          className="px-3 py-1.5 rounded-md border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-xs text-amber-100 transition-colors cursor-pointer"
                        >
                          Buy 1
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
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
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-slate-100 truncate">
                        {item.name}
                      </span>
                      {item.isWanted && (
                        <span className="px-1.5 py-0.5 rounded border border-emerald-400/50 bg-emerald-500/15 font-mono text-[9.5px] uppercase tracking-wider text-emerald-200">
                          Wanted +25%
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      In Hold:{' '}
                      <span className="text-sky-200">{item.quantity}</span> ·
                      Pays {formatCredits(item.unitPrice)} / unit
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSellCargo(faction.id, item.itemId, 1)}
                    className="px-3 py-1.5 rounded-md border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 font-mono text-xs text-emerald-100 transition-colors cursor-pointer"
                  >
                    Sell 1
                  </button>
                  {item.quantity > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onSellCargo(faction.id, item.itemId, item.quantity)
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
