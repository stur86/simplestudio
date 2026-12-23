// Presets of keyboard instruments, organs, mallets and bells.

import { definePresets, lowpass, sines } from "./design.ts";

export const KEYS = definePresets("keys", [
  {
    id: "electric-piano",
    name: "Electric Piano",
    keywords: ["piano", "rhodes", "ep", "warm", "jazz"],
    auditionPitch: 60,
    trimDb: -1.5,
    sound: {
      type: "fm",
      pairs: [
        { carrier: 1, modulator: 1, index: 1.1, indexDecay: 1.6, indexSustain: 0.25, level: 0.82 },
        // The short metal sound of the tine.
        { carrier: 1, modulator: 14, index: 0.4, indexDecay: 0.35, indexSustain: 0, level: 0.18 },
      ],
    },
    controls: { attack: 0.003, decay: 6, sustain: 0, release: 0.35 },
  },
  {
    id: "bright-electric-piano",
    name: "Bright Electric Piano",
    keywords: ["piano", "dx7", "ep", "80s", "ballad", "digital"],
    auditionPitch: 60,
    trimDb: -1,
    sound: {
      type: "fm",
      pairs: [
        { carrier: 1, modulator: 1, index: 1.5, indexDecay: 2, indexSustain: 0.3, level: 0.45 },
        { carrier: 1.003, modulator: 1.003, index: 0.8, indexDecay: 2, indexSustain: 0.4, level: 0.3 },
        { carrier: 1, modulator: 14, index: 0.9, indexDecay: 0.9, indexSustain: 0.05, level: 0.25 },
      ],
    },
    controls: { attack: 0.002, decay: 5.5, sustain: 0, release: 0.4 },
  },
  {
    id: "soft-keys",
    name: "Soft Keys",
    keywords: ["piano", "mellow", "gentle", "lofi", "felt"],
    auditionPitch: 60,
    trimDb: -0.5,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "triangle", cents: -3, level: 0.5 },
        { wave: "triangle", cents: 4, level: 0.3 },
        { wave: "saw", level: 0.2 },
      ],
      filter: lowpass(550, 0.6, { envOctaves: 1.8, envDecay: 0.5 }),
    },
    controls: { attack: 0.008, decay: 4.5, sustain: 0, release: 0.35 },
  },
  {
    id: "clavinet",
    name: "Clavinet",
    keywords: ["funk", "clav", "percussive", "electric"],
    auditionPitch: 55,
    trimDb: -3.5,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "pulse", width: 0.18, level: 0.8 },
        { wave: "pulse", width: 0.35, cents: 3, level: 0.2 },
      ],
      filter: lowpass(1500, 0.4, { q: 1.8, envOctaves: 1.3, envDecay: 0.3 }),
    },
    controls: { attack: 0.002, decay: 1.6, sustain: 0, release: 0.06 },
  },
  {
    id: "harpsichord",
    name: "Harpsichord",
    keywords: ["baroque", "cembalo", "classical", "plucked"],
    auditionPitch: 64,
    trimDb: -0.5,
    sound: {
      type: "analog",
      // Two sets of strings, one an octave higher.
      oscillators: [
        { wave: "pulse", width: 0.1, level: 0.6 },
        { wave: "pulse", width: 0.14, semitones: 12, cents: 2, level: 0.3 },
      ],
      filter: lowpass(2000, 0.4, { envOctaves: 1.6, envDecay: 0.7 }),
    },
    controls: { attack: 0.001, decay: 2.6, sustain: 0, release: 0.12 },
  },
  {
    id: "toy-piano",
    name: "Toy Piano",
    keywords: ["piano", "child", "tiny", "metal", "playful"],
    auditionPitch: 76,
    trimDb: 2,
    sound: {
      type: "analog",
      // Metal rods fixed at one end: the second partial is near 6.3 times the note.
      oscillators: sines([0, 0.6], [12.2, 0.22], [31.8, 0.2]),
      noise: 0.03,
      filter: lowpass(900, 0.5, { envOctaves: 2.5, envDecay: 0.3 }),
    },
    controls: { attack: 0.001, decay: 1.1, sustain: 0, release: 0.3 },
  },
]);

export const ORGAN = definePresets("organ", [
  {
    id: "drawbar-organ",
    name: "Drawbar Organ",
    keywords: ["hammond", "jazz", "gospel", "rock", "electric"],
    auditionPitch: 60,
    trimDb: 4,
    sound: {
      type: "analog",
      // One sine for each drawbar.
      oscillators: sines(
        [-12, 0.5], [7, 0.35], [0, 0.8], [12, 0.45], [19, 0.25],
        [24, 0.2], [28, 0.07], [31, 0.07], [36, 0.1],
      ),
    },
    controls: { release: 0.05, vibratoDepth: 0.1, vibratoRate: 6, vibratoDelay: 0 },
  },
  {
    id: "church-organ",
    name: "Church Organ",
    keywords: ["pipe", "cathedral", "classical", "solemn"],
    auditionPitch: 60,
    trimDb: 5,
    sound: {
      type: "analog",
      // Ranks of pipes at different octaves, each a little out of tune.
      oscillators: [
        { wave: "triangle", semitones: -12, cents: -2, level: 0.3 },
        { wave: "triangle", level: 0.5 },
        { wave: "saw", cents: 4, level: 0.2 },
        { wave: "triangle", semitones: 12, cents: -3, level: 0.4 },
        { wave: "triangle", semitones: 19, cents: 2, level: 0.12 },
        { wave: "triangle", semitones: 24, cents: 3, level: 0.25 },
        { wave: "sine", semitones: 36, cents: -2, level: 0.1 },
      ],
      noise: 0.01,
      filter: lowpass(3500, 0.3),
    },
    controls: { attack: 0.06, release: 0.5 },
  },
  {
    id: "reed-organ",
    name: "Reed Organ",
    keywords: ["harmonium", "accordion", "folk", "pump"],
    auditionPitch: 60,
    trimDb: -2,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "pulse", width: 0.3, cents: -2, level: 0.6 },
        { wave: "pulse", width: 0.22, cents: 7, level: 0.22 },
        { wave: "saw", semitones: 12, cents: 1, level: 0.15 },
      ],
      filter: lowpass(1800, 0.4),
    },
    controls: { attack: 0.06, release: 0.12 },
  },
]);

/** Sine partials at the ratios of real bars and tubes; the filter makes the high ones decay first. */
export const MALLETS = definePresets("mallets", [
  {
    id: "music-box",
    name: "Music Box",
    keywords: ["lullaby", "bell", "delicate", "toy", "tine"],
    auditionPitch: 84,
    trimDb: -1,
    sound: {
      type: "analog",
      oscillators: sines([0, 0.75], [12, 0.12], [31.8, 0.12]),
      filter: lowpass(1300, 0.5, { envOctaves: 2, envDecay: 0.35 }),
    },
    controls: { attack: 0.001, decay: 2.2, sustain: 0, release: 1.4 },
  },
  {
    id: "vibraphone",
    name: "Vibraphone",
    keywords: ["vibes", "jazz", "metal", "bell", "mellow"],
    auditionPitch: 65,
    trimDb: -0.5,
    sound: {
      type: "analog",
      // The weak detuned sine beats with the first: the tremolo of the motor.
      oscillators: sines([0, 0.72], [0.18, 0.1], [24, 0.2], [39.9, 0.05]),
      filter: lowpass(900, 0.6, { envOctaves: 2, envDecay: 0.6 }),
    },
    controls: { attack: 0.003, decay: 5.5, sustain: 0, release: 0.8 },
  },
  {
    id: "marimba",
    name: "Marimba",
    keywords: ["wood", "percussion", "xylophone", "african", "warm"],
    auditionPitch: 60,
    trimDb: 2,
    sound: {
      type: "analog",
      oscillators: sines([0, 0.7], [24, 0.25], [39, 0.08]),
      noise: 0.04,
      filter: lowpass(420, 0.6, { envOctaves: 2.6, envDecay: 0.18 }),
    },
    controls: { attack: 0.002, decay: 1, sustain: 0, release: 0.5 },
  },
  {
    id: "glockenspiel",
    name: "Glockenspiel",
    keywords: ["bell", "bright", "orchestra", "sparkle", "metal"],
    auditionPitch: 84,
    trimDb: -1,
    sound: {
      type: "analog",
      // Ratios 1 : 2.76 : 5.4 of a free metal bar.
      oscillators: sines([0, 0.65], [17.6, 0.22], [29.2, 0.13]),
      filter: lowpass(1700, 0.5, { envOctaves: 2, envDecay: 0.9 }),
    },
    controls: { attack: 0.001, decay: 3.5, sustain: 0, release: 2 },
  },
  {
    id: "tubular-bells",
    name: "Tubular Bells",
    keywords: ["chime", "church", "orchestra", "metal", "bell"],
    auditionPitch: 60,
    trimDb: 3.5,
    sound: {
      type: "analog",
      // The ear hears the note from the modes near 2 : 3 : 4.2 : 5.4 : 6.8.
      oscillators: sines(
        [0, 0.25], [12, 0.3], [12.06, 0.1], [19.2, 0.22], [24.8, 0.16], [29.3, 0.1], [33.2, 0.07], [36.6, 0.05],
      ),
      filter: lowpass(1000, 0.4, { envOctaves: 2, envDecay: 2.5 }),
    },
    controls: { attack: 0.002, decay: 6.5, sustain: 0, release: 4 },
  },
]);
