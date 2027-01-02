import type { BioSizeClass, BioTemperament } from './ecology';

export type HostileArchetypeId =
  | 'SENTINEL_DRONE'
  | 'ANCIENT_DEFENCE_DRONE'
  | 'RAIDER_INTERCEPTOR'
  | 'RAIDER_SCOUT'
  | 'RAIDER_CORVETTE'
  | 'RAIDER_FRIGATE'
  | 'RAIDER_DREADNOUGHT'
  | 'VOID_MITE'
  | 'PLASMA_WASP'
  | 'RIFT_STALKER'
  | 'CRAG_LEECH'
  | 'SPORE_MEDUSA'
  | 'ABYSSAL_HYDRA'
  | 'SOLAR_BEHEMOTH';

export type HostileFactionId =
  | 'DERELICT_AUTOMATA'
  | 'FRONTIER_RAIDERS'
  | 'VOID_FAUNA';

export type HostileBehaviorKind =
  | 'ORBIT_SHOOT'
  | 'RAM_LUNGE'
  | 'AMBUSHER'
  | 'PULSE_AOE';

export type HostileAiState = 'PATROL' | 'ALERT' | 'ENGAGE' | 'DISENGAGE';

export interface HostileArchetypeSpec {
  id: HostileArchetypeId;
  factionId: HostileFactionId;
  name: string;
  shortLabel: string;
  behaviorKind?: HostileBehaviorKind;
  /** Optional xenobiology temperament for VOID_FAUNA species. */
  temperament?: BioTemperament;
  /** Optional visual & capture size class for VOID_FAUNA species. */
  sizeClass?: BioSizeClass;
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
  /** Number of bolts fired per salvo (1 for drone/scout, 2 for corvette, 3 for scatter leech). */
  salvoBarrels: number;
  /** Burst speed during a ram/lunge dash (space fauna predators). */
  lungeSpeed?: number;
  /** Direct collision bite damage dealt when a lunge connects. */
  lungeDamage?: number;
  /** Seconds between ram/lunge dashes. */
  lungeCooldown?: number;
  /** Expanding bio-electric AoE discharge radius (Spore Medusa / Solar Behemoth). */
  pulseRadius?: number;
  /** Damage dealt by an AoE discharge pulse. */
  pulseDamage?: number;
  /** Seconds between AoE discharges. */
  pulseCooldown?: number;
  bountyCredits: number;
  accentColor: string;
  coreColor: string;
  drawWidth: number;
}

export type FaunaVariantRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'APEX';

export interface FaunaColorVariantSpec {
  id: string;
  label: string;
  rarity: FaunaVariantRarity;
  /** Relative selection weight inside its species pool. */
  weight: number;
  /** Canvas hue-rotate filter in degrees applied to the base sprite. */
  hueRotateDeg: number;
  /** Canvas saturate filter multiplier applied to the base sprite. */
  saturate: number;
  /** Canvas brightness filter multiplier applied to the base sprite. */
  brightness: number;
  accentColor: string;
  coreColor: string;
  /** Multiplier applied to weapon, lunge/bite, and AoE pulse damage for this variant. */
  damageMultiplier: number;
  bountyMultiplier: number;
}

export interface HostileShip {
  id: string;
  archetypeId: HostileArchetypeId;
  factionId: HostileFactionId;
  name: string;
  /** Optional weighted colour morph ID for VOID_FAUNA creatures. */
  colorVariantId?: string;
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
  /** Optional runtime state for aggressive fauna lunge/dash attacks. */
  lungeTimer?: number;
  lungeCooldown?: number;
  /** Optional runtime state for bio-electric AoE pulse discharges. */
  pulseCooldown?: number;
  pulseCharge?: number;
  /** Prevents repeated contact bite hits during a single lunge. */
  hitCooldown?: number;
  /** Normalized [0..1] containment capture progress built up by the ship's beam. */
  containmentProgress?: number;
  /** Transient stasis beam tether dampen timer in seconds (slows agile xenos slightly while beamed). */
  stasisSlowTimer?: number;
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
  colorVariantId?: string;
  variantRarity?: FaunaVariantRarity;
  bountyCredits: number;
  lootItemId: string | null;
  lootItemName: string | null;
  lootQuantity: number;
  x: number;
  y: number;
}
