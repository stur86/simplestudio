// Tests for the control limits and arpeggio patterns in the instrument model.
// The exact values also prove that each min < max and each pattern starts with 0.
import { describe, expect, test } from "bun:test";
import {
  ARPEGGIOS,
  CONTROL_LIMITS,
  type ArpeggioName,
  type NumericControl,
} from "../../src/instruments/model.ts";

const limits: [NumericControl, number, number][] = [
  ["attack", 0.001, 4],
  ["decay", 0.005, 8],
  ["sustain", 0, 1],
  ["release", 0.005, 8],
  ["brightness", -1, 1],
  ["vibratoDepth", 0, 2],
  ["vibratoRate", 0.5, 12],
  ["vibratoDelay", 0, 3],
  ["arpeggioRate", 1, 40],
];

const patterns: [ArpeggioName, number[]][] = [
  ["off", [0]],
  ["octave", [0, 12]],
  ["fifth", [0, 7]],
  ["major", [0, 4, 7]],
  ["minor", [0, 3, 7]],
  ["sus4", [0, 5, 7]],
];

describe("CONTROL_LIMITS", () => {
  test.each(limits)("%s goes from %d to %d", (control, min, max) => {
    expect(CONTROL_LIMITS[control]).toEqual({ min, max });
  });

  test("has a range for each numeric control and no other", () => {
    expect(Object.keys(CONTROL_LIMITS).sort()).toEqual(limits.map(([control]) => control).sort());
  });
});

describe("ARPEGGIOS", () => {
  test.each(patterns)("%s has the correct semitones in order", (name, semitones) => {
    expect(ARPEGGIOS[name]).toEqual(semitones);
  });

  test("has a pattern for each arpeggio name and no other", () => {
    expect(Object.keys(ARPEGGIOS).sort()).toEqual(patterns.map(([name]) => name).sort());
  });
});
