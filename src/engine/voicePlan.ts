// Calculates the numbers that describe one voice, before any audio node exists.
// Pure functions: the same input always gives the same plan.

import {
  ARPEGGIOS,
  type AnalogSound,
  type Controls,
  type Filter,
  type FmSound,
  type Oscillator,
  type Patch,
  type PluckSound,
  type Sound,
} from "../instruments/model.ts";
import { midiToFreq } from "../music/notes.ts";
import type { Note } from "./engine.ts";

/** Pitch at which filter cutoffs and ring times are specified (C4). */
const REFERENCE_PITCH = 60;

/** Velocity at which a sound has its designed brightness. */
const REFERENCE_VELOCITY = 0.8;

/** Octaves of brightness shift at the ends of the brightness control. */
const BRIGHTNESS_OCTAVES = 2;

/** Above 1, so that soft notes are quieter than with a linear scale. */
const VELOCITY_EXPONENT = 1.5;

/** Time constants in one decay: after `decay` seconds, less than 1% remains. */
const DECAY_TIME_CONSTANTS = 5;

const MIN_CUTOFF = 20; // Hz
const MAX_CUTOFF = 18000; // Hz

const DEFAULT_PULSE_WIDTH = 0.5;
const DEFAULT_FILTER_DECAY = 0.2; // seconds

/** Resonance of the added dark filter: practically no peak at the cutoff. */
const DARK_FILTER_Q = 0.7;

/**
 * Octaves that the added dark filter moves for each octave of shift. It starts
 * at the top of the hearing range, so a smaller move is almost not audible.
 */
const DARK_FILTER_SLOPE = 3;

const MIN_RING = 0.05; // seconds
const MAX_RING = 6; // seconds

/** One oscillator of an analog voice. */
export interface OscillatorPlan {
  wave: Oscillator["wave"];
  /** High part of the cycle, 0.05..0.95. Used by pulse waves only. */
  width: number;
  /** Hz. */
  freq: number;
  /** Linear, 0..1. */
  level: number;
}

/** Filter settings after key tracking, brightness and velocity. */
export interface FilterPlan {
  type: Filter["type"];
  /** Hz, 20..18000. */
  cutoff: number;
  q: number;
  /** Hz, 20..18000: where the filter envelope starts. */
  startCutoff: number;
  /** Seconds for the filter envelope. */
  decay: number;
}

/** One carrier with its modulator. Deviations are in Hz. */
export interface FmPairPlan {
  carrierFreq: number;
  modulatorFreq: number;
  startDeviation: number;
  endDeviation: number;
  /** Seconds from the start deviation to the end deviation. */
  decay: number;
  level: number;
}

/** What makes the raw sound of the voice. */
export type SourcePlan =
  | {
      type: "analog";
      oscillators: OscillatorPlan[];
      noise: number;
      filter: FilterPlan | null;
      pitchDrop: { cents: number; time: number } | null;
    }
  | { type: "fm"; pairs: FmPairPlan[] }
  | { type: "pluck"; ring: number; tone: number };

/** All numbers of one voice. The volume envelope comes from `envelopeAt`. */
export interface VoicePlan {
  /** Hz of the note. */
  freq: number;
  /** Linear gain from velocity and preset trim. */
  peak: number;
  vibrato: { rate: number; cents: number; delay: number } | null;
  /** Offsets in cents, played in order for `stepTime` seconds each, repeated. */
  arpeggio: { cents: number[]; stepTime: number } | null;
  source: SourcePlan;
}

/**
 * Give the envelope level of a held note.
 *
 * The attack is linear. The decay is exponential and practically complete after
 * `decay` seconds.
 *
 * @param controls - Attack and decay in seconds, sustain level 0..1.
 * @param elapsed - Seconds since the note started. Before the start the level is 0.
 * @returns The level, 0..1.
 */
export function envelopeAt(
  controls: Pick<Controls, "attack" | "decay" | "sustain">,
  elapsed: number,
): number {
  const { attack, decay, sustain } = controls;
  if (elapsed <= 0) return 0;
  if (elapsed < attack) return elapsed / attack;
  return sustain + (1 - sustain) * Math.exp((-DECAY_TIME_CONSTANTS * (elapsed - attack)) / decay);
}

/**
 * Give the Fourier series of a pulse wave with levels +1 and -1, without its
 * constant part. The high part starts at phase 0.
 *
 * @param width - High part of the cycle, between 0 and 1 (both excluded).
 * @param count - Number of harmonics, integer of at least 1.
 * @returns Cosine (`real`) and sine (`imag`) amplitudes. The index is the
 *   harmonic number; index 0 is always 0.
 * @throws RangeError if an argument is outside its range.
 */
export function pulseHarmonics(
  width: number,
  count: number,
): { real: Float32Array; imag: Float32Array } {
  // The negated form also rejects NaN, because each comparison with NaN is false.
  if (!(width > 0 && width < 1)) {
    throw new RangeError(`The width must be between 0 and 1, but it is ${width}.`);
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`The count must be an integer of at least 1, but it is ${count}.`);
  }
  const real = new Float32Array(count + 1);
  const imag = new Float32Array(count + 1);
  for (let n = 1; n <= count; n++) {
    const angle = 2 * Math.PI * n * width;
    real[n] = (2 * Math.sin(angle)) / (Math.PI * n);
    imag[n] = (2 * (1 - Math.cos(angle))) / (Math.PI * n);
  }
  return { real, imag };
}

/**
 * Calculate the numbers of one voice.
 *
 * @param patch - The sound, its trim and the control values.
 * @param note - A valid note: call `checkNote` first.
 */
export function planVoice(patch: Patch, note: Note): VoicePlan {
  const { sound, trimDb, controls } = patch;
  const { pitch, velocity } = note;
  const shift = controls.brightness * BRIGHTNESS_OCTAVES + (velocity - REFERENCE_VELOCITY);
  return {
    freq: midiToFreq(pitch),
    peak: velocity ** VELOCITY_EXPONENT * 10 ** (trimDb / 20),
    vibrato: planVibrato(controls),
    arpeggio: planArpeggio(controls),
    source: planSource(sound, pitch, shift),
  };
}

/** Plan the vibrato, or null if it has no depth. */
function planVibrato(controls: Controls): VoicePlan["vibrato"] {
  const { vibratoDepth, vibratoRate, vibratoDelay } = controls;
  if (vibratoDepth === 0) return null;
  return { rate: vibratoRate, cents: vibratoDepth * 100, delay: vibratoDelay };
}

/** Plan the arpeggio, or null if it is off. */
function planArpeggio({ arpeggio, arpeggioRate }: Controls): VoicePlan["arpeggio"] {
  if (arpeggio === "off") return null;
  return {
    cents: ARPEGGIOS[arpeggio].map((semitones) => semitones * 100),
    stepTime: 1 / arpeggioRate,
  };
}

/** Plan the raw sound. `shift` is the change of brightness in octaves. */
function planSource(sound: Sound, pitch: number, shift: number): SourcePlan {
  switch (sound.type) {
    case "analog":
      return planAnalog(sound, pitch, shift);
    case "fm":
      return planFm(sound, pitch, shift);
    case "pluck":
      return planPluck(sound, pitch, shift);
  }
}

/** Plan the oscillators, noise, filter and pitch drop of an analog sound. */
function planAnalog(sound: AnalogSound, pitch: number, shift: number): SourcePlan {
  const { oscillators, noise = 0, filter, pitchDrop } = sound;
  const divisor = levelDivisor([...oscillators.map(({ level }) => level), noise]);
  return {
    type: "analog",
    oscillators: oscillators.map((oscillator) => planOscillator(oscillator, pitch, divisor)),
    noise: noise / divisor,
    filter: filter ? planFilter(filter, pitch, shift) : planDarkFilter(shift),
    pitchDrop: pitchDrop
      ? { cents: pitchDrop.semitones * 100, time: pitchDrop.time }
      : null,
  };
}

/** Plan one oscillator. */
function planOscillator(oscillator: Oscillator, pitch: number, divisor: number): OscillatorPlan {
  const { wave, width = DEFAULT_PULSE_WIDTH, semitones = 0, cents = 0, level } = oscillator;
  return {
    wave,
    width,
    freq: midiToFreq(pitch) * 2 ** ((semitones + cents / 100) / 12),
    level: level / divisor,
  };
}

/** Plan the filter that is part of the sound. */
function planFilter(filter: Filter, pitch: number, shift: number): FilterPlan {
  const { type, keyTrack, q, envOctaves = 0, envDecay = DEFAULT_FILTER_DECAY } = filter;
  const octaves = (keyTrack * (pitch - REFERENCE_PITCH)) / 12 + shift;
  const cutoff = clampCutoff(filter.cutoff * 2 ** octaves);
  return { type, cutoff, q, startCutoff: clampCutoff(cutoff * 2 ** envOctaves), decay: envDecay };
}

/**
 * Plan a lowpass for a sound that has no filter, so that it can also become
 * darker. Null if it must not: without a filter it is already at its brightest.
 */
function planDarkFilter(shift: number): FilterPlan | null {
  if (shift >= 0) return null;
  const cutoff = MAX_CUTOFF * 2 ** (DARK_FILTER_SLOPE * shift);
  return {
    type: "lowpass",
    cutoff,
    q: DARK_FILTER_Q,
    startCutoff: cutoff,
    decay: DEFAULT_FILTER_DECAY,
  };
}

/** Plan the carriers and modulators of an FM sound. */
function planFm({ pairs }: FmSound, pitch: number, shift: number): SourcePlan {
  const freq = midiToFreq(pitch);
  const divisor = levelDivisor(pairs.map(({ level }) => level));
  return {
    type: "fm",
    pairs: pairs.map((pair) => {
      const modulatorFreq = freq * pair.modulator;
      const startDeviation = pair.index * modulatorFreq * 2 ** shift;
      return {
        carrierFreq: freq * pair.carrier,
        modulatorFreq,
        startDeviation,
        endDeviation: startDeviation * pair.indexSustain,
        decay: pair.indexDecay,
        level: pair.level / divisor,
      };
    }),
  };
}

/** Plan a plucked string. As on a real instrument, high strings ring for less time. */
function planPluck(sound: PluckSound, pitch: number, shift: number): SourcePlan {
  return {
    type: "pluck",
    ring: clamp(sound.ring * 2 ** ((REFERENCE_PITCH - pitch) / 24), MIN_RING, MAX_RING),
    tone: clamp(sound.tone + shift / 4, 0, 1),
  };
}

/** Give the divisor that keeps the sum of `levels` at 1 or less. Quiet sums stay as they are. */
function levelDivisor(levels: number[]): number {
  return Math.max(1, levels.reduce((sum, level) => sum + level, 0));
}

/** Keep a filter frequency in the audible range. */
function clampCutoff(freq: number): number {
  return clamp(freq, MIN_CUTOFF, MAX_CUTOFF);
}

/** Limit `value` to `min`..`max`. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
