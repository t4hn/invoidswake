import type { SoundscapeTargets } from './soundscape';

interface SoundscapeGraphNodes {
  masterGain: GainNode;
  // Adaptive ambient pad choir
  padRootOsc: OscillatorNode;
  padFifthOsc: OscillatorNode;
  padFifthMixGain: GainNode;
  padDetuneA: OscillatorNode;
  padDetuneB: OscillatorNode;
  padShimmerGain: GainNode;
  padFilter: BiquadFilterNode;
  padBreathLfo: OscillatorNode;
  padBreathLfoGain: GainNode;
  padVoiceGain: GainNode;
  // Atmospheric filtered pink-noise texture
  atmoNoiseSource: AudioBufferSourceNode;
  atmoNoiseFilter: BiquadFilterNode;
  atmoNoiseGain: GainNode;
  // Black hole / deep gravity sub-bass rumble
  exoticSubOsc: OscillatorNode;
  exoticSubGain: GainNode;
  // Pulsar / Magnetar rhythmic crystalline shimmer
  pulsarOsc: OscillatorNode;
  pulsarHarmonicOsc: OscillatorNode;
  pulsarHarmonicMixGain: GainNode;
  pulsarFilter: BiquadFilterNode;
  pulsarPulseGain: GainNode;
  pulsarLfo: OscillatorNode;
  pulsarLfoGain: GainNode;
  pulsarGain: GainNode;
  // Velocity & thrust-scaled ship engine hum
  engineBaseOsc: OscillatorNode;
  engineOverOsc: OscillatorNode;
  engineOverMixGain: GainNode;
  engineToneFilter: BiquadFilterNode;
  engineToneGain: GainNode;
  engineNoiseSource: AudioBufferSourceNode;
  engineNoiseFilter: BiquadFilterNode;
  engineNoiseGain: GainNode;
  // Optional stereo panners kept for clean disconnect on teardown
  extraNodes: AudioNode[];
  // Cached last applied targets to avoid redundant identical AudioParam calls
  lastParams: Record<string, number>;
}

function createSeamlessPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate =
    Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0
      ? ctx.sampleRate
      : 44100;
  const length = Math.max(4096, Math.round(sampleRate * 3));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const fadeSamples = Math.min(2048, Math.floor(length / 8));

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    // Deterministic LCG per channel for decorrelated stereo noise
    let seed = ch === 0 ? 0x243f6a88 : 0x85a308d3;
    const nextWhite = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 0x100000000) * 2 - 1;
    };

    // Paul Kellet refined pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    // Warm up filter state so initial samples match steady-state spectrum
    for (let w = 0; w < 256; w++) {
      const white = nextWhite();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      b6 = white * 0.115926;
    }

    // Generate length + fadeSamples so tail can crossfade cleanly into head
    const raw = new Float32Array(length + fadeSamples);
    for (let i = 0; i < raw.length; i++) {
      const white = nextWhite();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
    }

    // Equal-power crossfade across the loop seam so looping is 100% click-free
    for (let i = 0; i < length; i++) {
      if (i < fadeSamples) {
        const u = i / fadeSamples;
        const fadeIn = Math.sin(u * Math.PI * 0.5);
        const fadeOut = Math.cos(u * Math.PI * 0.5);
        out[i] = raw[i] * fadeIn + raw[length + i] * fadeOut;
      } else {
        out[i] = raw[i];
      }
    }

    // Remove DC offset and normalize peak gently to 0.85
    let sum = 0;
    for (let i = 0; i < length; i++) sum += out[i];
    const mean = sum / length;
    let peak = 0.0001;
    for (let i = 0; i < length; i++) {
      out[i] -= mean;
      const abs = Math.abs(out[i]);
      if (abs > peak) peak = abs;
    }
    const scale = 0.85 / peak;
    for (let i = 0; i < length; i++) {
      out[i] *= scale;
    }
  }

  return buffer;
}

/**
 * Lightweight procedural Web Audio synthesizer for spaceflight feedback,
 * adaptive environmental ambience, and velocity/thrust-scaled engine hum.
 * Starts lazily on user interaction and supports instant muting.
 */
export class SpaceAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private pageHidden = false;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private soundscapeNodes: SoundscapeGraphNodes | null = null;
  private pendingTeardowns = new Map<
    ReturnType<typeof setTimeout>,
    SoundscapeGraphNodes
  >();
  private beamNodes: {
    oscBase: OscillatorNode;
    oscHarmonic: OscillatorNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.pageHidden) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Safe user-gesture audio unlock hook (e.g. first thrust or keypress).
   * Does nothing when muted or when the context is already running.
   */
  unlock(): void {
    if (this.muted || this.pageHidden) return;
    if (!this.ctx || this.ctx.state === 'suspended') {
      this.ensureContext();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.setMiningBeamAudio(false, false);
      this.teardownSoundscape(false);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Silences continuous soundscape & mining audio when the browser tab is hidden
   * and allows smooth resumption when the player returns.
   */
  setPageHidden(hidden: boolean): void {
    if (this.pageHidden === hidden) return;
    this.pageHidden = hidden;
    if (hidden) {
      this.setMiningBeamAudio(false, false);
      this.teardownSoundscape(false);
      if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * Stops all continuous audio channels (ambient pad, engine hum, mining beam).
   * Pass immediate=true on unmount to tear down synchronously without timers.
   */
  stopContinuousAudio(immediate = false): void {
    this.setMiningBeamAudio(false, false);
    this.teardownSoundscape(immediate);
  }

  /** Diagnostic helper indicating whether the continuous soundscape graph is live. */
  hasActiveSoundscape(): boolean {
    return this.soundscapeNodes !== null;
  }

  private getOrCreatePinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.pinkNoiseBuffer) {
      this.pinkNoiseBuffer = createSeamlessPinkNoiseBuffer(ctx);
    }
    return this.pinkNoiseBuffer;
  }

  private smoothParam(
    nodes: SoundscapeGraphNodes,
    key: string,
    param: AudioParam,
    rawTarget: number,
    now: number,
    timeConstant: number,
    epsilon: number,
  ): void {
    if (!Number.isFinite(rawTarget)) return;
    const prev = nodes.lastParams[key];
    if (prev !== undefined && Math.abs(rawTarget - prev) < epsilon) {
      return;
    }
    nodes.lastParams[key] = rawTarget;
    param.setTargetAtTime(rawTarget, now, timeConstant);
  }

  private initSoundscapeGraph(
    ctx: AudioContext,
    targets: SoundscapeTargets,
  ): SoundscapeGraphNodes {
    const now = ctx.currentTime;
    const { ambient, engine } = targets;
    const noiseBuffer = this.getOrCreatePinkNoiseBuffer(ctx);
    const extraNodes: AudioNode[] = [];

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.setTargetAtTime(
      Math.max(0.0001, targets.masterGain),
      now,
      0.65,
    );
    masterGain.connect(ctx.destination);

    // --- A. Adaptive Ambient Drone / Pad Choir ---
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(ambient.filterFreqHz, now);
    padFilter.Q.setValueAtTime(ambient.filterQ, now);

    const padVoiceGain = ctx.createGain();
    padVoiceGain.gain.setValueAtTime(ambient.padGain, now);

    padFilter.connect(padVoiceGain);
    padVoiceGain.connect(masterGain);

    // Slow organic breathing LFO on pad lowpass filter cutoff
    const padBreathLfo = ctx.createOscillator();
    padBreathLfo.type = 'sine';
    padBreathLfo.frequency.setValueAtTime(ambient.breathRateHz, now);
    const padBreathLfoGain = ctx.createGain();
    const safeBreathDepth = Math.min(
      ambient.breathDepthHz,
      ambient.filterFreqHz * 0.36,
    );
    padBreathLfoGain.gain.setValueAtTime(safeBreathDepth, now);
    padBreathLfo.connect(padBreathLfoGain);
    padBreathLfoGain.connect(padFilter.frequency);

    // Fundamental + fifth + stereo detuned upper shimmer pair
    const padRootOsc = ctx.createOscillator();
    padRootOsc.type = 'sine';
    padRootOsc.frequency.setValueAtTime(ambient.rootFreqHz, now);
    padRootOsc.connect(padFilter);

    const padFifthOsc = ctx.createOscillator();
    padFifthOsc.type = 'triangle';
    padFifthOsc.frequency.setValueAtTime(ambient.fifthFreqHz, now);
    const padFifthMixGain = ctx.createGain();
    padFifthMixGain.gain.setValueAtTime(0.42, now);
    padFifthOsc.connect(padFifthMixGain);
    padFifthMixGain.connect(padFilter);

    const padDetuneA = ctx.createOscillator();
    padDetuneA.type = 'sine';
    padDetuneA.frequency.setValueAtTime(ambient.shimmerFreqHz, now);
    padDetuneA.detune.setValueAtTime(-ambient.detuneCents, now);

    const padDetuneB = ctx.createOscillator();
    padDetuneB.type = 'sine';
    padDetuneB.frequency.setValueAtTime(ambient.shimmerFreqHz, now);
    padDetuneB.detune.setValueAtTime(ambient.detuneCents, now);

    const padShimmerGain = ctx.createGain();
    padShimmerGain.gain.setValueAtTime(
      Math.max(0.0001, ambient.shimmerGain * 0.28),
      now,
    );
    padShimmerGain.connect(padFilter);

    if (typeof ctx.createStereoPanner === 'function') {
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.setValueAtTime(-0.36, now);
      panR.pan.setValueAtTime(0.36, now);
      padDetuneA.connect(panL);
      panL.connect(padShimmerGain);
      padDetuneB.connect(panR);
      panR.connect(padShimmerGain);
      extraNodes.push(panL, panR);
    } else {
      padDetuneA.connect(padShimmerGain);
      padDetuneB.connect(padShimmerGain);
    }

    // --- B. Atmospheric Filtered Pink-Noise Texture ---
    const atmoNoiseSource = ctx.createBufferSource();
    atmoNoiseSource.buffer = noiseBuffer;
    atmoNoiseSource.loop = true;

    const atmoNoiseFilter = ctx.createBiquadFilter();
    atmoNoiseFilter.type = 'lowpass';
    atmoNoiseFilter.frequency.setValueAtTime(ambient.noiseFreqHz, now);
    atmoNoiseFilter.Q.setValueAtTime(ambient.noiseQ, now);

    const atmoNoiseGain = ctx.createGain();
    atmoNoiseGain.gain.setValueAtTime(ambient.noiseGain, now);

    atmoNoiseSource.connect(atmoNoiseFilter);
    atmoNoiseFilter.connect(atmoNoiseGain);
    atmoNoiseGain.connect(masterGain);

    // --- C. Black Hole / Deep Gravity Sub-Bass Drone ---
    const exoticSubOsc = ctx.createOscillator();
    exoticSubOsc.type = 'sine';
    exoticSubOsc.frequency.setValueAtTime(ambient.subFreqHz, now);
    const exoticSubGain = ctx.createGain();
    exoticSubGain.gain.setValueAtTime(ambient.subGain, now);
    exoticSubOsc.connect(exoticSubGain);
    exoticSubGain.connect(masterGain);

    // --- D. Pulsar / Magnetar Rhythmic Crystalline Shimmer ---
    const pulsarOsc = ctx.createOscillator();
    pulsarOsc.type = 'sine';
    pulsarOsc.frequency.setValueAtTime(ambient.pulsarFreqHz, now);

    const pulsarHarmonicOsc = ctx.createOscillator();
    pulsarHarmonicOsc.type = 'triangle';
    pulsarHarmonicOsc.frequency.setValueAtTime(ambient.pulsarHarmonicHz, now);
    const pulsarHarmonicMixGain = ctx.createGain();
    pulsarHarmonicMixGain.gain.setValueAtTime(0.32, now);

    const pulsarFilter = ctx.createBiquadFilter();
    pulsarFilter.type = 'bandpass';
    pulsarFilter.frequency.setValueAtTime(ambient.pulsarFilterHz, now);
    pulsarFilter.Q.setValueAtTime(2.1, now);

    // Smoothly modulated strictly-positive amplitude envelope (0.38 .. 0.98)
    const pulsarPulseGain = ctx.createGain();
    pulsarPulseGain.gain.setValueAtTime(0.68, now);

    const pulsarLfo = ctx.createOscillator();
    pulsarLfo.type = 'sine';
    pulsarLfo.frequency.setValueAtTime(ambient.pulsarLfoHz, now);
    const pulsarLfoGain = ctx.createGain();
    pulsarLfoGain.gain.setValueAtTime(0.3, now);
    pulsarLfo.connect(pulsarLfoGain);
    pulsarLfoGain.connect(pulsarPulseGain.gain);

    const pulsarGain = ctx.createGain();
    pulsarGain.gain.setValueAtTime(ambient.pulsarGain, now);

    pulsarOsc.connect(pulsarFilter);
    pulsarHarmonicOsc.connect(pulsarHarmonicMixGain);
    pulsarHarmonicMixGain.connect(pulsarFilter);
    pulsarFilter.connect(pulsarPulseGain);
    pulsarPulseGain.connect(pulsarGain);
    pulsarGain.connect(masterGain);

    // --- E. Soft Velocity & Thrust-Scaled Engine Hum ---
    const engineBaseOsc = ctx.createOscillator();
    engineBaseOsc.type = 'triangle';
    engineBaseOsc.frequency.setValueAtTime(engine.baseFreqHz, now);

    const engineOverOsc = ctx.createOscillator();
    engineOverOsc.type = 'sine';
    engineOverOsc.frequency.setValueAtTime(engine.overtoneFreqHz, now);
    const engineOverMixGain = ctx.createGain();
    engineOverMixGain.gain.setValueAtTime(0.35, now);

    const engineToneFilter = ctx.createBiquadFilter();
    engineToneFilter.type = 'lowpass';
    engineToneFilter.frequency.setValueAtTime(engine.filterFreqHz, now);
    engineToneFilter.Q.setValueAtTime(0.95, now);

    const engineToneGain = ctx.createGain();
    engineToneGain.gain.setValueAtTime(engine.toneGain, now);

    engineBaseOsc.connect(engineToneFilter);
    engineOverOsc.connect(engineOverMixGain);
    engineOverMixGain.connect(engineToneFilter);
    engineToneFilter.connect(engineToneGain);
    engineToneGain.connect(masterGain);

    const engineNoiseSource = ctx.createBufferSource();
    engineNoiseSource.buffer = noiseBuffer;
    engineNoiseSource.loop = true;

    const engineNoiseFilter = ctx.createBiquadFilter();
    engineNoiseFilter.type = 'bandpass';
    engineNoiseFilter.frequency.setValueAtTime(engine.noiseFreqHz, now);
    engineNoiseFilter.Q.setValueAtTime(0.9, now);

    const engineNoiseGain = ctx.createGain();
    engineNoiseGain.gain.setValueAtTime(engine.noiseGain, now);

    engineNoiseSource.connect(engineNoiseFilter);
    engineNoiseFilter.connect(engineNoiseGain);
    engineNoiseGain.connect(masterGain);

    // Start all continuous oscillators & looping noise buffers synchronously
    padRootOsc.start(now);
    padFifthOsc.start(now);
    padDetuneA.start(now);
    padDetuneB.start(now);
    padBreathLfo.start(now);
    atmoNoiseSource.start(now);
    exoticSubOsc.start(now);
    pulsarOsc.start(now);
    pulsarHarmonicOsc.start(now);
    pulsarLfo.start(now);
    engineBaseOsc.start(now);
    engineOverOsc.start(now);
    engineNoiseSource.start(now);

    return {
      masterGain,
      padRootOsc,
      padFifthOsc,
      padFifthMixGain,
      padDetuneA,
      padDetuneB,
      padShimmerGain,
      padFilter,
      padBreathLfo,
      padBreathLfoGain,
      padVoiceGain,
      atmoNoiseSource,
      atmoNoiseFilter,
      atmoNoiseGain,
      exoticSubOsc,
      exoticSubGain,
      pulsarOsc,
      pulsarHarmonicOsc,
      pulsarHarmonicMixGain,
      pulsarFilter,
      pulsarPulseGain,
      pulsarLfo,
      pulsarLfoGain,
      pulsarGain,
      engineBaseOsc,
      engineOverOsc,
      engineOverMixGain,
      engineToneFilter,
      engineToneGain,
      engineNoiseSource,
      engineNoiseFilter,
      engineNoiseGain,
      extraNodes,
      lastParams: {
        masterGain: targets.masterGain,
        rootFreqHz: ambient.rootFreqHz,
        fifthFreqHz: ambient.fifthFreqHz,
        shimmerFreqHz: ambient.shimmerFreqHz,
        detuneCents: ambient.detuneCents,
        filterFreqHz: ambient.filterFreqHz,
        filterQ: ambient.filterQ,
        breathRateHz: ambient.breathRateHz,
        breathDepthHz: safeBreathDepth,
        padGain: ambient.padGain,
        shimmerGain: Math.max(0.0001, ambient.shimmerGain * 0.28),
        noiseFreqHz: ambient.noiseFreqHz,
        noiseQ: ambient.noiseQ,
        noiseGain: ambient.noiseGain,
        subFreqHz: ambient.subFreqHz,
        subGain: ambient.subGain,
        pulsarFreqHz: ambient.pulsarFreqHz,
        pulsarHarmonicHz: ambient.pulsarHarmonicHz,
        pulsarFilterHz: ambient.pulsarFilterHz,
        pulsarLfoHz: ambient.pulsarLfoHz,
        pulsarGain: ambient.pulsarGain,
        engineBaseFreqHz: engine.baseFreqHz,
        engineOverFreqHz: engine.overtoneFreqHz,
        engineFilterFreqHz: engine.filterFreqHz,
        engineToneGain: engine.toneGain,
        engineNoiseFreqHz: engine.noiseFreqHz,
        engineNoiseGain: engine.noiseGain,
      },
    };
  }

  private disposeGraphNodes(nodes: SoundscapeGraphNodes): void {
    const sources: Array<OscillatorNode | AudioBufferSourceNode> = [
      nodes.padRootOsc,
      nodes.padFifthOsc,
      nodes.padDetuneA,
      nodes.padDetuneB,
      nodes.padBreathLfo,
      nodes.atmoNoiseSource,
      nodes.exoticSubOsc,
      nodes.pulsarOsc,
      nodes.pulsarHarmonicOsc,
      nodes.pulsarLfo,
      nodes.engineBaseOsc,
      nodes.engineOverOsc,
      nodes.engineNoiseSource,
    ];
    for (const src of sources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
      try {
        src.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    }

    const audioNodes: AudioNode[] = [
      nodes.masterGain,
      nodes.padFifthMixGain,
      nodes.padShimmerGain,
      nodes.padFilter,
      nodes.padBreathLfoGain,
      nodes.padVoiceGain,
      nodes.atmoNoiseFilter,
      nodes.atmoNoiseGain,
      nodes.exoticSubGain,
      nodes.pulsarHarmonicMixGain,
      nodes.pulsarFilter,
      nodes.pulsarPulseGain,
      nodes.pulsarLfoGain,
      nodes.pulsarGain,
      nodes.engineOverMixGain,
      nodes.engineToneFilter,
      nodes.engineToneGain,
      nodes.engineNoiseFilter,
      nodes.engineNoiseGain,
      ...nodes.extraNodes,
    ];
    for (const node of audioNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    }
  }

  private teardownSoundscape(immediate: boolean): void {
    if (immediate) {
      for (const [timer, staleNodes] of this.pendingTeardowns.entries()) {
        clearTimeout(timer);
        this.disposeGraphNodes(staleNodes);
      }
      this.pendingTeardowns.clear();
    }

    const nodes = this.soundscapeNodes;
    if (!nodes) return;
    this.soundscapeNodes = null;

    if (immediate || !this.ctx) {
      this.disposeGraphNodes(nodes);
      return;
    }

    const now = this.ctx.currentTime;
    try {
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setTargetAtTime(0.0001, now, 0.035);
    } catch {
      // Fallback to immediate cleanup
      this.disposeGraphNodes(nodes);
      return;
    }

    const timer = setTimeout(() => {
      this.pendingTeardowns.delete(timer);
      this.disposeGraphNodes(nodes);
    }, 180);
    this.pendingTeardowns.set(timer, nodes);
  }

  /**
   * Synchronizes the continuous adaptive ambient soundscape and velocity/thrust-scaled
   * engine hum to live simulation targets. Never eagerly creates an AudioContext before
   * a user gesture unlocks Web Audio.
   */
  updateSoundscape(targets: SoundscapeTargets): void {
    if (this.muted || this.pageHidden) {
      if (this.soundscapeNodes) {
        this.teardownSoundscape(false);
      }
      return;
    }

    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    if (!this.soundscapeNodes) {
      this.soundscapeNodes = this.initSoundscapeGraph(ctx, targets);
      return;
    }

    const nodes = this.soundscapeNodes;
    const now = ctx.currentTime;
    const { ambient, engine, environment } = targets;

    // Master continuous level (responsive ducking for menus / death / title)
    this.smoothParam(
      nodes,
      'masterGain',
      nodes.masterGain.gain,
      Math.max(0.0001, targets.masterGain),
      now,
      0.28,
      0.002,
    );

    // Slow, silky environmental pad transitions (~0.65-0.9s glide)
    this.smoothParam(nodes, 'rootFreqHz', nodes.padRootOsc.frequency, ambient.rootFreqHz, now, 0.85, 0.08);
    this.smoothParam(nodes, 'fifthFreqHz', nodes.padFifthOsc.frequency, ambient.fifthFreqHz, now, 0.85, 0.08);
    if (
      Number.isFinite(ambient.shimmerFreqHz) &&
      (nodes.lastParams.shimmerFreqHz === undefined ||
        Math.abs(ambient.shimmerFreqHz - nodes.lastParams.shimmerFreqHz) >= 0.12)
    ) {
      nodes.lastParams.shimmerFreqHz = ambient.shimmerFreqHz;
      nodes.padDetuneA.frequency.setTargetAtTime(ambient.shimmerFreqHz, now, 0.85);
      nodes.padDetuneB.frequency.setTargetAtTime(ambient.shimmerFreqHz, now, 0.85);
    }
    if (
      nodes.lastParams.detuneCents === undefined ||
      Math.abs(ambient.detuneCents - nodes.lastParams.detuneCents) >= 0.15
    ) {
      nodes.lastParams.detuneCents = ambient.detuneCents;
      nodes.padDetuneA.detune.setTargetAtTime(-ambient.detuneCents, now, 0.75);
      nodes.padDetuneB.detune.setTargetAtTime(ambient.detuneCents, now, 0.75);
    }

    const padFilterTau = environment.beamSweepGlow > 0.08 ? 0.18 : 0.65;
    this.smoothParam(nodes, 'filterFreqHz', nodes.padFilter.frequency, ambient.filterFreqHz, now, padFilterTau, 1.5);
    this.smoothParam(nodes, 'filterQ', nodes.padFilter.Q, ambient.filterQ, now, 0.65, 0.02);
    this.smoothParam(nodes, 'breathRateHz', nodes.padBreathLfo.frequency, ambient.breathRateHz, now, 0.9, 0.003);
    const safeBreathDepth = Math.min(ambient.breathDepthHz, ambient.filterFreqHz * 0.36);
    this.smoothParam(nodes, 'breathDepthHz', nodes.padBreathLfoGain.gain, safeBreathDepth, now, 0.8, 0.8);
    this.smoothParam(nodes, 'padGain', nodes.padVoiceGain.gain, ambient.padGain, now, 0.55, 0.00025);
    this.smoothParam(
      nodes,
      'shimmerGain',
      nodes.padShimmerGain.gain,
      Math.max(0.0001, ambient.shimmerGain * 0.28),
      now,
      0.6,
      0.001,
    );

    // Atmospheric pink-noise layer
    this.smoothParam(nodes, 'noiseFreqHz', nodes.atmoNoiseFilter.frequency, ambient.noiseFreqHz, now, 0.6, 2.0);
    this.smoothParam(nodes, 'noiseQ', nodes.atmoNoiseFilter.Q, ambient.noiseQ, now, 0.6, 0.02);
    this.smoothParam(nodes, 'noiseGain', nodes.atmoNoiseGain.gain, ambient.noiseGain, now, 0.5, 0.0002);

    // Black hole / gravity sub-bass layer
    this.smoothParam(nodes, 'subFreqHz', nodes.exoticSubOsc.frequency, ambient.subFreqHz, now, 0.65, 0.06);
    this.smoothParam(nodes, 'subGain', nodes.exoticSubGain.gain, ambient.subGain, now, 0.5, 0.00025);

    // Pulsar / Magnetar rhythmic shimmer layer (quicker swell on beam sweep glow)
    const pulsarTau = environment.beamSweepGlow > 0.08 ? 0.12 : 0.48;
    this.smoothParam(nodes, 'pulsarFreqHz', nodes.pulsarOsc.frequency, ambient.pulsarFreqHz, now, 0.75, 0.25);
    this.smoothParam(
      nodes,
      'pulsarHarmonicHz',
      nodes.pulsarHarmonicOsc.frequency,
      ambient.pulsarHarmonicHz,
      now,
      0.75,
      0.35,
    );
    this.smoothParam(nodes, 'pulsarFilterHz', nodes.pulsarFilter.frequency, ambient.pulsarFilterHz, now, pulsarTau, 3.0);
    this.smoothParam(nodes, 'pulsarLfoHz', nodes.pulsarLfo.frequency, ambient.pulsarLfoHz, now, 0.5, 0.03);
    this.smoothParam(nodes, 'pulsarGain', nodes.pulsarGain.gain, ambient.pulsarGain, now, pulsarTau, 0.0002);

    // Responsive velocity & thrust-scaled engine hum (~75-110ms time constants)
    this.smoothParam(nodes, 'engineBaseFreqHz', nodes.engineBaseOsc.frequency, engine.baseFreqHz, now, 0.09, 0.15);
    this.smoothParam(nodes, 'engineOverFreqHz', nodes.engineOverOsc.frequency, engine.overtoneFreqHz, now, 0.09, 0.25);
    this.smoothParam(nodes, 'engineFilterFreqHz', nodes.engineToneFilter.frequency, engine.filterFreqHz, now, 0.085, 1.5);
    this.smoothParam(nodes, 'engineToneGain', nodes.engineToneGain.gain, engine.toneGain, now, 0.095, 0.0002);
    this.smoothParam(nodes, 'engineNoiseFreqHz', nodes.engineNoiseFilter.frequency, engine.noiseFreqHz, now, 0.09, 2.0);
    this.smoothParam(nodes, 'engineNoiseGain', nodes.engineNoiseGain.gain, engine.noiseGain, now, 0.085, 0.00018);
  }

  playLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.36);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  playCruiseToggle(engaged: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    if (engaged) {
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.14);
    } else {
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playSectorWarp(newlyDiscovered: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Resonant low sweep
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(140, now);
    osc1.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.linearRampToValueAtTime(0.1, now + 0.04);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.4);

    // Discovery chime harmonic
    if (newlyDiscovered) {
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(523.25, now + 0.09);
      osc2.frequency.setValueAtTime(659.25, now + 0.2);
      gain2.gain.setValueAtTime(0.001, now + 0.08);
      gain2.gain.linearRampToValueAtTime(0.065, now + 0.12);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.08);
      osc2.stop(now + 0.48);
    }
  }

  playBoundaryBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.18);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playAsteroidBump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.13);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playBioSighting(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392.0, 523.25, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t0 = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.055, t0 + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.44);
    });
  }

  playBioShockwave(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.28);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playPhenomenonSighting(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [329.63, 493.88, 659.25, 880.0];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const t0 = now + i * 0.095;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.048, t0 + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.56);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.58);
    });
  }

  playEmPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.36);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.36);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.068, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  playDocking(docked: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = docked ? [330.0, 493.88, 659.25] : [440.0, 293.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = docked ? 'sine' : 'triangle';
      const t0 = now + i * (docked ? 0.075 : 0.065);
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(docked ? 0.055 : 0.05, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + (docked ? 0.34 : 0.2));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + (docked ? 0.36 : 0.22));
    });
  }

  playSensorPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Resonant sonar ping carrier
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.52);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);

    // Subtle high harmonic shimmer
    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(1040, now);
    overtone.frequency.exponentialRampToValueAtTime(680, now + 0.34);

    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.linearRampToValueAtTime(0.032, now + 0.02);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    overtone.connect(overtoneGain);
    overtoneGain.connect(ctx.destination);
    overtone.start(now);
    overtone.stop(now + 0.4);
  }

  playScanLock(isNewEntry: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isNewEntry ? [587.33, 783.99, 1046.5] : [659.25, 880.0];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t0 = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(isNewEntry ? 0.055 : 0.042, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        t0 + (isNewEntry ? 0.32 : 0.2),
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + (isNewEntry ? 0.34 : 0.22));
    });
  }

  playCargoTransfer(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [480, 680];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.045, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.1);
    });
  }

  playCargoJettison(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.22);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  setMiningBeamAudio(active: boolean, hasImpact: boolean): void {
    if (!active || this.muted || this.pageHidden) {
      if (this.beamNodes && this.ctx) {
        const nodes = this.beamNodes;
        this.beamNodes = null;
        const now = this.ctx.currentTime;
        try {
          nodes.gain.gain.cancelScheduledValues(now);
          nodes.gain.gain.setTargetAtTime(0.0001, now, 0.03);
          nodes.oscBase.stop(now + 0.12);
          nodes.oscHarmonic.stop(now + 0.12);
        } catch {
          // Ignore already stopped oscillators
        }
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (!this.beamNodes) {
      const oscBase = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscBase.type = 'sawtooth';
      oscBase.frequency.setValueAtTime(108, now);

      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.setValueAtTime(216, now);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(hasImpact ? 520 : 310, now);
      filter.Q.setValueAtTime(2.2, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(hasImpact ? 0.042 : 0.026, now + 0.06);

      oscBase.connect(filter);
      oscHarmonic.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      oscBase.start(now);
      oscHarmonic.start(now);

      this.beamNodes = { oscBase, oscHarmonic, filter, gain };
      return;
    }

    // Smoothly modulate filter brightness & gain when beam makes surface contact
    this.beamNodes.filter.frequency.setTargetAtTime(
      hasImpact ? 560 : 300,
      now,
      0.04,
    );
    this.beamNodes.oscHarmonic.frequency.setTargetAtTime(
      hasImpact ? 248 : 216,
      now,
      0.04,
    );
    this.beamNodes.gain.gain.setTargetAtTime(
      hasImpact ? 0.042 : 0.025,
      now,
      0.05,
    );
  }

  playMiningHarvest(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // Crisp D5 -> A5 metallic deposit chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + idx * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t0 + 0.14);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.055, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.19);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    });
  }

  playAsteroidDepleted(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playCargoHoldFull(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [330, 261.63].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + idx * 0.11;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.055, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.13);
    });
  }

  playShieldHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playHullHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playShieldDepleted(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 293.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + idx * 0.09;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.68, t0 + 0.12);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.075, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.15);
    });
  }

  playShipDestroyed(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.72);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + 0.72);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.8);
  }

  playRepairComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + idx * 0.07;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.065, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    });
  }

  playSalvageRecovered(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 587.33, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + idx * 0.065;
      osc.type = idx === 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.075, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  playSalvageFuseAlarm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.16, 0.32].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + offset;
      osc.type = 'sawtooth';
      const freq = 660 + idx * 140;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t0 + 0.09);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, t0);
      filter.Q.setValueAtTime(2.5, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.085, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    });
  }

  playDerelictDetonation(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.56);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640, now);
    filter.frequency.exponentialRampToValueAtTime(85, now + 0.56);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.145, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.64);
  }

  playWeaponFire(
    kind:
      | 'PULSE_LASER'
      | 'TWIN_AUTOCANNON'
      | 'POINT_DEFENSE_TURRET'
      | 'HEAVY_PLASMA_ARRAY' = 'PULSE_LASER',
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (kind === 'TWIN_AUTOCANNON') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.095);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(760, now);
      filter.Q.setValueAtTime(1.6, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    } else if (kind === 'POINT_DEFENSE_TURRET') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.08);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    } else if (kind === 'HEAVY_PLASMA_ARRAY') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(460, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + 0.13);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1850, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.13);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.095, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.145);
    } else {
      // PULSE_LASER
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.085);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.07, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    }

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playWeaponImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playWeaponOverheat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.32);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(700, now);
    filter.Q.setValueAtTime(2.2, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playHostileAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.12].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + offset;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 680, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.065, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    });
  }

  playHostileFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(410, now);
    osc.frequency.exponentialRampToValueAtTime(118, now + 0.09);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playHostileDestroyed(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.36);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(820, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.36);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  playUiTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

export const spaceAudio = new SpaceAudioEngine();
