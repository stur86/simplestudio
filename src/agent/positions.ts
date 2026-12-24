// Bars and beats for an agent, and the ticks of a song. Both count from 1 for an agent, as
// on the screen.

import type { BarRange } from "../editor/geometry.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { ToolError } from "./toolError.ts";

/** Convert a place to ticks from the start of the song. */
export function tickAt(song: Song, bar: number, beat: number): number {
  if (bar > song.bars) {
    throw new ToolError(`The song has ${song.bars} bars, so there is no bar ${bar}.`);
  }
  if (beat >= song.beatsPerBar + 1) {
    throw new ToolError(`A bar has ${song.beatsPerBar} beats, so beat ${beat} is in a later bar.`);
  }
  return (bar - 1) * barTicks(song) + Math.round((beat - 1) * TICKS_PER_BEAT);
}

/** Convert ticks to a bar and a beat. */
export function placeAt(song: Song, tick: number): { bar: number; beat: number } {
  const bar = Math.floor(tick / barTicks(song));
  return { bar: bar + 1, beat: 1 + beatsOf(tick - bar * barTicks(song)) };
}

/** Convert a length in beats to ticks: at least one. */
export function ticksOf(beats: number): number {
  return Math.max(1, Math.round(beats * TICKS_PER_BEAT));
}

/** Convert a number of ticks to beats. Three decimals are sufficient to convert it back. */
export function beatsOf(ticks: number): number {
  return Number((ticks / TICKS_PER_BEAT).toFixed(3));
}

/** Convert the first and the last bar, which are both included. Default: the whole song. */
export function barRange(song: Song, range: { from_bar?: number; to_bar?: number }): BarRange {
  const { from_bar: from = 1, to_bar: to = song.bars } = range;
  if (from > song.bars || to > song.bars) {
    throw new ToolError(`The song has only ${song.bars} bars.`);
  }
  if (from > to) throw new ToolError("The first bar is after the last bar.");
  return { from: from - 1, to };
}
