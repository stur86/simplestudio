// Tests of the editor geometry: grid snap, tick positions, bar ranges and roll pitches.

import { describe, expect, test } from "bun:test";
import {
  type BarRange,
  clampRange,
  followRange,
  fractionToTick,
  GRIDS,
  revealRange,
  rollPitches,
  snapTick,
  tickToFraction,
  zoomAt,
  zoomIn,
  zoomOut,
  zoomOutFully,
} from "../../src/editor/geometry.ts";

/** Ticks in a bar of 4 beats. */
const BAR = 96;

/** Make a frozen range, so that a function that changes its argument fails. */
function bars(from: number, to: number): BarRange {
  return Object.freeze({ from, to });
}

/** Make notes from their pitches. */
function notes(...pitches: number[]): { pitch: number }[] {
  return pitches.map((pitch) => ({ pitch }));
}

describe("snapTick", () => {
  test.each(Object.entries(GRIDS))("floor goes to the grid step at or before the tick: %s", (_id, grid) => {
    expect(snapTick(0, grid, "floor")).toBe(0);
    expect(snapTick(grid - 1, grid, "floor")).toBe(0);
    expect(snapTick(5 * grid, grid, "floor")).toBe(5 * grid);
    expect(snapTick(6 * grid - 1, grid, "floor")).toBe(5 * grid);
  });

  test.each(Object.entries(GRIDS))("round goes to the nearest grid step, halves up: %s", (_id, grid) => {
    const half = grid / 2;
    expect(snapTick(0, grid, "round")).toBe(0);
    expect(snapTick(5 * grid, grid, "round")).toBe(5 * grid);
    expect(snapTick(5 * grid + half - 1, grid, "round")).toBe(5 * grid);
    expect(snapTick(5 * grid + half, grid, "round")).toBe(6 * grid);
    expect(snapTick(5 * grid + half + 1, grid, "round")).toBe(6 * grid);
  });
});

describe("tickToFraction", () => {
  test("gives 0 at the start of the range, 1 at its end, and is linear between them", () => {
    const range = bars(2, 6);
    expect(tickToFraction(2 * BAR, range, BAR)).toBe(0);
    expect(tickToFraction(3 * BAR, range, BAR)).toBeCloseTo(0.25, 10);
    expect(tickToFraction(6 * BAR, range, BAR)).toBe(1);
  });

  test("does not clamp ticks outside the range", () => {
    const range = bars(2, 4);
    expect(tickToFraction(0, range, BAR)).toBeCloseTo(-1, 10);
    expect(tickToFraction(5 * BAR, range, BAR)).toBeCloseTo(1.5, 10);
  });

  test("uses the given bar length, for a range of 1 bar", () => {
    expect(tickToFraction(3 * 48 + 12, bars(3, 4), 48)).toBeCloseTo(0.25, 10);
  });
});

describe("fractionToTick", () => {
  test("gives the first tick of the range at 0 and its end at 1", () => {
    expect(fractionToTick(0, bars(2, 6), BAR)).toBe(2 * BAR);
    expect(fractionToTick(1, bars(2, 6), BAR)).toBe(6 * BAR);
  });

  test("does not round the tick", () => {
    expect(fractionToTick(0.255, bars(1, 2), 50)).toBeCloseTo(62.75, 10);
  });

  test("does not clamp fractions outside 0..1", () => {
    expect(fractionToTick(-0.5, bars(2, 4), BAR)).toBeCloseTo(BAR, 10);
    expect(fractionToTick(1.5, bars(2, 4), BAR)).toBeCloseTo(5 * BAR, 10);
  });

  test("is the inverse of tickToFraction", () => {
    const range = bars(5, 8);
    for (const tick of [0, 5 * 72, 401, 8 * 72, 1000]) {
      expect(fractionToTick(tickToFraction(tick, range, 72), range, 72)).toBeCloseTo(tick, 8);
    }
  });
});

describe("clampRange", () => {
  test.each([
    ["keeps a range that is inside the song", bars(2, 5), 8, bars(2, 5)],
    ["keeps a range that is the full song", bars(0, 8), 8, bars(0, 8)],
    ["moves a range that starts before the song", bars(-2, 1), 8, bars(0, 3)],
    ["moves a range that ends after the song", bars(6, 10), 8, bars(4, 8)],
    ["moves a range that is fully after the song", bars(20, 22), 8, bars(6, 8)],
    ["makes a range that is too long as long as the song", bars(3, 20), 8, bars(0, 8)],
    ["gives the only bar of a song of 1 bar", bars(4, 8), 1, bars(0, 1)],
    ["makes a range at most 32 bars long", bars(10, 90), 256, bars(10, 42)],
  ])("%s", (_name, range, songBars, expected) => {
    expect(clampRange(range, songBars)).toEqual(expected);
  });

  test("gives integers inside the song for a range that is not on whole bars", () => {
    const { from, to } = clampRange(bars(2.5, 5.5), 8);
    expect(Number.isInteger(from)).toBe(true);
    expect(Number.isInteger(to)).toBe(true);
    expect(to - from).toBe(3);
    expect(from).toBeGreaterThanOrEqual(2);
    expect(from).toBeLessThanOrEqual(3);
  });
});

describe("zoomIn", () => {
  test.each([
    ["halves an even length and keeps the first bar", bars(2, 6), 8, bars(2, 4)],
    ["rounds half of an odd length up", bars(2, 7), 8, bars(2, 5)],
    ["halves the full song", bars(0, 32), 32, bars(0, 16)],
    ["keeps a range of 1 bar", bars(7, 8), 8, bars(7, 8)],
  ])("%s", (_name, range, songBars, expected) => {
    expect(zoomIn(range, songBars)).toEqual(expected);
  });
});

describe("zoomOut", () => {
  test.each([
    ["doubles the length around the same centre", bars(6, 10), 16, bars(4, 12)],
    ["rounds the first bar down for an odd length", bars(5, 8), 16, bars(3, 9)],
    ["doubles a range of 1 bar", bars(5, 6), 16, bars(4, 6)],
    ["moves the result into the song at its start", bars(0, 4), 16, bars(0, 8)],
    ["moves the result into the song at its end", bars(12, 16), 16, bars(8, 16)],
    ["shows at most the full song", bars(2, 7), 8, bars(0, 8)],
    ["keeps the full song", bars(0, 8), 8, bars(0, 8)],
    ["shows at most 32 bars, around the same centre", bars(100, 120), 256, bars(94, 126)],
    ["keeps the longest range", bars(100, 132), 256, bars(100, 132)],
    ["keeps the only bar of a song of 1 bar", bars(0, 1), 1, bars(0, 1)],
  ])("%s", (_name, range, songBars, expected) => {
    expect(zoomOut(range, songBars)).toEqual(expected);
  });
});

describe("zoomOutFully", () => {
  test("shows a short song, or 32 bars around the same centre", () => {
    expect(zoomOutFully(bars(4, 6), 16)).toEqual(bars(0, 16));
    expect(zoomOutFully(bars(100, 104), 256)).toEqual(bars(86, 118));
    expect(zoomOutFully(bars(250, 254), 256)).toEqual(bars(224, 256));
  });
});

describe("zoomAt", () => {
  test.each([
    ["in at the left edge keeps the first bar", bars(8, 16), 64, 0, "in", bars(8, 12)],
    ["in at the right edge keeps the end", bars(8, 16), 64, 1, "in", bars(12, 16)],
    ["in at the middle keeps the centre", bars(8, 16), 64, 0.5, "in", bars(10, 14)],
    ["in rounds half of an odd length up", bars(2, 7), 64, 0.5, "in", bars(3, 6)],
    ["in rounds the first bar down to the nearest bar", bars(8, 16), 64, 0.3, "in", bars(9, 13)],
    ["in rounds the first bar up to the nearest bar", bars(8, 16), 64, 0.4, "in", bars(10, 14)],
    ["out at the left edge keeps the first bar", bars(24, 32), 64, 0, "out", bars(24, 40)],
    ["out at the right edge keeps the end", bars(24, 32), 64, 1, "out", bars(16, 32)],
    ["out at the middle keeps the centre", bars(24, 32), 64, 0.5, "out", bars(20, 36)],
    ["out stops at the start of the song", bars(2, 6), 64, 1, "out", bars(0, 8)],
    ["out stops at the end of the song", bars(58, 62), 64, 0, "out", bars(56, 64)],
    ["out shows at most the full song", bars(4, 20), 24, 0.5, "out", bars(0, 24)],
    ["out shows at most 32 bars", bars(20, 44), 64, 0.5, "out", bars(16, 48)],
    ["in keeps a range of 1 bar", bars(5, 6), 64, 0.5, "in", bars(5, 6)],
    ["out doubles a range of 1 bar at its left edge", bars(5, 6), 64, 0, "out", bars(5, 7)],
    ["out doubles a range of 1 bar at its right edge", bars(5, 6), 64, 1, "out", bars(4, 6)],
    ["in halves the full song", bars(0, 32), 32, 0.5, "in", bars(8, 24)],
    ["out keeps the longest range", bars(20, 52), 64, 0, "out", bars(20, 52)],
    ["in keeps the only bar of a song of 1 bar", bars(0, 1), 1, 1, "in", bars(0, 1)],
    ["out keeps the only bar of a song of 1 bar", bars(0, 1), 1, 1, "out", bars(0, 1)],
  ] as [string, BarRange, number, number, "in" | "out", BarRange][])(
    "%s",
    (_name, range, songBars, fraction, direction, expected) => {
      expect(zoomAt(range, songBars, fraction, direction)).toEqual(expected);
    },
  );
});

describe("followRange", () => {
  test.each<[string, number | null, number, BarRange, BarRange | null]>([
    ["stays while the position is visible", 2, 2.5, bars(0, 4), null],
    ["goes on when the position leaves at the end", 3.9, 4.1, bars(0, 4), bars(4, 8)],
    ["goes back when a loop starts again", 5.9, 1, bars(4, 8), bars(1, 5)],
    ["stops at the end of the song", 13.9, 14, bars(10, 14), bars(12, 16)],
    ["shows the position at the start of the playback", null, 9, bars(0, 4), bars(9, 13)],
    ["stays if the user moved the view away", 2, 2.1, bars(8, 12), null],
  ])("%s", (_name, before, now, range, expected) => {
    expect(followRange(range, before, now, 16)).toEqual(expected);
  });
});

describe("revealRange", () => {
  test.each([
    ["the bars are in the range", bars(2, 6), bars(3, 5)],
    ["the bars are exactly the range", bars(2, 6), bars(2, 6)],
    ["the part of the bars that is in the song is visible", bars(12, 16), bars(15, 20)],
    ["the bars are fully after the song", bars(2, 6), bars(16, 18)],
    ["the bars are fully before the song", bars(2, 6), bars(-3, 0)],
    ["there are no bars", bars(4, 8), bars(2, 2)],
  ])("gives the same object if %s", (_name, range, shown) => {
    expect(revealRange(range, shown, 16)).toBe(range);
  });

  test.each([
    ["begins with bars that are before it", bars(8, 12), bars(3, 5), bars(3, 7)],
    ["begins with bars that are partly before it", bars(4, 8), bars(3, 6), bars(3, 7)],
    ["ends with bars that are after it", bars(0, 4), bars(9, 11), bars(7, 11)],
    ["ends with bars that are partly after it", bars(4, 8), bars(6, 9), bars(5, 9)],
    ["becomes as long as bars that do not fit", bars(4, 6), bars(3, 9), bars(3, 9)],
    ["cuts off bars after the song", bars(0, 4), bars(14, 20), bars(12, 16)],
    ["cuts off bars before the song", bars(8, 12), bars(-4, 1), bars(0, 4)],
    ["becomes longer only for the bars in the song", bars(0, 2), bars(13, 30), bars(13, 16)],
  ])("%s", (_name, range, shown, expected) => {
    expect(revealRange(range, shown, 16)).toEqual(expected);
  });
});

describe("rollPitches", () => {
  test.each([
    ["gives 21..108 without notes", notes(), 21, 108],
    ["gives 21..108 when the notes are inside or on its limits", notes(60, 108, 21), 21, 108],
    ["goes down to the lowest note", notes(40, 12, 20), 12, 108],
    ["goes up to the highest note", notes(109, 120, 60), 21, 120],
    ["goes to both ends of the pitch limits", notes(127, 0), 0, 127],
  ])("%s", (_name, input, low, high) => {
    expect(rollPitches(input)).toEqual({ low, high });
  });
});
