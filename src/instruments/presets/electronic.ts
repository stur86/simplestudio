// Presets that do not copy an acoustic instrument: chiptune, bass and leads.

import { definePresets, detunedSaws, lowpass, sines } from "./design.ts";

/** Plain waves, as in old game consoles, with a gentle lowpass against harshness. */
export const CHIPTUNE = definePresets("chiptune", [
  {
    id: "8-bit-square",
    name: "8-bit Square",
    keywords: ["game", "retro", "nes", "square", "hollow"],
    auditionPitch: 72,
    trimDb: -6,
    sound: {
      type: "analog",
      oscillators: [{ wave: "pulse", width: 0.5, level: 1 }],
      filter: lowpass(6500, 0.3),
    },
    controls: { decay: 0.3, sustain: 0.7, release: 0.06, vibratoDepth: 0.12, vibratoRate: 5.5 },
  },
  {
    id: "8-bit-pulse",
    name: "8-bit Pulse",
    keywords: ["game", "retro", "nes", "pulse", "melody"],
    auditionPitch: 72,
    trimDb: -4.5,
    sound: {
      type: "analog",
      oscillators: [{ wave: "pulse", width: 0.25, level: 1 }],
      filter: lowpass(6500, 0.3),
    },
    controls: { decay: 0.45, sustain: 0.5, release: 0.08, vibratoDepth: 0.15, vibratoRate: 5.5 },
  },
  {
    id: "thin-pulse",
    name: "Thin Pulse",
    keywords: ["game", "retro", "nes", "nasal", "reedy"],
    auditionPitch: 72,
    trimDb: -2,
    sound: {
      type: "analog",
      oscillators: [{ wave: "pulse", width: 0.125, level: 1 }],
      filter: lowpass(6000, 0.3),
    },
    controls: { decay: 0.2, sustain: 0.6, release: 0.05, vibratoDepth: 0.1, vibratoRate: 5.5 },
  },
  {
    id: "8-bit-triangle",
    name: "8-bit Triangle",
    keywords: ["game", "retro", "nes", "soft", "bass"],
    auditionPitch: 60,
    trimDb: -2,
    sound: { type: "analog", oscillators: [{ wave: "triangle", level: 1 }] },
    controls: { release: 0.04 },
  },
  {
    id: "8-bit-saw",
    name: "8-bit Saw",
    keywords: ["game", "retro", "famicom", "buzzy", "sawtooth"],
    auditionPitch: 67,
    trimDb: 0,
    sound: {
      type: "analog",
      oscillators: [{ wave: "saw", level: 1 }],
      filter: lowpass(6000, 0.3),
    },
    controls: { decay: 0.4, sustain: 0.75, release: 0.06, vibratoDepth: 0.12, vibratoRate: 5.5 },
  },
  {
    id: "chip-pluck",
    name: "Chip Pluck",
    keywords: ["game", "retro", "short", "arpeggio", "blip"],
    auditionPitch: 76,
    trimDb: -2.5,
    sound: {
      type: "analog",
      oscillators: [{ wave: "pulse", width: 0.25, level: 1 }],
      filter: lowpass(2200, 0.5, { envOctaves: 1.5, envDecay: 0.2 }),
    },
    controls: { attack: 0.002, decay: 0.45, sustain: 0, release: 0.15, arpeggioRate: 15 },
  },
]);

export const BASS = definePresets("bass", [
  {
    id: "round-bass",
    name: "Round Bass",
    keywords: ["warm", "finger", "mellow", "electric"],
    auditionPitch: 40,
    trimDb: 1.5,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "triangle", level: 0.7 },
        { wave: "saw", level: 0.3 },
      ],
      filter: lowpass(1000, 0.5, { envOctaves: 1.3, envDecay: 0.3 }),
    },
    controls: { attack: 0.006, decay: 1.6, sustain: 0.45, release: 0.12 },
  },
  {
    id: "sub-bass",
    name: "Sub Bass",
    keywords: ["deep", "low", "808", "sine"],
    auditionPitch: 36,
    trimDb: 0.5,
    sound: {
      type: "analog",
      // The weak harmonics keep the note audible on small speakers.
      oscillators: sines([0, 1], [12, 0.14], [19, 0.05]),
    },
    controls: { attack: 0.01, decay: 0.8, sustain: 0.85, release: 0.12 },
  },
  {
    id: "synth-bass",
    name: "Synth Bass",
    keywords: ["analog", "funk", "resonant", "electro"],
    auditionPitch: 36,
    trimDb: 1.5,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "saw", level: 0.8 },
        { wave: "pulse", width: 0.4, cents: 9, level: 0.2 },
      ],
      filter: lowpass(900, 0.4, { q: 2, envOctaves: 2.2, envDecay: 0.4 }),
    },
    controls: { decay: 0.6, sustain: 0.6, release: 0.08 },
  },
  {
    id: "plucked-bass",
    name: "Plucked Bass",
    keywords: ["string", "upright", "acoustic", "electric", "guitar"],
    auditionPitch: 40,
    trimDb: 3,
    sound: { type: "pluck", ring: 1.8, tone: 0.2 },
    controls: { attack: 0.003, release: 0.15 },
  },
  {
    id: "fm-bass",
    name: "FM Bass",
    keywords: ["digital", "80s", "punchy", "slap"],
    auditionPitch: 40,
    trimDb: 3,
    sound: {
      type: "fm",
      pairs: [
        { carrier: 1, modulator: 1, index: 2.4, indexDecay: 0.7, indexSustain: 0.4, level: 0.7 },
        { carrier: 1, modulator: 3, index: 1.4, indexDecay: 0.3, indexSustain: 0.1, level: 0.3 },
      ],
    },
    controls: { attack: 0.003, decay: 1.4, sustain: 0.35, release: 0.1 },
  },
]);

export const LEADS = definePresets("leads", [
  {
    id: "saw-lead",
    name: "Saw Lead",
    keywords: ["synth", "solo", "analog", "sawtooth"],
    auditionPitch: 69,
    trimDb: 1.5,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "saw", level: 0.7 },
        { wave: "saw", semitones: -12, cents: 4, level: 0.3 },
      ],
      filter: lowpass(2600, 0.5, { q: 1.3, envOctaves: 0.8, envDecay: 0.3 }),
    },
    controls: {
      decay: 0.4, sustain: 0.8, release: 0.12,
      vibratoDepth: 0.2, vibratoRate: 5.5, vibratoDelay: 0.5,
    },
  },
  {
    id: "soft-lead",
    name: "Soft Lead",
    keywords: ["synth", "solo", "mellow", "whistle", "gentle"],
    auditionPitch: 72,
    trimDb: -2,
    sound: {
      type: "analog",
      oscillators: [
        { wave: "triangle", level: 0.85 },
        { wave: "pulse", width: 0.5, cents: 5, level: 0.15 },
      ],
      filter: lowpass(1500, 0.6),
    },
    controls: {
      attack: 0.03, decay: 0.5, sustain: 0.85, release: 0.2,
      vibratoDepth: 0.2, vibratoDelay: 0.6,
    },
  },
  {
    id: "detuned-lead",
    name: "Detuned Lead",
    keywords: ["synth", "supersaw", "wide", "trance", "chorus"],
    auditionPitch: 69,
    trimDb: 4.5,
    sound: {
      type: "analog",
      oscillators: detunedSaws(0.38, 0.155, -17, -8, 7, 19),
      filter: lowpass(3000, 0.5, { envOctaves: 0.6, envDecay: 0.4 }),
    },
    controls: { attack: 0.01, decay: 0.5, sustain: 0.85, release: 0.25 },
  },
]);
