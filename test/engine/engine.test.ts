// Tests checkNote: which notes and start times are accepted, and which are rejected.
import { describe, expect, test } from "bun:test";
import { checkNote } from "../../src/engine/engine.ts";

const VALID = { pitch: 60, velocity: 0.5 };

describe("checkNote", () => {
  test.each([0, 127])("accepts the limit pitch %p", (pitch) => {
    expect(checkNote({ ...VALID, pitch })).toBeUndefined();
  });

  test.each([0, 1])("accepts the limit velocity %p", (velocity) => {
    expect(checkNote({ ...VALID, velocity })).toBeUndefined();
  });

  // A past time is legal: the engine plays the note now.
  test.each([0, 1.5, -1])("accepts the finite time %p", (when) => {
    expect(checkNote(VALID, when)).toBeUndefined();
  });

  test.each([-1, 128, 60.5, NaN, Infinity])("throws RangeError for pitch %p", (pitch) => {
    expect(() => checkNote({ ...VALID, pitch })).toThrow(RangeError);
  });

  test.each([-0.01, 1.01, NaN])("throws RangeError for velocity %p", (velocity) => {
    expect(() => checkNote({ ...VALID, velocity })).toThrow(RangeError);
  });

  test.each([NaN, Infinity, -Infinity])("throws RangeError for time %p", (when) => {
    expect(() => checkNote(VALID, when)).toThrow(RangeError);
  });
});
