import type { SoundscapeTargets } from './soundscape';
import {
  createSeamlessPinkNoiseBuffer,
  createSoftClipCurve,
  createSpaceReverbImpulseBuffer,
  createWhiteNoiseBuffer,
  type MiningBeamNodes,
  type SfxBusNodes,
  type SoundscapeGraphNodes,
} from './audio/dspHelpers';
import { TitleMusicController } from './audio/titleMusic';

/**
 * Procedural Web Audio synthesizer for spaceflight feedback,
 * adaptive environmental ambience, velocity/thrust-scaled engine hum,
 * dedicated title screen music, and multi-layered spatialized sound effects.
 * Starts lazily on user interaction and supports instant muting.
 */
export class SpaceAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private pageHidden = false;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private sfxBus: SfxBusNodes | null = null;
  private lastCueTimes = new Map<string, number>();
  private soundscapeNodes: SoundscapeGraphNodes | null = null;
  private pendingTeardowns = new Map<
    ReturnType<typeof setTimeout>,
    SoundscapeGraphNodes
  >();
  private beamNodes: MiningBeamNodes | null = null;
  private titleMusic = new TitleMusicController();
  private titleMusicDesired = false;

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
      const resumedCtx = this.ctx;
      resumedCtx
        .resume()
        .then(() => {
          if (
            this.titleMusicDesired &&
            !this.muted &&
            !this.pageHidden &&
            this.ctx === resumedCtx &&
            resumedCtx.state === 'running'
          ) {
            this.titleMusic.start(resumedCtx);
          }
        })
        .catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Safe user-gesture audio unlock hook (e.g. first tap, click, thrust, or keypress).
   * Does nothing when muted or when the context is already running.
   */
  unlock(): void {
    if (this.muted || this.pageHidden) return;
    const ctx =
      !this.ctx || this.ctx.state === 'suspended'
        ? this.ensureContext()
        : this.ctx;
    if (this.titleMusicDesired && ctx && ctx.state === 'running') {
      this.titleMusic.start(ctx);
    }
  }

  /**
   * Enables or disables the dedicated title screen ambient theme.
   * Never eagerly creates an AudioContext before a user gesture unlocks Web Audio.
   * Fades out with a smooth crossfade when leaving the title screen.
   */
  setTitleMusicActive(active: boolean): void {
    this.titleMusicDesired = active;
    if (!active) {
      this.titleMusic.stop(this.ctx, { immediate: false, crossfade: true });
      return;
    }
    if (this.muted || this.pageHidden) return;
    if (this.ctx && this.ctx.state === 'running') {
      this.titleMusic.start(this.ctx);
    }
  }

  /**
   * Sets (or clears) a custom audio file URL for the title screen theme.
   * Pass `null` to revert to the built-in procedural ambient theme.
   */
  setTitleMusicUrl(url: string | null): void {
    const wasActive = this.titleMusic.isActive();
    this.titleMusic.setTrackUrl(url);
    if (wasActive && this.ctx && this.ctx.state === 'running') {
      this.titleMusic.stop(this.ctx, { immediate: false, crossfade: false });
      if (this.titleMusicDesired && !this.muted && !this.pageHidden) {
        this.titleMusic.start(this.ctx);
      }
    }
  }

  /** Diagnostic helper indicating whether title screen music is currently live. */
  hasActiveTitleMusic(): boolean {
    return this.titleMusic.isActive();
  }

  /** Diagnostic helper returning the active title music mode ('procedural' | 'file' | null). */
  getTitleMusicMode(): 'procedural' | 'file' | null {
    return this.titleMusic.getActiveMode();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.setMiningBeamAudio(false, false);
      this.teardownSoundscape(false);
      this.titleMusic.stop(this.ctx, { immediate: false, crossfade: false });
    } else if (
      this.titleMusicDesired &&
      !this.pageHidden &&
      this.ctx &&
      this.ctx.state === 'running'
    ) {
      this.titleMusic.start(this.ctx);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Silences continuous soundscape, title music & mining audio when the browser tab is hidden
   * and allows smooth resumption when the player returns.
   */
  setPageHidden(hidden: boolean): void {
    if (this.pageHidden === hidden) return;
    this.pageHidden = hidden;
    if (hidden) {
      this.setMiningBeamAudio(false, false);
      this.teardownSoundscape(false);
      this.titleMusic.stop(this.ctx, { immediate: false, crossfade: false });
      if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted && this.ctx) {
      if (this.ctx.state === 'suspended') {
        const resumedCtx = this.ctx;
        resumedCtx
          .resume()
          .then(() => {
            if (
              this.titleMusicDesired &&
              !this.muted &&
              !this.pageHidden &&
              this.ctx === resumedCtx &&
              resumedCtx.state === 'running'
            ) {
              this.titleMusic.start(resumedCtx);
            }
          })
          .catch(() => {});
      } else if (this.titleMusicDesired && this.ctx.state === 'running') {
        this.titleMusic.start(this.ctx);
      }
    }
  }

  /**
   * Stops all continuous audio channels (title music, ambient pad, engine hum, mining beam).
   * Pass immediate=true on unmount to tear down synchronously without timers.
   */
  stopContinuousAudio(immediate = false): void {
    this.setMiningBeamAudio(false, false);
    this.teardownSoundscape(immediate);
    this.titleMusic.stop(this.ctx, { immediate, crossfade: false });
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

  private getOrCreateWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.whiteNoiseBuffer) {
      this.whiteNoiseBuffer = createWhiteNoiseBuffer(ctx);
    }
    return this.whiteNoiseBuffer;
  }

  /**
   * Lazily constructs the shared SFX mastering bus (dry + space reverb send +
   * warm soft-clipper + optional dynamics limiter). Never called during
   * soundscape-only updates so ambient buffer budgets stay predictable.
   */
  private ensureSfxBus(ctx: AudioContext): SfxBusNodes {
    if (this.sfxBus) return this.sfxBus;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(1.0, now);
    master.connect(ctx.destination);

    let limiter: DynamicsCompressorNode | null = null;
    let masterInput: AudioNode = master;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-12, now);
      limiter.knee.setValueAtTime(16, now);
      limiter.ratio.setValueAtTime(4, now);
      limiter.attack.setValueAtTime(0.004, now);
      limiter.release.setValueAtTime(0.16, now);
      limiter.connect(master);
      masterInput = limiter;
    }

    const dry = ctx.createGain();
    dry.gain.setValueAtTime(1.0, now);
    dry.connect(masterInput);

    const space = ctx.createGain();
    space.gain.setValueAtTime(1.0, now);
    space.connect(dry);

    let reverbSend: GainNode | null = null;
    let reverbConvolver: ConvolverNode | null = null;
    let reverbFilter: BiquadFilterNode | null = null;
    if (typeof ctx.createConvolver === 'function') {
      reverbSend = ctx.createGain();
      reverbSend.gain.setValueAtTime(0.24, now);

      reverbConvolver = ctx.createConvolver();
      reverbConvolver.buffer = createSpaceReverbImpulseBuffer(ctx);

      reverbFilter = ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.setValueAtTime(2800, now);
      reverbFilter.Q.setValueAtTime(0.65, now);

      space.connect(reverbSend);
      reverbSend.connect(reverbConvolver);
      reverbConvolver.connect(reverbFilter);
      reverbFilter.connect(masterInput);
    }

    const heavy = ctx.createGain();
    heavy.gain.setValueAtTime(1.0, now);
    let saturator: WaveShaperNode | null = null;
    if (typeof ctx.createWaveShaper === 'function') {
      saturator = ctx.createWaveShaper();
      saturator.curve = createSoftClipCurve(2.4);
      saturator.oversample = '2x';
      heavy.connect(saturator);
      saturator.connect(space);
    } else {
      heavy.connect(space);
    }

    this.sfxBus = {
      dry,
      space,
      heavy,
      master,
      reverbSend,
      reverbConvolver,
      reverbFilter,
      limiter,
      saturator,
    };
    return this.sfxBus;
  }

  private shouldThrottle(cueKey: string, minIntervalSec: number, now: number): boolean {
    const prev = this.lastCueTimes.get(cueKey);
    if (prev !== undefined && now - prev < minIntervalSec) {
      return true;
    }
    this.lastCueTimes.set(cueKey, now);
    return false;
  }

  private jitter(value: number, spread = 0.04): number {
    return value * (1 + (Math.random() * 2 - 1) * spread);
  }

  private resolvePanTarget(
    ctx: AudioContext,
    dest: AudioNode,
    pan: number,
    now: number,
  ): AudioNode {
    if (pan === 0 || typeof ctx.createStereoPanner !== 'function') {
      return dest;
    }
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
    panner.connect(dest);
    return panner;
  }

  private playTone(
    ctx: AudioContext,
    dest: AudioNode,
    opts: {
      type: OscillatorType;
      freqStart: number;
      freqEnd?: number;
      freqMid?: { value: number; at: number };
      startOffset?: number;
      attack?: number;
      duration: number;
      peakGain: number;
      filterType?: BiquadFilterType;
      filterStartHz?: number;
      filterEndHz?: number;
      filterQ?: number;
      detuneCents?: number;
      pan?: number;
    },
  ): void {
    const t0 = ctx.currentTime + (opts.startOffset ?? 0);
    const attack = Math.max(0.002, opts.attack ?? 0.01);
    const dur = Math.max(attack + 0.01, opts.duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(18, opts.freqStart), t0);
    if (opts.freqMid) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(18, opts.freqMid.value),
        t0 + opts.freqMid.at,
      );
    }
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(18, opts.freqEnd),
        t0 + dur,
      );
    }
    if (opts.detuneCents) {
      osc.detune.setValueAtTime(opts.detuneCents, t0);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, opts.peakGain), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const outDest = this.resolvePanTarget(ctx, dest, opts.pan ?? 0, t0);
    if (opts.filterType && opts.filterStartHz !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(Math.max(20, opts.filterStartHz), t0);
      if (opts.filterEndHz !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.filterEndHz),
          t0 + dur,
        );
      }
      if (opts.filterQ !== undefined) {
        filter.Q.setValueAtTime(opts.filterQ, t0);
      }
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(outDest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    opts: {
      startOffset?: number;
      attack?: number;
      duration: number;
      peakGain: number;
      filterType: BiquadFilterType;
      filterStartHz: number;
      filterEndHz?: number;
      filterQ?: number;
      usePink?: boolean;
      pan?: number;
    },
  ): void {
    const t0 = ctx.currentTime + (opts.startOffset ?? 0);
    const attack = Math.max(0.002, opts.attack ?? 0.006);
    const dur = Math.max(attack + 0.01, opts.duration);
    const src = ctx.createBufferSource();
    src.buffer = opts.usePink
      ? this.getOrCreatePinkNoiseBuffer(ctx)
      : this.getOrCreateWhiteNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(Math.max(20, opts.filterStartHz), t0);
    if (opts.filterEndHz !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.filterEndHz),
        t0 + dur,
      );
    }
    if (opts.filterQ !== undefined) {
      filter.Q.setValueAtTime(opts.filterQ, t0);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, opts.peakGain), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const outDest = this.resolvePanTarget(ctx, dest, opts.pan ?? 0, t0);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(outDest);

    // Randomize buffer start offset so repeated bursts never phase-lock
    const bufDur = src.buffer.duration || 1;
    const offset = Math.random() * Math.max(0.01, bufDur * 0.75);
    src.start(t0, offset);
    src.stop(t0 + dur + 0.02);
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
    const bus = this.ensureSfxBus(ctx);

    // Warm sub-turbine ignition spool
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 68,
      freqEnd: 164,
      attack: 0.06,
      duration: 0.48,
      peakGain: 0.085,
    });
    // Pressurized thruster plume whoosh
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.05,
      duration: 0.52,
      peakGain: 0.048,
      filterType: 'bandpass',
      filterStartHz: 240,
      filterEndHz: 1100,
      filterQ: 1.4,
      usePink: true,
    });
    // Rising harmonic launch chord (C4 -> G4 -> C5)
    const notes = [261.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      this.playTone(ctx, bus.space, {
        type: i === 2 ? 'sine' : 'triangle',
        freqStart: freq,
        freqEnd: freq * 1.01,
        startOffset: i * 0.075,
        attack: 0.025,
        duration: 0.42,
        peakGain: 0.042,
        filterType: 'lowpass',
        filterStartHz: 1900,
        pan: (i - 1) * 0.22,
      });
    });
  }

  playCruiseToggle(engaged: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Tactile relay latch transient
    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.024,
      peakGain: 0.045,
      filterType: 'bandpass',
      filterStartHz: engaged ? 1600 : 1100,
      filterQ: 2.2,
    });

    if (engaged) {
      // Dual-oscillator supercruise turbine spool-up
      this.playTone(ctx, bus.space, {
        type: 'triangle',
        freqStart: 210,
        freqEnd: 580,
        attack: 0.02,
        duration: 0.24,
        peakGain: 0.068,
        filterType: 'lowpass',
        filterStartHz: 650,
        filterEndHz: 2400,
      });
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: 315,
        freqEnd: 870,
        startOffset: 0.02,
        attack: 0.025,
        duration: 0.26,
        peakGain: 0.04,
      });
      this.playNoiseBurst(ctx, bus.space, {
        attack: 0.03,
        duration: 0.25,
        peakGain: 0.032,
        filterType: 'bandpass',
        filterStartHz: 420,
        filterEndHz: 1900,
        filterQ: 1.8,
        usePink: true,
      });
    } else {
      // Smooth turbine deceleration + inertial brake exhale
      this.playTone(ctx, bus.space, {
        type: 'triangle',
        freqStart: 500,
        freqEnd: 155,
        attack: 0.015,
        duration: 0.22,
        peakGain: 0.064,
        filterType: 'lowpass',
        filterStartHz: 1800,
        filterEndHz: 320,
      });
      this.playNoiseBurst(ctx, bus.space, {
        attack: 0.015,
        duration: 0.22,
        peakGain: 0.028,
        filterType: 'lowpass',
        filterStartHz: 1200,
        filterEndHz: 220,
        usePink: true,
      });
    }
  }

  playSectorWarp(newlyDiscovered: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Deep gravitational warp-well drop then surge
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 130,
      freqMid: { value: 48, at: 0.14 },
      freqEnd: 290,
      attack: 0.03,
      duration: 0.48,
      peakGain: 0.11,
    });
    // Resonant hyperspace tunnel noise sweep
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.04,
      duration: 0.56,
      peakGain: 0.062,
      filterType: 'bandpass',
      filterStartHz: 180,
      filterEndHz: 2200,
      filterQ: 2.4,
      usePink: true,
    });
    // Arrival harmonic shimmer
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: 392,
      freqEnd: 523.25,
      startOffset: 0.12,
      attack: 0.03,
      duration: 0.42,
      peakGain: 0.04,
      filterType: 'lowpass',
      filterStartHz: 1800,
    });

    // Newly charted sector discovery bell chord (C5, E5, G5, D6)
    if (newlyDiscovered) {
      const chord = [523.25, 659.25, 783.99, 1174.66];
      chord.forEach((freq, i) => {
        this.playTone(ctx, bus.space, {
          type: 'sine',
          freqStart: freq,
          startOffset: 0.14 + i * 0.07,
          attack: 0.02,
          duration: 0.58,
          peakGain: i === 3 ? 0.034 : 0.048,
          detuneCents: i % 2 === 0 ? -4 : 4,
          pan: (i - 1.5) * 0.18,
        });
      });
    }
  }

  playBoundaryBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('boundaryBounce', 0.12, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Forcefield sub-thud
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 138,
      freqEnd: 48,
      attack: 0.008,
      duration: 0.22,
      peakGain: 0.095,
    });
    // Resonant energy-barrier buzz
    this.playTone(ctx, bus.space, {
      type: 'sawtooth',
      freqStart: 195,
      freqEnd: 82,
      attack: 0.012,
      duration: 0.24,
      peakGain: 0.055,
      filterType: 'bandpass',
      filterStartHz: 620,
      filterEndHz: 210,
      filterQ: 2.8,
    });
    // Brief static deflection snap
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.004,
      duration: 0.1,
      peakGain: 0.035,
      filterType: 'bandpass',
      filterStartHz: 1400,
      filterEndHz: 420,
      filterQ: 2.0,
    });
  }

  /** Distinct cockpit safety-interlock rejection tone (e.g. insufficient Hazard Rating). */
  playWarpInterlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('warpInterlock', 0.18, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Mechanical latch click
    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.02,
      peakGain: 0.045,
      filterType: 'bandpass',
      filterStartHz: 1500,
      filterQ: 2.4,
    });
    // Authoritative double-tone reject pulse
    [293.66, 220.0].forEach((freq, idx) => {
      this.playTone(ctx, bus.dry, {
        type: 'triangle',
        freqStart: freq,
        freqEnd: freq * 0.96,
        startOffset: idx * 0.11,
        attack: 0.008,
        duration: 0.11,
        peakGain: 0.072,
        filterType: 'lowpass',
        filterStartHz: 950,
      });
      this.playTone(ctx, bus.dry, {
        type: 'sawtooth',
        freqStart: freq * 0.5,
        startOffset: idx * 0.11,
        attack: 0.008,
        duration: 0.11,
        peakGain: 0.028,
        filterType: 'lowpass',
        filterStartHz: 480,
      });
    });
  }

  playAsteroidBump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('asteroidBump', 0.09, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);
    const pan = (Math.random() * 2 - 1) * 0.2;

    // Heavy hull impact thud
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: this.jitter(128, 0.08),
      freqEnd: this.jitter(38, 0.08),
      attack: 0.006,
      duration: 0.18,
      peakGain: 0.105,
      pan,
    });
    // Rocky hull-scrape transient
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.004,
      duration: 0.13,
      peakGain: 0.052,
      filterType: 'lowpass',
      filterStartHz: this.jitter(460, 0.12),
      filterEndHz: 110,
      filterQ: 1.4,
      usePink: true,
      pan,
    });
    // Subtle metallic hull resonance
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: this.jitter(235, 0.06),
      freqEnd: 140,
      attack: 0.008,
      duration: 0.11,
      peakGain: 0.032,
      filterType: 'bandpass',
      filterStartHz: 320,
      filterQ: 2.2,
      pan,
    });
  }

  playBioSighting(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Organic bioluminescent pentatonic bloom (G4, C5, D5, G5)
    const notes = [392.0, 523.25, 587.33, 783.99];
    notes.forEach((freq, i) => {
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: freq * 0.992,
        freqEnd: freq * 1.006,
        startOffset: i * 0.095,
        attack: 0.045,
        duration: 0.56,
        peakGain: 0.048,
        detuneCents: i % 2 === 0 ? -6 : 6,
        pan: (i - 1.5) * 0.2,
      });
    });
    // Soft airy shimmer whisper
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.08,
      duration: 0.52,
      peakGain: 0.016,
      filterType: 'bandpass',
      filterStartHz: 950,
      filterEndHz: 1850,
      filterQ: 3.2,
      usePink: true,
    });
  }

  playBioShockwave(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('bioShockwave', 0.15, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Deep aquatic-electric sub swell
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 310,
      freqEnd: 64,
      attack: 0.018,
      duration: 0.38,
      peakGain: 0.095,
    });
    // Bio-electric harmonic shimmer
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: 620,
      freqEnd: 195,
      attack: 0.012,
      duration: 0.32,
      peakGain: 0.042,
      filterType: 'bandpass',
      filterStartHz: 920,
      filterEndHz: 260,
      filterQ: 2.8,
    });
    // High-Q crackle discharge
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.008,
      duration: 0.26,
      peakGain: 0.036,
      filterType: 'bandpass',
      filterStartHz: 2100,
      filterEndHz: 480,
      filterQ: 3.0,
    });
  }

  playPhenomenonSighting(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Wide cosmic awe chord (E4, B4, E5, F#5) with warm low anchor
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 164.81,
      attack: 0.08,
      duration: 0.78,
      peakGain: 0.055,
    });
    const notes = [329.63, 493.88, 659.25, 739.99];
    notes.forEach((freq, i) => {
      this.playTone(ctx, bus.space, {
        type: i % 2 === 0 ? 'sine' : 'triangle',
        freqStart: freq,
        startOffset: i * 0.09,
        attack: 0.05,
        duration: 0.68,
        peakGain: 0.044,
        filterType: 'lowpass',
        filterStartHz: 2100,
        detuneCents: (i - 1.5) * 4,
        pan: (i - 1.5) * 0.24,
      });
    });
  }

  playEmPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('emPulse', 0.16, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Resonant low-mid EMP magnetic sweep
    this.playTone(ctx, bus.heavy, {
      type: 'sawtooth',
      freqStart: 280,
      freqEnd: 54,
      attack: 0.02,
      duration: 0.44,
      peakGain: 0.072,
      filterType: 'bandpass',
      filterStartHz: 680,
      filterEndHz: 140,
      filterQ: 3.0,
    });
    // High-frequency radio-interference whine drop
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 2300,
      freqEnd: 420,
      attack: 0.01,
      duration: 0.28,
      peakGain: 0.022,
    });
    // Crackling EM static burst
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.01,
      duration: 0.34,
      peakGain: 0.048,
      filterType: 'bandpass',
      filterStartHz: 1950,
      filterEndHz: 360,
      filterQ: 2.2,
    });
  }

  playDocking(docked: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Mechanical docking clamp lock / release thud
    this.playTone(ctx, bus.dry, {
      type: 'sine',
      freqStart: docked ? 115 : 145,
      freqEnd: docked ? 44 : 62,
      attack: 0.005,
      duration: 0.14,
      peakGain: 0.085,
    });
    // Pressurized airlock equalization hiss
    this.playNoiseBurst(ctx, bus.space, {
      startOffset: 0.04,
      attack: 0.02,
      duration: docked ? 0.28 : 0.2,
      peakGain: 0.034,
      filterType: 'bandpass',
      filterStartHz: docked ? 1250 : 1650,
      filterEndHz: docked ? 420 : 580,
      filterQ: 1.8,
      usePink: true,
    });

    // Warm welcoming station chime (docked) or clearance tone (undocked)
    const notes = docked ? [329.63, 493.88, 659.25] : [440.0, 329.63];
    notes.forEach((freq, i) => {
      this.playTone(ctx, bus.space, {
        type: docked ? 'sine' : 'triangle',
        freqStart: freq,
        startOffset: 0.07 + i * (docked ? 0.08 : 0.07),
        attack: 0.02,
        duration: docked ? 0.42 : 0.24,
        peakGain: docked ? 0.052 : 0.045,
        filterType: 'lowpass',
        filterStartHz: 2200,
        pan: docked ? (i - 1) * 0.18 : 0,
      });
    });
  }

  playSensorPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('sensorPulse', 0.15, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Deep resonant sonar ping carrier
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 560,
      freqEnd: 265,
      attack: 0.018,
      duration: 0.62,
      peakGain: 0.082,
    });
    // Crystalline upper harmonic shimmer
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: 1120,
      freqEnd: 680,
      attack: 0.015,
      duration: 0.4,
      peakGain: 0.03,
      filterType: 'lowpass',
      filterStartHz: 2400,
    });
    // Subtle delayed sonar echo return
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 540,
      freqEnd: 280,
      startOffset: 0.17,
      attack: 0.02,
      duration: 0.44,
      peakGain: 0.026,
      pan: 0.22,
    });
  }

  playScanLock(isNewEntry: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Quick telemetry data-lock click
    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.018,
      peakGain: 0.03,
      filterType: 'highpass',
      filterStartHz: 2400,
    });

    const notes = isNewEntry ? [587.33, 880.0, 1174.66] : [659.25, 880.0];
    notes.forEach((freq, i) => {
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: freq,
        startOffset: 0.015 + i * 0.062,
        attack: 0.012,
        duration: isNewEntry ? 0.38 : 0.22,
        peakGain: isNewEntry ? 0.052 : 0.04,
        pan: isNewEntry ? (i - 1) * 0.18 : 0,
      });
      if (isNewEntry && i === 2) {
        // Glassy bell overtone on new logbook discovery
        this.playTone(ctx, bus.space, {
          type: 'triangle',
          freqStart: freq * 1.5,
          startOffset: 0.015 + i * 0.062,
          attack: 0.015,
          duration: 0.42,
          peakGain: 0.018,
          filterType: 'lowpass',
          filterStartHz: 3200,
        });
      }
    });
  }

  playCargoTransfer(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('cargoTransfer', 0.055, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Pneumatic actuator click
    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.026,
      peakGain: 0.036,
      filterType: 'bandpass',
      filterStartHz: this.jitter(1400, 0.08),
      filterQ: 2.0,
    });
    // Crisp hydraulic confirmation pair
    const base = this.jitter(440, 0.035);
    [base, base * 1.5].forEach((freq, i) => {
      this.playTone(ctx, bus.dry, {
        type: 'triangle',
        freqStart: freq,
        startOffset: 0.01 + i * 0.045,
        attack: 0.008,
        duration: 0.095,
        peakGain: 0.046,
        filterType: 'lowpass',
        filterStartHz: 1800,
      });
    });
  }

  playCargoJettison(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Airlock bay depressurization hiss
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.012,
      duration: 0.28,
      peakGain: 0.048,
      filterType: 'bandpass',
      filterStartHz: 1800,
      filterEndHz: 320,
      filterQ: 1.6,
      usePink: true,
    });
    // Hollow mechanical bay thump
    this.playTone(ctx, bus.space, {
      type: 'sawtooth',
      freqStart: 270,
      freqEnd: 78,
      attack: 0.012,
      duration: 0.24,
      peakGain: 0.052,
      filterType: 'lowpass',
      filterStartHz: 580,
      filterEndHz: 150,
    });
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
          nodes.crackleGain.gain.cancelScheduledValues(now);
          nodes.crackleGain.gain.setTargetAtTime(0.0001, now, 0.025);
          nodes.oscBase.stop(now + 0.12);
          nodes.oscHarmonic.stop(now + 0.12);
          nodes.flutterLfo.stop(now + 0.12);
          nodes.crackleSource.stop(now + 0.12);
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
      const bus = this.ensureSfxBus(ctx);
      const oscBase = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscBase.type = 'sawtooth';
      oscBase.frequency.setValueAtTime(98, now);

      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.setValueAtTime(196, now);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(hasImpact ? 540 : 300, now);
      filter.Q.setValueAtTime(2.3, now);

      // Energetic plasma flutter LFO on beam bandpass cutoff
      const flutterLfo = ctx.createOscillator();
      flutterLfo.type = 'sine';
      flutterLfo.frequency.setValueAtTime(13.5, now);
      const flutterLfoGain = ctx.createGain();
      flutterLfoGain.gain.setValueAtTime(hasImpact ? 85 : 32, now);
      flutterLfo.connect(flutterLfoGain);
      flutterLfoGain.connect(filter.frequency);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(hasImpact ? 0.044 : 0.024, now + 0.06);

      oscBase.connect(filter);
      oscHarmonic.connect(filter);
      filter.connect(gain);
      gain.connect(bus.space);

      // Dedicated rock-vaporization sizzle/crackle layer when beam strikes asteroid surface
      const crackleSource = ctx.createBufferSource();
      crackleSource.buffer = this.getOrCreateWhiteNoiseBuffer(ctx);
      crackleSource.loop = true;

      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = 'bandpass';
      crackleFilter.frequency.setValueAtTime(1750, now);
      crackleFilter.Q.setValueAtTime(2.6, now);

      const crackleGain = ctx.createGain();
      crackleGain.gain.setValueAtTime(0.0001, now);
      crackleGain.gain.linearRampToValueAtTime(
        hasImpact ? 0.028 : 0.0001,
        now + 0.05,
      );

      crackleSource.connect(crackleFilter);
      crackleFilter.connect(crackleGain);
      crackleGain.connect(bus.space);

      oscBase.start(now);
      oscHarmonic.start(now);
      flutterLfo.start(now);
      crackleSource.start(now);

      this.beamNodes = {
        oscBase,
        oscHarmonic,
        flutterLfo,
        flutterLfoGain,
        filter,
        gain,
        crackleSource,
        crackleFilter,
        crackleGain,
      };
      return;
    }

    // Smoothly modulate filter brightness, flutter depth, and surface-impact crackle
    this.beamNodes.filter.frequency.setTargetAtTime(
      hasImpact ? 580 : 290,
      now,
      0.04,
    );
    this.beamNodes.oscHarmonic.frequency.setTargetAtTime(
      hasImpact ? 242 : 196,
      now,
      0.04,
    );
    this.beamNodes.flutterLfoGain.gain.setTargetAtTime(
      hasImpact ? 90 : 30,
      now,
      0.04,
    );
    this.beamNodes.gain.gain.setTargetAtTime(
      hasImpact ? 0.044 : 0.024,
      now,
      0.05,
    );
    this.beamNodes.crackleGain.gain.setTargetAtTime(
      hasImpact ? 0.028 : 0.0001,
      now,
      0.045,
    );
  }

  playMiningHarvest(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);
    const scale = this.jitter(1.0, 0.03);

    // Crisp metallic collector ping + warm D5 -> A5 deposit chime
    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.016,
      peakGain: 0.028,
      filterType: 'highpass',
      filterStartHz: 2600,
    });
    [587.33 * scale, 880 * scale].forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: 'triangle',
        freqStart: freq,
        freqEnd: freq * 1.025,
        startOffset: idx * 0.052,
        attack: 0.01,
        duration: 0.2,
        peakGain: 0.052,
        filterType: 'lowpass',
        filterStartHz: 2800,
      });
    });
  }

  playAsteroidDepleted(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Deep rocky fracture sub-drop
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 145,
      freqEnd: 36,
      attack: 0.01,
      duration: 0.34,
      peakGain: 0.09,
    });
    // Tumbling gravel/rock crumble noise
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.012,
      duration: 0.36,
      peakGain: 0.06,
      filterType: 'lowpass',
      filterStartHz: 720,
      filterEndHz: 115,
      filterQ: 1.3,
      usePink: true,
    });
    // Secondary rocky debris crackles
    [0.09, 0.19].forEach((offset, idx) => {
      this.playNoiseBurst(ctx, bus.space, {
        startOffset: offset,
        attack: 0.004,
        duration: 0.08,
        peakGain: 0.034 - idx * 0.008,
        filterType: 'bandpass',
        filterStartHz: 950 - idx * 240,
        filterQ: 2.0,
        pan: idx === 0 ? -0.25 : 0.25,
      });
    });
  }

  playCargoHoldFull(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('cargoFull', 0.25, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    [350, 261.63].forEach((freq, idx) => {
      this.playTone(ctx, bus.dry, {
        type: 'triangle',
        freqStart: freq,
        startOffset: idx * 0.115,
        attack: 0.01,
        duration: 0.12,
        peakGain: 0.058,
        filterType: 'lowpass',
        filterStartHz: 1100,
      });
    });
  }

  playShieldHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('shieldHit', 0.045, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);
    const pan = (Math.random() * 2 - 1) * 0.22;

    // Glassy energy-barrier resonant deflection
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: this.jitter(760, 0.07),
      freqEnd: this.jitter(240, 0.07),
      attack: 0.005,
      duration: 0.14,
      peakGain: 0.062,
      pan,
    });
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: this.jitter(1140, 0.06),
      freqEnd: 420,
      attack: 0.004,
      duration: 0.1,
      peakGain: 0.028,
      filterType: 'bandpass',
      filterStartHz: 1600,
      filterQ: 2.4,
      pan,
    });
    // Crisp plasma shimmer crackle
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.003,
      duration: 0.075,
      peakGain: 0.032,
      filterType: 'bandpass',
      filterStartHz: 2400,
      filterEndHz: 900,
      filterQ: 2.2,
      pan,
    });
  }

  playHullHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('hullHit', 0.055, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);
    const pan = (Math.random() * 2 - 1) * 0.18;

    // Visceral sub-bass armor punch
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: this.jitter(155, 0.06),
      freqEnd: 38,
      attack: 0.005,
      duration: 0.22,
      peakGain: 0.115,
      pan,
    });
    // Metallic armor clang (inharmonic pair)
    this.playTone(ctx, bus.heavy, {
      type: 'sawtooth',
      freqStart: this.jitter(290, 0.08),
      freqEnd: 88,
      attack: 0.006,
      duration: 0.16,
      peakGain: 0.055,
      filterType: 'bandpass',
      filterStartHz: 620,
      filterEndHz: 180,
      filterQ: 2.0,
      pan,
    });
    // Gritty impact shrapnel burst
    this.playNoiseBurst(ctx, bus.heavy, {
      attack: 0.003,
      duration: 0.14,
      peakGain: 0.068,
      filterType: 'lowpass',
      filterStartHz: 1500,
      filterEndHz: 220,
      pan,
    });
  }

  playShieldDepleted(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Capacitor power-down collapse
    [480, 310].forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: 'triangle',
        freqStart: freq,
        freqEnd: freq * 0.56,
        startOffset: idx * 0.095,
        attack: 0.01,
        duration: 0.19,
        peakGain: 0.072,
        filterType: 'lowpass',
        filterStartHz: 1600,
        filterEndHz: 320,
      });
    });
    // Static fizzle discharge
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.008,
      duration: 0.3,
      peakGain: 0.044,
      filterType: 'bandpass',
      filterStartHz: 2200,
      filterEndHz: 320,
      filterQ: 2.0,
    });
  }

  playShipDestroyed(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Stage 1: Initial detonation transient snap
    this.playNoiseBurst(ctx, bus.heavy, {
      attack: 0.003,
      duration: 0.14,
      peakGain: 0.12,
      filterType: 'bandpass',
      filterStartHz: 1800,
      filterEndHz: 420,
      filterQ: 1.0,
    });
    // Stage 2: Deep concussive sub-bass shockwave
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 130,
      freqEnd: 24,
      attack: 0.012,
      duration: 0.88,
      peakGain: 0.16,
    });
    // Stage 3: Rolling lowpass explosion roar
    this.playNoiseBurst(ctx, bus.heavy, {
      startOffset: 0.015,
      attack: 0.025,
      duration: 0.92,
      peakGain: 0.125,
      filterType: 'lowpass',
      filterStartHz: 1450,
      filterEndHz: 85,
      filterQ: 1.2,
      usePink: true,
    });
    // Stage 4: Secondary metallic hull rupture & debris crackle
    this.playTone(ctx, bus.heavy, {
      type: 'sawtooth',
      freqStart: 185,
      freqEnd: 34,
      startOffset: 0.06,
      attack: 0.02,
      duration: 0.62,
      peakGain: 0.068,
      filterType: 'lowpass',
      filterStartHz: 560,
      filterEndHz: 75,
    });
    [0.14, 0.28, 0.44].forEach((offset, idx) => {
      this.playNoiseBurst(ctx, bus.space, {
        startOffset: offset,
        attack: 0.004,
        duration: 0.12,
        peakGain: 0.045 - idx * 0.01,
        filterType: 'bandpass',
        filterStartHz: 1200 - idx * 220,
        filterQ: 2.2,
        pan: (idx - 1) * 0.35,
      });
    });
  }

  playRepairComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Quick welder / pneumatic finish hiss
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.008,
      duration: 0.11,
      peakGain: 0.026,
      filterType: 'bandpass',
      filterStartHz: 1900,
      filterEndHz: 850,
      filterQ: 2.0,
    });
    // Warm restorative major triad (G4 -> B4 -> D5 -> G5)
    [392.0, 493.88, 587.33, 783.99].forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: freq,
        startOffset: 0.03 + idx * 0.06,
        attack: 0.014,
        duration: 0.26,
        peakGain: 0.052,
        pan: (idx - 1.5) * 0.14,
      });
    });
  }

  /** Celebratory progression chime for completed contracts, milestones, ships, and station decks. */
  playMilestoneChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Warm sub-harmonic anchor
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 261.63,
      attack: 0.04,
      duration: 0.62,
      peakGain: 0.045,
    });
    // Ascending radiant major-9th arpeggio (C5, G5, B5, D6)
    const notes = [523.25, 783.99, 987.77, 1174.66];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: idx === 3 ? 'triangle' : 'sine',
        freqStart: freq,
        startOffset: idx * 0.07,
        attack: 0.016,
        duration: 0.46,
        peakGain: idx === 3 ? 0.042 : 0.05,
        filterType: 'lowpass',
        filterStartHz: 3200,
        pan: (idx - 1.5) * 0.2,
      });
    });
  }

  /** Clean navigational autopilot arrival chime when completing a multi-hop route. */
  playRouteArrival(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    const notes = [440.0, 659.25, 880.0];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: freq,
        startOffset: idx * 0.085,
        attack: 0.018,
        duration: 0.36,
        peakGain: 0.048,
        pan: (idx - 1) * 0.16,
      });
    });
  }

  playSalvageRecovered(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Tractor-beam latch sweep
    this.playTone(ctx, bus.space, {
      type: 'sine',
      freqStart: 220,
      freqEnd: 440,
      attack: 0.015,
      duration: 0.18,
      peakGain: 0.042,
    });
    // Bright ascending salvage reward motif (A4, D5, F#5, A5)
    [440, 587.33, 739.99, 880].forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: idx === 3 ? 'triangle' : 'sine',
        freqStart: freq,
        startOffset: 0.04 + idx * 0.06,
        attack: 0.012,
        duration: 0.3,
        peakGain: 0.06,
        filterType: 'lowpass',
        filterStartHz: 2800,
        pan: (idx - 1.5) * 0.16,
      });
    });
  }

  playSalvageFuseAlarm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    [0, 0.16, 0.32].forEach((offset, idx) => {
      const freq = 680 + idx * 135;
      this.playTone(ctx, bus.space, {
        type: 'sawtooth',
        freqStart: freq,
        freqEnd: freq * 1.12,
        startOffset: offset,
        attack: 0.008,
        duration: 0.11,
        peakGain: 0.078,
        filterType: 'bandpass',
        filterStartHz: 1250,
        filterQ: 2.6,
      });
      this.playTone(ctx, bus.dry, {
        type: 'sine',
        freqStart: freq * 0.5,
        startOffset: offset,
        attack: 0.008,
        duration: 0.11,
        peakGain: 0.036,
      });
    });
  }

  playDerelictDetonation(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    // Sharp blast transient
    this.playNoiseBurst(ctx, bus.heavy, {
      attack: 0.003,
      duration: 0.12,
      peakGain: 0.11,
      filterType: 'bandpass',
      filterStartHz: 1650,
      filterEndHz: 340,
      filterQ: 1.1,
    });
    // Heavy sub-bass blast wave
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 150,
      freqEnd: 28,
      attack: 0.01,
      duration: 0.68,
      peakGain: 0.15,
    });
    // Wide explosion roar
    this.playNoiseBurst(ctx, bus.heavy, {
      startOffset: 0.012,
      attack: 0.02,
      duration: 0.72,
      peakGain: 0.115,
      filterType: 'lowpass',
      filterStartHz: 1550,
      filterEndHz: 95,
      usePink: true,
    });
    // Shrapnel debris tail
    this.playNoiseBurst(ctx, bus.space, {
      startOffset: 0.16,
      attack: 0.008,
      duration: 0.22,
      peakGain: 0.04,
      filterType: 'bandpass',
      filterStartHz: 1100,
      filterEndHz: 420,
      filterQ: 2.0,
      pan: 0.28,
    });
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
    if (this.shouldThrottle(`weaponFire:${kind}`, 0.03, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);
    const pitch = this.jitter(1.0, 0.045);

    if (kind === 'TWIN_AUTOCANNON') {
      // Punchy ballistic cannon thump + crisp gunpowder/rail crack
      this.playTone(ctx, bus.heavy, {
        type: 'sine',
        freqStart: 220 * pitch,
        freqEnd: 58 * pitch,
        attack: 0.004,
        duration: 0.105,
        peakGain: 0.095,
      });
      this.playTone(ctx, bus.space, {
        type: 'sawtooth',
        freqStart: 360 * pitch,
        freqEnd: 95 * pitch,
        attack: 0.004,
        duration: 0.095,
        peakGain: 0.062,
        filterType: 'bandpass',
        filterStartHz: 840,
        filterQ: 1.5,
      });
      this.playNoiseBurst(ctx, bus.space, {
        attack: 0.002,
        duration: 0.068,
        peakGain: 0.062,
        filterType: 'bandpass',
        filterStartHz: this.jitter(1350, 0.1),
        filterEndHz: 380,
        filterQ: 1.4,
      });
    } else if (kind === 'POINT_DEFENSE_TURRET') {
      // Agile high-tech rapid flak / micro-pulse
      this.playNoiseBurst(ctx, bus.dry, {
        attack: 0.002,
        duration: 0.024,
        peakGain: 0.045,
        filterType: 'highpass',
        filterStartHz: 1900,
      });
      this.playTone(ctx, bus.space, {
        type: 'triangle',
        freqStart: 640 * pitch,
        freqEnd: 175 * pitch,
        attack: 0.004,
        duration: 0.085,
        peakGain: 0.068,
        filterType: 'lowpass',
        filterStartHz: 1700,
      });
    } else if (kind === 'HEAVY_PLASMA_ARRAY') {
      // Superheated heavy plasma discharge with sub-kick + sizzling arc tail
      this.playTone(ctx, bus.heavy, {
        type: 'sine',
        freqStart: 185 * pitch,
        freqEnd: 46 * pitch,
        attack: 0.005,
        duration: 0.17,
        peakGain: 0.11,
      });
      this.playTone(ctx, bus.heavy, {
        type: 'sawtooth',
        freqStart: 510 * pitch,
        freqEnd: 74 * pitch,
        attack: 0.006,
        duration: 0.16,
        peakGain: 0.082,
        filterType: 'lowpass',
        filterStartHz: 2100,
        filterEndHz: 240,
        filterQ: 1.8,
      });
      this.playNoiseBurst(ctx, bus.space, {
        attack: 0.004,
        duration: 0.15,
        peakGain: 0.055,
        filterType: 'bandpass',
        filterStartHz: 2200,
        filterEndHz: 480,
        filterQ: 2.0,
      });
    } else {
      // PULSE_LASER: tight optical transient snap + energetic sci-fi zap
      this.playNoiseBurst(ctx, bus.dry, {
        attack: 0.002,
        duration: 0.016,
        peakGain: 0.036,
        filterType: 'highpass',
        filterStartHz: 2400,
      });
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: 1120 * pitch,
        freqEnd: 235 * pitch,
        attack: 0.004,
        duration: 0.095,
        peakGain: 0.065,
      });
      this.playTone(ctx, bus.space, {
        type: 'triangle',
        freqStart: 1680 * pitch,
        freqEnd: 420 * pitch,
        attack: 0.004,
        duration: 0.072,
        peakGain: 0.032,
        filterType: 'bandpass',
        filterStartHz: 1800,
        filterQ: 1.8,
      });
    }
  }

  playWeaponImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('weaponImpact', 0.035, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);
    const pan = (Math.random() * 2 - 1) * 0.25;

    // Punchy hit-confirm thump
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: this.jitter(275, 0.08),
      freqEnd: 62,
      attack: 0.004,
      duration: 0.095,
      peakGain: 0.06,
      pan,
    });
    // Crisp impact spark burst
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.002,
      duration: 0.06,
      peakGain: 0.042,
      filterType: 'bandpass',
      filterStartHz: this.jitter(1900, 0.12),
      filterEndHz: 540,
      filterQ: 1.8,
      pan,
    });
  }

  playWeaponOverheat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('weaponOverheat', 0.2, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Pressurized coolant steam vent hiss
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.015,
      duration: 0.42,
      peakGain: 0.064,
      filterType: 'bandpass',
      filterStartHz: 2800,
      filterEndHz: 520,
      filterQ: 1.8,
    });
    // Descending thermal lockout whine
    this.playTone(ctx, bus.space, {
      type: 'sawtooth',
      freqStart: 460,
      freqEnd: 135,
      attack: 0.012,
      duration: 0.34,
      peakGain: 0.062,
      filterType: 'bandpass',
      filterStartHz: 780,
      filterEndHz: 240,
      filterQ: 2.2,
    });
  }

  playHostileAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('hostileAlert', 0.25, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    [0, 0.12].forEach((offset, idx) => {
      const freq = idx === 0 ? 560 : 740;
      this.playTone(ctx, bus.space, {
        type: 'sawtooth',
        freqStart: freq,
        startOffset: offset,
        attack: 0.006,
        duration: 0.095,
        peakGain: 0.062,
        filterType: 'bandpass',
        filterStartHz: 1200,
        filterQ: 2.2,
      });
      this.playTone(ctx, bus.dry, {
        type: 'sine',
        freqStart: freq * 0.5,
        startOffset: offset,
        attack: 0.006,
        duration: 0.09,
        peakGain: 0.032,
      });
    });
  }

  playHostileFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('hostileFire', 0.04, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);
    const pitch = this.jitter(1.0, 0.06);
    const pan = (Math.random() * 2 - 1) * 0.28;

    // Distinct raspier enemy bolt so it stands apart from player weapons
    this.playTone(ctx, bus.space, {
      type: 'square',
      freqStart: 390 * pitch,
      freqEnd: 108 * pitch,
      attack: 0.005,
      duration: 0.095,
      peakGain: 0.05,
      filterType: 'lowpass',
      filterStartHz: 1150,
      filterEndHz: 320,
      pan,
    });
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.003,
      duration: 0.045,
      peakGain: 0.026,
      filterType: 'bandpass',
      filterStartHz: 1400,
      filterQ: 2.2,
      pan,
    });
  }

  playHostileDestroyed(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);
    const pan = (Math.random() * 2 - 1) * 0.24;

    // Crisp detonation flash
    this.playNoiseBurst(ctx, bus.heavy, {
      attack: 0.003,
      duration: 0.09,
      peakGain: 0.09,
      filterType: 'bandpass',
      filterStartHz: 1550,
      filterEndHz: 380,
      pan,
    });
    // Sub-bass explosion thump
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: this.jitter(165, 0.06),
      freqEnd: 32,
      attack: 0.008,
      duration: 0.44,
      peakGain: 0.125,
      pan,
    });
    // Filtered explosion boom
    this.playNoiseBurst(ctx, bus.heavy, {
      startOffset: 0.01,
      attack: 0.016,
      duration: 0.48,
      peakGain: 0.095,
      filterType: 'lowpass',
      filterStartHz: 1250,
      filterEndHz: 105,
      usePink: true,
      pan,
    });
  }

  playUiTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('uiTick', 0.025, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    // Tactile console micro-click + damped sine pip (dry so UI stays crisp)
    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.012,
      peakGain: 0.024,
      filterType: 'bandpass',
      filterStartHz: this.jitter(2200, 0.08),
      filterQ: 2.0,
    });
    this.playTone(ctx, bus.dry, {
      type: 'sine',
      freqStart: this.jitter(820, 0.03),
      freqEnd: 560,
      attack: 0.004,
      duration: 0.042,
      peakGain: 0.038,
    });
  }

  playCasinoReelTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('casinoReelTick', 0.045, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.001,
      duration: 0.01,
      peakGain: 0.018,
      filterType: 'bandpass',
      filterStartHz: this.jitter(2600, 0.1),
      filterQ: 3.0,
    });
    this.playTone(ctx, bus.dry, {
      type: 'triangle',
      freqStart: this.jitter(520, 0.06),
      freqEnd: 410,
      attack: 0.002,
      duration: 0.024,
      peakGain: 0.022,
    });
  }

  playCasinoReelStop(reelIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);
    const pitches = [440, 554.37, 659.25];
    const base = pitches[Math.max(0, Math.min(2, reelIndex))] ?? 523.25;

    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.002,
      duration: 0.018,
      peakGain: 0.03,
      filterType: 'bandpass',
      filterStartHz: 1800,
      filterQ: 2.2,
    });
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: base,
      freqEnd: base * 0.96,
      attack: 0.003,
      duration: 0.09,
      peakGain: 0.055,
    });
  }

  playCasinoTicketPrint(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('casinoTicketPrint', 0.06, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    this.playNoiseBurst(ctx, bus.dry, {
      attack: 0.003,
      duration: 0.055,
      peakGain: 0.028,
      filterType: 'highpass',
      filterStartHz: 2400,
    });
    [587.33, 880].forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: freq,
        freqEnd: freq * 1.01,
        startOffset: idx * 0.05,
        attack: 0.004,
        duration: 0.09,
        peakGain: 0.045,
      });
    });
  }

  playCasinoWin(tier: 'PAIR' | 'TRIPLE' | 'JACKPOT'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    if (tier === 'PAIR') {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        this.playTone(ctx, bus.space, {
          type: 'triangle',
          freqStart: freq,
          freqEnd: freq,
          startOffset: idx * 0.065,
          attack: 0.006,
          duration: 0.16,
          peakGain: 0.055,
        });
      });
      return;
    }

    if (tier === 'TRIPLE') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((freq, idx) => {
        this.playTone(ctx, bus.space, {
          type: 'triangle',
          freqStart: freq,
          freqEnd: freq * 1.005,
          startOffset: idx * 0.07,
          attack: 0.006,
          duration: 0.24,
          peakGain: 0.07,
        });
      });
      return;
    }

    // GRAND JACKPOT celestial neon fanfare
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freqStart: freq,
        freqEnd: freq * 1.008,
        startOffset: idx * 0.075,
        attack: 0.008,
        duration: 0.42,
        peakGain: 0.085,
      });
    });
    this.playTone(ctx, bus.heavy, {
      type: 'sine',
      freqStart: 130.81,
      freqEnd: 261.63,
      attack: 0.02,
      duration: 0.65,
      peakGain: 0.075,
    });
  }

  playRaceCountdownBeep(isGo: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.ensureSfxBus(ctx);

    if (!isGo) {
      this.playTone(ctx, bus.dry, {
        type: 'triangle',
        freqStart: 587.33,
        freqEnd: 580,
        attack: 0.004,
        duration: 0.12,
        peakGain: 0.055,
      });
      return;
    }

    // Green light GO + thruster launch burst
    this.playTone(ctx, bus.space, {
      type: 'triangle',
      freqStart: 880,
      freqEnd: 1174.66,
      attack: 0.006,
      duration: 0.28,
      peakGain: 0.072,
    });
    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.01,
      duration: 0.34,
      peakGain: 0.06,
      filterType: 'bandpass',
      filterStartHz: 600,
      filterEndHz: 2400,
      filterQ: 1.4,
      usePink: true,
    });
  }

  playRaceThrusterSurge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('raceSurge', 0.35, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    this.playNoiseBurst(ctx, bus.space, {
      attack: 0.02,
      duration: 0.32,
      peakGain: 0.045,
      filterType: 'bandpass',
      filterStartHz: 520,
      filterEndHz: 2100,
      filterQ: 1.8,
      usePink: true,
    });
    this.playTone(ctx, bus.space, {
      type: 'sawtooth',
      freqStart: 220,
      freqEnd: 620,
      attack: 0.015,
      duration: 0.26,
      peakGain: 0.024,
    });
  }

  playRaceLapChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.shouldThrottle('raceLap', 0.3, ctx.currentTime)) return;
    const bus = this.ensureSfxBus(ctx);

    [659.25, 987.77].forEach((freq, idx) => {
      this.playTone(ctx, bus.space, {
        type: 'sine',
        freqStart: freq,
        freqEnd: freq,
        startOffset: idx * 0.055,
        attack: 0.005,
        duration: 0.14,
        peakGain: 0.045,
      });
    });
  }
}

export const spaceAudio = new SpaceAudioEngine();
