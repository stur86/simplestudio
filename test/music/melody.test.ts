// Tests the melody of the harmony navigator: one note at a time.
import { expect, test } from "bun:test";
import { noteAt, shareOn, withNote } from "../../src/music/melody.ts";

const long = { pitch: 60, start: 0, length: 4 };
const next = { pitch: 64, start: 4, length: 2 };

test("a new note ends the one before it and replaces those under it", () => {
  const note = { pitch: 67, start: 2, length: 3 };
  expect(withNote([long, next], note)).toEqual([{ ...long, length: 2 }, note]);
  expect(withNote([next], long)).toEqual([long, next]);
});

test("noteAt finds the note that sounds at a step", () => {
  expect(noteAt([long, next], 3)).toBe(long);
  expect(noteAt([long, next], 4)).toBe(next);
  expect(noteAt([long, next], 6)).toBeUndefined();
});

test("shareOn counts the time in each octave", () => {
  expect(shareOn([long, { ...next, pitch: 72 }], [0])).toBe(1);
  expect(shareOn([long, next], [4])).toBeCloseTo(1 / 3);
  expect(shareOn([], [0])).toBe(0);
});
