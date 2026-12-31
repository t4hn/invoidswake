import {
  SectorData,
  ShipHullType,
  UniverseState,
} from '../types/universe';
import { getCurrentSector } from './sectorCache';
import { getActiveShipSpec } from './ships';
import { getPhenomenonPosition, getStarPosition } from './worldGen';

export type AmbientEnvironmentKind =
  | 'DOCKED'
  | 'BLACK_HOLE'
  | 'PULSAR'
  | 'NEBULA'
  | 'DEEP_VOID'
  | 'STAR_SYSTEM';

export type SoundscapeScreenMode = 'TITLE_MENU' | 'TRANSITIONING' | 'PLAYING';

export interface SoundscapeComputeContext {
  controlsActive: boolean;
  screen?: SoundscapeScreenMode;
  overlayActive?: boolean;
}

export interface SoundscapeEnvironmentMix {
  /** Dominant labeled environment for telemetry/diagnostics (audio always cross-blends smoothly). */
  dominant: AmbientEnvironmentKind;
  /** Station berth docking weight [0..1]. */
  docked: number;
  /** Black hole gravitational presence & proximity weight [0..1]. */
  blackHole: number;
  /** Neutron star / magnetar / EM storm pulsar presence weight [0..1]. */
  pulsar: number;
  /** Nebula cloud / dense nebula pocket / supernova remnant richness [0..1]. */
  nebula: number;
  /** Sparse intergalactic / starless void weight [0..1]. */
  deepVoid: number;
  /** Standard luminous star system exploration weight [0..1]. */
  starSystem: number;
  /** Proximity warmth near luminous stars [0..1]. */
  starWarmth: number;
  /** Live EM interference intensity [0..1]. */
  emIntensity: number;
  /** Live relativistic neutron star beam sweep intensity [0..1]. */
  beamSweepGlow: number;
  /** Rhythmic pulsar modulation cadence in Hz. */
  pulsarCadenceHz: number;
  /** Deterministic musical fundamental anchor frequency for the current sector. */
  sectorRootHz: number;
}

export interface AmbientAudioParams {
  rootFreqHz: number;
  fifthFreqHz: number;
  shimmerFreqHz: number;
  /** Symmetric ± detune in cents applied to stereo shimmer pair. */
  detuneCents: number;
  filterFreqHz: number;
  filterQ: number;
  breathRateHz: number;
  breathDepthHz: number;
  padGain: number;
  shimmerGain: number;
  noiseFreqHz: number;
  noiseQ: number;
  noiseGain: number;
  subFreqHz: number;
  subGain: number;
  pulsarFreqHz: number;
  pulsarHarmonicHz: number;
  pulsarFilterHz: number;
  pulsarLfoHz: number;
  pulsarGain: number;
}

export interface EngineAudioParams {
  active: boolean;
  pitchScale: number;
  speedNorm: number;
  thrustLevel: number;
  cruiseFactor: number;
  baseFreqHz: number;
  overtoneFreqHz: number;
  filterFreqHz: number;
  toneGain: number;
  noiseFreqHz: number;
  noiseGain: number;
}

export interface SoundscapeTargets {
  /** Overall continuous soundscape master gain scale [0..1]. */
  masterGain: number;
  /** Extra lowpass ceiling multiplier when UI overlays gently soften the mix. */
  overlaySoftenFactor: number;
  environment: SoundscapeEnvironmentMix;
  ambient: AmbientAudioParams;
  engine: EngineAudioParams;
}

/** Peaceful pentatonic/quartal drone roots (A1, B1, C2, D2, E2) for subtle sector harmonic color. */
const SECTOR_ROOT_PALETTE_HZ = [55.0, 61.74, 65.41, 73.42, 82.41] as const;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Subtle hull-specific engine pitch multiplier so each ship class has an unmistakable voice:
 * nimble scouts hum slightly higher; armored freighters & cruisers rumble deeper.
 */
export function getHullEnginePitchScale(hullType: ShipHullType): number {
  switch (hullType) {
    case 'VANGUARD_DART':
      return 1.18;
    case 'MAGPIE_SKIFF':
      return 1.06;
    case 'HELIOS_SURVEYOR':
      return 1.0;
    case 'SHADE_INTERCEPTOR':
      return 0.96;
    case 'VIPER_INTERCEPTOR':
      return 0.94;
    case 'AEGIS_CARTOGRAPHER':
      return 0.88;
    case 'VESTA_MINER':
      return 0.92;
    case 'COURIER_FREIGHTER':
      return 0.9;
    case 'MERIDIAN_CORVETTE':
      return 0.82;
    case 'SOLARIS_FRIGATE':
      return 0.78;
    case 'VANGUARD_ESCORT':
      return 0.76;
    case 'ATLAS_FREIGHTER':
      return 0.76;
    case 'CERES_PROSPECTOR':
      return 0.75;
    case 'HEAVY_CRUISER':
      return 0.72;
    case 'TITAN_HAULER':
      return 0.68;
  }
}

function getSectorRootHz(sector: SectorData): number {
  const idx = Math.abs(sector.seed) % SECTOR_ROOT_PALETTE_HZ.length;
  return SECTOR_ROOT_PALETTE_HZ[idx] ?? 65.41;
}

/**
 * Evaluates continuous environmental audio weights and reactive exotic cues from
 * live simulation state without side effects.
 */
export function computeEnvironmentMix(
  state: UniverseState,
  sector: SectorData = getCurrentSector(state),
): SoundscapeEnvironmentMix {
  const { ship, worldTime, phenomenaState } = state;
  const sectorRootHz = getSectorRootHz(sector);
  const beamSweepGlow = clamp01(ship.beamSweepGlow);
  const emIntensity = clamp01(phenomenaState.emInterferenceIntensity);

  if (ship.isDocked) {
    return {
      dominant: 'DOCKED',
      docked: 1,
      blackHole: 0,
      pulsar: 0,
      nebula: 0,
      deepVoid: 0,
      starSystem: 0,
      starWarmth: 0,
      emIntensity: 0,
      beamSweepGlow: 0,
      pulsarCadenceHz: 1.6,
      sectorRootHz: 65.41, // Grounded C2 station refuge
    };
  }

  let blackHole = 0;
  let pulsar = 0;
  let pulsarCadenceHz = 2.0;
  let starWarmth = 0;

  // Evaluate stars: black holes, neutron stars (pulsars), and luminous star warmth
  for (let i = 0; i < sector.stars.length; i++) {
    const star = sector.stars[i];
    const pos = getStarPosition(star, worldTime);
    const dist = Math.hypot(ship.x - pos.x, ship.y - pos.y);

    if (star.objectKind === 'BLACK_HOLE') {
      // Mirrors visual black hole bleed: subtle sector presence + dramatic gravity well swell
      const prox = 0.24 + 0.76 * smoothstep(9500, 1200, dist);
      const gravBoost = clamp01(ship.gravityPullIntensity) * 0.35;
      blackHole = Math.max(blackHole, clamp01(prox + gravBoost));
    } else if (star.objectKind === 'NEUTRON_STAR') {
      const prox = 0.24 + 0.76 * smoothstep(8200, 1100, dist);
      const combined = clamp01(prox + beamSweepGlow * 0.45);
      if (combined > pulsar) {
        pulsar = combined;
        const spin = Math.abs(star.beamRotationSpeed ?? 0.85);
        // Translates relativistic beam spin into a gentle hypnotic pulse rate (1.5..4.0 Hz)
        pulsarCadenceHz = Math.max(1.4, Math.min(4.2, 1.15 + spin * 2.35));
      }
    } else {
      const lumScale = Math.max(0.75, Math.min(1.5, Math.sqrt(Math.max(0.2, star.luminosity))));
      const outer = Math.max(3600, star.radius * 12 * lumScale);
      const inner = Math.max(320, star.radius * 1.45);
      const prox = smoothstep(outer, inner, dist);
      starWarmth = Math.max(starWarmth, prox);
    }
  }
  starWarmth = clamp01(Math.max(starWarmth, clamp01(ship.thermalHeat) * 0.95));

  // Evaluate active phenomena (Magnetars, Ion Storms, Supernova Remnants)
  let nebula = sector.nebula.isNebula
    ? clamp01(0.45 + 0.55 * clamp01(sector.nebula.intensity))
    : 0;

  const activePhenomena =
    phenomenaState.sectorKey === sector.key
      ? phenomenaState.activePhenomena
      : sector.phenomena;

  for (let i = 0; i < activePhenomena.length; i++) {
    const phen = activePhenomena[i];
    const pos = getPhenomenonPosition(phen, sector, worldTime);
    const dist = Math.hypot(ship.x - pos.x, ship.y - pos.y);

    if (phen.kind === 'MAGNETAR') {
      const prox = 0.22 + 0.78 * smoothstep(8600, 1500, dist);
      const combined = clamp01(prox + emIntensity * 0.35);
      if (combined > pulsar) {
        pulsar = combined;
        const period = Math.max(4.5, phen.pulsePeriod || 6.2);
        pulsarCadenceHz = Math.max(1.4, Math.min(3.8, 13.5 / period));
      }
    } else if (phen.kind === 'ION_STORM') {
      const stormProx = smoothstep(4600, 750, dist) * 0.65;
      const combined = clamp01(Math.max(stormProx, emIntensity * 0.68));
      if (combined > pulsar) {
        pulsar = combined;
        pulsarCadenceHz = 2.8;
      }
    } else if (phen.kind === 'SUPERNOVA_REMNANT') {
      const remNebula = (0.32 + 0.68 * smoothstep(9500, 1600, dist)) * 0.88;
      nebula = Math.max(nebula, clamp01(remNebula));
      // Supernova remnants host a faint central pulsar core
      const remCore = smoothstep(2600, 380, dist) * 0.55;
      if (remCore > pulsar) {
        pulsar = remCore;
        pulsarCadenceHz = 2.1;
      }
    }
  }

  // Deep Space Dense Nebula Pockets locally enrich nebula ambience
  for (let i = 0; i < sector.pois.length; i++) {
    const poi = sector.pois[i];
    if (poi.kind !== 'DENSE_NEBULA_POCKET') continue;
    const dist = Math.hypot(ship.x - poi.x, ship.y - poi.y);
    const pocketNebula = smoothstep(3200, Math.max(300, poi.radius * 1.1), dist) * 0.9;
    nebula = Math.max(nebula, clamp01(pocketNebula));
  }

  // Deep Void weight: strongest in starless deep space & galactic voids, yielding to nebulae & exotics
  let rawVoid = 0;
  if (sector.kind === 'DEEP_SPACE') {
    rawVoid = sector.regionKind === 'GALACTIC_VOID' ? 1.0 : 0.84;
  } else if (sector.regionKind === 'GALACTIC_VOID') {
    rawVoid = 0.46 * (1 - starWarmth * 0.55);
  }
  const exoticMax = Math.max(blackHole, pulsar);
  const deepVoid = clamp01(rawVoid * (1 - nebula * 0.78) * (1 - exoticMax * 0.72));

  // Standard Star System weight fills remaining open exploration balance
  const starSystem = clamp01(
    1 - Math.max(blackHole, pulsar, nebula * 0.88, deepVoid),
  );

  let dominant: AmbientEnvironmentKind;
  if (blackHole >= 0.45 && blackHole >= pulsar) {
    dominant = 'BLACK_HOLE';
  } else if (pulsar >= 0.45) {
    dominant = 'PULSAR';
  } else if (nebula >= 0.4) {
    dominant = 'NEBULA';
  } else if (deepVoid >= 0.45) {
    dominant = 'DEEP_VOID';
  } else {
    dominant = 'STAR_SYSTEM';
  }

  return {
    dominant,
    docked: 0,
    blackHole,
    pulsar,
    nebula,
    deepVoid,
    starSystem,
    starWarmth,
    emIntensity,
    beamSweepGlow,
    pulsarCadenceHz,
    sectorRootHz,
  };
}

/**
 * Pure solver producing complete, bounded Web Audio synthesis targets for both
 * the adaptive ambient drone/pad and the velocity/thrust-scaled engine hum.
 */
export function computeSoundscapeTargets(
  state: UniverseState,
  ctx: SoundscapeComputeContext,
): SoundscapeTargets {
  const sector = getCurrentSector(state);
  const env = computeEnvironmentMix(state, sector);
  const { ship } = state;
  const screen = ctx.screen ?? 'PLAYING';
  const overlayActive = Boolean(ctx.overlayActive);

  // Master continuous ducking across lifecycle states
  let masterGain = 1.0;
  let overlaySoftenFactor = 1.0;
  if (ship.isDestroyed) {
    masterGain = 0.42;
    overlaySoftenFactor = 0.62;
  } else if (screen === 'TITLE_MENU') {
    // Dedicated title music replaces the sector drone on the title screen
    masterGain = 0.0001;
    overlaySoftenFactor = 0.82;
  } else if (screen === 'TRANSITIONING') {
    // Smoothly rise as the title theme crossfades out during launch
    masterGain = 0.55;
    overlaySoftenFactor = 0.92;
  } else if (overlayActive) {
    masterGain = 0.74;
    overlaySoftenFactor = 0.76;
  }

  // --- 1. Adaptive Ambient Pad / Drone synthesis parameters ---
  let ambient: AmbientAudioParams;

  if (env.docked >= 0.5) {
    // Cozy, pressurized Frontier Outpost shelter hum (warm C2 + G2 + gentle C3 air)
    ambient = {
      rootFreqHz: 65.41,
      fifthFreqHz: 98.0,
      shimmerFreqHz: 130.81,
      detuneCents: 3.5,
      filterFreqHz: 305 * overlaySoftenFactor,
      filterQ: 0.72,
      breathRateHz: 0.065,
      breathDepthHz: 24,
      padGain: 0.022,
      shimmerGain: 0.24,
      noiseFreqHz: 215,
      noiseQ: 0.75,
      noiseGain: 0.0085,
      subFreqHz: 43.65,
      subGain: 0.0001,
      pulsarFreqHz: 392,
      pulsarHarmonicHz: 587.33,
      pulsarFilterHz: 780,
      pulsarLfoHz: 1.6,
      pulsarGain: 0.0001,
    };
  } else {
    // Normalize base blend weights for non-docked environments
    const wVoid = env.deepVoid;
    const wNebula = env.nebula;
    const wSystem = env.starSystem;
    const wBh = env.blackHole;
    const wPulsar = env.pulsar;
    const baseSum = Math.max(0.001, wVoid + wNebula + wSystem + wBh + wPulsar);

    const archetype = sector.archetype;

    // Base pitch: deep void leans low (55 Hz), star/nebula follow sector root, black hole redshifts downward
    let baseRoot =
      (wVoid * 55.0 +
        wSystem * env.sectorRootHz +
        wNebula * env.sectorRootHz +
        wPulsar * Math.max(65.41, env.sectorRootHz) +
        wBh * (44.0 - wBh * 5.5)) /
      baseSum;

    if (archetype === 'SHIP_GRAVEYARD') {
      // Eerie low-frequency salvage soundscape: deeper sub-rooted drone
      baseRoot = Math.min(baseRoot * 0.82, 48.5);
    }

    // Harmonic fifth ratio: open 1.5x fifth normally, eerie flattened tritone-leaning interval near black holes & ship graveyards
    let fifthRatio = 1.5 - wBh * 0.086 + wPulsar * 0.004;
    if (archetype === 'SHIP_GRAVEYARD') {
      fifthRatio = Math.min(fifthRatio, 1.435);
    }
    const fifthFreqHz = baseRoot * fifthRatio;

    // Upper shimmer harmonic: lush major-9th (2.25x) in nebulae, glassy octave-fifth (3.0x) near pulsars, pure octave (2.0x) in void/systems
    const shimmerRatio =
      (wVoid * 2.0 +
        wSystem * 2.0 +
        wNebula * 2.25 +
        wPulsar * 3.0 +
        wBh * 1.98) /
      baseSum;
    const shimmerFreqHz = baseRoot * shimmerRatio;

    // Stereo shimmer detune width (lush slow chorus in nebulae, stark stillness in void)
    let detuneCents =
      (wVoid * 2.0 +
        wSystem * 5.0 +
        wNebula * 11.5 +
        wPulsar * 7.5 +
        wBh * 14.0) /
      baseSum;
    if (archetype === 'SHIP_GRAVEYARD') {
      detuneCents = Math.max(detuneCents, 9.5);
    } else if (archetype === 'BIO_SANCTUARY') {
      detuneCents = Math.max(detuneCents, 12.5);
    }

    // Pad lowpass brightness: dark in void/black hole/graveyard, warm in star systems, airy in nebulae, bright near pulsars
    let rawFilterHz =
      (wVoid * 205 +
        wSystem * (350 + env.starWarmth * 140) +
        wNebula * 840 +
        wPulsar * (980 + env.beamSweepGlow * 480) +
        wBh * 215) /
      baseSum;
    if (archetype === 'SHIP_GRAVEYARD') {
      rawFilterHz = Math.min(rawFilterHz * 0.65, 225);
    } else if (archetype === 'FORGE_SYSTEM') {
      rawFilterHz = Math.max(rawFilterHz, 440 + env.starWarmth * 180);
    } else if (archetype === 'BELT_CLUSTER') {
      rawFilterHz = Math.min(rawFilterHz, 340);
    }
    const filterFreqHz = Math.max(
      140,
      Math.min(1800, rawFilterHz * overlaySoftenFactor),
    );

    const filterQ = Math.max(
      0.6,
      Math.min(
        3.0,
        (wVoid * 0.75 +
          wSystem * 0.95 +
          wNebula * 1.35 +
          wPulsar * 1.9 +
          wBh * 1.6) /
          baseSum,
      ),
    );

    const breathRateHz =
      (wVoid * 0.055 +
        wSystem * 0.085 +
        wNebula * 0.125 +
        wPulsar * 0.16 +
        wBh * 0.07) /
      baseSum;

    const breathDepthHz =
      (wVoid * 22 +
        wSystem * 52 +
        wNebula * 120 +
        wPulsar * 135 +
        wBh * 42) /
      baseSum;

    // Subtle overall pad gain: quietest in stark void, fuller in nebula/exotic presence
    const padGain = Math.max(
      0.01,
      Math.min(
        0.032,
        (wVoid * 0.0135 +
          wSystem * (0.0185 + env.starWarmth * 0.004) +
          wNebula * 0.026 +
          wPulsar * (0.022 + env.beamSweepGlow * 0.006) +
          wBh * 0.024) /
          baseSum,
      ),
    );

    // Relative weight of the stereo detuned upper shimmer pair inside the pad
    const shimmerGain = clamp01(
      (wVoid * 0.12 +
        wSystem * 0.34 +
        wNebula * 0.78 +
        wPulsar * (0.64 + env.beamSweepGlow * 0.32) +
        wBh * 0.28) /
        baseSum,
    );

    // Atmospheric filtered pink-noise texture (ionized nebula mist, black hole tidal rumble, EM hiss)
    const noiseFreqHz = Math.max(
      85,
      Math.min(
        1800,
        ((wVoid * 165 +
          wSystem * (260 + env.starWarmth * 120) +
          wNebula * 640 +
          wPulsar * (1150 + env.emIntensity * 380) +
          wBh * 115) /
          baseSum) *
          overlaySoftenFactor,
      ),
    );

    const noiseQ = Math.max(
      0.6,
      Math.min(
        2.8,
        (wVoid * 0.7 +
          wSystem * 0.8 +
          wNebula * 1.15 +
          wPulsar * 1.7 +
          wBh * 1.85) /
          baseSum,
      ),
    );

    const noiseGain = Math.max(
      0.0018,
      Math.min(
        0.024,
        (wVoid * 0.0024 +
          wSystem * (0.0042 + env.starWarmth * 0.004) +
          wNebula * 0.0115 +
          wPulsar * (0.0085 + env.emIntensity * 0.008) +
          wBh * 0.019) /
          baseSum,
      ),
    );

    // Dedicated Black Hole / heavy gravity / Ship Graveyard eerie low-frequency sub-bass rumble
    const graveyardSubFloor = archetype === 'SHIP_GRAVEYARD' ? 0.56 : 0;
    const gravityDepth = Math.max(
      wBh,
      clamp01(ship.gravityPullIntensity) * 0.48,
      graveyardSubFloor,
    );
    const subFreqHz = Math.max(32, 43.5 - gravityDepth * 8.5);
    const subGain =
      gravityDepth > 0.04
        ? Math.min(0.032, 0.003 + Math.pow(gravityDepth, 1.25) * 0.028)
        : 0.0001;

    // Dedicated Pulsar / Magnetar / Relic Anomaly rhythmic crystalline shimmer layer
    const relicShimmerFloor = archetype === 'RELIC_ANOMALY' ? 0.28 : 0;
    const pulsarEnergy = clamp01(
      Math.max(
        wPulsar,
        env.beamSweepGlow * 0.9,
        env.emIntensity * 0.55,
        relicShimmerFloor,
      ),
    );
    const pulsarFreqHz = env.sectorRootHz * 6.0; // Glassy harmonic overtone (~330..495 Hz)
    const pulsarHarmonicHz = pulsarFreqHz * 1.5; // Crystalline upper fifth
    const pulsarFilterHz = Math.min(
      2600,
      (740 + pulsarEnergy * 780 + env.beamSweepGlow * 620) * overlaySoftenFactor,
    );
    const pulsarGain =
      pulsarEnergy > 0.04
        ? Math.min(
            0.022,
            0.0015 +
              Math.pow(pulsarEnergy, 1.2) * 0.0135 +
              env.beamSweepGlow * 0.007,
          )
        : 0.0001;

    ambient = {
      rootFreqHz: baseRoot,
      fifthFreqHz,
      shimmerFreqHz,
      detuneCents,
      filterFreqHz,
      filterQ,
      breathRateHz,
      breathDepthHz,
      padGain,
      shimmerGain,
      noiseFreqHz,
      noiseQ,
      noiseGain,
      subFreqHz,
      subGain,
      pulsarFreqHz,
      pulsarHarmonicHz,
      pulsarFilterHz,
      pulsarLfoHz: env.pulsarCadenceHz,
      pulsarGain,
    };
  }

  // --- 2. Soft Velocity & Thrust-Scaled Engine Hum ---
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const pitchScale = getHullEnginePitchScale(activeSpec.hullType);
  const engineActive =
    screen === 'PLAYING' &&
    ctx.controlsActive &&
    !overlayActive &&
    !ship.isDocked &&
    !ship.isDestroyed;

  let engine: EngineAudioParams;

  if (!engineActive) {
    engine = {
      active: false,
      pitchScale,
      speedNorm: 0,
      thrustLevel: 0,
      cruiseFactor: 0,
      baseFreqHz: 54 * pitchScale,
      overtoneFreqHz: 108 * pitchScale,
      filterFreqHz: 120,
      toneGain: 0.0001,
      noiseFreqHz: 190,
      noiseGain: 0.0001,
    };
  } else {
    const maneuverMax = Math.max(1, activeSpec.maneuverMaxSpeed);
    const cruiseMax = Math.max(maneuverMax + 1, activeSpec.cruiseMaxSpeed);
    const safeSpeed = Math.max(0, Number.isFinite(ship.speed) ? ship.speed : 0);
    const thrustLevel = clamp01(ship.thrustLevel);

    // Piecewise smooth velocity normalization: [0..0.55] in maneuver flight, [0.55..1.0] in supercruise
    const maneuverRatio = clamp01(safeSpeed / maneuverMax);
    const supercruiseExcess = clamp01(
      (safeSpeed - maneuverMax) / (cruiseMax - maneuverMax),
    );
    const speedNorm = clamp01(maneuverRatio * 0.55 + supercruiseExcess * 0.45);

    // Smooth cruise excitation factor combines cruise toggle/boost with actual high velocity
    const cruiseFactor = clamp01(
      (ship.cruiseActive ? 0.55 : 0) + supercruiseExcess * 0.45,
    );

    // Warm base turbine pitch rises gently with velocity, thrust, and supercruise spool
    const baseFreqHz =
      (54 + speedNorm * 46 + thrustLevel * 18 + cruiseFactor * 22) * pitchScale;

    // Harmonic overtone glides from warm fifth (1.5x) at low speed toward sleek octave (2.0x) in cruise
    const overtoneRatio = 1.5 + cruiseFactor * 0.5 + thrustLevel * 0.08;
    const overtoneFreqHz = baseFreqHz * overtoneRatio;

    // Dynamic lowpass keeps idle velvety and opens smoothly on thrust & cruise
    const filterFreqHz = Math.max(
      105,
      Math.min(
        620,
        118 + speedNorm * 165 + thrustLevel * 145 + cruiseFactor * 145,
      ),
    );

    // Subtle idle cabin presence (~0.004), scaling softly up with thrust & speed (~0.028 max)
    const toneGain = Math.min(
      0.03,
      0.0038 + speedNorm * 0.011 + thrustLevel * 0.0095 + cruiseFactor * 0.0055,
    );

    // Soft plasma-plume bandpass air rush: virtually silent at rest, velvety rush on thrust & cruise
    const thrustDrive = Math.max(thrustLevel, supercruiseExcess * 0.72);
    const noiseFreqHz = Math.max(
      150,
      Math.min(720, 175 + thrustDrive * 240 + cruiseFactor * 195),
    );
    const noiseGain =
      thrustDrive > 0.015 || cruiseFactor > 0.1
        ? Math.min(
            0.0155,
            0.0002 +
              thrustLevel * 0.0082 +
              speedNorm * 0.0032 +
              cruiseFactor * 0.0038,
          )
        : 0.0001;

    engine = {
      active: true,
      pitchScale,
      speedNorm,
      thrustLevel,
      cruiseFactor,
      baseFreqHz,
      overtoneFreqHz,
      filterFreqHz,
      toneGain,
      noiseFreqHz,
      noiseGain,
    };
  }

  return {
    masterGain,
    overlaySoftenFactor,
    environment: env,
    ambient,
    engine,
  };
}
