// Presets of plucked and bowed strings, pads, and wind instruments.

import { definePresets, detunedSaws, lowpass, sines } from "./design.ts";

/** The string model gives the decay, so the sustain stays at 1 for most of these. */
export const PLUCKED = definePresets("plucked", [
  {
    id: "nylon-guitar",
    name: "Nylon Guitar",
    keywords: ["guitar", "classical", "spanish", "acoustic", "soft"],
    auditionPitch: 55,
    trimDb: 2.5,
    sound: { type: "pluck", ring: 2.2, tone: 0.15 },
    controls: { attack: 0.003, release: 0.2 },
  },
  {
    id: "steel-guitar",
    name: "Steel Guitar",
    keywords: ["guitar", "folk", "acoustic", "country", "bright"],
    auditionPitch: 55,
    trimDb: 2,
    sound: { type: "pluck", ring: 4, tone: 0.4 },
    controls: { attack: 0.001, release: 0.2 },
  },
  {
    id: "harp",
    name: "Harp",
    keywords: ["orchestra", "angelic", "classical", "glissando"],
    auditionPitch: 67,
    trimDb: 3,
    sound: { type: "pluck", ring: 5, tone: 0.1 },
    // A harp has no dampers: the strings ring after the finger leaves.
    controls: { attack: 0.004, release: 1.5 },
  },
  {
    id: "koto",
    name: "Koto",
    keywords: ["japan", "asian", "zither", "traditional"],
    auditionPitch: 64,
    trimDb: 4,
    sound: { type: "pluck", ring: 2.4, tone: 0.5 },
    controls: {
      attack: 0.001, decay: 0.5, sustain: 0.6, release: 0.3,
      vibratoDepth: 0.2, vibratoRate: 5.2, vibratoDelay: 0.6,
    },
  },
  {
    id: "banjo",
    name: "Banjo",
    keywords: ["bluegrass", "country", "folk", "twang"],
    auditionPitch: 62,
    trimDb: 4,
    sound: { type: "pluck", ring: 0.8, tone: 0.6 },
    controls: { attack: 0.001, release: 0.1 },
  },
]);

export const STRINGS = definePresets("strings", [
  {
    id: "string-section",
    name: "String Section",
    keywords: ["violin", "orchestra", "ensemble", "cello", "bowed"],
    auditionPitch: 64,
    trimDb: 5,
    sound: {
      type: "analog",
      oscillators: detunedSaws(0.42, 0.19, -11, 6, 14),
      filter: lowpass(2800, 0.4, { envOctaves: -0.8, envDecay: 0.4 }),
    },
    controls: {
      attack: 0.12, decay: 0.6, sustain: 0.85, release: 0.3,
      vibratoDepth: 0.12, vibratoRate: 5.3, vibratoDelay: 0.6,
    },
  },
  {
    id: "slow-strings",
    name: "Slow Strings",
    keywords: ["orchestra", "ensemble", "cinematic", "legato", "pad"],
    auditionPitch: 60,
    trimDb: 5.5,
    sound: {
      type: "analog",
      oscillators: [
        ...detunedSaws(0.38, 0.17, -15, -6, 11),
        { wave: "saw", semitones: -12, cents: 2, level: 0.12 },
      ],
      filter: lowpass(1500, 0.4, { envOctaves: -1, envDecay: 1.5 }),
    },
    controls: {
      attack: 0.5, release: 1.2,
      vibratoDepth: 0.1, vibratoRate: 4.8, vibratoDelay: 1.2,
    },
  },
  {
    id: "warm-pad",
    name: "Warm Pad",
    keywords: ["synth", "analog", "ambient", "soft", "background"],
    auditionPitch: 60,
    trimDb: 7,
    sound: {
      type: "analog",
      oscillators: [
        ...detunedSaws(0.36, 0.14, -9, 7),
        { wave: "triangle", semitones: -12, cents: 3, level: 0.25 },
      ],
      filter: lowpass(650, 0.5, { envOctaves: 1, envDecay: 4 }),
    },
    controls: { attack: 0.4, release: 1.5 },
  },
  {
    id: "glass-pad",
    name: "Glass Pad",
    keywords: ["synth", "ambient", "crystal", "bell", "shimmer"],
    auditionPitch: 67,
    trimDb: 0,
    sound: {
      type: "fm",
      pairs: [
        { carrier: 1, modulator: 4, index: 0.5, indexDecay: 3, indexSustain: 0.35, level: 0.62 },
        { carrier: 1.004, modulator: 1.004, index: 0.4, indexDecay: 3, indexSustain: 0.6, level: 0.24 },
        { carrier: 3.008, modulator: 2, index: 0.3, indexDecay: 2, indexSustain: 0.3, level: 0.12 },
      ],
    },
    controls: { attack: 0.3, decay: 2, sustain: 0.8, release: 2 },
  },
  {
    id: "choir-pad",
    name: "Choir Pad",
    keywords: ["voice", "vocal", "aah", "ambient", "human"],
    auditionPitch: 62,
    trimDb: 9.5,
    sound: {
      type: "analog",
      oscillators: detunedSaws(0.45, 0.2, -10, 12),
      noise: 0.04,
      // The band imitates the main resonance of an open vowel, so it moves little with the note.
      filter: { type: "bandpass", cutoff: 720, keyTrack: 0.25, q: 1.3 },
    },
    controls: {
      attack: 0.25, release: 0.7,
      vibratoDepth: 0.18, vibratoRate: 5, vibratoDelay: 0.6,
    },
  },
]);

export const WINDS = definePresets("winds", [
  {
    id: "flute",
    name: "Flute",
    keywords: ["woodwind", "orchestra", "breath", "airy", "soft"],
    auditionPitch: 76,
    trimDb: -0.5,
    sound: {
      type: "analog",
      oscillators: sines([0, 0.8], [12, 0.13], [19, 0.05]),
      noise: 0.13,
      // The filter starts high: a little more breath at the start of the note.
      filter: lowpass(1500, 0.6, { envOctaves: 1, envDecay: 0.12 }),
    },
    controls: {
      attack: 0.06, decay: 0.3, sustain: 0.9, release: 0.12,
      vibratoDepth: 0.15, vibratoRate: 5, vibratoDelay: 0.7,
    },
  },
  {
    id: "clarinet",
    name: "Clarinet",
    keywords: ["woodwind", "orchestra", "reed", "hollow", "jazz"],
    auditionPitch: 62,
    trimDb: -5.5,
    sound: {
      type: "analog",
      oscillators: [
        // A square wave has only odd harmonics, as this instrument in its low register.
        { wave: "pulse", width: 0.5, level: 0.9 },
        { wave: "sine", semitones: 12, level: 0.03 },
      ],
      noise: 0.01,
      filter: lowpass(1300, 0.4, { envOctaves: -1, envDecay: 0.12 }),
    },
    controls: { attack: 0.04, release: 0.09, vibratoDepth: 0.05, vibratoDelay: 0.8 },
  },
  {
    id: "brass-section",
    name: "Brass Section",
    keywords: ["trumpet", "trombone", "fanfare", "orchestra", "horns"],
    auditionPitch: 60,
    trimDb: 2,
    sound: {
      type: "analog",
      oscillators: detunedSaws(0.6, 0.2, -7, 9),
      // Real brass gets brighter as the player blows harder, so the filter opens.
      filter: lowpass(2000, 0.5, { q: 0.9, envOctaves: -2, envDecay: 0.25 }),
    },
    controls: {
      attack: 0.04, decay: 0.5, sustain: 0.85, release: 0.12,
      vibratoDepth: 0.1, vibratoRate: 5, vibratoDelay: 0.8,
    },
  },
  {
    id: "soft-horn",
    name: "Soft Horn",
    keywords: ["french horn", "brass", "orchestra", "mellow", "noble"],
    auditionPitch: 55,
    trimDb: 0.5,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "saw", level: 0.8 },
        { wave: "triangle", cents: 6, level: 0.2 },
      ],
      filter: lowpass(850, 0.6, { envOctaves: -1.2, envDecay: 0.3 }),
    },
    controls: {
      attack: 0.08, release: 0.2,
      vibratoDepth: 0.06, vibratoRate: 4.8, vibratoDelay: 0.8,
    },
  },
]);
