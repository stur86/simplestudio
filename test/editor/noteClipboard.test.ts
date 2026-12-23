// Tests copy and paste of notes: distances, copies of sections, and the end of the song.
import { describe, expect, test } from "bun:test";
import type { NoteRef } from "../../src/editor/edits.ts";
import { copyNotes, pasteNotes, type ClipNote } from "../../src/editor/noteClipboard.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";
import { trackWith } from "../song/build.ts";
import { deepFreeze, expectValidSong } from "../song/songRules.ts";

const PRESET = PRESETS[0]!.id;
const SONG_END = 768;

const LOW: NoteRef = { noteId: "low", placementId: null };
const HIGH: NoteRef = { noteId: "high", placementId: null };
const LATE: NoteRef = { noteId: "late", placementId: null };

/**
 * Make a frozen song of 8 bars of 96 ticks (768 ticks).
 *
 *   lead: high and low at 10; late at 250; the section "verse" in bars 1 and 4,
 *         with s1 at 120 and 408
 *   bass: empty
 */
function makeSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", PRESET),
    ...trackWith("bass", PRESET),
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead"],
      bar: 1,
      bars: 1,
    },
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 4 },
    {
      type: "addNotes",
      trackId: "lead",
      notes: [
        { id: "high", pitch: 67, start: 10, length: 20, velocity: 0.5 },
        { id: "low", pitch: 60, start: 10, length: 30, velocity: 0.25 },
        { id: "s1", pitch: 64, start: 120, length: 12, velocity: 0.75 },
        { id: "late", pitch: 50, start: 250, length: 6, velocity: 1 },
      ],
    },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 8 })));
}

/** Make an id maker that gives new-1, new-2 and so on. */
function idMaker(): () => string {
  let count = 0;
  return () => `new-${++count}`;
}

function clipNote(offset: number, changes: Partial<ClipNote> = {}): ClipNote {
  return { pitch: 60, offset, length: 12, velocity: 0.5, ...changes };
}

/** Paste on the bass track, and check the command, its ids and the song it gives. */
function pasteOnBass(clip: ClipNote[], atTick: number) {
  const song = makeSong();
  const { commands, noteIds } = pasteNotes(song, deepFreeze(clip), "bass", atTick, idMaker());
  expect(commands).toHaveLength(1);
  const command = commands[0]!;
  if (command.type !== "addNotes") throw new Error(`Unexpected command "${command.type}".`);
  expect(command.trackId).toBe("bass");
  expect(noteIds).toEqual(command.notes.map(({ id }) => id));
  expect(new Set(noteIds).size).toBe(noteIds.length);
  const result = applyCommand(song, command);
  expectValidSong(result);
  return { notes: command.notes, result };
}

describe("copyNotes", () => {
  test("keeps the distances from the first note, sorted by offset and then pitch", () => {
    expect(copyNotes(makeSong(), deepFreeze([LATE, HIGH, LOW]))).toEqual([
      { pitch: 60, offset: 0, length: 30, velocity: 0.25 },
      { pitch: 67, offset: 0, length: 20, velocity: 0.5 },
      { pitch: 50, offset: 240, length: 6, velocity: 1 },
    ]);
  });

  test("the first copied note has offset 0 when it is not the first note of the song", () => {
    expect(copyNotes(makeSong(), [LATE])).toEqual([
      { pitch: 50, offset: 0, length: 6, velocity: 1 },
    ]);
  });

  test("takes a section note at its place in the second copy", () => {
    // s1 is at 408 in the second copy, thus 158 after late. In the first copy it is before late.
    expect(copyNotes(makeSong(), [LATE, { noteId: "s1", placementId: "verse-2" }])).toEqual([
      { pitch: 50, offset: 0, length: 6, velocity: 1 },
      { pitch: 64, offset: 158, length: 12, velocity: 0.75 },
    ]);
  });

  const unknownRefs: [string, NoteRef][] = [
    ["an unknown note", { noteId: "missing", placementId: null }],
    ["an unknown copy", { noteId: "s1", placementId: "missing" }],
  ];
  test.each(unknownRefs)("ignores a ref to %s", (_name, ref) => {
    expect(copyNotes(makeSong(), [ref, LATE])).toEqual([
      { pitch: 50, offset: 0, length: 6, velocity: 1 },
    ]);
  });

  test("gives an empty list without refs", () => {
    expect(copyNotes(makeSong(), [])).toEqual([]);
  });
});

describe("pasteNotes", () => {
  test("puts all notes in one command, at their distances from the given tick", () => {
    const { notes, result } = pasteOnBass(
      [clipNote(0, { length: 30, velocity: 0.25 }), clipNote(240, { pitch: 50, length: 6 })],
      100,
    );
    const values = notes.map(({ id: _id, ...rest }) => rest);
    expect(values).toEqual([
      { pitch: 60, start: 100, length: 30, velocity: 0.25 },
      { pitch: 50, start: 340, length: 6, velocity: 0.5 },
    ]);
    const onBass = flattenSong(result).filter(({ trackId }) => trackId === "bass");
    expect(onBass.map(({ start }) => start)).toEqual([100, 340]);
  });

  test("leaves out a note that would start at the end of the song or after it", () => {
    const at = SONG_END - 50;
    const { notes } = pasteOnBass([clipNote(0), clipNote(49), clipNote(50), clipNote(90)], at);
    expect(notes.map(({ start }) => start)).toEqual([at, SONG_END - 1]);
  });

  test("gives no command and no ids for an empty clip", () => {
    expect(pasteNotes(makeSong(), [], "bass", 0, idMaker())).toEqual({
      commands: [],
      noteIds: [],
    });
  });

  test("gives no command and no ids if all notes would start after the end", () => {
    const clip = [clipNote(0), clipNote(24)];
    expect(pasteNotes(makeSong(), clip, "bass", SONG_END, idMaker())).toEqual({
      commands: [],
      noteIds: [],
    });
  });
});
