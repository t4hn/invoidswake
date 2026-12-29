/**
 * Dedicated Title Screen ambient music controller for In Void's Wake.
 *
 * Supports two playback modes through a unified Web Audio master gain & crossfade bus:
 *   1. Custom Audio File Slot: set `TITLE_MUSIC_AUDIO_URL` (or call `setTrackUrl(url)`)
 *      to play a looping external audio track (.mp3 / .ogg / .wav) with smooth fade-in
 *      and crossfade-out into the in-game sector soundscape.
 *   2. Procedural Minimal Ambient Theme (default when no audio file is configured):
 *      a meditative D-minor-9 / Dorian deep-space piece combining a warm sub-drone,
 *      slowly evolving stereo pads, and sparse glassy chimes bathed in dark hall reverb.
 */

/**
 * Drop-in slot for a custom title screen audio file.
 *
 * To swap in a custom track later:
 *   1. Place your audio file in `src/assets/audio/` (e.g. `title-theme.mp3` or `.ogg`).
 *   2. Import it here: `import titleThemeUrl from '../../assets/audio/title-theme.mp3';`
 *   3. Export `export const TITLE_MUSIC_AUDIO_URL: string | null = titleThemeUrl;`
 *
 * When `null`, the procedural Web Audio ambient theme plays automatically.
 */
export const TITLE_MUSIC_AUDIO_URL: string | null = null;

/** Slow, meditative D-minor-9 / Dorian pad voicings [low, mid, high] in Hz. */
const PAD_CHORD_VOICINGS: ReadonlyArray<readonly [number, number, number]> = [
  [146.83, 220.0, 329.63], // Dm9 (D3, A3, E4)
  [130.81, 196.0, 293.66], // Csus2 / Gm11 color (C3, G3, D4)
  [174.61, 261.63, 329.63], // Fmaj7 (F3, C4, E4)
  [110.0, 164.81, 293.66], // Asus4 (A2, E3, D4)
];

/** Sparse glassy chime note palette in D natural minor / Dorian (Hz). */
const CHIME_SCALE_HZ = [
  293.66, // D4
  329.63, // E4
  349.23, // F4
  440.0, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  698.46, // F5
  880.0, // A5
] as const;

/** Master output gain for the procedural title theme (gentle, non-fatiguing). */
const PROCEDURAL_MASTER_GAIN = 0.72;
/** Master output gain for a custom dropped-in audio file track. */
const FILE_TRACK_MASTER_GAIN = 0.45;
/** Fade-in time constant (seconds) when entering the title screen. */
const FADE_IN_TAU_SEC = 0.55;
/** Crossfade-out time constant (seconds) when launching into gameplay. */
const CROSSFADE_OUT_TAU_SEC = 0.36;
/** Quick fade-out time constant (seconds) when muting or backgrounding the tab. */
const FAST_STOP_TAU_SEC = 0.04;

interface ProceduralTitleGraph {
  kind: 'procedural';
  masterGain: GainNode;
  toneFilter: BiquadFilterNode;
  reverbSend: GainNode | null;
  reverbConvolver: ConvolverNode | null;
  reverbFilter: BiquadFilterNode | null;
  // Layer 1: Deep warm drone (D2 + A2 fifth)
  droneRootOsc: OscillatorNode;
  droneFifthOsc: OscillatorNode;
  droneFifthGain: GainNode;
  droneFilter: BiquadFilterNode;
  droneBreathLfo: OscillatorNode;
  droneBreathLfoGain: GainNode;
  droneGain: GainNode;
  // Layer 2: Slow-breathing stereo harmonic pad
  padOscs: [OscillatorNode, OscillatorNode, OscillatorNode];
  padDetuneOsc: OscillatorNode;
  padFilter: BiquadFilterNode;
  padBreathLfo: OscillatorNode;
  padBreathLfoGain: GainNode;
  padGain: GainNode;
  // Layer 3: Sparse glassy chime bus
  chimeBus: GainNode;
  extraNodes: AudioNode[];
  // Timers owned by this graph instance
  chimeTimer: ReturnType<typeof setTimeout> | null;
  chimeSecondaryTimer: ReturnType<typeof setTimeout> | null;
  chordTimer: ReturnType<typeof setTimeout> | null;
  chordIndex: number;
  lastChimeIndex: number;
  disposed: boolean;
}

interface FileTrackGraph {
  kind: 'file';
  masterGain: GainNode;
  source: AudioBufferSourceNode;
  disposed: boolean;
}

type ActiveTitleGraph = ProceduralTitleGraph | FileTrackGraph;

/**
 * Generates a dark, cavernous 2.4s stereo hall impulse response for the title chimes & pads.
 */
function createTitleHallImpulseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate =
    Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0
      ? ctx.sampleRate
      : 44100;
  const durationSec = 2.4;
  const length = Math.max(2048, Math.round(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let seed = ch === 0 ? 0x6a09e667 : 0xbb67ae85;
    let lp = 0;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0x100000000) * 2 - 1;

      // Progressive warmth damping so the reverb tail blooms smoothly without metallic fizz
      const damp = 0.22 - t * 0.14;
      lp += damp * (white - lp);

      const attack = Math.min(1, i / Math.max(1, sampleRate * 0.035));
      const decay = Math.pow(1 - t, 2.4);
      out[i] = lp * attack * decay * 0.7;
    }
  }

  return buffer;
}

export class TitleMusicController {
  private trackUrl: string | null = TITLE_MUSIC_AUDIO_URL;
  private activeGraph: ActiveTitleGraph | null = null;
  private pendingTeardowns = new Map<
    ReturnType<typeof setTimeout>,
    ActiveTitleGraph
  >();
  private hallImpulseBuffer: AudioBuffer | null = null;
  private hallImpulseCtx: AudioContext | null = null;
  private decodedTrackCache = new WeakMap<
    AudioContext,
    Map<string, AudioBuffer>
  >();
  private loadGeneration = 0;

  /**
   * Sets (or clears) a custom audio file URL for the title screen theme.
   * Pass `null` to use the built-in procedural ambient theme.
   */
  setTrackUrl(url: string | null): void {
    const normalized = url && url.trim().length > 0 ? url.trim() : null;
    this.trackUrl = normalized;
  }

  getTrackUrl(): string | null {
    return this.trackUrl;
  }

  isActive(): boolean {
    return this.activeGraph !== null;
  }

  getActiveMode(): 'procedural' | 'file' | null {
    return this.activeGraph ? this.activeGraph.kind : null;
  }

  /**
   * Starts the title screen music on the provided running AudioContext.
   * If a custom `trackUrl` is configured, attempts to load and loop it (falling back
   * cleanly to the procedural theme if fetch/decode fails).
   */
  start(ctx: AudioContext): void {
    if (this.activeGraph) return;

    const url = this.trackUrl;
    if (url && typeof fetch === 'function' && typeof ctx.decodeAudioData === 'function') {
      const cached = this.decodedTrackCache.get(ctx)?.get(url);
      if (cached) {
        this.activeGraph = this.startFileGraph(ctx, cached);
        return;
      }

      const gen = ++this.loadGeneration;
      // Start loading asynchronously; if still desired when decoded, play the custom track.
      void this.loadAndStartFileTrack(ctx, url, gen);
      return;
    }

    this.activeGraph = this.startProceduralGraph(ctx);
  }

  /**
   * Stops the title screen music.
   * - `immediate = true`: disposes synchronously (used on unmount / tests).
   * - `crossfade = true`: gentle ~1.1s fade-out suited for launching into gameplay.
   * - `crossfade = false`: quick ~160ms fade-out suited for mute / tab hide.
   */
  stop(ctx: AudioContext | null, opts?: { immediate?: boolean; crossfade?: boolean }): void {
    const immediate = opts?.immediate ?? false;
    const crossfade = opts?.crossfade ?? false;

    // Invalidate any in-flight async file decode
    this.loadGeneration += 1;

    if (immediate) {
      for (const [timer, stale] of this.pendingTeardowns.entries()) {
        clearTimeout(timer);
        this.disposeGraph(stale);
      }
      this.pendingTeardowns.clear();
    }

    const graph = this.activeGraph;
    if (!graph) return;
    this.activeGraph = null;

    // Stop scheduling new notes/chords immediately during fade-out
    if (graph.kind === 'procedural') {
      this.clearProceduralTimers(graph);
    }

    if (immediate || !ctx) {
      this.disposeGraph(graph);
      return;
    }

    const now = ctx.currentTime;
    const tau = crossfade ? CROSSFADE_OUT_TAU_SEC : FAST_STOP_TAU_SEC;
    const cleanupMs = crossfade ? 1250 : 180;

    try {
      graph.masterGain.gain.cancelScheduledValues(now);
      graph.masterGain.gain.setTargetAtTime(0.0001, now, tau);
    } catch {
      this.disposeGraph(graph);
      return;
    }

    const timer = setTimeout(() => {
      this.pendingTeardowns.delete(timer);
      this.disposeGraph(graph);
    }, cleanupMs);
    this.pendingTeardowns.set(timer, graph);
  }

  private async loadAndStartFileTrack(
    ctx: AudioContext,
    url: string,
    gen: number,
  ): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);

      let urlMap = this.decodedTrackCache.get(ctx);
      if (!urlMap) {
        urlMap = new Map<string, AudioBuffer>();
        this.decodedTrackCache.set(ctx, urlMap);
      }
      urlMap.set(url, decoded);

      if (gen !== this.loadGeneration || this.activeGraph || ctx.state !== 'running') {
        return;
      }
      this.activeGraph = this.startFileGraph(ctx, decoded);
    } catch {
      // Graceful fallback to procedural ambient theme if the file fails to load/decode
      if (gen !== this.loadGeneration || this.activeGraph || ctx.state !== 'running') {
        return;
      }
      this.activeGraph = this.startProceduralGraph(ctx);
    }
  }

  private startFileGraph(ctx: AudioContext, buffer: AudioBuffer): FileTrackGraph {
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.setTargetAtTime(FILE_TRACK_MASTER_GAIN, now, FADE_IN_TAU_SEC);
    masterGain.connect(ctx.destination);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(masterGain);
    source.start(now);

    return {
      kind: 'file',
      masterGain,
      source,
      disposed: false,
    };
  }

  private getOrCreateHallImpulse(ctx: AudioContext): AudioBuffer {
    if (!this.hallImpulseBuffer || this.hallImpulseCtx !== ctx) {
      this.hallImpulseBuffer = createTitleHallImpulseBuffer(ctx);
      this.hallImpulseCtx = ctx;
    }
    return this.hallImpulseBuffer;
  }

  private startProceduralGraph(ctx: AudioContext): ProceduralTitleGraph {
    const now = ctx.currentTime;
    const extraNodes: AudioNode[] = [];

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.setTargetAtTime(PROCEDURAL_MASTER_GAIN, now, FADE_IN_TAU_SEC);
    masterGain.connect(ctx.destination);

    // Gentle high-frequency warmth ceiling so chimes stay silky, never piercing
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(3100, now);
    toneFilter.Q.setValueAtTime(0.55, now);
    toneFilter.connect(masterGain);

    // Optional cavernous stereo reverb send for pads & glassy chimes
    let reverbSend: GainNode | null = null;
    let reverbConvolver: ConvolverNode | null = null;
    let reverbFilter: BiquadFilterNode | null = null;
    if (typeof ctx.createConvolver === 'function') {
      reverbSend = ctx.createGain();
      reverbSend.gain.setValueAtTime(0.46, now);

      reverbConvolver = ctx.createConvolver();
      reverbConvolver.buffer = this.getOrCreateHallImpulse(ctx);

      reverbFilter = ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.setValueAtTime(2100, now);
      reverbFilter.Q.setValueAtTime(0.55, now);

      reverbSend.connect(reverbConvolver);
      reverbConvolver.connect(reverbFilter);
      reverbFilter.connect(masterGain);
    }

    // --- Layer 1: Deep Warm Drone (D2 + A2 fifth with slow breathing lowpass) ---
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(220, now);
    droneFilter.Q.setValueAtTime(0.7, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.036, now);
    droneFilter.connect(droneGain);
    droneGain.connect(toneFilter);

    const droneRootOsc = ctx.createOscillator();
    droneRootOsc.type = 'sine';
    droneRootOsc.frequency.setValueAtTime(73.42, now); // D2
    droneRootOsc.connect(droneFilter);

    const droneFifthOsc = ctx.createOscillator();
    droneFifthOsc.type = 'triangle';
    droneFifthOsc.frequency.setValueAtTime(110.0, now); // A2
    const droneFifthGain = ctx.createGain();
    droneFifthGain.gain.setValueAtTime(0.32, now);
    droneFifthOsc.connect(droneFifthGain);
    droneFifthGain.connect(droneFilter);

    const droneBreathLfo = ctx.createOscillator();
    droneBreathLfo.type = 'sine';
    droneBreathLfo.frequency.setValueAtTime(0.042, now); // ~24s meditative breath
    const droneBreathLfoGain = ctx.createGain();
    droneBreathLfoGain.gain.setValueAtTime(52, now);
    droneBreathLfo.connect(droneBreathLfoGain);
    droneBreathLfoGain.connect(droneFilter.frequency);

    // --- Layer 2: Soft Evolving Stereo Pad (Dm9 / Dorian slow chord drift) ---
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(520, now);
    padFilter.Q.setValueAtTime(0.65, now);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.017, now);
    padFilter.connect(padGain);
    padGain.connect(toneFilter);
    if (reverbSend) {
      padGain.connect(reverbSend);
    }

    const initialChord = PAD_CHORD_VOICINGS[0];
    const padPanValues = [-0.26, 0.26, 0] as const;
    const padOscs: OscillatorNode[] = [];

    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(initialChord[i], now);
      osc.detune.setValueAtTime(i === 1 ? 4.5 : i === 2 ? -4.5 : 0, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(i === 2 ? 0.34 : 0.45, now);
      extraNodes.push(voiceGain);

      osc.connect(voiceGain);
      if (padPanValues[i] !== 0 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(padPanValues[i], now);
        extraNodes.push(panner);
        voiceGain.connect(panner);
        panner.connect(padFilter);
      } else {
        voiceGain.connect(padFilter);
      }
      padOscs.push(osc);
    }

    // Subtle upper shimmer pair detuned softly for space warmth
    const padDetuneOsc = ctx.createOscillator();
    padDetuneOsc.type = 'sine';
    padDetuneOsc.frequency.setValueAtTime(initialChord[2] * 2, now);
    padDetuneOsc.detune.setValueAtTime(6.5, now);
    const padDetuneGain = ctx.createGain();
    padDetuneGain.gain.setValueAtTime(0.12, now);
    extraNodes.push(padDetuneGain);
    padDetuneOsc.connect(padDetuneGain);
    padDetuneGain.connect(padFilter);

    const padBreathLfo = ctx.createOscillator();
    padBreathLfo.type = 'sine';
    padBreathLfo.frequency.setValueAtTime(0.058, now);
    const padBreathLfoGain = ctx.createGain();
    padBreathLfoGain.gain.setValueAtTime(115, now);
    padBreathLfo.connect(padBreathLfoGain);
    padBreathLfoGain.connect(padFilter.frequency);

    // --- Layer 3: Sparse Glassy Chime Bus ---
    const chimeBus = ctx.createGain();
    chimeBus.gain.setValueAtTime(1.0, now);
    chimeBus.connect(toneFilter);
    if (reverbSend) {
      chimeBus.connect(reverbSend);
    }

    // Start all continuous oscillators
    droneRootOsc.start(now);
    droneFifthOsc.start(now);
    droneBreathLfo.start(now);
    for (const osc of padOscs) osc.start(now);
    padDetuneOsc.start(now);
    padBreathLfo.start(now);

    const graph: ProceduralTitleGraph = {
      kind: 'procedural',
      masterGain,
      toneFilter,
      reverbSend,
      reverbConvolver,
      reverbFilter,
      droneRootOsc,
      droneFifthOsc,
      droneFifthGain,
      droneFilter,
      droneBreathLfo,
      droneBreathLfoGain,
      droneGain,
      padOscs: padOscs as [OscillatorNode, OscillatorNode, OscillatorNode],
      padDetuneOsc,
      padFilter,
      padBreathLfo,
      padBreathLfoGain,
      padGain,
      chimeBus,
      extraNodes,
      chimeTimer: null,
      chimeSecondaryTimer: null,
      chordTimer: null,
      chordIndex: 0,
      lastChimeIndex: -1,
      disposed: false,
    };

    // Schedule slow harmonic pad drift and sparse glassy chime phrases
    this.scheduleNextChordShift(ctx, graph);
    graph.chimeTimer = setTimeout(() => {
      graph.chimeTimer = null;
      this.runChimeStep(ctx, graph);
    }, 1500);

    return graph;
  }

  private scheduleNextChordShift(
    ctx: AudioContext,
    graph: ProceduralTitleGraph,
  ): void {
    if (graph.disposed || this.activeGraph !== graph) return;
    const delayMs = 11500 + Math.round(Math.random() * 3500);
    graph.chordTimer = setTimeout(() => {
      graph.chordTimer = null;
      if (graph.disposed || this.activeGraph !== graph || ctx.state !== 'running') {
        return;
      }
      graph.chordIndex = (graph.chordIndex + 1) % PAD_CHORD_VOICINGS.length;
      const chord = PAD_CHORD_VOICINGS[graph.chordIndex];
      const now = ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        graph.padOscs[i].frequency.setTargetAtTime(chord[i], now, 2.2);
      }
      graph.padDetuneOsc.frequency.setTargetAtTime(chord[2] * 2, now, 2.4);
      this.scheduleNextChordShift(ctx, graph);
    }, delayMs);
  }

  private runChimeStep(ctx: AudioContext, graph: ProceduralTitleGraph): void {
    if (graph.disposed || this.activeGraph !== graph || ctx.state !== 'running') {
      return;
    }

    // ~22% chance of leaving a quiet contemplative space between notes
    if (Math.random() >= 0.22) {
      let idx = Math.floor(Math.random() * CHIME_SCALE_HZ.length);
      if (idx === graph.lastChimeIndex) {
        idx = (idx + 2) % CHIME_SCALE_HZ.length;
      }
      graph.lastChimeIndex = idx;
      const freq = CHIME_SCALE_HZ[idx];
      const pan = (Math.random() * 2 - 1) * 0.42;
      this.triggerGlassyChime(ctx, graph.chimeBus, freq, pan, 1.0);

      // ~38% chance of a delicate answering second note (wistful FTL / Interstellar 2-note motif)
      if (Math.random() < 0.38) {
        const answerIdx = Math.min(
          CHIME_SCALE_HZ.length - 1,
          Math.max(0, idx + (Math.random() < 0.55 ? 2 : -2)),
        );
        const answerFreq = CHIME_SCALE_HZ[answerIdx];
        const answerPan = -pan * 0.7;
        const gapMs = 460 + Math.round(Math.random() * 380);
        graph.chimeSecondaryTimer = setTimeout(() => {
          graph.chimeSecondaryTimer = null;
          if (graph.disposed || this.activeGraph !== graph || ctx.state !== 'running') {
            return;
          }
          this.triggerGlassyChime(ctx, graph.chimeBus, answerFreq, answerPan, 0.72);
        }, gapMs);
      }
    }

    const nextDelayMs = 2800 + Math.round(Math.random() * 2600);
    graph.chimeTimer = setTimeout(() => {
      graph.chimeTimer = null;
      this.runChimeStep(ctx, graph);
    }, nextDelayMs);
  }

  /**
   * Synthesizes a single soft, glassy celestial chime (pure fundamental + octave shimmer + faint bell partial).
   */
  private triggerGlassyChime(
    ctx: AudioContext,
    dest: AudioNode,
    freqHz: number,
    pan: number,
    velocityScale: number,
  ): void {
    const now = ctx.currentTime;
    const duration = 2.9 + Math.random() * 1.2;

    let target: AudioNode = dest;
    let panner: StereoPannerNode | null = null;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
      panner.connect(dest);
      target = panner;
    }

    const partials: Array<{
      ratio: number;
      gain: number;
      attack: number;
      decay: number;
      detune?: number;
    }> = [
      { ratio: 1.0, gain: 0.032 * velocityScale, attack: 0.026, decay: duration },
      {
        ratio: 2.0,
        gain: 0.0085 * velocityScale,
        attack: 0.018,
        decay: duration * 0.58,
        detune: 3.5,
      },
      {
        ratio: 3.0,
        gain: 0.0026 * velocityScale,
        attack: 0.012,
        decay: duration * 0.34,
        detune: -4.0,
      },
    ];

    for (const partial of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqHz * partial.ratio, now);
      if (partial.detune) {
        osc.detune.setValueAtTime(partial.detune, now);
      }

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(
        Math.max(0.0002, partial.gain),
        now + partial.attack,
      );
      env.gain.exponentialRampToValueAtTime(0.0001, now + partial.decay);

      osc.connect(env);
      env.connect(target);
      osc.start(now);
      osc.stop(now + partial.decay + 0.04);
    }
  }

  private clearProceduralTimers(graph: ProceduralTitleGraph): void {
    if (graph.chimeTimer !== null) {
      clearTimeout(graph.chimeTimer);
      graph.chimeTimer = null;
    }
    if (graph.chimeSecondaryTimer !== null) {
      clearTimeout(graph.chimeSecondaryTimer);
      graph.chimeSecondaryTimer = null;
    }
    if (graph.chordTimer !== null) {
      clearTimeout(graph.chordTimer);
      graph.chordTimer = null;
    }
  }

  private disposeGraph(graph: ActiveTitleGraph): void {
    if (graph.disposed) return;
    graph.disposed = true;

    if (graph.kind === 'file') {
      try {
        graph.source.stop();
      } catch {
        // Ignore already stopped source
      }
      try {
        graph.source.disconnect();
      } catch {
        // Ignore already disconnected source
      }
      try {
        graph.masterGain.disconnect();
      } catch {
        // Ignore already disconnected gain
      }
      return;
    }

    this.clearProceduralTimers(graph);

    const sources: OscillatorNode[] = [
      graph.droneRootOsc,
      graph.droneFifthOsc,
      graph.droneBreathLfo,
      ...graph.padOscs,
      graph.padDetuneOsc,
      graph.padBreathLfo,
    ];
    for (const src of sources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped oscillator
      }
      try {
        src.disconnect();
      } catch {
        // Ignore already disconnected oscillator
      }
    }

    const nodes: Array<AudioNode | null> = [
      graph.masterGain,
      graph.toneFilter,
      graph.reverbSend,
      graph.reverbConvolver,
      graph.reverbFilter,
      graph.droneFifthGain,
      graph.droneFilter,
      graph.droneBreathLfoGain,
      graph.droneGain,
      graph.padFilter,
      graph.padBreathLfoGain,
      graph.padGain,
      graph.chimeBus,
      ...graph.extraNodes,
    ];
    for (const node of nodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    }
  }
}
