// Drum presets. The audition pitches are the General MIDI drum notes. The
// release is as long as the decay, so a short note also gives the full hit.

import { definePresets, lowpass, sines } from "./design.ts";

/** Uneven partials for the metal sound of hats and cymbals. */
const METAL = sines([72, 0.06], [75.4, 0.06], [78.7, 0.05], [82.3, 0.05]);

export const DRUMS = definePresets("drums", [
  {
    id: "kick",
    name: "Kick",
    keywords: ["drum", "bass drum", "percussion", "beat", "808"],
    auditionPitch: 36,
    trimDb: 4,
    sound: {
      type: "analog",
      oscillators: sines([-2, 1]),
      noise: 0.06,
      // The sweep leaves the noise only at the start, as the click of the beater.
      filter: lowpass(300, 0.2, { envOctaves: 3.5, envDecay: 0.05 }),
      pitchDrop: { semitones: 26, time: 0.06 },
    },
    controls: { attack: 0.001, decay: 0.45, sustain: 0, release: 0.45 },
  },
  {
    id: "snare",
    name: "Snare",
    keywords: ["drum", "percussion", "beat", "backbeat"],
    auditionPitch: 38,
    trimDb: 9.5,
    sound: {
      type: "analog",
      // The two modes of the drum head, near 185 and 330 Hz.
      oscillators: sines([16, 0.35], [26, 0.15]),
      noise: 0.5,
      filter: lowpass(4500, 0.1, { envOctaves: 1, envDecay: 0.12 }),
      pitchDrop: { semitones: 5, time: 0.03 },
    },
    controls: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.28 },
  },
  {
    id: "closed-hat",
    name: "Closed Hat",
    keywords: ["drum", "hi-hat", "cymbal", "percussion", "beat"],
    auditionPitch: 42,
    trimDb: 7,
    sound: {
      type: "analog",
      oscillators: METAL,
      noise: 0.6,
      filter: { type: "highpass", cutoff: 6500, keyTrack: 0.1, q: 0.7 },
    },
    controls: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.09 },
  },
  {
    id: "open-hat",
    name: "Open Hat",
    keywords: ["drum", "hi-hat", "cymbal", "percussion", "beat"],
    auditionPitch: 46,
    trimDb: -0.5,
    sound: {
      type: "analog",
      oscillators: METAL,
      noise: 0.6,
      filter: { type: "highpass", cutoff: 5500, keyTrack: 0.1, q: 0.7 },
    },
    controls: { attack: 0.001, decay: 0.55, sustain: 0, release: 0.3 },
  },
  {
    id: "tom",
    name: "Tom",
    keywords: ["drum", "percussion", "fill", "beat"],
    auditionPitch: 45,
    trimDb: 3.5,
    sound: {
      type: "analog",
      // A drum head is not harmonic: its second mode is near 1.6 times the first.
      oscillators: sines([0, 0.8], [8, 0.15]),
      noise: 0.08,
      filter: lowpass(450, 0.3, { envOctaves: 2.5, envDecay: 0.1 }),
      pitchDrop: { semitones: 7, time: 0.12 },
    },
    controls: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.6 },
  },
  {
    id: "cymbal",
    name: "Cymbal",
    keywords: ["drum", "crash", "ride", "percussion", "splash"],
    auditionPitch: 49,
    trimDb: 0,
    sound: {
      type: "analog",
      oscillators: METAL,
      noise: 0.6,
      // A wide band is softer than the highpass of the hats, and gets darker as it rings.
      filter: { type: "bandpass", cutoff: 5500, keyTrack: 0.1, q: 0.6, envOctaves: 0.8, envDecay: 1.5 },
    },
    controls: { attack: 0.002, decay: 2.2, sustain: 0, release: 2.2 },
  },
]);
