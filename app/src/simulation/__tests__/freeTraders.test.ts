import { describe, expect, it } from 'vitest';
import {
  buyFromFreeTrader,
  createInitialFreeTraders,
  FREE_TRADER_COUNT,
  FREE_TRADER_HAIL_RANGE,
  FREE_TRADER_MIN_RING,
  getNearestHailableFreeTrader,
  getTraderSellPriceForItem,
  sanitizeFreeTraders,
  sellToFreeTrader,
  tickFreeTraders,
} from '../freeTraders';
import { createUniverseState, undockShip } from '../engine';
import { createDefaultGalaxyConfig } from '../galaxyConfig';
import { hexDistance } from '../hexMath';
import { START_GRID_X, START_GRID_Y } from '../orbitalMath';
import { addItemToShipHold } from '../inventory';
import { getActiveOwnedShip } from '../ships';

describe('Free Trader Roaming NPC System', () => {
  it('spawns rare Free Traders deterministically in distant frontier rings with product', () => {
    const seed = 'FREE-TRADER-GALAXY-1';
    const cfg = createDefaultGalaxyConfig(seed);
    const tradersA = createInitialFreeTraders(seed, cfg);
    const tradersB = createInitialFreeTraders(seed, cfg);

    expect(tradersA).toHaveLength(FREE_TRADER_COUNT);
    expect(tradersA).toEqual(tradersB);

    for (const trader of tradersA) {
      const dist = hexDistance(
        START_GRID_X,
        START_GRID_Y,
        trader.gridX,
        trader.gridY,
      );
      expect(dist).toBeGreaterThanOrEqual(FREE_TRADER_MIN_RING);
      expect(trader.forSale.length).toBeGreaterThanOrEqual(3);
      expect(trader.wantedItems.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('travels autonomously across hex boundaries and refreshes cargo on sector hop', () => {
    const seed = 'FREE-TRADER-TRAVEL-2';
    const cfg = createDefaultGalaxyConfig(seed);
    let traders = createInitialFreeTraders(seed, cfg);
    const initial = traders[0];
    const startQ = initial.gridX;
    const startR = initial.gridY;

    // Force loiter to expire quickly so trader departs and crosses hex edge
    traders = traders.map((t, idx) =>
      idx === 0 ? { ...t, loiterRemaining: 0.2 } : t,
    );

    const ctx = {
      globalSeed: seed,
      galaxyConfig: cfg,
      playerGridX: START_GRID_X,
      playerGridY: START_GRID_Y,
      playerX: 0,
      playerY: 0,
    };

    // Simulate ~70 seconds in 0.5s steps so the freighter transits to the 20,000 u hex edge and warps
    for (let i = 0; i < 140; i++) {
      traders = tickFreeTraders(traders, ctx, 0.5);
    }

    const moved = traders[0];
    expect(moved.hopsCompleted).toBeGreaterThanOrEqual(1);
    expect(moved.gridX !== startQ || moved.gridY !== startR).toBe(true);
    expect(moved.forSale.length).toBeGreaterThanOrEqual(3);
  });

  it('holds station when the player is within hail range', () => {
    const seed = 'FREE-TRADER-HOLD-3';
    const cfg = createDefaultGalaxyConfig(seed);
    const traders = createInitialFreeTraders(seed, cfg);
    const target = traders[0];

    const ticked = tickFreeTraders(
      traders,
      {
        globalSeed: seed,
        galaxyConfig: cfg,
        playerGridX: target.gridX,
        playerGridY: target.gridY,
        playerX: target.x + 250,
        playerY: target.y,
      },
      10,
    );

    // Loiter timer should not tick down while player is in hail range
    expect(ticked[0].loiterRemaining).toBe(target.loiterRemaining);
    expect(ticked[0].gridX).toBe(target.gridX);
    expect(ticked[0].gridY).toBe(target.gridY);
  });

  it('supports buying finite stock and selling cargo with wanted premiums', () => {
    let state = undockShip(createUniverseState('FREE-TRADER-TRADE-4'));
    const trader = state.freeTraders[0];
    const stockItem = trader.forSale[0];
    const wantedItem = trader.wantedItems[0];

    // Place player right beside the Free Trader with sufficient credits and wanted cargo
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const { nextCargo } = addItemToShipHold(
      activeShip.cargo,
      6,
      wantedItem.itemId,
      2,
    );

    state = {
      ...state,
      credits: 10000,
      currentGridX: trader.gridX,
      currentGridY: trader.gridY,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
      ship: {
        ...state.ship,
        x: trader.x + 200,
        y: trader.y,
      },
    };

    const hailable = getNearestHailableFreeTrader(state);
    expect(hailable).not.toBeNull();
    expect(hailable?.trader.id).toBe(trader.id);
    expect(hailable!.distance).toBeLessThanOrEqual(FREE_TRADER_HAIL_RANGE);

    // Buy 1 unit of stockItem
    const buyRes = buyFromFreeTrader(state, trader.id, stockItem.itemId, 1);
    expect(buyRes.result.success).toBe(true);
    expect(buyRes.nextState.credits).toBe(10000 - stockItem.unitPrice);

    const updatedTrader = buyRes.nextState.freeTraders.find(
      (t) => t.id === trader.id,
    )!;
    const remainingStock =
      updatedTrader.forSale.find((s) => s.itemId === stockItem.itemId)
        ?.quantity ?? 0;
    expect(remainingStock).toBe(stockItem.quantity - 1);

    // Sell 2 units of wantedItem at premium rate
    const quote = getTraderSellPriceForItem(updatedTrader, wantedItem.itemId);
    expect(quote.isWanted).toBe(true);
    const sellRes = sellToFreeTrader(
      buyRes.nextState,
      trader.id,
      wantedItem.itemId,
      2,
    );
    expect(sellRes.result.success).toBe(true);
    expect(sellRes.result.creditsDelta).toBe(quote.unitPrice * 2);
    expect(sellRes.nextState.credits).toBe(
      buyRes.nextState.credits + quote.unitPrice * 2,
    );
  });

  it('sanitizes missing or malformed saved Free Traders cleanly', () => {
    const seed = 'FREE-TRADER-SANITIZE-5';
    const cfg = createDefaultGalaxyConfig(seed);
    const restored = sanitizeFreeTraders(undefined, seed, cfg);
    expect(restored).toHaveLength(FREE_TRADER_COUNT);
  });
});
