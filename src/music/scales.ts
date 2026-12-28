// The scales that a track can show on its roll.

import { NOTE_NAMES } from "./notes.ts";

/** One kind of scale. */
export interface ScaleType {
  readonly id: string;
  readonly name: string;
  /** Semitones above the root, from 0 up; all below 12. */
  readonly steps: readonly number[];
}

/** A scale on a root. */
export interface KeyScale {
  /** Semitones above C, 0..11. */
  readonly root: number;
  /** The id of a `ScaleType`. */
  readonly type: string;
}

/** A group of scales in a list. */
export interface ScaleGroup {
  readonly name: string;
  readonly scales: readonly ScaleType[];
}

/** All scales, in the order of the list on the screen. */
export const SCALE_GROUPS: readonly ScaleGroup[] = [
  {
    name: "Common",
    scales: [
      { id: "major", name: "Major", steps: [0, 2, 4, 5, 7, 9, 11] },
      { id: "minor", name: "Minor", steps: [0, 2, 3, 5, 7, 8, 10] },
      { id: "harmonic-minor", name: "Harmonic minor", steps: [0, 2, 3, 5, 7, 8, 11] },
      { id: "melodic-minor", name: "Melodic minor", steps: [0, 2, 3, 5, 7, 9, 11] },
      { id: "blues", name: "Blues", steps: [0, 3, 5, 6, 7, 10] },
    ],
  },
  {
    name: "Pentatonic",
    scales: [
      { id: "major-pentatonic", name: "Major pentatonic", steps: [0, 2, 4, 7, 9] },
      { id: "minor-pentatonic", name: "Minor pentatonic", steps: [0, 3, 5, 7, 10] },
      { id: "egyptian", name: "Egyptian (suspended)", steps: [0, 2, 5, 7, 10] },
      { id: "man-gong", name: "Man Gong (blues minor)", steps: [0, 3, 5, 8, 10] },
      { id: "ritusen", name: "Ritusen (blues major)", steps: [0, 2, 5, 7, 9] },
      { id: "hirajoshi", name: "Hirajoshi", steps: [0, 2, 3, 7, 8] },
      { id: "in", name: "In (Miyako-bushi)", steps: [0, 1, 5, 7, 8] },
      { id: "insen", name: "Insen", steps: [0, 1, 5, 7, 10] },
      { id: "iwato", name: "Iwato", steps: [0, 1, 5, 6, 10] },
    ],
  },
  {
    name: "Modes",
    scales: [
      { id: "dorian", name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
      { id: "phrygian", name: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10] },
      { id: "lydian", name: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
      { id: "mixolydian", name: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] },
      { id: "locrian", name: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10] },
    ],
  },
];

/** Find a kind of scale by its id. */
export function findScaleType(id: unknown): ScaleType | undefined {
  return SCALE_GROUPS.flatMap(({ scales }) => scales).find((scale) => scale.id === id);
}

/** Give the notes of a scale, 0..11 above C, from the root up. An unknown scale has none. */
export function scaleNotes({ root, type }: KeyScale): number[] {
  return findScaleType(type)?.steps.map((step) => (root + step) % 12) ?? [];
}

/** Name a scale, for example "A minor". */
export function scaleName({ root, type }: KeyScale): string {
  return `${NOTE_NAMES[root]} ${findScaleType(type)?.name.toLowerCase() ?? type}`;
}
