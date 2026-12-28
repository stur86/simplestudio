// Short examples of instruments, chords and scales, outside a song.

import type { Engine, NoteHandle } from "../engine/engine.ts";
import { getPreset } from "../instruments/catalogue.ts";
import { createInstrument, resolvePatch } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import type { KeyChord } from "../music/chords.ts";
import type { MelodyNote } from "../music/melody.ts";
import { findScaleType } from "../music/scales.ts";
import type { KeyScale } from "../music/scales.ts";

/** Velocity of each note, 0..1. */
const VELOCITY = 0.8;

/** Time in seconds that the example note is held. */
const AUDITION_TIME = 0.5;

/** Permit sound, then start a note of the instrument. */
export function startNote(engine: Engine, instrument: Instrument, pitch: number): NoteHandle {
  // Not awaited: `play` is legal before `resume` finishes, and a wait adds delay.
  engine.resume().catch((error: unknown) => {
    console.error("The sound engine did not start.", error);
  });
  return engine.play(resolvePatch(instrument), { pitch, velocity: VELOCITY });
}

/** Play a short example of the instrument. */
export function audition(engine: Engine, instrument: Instrument): void {
  const { auditionPitch } = getPreset(instrument.presetId);
  startNote(engine, instrument, auditionPitch).release(engine.now() + AUDITION_TIME);
}

/** Time in seconds that a chord is held. */
const CHORD_TIME = 1;

/** Time in seconds from one note of a scale to the next. */
const SCALE_STEP = 0.22;

/** The roots of examples are in the octave from this pitch up: G3. */
const LOWEST_ROOT = 55;

/** The sound of the examples of chords and scales, the same as in the book. */
const EXAMPLE_INSTRUMENT = createInstrument("example", "electric-piano");

/** Permit sound, then plan some notes. Returns a function that silences them. */
function playNotes(engine: Engine, notes: readonly { pitch: number; at: number; length: number }[]): () => void {
  engine.resume().catch((error: unknown) => {
    console.error("The sound engine did not start.", error);
  });
  const patch = resolvePatch(EXAMPLE_INSTRUMENT);
  const start = engine.now();
  const handles = notes.map(({ pitch, at, length }) => {
    const handle = engine.play(patch, { pitch, velocity: VELOCITY }, start + at);
    handle.release(start + at + length);
    return handle;
  });
  return () => handles.forEach((handle) => handle.cut());
}

/** Give the pitch of a root, 0..11 above C, for an example. */
function examplePitch(root: number): number {
  return LOWEST_ROOT + ((root - LOWEST_ROOT) % 12 + 12) % 12;
}

/** Play a chord. Returns a function that silences it. */
export function playChord(engine: Engine, { root, chord }: KeyChord): () => void {
  return playNotes(
    engine,
    chord.steps.map((step) => ({ pitch: examplePitch(root) + step, at: 0, length: CHORD_TIME })),
  );
}

/** Play a scale up to its root in the next octave. Returns a function that silences it. */
export function playScale(engine: Engine, { root, type }: KeyScale): () => void {
  const steps = [...(findScaleType(type)?.steps ?? []), 12];
  return playNotes(
    engine,
    steps.map((step, index) => ({ pitch: examplePitch(root) + step, at: index * SCALE_STEP, length: SCALE_STEP })),
  );
}

/** Time in seconds of one step of a melody. */
const MELODY_STEP = 0.2;

/** Play one short note. Returns a function that silences it. */
export function playPitch(engine: Engine, pitch: number): () => void {
  return playNotes(engine, [{ pitch, at: 0, length: AUDITION_TIME }]);
}

/** Play a melody. Returns a function that silences it. */
export function playMelody(engine: Engine, melody: readonly MelodyNote[]): () => void {
  return playNotes(
    engine,
    melody.map(({ pitch, start, length }) => ({ pitch, at: start * MELODY_STEP, length: length * MELODY_STEP })),
  );
}
