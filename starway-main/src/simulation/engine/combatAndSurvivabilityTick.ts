import type {
  DefencePlatform,
  ExhaustParticle,
  HexDirection,
  HostileDestroyedEvent,
  HostileShip,
  MiningPickupReadout,
  OwnedShip,
  SalvagePoiResolution,
  SectorData,
  ShipDamageCause,
  ShipSpec,
  ShipWeaponRuntimeState,
  StationVitals,
  UniverseState,
  WeaponImpactEffect,
  WeaponKind,
  WeaponProjectile,
} from '../../types/universe';
import { getOrCreateStationVitals } from '../defence';
import {
  ASTEROID_IMPACT_COOLDOWN_SECONDS,
  DOCKED_SHIELD_RECHARGE_MULTIPLIER,
  applyShipDamage,
  computeAsteroidImpactDamage,
} from '../health';
import {
  evaluateAmbientSectorHazard,
  evaluateSurgeShelter,
} from '../hazards';
import {
  createSectorHostiles,
  stepHostilesSimulation,
} from '../hostiles';
import { sectorKey } from '../orbitalMath';
import {
  getResolvedOutpostPosition,
  resolveActiveSectorOutpost,
} from '../territory';
import {
  consumeAmmoFromCargo,
  createIdleWeaponRuntimeState,
  stepShipWeapons,
  WEAPON_AMMO_ITEM_ID,
} from '../weapons';
import { getCargoItemCount } from '../fuel';
import { getActiveOwnedShip } from '../ships';

export interface CombatAndSurvivabilityParams {
  state: UniverseState;
  dt: number;
  worldTime: number;
  didWarp: boolean;
  exitDir: HexDirection | null;
  currentBeamSector: SectorData;
  activeSpec: ShipSpec;
  salvageStates: Record<string, Record<string, SalvagePoiResolution>>;
  isDocked: boolean;
  weaponFireHeld: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  particles: ExhaustParticle[];
  hangarShips: OwnedShip[];
  credits: number;
  eventCounter: number;
  cameraShake: number;
  asteroidImpactedThisFrame: boolean;
  maxAsteroidImpactSpeed: number;
  thermalHeat: number;
  flareShimmerIntensity: number;
  emInterferenceIntensity: number;
  beamSweepGlow: number;
  blackHoleTidalStress: number;
  salvageBlastDamage: number;
}

export interface CombatAndSurvivabilityResult {
  vx: number;
  vy: number;
  eventCounter: number;
  hangarShips: OwnedShip[];
  particles: ExhaustParticle[];
  credits: number;
  cameraShake: number;
  pickupReadouts: MiningPickupReadout[];
  weaponsRuntime: ShipWeaponRuntimeState;
  weaponProjectiles: WeaponProjectile[];
  weaponImpacts: WeaponImpactEffect[];
  weaponFireCounter: number;
  lastFiredWeaponKind: WeaponKind | null;
  weaponImpactCounter: number;
  weaponOverheatCounter: number;
  hostiles: HostileShip[];
  hostileAlertCounter: number;
  hostileFireCounter: number;
  hostileDestroyedCounter: number;
  lastHostileDestroyedEvent: HostileDestroyedEvent | null;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldRegenCooldown: number;
  impactDamageCooldown: number;
  shieldHitFlash: number;
  hullHitFlash: number;
  activeHazardCause: ShipDamageCause | null;
  shieldHitCounter: number;
  hullHitCounter: number;
  shieldDepletedCounter: number;
  fatalCause: ShipDamageCause | null;
  hullChanged: boolean;
  ambientSurgeWarning: boolean;
  ambientSurgeActive: boolean;
  ambientSurgeSheltered: boolean;
  ambientSurgeShelterName: string | null;
  defencePlatforms: DefencePlatform[];
  stationVitals: Record<string, StationVitals>;
}

export function stepCombatAndSurvivability(
  params: CombatAndSurvivabilityParams,
): CombatAndSurvivabilityResult {
  const {
    state,
    dt,
    worldTime,
    didWarp,
    exitDir,
    currentBeamSector,
    activeSpec,
    salvageStates,
    isDocked,
    weaponFireHeld,
    x,
    y,
    angle,
    asteroidImpactedThisFrame,
    maxAsteroidImpactSpeed,
    thermalHeat,
    flareShimmerIntensity,
    emInterferenceIntensity,
    beamSweepGlow,
    blackHoleTidalStress,
    salvageBlastDamage,
  } = params;

  let vx = params.vx;
  let vy = params.vy;
  let eventCounter = params.eventCounter;
  let hangarShips = params.hangarShips;
  let particles = params.particles;
  let credits = params.credits;
  let cameraShake = params.cameraShake;

  // --- Primary Ship Weapons Simulation (projectiles, capacitor heat, & surface impacts) ---
  const sectorHostilesBeforeStep = didWarp
    ? createSectorHostiles({
        globalSeed: state.globalSeed,
        sector: currentBeamSector,
        npcFactions: state.npcFactions,
        homeBase: state.homeBase,
        claimedTerritories: state.claimedTerritories,
        salvageStates,
        salvagedVoidgateWrecks: state.salvagedVoidgateWrecks,
      })
    : (state.hostiles ?? []);

  const activeShipForWeapons = getActiveOwnedShip(
    hangarShips,
    state.activeShipId,
  );
  const availableWeaponAmmo = getCargoItemCount(
    activeShipForWeapons.cargo,
    WEAPON_AMMO_ITEM_ID,
  );

  const weaponStep = stepShipWeapons({
    weaponSpec: activeSpec.weapon,
    runtime: didWarp
      ? {
          ...(state.ship.weapons ?? createIdleWeaponRuntimeState()),
          firing: false,
          muzzleFlash: 0,
          lockedTargetId: null,
        }
      : state.ship.weapons,
    projectiles: didWarp ? [] : state.weaponProjectiles,
    impacts: didWarp ? [] : state.weaponImpacts,
    hostiles: sectorHostilesBeforeStep,
    sector: currentBeamSector,
    worldTime,
    shipX: x,
    shipY: y,
    shipVx: vx,
    shipVy: vy,
    shipAngle: angle,
    isDocked,
    isDestroyed: false,
    fireHeld: weaponFireHeld && !didWarp,
    availableAmmo: availableWeaponAmmo,
    dt,
    nextEventId: eventCounter,
  });
  eventCounter = weaponStep.nextEventId;
  if (weaponStep.ammoConsumed > 0) {
    hangarShips = hangarShips.map((ship) =>
      ship.id === state.activeShipId
        ? {
            ...ship,
            cargo: consumeAmmoFromCargo(ship.cargo, weaponStep.ammoConsumed),
          }
        : ship,
    );
  }
  const weaponFireCounter =
    (state.weaponFireCounter ?? 0) + weaponStep.firedCount;
  const lastFiredWeaponKind =
    weaponStep.firedCount > 0
      ? activeSpec.weapon.kind
      : (state.lastFiredWeaponKind ?? null);
  const weaponImpactCounter =
    (state.weaponImpactCounter ?? 0) + weaponStep.impactCount;
  const weaponOverheatCounter =
    (state.weaponOverheatCounter ?? 0) +
    (weaponStep.overheatedTriggered ? 1 : 0);

  const resolvedOutpostForDefence = resolveActiveSectorOutpost(
    currentBeamSector,
    state.homeBase,
    state.claimedTerritories,
  );
  const outpostPosForDefence = resolvedOutpostForDefence
    ? getResolvedOutpostPosition(resolvedOutpostForDefence, worldTime)
    : null;
  const activeSectorKey = sectorKey(
    currentBeamSector.gridX,
    currentBeamSector.gridY,
  );
  const currentStationVitals = outpostPosForDefence
    ? getOrCreateStationVitals(
        state,
        currentBeamSector.gridX,
        currentBeamSector.gridY,
      )
    : null;

  // --- Frontier Hostiles AI, Combat Resolution, & Outpost Patrol Interception ---
  const hostileStep = stepHostilesSimulation({
    globalSeed: state.globalSeed,
    sector: currentBeamSector,
    hostiles: sectorHostilesBeforeStep,
    projectiles: weaponStep.nextProjectiles,
    impacts: weaponStep.nextImpacts,
    particles,
    hangarShips,
    activeShipId: state.activeShipId,
    activeCargoSlots: activeSpec.cargoSlots,
    playerX: x,
    playerY: y,
    playerVx: vx,
    playerVy: vy,
    playerCollisionRadius: activeSpec.collisionRadius,
    isDocked,
    isDestroyed: false,
    npcFactions: state.npcFactions,
    playerSystemVessels: state.playerSystemVessels,
    defencePlatforms: state.defencePlatforms,
    outpostPos: outpostPosForDefence,
    stationVitals: currentStationVitals,
    worldTime,
    dt,
    nextEventId: eventCounter,
  });
  const nextDefencePlatforms =
    hostileStep.nextDefencePlatforms ?? state.defencePlatforms ?? [];
  const nextStationVitalsMap: Record<string, StationVitals> =
    hostileStep.nextStationVitals && outpostPosForDefence
      ? {
          ...(state.stationVitals ?? {}),
          [activeSectorKey]: hostileStep.nextStationVitals,
        }
      : { ...(state.stationVitals ?? {}) };
  eventCounter = hostileStep.nextEventId;
  hangarShips = hostileStep.nextHangarShips;
  particles = hostileStep.nextParticles;
  if (hostileStep.creditsEarned > 0) {
    credits += hostileStep.creditsEarned;
  }
  const hostileAlertCounter =
    (state.hostileAlertCounter ?? 0) + hostileStep.alertCount;
  const hostileFireCounter =
    (state.hostileFireCounter ?? 0) + hostileStep.hostileFireCount;
  const hostileDestroyedCounter =
    (state.hostileDestroyedCounter ?? 0) + hostileStep.destroyedCount;
  const lastHostileDestroyedEvent =
    hostileStep.lastDestroyedEvent ?? state.lastHostileDestroyedEvent ?? null;

  // --- Hull & Shield Survivability, Environmental Hazards, & Shield Regeneration ---
  const maxHull = activeSpec.maxHull;
  const maxShield = activeSpec.maxShield;
  let hull = Math.max(0, Math.min(maxHull, state.ship.hull));
  let shield = Math.max(0, Math.min(maxShield, state.ship.shield));
  let shieldRegenCooldown = Math.max(0, state.ship.shieldRegenCooldown - dt);
  let impactDamageCooldown = Math.max(0, state.ship.impactDamageCooldown - dt);
  let shieldHitFlash = Math.max(0, state.ship.shieldHitFlash - dt * 3.8);
  let hullHitFlash = Math.max(0, state.ship.hullHitFlash - dt * 3.2);
  let activeHazardCause: ShipDamageCause | null = null;
  let shieldHitCounter = state.shieldHitCounter;
  let hullHitCounter = state.hullHitCounter;
  let shieldDepletedCounter = state.shieldDepletedCounter;
  let fatalCause: ShipDamageCause | null = null;
  let hullChanged = false;

  const applyHazardStep = (
    rawDamage: number,
    cause: ShipDamageCause,
    opts?: {
      shieldMultiplier?: number;
      hullMultiplier?: number;
      resetShieldCooldown?: boolean;
    },
    isDiscreteImpact = false,
  ) => {
    if (state.adminGodMode) return;
    if (rawDamage <= 0 || hull <= 0) return;
    const res = applyShipDamage(
      hull,
      shield,
      activeSpec.shieldRegenDelay,
      rawDamage,
      opts,
    );
    if (res.shieldDamageDealt > 0) {
      shieldHitFlash = Math.max(shieldHitFlash, isDiscreteImpact ? 0.95 : 0.6);
      if (isDiscreteImpact || state.ship.shieldHitFlash < 0.2) {
        shieldHitCounter += 1;
      }
    }
    if (res.hullDamageDealt > 0) {
      hullHitFlash = Math.max(hullHitFlash, isDiscreteImpact ? 1.0 : 0.72);
      hullChanged = true;
      cameraShake = Math.max(cameraShake, isDiscreteImpact ? 6.5 : 2.6);
      if (isDiscreteImpact || state.ship.hullHitFlash < 0.2) {
        hullHitCounter += 1;
      }
    }
    if (res.shieldDepleted) {
      shieldDepletedCounter += 1;
      cameraShake = Math.max(cameraShake, 5.2);
    }
    if (res.shieldRegenCooldown > 0) {
      shieldRegenCooldown = Math.max(
        shieldRegenCooldown,
        res.shieldRegenCooldown,
      );
    }
    hull = res.hull;
    shield = res.shield;
    activeHazardCause = cause;
    if (res.destroyed && !fatalCause) {
      fatalCause = cause;
    }
  };

  // Evaluate sector ambient hazard & shelter once per tick for both damage and HUD readout
  const ambientHazard = evaluateAmbientSectorHazard(
    currentBeamSector,
    worldTime,
  );
  const ambientSurgeWarning = !isDocked && ambientHazard.surgeWarning;
  const ambientSurgeActive = !isDocked && ambientHazard.surgeActive;
  const ambientShelter =
    ambientSurgeWarning || ambientSurgeActive
      ? evaluateSurgeShelter(
          currentBeamSector,
          x,
          y,
          isDocked,
          worldTime,
          state.npcFactions,
        )
      : { sheltered: false, shelterName: null };

  if (dt > 0) {
    if (isDocked) {
      // Docked at Home Outpost: immune to hazards & rapid shield capacitor recharge
      shieldRegenCooldown = 0;
      shield = Math.min(
        maxShield,
        shield +
          activeSpec.shieldRegenRate * DOCKED_SHIELD_RECHARGE_MULTIPLIER * dt,
      );
    } else if (exitDir === null) {
      // 1. Asteroid impact damage (all impacts hurt; scales with relative impact velocity)
      if (asteroidImpactedThisFrame && impactDamageCooldown <= 0) {
        const impactDmg = computeAsteroidImpactDamage(maxAsteroidImpactSpeed);
        applyHazardStep(impactDmg, 'ASTEROID_IMPACT', undefined, true);
        impactDamageCooldown = ASTEROID_IMPACT_COOLDOWN_SECONDS;
      }

      // 2. Stellar Corona thermal damage (skimming too close to luminous stars)
      if (thermalHeat > 0.42) {
        const heatNorm = (thermalHeat - 0.42) / 0.58;
        const coronaDmg = Math.pow(heatNorm, 1.45) * 42 * dt;
        applyHazardStep(coronaDmg, 'SOLAR_CORONA');
      }

      // 3. Solar Flare / CME eruption damage
      if (flareShimmerIntensity > 0.16) {
        const flareDmg = flareShimmerIntensity * 34 * dt;
        applyHazardStep(flareDmg, 'SOLAR_FLARE');
      }

      // 4. Magnetar & Ion Storm EM Surge (shreds shields & stalls regen; light hull bleed)
      if (emInterferenceIntensity > 0.22) {
        const emDmg = emInterferenceIntensity * 28 * dt;
        applyHazardStep(emDmg, 'EM_STORM', {
          shieldMultiplier: 1.75,
          hullMultiplier: 0.16,
          resetShieldCooldown: true,
        });
      }

      // 5. Neutron Star relativistic pulsar beam sweep
      if (beamSweepGlow > 0.14) {
        const beamDmg = beamSweepGlow * 78 * dt;
        applyHazardStep(beamDmg, 'PULSAR_BEAM');
      }

      // 6. Black Hole event horizon tidal crushing stress
      if (blackHoleTidalStress > 0.05) {
        const tidalDmg = blackHoleTidalStress * 68 * dt;
        applyHazardStep(tidalDmg, 'BLACK_HOLE');
      }

      // 7. Derelict / Signal Cache volatile core or armed scuttle detonation
      if (salvageBlastDamage > 0) {
        applyHazardStep(
          salvageBlastDamage,
          'DERELICT_DETONATION',
          undefined,
          true,
        );
      }

      // 7b. Incoming hostile weapon hits
      for (let hi = 0; hi < hostileStep.playerHits.length; hi++) {
        const hit = hostileStep.playerHits[hi];
        applyHazardStep(
          hit.damage,
          'HOSTILE_FIRE',
          {
            shieldMultiplier: hit.shieldMultiplier,
            hullMultiplier: hit.hullMultiplier,
          },
          true,
        );
      }

      // 8. Class II–III sector ambient environmental surge (radiation / EM / gravity / exotic rift)
      if (
        ambientHazard.surgeActive &&
        ambientHazard.damagePerSecond > 0 &&
        !ambientShelter.sheltered
      ) {
        applyHazardStep(ambientHazard.damagePerSecond * dt, 'RADIATION_SURGE', {
          shieldMultiplier: ambientHazard.shieldMultiplier,
          hullMultiplier: ambientHazard.hullMultiplier,
          resetShieldCooldown:
            currentBeamSector.hazardProfile === 'EM_MAELSTROM' ||
            currentBeamSector.hazardProfile === 'EXOTIC_RIFT',
        });
        if (
          currentBeamSector.hazardProfile === 'EXOTIC_RIFT' ||
          currentBeamSector.hazardProfile === 'GRAVITY_WELL'
        ) {
          cameraShake = Math.max(
            cameraShake,
            ambientHazard.surgeIntensity * 1.8,
          );
        } else {
          cameraShake = Math.max(
            cameraShake,
            ambientHazard.surgeIntensity * 1.1,
          );
        }
      }

      // Passive shield regeneration only occurs out of combat
      const inCombat =
        hostileStep.playerHits.length > 0 ||
        hostileStep.nextHostiles.some(
          (h) =>
            h.hull > 0 && (h.aiState === 'ALERT' || h.aiState === 'ENGAGE'),
        );
      if (inCombat) {
        shieldRegenCooldown = Math.max(
          shieldRegenCooldown,
          activeSpec.shieldRegenDelay,
        );
      } else if (shieldRegenCooldown <= 0 && shield < maxShield && hull > 0) {
        shield = Math.min(maxShield, shield + activeSpec.shieldRegenRate * dt);
      }
    }
  }

  return {
    vx,
    vy,
    eventCounter,
    hangarShips,
    particles,
    credits,
    cameraShake,
    pickupReadouts: hostileStep.pickupReadouts,
    weaponsRuntime: weaponStep.nextRuntime,
    weaponProjectiles: hostileStep.nextProjectiles,
    weaponImpacts: hostileStep.nextImpacts,
    weaponFireCounter,
    lastFiredWeaponKind,
    weaponImpactCounter,
    weaponOverheatCounter,
    hostiles: hostileStep.nextHostiles,
    hostileAlertCounter,
    hostileFireCounter,
    hostileDestroyedCounter,
    lastHostileDestroyedEvent,
    hull,
    maxHull,
    shield,
    maxShield,
    shieldRegenCooldown,
    impactDamageCooldown,
    shieldHitFlash,
    hullHitFlash,
    activeHazardCause,
    shieldHitCounter,
    hullHitCounter,
    shieldDepletedCounter,
    fatalCause,
    hullChanged,
    ambientSurgeWarning,
    ambientSurgeActive,
    ambientSurgeSheltered: ambientShelter.sheltered,
    ambientSurgeShelterName: ambientShelter.shelterName,
    defencePlatforms: nextDefencePlatforms,
    stationVitals: nextStationVitalsMap,
  };
}
