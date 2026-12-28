// How the melody guesser gets sound. The page gives the real one; tests give a simple one.

import type { Sound } from "./pitchTrack.ts";

/** A recording that runs. */
export interface Recording {
  /** End it, turn the microphone off and give the recorded file. */
  stop(): Promise<Blob>;
  /** Turn the microphone off and forget the recording. */
  cancel(): void;
}

/** Reads files and records from the microphone. The sound never leaves the browser. */
export interface SoundInput {
  /** False if the browser does not permit a microphone here, for example on a page without HTTPS. */
  readonly canRecord: boolean;
  /** Ask for the microphone and start. Rejects if the user refuses. */
  record(): Promise<Recording>;
  /**
   * Read the start of an audio file. Rejects if the browser cannot read it.
   *
   * @param seconds - The longest part to give.
   */
  read(file: Blob, seconds: number): Promise<Sound>;
}
