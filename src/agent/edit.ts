// What a tool gives when it changes the song. The functions that make these only read the
// song, so each change is one step of the history, and the tests need no session.

import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";

/** A change that an agent wants. */
export interface Edit {
  /** All together, they are one undo step. */
  commands: SongCommand[];
  /** Makes the answer for the agent from the changed song. */
  answer: (song: Song) => object;
  /** Tells the user what the agent did, for example "added 3 notes". */
  text: string;
}

/** Give a number with its noun, for example "1 note" or "3 notes". */
export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
