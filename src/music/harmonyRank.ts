// Sorts chords and scales by how they agree with a scale or chord, and with a melody.
//
// The order has these steps. Each one only decides between results that are equal so far:
// 1. The match: the mean of the parts of the chord and of the melody that agree.
// 2. For chords, the home chord: the major or minor chord on the root of the scale. For scales, the
//    home note: the root of the chord, and the last and first note of the melody.
//    Without this, a scale and its modes are equal, because they have the same notes.
// 3. How much songs use this kind of scale or chord, from the fixed lists below.
// 4. The distance of the roots on the circle of fifths.

import { CHORDS, fifthsBetween, isSymmetric, notesOutside } from "./chordFinder.ts";
import type { KeyChord } from "./chords.ts";
import type { MelodyNote } from "./melody.ts";
import { shareOn } from "./melody.ts";
import { NOTE_NAMES } from "./notes.ts";
import { SCALE_GROUPS, scaleNotes } from "./scales.ts";
import type { KeyScale } from "./scales.ts";

/** The kinds of scales, from the most used to the least used. */
export const SCALE_USAGE: readonly string[] = [
  "major",
  "minor",
  "minor-pentatonic",
  "major-pentatonic",
  "blues",
  "mixolydian",
  "dorian",
  "harmonic-minor",
  "melodic-minor",
  "lydian",
  "phrygian",
  "hirajoshi",
  "egyptian",
  "in",
  "insen",
  "ritusen",
  "man-gong",
  "locrian",
  "iwato",
];

/** The kinds of chords, from the most used to the least used. */
export const CHORD_USAGE: readonly string[] = [
  "major",
  "minor",
  "dominant-7",
  "minor-7",
  "major-7",
  "power",
  "sus4",
  "sus2",
  "add-9",
  "major-6",
  "diminished",
  "minor-6",
  "half-diminished-7",
  "diminished-7",
  "augmented",
];

/** A chord or a scale, with how it agrees with what the user has. */
export interface Ranked<T> {
  readonly item: T;
  /** The part that agrees, 0..1. Null if there is nothing to compare with. */
  readonly match: number | null;
  /** The notes of the chord that the scale does not have, 0..11 above C. */
  readonly outside: readonly number[];
  /** The part of the time of the melody that is on notes of this item, 0..1; null without a melody. */
  readonly melodyShare: number | null;
}

/** Limits of a result. */
export interface RankFilter {
  /** The ids of the kinds that can be in the result. */
  readonly types: ReadonlySet<string>;
  /** The only root to show; null for all. */
  readonly root: number | null;
}

/** The chords that can be the home chord of a scale. */
const HOME_CHORDS: readonly string[] = ["major", "minor"];

const ROOTS = NOTE_NAMES.map((_, root) => root);
const SCALES = SCALE_GROUPS.flatMap(({ scales }) => scales);

/** A result with the numbers that put it in order. */
interface Candidate<T> extends Ranked<T> {
  /** Higher is better. */
  readonly home: number;
  /** Lower is better, also for the distance. */
  readonly usage: number;
  readonly distance: number;
}

/** Give the mean of the numbers that exist; null if none do. */
function mean(values: readonly (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0) / known.length;
}

/** Sort the results, and leave out the numbers for the order. */
function sorted<T>(candidates: Candidate<T>[]): Ranked<T>[] {
  // Sums in another order can give a very small difference, which must not decide.
  const matchOf = ({ match }: Candidate<T>) => Math.round((match ?? 0) * 1e6);
  return candidates
    .sort(
      (a, b) => matchOf(b) - matchOf(a) || b.home - a.home || a.usage - b.usage || a.distance - b.distance,
    )
    .map(({ item, match, outside, melodyShare }) => ({ item, match, outside, melodyShare }));
}

/** Tell the part of the time of a melody on some notes; null without a melody. */
function melodyShareOf(melody: readonly MelodyNote[], notes: readonly number[]): number | null {
  return melody.length === 0 ? null : shareOn(melody, notes);
}

/** Sort the chords for a scale, a melody, both or neither. */
export function rankChords(
  scale: KeyScale | null,
  melody: readonly MelodyNote[],
  { types, root: only }: RankFilter,
): Ranked<KeyChord>[] {
  const center = scale?.root ?? (melody.at(-1)?.pitch ?? 0) % 12;
  const candidates = CHORDS.filter(({ id }) => types.has(id)).flatMap((chord) =>
    ROOTS.filter((root) => only === null || root === only).map((root) => {
      const item = { root, chord };
      const outside = scale ? notesOutside(item, scale) : [];
      const melodyShare = melodyShareOf(melody, chordNotes(item));
      const scaleShare = scale && 1 - outside.length / chord.steps.length;
      return {
        item,
        outside,
        melodyShare,
        match: mean([scaleShare, melodyShare]),
        home: root === scale?.root && HOME_CHORDS.includes(chord.id) ? 1 : 0,
        usage: CHORD_USAGE.indexOf(chord.id),
        distance: fifthsBetween(root, center),
      };
    }),
  );
  const seen = new Set<string>();
  return sorted(candidates).filter(({ item }) => {
    if (!isSymmetric(item.chord)) return true;
    // The best root stands for all roots with the same notes.
    const key = `${item.chord.id} ${chordNotes(item).sort((a, b) => a - b).join()}`;
    return !seen.has(key) && seen.add(key);
  });
}

/** Sort the scales for a chord, a melody, both or neither. */
export function rankScales(
  chord: KeyChord | null,
  melody: readonly MelodyNote[],
  { types, root: only }: RankFilter,
): Ranked<KeyScale>[] {
  const first = melody[0] && melody[0].pitch % 12;
  const last = melody[0] && melody.at(-1)!.pitch % 12;
  const center = chord?.root ?? last ?? 0;
  const candidates = SCALES.filter(({ id }) => types.has(id)).flatMap(({ id: type }) =>
    ROOTS.filter((root) => only === null || root === only).map((root) => {
      const item = { root, type };
      const outside = chord ? notesOutside(chord, item) : [];
      const melodyShare = melodyShareOf(melody, scaleNotes(item));
      const chordShare = chord && 1 - outside.length / chord.chord.steps.length;
      return {
        item,
        outside,
        melodyShare,
        match: mean([chordShare, melodyShare]),
        // A melody more often ends on its home note than it starts there.
        home: (root === chord?.root ? 2 : 0) + (root === last ? 2 : 0) + (root === first ? 1 : 0),
        usage: SCALE_USAGE.indexOf(type),
        distance: fifthsBetween(root, center),
      };
    }),
  );
  return sorted(candidates);
}

/** Give the notes of a chord, 0..11 above C, from the root up. */
export function chordNotes({ root, chord }: KeyChord): number[] {
  return chord.steps.map((step) => (root + step) % 12);
}
