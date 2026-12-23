// A silent engine that records calls, so that tests need no audio.

import type { Patch } from "../instruments/model.ts";
import { checkNote, EngineClosedError } from "./engine.ts";
import type { Engine, Note, NoteHandle } from "./engine.ts";

/** Master level of a new engine, as the `Engine` contract gives it. */
const INITIAL_VOLUME = 0.8;

/** One recorded note. */
export interface FakeNote {
  patch: Patch;
  note: Note;
  /** Engine time in seconds at which the note starts. */
  start: number;
  /** Engine time in seconds at which the release starts; null while held. */
  released: number | null;
}

/** An engine that makes no sound and shows what it was told to do. */
export interface FakeEngine extends Engine {
  /** All notes, in the order of the `play` calls. */
  readonly notes: readonly FakeNote[];
  /** Number of `resume` calls. */
  readonly resumed: number;
  /** Master level, 0..1. */
  readonly volume: number;
  readonly closed: boolean;
  /**
   * Move the clock forward. Nothing else moves it.
   *
   * @throws RangeError if seconds is negative or not finite.
   */
  advance(seconds: number): void;
}

/**
 * Create a fake engine with its clock at 0. It follows the `Engine` contract.
 * `cut`, `stopAll` and `close` release a note at the later of now and its start,
 * unless it was released before that.
 */
export function createFakeEngine(): FakeEngine {
  return new RecordingEngine();
}

/** The fake engine. It is private so that tests depend only on `FakeEngine`. */
class RecordingEngine implements FakeEngine {
  readonly notes: FakeNote[] = [];
  resumed = 0;
  volume = INITIAL_VOLUME;
  closed = false;
  private clock = 0;

  async resume(): Promise<void> {
    this.resumed += 1;
    this.checkOpen();
  }

  now(): number {
    return this.clock;
  }

  play(patch: Patch, note: Note, when?: number): NoteHandle {
    checkNote(note, when);
    this.checkOpen();
    const record: FakeNote = {
      // Copies, because the caller can change its objects after this call.
      patch: structuredClone(patch),
      note: { ...note },
      start: Math.max(when ?? this.clock, this.clock),
      released: null,
    };
    this.notes.push(record);
    return {
      release: (releaseTime = this.clock) => {
        record.released ??= Math.max(releaseTime, this.clock, record.start);
      },
      cut: () => this.cut(record),
    };
  }

  stopAll(): void {
    for (const record of this.notes) this.cut(record);
  }

  setVolume(volume: number): void {
    if (Number.isNaN(volume)) return;
    this.volume = Math.min(1, Math.max(0, volume));
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.stopAll();
    this.closed = true;
  }

  advance(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new RangeError(`The time step must be finite and not negative, but it is ${seconds}.`);
    }
    this.clock += seconds;
  }

  /** End a note now, or at its start if that is later. An earlier release stays. */
  private cut(record: FakeNote): void {
    const stop = Math.max(this.clock, record.start);
    record.released = Math.min(record.released ?? stop, stop);
  }

  /** Raise EngineClosedError if the engine is closed. */
  private checkOpen(): void {
    if (this.closed) throw new EngineClosedError();
  }
}
