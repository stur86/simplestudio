// A short melody: one note at a time, on a line of equal steps. The harmony navigator uses it to
// find scales and chords.

/** One note of a melody. */
export interface MelodyNote {
  /** A MIDI number. */
  readonly pitch: number;
  /** The first step, from 0 up. */
  readonly start: number;
  /** The number of steps, at least 1. */
  readonly length: number;
}

/** The number of steps in a melody. */
export const MELODY_STEPS = 16;

/** Find the note that sounds at a step. */
export function noteAt(melody: readonly MelodyNote[], step: number): MelodyNote | undefined {
  return melody.find(({ start, length }) => step >= start && step < start + length);
}

/** Add a note. Notes that start under it go, and a note before it ends where it starts. */
export function withNote(melody: readonly MelodyNote[], note: MelodyNote): MelodyNote[] {
  const end = note.start + note.length;
  const others = melody
    .filter(({ start }) => start < note.start || start >= end)
    .map((other) =>
      other.start < note.start ? { ...other, length: Math.min(other.length, note.start - other.start) } : other,
    );
  return [...others, note].sort((a, b) => a.start - b.start);
}

/** Tell which part of the time of a melody is on some notes, 0..1. The notes are 0..11 above C. */
export function shareOn(melody: readonly MelodyNote[], notes: readonly number[]): number {
  const total = melody.reduce((sum, { length }) => sum + length, 0);
  const inside = melody.filter(({ pitch }) => notes.includes(pitch % 12));
  return total === 0 ? 0 : inside.reduce((sum, { length }) => sum + length, 0) / total;
}
