// Turns the heard notes into a melody for a song: corrects the tuning, joins notes that are
// probably one, and moves notes to a scale and to a grid. Each step can be off.

import { scaleNotes } from "../music/scales.ts";
import type { KeyScale } from "../music/scales.ts";
import type { MelodyNote } from "../music/melody.ts";
import { SONG_LIMITS, TICKS_PER_BEAT } from "../song/model.ts";
import type { HeardNote } from "./heardNotes.ts";

/** What to correct. */
export interface CleanOptions {
  /** Beats per minute of the recording. */
  readonly tempo: number;
  /** Move all notes to this scale; null for no change. */
  readonly scale: KeyScale | null;
  /** Move starts and ends to a multiple of so many ticks; null for no change. */
  readonly grid: number | null;
  /** Join notes that are probably one note, and remove very short ones. */
  readonly simplify: boolean;
}

/**
 * How well each step above the root fits in a key, from the experiments of Krumhansl and Kessler
 * with listeners. A melody has a similar pattern. Other scales are too rare for a guess.
 */
const KEY_PROFILES: Readonly<Record<"major" | "minor", readonly number[]>> = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

/** What the first and the last note add to their own key. A correlation is from -1 to 1. */
const ENDS_BONUS = 0.04;

/** Notes with less time than this between them can be one note, in seconds. */
const CLOSE = 0.12;
/** Shorter notes are a slide to the next note or a noise, in seconds. */
const TOO_SHORT = 0.07;
/** A note next to one that is a semitone away and this much longer is a part of it. */
const MUCH_LONGER = 3;
/** A wrong note can be this much longer than the correct one beside it. */
const WRONG_LENGTH = 1.5;

/** Give the length of a note in seconds. */
function lengthOf({ start, end }: HeardNote): number {
  return end - start;
}

/**
 * Tell how far the recording is from the usual tuning, in semitones from -0.5 to 0.5. Someone who
 * sings alone is often a little too high or too low all the time.
 */
export function findTuning(notes: readonly HeardNote[]): number {
  // The fractions go round a circle, because 0.9 is near to 0.1.
  let x = 0;
  let y = 0;
  let total = 0;
  for (const note of notes) {
    const angle = 2 * Math.PI * note.pitch;
    x += lengthOf(note) * Math.cos(angle);
    y += lengthOf(note) * Math.sin(angle);
    total += lengthOf(note);
  }
  // If the notes do not agree, there is no common error to correct.
  return Math.hypot(x, y) < total / 2 ? 0 : Math.atan2(y, x) / (2 * Math.PI);
}

/** Correct the tuning of all notes. */
export function tuneNotes(notes: readonly HeardNote[]): HeardNote[] {
  const tuning = findTuning(notes);
  return notes.map((note) => ({ ...note, pitch: note.pitch - tuning }));
}

/** Guess the scale of notes with a correct tuning: major or minor. Null without notes. */
export function guessScale(notes: readonly HeardNote[]): KeyScale | null {
  if (notes.length === 0) return null;
  const stepOf = ({ pitch }: HeardNote) => ((Math.round(pitch) % 12) + 12) % 12;
  const times = new Array<number>(12).fill(0);
  for (const note of notes) times[stepOf(note)]! += lengthOf(note);
  const total = times.reduce((sum, time) => sum + time, 0);
  const ends = [stepOf(notes[0]!), stepOf(notes.at(-1)!)];

  const scales = (["major", "minor"] as const).flatMap((type) =>
    times.map((_, root) => {
      const scale = { root, type };
      const profile = times.map((_, step) => KEY_PROFILES[type][(step - root + 12) % 12]!);
      const inScale = scaleNotes(scale).reduce((sum, step) => sum + times[step]!, 0) / total;
      const bonus = ends.filter((step) => step === root).length * ENDS_BONUS;
      // The snap moves all notes outside the scale, so there should be few of them.
      return { scale, score: correlation(times, profile) + inScale + bonus };
    }),
  );
  return scales.reduce((best, next) => (next.score > best.score ? next : best)).scale;
}

/** Tell how similar the patterns of two lists are, from -1 to 1. */
function correlation(a: readonly number[], b: readonly number[]): number {
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const [meanA, meanB] = [mean(a), mean(b)];
  const dot = (x: readonly number[], y: readonly number[], midX: number, midY: number) =>
    x.reduce((sum, value, index) => sum + (value - midX) * (y[index]! - midY), 0);
  const size = Math.sqrt(dot(a, a, meanA, meanA) * dot(b, b, meanB, meanB));
  return size === 0 ? 0 : dot(a, b, meanA, meanB) / size;
}

/**
 * Guess the tempo: the one at which most notes start on a half beat. Double and half tempos fit
 * equally well, so one near to that of the song is better.
 */
export function guessTempo(notes: readonly HeardNote[], near: number): number {
  const { min, max } = SONG_LIMITS.tempo;
  const first = notes[0]?.start ?? 0;
  let best = { tempo: near, error: notes.length < 3 ? -1 : Infinity };
  for (let tempo = min; tempo <= max; tempo++) {
    const errors = notes.map(({ start }) => {
      const halfBeats = ((start - first) * tempo) / 30;
      return Math.abs(halfBeats - Math.round(halfBeats));
    });
    const mean = errors.reduce((sum, error) => sum + error, 0) / errors.length;
    const error = mean + 0.06 * Math.abs(Math.log2(tempo / near));
    if (error < best.error) best = { tempo, error };
  }
  return best.tempo;
}

/** Make a melody with whole pitches, with times in ticks from its first note. */
export function cleanMelody(heard: readonly HeardNote[], options: CleanOptions): MelodyNote[] {
  const { tempo, scale, grid, simplify } = options;
  const joined = simplify ? joinNotes(heard, scale) : heard;
  const inScale = scale && scaleNotes(scale);
  const origin = joined[0]?.start ?? 0;
  const step = grid ?? 1;
  /** Give the nearest permitted tick. */
  const toTick = (time: number) => Math.round(((time - origin) * tempo * TICKS_PER_BEAT) / 60 / step) * step;

  const melody: MelodyNote[] = [];
  for (const note of joined) {
    const start = toTick(note.start);
    const length = Math.max(step, toTick(note.end) - start);
    const pitch = inScale ? nearestIn(inScale, note.pitch) : Math.round(note.pitch);
    const last = melody.at(-1);
    if (last && last.start >= start) {
      // The grid has space for only one of them, and the longer one is more important.
      if (last.length >= length) continue;
      melody.pop();
    } else if (last && last.start + last.length > start) {
      melody[melody.length - 1] = { ...last, length: start - last.start };
    }
    melody.push({ pitch: Math.min(127, Math.max(0, pitch)), start, length });
  }
  return melody;
}

/** Give the heard notes in ticks without a correction, in line with the melody of `cleanMelody`. */
export function heardInTicks(heard: readonly HeardNote[], { tempo, scale, simplify }: CleanOptions): MelodyNote[] {
  // The melody starts with its first note, and the simplification can remove notes before that.
  const origin = (simplify ? joinNotes(heard, scale) : heard)[0]?.start ?? 0;
  const toTicks = (seconds: number) => (seconds * tempo * TICKS_PER_BEAT) / 60;
  return heard.map((note) => ({
    pitch: note.pitch,
    start: toTicks(note.start - origin),
    length: toTicks(lengthOf(note)),
  }));
}

/** Give the pitch of a scale that is nearest to a pitch. */
function nearestIn(inScale: readonly number[], pitch: number): number {
  const middle = Math.round(pitch);
  const near = [0, -1, 1, -2, 2, -3, 3, -4, 4].map((step) => middle + step);
  const candidates = near.filter((candidate) => inScale.includes(((candidate % 12) + 12) % 12));
  return candidates.sort((a, b) => Math.abs(a - pitch) - Math.abs(b - pitch))[0] ?? middle;
}

/** Join notes that are probably one, and remove the very short ones that stay. */
function joinNotes(heard: readonly HeardNote[], scale: KeyScale | null): HeardNote[] {
  const inScale = scale && scaleNotes(scale);
  const isWrong = ({ pitch }: HeardNote) => inScale !== null && !inScale.includes(Math.round(pitch) % 12);

  /** Tell if a note is a part of the one beside it. */
  function isPartOf(part: HeardNote, whole: HeardNote): boolean {
    if (Math.abs(Math.round(part.pitch) - Math.round(whole.pitch)) !== 1) return false;
    if (lengthOf(part) * MUCH_LONGER <= lengthOf(whole)) return true;
    // Two equal notes a semitone apart, with only one in the scale, are one note with an error.
    return isWrong(part) && !isWrong(whole) && lengthOf(part) <= lengthOf(whole) * WRONG_LENGTH;
  }

  const notes = [...heard];
  for (let index = 0; index < notes.length; ) {
    const note = notes[index]!;
    const before = closeTo(notes[index - 1], note);
    const after = closeTo(note, notes[index + 1]) && notes[index + 1];
    const isInBefore = before && isPartOf(note, before);
    const isInAfter = after && isPartOf(note, after);
    if (isInBefore && isInAfter && Math.round(before.pitch) === Math.round(after.pitch)) {
      // One long note with an error in its middle.
      notes.splice(index - 1, 3, { pitch: before.pitch, start: before.start, end: after.end });
      index--;
    } else if (isInBefore && !(isInAfter && lengthOf(after) > lengthOf(before))) {
      notes.splice(index - 1, 2, { ...before, end: note.end });
      index--;
    } else if (isInAfter) {
      notes.splice(index, 2, { ...after, start: note.start });
    } else {
      index++;
    }
  }
  return notes.filter((note) => lengthOf(note) >= TOO_SHORT);
}

/** Give the first note if the second one comes just after it, without a new start of the sound. */
function closeTo(first: HeardNote | undefined, second: HeardNote | undefined): HeardNote | null {
  return first && second && !second.isAttack && second.start - first.end <= CLOSE ? first : null;
}
