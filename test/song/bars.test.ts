// Tests of the commands that insert, remove, move and paste bars.
import { describe, expect, test } from "bun:test";
import { copyOfBars, nextPlaceOfBars } from "../../src/song/barCommands.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { chordsOfTrack, flattenSong } from "../../src/song/query.ts";
import { trackWith } from "./build.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

const BAR = 96;
const run = (song: Song, ...commands: SongCommand[]) => {
  const result = commands.reduce((before, command) => applyCommand(deepFreeze(before), command), song);
  expectValidSong(result);
  return result;
};
const note = (id: string, pitch: number, start: number, length = 24) => ({ id, pitch, start, length, velocity: 0.5 });

/**
 * 8 bars. "lead" plays the pitch 60 + bar at the start of each bar. Bars 2 and 3 are the section "s",
 * with a linked copy in bars 4 and 5. "ch" has a chord in bars 0 and 7, "dr" has a hit in bar 1.
 */
const SONG = run(
  createSong({ bars: 8 }),
  ...trackWith("lead", "kick"),
  { type: "addChordTrack", trackId: "ch", instrumentId: "lead" },
  { type: "addDrumTrack", trackId: "dr", rows: [{ instrumentId: "lead", pitch: 40 }, { instrumentId: "lead", pitch: 41 }] },
  { type: "addNotes", trackId: "lead", notes: [0, 1, 2, 3, 6, 7].map((bar) => note(`n${bar}`, 60 + bar, bar * BAR)) },
  { type: "addNotes", trackId: "dr", notes: [note("d1", 1, BAR)] },
  { type: "createSection", sectionId: "s", placementId: "p1", trackIds: ["lead"], bar: 2, bars: 2 },
  { type: "placeSection", placementId: "p2", sectionId: "s", bar: 4 },
  { type: "setChord", trackId: "ch", bar: 0, chord: { pitch: 48, type: "major" } },
  { type: "setChord", trackId: "ch", bar: 7, chord: { pitch: 55, type: "major" } },
);

/** The pitch in each bar on "lead", as "bar:pitch". */
const lead = (song: Song) =>
  flattenSong(song).filter(({ trackId }) => trackId === "lead").map(({ start, pitch }) => `${start / BAR}:${pitch}`).join(" ");
const places = (song: Song) => song.placements.map(({ sectionId, bar }) => `${sectionId}@${bar}`);
const chordBars = (song: Song) => chordsOfTrack(song, "ch").map(({ bar }) => bar);

test("the test song", () => {
  expect(lead(SONG)).toBe("0:60 1:61 2:62 3:63 4:62 5:63 6:66 7:67");
});

describe("insertBars", () => {
  test("moves all that comes later, on all tracks, and keeps the links", () => {
    const song = run(SONG, { type: "insertBars", bar: 1, bars: 2 });
    expect(song.bars).toBe(10);
    expect(lead(song)).toBe("0:60 3:61 4:62 5:63 6:62 7:63 8:66 9:67");
    expect(places(song)).toEqual(["s@4", "s@6"]);
    expect(chordBars(song)).toEqual([0, 9]);
    expect(song.tracks[2]!.notes[0]!.start).toBe(3 * BAR);
  });

  test("in a copy of a section, only that copy becomes free notes", () => {
    const song = run(SONG, { type: "insertBars", bar: 5, bars: 1 });
    expect(lead(song)).toBe("0:60 1:61 2:62 3:63 4:62 6:63 7:66 8:67");
    expect(places(song)).toEqual(["s@2"]);
  });

  test("at the start and at the end", () => {
    expect(chordBars(run(SONG, { type: "insertBars", bar: 0, bars: 1 }))).toEqual([1, 8]);
    expect(chordBars(run(SONG, { type: "insertBars", bar: 8, bars: 1 }))).toEqual([0, 7]);
  });

  test("a note does not sound into the new bars", () => {
    const long = run(SONG, { type: "addNotes", trackId: "lead", notes: [note("x", 30, 0, 2 * BAR)] });
    const song = run(long, { type: "insertBars", bar: 1, bars: 1 });
    expect(flattenSong(song).find(({ noteId }) => noteId === "x")!.length).toBe(BAR);
  });

  test("refuses a song that is too long, and a place outside the song", () => {
    expect(() => applyCommand(SONG, { type: "insertBars", bar: 0, bars: 250 })).toThrow("from 1 to 256");
    expect(() => applyCommand(SONG, { type: "insertBars", bar: 9, bars: 1 })).toThrow();
  });
});

describe("removeBars", () => {
  test("removes the content, and a section with its last copy", () => {
    const one = run(SONG, { type: "removeBars", bar: 2, bars: 2 });
    expect(lead(one)).toBe("0:60 1:61 2:62 3:63 4:66 5:67");
    expect(places(one)).toEqual(["s@2"]);
    const none = run(one, { type: "removeBars", bar: 1, bars: 4 });
    expect(lead(none)).toBe("0:60 1:67");
    expect(none.sections).toEqual([]);
    expect(chordBars(none)).toEqual([0, 1]);
  });

  test("keeps the other bars of a cut copy as free notes", () => {
    const song = run(SONG, { type: "removeBars", bar: 3, bars: 1 });
    expect(lead(song)).toBe("0:60 1:61 2:62 3:62 4:63 5:66 6:67");
    expect(places(song)).toEqual(["s@3"]);
  });

  test("refuses to remove all bars", () => {
    expect(() => applyCommand(SONG, { type: "removeBars", bar: 0, bars: 8 })).toThrow("at least one bar");
  });
});

describe("moveBars", () => {
  test("later and earlier are opposites", () => {
    const later = run(SONG, { type: "moveBars", bar: 0, bars: 2, toBar: 4 });
    expect(lead(later)).toBe("0:62 1:63 2:62 3:63 4:60 5:61 6:66 7:67");
    expect(places(later)).toEqual(["s@0", "s@2"]);
    expect(run(later, { type: "moveBars", bar: 4, bars: 2, toBar: 0 })).toEqual(SONG);
  });

  test("to the end, and to the same place", () => {
    expect(lead(run(SONG, { type: "moveBars", bar: 2, bars: 2, toBar: 6 }))).toBe("0:60 1:61 2:62 3:63 4:66 5:67 6:62 7:63");
    expect(applyCommand(SONG, { type: "moveBars", bar: 2, bars: 2, toBar: 2 })).toBe(SONG);
  });

  test("the next place goes past a full section", () => {
    expect(nextPlaceOfBars(SONG, 1, 1, 1)).toBe(3);
    expect(nextPlaceOfBars(SONG, 6, 1, -1)).toBe(4);
    expect(nextPlaceOfBars(SONG, 1, 1, -1)).toBe(0);
    expect(nextPlaceOfBars(SONG, 0, 1, -1)).toBeNull();
    expect(nextPlaceOfBars(SONG, 7, 1, 1)).toBeNull();
  });
});

describe("pasteBars", () => {
  test("puts linked copies and new free notes into new bars", () => {
    const clip = copyOfBars(SONG, 1, 3);
    const song = run(SONG, { type: "pasteBars", bar: 8, clip, id: "c" });
    expect(song.bars).toBe(11);
    expect(lead(song)).toBe("0:60 1:61 2:62 3:63 4:62 5:63 6:66 7:67 8:61 9:62 10:63");
    expect(places(song)).toEqual(["s@2", "s@4", "s@9"]);
    expect(song.tracks[2]!.notes.map(({ start }) => start / BAR)).toEqual([1, 8]);
    expect(() => applyCommand(song, { type: "pasteBars", bar: 0, clip, id: "c" })).toThrow("already in use");
  });

  test("with replace, goes over the bars that are there", () => {
    const clip = copyOfBars(SONG, 0, 2);
    const song = run(SONG, { type: "pasteBars", bar: 4, clip, id: "c", replace: true });
    expect(song.bars).toBe(8);
    expect(lead(song)).toBe("0:60 1:61 2:62 3:63 4:60 5:61 6:66 7:67");
    expect(places(song)).toEqual(["s@2"]);
    expect(chordBars(song)).toEqual([0, 4, 7]);
    // Half of a section stays, as free notes.
    const half = run(SONG, { type: "pasteBars", bar: 5, clip, id: "c", replace: true });
    expect(lead(half)).toBe("0:60 1:61 2:62 3:63 4:62 5:60 6:61 7:67");
  });

  test("with replace, the song becomes longer at its end, and can be replaced as a whole", () => {
    const end = run(SONG, { type: "pasteBars", bar: 7, clip: copyOfBars(SONG, 0, 3), id: "c", replace: true });
    expect(lead(end)).toBe("0:60 1:61 2:62 3:63 4:62 5:63 6:66 7:60 8:61 9:62");
    const all = run(SONG, { type: "pasteBars", bar: 0, clip: copyOfBars(SONG, 0, 8), id: "c", replace: true });
    expect(lead(all)).toBe(lead(SONG));
    expect(all.sections.map(({ name }) => name)).toEqual(["A"]);
    expect(all.placements).toHaveLength(2);
  });

  test("after a cut of all copies, the section comes back with its links", () => {
    const clip = copyOfBars(SONG, 2, 4);
    const cut = run(SONG, { type: "removeBars", bar: 2, bars: 4 });
    const song = run(cut, { type: "pasteBars", bar: 2, clip, id: "c" });
    expect(lead(song)).toBe(lead(SONG));
    expect(song.sections.map(({ name }) => name)).toEqual(["A"]);
    expect(song.placements).toHaveLength(2);
  });

  test("inside the only copy of a section, both the old and the new notes stay", () => {
    const single = run(SONG, { type: "removeBars", bar: 4, bars: 2 });
    const song = run(single, { type: "pasteBars", bar: 3, clip: copyOfBars(single, 2, 2), id: "c" });
    expect(lead(song)).toBe("0:60 1:61 2:62 3:62 4:63 5:63 6:66 7:67");
    expect(song.placements.map(({ bar }) => bar)).toEqual([3]);
  });

  test("leaves out what the song cannot have now", () => {
    const clip = copyOfBars(SONG, 0, 4);
    const changed = run(SONG, { type: "convertChordTrack", trackId: "ch" }, { type: "removeDrumRow", trackId: "dr", row: 0 }, { type: "removeTrack", trackId: "lead" });
    const song = run(changed, { type: "pasteBars", bar: 0, clip, id: "c" });
    expect(song.bars).toBe(12);
    expect(flattenSong(song).filter(({ start }) => start < 4 * BAR)).toEqual([]);
  });

  test("refuses bars with another number of beats", () => {
    const three = createSong({ bars: 4, beatsPerBar: 3 });
    expect(() => applyCommand(three, { type: "pasteBars", bar: 0, clip: copyOfBars(SONG, 0, 1), id: "c" })).toThrow("4 beats");
  });
});
