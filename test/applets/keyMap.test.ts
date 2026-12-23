// Tests keyMap: the two piano rows of the computer keyboard, other keys, and the pitch limits.
import { describe, expect, test } from "bun:test";
import { pitchForKey } from "../../src/applets/keyMap.ts";

const BASE = 48;

/** Keys in pitch order. The index is the offset from the first key of the row. */
const LOWER_ROW = [
  "KeyZ", "KeyS", "KeyX", "KeyD", "KeyC", "KeyV", "KeyG",
  "KeyB", "KeyH", "KeyN", "KeyJ", "KeyM", "Comma",
];
const UPPER_ROW = [
  "KeyQ", "Digit2", "KeyW", "Digit3", "KeyE", "KeyR", "Digit5",
  "KeyT", "Digit6", "KeyY", "Digit7", "KeyU", "KeyI",
];

describe("pitchForKey", () => {
  test.each(LOWER_ROW.map((code, offset) => [code, offset] as const))(
    "lower row: %s is %i semitones above the base pitch",
    (code, offset) => {
      expect(pitchForKey(code, BASE)).toBe(BASE + offset);
    },
  );

  test.each(UPPER_ROW.map((code, index) => [code, index + 12] as const))(
    "upper row: %s is %i semitones above the base pitch",
    (code, offset) => {
      expect(pitchForKey(code, BASE)).toBe(BASE + offset);
    },
  );

  // "z" is a `key` value, not a `code`. "constructor" finds a bad object lookup.
  test.each(["KeyA", "Digit4", "Space", "z", "", "constructor"])(
    "gives null for the other key %p",
    (code) => {
      expect(pitchForKey(code, BASE)).toBeNull();
    },
  );

  test("gives 127 but not 128 at the upper limit", () => {
    expect(pitchForKey("KeyU", 104)).toBe(127);
    expect(pitchForKey("KeyI", 104)).toBeNull();
  });

  test("gives 0 but not -1 at the lower limit", () => {
    expect(pitchForKey("KeyZ", 0)).toBe(0);
    expect(pitchForKey("KeyZ", -1)).toBeNull();
  });
});
