// The engine interface: the only way that the application makes sound.
// Nothing outside src/engine may depend on how an engine works inside.

import type { Patch } from "../instruments/model.ts";

/** One note to play. */
export interface Note {
  /** MIDI number, integer 0..127. 60 = C4. */
  pitch: number;
  /** How hard the note is played, 0..1. */
  velocity: number;
}

/** Controls one note that was started. */
export interface NoteHandle {
  /**
   * Start the release stage. Only the first call has an effect. It is safe
   * after the note has ended and after the engine is closed.
   *
   * @param when - Engine time in seconds; default now, never before
   * the start. A past time means now.
   */
  release(when?: number): void;

  /**
   * Silence this note within 0.05 s, also if it starts or is released in the
   * future. Safe at all times, like `release`.
   */
  cut(): void;
}

/**
 * Plays notes. The code that creates an engine closes it; other users of the
 * engine never do.
 */
export interface Engine {
  /**
   * Permit sound. Call it in a user gesture (a browser rule). Safe to call
   * many times. Rejects with EngineClosedError after `close`.
   */
  resume(): Promise<void>;

  /** The engine's clock in seconds. Never decreases; stands still while suspended. */
  now(): number;

  /**
   * Start a note. Legal before `resume` finishes: the note then sounds when the
   * clock runs. Later changes to `patch` have no effect on the note.
   *
   * @param when - Engine time in seconds; default now. A past time means now.
   * @throws RangeError for an invalid note or time (see `checkNote`).
   * @throws EngineClosedError after `close`.
   */
  play(patch: Patch, note: Note, when?: number): NoteHandle;

  /** Silence all notes, also future ones, within 0.05 s. */
  stopAll(): void;

  /**
   * Set the master level.
   *
   * @param volume - 0..1, initially 0.8. Other values are clamped; NaN is ignored.
   */
  setVolume(volume: number): void;

  /** Stop all notes and free resources. A second call does nothing. */
  close(): Promise<void>;
}

/**
 * The two parts of an engine, for an export. The voices do not change each other, so their sounds can
 * be made apart and added. The master part limits the sum, so it must hear the whole song.
 */
export interface OfflineSound {
  /** Make an engine without the master part. */
  createVoices(context: BaseAudioContext): Engine;
  /** Make the master part. It plays into the destination of the context. Gives its input. */
  createMaster(context: BaseAudioContext): AudioNode;
}

/** Raised by `play` and `resume` after the engine is closed. */
export class EngineClosedError extends Error {
  constructor() {
    super("The sound engine is closed.");
    this.name = "EngineClosedError";
  }
}

/**
 * Reject an invalid note. Every engine calls this first in `play`.
 *
 * @param note - Pitch must be an integer 0..127, velocity 0..1.
 * @param when - Must be finite if it is given.
 * @throws RangeError if a value is outside its range.
 */
export function checkNote(note: Note, when?: number): void {
  if (!Number.isInteger(note.pitch) || note.pitch < 0 || note.pitch > 127) {
    throw new RangeError(`The pitch must be an integer from 0 to 127, but it is ${note.pitch}.`);
  }
  // The negated form also rejects NaN, because each comparison with NaN is false.
  if (!(note.velocity >= 0 && note.velocity <= 1)) {
    throw new RangeError(`The velocity must be from 0 to 1, but it is ${note.velocity}.`);
  }
  if (when !== undefined && !Number.isFinite(when)) {
    throw new RangeError(`The start time must be a finite number, but it is ${when}.`);
  }
}
