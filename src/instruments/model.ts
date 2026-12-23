// Shapes and limits of instrument data. Plain data only: nothing here knows
// how a sound is made.

/** Name of an arpeggio pattern. "off" plays the note alone. */
export type ArpeggioName = "off" | "octave" | "fifth" | "major" | "minor" | "sus4";

/** What the user can change on an instrument. `CONTROL_LIMITS` gives the ranges. */
export interface Controls {
  /** Seconds. */
  attack: number;
  /** Seconds. */
  decay: number;
  /** Linear level, 0..1. */
  sustain: number;
  /** Seconds. */
  release: number;
  /** -1 is dark, 0 is as designed, 1 is bright. */
  brightness: number;
  /** Semitones, each side of the pitch. */
  vibratoDepth: number;
  /** Hz. */
  vibratoRate: number;
  /** Seconds until the vibrato has its full depth. */
  vibratoDelay: number;
  arpeggio: ArpeggioName;
  /** Steps per second. */
  arpeggioRate: number;
}

/** One wave source of an analog sound. */
export interface Oscillator {
  wave: "sine" | "triangle" | "saw" | "pulse";
  /** Pulse width, 0.05..0.95. Applies to the pulse wave only. Default 0.5. */
  width?: number;
  /** Offset from the note in semitones. Default 0. */
  semitones?: number;
  /** Fine detune in cents. Default 0. */
  cents?: number;
  /** Linear level, 0..1. */
  level: number;
}

/** Filter of an analog sound, with an optional sweep down to the cutoff. */
export interface Filter {
  type: "lowpass" | "highpass" | "bandpass";
  /** Hz, for a note at C4. */
  cutoff: number;
  /** How much the cutoff follows the note: 0 is fixed, 1 follows it fully. */
  keyTrack: number;
  /** Resonance, 0.1..20. */
  q: number;
  /** Octaves above the cutoff at which the sweep starts. Default 0. */
  envOctaves?: number;
  /** Decay time of the sweep in seconds. Default 0.2. */
  envDecay?: number;
}

/** Sound made from oscillators and noise, through an optional filter. */
export interface AnalogSound {
  type: "analog";
  /** Can be empty when `noise` is more than 0. */
  oscillators: Oscillator[];
  /** Linear level of the white noise, 0..1. Default 0. */
  noise?: number;
  filter?: Filter;
  /** Starts the pitch above the note, then lets it fall to the note. */
  pitchDrop?: {
    /** Start offset above the note, in semitones. */
    semitones: number;
    /** Full duration of the fall in seconds, linear in pitch. */
    time: number;
  };
}

/** One carrier and the modulator that changes its phase. */
export interface FmPair {
  /** Frequency ratio to the note. */
  carrier: number;
  /** Frequency ratio to the note. */
  modulator: number;
  /** Peak modulation index. */
  index: number;
  /** Decay time of the index in seconds. */
  indexDecay: number;
  /** Fraction of the index that remains after the decay, 0..1. */
  indexSustain: number;
  /** Linear level, 0..1. */
  level: number;
}

/** Sound made by frequency modulation. */
export interface FmSound {
  type: "fm";
  /** At least one pair. */
  pairs: FmPair[];
}

/** Sound of a plucked string. */
export interface PluckSound {
  type: "pluck";
  /** Seconds until the string falls to -60 dB, for a note at C4. */
  ring: number;
  /** 0 is dull, 1 is bright. */
  tone: number;
}

/** The fixed design of a sound. The field `type` tells which kind it is. */
export type Sound = AnalogSound | FmSound | PluckSound;

/** All the data that is necessary to play a note. */
export interface Patch {
  sound: Sound;
  /** Level correction in dB. */
  trimDb: number;
  controls: Controls;
}

/** A built-in sound in the catalogue, with its initial controls. */
export interface Preset {
  id: string;
  name: string;
  category: CategoryId;
  keywords: string[];
  /** MIDI number of the note that demonstrates the preset, 0..127. */
  auditionPitch: number;
  sound: Sound;
  /** Level correction in dB. */
  trimDb: number;
  controls: Controls;
}

/** The user's own version of a preset. */
export interface Instrument {
  id: string;
  /** The `id` of the preset that supplies the sound. */
  presetId: string;
  name: string;
  controls: Controls;
}

/** Identifies a group of presets. */
export type CategoryId =
  | "chiptune"
  | "keys"
  | "organ"
  | "plucked"
  | "mallets"
  | "bass"
  | "strings"
  | "winds"
  | "leads"
  | "drums";

/** A group of presets, as shown to the user. */
export interface Category {
  id: CategoryId;
  name: string;
  /** CSS colour. */
  color: string;
}

/** Why an instrument operation failed. */
export type InstrumentErrorCode = "unknown-preset" | "invalid-data";

/** Raised for an unknown preset id, or for data that is not a valid instrument. */
export class InstrumentError extends Error {
  readonly code: InstrumentErrorCode;

  /**
   * @param code - The kind of failure, for code that must react to it.
   * @param message - A sentence that a user can read.
   */
  constructor(code: InstrumentErrorCode, message: string) {
    super(message);
    this.name = "InstrumentError";
    this.code = code;
  }
}

/** The controls that are numbers. */
export type NumericControl = Exclude<keyof Controls, "arpeggio">;

/** Permitted range of each numeric control. Both ends are permitted. */
export const CONTROL_LIMITS: Record<NumericControl, { min: number; max: number }> = {
  attack: { min: 0.001, max: 4 },
  decay: { min: 0.005, max: 8 },
  sustain: { min: 0, max: 1 },
  release: { min: 0.005, max: 8 },
  brightness: { min: -1, max: 1 },
  vibratoDepth: { min: 0, max: 2 },
  vibratoRate: { min: 0.5, max: 12 },
  vibratoDelay: { min: 0, max: 3 },
  arpeggioRate: { min: 1, max: 40 },
};

/** Pitch pattern of each arpeggio: semitones above the note, repeated in order. */
export const ARPEGGIOS: Record<ArpeggioName, readonly number[]> = {
  off: [0],
  octave: [0, 12],
  fifth: [0, 7],
  major: [0, 4, 7],
  minor: [0, 3, 7],
  sus4: [0, 5, 7],
};
