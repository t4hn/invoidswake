import type { HexDirection } from './common';
import type { ShipHullType, ShipLiveryId } from './ship';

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

export type NpcSectorRole = 'CAPITAL' | 'CORE' | 'BORDER';

export interface NpcFactionCoord {
  q: number;
  r: number;
  role: NpcSectorRole;
}

export interface NpcHailEvent {
  id: number;
  factionId: string;
  shortCode: string;
  factionName: string;
  sectorRole: NpcSectorRole;
  message: string;
  worldTime: number;
}

export interface NpcFactionOutpost {
  stationName: string;
  /** Host planet index in the capital sector, or null if anchored in deep space. */
  planetIndex: number | null;
  anchorX: number;
  anchorY: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  dockingRingRadius: number;
  stationRadius: number;
}

export type NpcFactionPersonality =
  | 'MINING_SYNDICATE'
  | 'RESEARCH_CONCLAVE'
  | 'MERCHANT_LEAGUE'
  | 'MILITANT_WARDEN';

export type NpcStandingTier = 'HOSTILE' | 'NEUTRAL' | 'FRIENDLY' | 'ALLIED';

export interface NpcEnclaveContract {
  id: string;
  title: string;
  itemId: string;
  quantity: number;
  rewardCredits: number;
  rewardStanding: number;
}

export interface NpcFaction {
  id: string;
  name: string;
  shortCode: string;
  designation: string;
  personality: NpcFactionPersonality;
  /** Diplomatic standing with the player (-100 to +100, default 0 Neutral). */
  standing: number;
  greeting: string;
  colorHex: string;
  /** RGB triplet string e.g. "168, 85, 247" for Sector Chart border & fill tinting. */
  colorRgb: string;
  /** Painted hull livery applied to this enclave's local fleet vessels. */
  liveryId: ShipLiveryId;
  capitalQ: number;
  capitalR: number;
  /** Connected hexes claimed by this enclave (always includes capital). */
  claimedCoords: NpcFactionCoord[];
  outpost: NpcFactionOutpost;
  /** Rudimentary local supplies available for purchase at the outpost. */
  supplies: FreeTraderStockItem[];
  /** Rotating Envoy Desk delivery requests at the capital outpost. */
  contracts?: NpcEnclaveContract[];
  /** Total enclave contracts completed for this faction (drives rotation seed). */
  contractsCompletedCount?: number;
}

export type SystemVesselRole = 'MINER' | 'SURVEYOR' | 'PATROL';
export type SystemVesselOwnerKind = 'PLAYER' | 'NPC_FACTION';
export type SystemVesselActivity =
  | 'BUILDING'
  | 'OUTBOUND'
  | 'WORKING'
  | 'RETURNING'
  | 'ORBITING';

export interface LocalSystemVessel {
  id: string;
  name: string;
  role: SystemVesselRole;
  ownerKind: SystemVesselOwnerKind;
  /** Faction ID when owned by an NPC enclave, or null for player-commissioned vessels. */
  ownerFactionId: string | null;
  hullType: Extract<
    ShipHullType,
    'ATLAS_FREIGHTER' | 'HELIOS_SURVEYOR' | 'MERIDIAN_CORVETTE'
  >;
  liveryId?: ShipLiveryId;
  accentColor: string;
  /** Home sector coordinates where this vessel operates. */
  sectorQ: number;
  sectorR: number;
  /** Live local world coordinates inside (sectorQ, sectorR). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  activity: SystemVesselActivity;
  targetX: number;
  targetY: number;
  /** Seconds remaining in current work/orbit phase before switching. */
  workTimer: number;
  /** True while actively projecting a mining beam or survey pulse. */
  effectActive: boolean;
  /** World coordinates of current mining beam endpoint (for MINER). */
  beamTargetX: number;
  beamTargetY: number;
  /** Cumulative cycles completed (ore deliveries or survey reports). */
  cyclesCompleted: number;
  /** Orbit angle parameter for PATROL medium-range station-keeping. */
  patrolOrbitAngle: number;
  /** Remaining drydock assembly time in seconds while activity === 'BUILDING'. */
  buildRemainingSeconds?: number;
  /** Total drydock assembly duration in seconds for progress display. */
  buildTotalSeconds?: number;
}

export type StationVisitorPhase =
  | 'INBOUND_CRUISE'
  | 'HOLDING'
  | 'DEPARTURE_CLEARANCE'
  | 'OUTBOUND_CRUISE';

export interface StationVisitorShip {
  id: string;
  callsign: string;
  hullType: ShipHullType;
  liveryId: ShipLiveryId;
  accentColor: string;
  /** Sector key ("q,r") this ephemeral visitor belongs to. */
  sectorKey: string;
  phase: StationVisitorPhase;
  /** Live world-space position inside the current sector. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Facing angle in radians. */
  angle: number;
  /** Normalized [0..1] thruster output for engine plume rendering. */
  thrustLevel: number;
  /** True during high-speed inbound/outbound Cruise burns. */
  cruiseActive: boolean;
  /** Assigned offset angle (radians) around the station docking perimeter. */
  berthAngle: number;
  /** Assigned radial distance from station center for holding/docking. */
  berthRadius: number;
  /** Target layover duration in seconds while holding station (~48-72s). */
  holdDuration: number;
  /** Elapsed layover time in seconds. */
  holdElapsed: number;
  /** Safe outward radial heading (radians) for slow departure clearance. */
  clearanceAngle: number;
  /** Distance from station center required before initiating outward Cruise burn. */
  clearanceDistance: number;
  /** Outbound Cruise heading (radians) toward the sector perimeter. */
  outboundAngle: number;
  /** Elapsed time in the current flight phase (seconds). */
  phaseElapsed: number;
  /** Per-vessel navigation strobe phase offset (seconds). */
  navLightPhase: number;
}

export interface StationTrafficState {
  /** Sector key ("q,r") where current ephemeral visitors reside (null when empty). */
  sectorKey: string | null;
  /** Active ephemeral civilian visitors in the current player-station sector. */
  visitors: StationVisitorShip[];
  /** Countdown in seconds until the next visitor spawn attempt. */
  spawnCooldown: number;
  /** Monotonic spawn counter for deterministic callsigns, hulls, liveries, and berths. */
  spawnCounter: number;
}



