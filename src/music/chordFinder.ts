// Finds the chords that contain a note, with the best ones for a scale first.

import { CHORD_GROUPS } from "./chords.ts";
import type { Chord, KeyChord } from "./chords.ts";
import { scaleNotes } from "./scales.ts";
import type { KeyScale } from "./scales.ts";

/** A chord that contains the note. */
export interface FoundChord extends KeyChord {
  /** The step of the chord that is the note: semitones above the root. */
  readonly step: number;
  /** What the note is in the chord, for example "third". */
  readonly role: string;
}

/** Chords that fit equally well, the best one first. */
export interface FoundGroup {
  readonly name: string;
  readonly chords: readonly FoundChord[];
  /** The group is only for a user who wants more. */
  readonly isExtra: boolean;
}

/** With more chords than this outside the scale, the list is too long to read. */
const MAX_NEAR_CHORDS = 8;

/** All chords except the octave, which has only the note itself and so tells nothing. */
export const CHORDS = CHORD_GROUPS.flatMap(({ chords }) => chords).filter(({ id }) => id !== "octave");

/** The chords that most songs use come first: 0 is the most usual kind, and all others are 2. */
const COMMON: Readonly<Record<string, number>> = {
  major: 0,
  minor: 0,
  "dominant-7": 1,
  "major-7": 1,
  "minor-7": 1,
};
const RARE = 2;

/** The names of the steps of a chord. A step of 9 is a seventh only in a diminished chord. */
const ROLES: Readonly<Record<number, string>> = {
  0: "root",
  2: "second",
  3: "third",
  4: "third",
  5: "fourth",
  6: "fifth",
  7: "fifth",
  8: "fifth",
  9: "sixth",
  10: "seventh",
  11: "seventh",
  14: "ninth",
};

/** Give a number in 0..11. */
function inOctave(step: number): number {
  return ((step % 12) + 12) % 12;
}

/** Name what a step is in a chord. */
function roleOf(chord: Chord, step: number): string {
  if (chord.id === "diminished-7" && step === 9) return "seventh";
  return ROLES[step] ?? "note";
}

/**
 * Tell what a note is in a chord, for example "third"; null if the chord does not have it.
 *
 * @param pitch - A MIDI number; the octave has no effect.
 */
export function roleInChord({ root, chord }: KeyChord, pitch: number): string | null {
  const step = chord.steps.find((candidate) => inOctave(root + candidate - pitch) === 0);
  return step === undefined ? null : roleOf(chord, step);
}

/** Give the distance of two roots on the circle of fifths, 0..6. Near roots sound related. */
export function fifthsBetween(a: number, b: number): number {
  const up = inOctave((a - b) * 7);
  return Math.min(up, 12 - up);
}

/** Tell how usual a kind of chord is; 0 is the most usual. */
function kindOf({ chord }: KeyChord): number {
  return COMMON[chord.id] ?? RARE;
}

/** List the notes of a chord that a scale does not have, 0..11 above C. */
export function notesOutside({ root, chord }: KeyChord, scale: KeyScale): number[] {
  const inScale = scaleNotes(scale);
  return chord.steps.map((step) => inOctave(root + step)).filter((note) => !inScale.includes(note));
}

/**
 * Make the function that sorts chords by how well they fit a scale: first the fewest notes
 * outside it, then the usual kinds, then the roots near to that of the scale.
 */
function byFit(scale: KeyScale): (a: KeyChord, b: KeyChord) => number {
  return (a, b) =>
    notesOutside(a, scale).length - notesOutside(b, scale).length ||
    kindOf(a) - kindOf(b) ||
    fifthsBetween(a.root, scale.root) - fifthsBetween(b.root, scale.root);
}

/** Tell if all roots of a kind of chord with the same notes are equal, so that one is enough. */
export function isSymmetric({ id }: Chord): boolean {
  return id === "augmented" || id === "diminished-7";
}

/**
 * List the chords that contain a note, in groups.
 *
 * In a scale of seven notes, several chords fit completely with each note. So the number of
 * common notes only makes the groups. In a group, usual chords come first, and then those with
 * a root near to the root of the scale.
 *
 * @param pitch - A MIDI number; the octave has no effect.
 * @param scale - Null if there is none. The groups then depend only on the kind of chord.
 */
export function findChords(pitch: number, scale: KeyScale | null): FoundGroup[] {
  const all = CHORDS.flatMap((chord) =>
    chord.steps
      // All roots give the same notes here, so only the note itself is a useful root.
      .filter((step) => step === 0 || !isSymmetric(chord))
      .map((step) => ({ root: inOctave(pitch - step), chord, step, role: roleOf(chord, step) })),
  );
  if (!scale) {
    const sorted = all.sort((a, b) => kindOf(a) - kindOf(b) || a.step - b.step);
    return withoutEmpty([
      { name: "Usual chords", chords: sorted.filter((found) => kindOf(found) < RARE), isExtra: false },
      { name: "More", chords: sorted.filter((found) => kindOf(found) === RARE), isExtra: true },
    ]);
  }

  const outside = (found: FoundChord) => notesOutside(found, scale).length;
  const sorted = all.sort(byFit(scale));
  const near = sorted.filter((found) => outside(found) === 1);
  const far = sorted.filter((found) => outside(found) > 1);
  return withoutEmpty([
    { name: "In the scale", chords: sorted.filter((found) => outside(found) === 0), isExtra: false },
    { name: "One note outside the scale", chords: near.slice(0, MAX_NEAR_CHORDS), isExtra: false },
    { name: "More", chords: [...near.slice(MAX_NEAR_CHORDS), ...far], isExtra: true },
  ]);
}

/** Remove the groups without chords. */
function withoutEmpty(groups: FoundGroup[]): FoundGroup[] {
  return groups.filter(({ chords }) => chords.length > 0);
}
