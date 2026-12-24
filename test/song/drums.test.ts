// Tests of drum tracks in the song: rows, the notes on them, their sounds and the file format.
import { describe, expect, test } from "bun:test";
import { createInstrument } from "../../src/instruments/instrument.ts";
import { trackPatch } from "../../src/player/timing.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import { SongError, type Song } from "../../src/song/model.ts";
import { highestPitch, soundOfNote } from "../../src/song/query.ts";
import { trackWith } from "./build.ts";

const BAR = 96;
const kick = { instrumentId: "kick", pitch: 36 };
const snare = { instrumentId: "snare", pitch: 38 };
const tom = { instrumentId: "kick", pitch: 45 };

const hit = (id: string, row: number, start: number) => ({ id, pitch: row, start, length: 6, velocity: 0.8 });
const apply = (song: Song, ...commands: SongCommand[]) => commands.reduce(applyCommand, song);

/** A drum track with hits on three rows. Those of bar 1 are in a section with two copies. */
const SONG = apply(
  createSong({ bars: 8 }),
  { type: "addInstrument", instrument: createInstrument("kick", "kick") },
  { type: "addInstrument", instrument: createInstrument("snare", "snare") },
  ...trackWith("lead", "flute"),
  { type: "addDrumTrack", trackId: "drums", rows: [kick, snare, tom] },
  { type: "addNotes", trackId: "drums", notes: [hit("k", 0, 0), hit("s", 1, 24), hit("t", 2, 48)] },
  { type: "createSection", sectionId: "a", placementId: "a1", trackIds: ["drums"], bar: 0, bars: 1 },
  { type: "placeSection", sectionId: "a", placementId: "a2", bar: 2 },
  { type: "addNotes", trackId: "drums", notes: [hit("k2", 0, BAR), hit("s2", 1, BAR), hit("t2", 2, BAR)] },
);
const drums = (song: Song) => song.tracks.find(({ id }) => id === "drums")!;
const free = (song: Song) => drums(song).notes.map(({ id, pitch }) => [id, pitch]);
const inSection = (song: Song) => song.sections[0]!.parts[0]!.notes.map(({ id, pitch }) => [id, pitch]);

/** The code of the error that a command gives. */
function codeOf(command: SongCommand, song = SONG): string | null {
  try {
    applyCommand(song, command);
    return null;
  } catch (error) {
    if (error instanceof SongError) return error.code;
    throw error;
  }
}

describe("drum tracks", () => {
  test("have rows in place of an instrument", () => {
    expect(drums(SONG)).toMatchObject({ rows: [kick, snare, tom], volume: 0.8, muted: false, solo: false });
    expect(drums(SONG).instrumentId).toBeUndefined();
  });

  test.each<[string, SongCommand, string]>([
    ["no rows", { type: "addDrumTrack", trackId: "x", rows: [] }, "invalid-data"],
    ["17 rows", { type: "addDrumTrack", trackId: "x", rows: Array(17).fill(kick) }, "invalid-data"],
    ["an unknown instrument", { type: "addDrumTrack", trackId: "x", rows: [{ instrumentId: "?", pitch: 1 }] }, "not-found"],
    ["a wrong note", { type: "addDrumTrack", trackId: "x", rows: [{ ...kick, pitch: 128 }] }, "invalid-data"],
    ["an id in use", { type: "addDrumTrack", trackId: "lead", rows: [kick] }, "invalid-data"],
    ["an instrument for the full track", { type: "setTrackInstrument", trackId: "drums", instrumentId: "kick" }, "invalid-data"],
    ["a row for another track", { type: "addDrumRow", trackId: "lead", row: kick }, "invalid-data"],
    ["a new hit above the rows", { type: "addNotes", trackId: "drums", notes: [hit("n", 3, 0)] }, "invalid-data"],
    ["a hit that moves above the rows", { type: "updateNotes", changes: [{ noteId: "t2", placementId: null, pitch: 3 }] }, "invalid-data"],
    ["the removal of a used instrument", { type: "removeInstrument", instrumentId: "snare" }, "in-use"],
    ["a row that does not exist", { type: "removeDrumRow", trackId: "drums", row: 3 }, "invalid-data"],
  ])("refuse %s", (_, command, code) => {
    expect(codeOf(command)).toBe(code);
  });

  test("get a new row at the top", () => {
    const row = { instrumentId: "snare", pitch: 60 };
    expect(drums(apply(SONG, { type: "addDrumRow", trackId: "drums", row })).rows).toEqual([kick, snare, tom, row]);
  });

  test("lose a row with its hits, also in sections; the hits above go down", () => {
    const song = apply(SONG, { type: "removeDrumRow", trackId: "drums", row: 1 });
    expect(drums(song).rows).toEqual([kick, tom]);
    expect(free(song)).toEqual([["k2", 0], ["t2", 1]]);
    expect(inSection(song)).toEqual([["k", 0], ["t", 1]]);
  });

  test("keep the last row", () => {
    const one = apply(SONG, { type: "removeDrumRow", trackId: "drums", row: 2 }, { type: "removeDrumRow", trackId: "drums", row: 1 });
    expect(codeOf({ type: "removeDrumRow", trackId: "drums", row: 0 }, one)).toBe("invalid-data");
  });

  test("change the instrument or the note of a row; the hits stay", () => {
    const song = apply(
      SONG,
      { type: "setDrumRow", trackId: "drums", row: 1, pitch: 50 },
      { type: "setDrumRow", trackId: "drums", row: 2, instrumentId: "snare" },
    );
    expect(drums(song).rows).toEqual([kick, { ...snare, pitch: 50 }, { ...tom, instrumentId: "snare" }]);
    expect(free(song)).toEqual(free(SONG));
  });

  test("the mix works as on other tracks", () => {
    expect(drums(apply(SONG, { type: "setMix", trackId: "drums", muted: true }))).toMatchObject({ muted: true, rows: [kick, snare, tom] });
  });
});

describe("sounds", () => {
  test("a hit has the instrument and the note of its row, another note its own", () => {
    expect(soundOfNote(SONG, drums(SONG), 2)).toEqual({ instrument: SONG.instruments[0]!, pitch: 45 });
    expect(soundOfNote(SONG, SONG.tracks[0]!, 72)).toEqual({ instrument: SONG.instruments[2]!, pitch: 72 });
  });

  test("the patch of a track depends on the row", () => {
    expect(trackPatch(SONG, drums(SONG), 0)).not.toEqual(trackPatch(SONG, drums(SONG), 1));
  });

  test("the highest pitch is the top row, or 127", () => {
    expect(highestPitch(drums(SONG))).toBe(2);
    expect(highestPitch(SONG.tracks[0]!)).toBe(127);
  });
});

describe("files", () => {
  test("a song with a drum track stays the same", () => {
    expect(parseSong(serialiseSong(SONG))).toEqual(SONG);
  });

  test("version 2 is read as version 3", () => {
    const song = apply(createSong(), ...trackWith("lead", "flute"));
    expect(song.version).toBe(3);
    expect(parseSong(JSON.stringify({ ...song, version: 2 }))).toEqual(song);
  });

  test.each<[string, (data: any) => void]>([
    ["no rows", (data) => (data.tracks[1].rows = [])],
    ["rows that are not a list", (data) => (data.tracks[1].rows = {})],
    ["17 rows", (data) => (data.tracks[1].rows = Array(17).fill(kick))],
    ["a wrong note of a row", (data) => (data.tracks[1].rows[0].pitch = -1)],
    ["an instrument that is not in the song", (data) => (data.tracks[1].rows[0].instrumentId = "?")],
    ["a free hit above the rows", (data) => (data.tracks[1].notes[0].pitch = 3)],
    ["a hit in a section above the rows", (data) => (data.sections[0].parts[0].notes[0].pitch = 3)],
  ])("refuse %s", (_, change) => {
    const data = JSON.parse(serialiseSong(SONG));
    change(data);
    expect(() => parseSong(JSON.stringify(data))).toThrow(SongError);
  });
});
