export type HostileArchetypeId =
  | 'SENTINEL_DRONE'
  | 'RAIDER_SCOUT'
  | 'RAIDER_CORVETTE';

export type HostileFactionId = 'DERELICT_AUTOMATA' | 'FRONTIER_RAIDERS';

export type HostileAiState = 'PATROL' | 'ALERT' | 'ENGAGE' | 'DISENGAGE';

export interface HostileArchetypeSpec {
  id: HostileArchetypeId;
  factionId: HostileFactionId;
  name: string;
  shortLabel: string;
  maxHull: number;
  maxShield: number;
  shieldRegenRate: number;
  shieldRegenDelay: number;
  maxSpeed: number;
  turnSpeed: number;
  collisionRadius: number;
  aggroRange: number;
  disengageRange: number;
  preferredCombatRange: number;
  weaponDamage: number;
  weaponFireRate: number;
  weaponSpeed: number;
  weaponRange: number;
  /** Number of bolts fired per salvo (1 for drone/scout, 2 for corvette). */
  salvoBarrels: number;
  bountyCredits: number;
  accentColor: string;
  coreColor: string;
  drawWidth: number;
}

export interface HostileShip {
  id: string;
  archetypeId: HostileArchetypeId;
  factionId: HostileFactionId;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldRegenCooldown: number;
  shieldHitFlash: number;
  hullHitFlash: number;
  aiState: HostileAiState;
  /** Seconds remaining in pre-fire ALERT telegraph before opening fire. */
  alertTimer: number;
  weaponCooldown: number;
  anchorX: number;
  anchorY: number;
  orbitRadius: number;
  orbitDirection: 1 | -1;
  anchorPoiId?: string | null;
}

export interface HostileDestroyedEvent {
  id: number;
  hostileId: string;
  archetypeId: HostileArchetypeId;
  name: string;
  bountyCredits: number;
  lootItemId: string | null;
  lootItemName: string | null;
  lootQuantity: number;
  x: number;
  y: number;
}
