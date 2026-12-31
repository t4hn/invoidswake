export interface SoundscapeGraphNodes {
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

export interface SfxBusNodes {
  dry: GainNode;
  space: GainNode;
  heavy: GainNode;
  master: GainNode;
  reverbSend: GainNode | null;
  reverbConvolver: ConvolverNode | null;
  reverbFilter: BiquadFilterNode | null;
  limiter: DynamicsCompressorNode | null;
  saturator: WaveShaperNode | null;
}

export interface MiningBeamNodes {
  oscBase: OscillatorNode;
  oscHarmonic: OscillatorNode;
  flutterLfo: OscillatorNode;
  flutterLfoGain: GainNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  crackleSource: AudioBufferSourceNode;
  crackleFilter: BiquadFilterNode;
  crackleGain: GainNode;
}

export function createSeamlessPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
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

export function createWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate =
    Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0
      ? ctx.sampleRate
      : 44100;
  const length = Math.max(4096, Math.round(sampleRate * 2));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let seed = ch === 0 ? 0x13579bdf : 0x2468ace0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      out[i] = (seed / 0x100000000) * 2 - 1;
    }
  }
  return buffer;
}

export function createSpaceReverbImpulseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate =
    Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0
      ? ctx.sampleRate
      : 44100;
  const durationSec = 1.25;
  const length = Math.max(2048, Math.round(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  // Subtle metallic/cockpit early reflection taps (in seconds)
  const earlyTaps = [
    { time: 0.017, amp: 0.34 },
    { time: 0.031, amp: 0.24 },
    { time: 0.053, amp: 0.16 },
    { time: 0.079, amp: 0.11 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let seed = ch === 0 ? 0x9e3779b9 : 0x7f4a7c15;
    let lp = 0;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0x100000000) * 2 - 1;

      // Progressive high-frequency damping so tail feels dark & cavernous
      const damp = 0.26 - t * 0.16;
      lp += damp * (white - lp);

      // Smooth exponential decay with gentle fade-in
      const attack = Math.min(1, i / Math.max(1, sampleRate * 0.012));
      const decay = Math.pow(1 - t, 2.8);
      out[i] = lp * attack * decay * 0.65;
    }

    for (const tap of earlyTaps) {
      const idx = Math.round((tap.time + ch * 0.004) * sampleRate);
      if (idx >= 0 && idx < length) {
        out[idx] += (ch === 0 ? 1 : -0.92) * tap.amp * 0.35;
      }
    }
  }
  return buffer;
}

export function createSoftClipCurve(drive = 2.2): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}
