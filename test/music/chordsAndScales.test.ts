// Tests the lists of chords and scales.
import { describe, expect, test } from "bun:test";
import { CHORD_GROUPS, getChord, SINGLE_NOTE } from "../../src/music/chords.ts";
import { findScaleType, SCALE_GROUPS } from "../../src/music/scales.ts";

const CHORDS = CHORD_GROUPS.flatMap(({ chords }) => chords);
const SCALES = SCALE_GROUPS.flatMap(({ scales }) => scales);

/** Check that steps begin at the root and go up. */
function expectRising(steps: readonly number[]): void {
  expect(steps[0]).toBe(0);
  expect([...steps].sort((a, b) => a - b)).toEqual([...steps]);
  expect(new Set(steps).size).toBe(steps.length);
}

describe("chords and scales", () => {
  test.each([
    ["chord", [SINGLE_NOTE, ...CHORDS]],
    ["scale", SCALES],
  ])("each %s has its own id and name, and steps that go up from the root", (_, items) => {
    for (const { steps } of items) expectRising(steps);
    expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
    expect(new Set(items.map(({ name }) => name)).size).toBe(items.length);
    // Two equal lists of steps would be the same item with two names.
    expect(new Set(items.map(({ steps }) => steps.join())).size).toBe(items.length);
  });

  test("a scale is in one octave, and the pentatonic ones have five notes", () => {
    for (const { steps } of SCALES) expect(Math.max(...steps)).toBeLessThan(12);
    const pentatonic = SCALE_GROUPS.find(({ name }) => name === "Pentatonic")!.scales;
    for (const { steps } of pentatonic) expect(steps).toHaveLength(5);
  });

  test("an item is found by its id", () => {
    expect(getChord("minor-7").steps).toEqual([0, 3, 7, 10]);
    expect(getChord("unknown")).toBe(SINGLE_NOTE);
    expect(findScaleType("minor-pentatonic")?.steps).toEqual([0, 3, 5, 7, 10]);
    expect(findScaleType("unknown")).toBeUndefined();
  });
});
