// Single notes of an instrument, outside a song.

import type { Engine, NoteHandle } from "../engine/engine.ts";
import { getPreset } from "../instruments/catalogue.ts";
import { resolvePatch } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";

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
