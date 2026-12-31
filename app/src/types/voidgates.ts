export interface VoidgateData {
  id: string;
  /** Procedural ancient relic designation (e.g., "Aethyr Gate VII"). */
  name: string;
  x: number;
  y: number;
  /** Outer ring megalith visual radius in world units. */
  radius: number;
  seed: number;
  /** Slow glyph ring rotation speed in radians/sec. */
  rotationSpeed: number;
  initialAngle: number;
  primaryColor: string;
  secondaryColor: string;
  isPlayerBuilt?: boolean;
}

export interface FallenVoidgateWreckData {
  id: string;
  /** Procedural fractured relic designation (e.g., "Shattered Aethyr Gate"). */
  name: string;
  x: number;
  y: number;
  /** Outer fractured ring megalith radius in world units. */
  radius: number;
  seed: number;
  initialAngle: number;
  driftSpeed: number;
  /** Number of shattered arc segments drifting around the ring footprint. */
  fragmentCount: number;
  primaryColor: string;
  secondaryColor: string;
}

export interface DiscoveredVoidgateRecord {
  sectorKey: string;
  q: number;
  r: number;
  name: string;
  isPlayerBuilt: boolean;
  awakenedAt: number;
  /** Optional world coordinates for player-built Voidgates so they persist across cache reloads. */
  x?: number;
  y?: number;
}

export interface VoidgateAwakenedEvent {
  id: number;
  sectorKey: string;
  q: number;
  r: number;
  gateName: string;
  networkCount: number;
  timestamp: number;
}

export interface GateCoreRecoveredEvent {
  id: number;
  sectorKey: string;
  wreckId: string;
  wreckName: string;
  totalRecovered: number;
  milestoneTarget: number;
  depositedToCargo: boolean;
  timestamp: number;
}

export interface VoidgateTransitEvent {
  id: number;
  fromQ: number;
  fromR: number;
  fromGateName: string;
  toQ: number;
  toR: number;
  toGateName: string;
  hexDistance: number;
  timestamp: number;
}
