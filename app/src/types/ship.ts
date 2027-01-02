import type {
  BioSpeciesKind,
  GalacticRegionKind,
  HexDirection,
  PlanetCategory,
  SalvageHazardKind,
  SalvagePoiKind,
} from './common';
import type { CargoSlotStack } from './inventory';

export interface HomeBaseConfig {
  q: number;
  r: number;
  planetIndex: number;
  stationName: string;
}

export interface OrbitalOutpostData {
  id: string;
  sectorKey: string;
  q: number;
  r: number;
  planetId: string;
  planetIndex: number;
  stationName: string;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  dockingRingRadius: number;
  stationRadius: number;
}

export type ShipDamageCause =
  | 'ASTEROID_IMPACT'
  | 'SOLAR_CORONA'
  | 'SOLAR_FLARE'
  | 'EM_STORM'
  | 'PULSAR_BEAM'
  | 'BLACK_HOLE'
  | 'DERELICT_DETONATION'
  | 'RADIATION_SURGE'
  | 'HOSTILE_FIRE';

export type ShipHazardRating = 1 | 2 | 3;

export interface WarpInterlockBlockEvent {
  id: number;
  targetQ: number;
  targetR: number;
  targetName: string;
  requiredClass: 0 | 1 | 2 | 3;
  shipRating: ShipHazardRating;
  hazardProfile:
    | 'NONE'
    | 'RADIATION_STORM'
    | 'GRAVITY_WELL'
    | 'EM_MAELSTROM'
    | 'EXOTIC_RIFT';
}

export interface WarpGateBlockEvent {
  id: number;
  requiredLevel: number;
  currentLevel: number;
  direction: HexDirection;
  timestamp: number;
}

export interface ShipDeathEvent {
  id: number;
  shipName: string;
  cause: ShipDamageCause;
  lostCargoUnits: number;
  lostCargoStacks: number;
  respawnStationName: string;
}

export type DockedStationKind = 'PLAYER_OUTPOST' | 'LEISURE_STATION';

export interface DockingEvent {
  id: number;
  docked: boolean;
  stationName: string;
  stationKind?: DockedStationKind;
}

export type ShipHullType =
  | 'VANGUARD_DART'
  | 'HELIOS_SURVEYOR'
  | 'COURIER_FREIGHTER'
  | 'VESTA_MINER'
  | 'MAGPIE_SKIFF'
  | 'ATLAS_FREIGHTER'
  | 'CERES_PROSPECTOR'
  | 'MERIDIAN_CORVETTE'
  | 'AEGIS_CARTOGRAPHER'
  | 'TITAN_HAULER'
  | 'SOLARIS_FRIGATE'
  | 'VANGUARD_ESCORT'
  | 'VIPER_INTERCEPTOR'
  | 'SHADE_INTERCEPTOR'
  | 'HEAVY_CRUISER';

export type ShipLiveryId =
  | 'STANDARD'
  | 'POLAR_SURVEY'
  | 'SOLAR_VANGUARD'
  | 'CRIMSON_CORSAIR'
  | 'DEEP_COBALT'
  | 'VIRIDIAN_RECON'
  | 'FOUNDRY_HAZARD'
  | 'CARTOGRAPHER_INDIGO'
  | 'PROSPECTOR_FORGE'
  | 'BIOLUME_DRIFT'
  | 'ARCHIVIST_GILDED'
  | 'WAKE_SOVEREIGN'
  | 'BIOLUME_CYAN'
  | 'SOLAR_AUREATE'
  | 'ABYSSAL_ALBINO'
  | 'NEBULA_PRISM'
  | 'VOID_EMERALD';

export interface ShipyardJob {
  id: string;
  hullType: ShipHullType;
  /** Total drydock assembly duration in seconds. */
  totalDurationSeconds: number;
  /** Elapsed construction time in seconds. */
  elapsedSeconds: number;
}

export interface ShipyardCompletedEvent {
  id: number;
  shipId: string;
  hullType: ShipHullType;
  shipName: string;
}

export type ShipUpgradeSlotId =
  | 'HULL_PLATING'
  | 'SHIELD_CAPACITOR'
  | 'THRUSTER_DRIVE'
  | 'CARGO_EXPANSION'
  | 'SENSOR_ARRAY'
  | 'MINING_BEAM'
  | 'WEAPONS_ARRAY';

export type WeaponKind =
  | 'PULSE_LASER'
  | 'TWIN_AUTOCANNON'
  | 'POINT_DEFENSE_TURRET'
  | 'HEAVY_PLASMA_ARRAY';

export type WeaponMountMode = 'FORWARD_FIXED' | 'FORWARD_GIMBAL' | 'TURRET';

export type WeaponAmmoMode = 'STANDARD' | 'OVERCHARGE';

export interface WeaponHardpoint {
  /** Local X offset forward (+X) / aft (-X) of ship center in ship-space world units. */
  x: number;
  /** Local Y offset lateral from centerline in ship-space world units. */
  y: number;
}

export interface ShipWeaponSpec {
  kind: WeaponKind;
  name: string;
  shortLabel: string;
  mountMode: WeaponMountMode;
  /** Damage dealt per individual projectile bolt. */
  damagePerShot: number;
  /** Volleys fired per second while holding fire. */
  fireRatePerSec: number;
  /** Projectile muzzle speed in world units per second. */
  projectileSpeed: number;
  /** Maximum travel distance in world units before dissipating. */
  projectileRange: number;
  /** Normalized [0..1] heat generated per volley. */
  heatPerShot: number;
  /** Normalized [0..1] heat dissipated per second when not firing (or half while firing). */
  coolRatePerSec: number;
  /** Multiplier applied against deflector shields (plugs into applyShipDamage). */
  shieldMultiplier: number;
  /** Multiplier applied against structural hull (plugs into applyShipDamage). */
  hullMultiplier: number;
  accentColor: string;
  coreColor: string;
  boltLength: number;
  boltWidth: number;
  hardpoints: readonly WeaponHardpoint[];
}

export interface WeaponProjectile {
  id: number;
  owner: 'PLAYER' | 'HOSTILE' | 'ALLY';
  weaponKind: WeaponKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  damage: number;
  shieldMultiplier: number;
  hullMultiplier: number;
  age: number;
  maxAge: number;
  accentColor: string;
  coreColor: string;
  boltLength: number;
  boltWidth: number;
  /** True when fired using crafted Overcharge Rounds. */
  isOvercharged?: boolean;
}

export interface WeaponImpactEffect {
  id: number;
  x: number;
  y: number;
  normalAngle: number;
  age: number;
  duration: number;
  accentColor: string;
  coreColor: string;
  radius: number;
}

export interface ShipWeaponRuntimeState {
  firing: boolean;
  cooldown: number;
  /** Normalized [0..1] weapon capacitor heat buildup. */
  heat: number;
  /** True while cooling down from a thermal overheat lockout. */
  overheated: boolean;
  /** Transient [0..1] muzzle glow intensity for hardpoint flash rendering. */
  muzzleFlash: number;
  /** Monotonic salvo counter for visual variation / alternating effects. */
  salvoIndex: number;
  /** Active firing mode: unlimited overheat-based STANDARD or ammo-fed OVERCHARGE. */
  ammoMode?: WeaponAmmoMode;
  /** ID of the hostile target currently tracked by a gimbal or turret mount, if any. */
  lockedTargetId?: string | null;
  /** Active world-space aim angle in radians (matches ship.angle when forward-fixed or unlocked). */
  aimAngle?: number;
}

export type ShipUpgrades = Partial<Record<ShipUpgradeSlotId, number>>;

export interface ThrusterPort {
  /** Local X offset aft of ship center in ship-space world units. */
  x: number;
  /** Local Y offset lateral from centerline in ship-space world units. */
  y: number;
  widthScale: number;
  lengthScale: number;
}

export interface ShipSpec {
  hullType: ShipHullType;
  modelName: string;
  roleLabel: string;
  tagline: string;
  defaultName: string;
  accentColor: string;
  secondaryAccent: string;
  plumeStyle:
    | 'CYAN_TWIN'
    | 'BALANCED_DUAL'
    | 'INDUSTRIAL_QUAD'
    | 'HEAVY_TRIPLE'
    | 'EMERALD_TWIN'
    | 'EMERALD_TRIPLE';
  maneuverMaxSpeed: number;
  cruiseMaxSpeed: number;
  maneuverAccel: number;
  cruiseAccel: number;
  maneuverTurnSpeed: number;
  cruiseTurnSpeed: number;
  maneuverDamping: number;
  cruiseDamping: number;
  maneuverCoastDrag: number;
  cruiseCoastDrag: number;
  collisionRadius: number;
  /** Scales corner Minimap Radar dish & long-range sweep radius. */
  radarRangeMultiplier: number;
  /** Scales proximity sighting radius for spaceborne life & cosmic phenomena. */
  sightingRangeMultiplier: number;
  /** Number of discrete onboard cargo slots for this hull class. */
  cargoSlots: number;
  /** Maximum Cruise Drive fuel tank capacity in fuel units (u), scaled for ~8–12 hexes. */
  maxCruiseFuel: number;
  /** Maximum structural hull integrity points. */
  maxHull: number;
  /** Maximum regenerating deflector shield capacity. */
  maxShield: number;
  /** Base environmental hazard rating (1 = Class I, 2 = Class II, 3 = Class III). */
  hazardRating: ShipHazardRating;
  /** Shield points restored per second after recharge delay elapses. */
  shieldRegenRate: number;
  /** Delay in seconds after taking damage before shields begin recharging. */
  shieldRegenDelay: number;
  /** Multiplier for mining beam maximum range (default 1.0). */
  miningRangeMultiplier?: number;
  /** Multiplier for mining beam and proximity scoop extraction speed (default 1.0). */
  extractionSpeedMultiplier?: number;
  /** True for Admin / Debug / OP gametest hulls. */
  isAdminTestShip?: boolean;
  thrusterPorts: readonly ThrusterPort[];
  /** Baseline primary weapon array mounted on this hull (scaled by WEAPONS_ARRAY upgrades). */
  weapon: ShipWeaponSpec;
  /** Normalized 0..100 ratings for Shipyard comparison bars. */
  statRatings: {
    maneuverability: number;
    cruiseSpeed: number;
    sensorRange: number;
    cargoCapacity: number;
    durability: number;
    firepower?: number;
  };
}

export interface OwnedShip {
  id: string;
  hullType: ShipHullType;
  customName: string;
  /** Cumulative flight distance logged in world units (u). */
  totalDistanceFlown: number;
  /** Persistent current hull integrity for this vessel (0..spec.maxHull). */
  currentHull: number;
  /** Persistent current Cruise Drive fuel reserve for this vessel (0..spec.maxCruiseFuel). */
  cruiseFuel?: number;
  /** Individual slot-based onboard cargo hold retained per vessel across ship swaps. */
  cargo: CargoSlotStack[];
  /** Installed per-ship crafted upgrade tiers (0..3 per subsystem). */
  upgrades?: ShipUpgrades;
  /** Selected hull paint / livery customization ID (defaults to 'STANDARD'). */
  liveryId?: ShipLiveryId;
}

export type CruiseCapReason =
  | 'NONE'
  | 'STAR_PROXIMITY'
  | 'ASTEROID_BELT'
  | 'LOW_INTEGRITY';

export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Facing angle in radians (0 = +X East, -PI/2 = -Y North). */
  angle: number;
  /** Normalized current thrust power [0..1] for thruster plumes. */
  thrustLevel: number;
  /** True when supercruise is active (either toggled or via boost key). */
  cruiseActive: boolean;
  /** Persistent toggle state controlled by the CRUISE button / C key. */
  cruiseToggled: boolean;
  /** Current scalar speed in world units per second. */
  speed: number;
  /** Active Safe-Mode cruise speed cap multiplier [0.5..1] (1 when unrestricted). */
  cruiseCapMultiplier?: number;
  /** Reason the Safe-Mode proximity limiter is throttling cruise speed. */
  cruiseCapReason?: CruiseCapReason;
  /** Signed angular turning rate in rad/s (+clockwise, -counterclockwise) for RCS puffs. */
  angularVelocity?: number;
  /** Normalized [0..1] retro-braking / hard-deceleration intensity for bow RCS puffs. */
  brakingIntensity?: number;
  /** Normalized [0..1] intensity of stellar or black hole gravitational pull. */
  gravityPullIntensity: number;
  /** Normalized [0..1] glow intensity when swept by a Neutron Star beam. */
  beamSweepGlow: number;
  /** Normalized [0..1] thermal intensity when skimming dangerously close to a star corona. */
  thermalHeat: number;
  /** Active planet ID when riding inside a planet's co-moving gravity sphere. */
  orbitSyncPlanetId: string | null;
  /** Active planet name for the subtle ORBIT SYNC HUD indicator. */
  orbitSyncPlanetName: string | null;
  /** True when smoothly station-keeping / docked inside a station's Docking Ring. */
  isDocked: boolean;
  /** Station name when docked for the DOCKED HUD badge & Ship OS banner. */
  dockedStationName: string | null;
  /** Distinguishes player outposts from NPC Leisure Stations when docked. */
  dockedStationKind?: DockedStationKind | null;
  /** Short cooldown in seconds after undocking to prevent instant re-capture. */
  dockingCooldown: number;
  /** Current live hull integrity (mirrors active OwnedShip.currentHull). */
  hull: number;
  /** Maximum hull integrity of the active ship. */
  maxHull: number;
  /** Current live Cruise Drive fuel reserve (mirrors active OwnedShip.cruiseFuel). */
  cruiseFuel: number;
  /** Maximum Cruise Drive fuel capacity of the active ship. */
  maxCruiseFuel: number;
  /** Current live deflector shield points (0..maxShield). */
  shield: number;
  /** Maximum deflector shield capacity of the active ship. */
  maxShield: number;
  /** Remaining seconds before shields begin regenerating. */
  shieldRegenCooldown: number;
  /** Brief invulnerability window after an asteroid impact to prevent multi-frame shredding. */
  impactDamageCooldown: number;
  /** Transient [0..1] shield-hit visual shimmer intensity. */
  shieldHitFlash: number;
  /** Transient [0..1] hull-damage visual flash intensity. */
  hullHitFlash: number;
  /** Active hazard cause while taking environmental or impact damage. */
  activeHazardCause: ShipDamageCause | null;
  /** True during the brief hull-destruction sequence prior to outpost recovery. */
  isDestroyed: boolean;
  /** Countdown in seconds remaining until emergency pod recovery completes at Home Outpost. */
  respawnTimer: number;
  /** Live forward industrial mining beam state. */
  miningBeam: MiningBeamState;
  /** Live passive proximity scoop / exotic skim / bio-sampling state. */
  scoop: ScoopState;
  /** Whether passive proximity scooping & orbital extraction drones are enabled (defaults to true). */
  passiveMiningEnabled?: boolean;
  /** Live primary weapons capacitor, cooldown, heat, and muzzle flash state. */
  weapons?: ShipWeaponRuntimeState;
}

export type ScoopMode =
  | 'GAS_SCOOP'
  | 'EXOTIC_SKIM'
  | 'COMET_SCOOP'
  | 'BIO_SAMPLE'
  | 'ORBITAL_PROBE'
  | 'SALVAGE_TETHER';

export interface ActiveSalvageFuse {
  poiId: string;
  poiName: string;
  hazardKind: Exclude<SalvageHazardKind, 'INTACT'>;
  x: number;
  y: number;
  blastRadius: number;
  blastDamage: number;
  elapsed: number;
  duration: number;
}

export interface SalvageBlastEffect {
  id: number;
  x: number;
  y: number;
  maxRadius: number;
  age: number;
  duration: number;
  color: string;
}

export interface SalvageCompletionEvent {
  id: number;
  poiId: string;
  poiName: string;
  poiKind: SalvagePoiKind;
  hazardKind: SalvageHazardKind;
  lootSummary: string;
  itemsAwarded: Array<{
    itemId: string;
    itemName: string;
    quantity: number;
  }>;
}

export interface SalvageDetonationEvent {
  id: number;
  poiId: string;
  poiName: string;
  hazardKind: Exclude<SalvageHazardKind, 'INTACT'>;
  shipHit: boolean;
  damageDealt: number;
}

export interface ScoopState {
  active: boolean;
  mode: ScoopMode | null;
  targetId: string | null;
  sourceName: string;
  accentColor: string;
  sourceX: number;
  sourceY: number;
  /** Optional body radius so orbital extraction drones touch down on the surface rim. */
  sourceRadius?: number;
  progress: number;
  cargoFull: boolean;
  /** True when orbit-synced with an unscanned rocky planet/moon that requires a scan to deploy probes. */
  scanRequired?: boolean;
}

export type MiningBeamHitKind =
  | 'PLANET'
  | 'MOON'
  | 'ASTEROID'
  | 'BELT_RING'
  | 'FALLEN_VOIDGATE'
  | 'WILDLIFE_DOCILE'
  | 'WILDLIFE_HOSTILE';

export type MiningExtractionStatus =
  | 'IDLE'
  | 'EXTRACTING'
  | 'SCAN_REQUIRED'
  | 'CARGO_FULL'
  | 'DEPLETED'
  | 'NON_MINEABLE'
  | 'TERRITORY_RESTRICTED'
  | 'WEAKENING'
  | 'CONTAINING'
  | 'MOVE_CLOSER'
  | 'CAPTURED';

export interface WildlifeBeamTargetTelemetry {
  entityId: string;
  kind: 'DOCILE' | 'HOSTILE';
  speciesId: string;
  speciesName: string;
  temperament: import('./ecology').BioTemperament;
  sizeClass: import('./ecology').BioSizeClass;
  colorMorphId: string;
  colorMorphLabel: string;
  variantRarity: import('./ecology').BioVariantRarity;
  accentColor: string;
  /** Remaining hull ratio [0..1] for hostile fauna (1 for docile). */
  hullRatio: number;
  /** Remaining shield ratio [0..1] for hostile fauna (0 for docile). */
  shieldRatio: number;
  /** Hull ratio threshold required before containment capture begins (e.g., 0.25). */
  captureThreshold: number;
  /** Normalized [0..1] containment capture progress. */
  containmentProgress: number;
  /** True when the ship is within close containment range. */
  inCaptureRange: boolean;
}

export interface AsteroidNodeRuntimeState {
  remainingCycles: number;
  /** World time when the node depleted (null while active). */
  depletedAtWorldTime: number | null;
}

export interface MiningPickupReadout {
  id: number;
  x: number;
  y: number;
  text: string;
  accentColor: string;
  age: number;
  maxAge: number;
  isWarning?: boolean;
}

export interface MiningHarvestContext {
  sourceKind: 'ASTEROID_BELT' | 'PLANET' | 'MOON' | 'SCOOP' | 'BIO';
  planetCategory?: PlanetCategory;
  scoopMode?: ScoopMode;
  bioSpecies?: BioSpeciesKind;
  regionKind?: GalacticRegionKind;
}

export interface MiningHarvestEvent {
  id: number;
  itemId: string;
  itemName: string;
  quantity: number;
  targetName: string;
  accentColor: string;
  context?: MiningHarvestContext;
}

export interface MiningBeamState {
  /** True while the Mining Beam control is held and the ship is undocked. */
  active: boolean;
  /** Smoothed intensity ramp [0..1] for ignition & dissipation. */
  intensity: number;
  /** World-space emitter origin at the ship's forward nose. */
  originX: number;
  originY: number;
  /** World-space termination point (impact surface or max range in open space). */
  endX: number;
  endY: number;
  /** Active beam length in world units. */
  length: number;
  /** Articulated forward turret gimbal angle in radians (defaults to ship.angle when unlocked). */
  beamAngle: number;
  /** True when the beam intersects a solid body, asteroid belt ring, or spaceborne creature within range. */
  hasImpact: boolean;
  /** Category of the impacted target for surface glow & spark feedback. */
  impactKind: MiningBeamHitKind | null;
  /** Accent color sampled from the impacted body, belt, or creature. */
  impactColor: string | null;
  /** Outward surface normal angle (radians) at the impact point for ricochet sparks. */
  impactNormalAngle: number;
  /** True when the forward turret gimbal is actively locked onto a valid target in the ±32° cone. */
  isGimbalLocked: boolean;
  /** ID of the currently locked target body, belt, or creature, if any. */
  targetId: string | null;
  /** Display name of the currently locked target body, belt, or creature, if any. */
  targetName: string | null;
  /** Current extraction or containment cycle progress [0..1] on the locked target. */
  extractionProgress: number;
  /** Current extraction / containment eligibility & feedback status for diegetic impact indicators. */
  extractionStatus: MiningExtractionStatus;
  /** Remaining extraction cycles on the locked asteroid node (null for unlimited planets/moons/wildlife). */
  lockedTargetCyclesRemaining: number | null;
  /** Maximum extraction cycles on the locked asteroid node (null for unlimited planets/moons/wildlife). */
  lockedTargetMaxCycles: number | null;
  /** Automatically switches to 'CONTAINMENT' when beam locks onto wildlife. */
  beamMode?: 'MINING' | 'CONTAINMENT';
  /** Structured xenobiology telemetry when beam is locked onto wildlife. */
  wildlifeTarget?: WildlifeBeamTargetTelemetry | null;
}

export interface WarpEvent {
  id: number;
  direction: HexDirection;
  fromGridX: number;
  fromGridY: number;
  toGridX: number;
  toGridY: number;
  sectorName: string;
  newlyDiscovered: boolean;
  blocked: boolean;
  timestamp: number;
}

export interface ExhaustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  cruise: boolean;
  tint?: 'CYAN' | 'AMBER' | 'EMERALD';
  /** Particle visual category (defaults to 'EXHAUST' when omitted). */
  kind?: 'EXHAUST' | 'RCS' | 'SPARK' | 'SMOKE';
}

export interface SimulationInput {
  /** Desired directional input X in [-1..1]. */
  moveX: number;
  /** Desired directional input Y in [-1..1]. */
  moveY: number;
  /** Momentary hold boost (e.g. Shift key on desktop). */
  shiftBoostHeld: boolean;
  /** Edge-triggered toggle for Cruise mode. */
  cruiseToggleJustPressed: boolean;
  /** Continuous hold-to-fire state for the industrial Mining Beam. */
  miningBeamHeld: boolean;
  /** Continuous hold-to-fire state for primary ship weapons. */
  weaponFireHeld?: boolean;
}
