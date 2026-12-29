// Tests the order of chords and scales, by a scale or chord, by a melody, and by use.
import { describe, expect, test } from "bun:test";
import { CHORDS } from "../../src/music/chordFinder.ts";
import { chordName, getChord } from "../../src/music/chords.ts";
import type { KeyChord } from "../../src/music/chords.ts";
import { CHORD_USAGE, rankChords, rankScales, SCALE_USAGE } from "../../src/music/harmonyRank.ts";
import type { MelodyNote } from "../../src/music/melody.ts";
import { SCALE_GROUPS, scaleName } from "../../src/music/scales.ts";
import type { KeyScale } from "../../src/music/scales.ts";

const C_MAJOR = { root: 0, type: "major" };
const A_MINOR = { root: 9, chord: getChord("minor") };
/** A melody of notes with one step each. */
const line = (...pitches: number[]): MelodyNote[] => pitches.map((pitch, start) => ({ pitch, start, length: 1 }));

function chords(scale: KeyScale | null, melody: MelodyNote[] = [], root: number | null = null, types = CHORD_USAGE) {
  return rankChords(scale, melody, { types: new Set(types), root });
}
function scales(chord: KeyChord | null, melody: MelodyNote[] = [], root: number | null = null, types = SCALE_USAGE) {
  return rankScales(chord, melody, { types: new Set(types), root });
}
const chordNames = (...args: Parameters<typeof chords>) => chords(...args).map(({ item }) => chordName(item));
const scaleNames = (...args: Parameters<typeof scales>) => scales(...args).map(({ item }) => scaleName(item));

test("the order of use has each kind of scale and chord one time", () => {
  expect([...SCALE_USAGE].sort()).toEqual(SCALE_GROUPS.flatMap((group) => group.scales.map(({ id }) => id)).sort());
  expect([...CHORD_USAGE].sort()).toEqual(CHORDS.map(({ id }) => id).sort());
});

test("with nothing to compare, the most used come first", () => {
  expect(chordNames(null, [], 0).slice(0, 4)).toEqual(["C", "Cm", "C7", "Cm7"]);
  expect(scaleNames(null, [], 0).slice(0, 3)).toEqual(["C major", "C minor", "C minor pentatonic"]);
  expect(chords(null, [], 0)[0]!.match).toBeNull();
});

describe("chords for a scale", () => {
  test("those with only notes of the scale come first, the usual ones before the others", () => {
    expect(chordNames(C_MAJOR).slice(0, 7)).toEqual(["C", "F", "G", "Dm", "Am", "Em", "G7"]);
  });

  test("a chord tells its match and its notes outside", () => {
    const d = chords(C_MAJOR).find(({ item }) => chordName(item) === "D")!;
    expect(d.outside).toEqual([6]);
    expect(d.match).toBeCloseTo(2 / 3);
  });

  test("symmetric chords are there only one time for the same notes", () => {
    const names = chordNames(C_MAJOR);
    expect(names.filter((name) => name.endsWith(" aug"))).toHaveLength(4);
    expect(names.filter((name) => name.endsWith("dim7"))).toHaveLength(3);
    expect(names).toHaveLength((CHORDS.length - 2) * 12 + 7);
  });

  test("the filter limits the kinds and the root", () => {
    expect(chordNames(C_MAJOR, [], 2, ["major", "minor"])).toEqual(["Dm", "D"]);
  });
});

describe("scales for a chord", () => {
  test("those on its root come first, then the others that contain it, by use", () => {
    const names = scaleNames(A_MINOR);
    expect(names.slice(0, 2)).toEqual(["A minor", "A minor pentatonic"]);
    const others = names.filter((name) => !name.startsWith("A "));
    expect(others.slice(0, 3).sort()).toEqual(["C major", "F major", "G major"]);
  });

  test("a scale without a note of the chord is after all that contain it", () => {
    const all = scales(A_MINOR);
    const major = all.findIndex(({ item }) => scaleName(item) === "A major");
    expect(all[major]!.outside).toEqual([0]);
    expect(all.slice(major).every(({ match }) => match! < 1)).toBe(true);
  });
});

describe("a melody", () => {
  test("its last note decides between scales with the same notes", () => {
    const notes = [60, 62, 64, 65, 67, 69, 71];
    expect(scaleNames(null, line(...notes, 72))[0]).toBe("C major");
    expect(scaleNames(null, line(...notes, 69))[0]).toBe("A minor");
    expect(scaleNames(null, line(...notes, 62))[0]).toBe("D dorian");
  });

  test("long notes count more", () => {
    const melody = [{ pitch: 60, start: 0, length: 3 }, { pitch: 61, start: 3, length: 1 }];
    const c = chords(null, melody).find(({ item }) => chordName(item) === "C")!;
    expect(c.melodyShare).toBe(0.75);
    expect(c.match).toBe(0.75);
  });

  test("the chord with its notes comes first, the usual one if several have them", () => {
    expect(chordNames(null, line(69, 72, 76))[0]).toBe("Am");
    expect(chordNames(null, line(67, 71, 74, 77))[0]).toBe("G7");
  });

  test("the match is the mean of the scale and the melody", () => {
    const d = chords(C_MAJOR, line(62, 60)).find(({ item }) => chordName(item) === "D")!;
    expect(d.match).toBeCloseTo((2 / 3 + 1 / 2) / 2);
    expect(chordNames(C_MAJOR, line(64, 67, 71))[0]).toBe("Em");
  });
});
