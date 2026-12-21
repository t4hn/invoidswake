import type { HexDirection } from './common';
import type { ShipHullType } from './ship';

export type FreeTraderActivity = 'TRANSITING' | 'LOITERING';

export interface FreeTraderStockItem {
  itemId: string;
  quantity: number;
  unitPrice: number;
}

export interface FreeTraderWantedItem {
  itemId: string;
  /** Credit multiplier over base value (e.g. 1.35 = +35% premium). */
  premiumMultiplier: number;
}

export interface FreeTraderVessel {
  id: string;
  callsign: string;
  shipName: string;
  captainName: string;
  hullType: Extract<ShipHullType, 'ATLAS_FREIGHTER' | 'TITAN_HAULER'>;
  accentColor: string;
  /** Current galactic hex sector coordinates. */
  gridX: number;
  gridY: number;
  /** Live world-space coordinates within (gridX, gridY). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  /** Current sector-level activity. */
  activity: FreeTraderActivity;
  /** Target world coordinates inside the current sector (loiter point or exit edge). */
  targetX: number;
  targetY: number;
  /** Remaining loiter duration in seconds before departing for the next sector. */
  loiterRemaining: number;
  /** Next hex direction the trader intends to warp toward after loitering. */
  exitDirection: HexDirection;
  /** Multi-hop destination coordinates for UI/telemetry flavor. */
  destinationQ: number;
  destinationR: number;
  /** Total sector hops completed (drives deterministic manifest restocking). */
  hopsCompleted: number;
  /** Finite onboard product for sale to the player. */
  forSale: FreeTraderStockItem[];
  /** Specific items this trader is actively paying a premium for. */
  wantedItems: FreeTraderWantedItem[];
}

export interface FreeTraderTradeResult {
  success: boolean;
  reason?:
    | 'TRADER_NOT_FOUND'
    | 'OUT_OF_RANGE'
    | 'OUT_OF_STOCK'
    | 'INSUFFICIENT_CREDITS'
    | 'CARGO_FULL'
    | 'INSUFFICIENT_CARGO';
  creditsDelta: number;
  itemId: string;
  quantity: number;
}
