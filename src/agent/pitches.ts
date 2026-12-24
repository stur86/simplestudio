// The pitch of a note as an agent writes it.

import { parsePitch } from "../music/notes.ts";
import type { DrumTrack, Track } from "../song/model.ts";
import { ToolError } from "./toolError.ts";

/** Convert a note name or a MIDI number to a MIDI number. */
export function pitchOf(pitch: string | number): number {
  const number = typeof pitch === "number" ? pitch : parsePitch(pitch);
  if (number === null) throw new ToolError(`"${pitch}" is not a pitch. Use for example "C4".`);
  return number;
}

/** Convert the number of a row to its index. */
export function rowIndex(track: DrumTrack, row: number): number {
  if (row > track.rows.length) {
    throw new ToolError(`The drum track has only ${track.rows.length} rows.`);
  }
  return row - 1;
}

/**
 * Give the pitch that the song keeps for a note: on a drum track, the index of the row.
 *
 * @returns Undefined if the agent gave no pitch and no row.
 */
export function songPitch(
  track: Track,
  { pitch, row }: { pitch?: string | number; row?: number },
): number | undefined {
  if (track.rows) {
    if (pitch !== undefined) throw new ToolError("This is a drum track: use `row`, not `pitch`.");
    return row === undefined ? undefined : rowIndex(track, row);
  }
  if (row !== undefined) throw new ToolError("This is not a drum track: use `pitch`, not `row`.");
  return pitch === undefined ? undefined : pitchOf(pitch);
}
