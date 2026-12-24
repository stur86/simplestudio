// The scale of the reader's song, and the chords that fit in a scale. Pure functions only.

import { CHORD_GROUPS, getChord } from "../music/chords.ts";
import type { Chord } from "../music/chords.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { findScaleType } from "../music/scales.ts";
import type { ScaleType } from "../music/scales.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song, TrackScale } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import { findPart, startPart } from "./parts.ts";
import type { PartId } from "./parts.ts";

const OCTAVE = 12;

/** A chord on a root, without an octave. */
export interface KeyChord {
  /** Semitones above C, 0..11. */
  readonly root: number;
  readonly chord: Chord;
}

/** The scale that the book recommends: A minor, which has only white keys. */
export const FIRST_SCALE: TrackScale = { root: 9, type: "minor" };

/** The parts that have a scale, in the order in which the book looks for it. */
const TUNED_PARTS: readonly PartId[] = ["melody", "chords", "bass"];

/** The scales with fewer than seven notes, each with a seven-note scale to take chords from. */
const CHORD_SOURCES: Readonly<Record<string, string>> = {
  blues: "minor",
  "major-pentatonic": "major",
  "minor-pentatonic": "minor",
  egyptian: "minor",
  "man-gong": "minor",
  ritusen: "major",
  hirajoshi: "minor",
  in: "phrygian",
  insen: "phrygian",
  iwato: "locrian",
};

/** Bring a number of semitones into 0..11. */
function toStep(semitones: number): number {
  return ((semitones % OCTAVE) + OCTAVE) % OCTAVE;
}

/** Find a scale, or raise: the song checks its scales, so an unknown one is a mistake here. */
export function scaleTypeOf({ type }: Pick<TrackScale, "type">): ScaleType {
  const found = findScaleType(type);
  if (!found) throw new Error(`There is no scale "${type}".`);
  return found;
}

/** Name a scale, for example "A minor". */
export function scaleName(scale: TrackScale): string {
  return `${NOTE_NAMES[scale.root]} ${scaleTypeOf(scale).name.toLowerCase()}`;
}

/** Give the seven-note scale that supplies the chords: the scale itself if it has seven notes. */
export function chordSource(type: ScaleType): ScaleType {
  return scaleTypeOf({ type: CHORD_SOURCES[type.id] ?? type.id });
}

/** Give the seven chords of a scale, from every other note of it. The first one is home. */
export function chordsOfScale(scale: TrackScale): KeyChord[] {
  const { steps } = chordSource(scaleTypeOf(scale));
  const triads = CHORD_GROUPS[0]!.chords;
  return steps.map((step, degree) => {
    const above = (index: number) => toStep(steps[(degree + index) % steps.length]! - step);
    const chord = triads.find(({ steps: [, third, fifth] }) => third === above(2) && fifth === above(4));
    if (!chord) throw new Error(`The scale "${scale.type}" has no chord on its note ${degree + 1}.`);
    return { root: toStep(scale.root + step), chord };
  });
}

/** What follows the root in the short name of a chord. */
const SUFFIXES: Readonly<Record<string, string>> = {
  major: "",
  minor: "m",
  diminished: " dim",
  augmented: " aug",
};

/** Name a chord in the short way, for example "Am" or "B dim". */
export function chordName({ root, chord }: KeyChord): string {
  return `${NOTE_NAMES[root]}${SUFFIXES[chord.id] ?? ` ${chord.name}`}`;
}

/** Give the notes of a chord, 0..11 above C, from the root up. */
export function chordSteps({ root, chord }: KeyChord): number[] {
  return chord.steps.map((step) => toStep(root + step));
}

/** The lowest note of a chord in the accompaniment: G3. */
export const LOWEST_VOICE = 55;

/**
 * Place a chord in one fixed octave, from the lowest note up. Thus the notes of two chords
 * are always near each other, and the change between them sounds smooth.
 */
export function voicing(chord: KeyChord): number[] {
  return chordSteps(chord)
    .map((step) => LOWEST_VOICE + toStep(step - LOWEST_VOICE))
    .sort((a, b) => a - b);
}

/** The C at which the bass begins: C2. */
const BASS_C = 36;

/** Give the root of a chord as a bass note. */
export function bassPitch({ root }: Pick<KeyChord, "root">): number {
  return BASS_C + root;
}

/** Find the scale of the reader; null if they have not chosen one. */
export function readerScale(song: Song): TrackScale | null {
  for (const id of TUNED_PARTS) {
    const scale = findPart(song, id)?.scale;
    if (scale) return scale;
  }
  return null;
}

/** Make the commands that give all parts a scale. They start the parts that are missing. */
export function setReaderScale(
  song: Song,
  scale: TrackScale,
  newId: () => string,
): SongCommand[] {
  return TUNED_PARTS.flatMap((trackId) => [
    ...startPart(song, trackId, newId),
    { type: "setScale", trackId, scale } as const,
  ]);
}

/** What the chord part plays in one bar. */
export interface BarChord {
  /** The notes, 0..11 above C. Not empty. */
  readonly steps: ReadonlySet<number>;
  /** Null if the notes are no chord that the studio knows. */
  readonly chord: KeyChord | null;
}

/** Read the chord of each bar from the notes of the chord part; null for an empty bar. */
export function readChords(song: Song): (BarChord | null)[] {
  const pitches = Array.from({ length: song.bars }, (): number[] => []);
  for (const { trackId, start, pitch } of flattenSong(song)) {
    if (trackId === "chords") pitches[Math.floor(start / barTicks(song))]?.push(pitch);
  }
  const ofScale = chordsOfScale(readerScale(song) ?? FIRST_SCALE);
  return pitches.map((inBar) => {
    if (inBar.length === 0) return null;
    const steps = new Set(inBar.map(toStep));
    return { steps, chord: nameNotes(steps, toStep(Math.min(...inBar)), ofScale) };
  });
}

/**
 * Find the chord with exactly these notes. Some chords have the same notes as another one,
 * so a chord of the scale is the first choice, and one on the lowest note the second.
 */
function nameNotes(
  steps: ReadonlySet<number>,
  lowest: number,
  ofScale: readonly KeyChord[],
): KeyChord | null {
  const isSame = (candidate: KeyChord) => {
    const own = new Set(chordSteps(candidate));
    return own.size === steps.size && [...own].every((step) => steps.has(step));
  };
  const roots = [lowest, ...[...steps].filter((step) => step !== lowest)];
  const all = roots.flatMap((root) =>
    CHORD_GROUPS.flatMap(({ chords }) => chords).map((chord) => ({ root, chord })),
  );
  return [...ofScale, ...all].find(isSame) ?? null;
}

/** The chords to look for on the root of a scale, the most stable first. */
const HOME_CHORDS = ["major", "minor", "diminished", "sus4", "sus2"] as const;

/** Find the chord on the root that uses only notes of the scale itself; null if there is none. */
export function homeChord(type: ScaleType): Chord | null {
  const found = HOME_CHORDS.map(getChord).find(({ steps }) =>
    steps.every((step) => type.steps.includes(step)),
  );
  return found ?? null;
}
