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
});
