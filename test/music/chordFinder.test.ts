// Tests the search for chords that contain a note.
import { describe, expect, test } from "bun:test";
import { findChords, roleInChord } from "../../src/music/chordFinder.ts";
import { chordName, getChord } from "../../src/music/chords.ts";
import { findScaleType, SCALE_GROUPS } from "../../src/music/scales.ts";

const E4 = 64;
const names = (pitch: number, scale: Parameters<typeof findChords>[1], group = 0) =>
  findChords(pitch, scale)[group]?.chords.map(chordName) ?? [];

describe("findChords", () => {
  test("in a scale, usual chords near the root of the scale come first", () => {
    expect(names(E4, { root: 0, type: "major" }).slice(0, 3)).toEqual(["C", "Am", "Em"]);
    expect(names(E4, { root: 9, type: "minor" }).slice(0, 3)).toEqual(["Am", "Em", "C"]);
    // The seventh chords follow, and only those with the notes of the scale.
    const sevenths = names(E4, { root: 0, type: "major" }).slice(3, 7);
    expect(sevenths.toSorted()).toEqual(["Am7", "Cmaj7", "Em7", "Fmaj7"]);
  });

  test("the groups count the notes outside the scale, for each scale and note", () => {
    for (const { id: type } of SCALE_GROUPS.flatMap(({ scales }) => scales)) {
      const root = 2;
      const inScale = findScaleType(type)!.steps.map((step) => (step + root) % 12);
      for (let pitch = 60; pitch < 72; pitch++) {
        const groups = findChords(pitch, { root, type });
        for (const { name, chords } of groups) {
          for (const found of chords) {
            const notes = found.chord.steps.map((step) => (found.root + step) % 12);
            expect(notes).toContain(pitch % 12);
            const outside = notes.filter((note) => !inScale.includes(note)).length;
            if (name === "In the scale") expect(outside).toBe(0);
            else if (name !== "More") expect(outside).toBe(1);
            else expect(outside).toBeGreaterThan(0);
          }
        }
        const all = groups.flatMap(({ chords }) => chords.map(chordName));
        expect(new Set(all).size).toBe(all.length);
      }
    }
  });

  test("a note outside the scale has no chord in it", () => {
    expect(findChords(61, { root: 0, type: "major" })[0]!.name).toBe("One note outside the scale");
  });

  test("without a scale, major and minor chords come first", () => {
    expect(names(E4, null).slice(0, 6).toSorted()).toEqual(["A", "Am", "C", "C♯m", "E", "Em"]);
    expect(findChords(E4, null).map(({ isExtra }) => isExtra)).toEqual([false, true]);
  });
});

test("roleInChord names what a note is in a chord", () => {
  const role = (root: number, id: string, pitch: number) => roleInChord({ root, chord: getChord(id) }, pitch);
  expect(role(0, "major", E4)).toBe("third");
  expect(role(9, "minor", E4)).toBe("fifth");
  expect(role(2, "add-9", E4)).toBe("ninth");
  expect(role(0, "major-6", 69)).toBe("sixth");
  expect(role(0, "diminished-7", 69)).toBe("seventh");
  expect(role(5, "major", E4)).toBeNull();
});
