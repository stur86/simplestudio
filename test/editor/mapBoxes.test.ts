// Tests the boxes of the song map: the place of notes and sections in the picture.
import { describe, expect, test } from "bun:test";
import { SECTION_COLORS, trackColor } from "../../src/editor/colors.ts";
import { mapBoxes } from "../../src/editor/mapBoxes.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { trackWith } from "../song/build.ts";

const BAR = 96;
/** 100 px for a bar of 8, and two lanes of 20 px. */
const SIZE = { width: 800, height: 44 };
const ALL = { from: 0, to: 8 };

const note = (id: string, pitch: number, start: number, length = BAR) => ({
  id,
  pitch,
  start,
  length,
  velocity: 1,
});

/** "t" has a section in bars 0 and 4 with the note "a"; "u" has two free notes in bar 6. */
const SONG = (
  [
    ...trackWith("t", "electric-piano"),
    ...trackWith("u", "kick"),
    { type: "addNotes", trackId: "t", notes: [note("a", 60, 0)] },
    { type: "createSection", sectionId: "s", placementId: "p", trackIds: ["t"], bar: 0, bars: 1 },
    { type: "placeSection", sectionId: "s", placementId: "q", bar: 4 },
    { type: "addNotes", trackId: "u", notes: [note("b", 40, 6 * BAR), note("c", 50, 6 * BAR, 1)] },
  ] satisfies SongCommand[]
).reduce<Song>(applyCommand, createSong({ bars: 8 }));

/** The boxes of the notes of a track. All others belong to sections. */
const notesOf = (trackIndex: number, shown = ALL) =>
  mapBoxes(SONG, shown, SIZE).filter(({ color }) => color === trackColor(SONG, SONG.tracks[trackIndex]!));
const sections = (shown = ALL) =>
  mapBoxes(SONG, shown, SIZE).filter(({ color }) => color === SECTION_COLORS[0]);

describe("mapBoxes", () => {
  test("shows a note in each copy of its section; one pitch is in the middle of the lane", () => {
    expect(notesOf(0)).toMatchObject([
      { x: 0, y: 11, width: 100, height: 2 },
      { x: 400, y: 11, width: 100, height: 2 },
    ]);
  });

  test("puts the lowest and the highest note at the edges of the lane; none is too narrow", () => {
    expect(notesOf(1)).toMatchObject([
      { x: 600, y: 40, width: 100 },
      { x: 600, y: 22, width: expect.any(Number) },
    ]);
    expect(notesOf(1)[1]!.width).toBeGreaterThanOrEqual(1);
  });

  test("shows an area and two edges for each copy of a section", () => {
    expect(sections().map(({ x, width }) => [x, width])).toEqual([
      [0, 100],
      [0, 1],
      [99, 1],
      [400, 100],
      [400, 1],
      [499, 1],
    ]);
  });

  test("shows only the given bars, from the left edge", () => {
    const shown = { from: 4, to: 6 };
    expect(notesOf(0, shown)).toMatchObject([{ x: 0, width: 400 }]);
    expect(notesOf(1, shown)).toEqual([]);
    expect(sections(shown)).toHaveLength(3);
  });

  test("a song without tracks has no boxes", () => {
    expect(mapBoxes(createSong(), ALL, SIZE)).toEqual([]);
  });
});
