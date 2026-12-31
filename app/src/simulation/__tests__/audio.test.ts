import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpaceAudioEngine } from '../audio';
import { createUniverseState, getCurrentSector } from '../engine';
import { createOwnedShipFromHull } from '../ships';
import {
  computeSoundscapeTargets,
  getHullEnginePitchScale,
} from '../soundscape';
import type { SectorData, UniverseState } from '../../types/universe';

function withCurrentSectorOverride(
  state: UniverseState,
  mutate: (sector: SectorData) => SectorData,
): UniverseState {
  const sector = getCurrentSector(state);
  const nextSector = mutate(sector);
  return {
    ...state,
    sectors: {
      ...state.sectors,
      [sector.key]: nextSector,
    },
  };
}

class MockAudioParam {
  value = 0;
  setValueCalls: Array<{ value: number; time: number }> = [];
  setTargetCalls: Array<{ value: number; time: number; tau: number }> = [];
  cancelCalls: number[] = [];

  setValueAtTime(value: number, time: number): this {
    this.value = value;
    this.setValueCalls.push({ value, time });
    return this;
  }

  linearRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }

  exponentialRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }

  setTargetAtTime(value: number, time: number, tau: number): this {
    this.value = value;
    this.setTargetCalls.push({ value, time, tau });
    return this;
  }

  cancelScheduledValues(time: number): this {
    this.cancelCalls.push(time);
    return this;
  }
}

class MockAudioNode {
  connectedTo: unknown[] = [];
  disconnected = false;
  connect(dest: unknown): unknown {
    this.connectedTo.push(dest);
    return dest;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

class MockGainNode extends MockAudioNode {
  gain = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = 'sine';
  frequency = new MockAudioParam();
  detune = new MockAudioParam();
  started = false;
  stopped = false;

  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = 'lowpass';
  frequency = new MockAudioParam();
  Q = new MockAudioParam();
}

class MockBufferSourceNode extends MockAudioNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  started = false;
  stopped = false;

  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

class MockStereoPannerNode extends MockAudioNode {
  pan = new MockAudioParam();
}

class MockAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  sampleRate = 8000;
  destination = new MockAudioNode();
  oscillators: MockOscillatorNode[] = [];
  gains: MockGainNode[] = [];
  filters: MockBiquadFilterNode[] = [];
  bufferSources: MockBufferSourceNode[] = [];
  panners: MockStereoPannerNode[] = [];
  buffers: Array<{ channels: Float32Array[]; length: number; sampleRate: number }> = [];
  suspendCount = 0;
  resumeCount = 0;
  enableStereoPanner = true;

  createOscillator(): MockOscillatorNode {
    const osc = new MockOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }

  createGain(): MockGainNode {
    const gain = new MockGainNode();
    this.gains.push(gain);
    return gain;
  }

  createBiquadFilter(): MockBiquadFilterNode {
    const filter = new MockBiquadFilterNode();
    this.filters.push(filter);
    return filter;
  }

  createBufferSource(): MockBufferSourceNode {
    const src = new MockBufferSourceNode();
    this.bufferSources.push(src);
    return src;
  }

  createBuffer(numChannels: number, length: number, sampleRate: number) {
    const channels = Array.from({ length: numChannels }, () => new Float32Array(length));
    const buf = {
      channels,
      length,
      sampleRate,
      numberOfChannels: numChannels,
      duration: length / sampleRate,
      getChannelData: (ch: number) => channels[ch],
    };
    this.buffers.push({ channels, length, sampleRate });
    return buf;
  }

  createStereoPanner(): MockStereoPannerNode {
    const panner = new MockStereoPannerNode();
    this.panners.push(panner);
    return panner;
  }

  suspend(): Promise<void> {
    this.suspendCount += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }

  resume(): Promise<void> {
    this.resumeCount += 1;
    this.state = 'running';
    return Promise.resolve();
  }
}

describe('Adaptive Ambient Soundscape & Engine Audio', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    vi.useRealTimers();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  describe('computeSoundscapeTargets — Environment Shifts', () => {
    it('switches to warm sheltered DOCKED ambience and silences engines when docked', () => {
      const base = createUniverseState('AUDIO-DOCK-1');
      const dockedState: UniverseState = {
        ...base,
        ship: {
          ...base.ship,
          isDocked: true,
          dockedStationName: 'Helios Outpost',
          speed: 0,
          thrustLevel: 0,
        },
      };

      const targets = computeSoundscapeTargets(dockedState, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      expect(targets.environment.dominant).toBe('DOCKED');
      expect(targets.environment.docked).toBe(1);
      expect(targets.ambient.rootFreqHz).toBeCloseTo(65.41, 1);
      expect(targets.ambient.fifthFreqHz).toBeCloseTo(98.0, 1);
      expect(targets.ambient.subGain).toBeLessThanOrEqual(0.0002);
      expect(targets.ambient.pulsarGain).toBeLessThanOrEqual(0.0002);
      expect(targets.engine.active).toBe(false);
      expect(targets.engine.toneGain).toBeLessThanOrEqual(0.0002);
      expect(targets.engine.noiseGain).toBeLessThanOrEqual(0.0002);
    });

    it('creates a lush, bright, shimmering pad in nebulae vs a stark, dark, quiet drone in deep void', () => {
      const base = createUniverseState('AUDIO-ENV-COMPARE');

      const voidState = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        kind: 'DEEP_SPACE',
        regionKind: 'GALACTIC_VOID',
        stars: [],
        pois: [],
        phenomena: [],
        nebula: {
          ...sector.nebula,
          isNebula: false,
          intensity: 0,
        },
      }));

      const nebulaState = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        kind: 'DEEP_SPACE',
        regionKind: 'GALACTIC_ARM',
        stars: [],
        pois: [],
        phenomena: [],
        nebula: {
          ...sector.nebula,
          isNebula: true,
          intensity: 0.92,
        },
      }));

      const voidTargets = computeSoundscapeTargets(voidState, {
        controlsActive: true,
        screen: 'PLAYING',
      });
      const nebTargets = computeSoundscapeTargets(nebulaState, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      expect(voidTargets.environment.dominant).toBe('DEEP_VOID');
      expect(nebTargets.environment.dominant).toBe('NEBULA');
      expect(nebTargets.ambient.filterFreqHz).toBeGreaterThan(
        voidTargets.ambient.filterFreqHz * 2.5,
      );
      expect(nebTargets.ambient.shimmerGain).toBeGreaterThan(
        voidTargets.ambient.shimmerGain * 3,
      );
      expect(nebTargets.ambient.detuneCents).toBeGreaterThan(
        voidTargets.ambient.detuneCents * 2.5,
      );
      expect(nebTargets.ambient.noiseGain).toBeGreaterThan(
        voidTargets.ambient.noiseGain * 2.5,
      );
      expect(nebTargets.ambient.padGain).toBeGreaterThan(
        voidTargets.ambient.padGain,
      );
    });

    it('locally boosts nebula ambience when flying near a Deep Space Dense Nebula Pocket', () => {
      const base = createUniverseState('AUDIO-NEB-POCKET');
      const stateWithPocket = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        kind: 'DEEP_SPACE',
        regionKind: 'GALACTIC_VOID',
        stars: [],
        phenomena: [],
        nebula: { ...sector.nebula, isNebula: false, intensity: 0 },
        pois: [
          {
            id: 'poi-neb-0',
            name: 'Nebula Pocket X1',
            kind: 'DENSE_NEBULA_POCKET',
            x: 1000,
            y: 0,
            radius: 340,
            seed: 42,
            pulseSpeed: 1,
            pulseOffset: 0,
            color: '#38BDF8',
            secondaryColor: '#2DD4BF',
          },
        ],
      }));

      const far = computeSoundscapeTargets(
        { ...stateWithPocket, ship: { ...stateWithPocket.ship, x: -5000, y: 0 } },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const near = computeSoundscapeTargets(
        { ...stateWithPocket, ship: { ...stateWithPocket.ship, x: 1150, y: 0 } },
        { controlsActive: true, screen: 'PLAYING' },
      );

      expect(far.environment.dominant).toBe('DEEP_VOID');
      expect(near.environment.dominant).toBe('NEBULA');
      expect(near.environment.nebula).toBeGreaterThan(0.75);
      expect(near.ambient.filterFreqHz).toBeGreaterThan(far.ambient.filterFreqHz * 2);
    });

    it('engages deep sub-bass gravitational drone and downward pitch shift near a Black Hole', () => {
      const base = createUniverseState('AUDIO-BLACK-HOLE');
      const bhBase = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        kind: 'EXOTIC_SYSTEM',
        nebula: { ...sector.nebula, isNebula: false, intensity: 0 },
        phenomena: [],
        stars: [
          {
            id: 'bh-0',
            name: 'Abyss Singularity',
            objectKind: 'BLACK_HOLE',
            spectralClass: null,
            luminosity: 0.3,
            radius: 150,
            color: '#F59E0B',
            coreColor: '#02040A',
            glowColor: 'rgba(245, 158, 11, 0.58)',
            orbitRadius: 0,
            orbitSpeed: 0,
            initialAngle: 0,
            gravityRadius: 3400,
            gravityStrength: 260,
          },
        ],
      }));

      const farBh = computeSoundscapeTargets(
        {
          ...bhBase,
          ship: { ...bhBase.ship, x: 9200, y: 0, gravityPullIntensity: 0 },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const closeBh = computeSoundscapeTargets(
        {
          ...bhBase,
          ship: { ...bhBase.ship, x: 950, y: 0, gravityPullIntensity: 0.75 },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );

      expect(closeBh.environment.dominant).toBe('BLACK_HOLE');
      expect(closeBh.environment.blackHole).toBeGreaterThan(farBh.environment.blackHole);
      expect(closeBh.ambient.subGain).toBeGreaterThan(0.02);
      expect(closeBh.ambient.subFreqHz).toBeLessThan(farBh.ambient.subFreqHz);
      expect(closeBh.ambient.rootFreqHz).toBeLessThan(50);
      expect(closeBh.ambient.noiseGain).toBeGreaterThan(farBh.ambient.noiseGain);
    });

    it('engages rhythmic crystalline pulsar shimmer near a Neutron Star and surges during beam sweeps', () => {
      const base = createUniverseState('AUDIO-PULSAR');
      const pulsarBase = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        kind: 'EXOTIC_SYSTEM',
        nebula: { ...sector.nebula, isNebula: false, intensity: 0 },
        phenomena: [],
        stars: [
          {
            id: 'psr-0',
            name: 'Vela PSR',
            objectKind: 'NEUTRON_STAR',
            spectralClass: null,
            luminosity: 0.16,
            radius: 52,
            color: '#67E8F9',
            coreColor: '#ECFEFF',
            glowColor: 'rgba(56, 189, 248, 0.72)',
            orbitRadius: 0,
            orbitSpeed: 0,
            initialAngle: 0,
            gravityRadius: 2350,
            gravityStrength: 185,
            beamRotationSpeed: 1.05,
            beamInitialAngle: 0,
          },
        ],
      }));

      const nearPulsar = computeSoundscapeTargets(
        {
          ...pulsarBase,
          ship: { ...pulsarBase.ship, x: 1200, y: 0, beamSweepGlow: 0 },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const sweptByBeam = computeSoundscapeTargets(
        {
          ...pulsarBase,
          ship: { ...pulsarBase.ship, x: 1200, y: 0, beamSweepGlow: 0.9 },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );

      expect(nearPulsar.environment.dominant).toBe('PULSAR');
      expect(nearPulsar.ambient.pulsarGain).toBeGreaterThan(0.01);
      expect(nearPulsar.ambient.pulsarLfoHz).toBeGreaterThan(3.0);
      expect(sweptByBeam.ambient.pulsarGain).toBeGreaterThan(
        nearPulsar.ambient.pulsarGain,
      );
      expect(sweptByBeam.ambient.pulsarFilterHz).toBeGreaterThan(
        nearPulsar.ambient.pulsarFilterHz,
      );

      // Approaching an active Magnetar phenomenon also activates the pulsar rhythmic shimmer
      const magnetarState = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        kind: 'DEEP_SPACE',
        stars: [],
        nebula: { ...sector.nebula, isNebula: false, intensity: 0 },
      }));
      const withMagnetar: UniverseState = {
        ...magnetarState,
        ship: { ...magnetarState.ship, x: 900, y: 0 },
        phenomenaState: {
          ...magnetarState.phenomenaState,
          sectorKey: getCurrentSector(magnetarState).key,
          emInterferenceIntensity: 0.5,
          activePhenomena: [
            {
              id: 'mag-0',
              kind: 'MAGNETAR',
              name: 'SGR-1806 Magnetar',
              x: 0,
              y: 0,
              innerRadius: 56,
              outerRadius: 480,
              scanRadius: 2150,
              seed: 99,
              primaryColor: '#C084FC',
              secondaryColor: '#38BDF8',
              accentColor: '#F472B6',
              pulsePeriod: 6.0,
              pulsePhase: 0,
              maxPulseRadius: 8500,
            },
          ],
        },
      };
      const magTargets = computeSoundscapeTargets(withMagnetar, {
        controlsActive: true,
        screen: 'PLAYING',
      });
      expect(magTargets.environment.dominant).toBe('PULSAR');
      expect(magTargets.ambient.pulsarGain).toBeGreaterThan(0.01);
    });

    it('shifts SHIP_GRAVEYARD sectors into an eerie low-frequency soundscape with sub-bass presence', () => {
      const base = createUniverseState('AUDIO-GRAVEYARD');
      const standardState = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        archetype: 'FRONTIER_STANDARD',
        kind: 'SINGLE_STAR',
        nebula: { ...sector.nebula, isNebula: false, intensity: 0 },
        phenomena: [],
      }));
      const graveyardState = withCurrentSectorOverride(base, (sector) => ({
        ...sector,
        archetype: 'SHIP_GRAVEYARD',
        kind: 'SINGLE_STAR',
        nebula: { ...sector.nebula, isNebula: false, intensity: 0 },
        phenomena: [],
      }));

      const standardTargets = computeSoundscapeTargets(standardState, {
        controlsActive: true,
        screen: 'PLAYING',
      });
      const graveyardTargets = computeSoundscapeTargets(graveyardState, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      expect(graveyardTargets.ambient.rootFreqHz).toBeLessThanOrEqual(48.6);
      expect(graveyardTargets.ambient.rootFreqHz).toBeLessThan(
        standardTargets.ambient.rootFreqHz,
      );
      expect(graveyardTargets.ambient.filterFreqHz).toBeLessThan(
        standardTargets.ambient.filterFreqHz,
      );
      expect(graveyardTargets.ambient.subGain).toBeGreaterThan(0.012);
    });

    it('keeps every audio target finite and bounded even with non-finite ship telemetry', () => {
      const base = createUniverseState('AUDIO-FINITE');
      const corrupt: UniverseState = {
        ...base,
        ship: {
          ...base.ship,
          speed: Number.NaN,
          thrustLevel: Number.POSITIVE_INFINITY,
          gravityPullIntensity: Number.NaN,
          beamSweepGlow: Number.NaN,
          thermalHeat: Number.NaN,
        },
      };

      const targets = computeSoundscapeTargets(corrupt, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      for (const value of Object.values(targets.ambient)) {
        expect(Number.isFinite(value)).toBe(true);
      }
      for (const [key, value] of Object.entries(targets.engine)) {
        if (key === 'active') continue;
        expect(Number.isFinite(value as number)).toBe(true);
      }
    });

    it('scales engine hum cleanly across idle, maneuver thrust, supercruise, overlays, and hull classes', () => {
      const base = createUniverseState('AUDIO-ENGINE');

      const idle = computeSoundscapeTargets(
        {
          ...base,
          ship: { ...base.ship, isDocked: false, speed: 0, thrustLevel: 0, cruiseActive: false },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const coasting = computeSoundscapeTargets(
        {
          ...base,
          ship: { ...base.ship, isDocked: false, speed: 360, thrustLevel: 0, cruiseActive: false },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const thrusting = computeSoundscapeTargets(
        {
          ...base,
          ship: { ...base.ship, isDocked: false, speed: 460, thrustLevel: 1, cruiseActive: false },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const supercruise = computeSoundscapeTargets(
        {
          ...base,
          ship: { ...base.ship, isDocked: false, speed: 1650, thrustLevel: 1, cruiseActive: true },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );

      expect(idle.engine.active).toBe(true);
      expect(idle.engine.toneGain).toBeGreaterThan(0.002);
      expect(idle.engine.toneGain).toBeLessThan(0.006);
      expect(idle.engine.noiseGain).toBeLessThanOrEqual(0.0002);

      expect(coasting.engine.baseFreqHz).toBeGreaterThan(idle.engine.baseFreqHz);
      expect(coasting.engine.toneGain).toBeGreaterThan(idle.engine.toneGain);

      expect(thrusting.engine.baseFreqHz).toBeGreaterThan(coasting.engine.baseFreqHz);
      expect(thrusting.engine.filterFreqHz).toBeGreaterThan(coasting.engine.filterFreqHz);
      expect(thrusting.engine.noiseGain).toBeGreaterThan(0.005);

      expect(supercruise.engine.baseFreqHz).toBeGreaterThan(thrusting.engine.baseFreqHz);
      expect(supercruise.engine.overtoneFreqHz).toBeGreaterThan(thrusting.engine.overtoneFreqHz);
      expect(supercruise.engine.filterFreqHz).toBeGreaterThan(thrusting.engine.filterFreqHz);
      expect(supercruise.engine.toneGain).toBeGreaterThan(thrusting.engine.toneGain);

      // Silenced while overlay open, on title menu, or ship destroyed
      const overlayPaused = computeSoundscapeTargets(supercruise ? { ...base, ship: { ...base.ship, speed: 1200, thrustLevel: 1 } } : base, {
        controlsActive: false,
        screen: 'PLAYING',
        overlayActive: true,
      });
      expect(overlayPaused.engine.active).toBe(false);
      expect(overlayPaused.masterGain).toBeLessThan(1.0);
      expect(overlayPaused.masterGain).toBeGreaterThan(0.5);

      const titleMenu = computeSoundscapeTargets(base, {
        controlsActive: false,
        screen: 'TITLE_MENU',
      });
      expect(titleMenu.engine.active).toBe(false);
      expect(titleMenu.masterGain).toBeLessThan(0.8);

      const destroyed = computeSoundscapeTargets(
        { ...base, ship: { ...base.ship, isDestroyed: true } },
        { controlsActive: true, screen: 'PLAYING' },
      );
      expect(destroyed.engine.active).toBe(false);

      // Distinct hull pitch voices: agile scout > surveyor > cartographer > freighter > heavy cruiser
      expect(getHullEnginePitchScale('VANGUARD_DART')).toBeGreaterThan(
        getHullEnginePitchScale('HELIOS_SURVEYOR'),
      );
      expect(getHullEnginePitchScale('HELIOS_SURVEYOR')).toBeGreaterThan(
        getHullEnginePitchScale('AEGIS_CARTOGRAPHER'),
      );
      expect(getHullEnginePitchScale('AEGIS_CARTOGRAPHER')).toBeGreaterThan(
        getHullEnginePitchScale('ATLAS_FREIGHTER'),
      );
      expect(getHullEnginePitchScale('ATLAS_FREIGHTER')).toBeGreaterThan(
        getHullEnginePitchScale('HEAVY_CRUISER'),
      );

      const dartShip = createOwnedShipFromHull('VANGUARD_DART');
      const atlasShip = createOwnedShipFromHull('ATLAS_FREIGHTER');
      const dartTargets = computeSoundscapeTargets(
        {
          ...base,
          activeShipId: dartShip.id,
          hangarShips: [dartShip],
          ship: { ...base.ship, speed: 300, thrustLevel: 0.5 },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      const atlasTargets = computeSoundscapeTargets(
        {
          ...base,
          activeShipId: atlasShip.id,
          hangarShips: [atlasShip],
          ship: { ...base.ship, speed: 300, thrustLevel: 0.5 },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      expect(dartTargets.engine.baseFreqHz).toBeGreaterThan(
        atlasTargets.engine.baseFreqHz,
      );
    });
  });

  describe('SpaceAudioEngine — Web Audio Graph Lifecycle', () => {
    function installMockAudioContext(options?: { stereoPanner?: boolean }) {
      const created: MockAudioContext[] = [];
      class InstalledMockAudioContext extends MockAudioContext {
        constructor() {
          super();
          if (options?.stereoPanner === false) {
            // @ts-expect-error simulating minimal AudioContext without StereoPannerNode
            this.createStereoPanner = undefined;
          }
          created.push(this);
        }
      }
      globalThis.window = {
        AudioContext: InstalledMockAudioContext,
      } as unknown as Window & typeof globalThis;
      return created;
    }

    it('never eagerly creates an AudioContext before user interaction, then builds & modulates smoothly once unlocked', () => {
      const contexts = installMockAudioContext();
      const engine = new SpaceAudioEngine();
      const base = createUniverseState('AUDIO-GRAPH-1');
      const idleTargets = computeSoundscapeTargets(base, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      // Pre-gesture frame update must not create an AudioContext
      engine.updateSoundscape(idleTargets);
      expect(contexts.length).toBe(0);
      expect(engine.hasActiveSoundscape()).toBe(false);

      // User gesture unlocks Web Audio
      engine.unlock();
      expect(contexts.length).toBe(1);

      // First active update builds continuous ambient + engine graph with seamless 2-channel noise
      engine.updateSoundscape(idleTargets);
      expect(engine.hasActiveSoundscape()).toBe(true);
      const ctx = contexts[0];
      expect(ctx.buffers.length).toBe(1);
      expect(ctx.buffers[0].channels.length).toBe(2);
      // Verify pink noise buffer is finite & normalized
      for (const ch of ctx.buffers[0].channels) {
        let peak = 0;
        let allFinite = true;
        for (let i = 0; i < ch.length; i++) {
          if (!Number.isFinite(ch[i])) {
            allFinite = false;
            break;
          }
          peak = Math.max(peak, Math.abs(ch[i]));
        }
        expect(allFinite).toBe(true);
        expect(peak).toBeGreaterThan(0.5);
        expect(peak).toBeLessThanOrEqual(0.86);
      }

      // Calling updateSoundscape with identical targets avoids redundant setTargetAtTime churn
      const initialEngineFreqCalls =
        ctx.oscillators[ctx.oscillators.length - 2].frequency.setTargetCalls.length;
      engine.updateSoundscape(idleTargets);
      expect(
        ctx.oscillators[ctx.oscillators.length - 2].frequency.setTargetCalls.length,
      ).toBe(initialEngineFreqCalls);

      // Engaging supercruise & thrust updates engine params smoothly
      const cruiseTargets = computeSoundscapeTargets(
        {
          ...base,
          ship: { ...base.ship, speed: 1500, thrustLevel: 1, cruiseActive: true },
        },
        { controlsActive: true, screen: 'PLAYING' },
      );
      engine.updateSoundscape(cruiseTargets);
      expect(
        ctx.oscillators[ctx.oscillators.length - 2].frequency.setTargetCalls.length,
      ).toBeGreaterThan(initialEngineFreqCalls);

      engine.stopContinuousAudio(true);
      expect(engine.hasActiveSoundscape()).toBe(false);
    });

    it('handles rapid mute -> unmute cleanly without stale teardown killing the recreated graph', () => {
      vi.useFakeTimers();
      const contexts = installMockAudioContext();
      const engine = new SpaceAudioEngine();
      const base = createUniverseState('AUDIO-MUTE-RACE');
      const targets = computeSoundscapeTargets(base, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      engine.unlock();
      engine.updateSoundscape(targets);
      const ctx = contexts[0];
      const firstOscCount = ctx.oscillators.length;
      expect(engine.hasActiveSoundscape()).toBe(true);

      // Mute schedules async fade-out teardown (180ms)
      engine.setMuted(true);
      expect(engine.hasActiveSoundscape()).toBe(false);

      // Rapidly unmute before 180ms elapses and build a fresh soundscape graph
      vi.advanceTimersByTime(50);
      engine.setMuted(false);
      engine.updateSoundscape(targets);
      expect(engine.hasActiveSoundscape()).toBe(true);
      expect(ctx.oscillators.length).toBe(firstOscCount * 2);

      // When stale teardown fires, only the first graph's oscillators are stopped
      vi.advanceTimersByTime(200);
      expect(engine.hasActiveSoundscape()).toBe(true);
      for (let i = 0; i < firstOscCount; i++) {
        expect(ctx.oscillators[i].stopped).toBe(true);
      }
      for (let i = firstOscCount; i < ctx.oscillators.length; i++) {
        expect(ctx.oscillators[i].stopped).toBe(false);
      }

      engine.stopContinuousAudio(true);
      for (const osc of ctx.oscillators) {
        expect(osc.stopped).toBe(true);
      }
    });

    it('silences and suspends when page is hidden, resumes on return, and works without StereoPannerNode', () => {
      const contexts = installMockAudioContext({ stereoPanner: false });
      const engine = new SpaceAudioEngine();
      const base = createUniverseState('AUDIO-VISIBILITY');
      const targets = computeSoundscapeTargets(base, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      engine.unlock();
      engine.updateSoundscape(targets);
      expect(engine.hasActiveSoundscape()).toBe(true);
      const ctx = contexts[0];
      expect(ctx.panners.length).toBe(0);

      // Tab hidden -> tears down continuous soundscape & suspends AudioContext
      engine.setPageHidden(true);
      expect(engine.hasActiveSoundscape()).toBe(false);
      expect(ctx.suspendCount).toBe(1);
      expect(ctx.state).toBe('suspended');

      // Updates while hidden must not recreate soundscape
      engine.updateSoundscape(targets);
      expect(engine.hasActiveSoundscape()).toBe(false);

      // Tab visible again -> resumes context and rebuilds soundscape cleanly
      engine.setPageHidden(false);
      expect(ctx.resumeCount).toBe(1);
      expect(ctx.state).toBe('running');
      engine.updateSoundscape(targets);
      expect(engine.hasActiveSoundscape()).toBe(true);

      engine.stopContinuousAudio(true);
    });
  });

  describe('SpaceAudioEngine — Overhauled Multi-Layered SFX & Bus', () => {
    class FullDspMockAudioContext extends MockAudioContext {
      compressors: Array<MockAudioNode & {
        threshold: MockAudioParam;
        knee: MockAudioParam;
        ratio: MockAudioParam;
        attack: MockAudioParam;
        release: MockAudioParam;
      }> = [];
      convolvers: Array<MockAudioNode & { buffer: AudioBuffer | null }> = [];
      waveShapers: Array<MockAudioNode & { curve: Float32Array | null; oversample: OverSampleType }> = [];

      createDynamicsCompressor() {
        const node = Object.assign(new MockAudioNode(), {
          threshold: new MockAudioParam(),
          knee: new MockAudioParam(),
          ratio: new MockAudioParam(),
          attack: new MockAudioParam(),
          release: new MockAudioParam(),
        });
        this.compressors.push(node);
        return node;
      }

      createConvolver() {
        const node = Object.assign(new MockAudioNode(), {
          buffer: null as AudioBuffer | null,
        });
        this.convolvers.push(node);
        return node;
      }

      createWaveShaper() {
        const node = Object.assign(new MockAudioNode(), {
          curve: null as Float32Array | null,
          oversample: 'none' as OverSampleType,
        });
        this.waveShapers.push(node);
        return node;
      }
    }

    it('lazily initializes master limiter, space reverb convolver, and soft-clipper on first SFX and plays every cue cleanly', () => {
      const contexts: FullDspMockAudioContext[] = [];
      class InstalledFullCtx extends FullDspMockAudioContext {
        constructor() {
          super();
          contexts.push(this);
        }
      }
      globalThis.window = {
        AudioContext: InstalledFullCtx,
      } as unknown as Window & typeof globalThis;

      const engine = new SpaceAudioEngine();
      engine.unlock();
      const ctx = contexts[0];

      // SFX bus must not be eagerly built on unlock alone
      expect(ctx.compressors.length).toBe(0);
      expect(ctx.convolvers.length).toBe(0);
      expect(ctx.waveShapers.length).toBe(0);

      // First SFX builds the shared bus once with finite stereo reverb IR & soft-clip curve
      engine.playShipDestroyed();
      expect(ctx.compressors.length).toBe(1);
      expect(ctx.convolvers.length).toBe(1);
      expect(ctx.waveShapers.length).toBe(1);
      expect(ctx.convolvers[0].buffer).not.toBeNull();
      expect(ctx.waveShapers[0].curve).not.toBeNull();
      // Multi-layered explosion uses both tones and noise bursts
      expect(ctx.oscillators.length).toBeGreaterThanOrEqual(2);
      expect(ctx.bufferSources.length).toBeGreaterThanOrEqual(4);

      // Exercise every SFX cue across the engine without throwing
      ctx.currentTime += 1.0;
      engine.playLaunch();
      engine.playCruiseToggle(true);
      engine.playCruiseToggle(false);
      engine.playSectorWarp(true);
      engine.playSectorWarp(false);
      engine.playBoundaryBounce();
      engine.playWarpInterlock();
      engine.playAsteroidBump();
      engine.playBioSighting();
      engine.playBioShockwave();
      engine.playPhenomenonSighting();
      engine.playEmPulse();
      engine.playDocking(true);
      engine.playDocking(false);
      engine.playSensorPulse();
      engine.playScanLock(true);
      engine.playScanLock(false);
      engine.playCargoTransfer();
      engine.playCargoJettison();
      engine.playMiningHarvest();
      engine.playAsteroidDepleted();
      engine.playCargoHoldFull();
      engine.playShieldHit();
      engine.playHullHit();
      engine.playShieldDepleted();
      engine.playRepairComplete();
      engine.playMilestoneChime();
      engine.playRouteArrival();
      engine.playSalvageRecovered();
      engine.playSalvageFuseAlarm();
      engine.playDerelictDetonation();
      engine.playWeaponFire('PULSE_LASER');
      engine.playWeaponFire('TWIN_AUTOCANNON');
      engine.playWeaponFire('POINT_DEFENSE_TURRET');
      engine.playWeaponFire('HEAVY_PLASMA_ARRAY');
      engine.playWeaponImpact();
      engine.playWeaponOverheat();
      engine.playHostileAlert();
      engine.playHostileFire();
      engine.playHostileDestroyed();
      engine.playUiTick();

      // Shared SFX bus nodes are reused (never duplicated per cue)
      expect(ctx.compressors.length).toBe(1);
      expect(ctx.convolvers.length).toBe(1);
      expect(ctx.waveShapers.length).toBe(1);
    });

    it('throttles rapid repeated high-frequency cues and supports minimal AudioContext fallback', () => {
      const contexts: MockAudioContext[] = [];
      class MinimalCtx extends MockAudioContext {
        constructor() {
          super();
          // @ts-expect-error simulating minimal AudioContext without StereoPannerNode
          this.createStereoPanner = undefined;
          contexts.push(this);
        }
      }
      globalThis.window = {
        AudioContext: MinimalCtx,
      } as unknown as Window & typeof globalThis;

      const engine = new SpaceAudioEngine();
      engine.playUiTick();
      const ctx = contexts[0];
      const oscAfterFirst = ctx.oscillators.length;
      const noiseAfterFirst = ctx.bufferSources.length;

      // Immediate second call within 25ms throttle window is ignored
      ctx.currentTime += 0.01;
      engine.playUiTick();
      expect(ctx.oscillators.length).toBe(oscAfterFirst);
      expect(ctx.bufferSources.length).toBe(noiseAfterFirst);

      // Once throttle window elapses, next tick fires normally
      ctx.currentTime += 0.05;
      engine.playUiTick();
      expect(ctx.oscillators.length).toBeGreaterThan(oscAfterFirst);
      expect(ctx.bufferSources.length).toBeGreaterThan(noiseAfterFirst);
    });

    it('modulates and cleanly tears down the upgraded mining beam with impact crackle', () => {
      const contexts: MockAudioContext[] = [];
      class InstalledCtx extends MockAudioContext {
        constructor() {
          super();
          contexts.push(this);
        }
      }
      globalThis.window = {
        AudioContext: InstalledCtx,
      } as unknown as Window & typeof globalThis;

      const engine = new SpaceAudioEngine();
      engine.setMiningBeamAudio(true, false);
      const ctx = contexts[0];

      // Base + harmonic + flutter LFO oscillators, plus crackle noise buffer source
      expect(ctx.oscillators.length).toBe(3);
      expect(ctx.bufferSources.length).toBe(1);

      // Switching to surface impact modulates filter, flutter depth, and crackle gain
      engine.setMiningBeamAudio(true, true);
      const crackleGainNode = ctx.gains[ctx.gains.length - 1];
      expect(crackleGainNode.gain.setTargetCalls.length).toBeGreaterThan(0);
      expect(
        crackleGainNode.gain.setTargetCalls[crackleGainNode.gain.setTargetCalls.length - 1]
          .value,
      ).toBeGreaterThan(0.01);

      // Deactivating stops all beam oscillators and crackle noise source
      engine.setMiningBeamAudio(false, false);
      for (const osc of ctx.oscillators) {
        expect(osc.stopped).toBe(true);
      }
      for (const src of ctx.bufferSources) {
        expect(src.stopped).toBe(true);
      }
    });
  });

  describe('Title Screen Ambient Music & Drop-In File Slot', () => {
    function installMockAudioContextWithDecode() {
      const contexts: Array<
        MockAudioContext & {
          decodeAudioData: (buf: ArrayBuffer) => Promise<AudioBuffer>;
        }
      > = [];
      class DecodeMockAudioContext extends MockAudioContext {
        constructor() {
          super();
          contexts.push(this);
        }
        decodeAudioData(_buf: ArrayBuffer): Promise<AudioBuffer> {
          return Promise.resolve(
            this.createBuffer(2, 4096, this.sampleRate) as unknown as AudioBuffer,
          );
        }
      }
      globalThis.window = {
        AudioContext: DecodeMockAudioContext,
      } as unknown as Window & typeof globalThis;
      return contexts;
    }

    it('ducks the sector ambient drone on TITLE_MENU and rises smoothly during TRANSITIONING -> PLAYING', () => {
      const base = createUniverseState('AUDIO-TITLE-DUCK');
      const titleTargets = computeSoundscapeTargets(base, {
        controlsActive: false,
        screen: 'TITLE_MENU',
      });
      const transitioningTargets = computeSoundscapeTargets(base, {
        controlsActive: false,
        screen: 'TRANSITIONING',
      });
      const playingTargets = computeSoundscapeTargets(base, {
        controlsActive: true,
        screen: 'PLAYING',
      });

      expect(titleTargets.masterGain).toBeLessThanOrEqual(0.001);
      expect(transitioningTargets.masterGain).toBeGreaterThan(0.3);
      expect(transitioningTargets.masterGain).toBeLessThan(playingTargets.masterGain);
      expect(playingTargets.masterGain).toBe(1.0);
    });

    it('lazily starts procedural title music on unlock, schedules chimes, and crossfades cleanly on launch', () => {
      vi.useFakeTimers();
      const contexts = installMockAudioContextWithDecode();
      const engine = new SpaceAudioEngine();

      // Pre-gesture activation must not eagerly create an AudioContext
      engine.setTitleMusicActive(true);
      expect(contexts.length).toBe(0);
      expect(engine.hasActiveTitleMusic()).toBe(false);

      // User gesture unlocks Web Audio and immediately starts the procedural theme
      engine.unlock();
      expect(contexts.length).toBe(1);
      expect(engine.hasActiveTitleMusic()).toBe(true);
      expect(engine.getTitleMusicMode()).toBe('procedural');

      const ctx = contexts[0];
      const initialOscCount = ctx.oscillators.length;
      expect(initialOscCount).toBeGreaterThanOrEqual(7); // Drone + LFOs + stereo pad voices

      // Advancing timers schedules sparse glassy chimes and slow chord glides
      vi.advanceTimersByTime(16000);
      expect(ctx.oscillators.length).toBeGreaterThan(initialOscCount);

      // Launching into gameplay crossfades out and disposes the title graph
      engine.setTitleMusicActive(false);
      expect(engine.hasActiveTitleMusic()).toBe(false);
      vi.advanceTimersByTime(1400);
      for (let i = 0; i < initialOscCount; i++) {
        expect(ctx.oscillators[i].stopped).toBe(true);
      }

      engine.stopContinuousAudio(true);
    });

    it('handles mute/unmute and tab visibility transitions cleanly while on the title screen', async () => {
      vi.useFakeTimers();
      const contexts = installMockAudioContextWithDecode();
      const engine = new SpaceAudioEngine();

      engine.setTitleMusicActive(true);
      engine.unlock();
      expect(engine.hasActiveTitleMusic()).toBe(true);

      // Mute stops title music; unmute resumes it
      engine.setMuted(true);
      expect(engine.hasActiveTitleMusic()).toBe(false);
      vi.advanceTimersByTime(50);
      engine.setMuted(false);
      expect(engine.hasActiveTitleMusic()).toBe(true);

      // Stale teardown timer from mute must not kill the newly resumed graph
      vi.advanceTimersByTime(300);
      expect(engine.hasActiveTitleMusic()).toBe(true);

      // Tab hide pauses and suspends; returning resumes title music
      engine.setPageHidden(true);
      expect(engine.hasActiveTitleMusic()).toBe(false);
      expect(contexts[0].suspendCount).toBe(1);

      engine.setPageHidden(false);
      await Promise.resolve();
      expect(contexts[0].resumeCount).toBe(1);
      expect(engine.hasActiveTitleMusic()).toBe(true);

      engine.stopContinuousAudio(true);
      expect(engine.hasActiveTitleMusic()).toBe(false);
    });

    it('plays a custom audio file URL when configured and falls back to procedural on fetch error', async () => {
      const contexts = installMockAudioContextWithDecode();
      const originalFetch = globalThis.fetch;

      try {
        // 1. Successful custom audio file load
        globalThis.fetch = vi.fn().mockResolvedValue({
          ok: true,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(16)),
        }) as unknown as typeof fetch;

        const engine = new SpaceAudioEngine();
        engine.setTitleMusicUrl('/audio/custom-title.ogg');
        engine.setTitleMusicActive(true);
        engine.unlock();

        // Flush async fetch + decode microtasks
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        expect(engine.hasActiveTitleMusic()).toBe(true);
        expect(engine.getTitleMusicMode()).toBe('file');
        expect(contexts[0].bufferSources.length).toBe(1);
        expect(contexts[0].bufferSources[0].loop).toBe(true);

        engine.stopContinuousAudio(true);
        expect(engine.hasActiveTitleMusic()).toBe(false);

        // 2. Failed fetch gracefully falls back to procedural ambient theme
        globalThis.fetch = vi.fn().mockResolvedValue({
          ok: false,
          status: 404,
        }) as unknown as typeof fetch;

        engine.setTitleMusicUrl('/audio/missing-title.ogg');
        engine.setTitleMusicActive(true);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        expect(engine.hasActiveTitleMusic()).toBe(true);
        expect(engine.getTitleMusicMode()).toBe('procedural');
        engine.stopContinuousAudio(true);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
