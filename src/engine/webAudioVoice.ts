// Builds and controls one voice: the Web Audio nodes that play one voice plan.

import type { Controls } from "../instruments/model.ts";
import { renderPluck } from "./pluck.ts";
import { envelopeAt, pulseHarmonics } from "./voicePlan.ts";
import type { FilterPlan, FmPairPlan, OscillatorPlan, SourcePlan, VoicePlan } from "./voicePlan.ts";

/** Time constants in one decay or release, the same as in `envelopeAt`. */
const TIME_CONSTANTS = 5;

/** The voice stops this many release times after its release starts, at -70 dB. */
const RELEASE_LENGTHS = 1.6;

/** Below this sustain level a held voice becomes silent, so it ends by itself. */
const SILENT_SUSTAIN = 0.001;

/** Such a voice ends this many decay times after its attack. */
const DECAY_LENGTHS = 2;

/**
 * Wait before a voice is silenced, in seconds. The audio thread is a little
 * ahead of the clock: without the wait it can miss part of the fade and click.
 */
const SILENCE_WAIT = 0.005;

/** Length of the fade when a voice is silenced, in seconds. */
const SILENCE_FADE = 0.015;

/** Harmonics of a pulse wave. Sufficient to reach 16 kHz at the lowest pitch. */
const PULSE_HARMONICS = 2047;

const NOISE_SECONDS = 2;

/** Highpass that removes the constant offset of some FM ratios, in Hz. */
const OFFSET_FILTER_FREQ = 20;

/** Q of a filter without a peak at the cutoff. */
const FLAT_Q = Math.SQRT1_2;

/** Highest pluck frequency as a part of the sample rate; `renderPluck` needs less than 1/4. */
const MAX_PLUCK_RATIO = 0.249;

/** Web Audio names of the waves that browsers supply. */
const NATIVE_WAVES = { sine: "sine", triangle: "triangle", saw: "sawtooth" } as const;

/** The controls that set the volume envelope. */
export type EnvelopeControls = Pick<Controls, "attack" | "decay" | "sustain" | "release">;

/** Wave data that all voices of one context share, because it is slow to make. */
export class SharedWaves {
  private readonly pulses = new Map<number, PeriodicWave>();
  private noiseBuffer: AudioBuffer | null = null;

  constructor(private readonly context: BaseAudioContext) {}

  /** Give the pulse wave with this width. */
  pulse(width: number): PeriodicWave {
    let wave = this.pulses.get(width);
    if (!wave) {
      const { real, imag } = pulseHarmonics(width, PULSE_HARMONICS);
      // Normalization would make the level depend on the width.
      wave = this.context.createPeriodicWave(new Float32Array(real), new Float32Array(imag), {
        disableNormalization: true,
      });
      this.pulses.set(width, wave);
    }
    return wave;
  }

  /** Give a buffer of white noise that can loop. */
  noise(): AudioBuffer {
    if (!this.noiseBuffer) {
      const { sampleRate } = this.context;
      this.noiseBuffer = this.context.createBuffer(1, NOISE_SECONDS * sampleRate, sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    return this.noiseBuffer;
  }
}

/** What a voice needs to start. */
export interface VoiceOptions {
  context: BaseAudioContext;
  waves: SharedWaves;
  plan: VoicePlan;
  controls: EnvelopeControls;
  /** Context time in seconds, not in the past. */
  start: number;
  output: AudioNode;
  /** Called after the voice has ended and its nodes are disconnected. */
  onEnded: () => void;
}

/**
 * One sounding note. Signal path: sources, envelope, amplifier, output. The
 * amplifier is separate so that `silence` can fade without regard to the envelope.
 */
export class Voice {
  /** Context time in seconds. */
  readonly start: number;
  private readonly context: BaseAudioContext;
  private readonly waves: SharedWaves;
  private readonly controls: EnvelopeControls;
  private readonly peak: number;
  private readonly attackEnd: number;
  private readonly envelope: GainNode;
  private readonly amplifier: GainNode;
  private readonly nodes: AudioNode[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  /** Detune inputs of all sources that have a pitch. */
  private readonly detunes: AudioParam[] = [];
  private released = false;
  private silencedAt = Infinity;
  private end = Infinity;

  constructor({ context, waves, plan, controls, start, output, onEnded }: VoiceOptions) {
    this.context = context;
    this.waves = waves;
    this.start = start;
    // A copy, because the release reads it later and the caller can change its object.
    const { attack, decay, sustain, release } = controls;
    this.controls = { attack, decay, sustain, release };
    this.peak = plan.peak;
    this.attackEnd = start + attack;

    this.envelope = this.addGain(0);
    this.amplifier = this.addGain(plan.peak);
    this.envelope.connect(this.amplifier).connect(output);
    this.startEnvelope();
    this.buildSource(plan.source, plan.freq);
    this.buildPitchChanges(plan);

    // The first source is always one that is heard. A pluck can end before the others.
    this.sources[0]?.addEventListener("ended", () => {
      this.dispose();
      onEnded();
    });
  }

  /** Context time from which this voice no longer counts as a playing voice. */
  get occupiedUntil(): number {
    return Math.min(this.end, this.silencedAt);
  }

  /** Start the release at context time `when`, not before the start. Only the first call counts. */
  release(when: number): void {
    if (this.released) return;
    this.released = true;
    const time = Math.max(when, this.start);
    if (time >= this.occupiedUntil) return;

    const { gain } = this.envelope;
    const level = envelopeAt(this.controls, time - this.start);
    gain.cancelScheduledValues(time);
    if (time > this.start && time <= this.attackEnd) {
      // The cancel removed the attack ramp, so draw the part before the release again.
      gain.linearRampToValueAtTime(level, time);
    } else {
      gain.setValueAtTime(level, time);
    }
    gain.setTargetAtTime(0, time, this.controls.release / TIME_CONSTANTS);
    this.endAt(time + RELEASE_LENGTHS * this.controls.release);
  }

  /** Fade out quickly from context time `when`; silent 0.02 s later. The earliest call wins. */
  silence(when: number): void {
    if (when >= this.silencedAt) return;
    this.silencedAt = when;
    const fadeStart = when + SILENCE_WAIT;
    const { gain } = this.amplifier;
    gain.cancelScheduledValues(0);
    gain.setValueAtTime(this.peak, fadeStart);
    gain.linearRampToValueAtTime(0, fadeStart + SILENCE_FADE);
    this.endAt(fadeStart + SILENCE_FADE);
  }

  /** Stop all sources at `time`, unless they stop earlier. */
  private endAt(time: number): void {
    if (time >= this.end) return;
    this.end = time;
    for (const source of this.sources) source.stop(time);
  }

  /** Stop and disconnect everything, so that the browser can free it. */
  private dispose(): void {
    this.endAt(this.context.currentTime);
    for (const node of this.nodes) node.disconnect();
  }

  /** Schedule attack and decay, and the end of a sound that decays to silence. */
  private startEnvelope(): void {
    const { decay, sustain } = this.controls;
    const { gain } = this.envelope;
    gain.setValueAtTime(0, this.start);
    gain.linearRampToValueAtTime(1, this.attackEnd);
    gain.setTargetAtTime(sustain, this.attackEnd, decay / TIME_CONSTANTS);
    if (sustain < SILENT_SUSTAIN) this.end = this.attackEnd + DECAY_LENGTHS * decay;
  }

  /** Build the raw sound. */
  private buildSource(source: SourcePlan, freq: number): void {
    switch (source.type) {
      case "analog": {
        const input = source.filter ? this.addSweptFilter(source.filter) : this.envelope;
        for (const oscillator of source.oscillators) this.addAnalogOscillator(oscillator, input);
        if (source.noise > 0) this.addNoise(source.noise, input);
        if (source.pitchDrop) this.addPitchDrop(source.pitchDrop);
        return;
      }
      case "fm": {
        const input = this.addFilter("highpass", OFFSET_FILTER_FREQ, FLAT_Q);
        input.connect(this.envelope);
        for (const pair of source.pairs) this.addFmPair(pair, input);
        return;
      }
      case "pluck":
        this.addPluck(freq, source.ring, source.tone);
    }
  }

  /** Add one band-limited oscillator. */
  private addAnalogOscillator(plan: OscillatorPlan, output: AudioNode): void {
    const oscillator = this.addOscillator(plan.freq);
    if (plan.wave === "pulse") oscillator.setPeriodicWave(this.waves.pulse(plan.width));
    else oscillator.type = NATIVE_WAVES[plan.wave];
    oscillator.connect(this.addGain(plan.level)).connect(output);
  }

  /** Add white noise. The random position makes each note, and each layer, different. */
  private addNoise(level: number, output: AudioNode): void {
    const noise = this.addBufferSource(this.waves.noise(), true);
    noise.connect(this.addGain(level)).connect(output);
    this.startSource(noise, () => noise.start(this.start, Math.random() * NOISE_SECONDS));
  }

  /** Add a carrier whose frequency a modulator changes. */
  private addFmPair(pair: FmPairPlan, output: AudioNode): void {
    const carrier = this.addOscillator(pair.carrierFreq);
    const modulator = this.addOscillator(pair.modulatorFreq);
    const deviation = this.addGain(pair.startDeviation);
    deviation.gain.setTargetAtTime(pair.endDeviation, this.start, pair.decay / TIME_CONSTANTS);
    modulator.connect(deviation).connect(carrier.frequency);
    carrier.connect(this.addGain(pair.level)).connect(output);
  }

  /** Add a plucked string. It ends by itself when it stops ringing. */
  private addPluck(freq: number, ring: number, tone: number): void {
    const { context } = this;
    const { sampleRate } = context;
    const limitedFreq = Math.min(freq, MAX_PLUCK_RATIO * sampleRate);
    const samples = renderPluck({ freq: limitedFreq, ring, tone, sampleRate });
    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);
    this.end = Math.min(this.end, this.start + buffer.duration);

    const string = this.addBufferSource(buffer, false);
    this.detunes.push(string.detune);
    string.connect(this.envelope);
    this.startSource(string);
  }

  /** Add the filter of an analog sound in front of the envelope. */
  private addSweptFilter(plan: FilterPlan): AudioNode {
    const filter = this.addFilter(plan.type, plan.cutoff, plan.q);
    if (plan.startCutoff !== plan.cutoff) {
      // The sweep is in cents, because the ear hears frequency ratios.
      const cents = 1200 * Math.log2(plan.startCutoff / plan.cutoff);
      filter.detune.setValueAtTime(cents, this.start);
      filter.detune.setTargetAtTime(0, this.start, plan.decay / TIME_CONSTANTS);
    }
    filter.connect(this.envelope);
    return filter;
  }

  /** Add the vibrato and the arpeggio. */
  private buildPitchChanges({ vibrato, arpeggio }: VoicePlan): void {
    if (vibrato) this.addVibrato(vibrato);
    if (arpeggio) this.addArpeggio(arpeggio);
  }

  /** Add a slow sine to the pitch, which rises to its full depth. */
  private addVibrato({ rate, cents, delay }: NonNullable<VoicePlan["vibrato"]>): void {
    const depth = this.addGain(delay > 0 ? 0 : cents);
    if (delay > 0) {
      depth.gain.setValueAtTime(0, this.start);
      depth.gain.linearRampToValueAtTime(cents, this.start + delay);
    }
    const wave = this.track(this.context.createOscillator());
    wave.frequency.value = rate;
    wave.connect(depth);
    this.connectToDetunes(depth);
    this.startSource(wave);
  }

  /**
   * Add the arpeggio. A looped buffer holds one constant section for each step,
   * so the pitch jumps without a glide and no events are necessary for each step.
   */
  private addArpeggio({ cents, stepTime }: NonNullable<VoicePlan["arpeggio"]>): void {
    const { sampleRate } = this.context;
    const stepLength = Math.max(1, Math.round(stepTime * sampleRate));
    const buffer = this.context.createBuffer(1, stepLength * cents.length, sampleRate);
    const samples = buffer.getChannelData(0);
    cents.forEach((value, i) => samples.fill(value, i * stepLength, (i + 1) * stepLength));

    const steps = this.addBufferSource(buffer, true);
    this.connectToDetunes(steps);
    this.startSource(steps);
  }

  /** Start the pitch above the note and let it fall to the note. */
  private addPitchDrop({ cents, time }: { cents: number; time: number }): void {
    const drop = this.track(this.context.createConstantSource());
    drop.offset.setValueAtTime(cents, this.start);
    drop.offset.linearRampToValueAtTime(0, this.start + time);
    this.connectToDetunes(drop);
    this.startSource(drop);
  }

  /** Add a pitch change, in cents, to all sources that have a pitch. Call it after they exist. */
  private connectToDetunes(change: AudioNode): void {
    for (const detune of this.detunes) change.connect(detune);
  }

  /** Add an audible oscillator, which follows the pitch changes, and start it. */
  private addOscillator(freq: number): OscillatorNode {
    const oscillator = this.track(this.context.createOscillator());
    oscillator.frequency.value = freq;
    this.detunes.push(oscillator.detune);
    this.startSource(oscillator);
    return oscillator;
  }

  /** Add a source that plays `buffer`. */
  private addBufferSource(buffer: AudioBuffer, loop: boolean): AudioBufferSourceNode {
    const source = this.track(this.context.createBufferSource());
    source.buffer = buffer;
    source.loop = loop;
    return source;
  }

  /** Add a filter. `q` is a linear resonance for all types. */
  private addFilter(type: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
    const filter = this.track(this.context.createBiquadFilter());
    filter.type = type;
    filter.frequency.value = freq;
    // Web Audio reads Q in dB for these two types, but as a linear value for a bandpass.
    filter.Q.value = type === "bandpass" ? q : 20 * Math.log10(q);
    return filter;
  }

  /** Add a gain node. */
  private addGain(level: number): GainNode {
    const node = this.track(this.context.createGain());
    node.gain.value = level;
    return node;
  }

  /** Start a source with the voice, and stop it with the voice if the end is known. */
  private startSource(
    source: AudioScheduledSourceNode,
    begin: () => void = () => source.start(this.start),
  ): void {
    begin();
    if (this.end < Infinity) source.stop(this.end);
    this.sources.push(source);
  }

  /** Remember a node, so that `dispose` can disconnect it. */
  private track<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
