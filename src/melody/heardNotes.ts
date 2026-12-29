// Divides the pitch over time into notes, as they were sung or played, without any correction.

import { FRAME_TIME } from "./pitchTrack.ts";
import type { PitchFrame } from "./pitchTrack.ts";

/** One note of a recording. */
export interface HeardNote {
  /** A MIDI number with a fraction. */
  readonly pitch: number;
  /** Seconds from the start of the recording. */
  readonly start: number;
  readonly end: number;
  /** The sound was softer just before the note. Thus it is not a part of the note before it. */
  readonly isAttack?: boolean;
}

/** A change of pitch larger than this is a new note, in semitones. Vibrato is usually smaller. */
const NEW_PITCH = 0.7;
/** So many frames must agree before a new note or a silence counts. */
const SURE_FRAMES = 4;
/**
 * A note is at least this long, in frames. Shorter ones are a slide or a noise. The start of a hum
 * can have a wrong octave for five frames.
 */
const SHORTEST = 7;
/** The level must rise by this factor in a few frames for the same note to start again. */
const NEW_START = 1.7;
/** So many frames back is the level to compare with. */
const RISE_FRAMES = 4;
/** Before an attack, the level goes below this part of the level of the note. */
const SOFTER = 0.6;
/** After the start of a note, the level can still rise for so many frames. */
const START_FRAMES = 10;

/** Give the middle value of some numbers. */
function median(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

/** Find the notes in the frames of a recording. */
export function findNotes(frames: readonly PitchFrame[]): HeardNote[] {
  const notes: HeardNote[] = [];
  let start = 0;
  /** The pitches of the present note. */
  let pitches: number[] = [];

  /** End the present note before a frame, and begin the next one there. */
  function endAt(frame: number): void {
    if (pitches.length >= SHORTEST) {
      notes.push({
        pitch: median(pitches),
        start: start * FRAME_TIME,
        end: frame * FRAME_TIME,
        isAttack: isAttack(start, frame),
      });
    }
    start = frame;
    pitches = [];
  }

  /** Tell if the sound was softer around the start of a note than in the note. */
  function isAttack(from: number, to: number): boolean {
    const levels = frames.slice(Math.max(0, from - RISE_FRAMES), from + 2).map(({ level }) => level);
    return Math.min(...levels) < SOFTER * median(frames.slice(from, to).map(({ level }) => level));
  }

  /** Tell if all of the next frames pass a test. At the end of the sound there can be fewer. */
  function isSure(frame: number, test: (pitch: number | null) => boolean): boolean {
    return frames.slice(frame, frame + SURE_FRAMES).every(({ pitch }) => test(pitch));
  }

  for (const [frame, { pitch, level }] of frames.entries()) {
    if (pitches.length === 0) {
      if (pitch === null) continue;
      start = frame;
    } else {
      // Only the newest frames, because a voice can slowly go up or down.
      const present = median(pitches.slice(-20));
      const isFar = (other: number | null) => other !== null && Math.abs(other - present) > NEW_PITCH;
      const isRise =
        frame - start >= START_FRAMES &&
        level > NEW_START * Math.min(...frames.slice(frame - RISE_FRAMES, frame).map((other) => other.level));
      if (isSure(frame, (other) => other === null) || isSure(frame, isFar) || isRise) endAt(frame);
    }
    // A single frame without a pitch, or with a very wrong one, does not end the note.
    if (pitch !== null) pitches.push(pitch);
  }
  endAt(frames.length);
  return joinSlides(notes);
}

/**
 * Join the parts of notes that a slide divided. A voice often starts a note too high or too low, goes
 * past it and comes back. That is a large change for a moment, but the parts have almost one pitch.
 */
function joinSlides(notes: readonly HeardNote[]): HeardNote[] {
  const joined: HeardNote[] = [];
  for (const note of notes) {
    const last = joined.at(-1);
    const isSame =
      last && !note.isAttack && note.start - last.end < FRAME_TIME / 2 && Math.abs(note.pitch - last.pitch) < NEW_PITCH;
    if (!isSame) {
      joined.push(note);
      continue;
    }
    // The longer part has the pitch that the singer wanted.
    const { pitch } = note.end - note.start > last.end - last.start ? note : last;
    joined[joined.length - 1] = { ...last, pitch, end: note.end };
  }
  return joined;
}
