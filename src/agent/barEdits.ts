// Changes of whole bars on all tracks, for an agent.

import { countCutCopies } from "../session/barEditing.ts";
import { copyOfBars } from "../song/barCommands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import type { BarRange } from "../editor/geometry.ts";
import { countOf } from "./edit.ts";
import type { Edit } from "./edit.ts";
import { barRange } from "./positions.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";

/** Add empty bars. */
export function insertBars(song: Song, { bar, count = 1 }: ToolArgs<"insert_bars">): Edit {
  checkPlace(bar, song.bars + 1);
  return barEdit(song, { type: "insertBars", bar: bar - 1, bars: count }, `added ${countOf(count, "bar")} at bar ${bar}`);
}

/** Take bars out of the song. */
export function removeBars(song: Song, args: ToolArgs<"remove_bars">): Edit {
  const range = barRange(song, args);
  const bars = range.to - range.from;
  return barEdit(song, { type: "removeBars", bar: range.from, bars }, `removed ${barsText(range)}`, range);
}

/** Move bars to another place. */
export function moveBars(song: Song, args: ToolArgs<"move_bars">): Edit {
  const range = barRange(song, args);
  const bars = range.to - range.from;
  checkPlace(args.new_bar, song.bars - bars + 1);
  const command = { type: "moveBars", bar: range.from, bars, toBar: args.new_bar - 1 } as const;
  return barEdit(song, command, `moved ${barsText(range)} to bar ${args.new_bar}`);
}

/** Copy bars to another place. */
export function copyBars(song: Song, args: ToolArgs<"copy_bars">, newId: () => string): Edit {
  const { new_bar: newBar, replace = false } = args;
  const range = barRange(song, args);
  checkPlace(newBar, song.bars + 1);
  const bar = newBar - 1;
  const clip = copyOfBars(song, range.from, range.to - range.from);
  const command = { type: "pasteBars", bar, clip, id: newId(), replace } as const;
  const replaced = replace ? { from: bar, to: bar + clip.bars } : undefined;
  return barEdit(song, command, `copied ${barsText(range)} to bar ${newBar}`, replaced);
}

/**
 * Make the edit for a command, with an answer that tells the new length, and if copies of
 * sections were cut.
 *
 * @param removed - The bars that go away on purpose.
 */
function barEdit(song: Song, command: SongCommand, text: string, removed?: BarRange): Edit {
  return {
    commands: [command],
    answer: (changed) => {
      const cut = countCutCopies(song, changed, removed);
      const hint = `The change cut ${cut === 1 ? "1 copy of a section" : `${cut} copies of sections`}. The notes there are now free notes.`;
      return { bars: changed.bars, ...(cut > 0 && { hint }) };
    },
    text,
  };
}

/** Make sure that bars can go to a place. The errors of the commands count bars from 0. */
function checkPlace(bar: number, last: number): void {
  if (bar > last) throw new ToolError(`The bars cannot go to bar ${bar}. The last possible place is bar ${last}.`);
}

/** Name some bars for the user, for example "bar 3" or "bars 3 to 4". */
function barsText({ from, to }: BarRange): string {
  return to - from === 1 ? `bar ${to}` : `bars ${from + 1} to ${to}`;
}
