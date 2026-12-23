// The place in a roll that is under a pointer.

import { fractionToTick } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import type { PitchWindow } from "./trackView.ts";

/** A place in a roll. It can be outside the visible part. */
export interface RollPoint {
  /** Ticks from the start of the song, not rounded to a grid. */
  tick: number;
  pitch: number;
}

/** What a roll shows. */
export interface RollView {
  range: BarRange;
  /** Length of one bar in ticks. */
  barTicks: number;
  pitches: PitchWindow;
}

/** Find the tick and the pitch under a pointer. */
export function pointAt(
  surface: Element,
  pointer: { clientX: number; clientY: number },
  { range, barTicks, pitches }: RollView,
): RollPoint {
  const { left, top, width, height } = surface.getBoundingClientRect();
  const rowCount = pitches.high - pitches.low + 1;
  // A surface without a size has no positions; its first tick and row are the best guess.
  const fraction = width > 0 ? (pointer.clientX - left) / width : 0;
  const row = height > 0 ? Math.floor(((pointer.clientY - top) * rowCount) / height) : 0;
  return {
    tick: withoutFloatError(fractionToTick(fraction, range, barTicks)),
    pitch: pitches.high - row,
  };
}

/** Move a point to the nearest place that the roll shows. */
export function clampPoint(point: RollPoint, { range, barTicks, pitches }: RollView): RollPoint {
  return {
    tick: Math.min(range.to * barTicks, Math.max(range.from * barTicks, point.tick)),
    pitch: Math.min(pitches.high, Math.max(pitches.low, point.pitch)),
  };
}

/** Remove the error of a division, because 11.999999999 would snap down to the wrong step. */
function withoutFloatError(tick: number): number {
  return Math.round(tick * 1e6) / 1e6;
}
