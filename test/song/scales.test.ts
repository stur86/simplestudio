// Tests the scale of a track: the command and the file.
import { describe, expect, test } from "bun:test";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import type { Song } from "../../src/song/model.ts";
import { trackWith } from "./build.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

const SONG = deepFreeze(
  [
    ...trackWith("lead", "kick"),
    {
      type: "addDrumTrack",
      trackId: "drums",
      rows: [{ instrumentId: "lead", pitch: 36 }],
    } satisfies SongCommand,
  ].reduce<Song>(applyCommand, createSong()),
);
const SCALE = { root: 9, type: "minor-pentatonic" };
const setScale = (scale: typeof SCALE | null, trackId = "lead") =>
  applyCommand(SONG, { type: "setScale", trackId, scale });

describe("the scale of a track", () => {
  test("can be set, saved and removed", () => {
    const song = setScale(SCALE);
    expectValidSong(song);
    expect(song.tracks[0]!.scale).toEqual(SCALE);
    expect(parseSong(serialiseSong(song))).toEqual(song);
    const without = applyCommand(song, { type: "setScale", trackId: "lead", scale: null });
    expect(without).toEqual(SONG);
    expect("scale" in without.tracks[0]!).toBe(false);
  });

  test.each([
    { ...SCALE, root: 12 },
    { ...SCALE, root: -1 },
    { ...SCALE, root: 0.5 },
    { ...SCALE, type: "unknown" },
  ])("a command or a file with %p is refused", (scale) => {
    expect(() => setScale(scale)).toThrow();
    const data = structuredClone(SONG) as Song;
    Object.assign(data.tracks[0]!, { scale });
    expect(() => parseSong(serialiseSong(data))).toThrow();
  });

  test("a drum track has none", () => {
    expect(() => setScale(SCALE, "drums")).toThrow("A drum track has no scale.");
  });
});
