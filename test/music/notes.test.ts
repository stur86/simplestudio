// Tests pitch arithmetic: MIDI pitch to frequency, and MIDI pitch to note name.
import { describe, expect, test } from "bun:test";
import { midiToFreq, noteName, parseNoteName, parsePitch } from "../../src/music/notes.ts";

describe("midiToFreq", () => {
  test("gives 440 Hz for A4 (69)", () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
  });

  test("gives half the frequency one octave lower (57)", () => {
    expect(midiToFreq(57)).toBeCloseTo(220, 6);
  });

  test("gives 261.6256 Hz for C4 (60), within 0.001", () => {
    expect(Math.abs(midiToFreq(60) - 261.6256)).toBeLessThan(0.001);
  });

  test("does not round a fractional pitch (69.5)", () => {
    // A quarter tone above A4: 440 * 2 ** (1 / 24).
    expect(midiToFreq(69.5)).toBeCloseTo(452.8929841, 6);
  });

  test("accepts pitches outside the MIDI range 0..127", () => {
    // Six octaves below A4, and five octaves above it.
    expect(midiToFreq(-3)).toBeCloseTo(6.875, 6);
    expect(midiToFreq(129)).toBeCloseTo(14080, 6);
  });
});

describe("noteName", () => {
  test("names each of the 12 notes in an octave, with the ♯ sign (U+266F)", () => {
    const names = Array.from({ length: 12 }, (_, i) => noteName(60 + i));
    expect(names).toEqual([
      "C4", "C\u266F4", "D4", "D\u266F4", "E4", "F4",
      "F\u266F4", "G4", "G\u266F4", "A4", "A\u266F4", "B4",
    ]);
  });

  test("changes the octave number between B and C", () => {
    expect(noteName(59)).toBe("B3");
    expect(noteName(11)).toBe("B-1");
    expect(noteName(12)).toBe("C0");
  });

  test("names the lowest pitch (0) C-1", () => {
    expect(noteName(0)).toBe("C-1");
  });

  test("names the highest pitch (127) G9", () => {
    expect(noteName(127)).toBe("G9");
  });

  test.each([-1, 128, 60.5, NaN])("throws RangeError for %p", (pitch) => {
    expect(() => noteName(pitch)).toThrow(RangeError);
  });
});

describe("parsePitch", () => {
  test("reads the names that noteName gives", () => {
    for (let pitch = 0; pitch <= 127; pitch++) expect(parsePitch(noteName(pitch))).toBe(pitch);
  });

  test.each([
    ["c4", 60],
    [" F#3 ", 54],
    ["Bb2", 46],
    ["B♭2", 46],
    ["bb2", 46],
    ["Cb4", 59],
    ["B#4", 72],
    ["E#4", 65],
    ["C-1", 0],
  ])("reads %p", (text, pitch) => {
    expect(parsePitch(text)).toBe(pitch);
  });

  test.each(["", "4", "H4", "C", "C##4", "C10", "G#9", "Cb-1", "C4x"])("refuses %p", (text) => {
    expect(parsePitch(text)).toBeNull();
  });
});

test("parseNoteName reads a name without an octave", () => {
  expect(["C", "f#", "Bb", "Cb", "B#", "H", "C4", ""].map(parseNoteName)).toEqual([
    0, 6, 10, 11, 0, null, null, null,
  ]);
});
