// Positions on the screen from musical time, and back. Horizontal positions are
// fractions of the width of a view, so the code does not depend on pixels.

/** The bars that a view shows: from `from` up to, but not including, `to`. */
export interface BarRange {
  /** First bar, integer from 0. */
  from: number;
  /** At least `from + 1`. */
  to: number;
}

/** Name of a note grid. "1/8T" is the triplet of eighths. */
export type GridId = "1/4" | "1/8" | "1/16" | "1/8T";

/** Length of one grid step in ticks. */
export const GRIDS: Record<GridId, number> = { "1/4": 24, "1/8": 12, "1/16": 6, "1/8T": 8 };

/** Pitches that a roll always shows: the keys of a piano, A0 to C8. */
const DEFAULT_ROLL = { low: 21, high: 108 };

/** Give the number of bars in a range. */
function rangeLength(range: BarRange): number {
  return range.to - range.from;
}

/** Limit a value to `min`..`max`. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Move a tick to a multiple of the grid step. "round" moves halves up. */
export function snapTick(tick: number, grid: number, mode: "floor" | "round"): number {
  // Math.round can give -0 for a small negative tick. Math.floor does not.
  const shifted = mode === "round" ? tick + grid / 2 : tick;
  return Math.floor(shifted / grid) * grid;
}

/** Give the position of a tick in a range: 0 is its start, 1 its end. Not clamped. */
export function tickToFraction(tick: number, range: BarRange, barTicks: number): number {
  return (tick - range.from * barTicks) / (rangeLength(range) * barTicks);
}

/** Give the tick at a position in a range. Not rounded. */
export function fractionToTick(fraction: number, range: BarRange, barTicks: number): number {
  return (range.from + fraction * rangeLength(range)) * barTicks;
}

/** Move a range into a song of `bars` bars. It keeps its length if possible. */
export function clampRange(range: BarRange, bars: number): BarRange {
  const length = clamp(Math.round(rangeLength(range)), 1, bars);
  const from = clamp(Math.floor(range.from), 0, bars - length);
  return { from, to: from + length };
}

/** Show half as many bars, from the same first bar. */
export function zoomIn(range: BarRange, bars: number): BarRange {
  const length = Math.ceil(rangeLength(range) / 2);
  return clampRange({ from: range.from, to: range.from + length }, bars);
}

/** Show twice as many bars, around the same centre. */
export function zoomOut(range: BarRange, bars: number): BarRange {
  const length = rangeLength(range);
  // Half of the added bars go before the range, so that the centre stays.
  const from = Math.floor(range.from - length / 2);
  return clampRange({ from, to: from + 2 * length }, bars);
}

/**
 * Zoom around a place in the view, which stays where it is.
 *
 * @param songBars - Length of the song in bars.
 * @param fraction - The place: 0 is the left edge, 1 the right edge.
 */
export function zoomAt(
  range: BarRange,
  songBars: number,
  fraction: number,
  direction: "in" | "out",
): BarRange {
  const length = rangeLength(range);
  const newLength = direction === "in" ? Math.ceil(length / 2) : length * 2;
  const position = range.from + fraction * length;
  const from = Math.round(position - fraction * newLength);
  return clampRange({ from, to: from + newLength }, songBars);
}

/**
 * Decide which bars to show during the playback. The view goes on by its full length,
 * so that the notes stand still while the user reads them.
 *
 * @param before - The position a moment ago, in bars; null at the start of the playback.
 * @param now - The present position in bars.
 * @param songBars - Length of the song in bars.
 * @returns Null if the view must stay. It also stays if the position was not visible
 *   before: then the user moved the view away.
 */
export function followRange(
  range: BarRange,
  before: number | null,
  now: number,
  songBars: number,
): BarRange | null {
  const isVisible = (bar: number) => bar >= range.from && bar < range.to;
  if (isVisible(now) || (before !== null && !isVisible(before))) return null;
  const from = Math.floor(now);
  return clampRange({ from, to: from + rangeLength(range) }, songBars);
}

/**
 * Move a range only as far as necessary to show some bars. It becomes longer only if
 * they do not fit in it.
 *
 * @param bars - The part of these bars that is outside the song is ignored.
 * @param songBars - Length of the song in bars.
 * @returns The same object if there is nothing to do.
 */
export function revealRange(range: BarRange, bars: BarRange, songBars: number): BarRange {
  const from = Math.max(0, bars.from);
  const to = Math.min(songBars, bars.to);
  const isEmpty = from >= to;
  const isVisible = range.from <= from && to <= range.to;
  if (isEmpty || isVisible) return range;

  const length = Math.max(rangeLength(range), to - from);
  const newFrom = from < range.from ? from : to - length;
  return clampRange({ from: newFrom, to: newFrom + length }, songBars);
}

/** Give the lowest and highest pitch that a roll must show for these notes. */
export function rollPitches(notes: { pitch: number }[]): { low: number; high: number } {
  let { low, high } = DEFAULT_ROLL;
  for (const { pitch } of notes) {
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
  }
  return { low, high };
}
