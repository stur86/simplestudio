// Tests of the shared names and colours of the editor.

import { describe, expect, test } from "bun:test";
import { SECTION_COLORS, trackColor } from "../../src/editor/colors.ts";
import { placementLabel, trackName } from "../../src/editor/labels.ts";
import { CATEGORIES, PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import type { SongCommand } from "../../src/song/commands.ts";
import { SECTION_COLOR_COUNT } from "../../src/song/model.ts";
import { trackWith } from "../song/build.ts";

const COMMANDS: SongCommand[] = [
  ...trackWith("t", "electric-piano"),
  { type: "createSection", sectionId: "s", placementId: "z", trackIds: ["t"], bar: 4, bars: 1 },
  { type: "placeSection", sectionId: "s", placementId: "y", bar: 0 },
  { type: "createSection", sectionId: "other", placementId: "x", trackIds: ["t"], bar: 2, bars: 1 },
];
const song = COMMANDS.reduce(applyCommand, createSong());

describe("labels", () => {
  test("a track has the name of its instrument", () => {
    const preset = PRESETS.find(({ id }) => id === "electric-piano");
    expect(trackName(song, song.tracks[0]!)).toBe(preset!.name);
  });

  test("copies count in bar order, for each section alone", () => {
    expect(song.placements.map((placement) => placementLabel(song, placement))).toEqual([
      "Section A, copy 1 of 2",
      "Section B, copy 1 of 1",
      "Section A, copy 2 of 2",
    ]);
  });
});

describe("colours", () => {
  test("each section colour is different", () => {
    expect(new Set(SECTION_COLORS).size).toBe(SECTION_COLOR_COUNT);
  });

  test("a track has the colour of the category of its instrument", () => {
    const { category } = PRESETS.find(({ id }) => id === "electric-piano")!;
    expect(trackColor(song, song.tracks[0]!)).toBe(CATEGORIES.find(({ id }) => id === category)!.color);
  });
});
