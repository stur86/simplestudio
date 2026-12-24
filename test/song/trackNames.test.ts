// Tests the names of tracks: the command, the saved file and the name that the program shows.
import { expect, test } from "bun:test";
import { trackName } from "../../src/editor/labels.ts";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import { SongError } from "../../src/song/model.ts";
import type { Song } from "../../src/song/model.ts";
import { trackWith } from "./build.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

const SONG = deepFreeze(trackWith("lead", "flute").reduce(applyCommand, createSong()));
const rename = (song: Song, name: string, trackId = "lead") =>
  applyCommand(song, { type: "renameTrack", trackId, name });
const shown = (song: Song) => trackName(song, song.tracks[0]!);

test("a track shows its own name, or that of its instrument", () => {
  const named = deepFreeze(rename(SONG, "Melody"));
  expectValidSong(named);
  expect(shown(named)).toBe("Melody");
  expect(shown(SONG)).toBe(SONG.instruments[0]!.name);
  expect(rename(named, "")).toEqual(SONG);
});

test("a name that is no text, or an unknown track, is refused", () => {
  expect(() => rename(SONG, 5 as unknown as string)).toThrow(SongError);
  expect(() => rename(SONG, "Melody", "nobody")).toThrow(SongError);
});

test("a file keeps the name, and a file without names is still correct", () => {
  const named = rename(SONG, "Melody");
  expect(parseSong(serialiseSong(named))).toEqual(named);
  expect(parseSong(serialiseSong(SONG))).toEqual(SONG);
});

test.each(["", 5, null])("a file with the name %p is refused", (name) => {
  const data = { ...SONG, tracks: [{ ...SONG.tracks[0]!, name }] };
  expect(() => parseSong(JSON.stringify(data))).toThrow("name of the track");
});
